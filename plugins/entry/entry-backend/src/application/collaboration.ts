import type { createContextAssistantService } from './assistant-service.js';
import { ErrorCodes, FasrunError, redactSecrets, redactSecretString } from '@fasrun/contracts-core';
import {
  ASSISTANT_PERSONA_IDS,
  SessionMessageSchema,
  type AssistantPersonaId,
  type SendAssistantMessageResult,
} from '@fasrun/plugin-entry-common';
import type { EntryEventStreamHub, TodoNotificationService } from '@fasrun/plugin-entry-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AssistantRepository } from '../infrastructure/assistant-repository.js';
import type { createSessionStore } from '../infrastructure/sessions.js';
import { sendAssistantError, type RegisterEntryAssistantRoutesOptions } from './assistant-routes.js';

interface InboxRow {
  id: string;
  kind: string;
  title: string;
  teamId?: string | undefined;
  workId?: string | undefined;
  createdAt: string;
  urgency: string;
  source: string;
  mine: boolean;
}
interface Options {
  store: ReturnType<typeof createSessionStore>;
  repo: AssistantRepository;
  hub: EntryEventStreamHub;
  todos: TodoNotificationService;
  assistant: ReturnType<typeof createContextAssistantService>;
  assistantGateway?: RegisterEntryAssistantRoutesOptions['assistantGateway'];
  actor: (
    request: FastifyRequest,
  ) => Promise<{ org: string; member: string; team?: string | undefined; display: string }>;
  work: (
    org: string,
    member: string,
    id: string,
    team?: string,
  ) => Promise<{ teamId: string; triggerMemberId: string }>;
  mentionableMembers: (org: string, team: string) => Promise<{ id: string; name: string }[]>;
  teams: (request: FastifyRequest) => Promise<readonly string[]>;
  extra: (
    org: string,
    member: string,
    teams: string[],
    orgScope: boolean,
    request: FastifyRequest,
  ) => Promise<InboxRow[]>;
  employee: (org: string, slug: string) => Promise<string | undefined>;
}
const filters = z.object({
  teamId: z.string().optional(),
  workId: z.string().optional(),
  kind: z.string().optional(),
  urgency: z.string().optional(),
  mineOnly: z.enum(['true', 'false']).default('true'),
  cursor: z.string().max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export function registerCollaborationRoutes(server: FastifyInstance, o: Options) {
  const base = '/api/entry/v1';
  const auth = (summary: string, readOnly: boolean, inbox = false) => ({
    config: {
      fasrunAuth: {
        permission: inbox ? ('authenticated' as const) : ('work.view' as const),
        summary,
        risk: { readOnly, destructive: false, idempotent: readOnly },
      },
    },
  });
  async function access(req: FastifyRequest) {
    const actor = await o.actor(req);
    const { org, member, team } = actor;
    const params = req.params as { workId?: string | undefined; id?: string };
    const existing = params.id ? await o.repo.getConversationById(org, params.id) : undefined;
    const workId = params.workId ?? existing?.workId;
    if (!workId || (params.id && (existing?.scopeKind !== 'work_session' || existing.status !== 'active')))
      throw new FasrunError(ErrorCodes.NOT_FOUND, '工作会话不存在');
    const work = await o.work(org, member, workId, team);
    const session = await o.store.open(org, workId, work.teamId, work.triggerMemberId, member);
    if (params.id && session.id !== params.id) throw new FasrunError(ErrorCodes.NOT_FOUND, '会话已归档');
    const notify = () =>
      o.hub.publish(org, 'session.participant_updated', {
        teamId: work.teamId,
        workId,
        sessionId: session.id,
        memberId: member,
      });
    return { ...actor, workId, session, notify, workTeam: work.teamId };
  }
  server.get(base + '/works/:workId/session', auth('打开工作协同会话', true), async (req, reply) => {
    try {
      const { org, member, session, workId, notify, workTeam } = await access(req);
      const lastEventSeq = o.hub.lastSeq?.(org) ?? 0;
      const messages = (await o.repo.listMessagesByConversation(org, session.id)).filter(
        (m) => m.visibility !== 'private_only' || m.ownerMemberId === member,
      );
      const [participants, mentionableMembers] = await Promise.all([
        o.store.participants(org, session.id, member),
        o.mentionableMembers(org, workTeam),
      ]);
      const names = new Map(mentionableMembers.map((m) => [m.id, m.name]));
      const activeTodos = await o.todos.listTodos({ orgId: org, memberId: member, workId, status: 'pending' });
      notify();
      return {
        session,
        participants: participants.map((p) => ({
          ...p,
          name: names.get(p.memberId) ?? (p.memberId === member ? '我' : '其他参与者'),
        })),
        mentionableMembers,
        activeTodos: activeTodos.map((t) => redactSecrets(t)),
        messages,
        pendingActions: messages.flatMap((m) =>
          m.ownerMemberId === member && m.pendingActionCard?.status === 'pending' ? [m.pendingActionCard] : [],
        ),
        lastEventSeq,
      };
    } catch (err) {
      return sendAssistantError(reply, err);
    }
  });
  server.post(base + '/sessions/:id/read', auth('更新工作会话已读位置', false), async (req, reply) => {
    try {
      const { org, member, session, notify } = await access(req);
      const body = z.object({ lastReadMessageId: z.string().min(1) }).parse(req.body);
      await o.store.read(org, session.id, member, body.lastReadMessageId);
      notify();
      return { ok: true };
    } catch (err) {
      return sendAssistantError(reply, err);
    }
  });
  server.post(base + '/sessions/:id/messages', auth('发送工作协同消息', false), async (req, reply) => {
    try {
      const { org, member, session, workId, display } = await access(req);
      const body = SessionMessageSchema.parse(req.body);
      const mentions = [
        ...new Set([
          ...(body.mentions ?? []),
          ...(body.message.match(
            /@(?:member:[a-zA-Z0-9_-]+|employee:[a-z0-9_-]+|spec_reviewer|run_debugger|audit_analyst|finops_analyst|general)\b/g,
          ) ?? []),
        ]),
      ];
      const ai = mentions.filter((m) => !m.startsWith('@member:')).map((m) => m.slice(1));
      if (mentions.length > 20 || ai.length > 4)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '每条消息最多提及 20 个对象、4 个助手');
      if (body.tool && ai.length > 1)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '显式工具调用必须指定唯一助手');
      const teamId = session.contextRef.teamId;
      if (!teamId) throw new FasrunError(ErrorCodes.FORBIDDEN, '工作团队不可用');
      const gateway = await o.assistantGateway?.(org, member, teamId);
      if (gateway && gateway.status !== 'ready')
        throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '团队网关暂不可用');
      const roles = [];
      for (const target of ai.length ? ai : ['general']) {
        const slug = target.startsWith('employee:') ? target.slice(9) : undefined;
        const employeeId = slug ? await o.employee(org, slug) : undefined;
        const personaId = (slug ? 'general' : target) as AssistantPersonaId;
        if ((slug && !employeeId) || !ASSISTANT_PERSONA_IDS.includes(personaId))
          throw new FasrunError(ErrorCodes.FORBIDDEN, '助手不可用');
        const binding = await o.assistant.preflightRole(
          { orgId: org, teamId, actorId: member, actorDisplay: display, personaId, workId, requestId: req.id },
          employeeId,
        );
        if (binding && !gateway) throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '该团队尚未接入模型');
        const model = binding
          ? gateway?.models.find((m) => m.provider === binding.provider && m.modelId === binding.modelId)
          : gateway?.models[0];
        if (gateway && !model) throw new FasrunError(ErrorCodes.FORBIDDEN, '所选模型不可用');
        roles.push({
          personaId,
          employeeId,
          ...(model ? { modelProvider: model.provider, modelId: model.modelId } : {}),
        });
      }
      // Each role gets its own tool whitelist, policy checks and budget evaluation.
      const turns: SendAssistantMessageResult[] = [];
      for (const role of roles) {
        const first = turns[0];
        turns.push(
          await o.assistant.sendMessage({
            orgId: org,
            actorId: member,
            actorDisplay: display,
            requestId: req.id,
            session: {
              workId,
              mentions,
              ...(body.replyToMessageId ? { replyToMessageId: body.replyToMessageId } : {}),
              ...(first ? { sharedTurnId: first.userMessage.id } : {}),
            },
            payload: {
              message: body.message,
              tool: body.tool,
              contextRef: session.contextRef,
              conversationId: session.id,
              surface: session.surface,
              ...role,
            },
          }),
        );
      }
      return { ...turns[0]!, assistantMessages: turns.map((turn) => turn.assistantMessage) };
    } catch (err) {
      return sendAssistantError(reply, err);
    }
  });
  server.get(base + '/inbox', auth('查询协同收件箱', true, true), async (req, reply) => {
    try {
      const { org, member, team } = await o.actor(req);
      const q = filters.parse(req.query);
      const teams = (await o.teams(req)).filter((t) => (!team || team === t) && (!q.teamId || q.teamId === t));
      if ((team || q.teamId) && !teams.length) throw new FasrunError(ErrorCodes.FORBIDDEN, '团队不可见');
      const mine = q.mineOnly === 'true';
      const rows = await o.extra(org, member, teams, !team && !q.teamId, req);
      for (const teamId of teams) {
        for (const t of await o.todos.listTodos({
          orgId: org,
          teamId,
          status: 'pending',
          ...(mine ? { memberId: member } : {}),
        })) {
          rows.push({
            id: t.id,
            kind: t.kind,
            title: t.title,
            teamId,
            workId: t.workId,
            source: 'todo',
            mine: t.assigneeMemberIds.includes(member) || t.escalatedToMemberIds.includes(member),
            urgency: t.escalationLevel || (t.deadlineAt && Date.parse(t.deadlineAt) < Date.now()) ? 'high' : 'normal',
            createdAt: t.createdAt,
          });
        }
      }
      const key = (r: InboxRow) => r.createdAt + '|' + r.id;
      const sessions = new Map<string, string | null>();
      const items = [];
      for (const row of rows.sort((a, b) => (key(a) === key(b) ? 0 : key(a) < key(b) ? 1 : -1))) {
        if (
          (mine && !row.mine) ||
          (q.kind && q.kind !== row.kind && q.kind !== row.source) ||
          (q.workId && q.workId !== row.workId) ||
          (q.urgency && q.urgency !== row.urgency) ||
          (q.cursor && key(row) >= q.cursor)
        )
          continue;
        if (row.workId?.startsWith('wrk_') && !sessions.has(row.workId)) {
          try {
            const work = await o.work(org, member, row.workId, row.teamId);
            sessions.set(row.workId, await o.store.findActiveId(org, row.workId, work.teamId));
          } catch (error) {
            if (
              error instanceof FasrunError &&
              (error.platformCode === ErrorCodes.FORBIDDEN || error.platformCode === ErrorCodes.NOT_FOUND)
            )
              continue;
            throw error;
          }
        } else if (row.workId && !row.workId.startsWith('wrk_') && !row.mine) continue;
        items.push({
          ...row,
          title: redactSecretString(row.title),
          sessionId: row.workId ? (sessions.get(row.workId) ?? null) : null,
        });
        if (items.length > q.limit) break;
      }
      return { items: items.slice(0, q.limit), nextCursor: items.length > q.limit ? key(items[q.limit - 1]!) : null };
    } catch (err) {
      return sendAssistantError(reply, err);
    }
  });
}
