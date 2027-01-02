// HTTP & SSE routes for separated todos, notifications, preferences, team pending limits, versioned docs, and real-time event stream (SF-7 T004, SF-8 T008, D-4, D-8, R-entry-004, R-entry-007).
import { z } from 'zod';
import { deliveryFailure, canHandleTodo, type CanResolveTodo } from './todo-notification-service.js';
import { notificationCategories } from '@fasrun/plugin-entry-common';
import { ErrorCodes, isFasrunError, toProblemDetails, redactSecrets, redactSecretString } from '@fasrun/contracts-core';
import {
  DOC_CATEGORIES,
  formatDelegatedActorDisplay,
  type DocCategory,
  type TodoResolutionChannel,
  type NotificationItem,
  type TodoItem,
  type TodoStatus,
} from '@fasrun/plugin-entry-common';
import type { DocsService, EntryEventStreamHub, TodoNotificationService } from '@fasrun/plugin-entry-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export interface RegisterEntryDocsRoutesOptions {
  readonly prefix?: string;
  readonly docsService: DocsService;
}

export interface RegisterEntryTodoNotificationRoutesOptions {
  readonly canResolveTodo?: CanResolveTodo;
  availableChannels?: (
    orgId: string,
    memberId: string,
  ) => Promise<{ workbench: true; email: boolean; feishu: boolean }>;
  isOrgAdmin?: (request: FastifyRequest) => Promise<boolean>;
  visibleTeams?: (request: FastifyRequest) => Promise<readonly string[] | undefined>;
  canManageTeam?: (request: FastifyRequest, teamId: string) => Promise<boolean>;
  decorateNotifications?: (orgId: string, items: readonly NotificationItem[]) => Promise<readonly NotificationItem[]>;
  canViewTeam?: (request: FastifyRequest, teamId: string) => Promise<boolean>;
  decorateTodos?: (orgId: string, items: readonly TodoItem[]) => Promise<unknown[]>;
  readonly prefix?: string;
  readonly todoNotificationService: TodoNotificationService;
  readonly eventHub: EntryEventStreamHub;
  readonly interactiveMember?: (request: FastifyRequest) => Promise<boolean>;
  canViewWork?: (req: FastifyRequest, id: string) => Promise<boolean>;
  readonly teamScope?: (request: FastifyRequest) => string | null | undefined;
  readonly memberNames?: (orgId: string, ids: readonly string[]) => Promise<ReadonlyMap<string, string>>;
  readonly resolveActorName?: (orgId: string, memberId: string) => Promise<string | undefined>;
}

export function registerEntryTodoNotificationRoutes(
  server: FastifyInstance,
  options: RegisterEntryTodoNotificationRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.todoNotificationService;
  const limit = z.coerce.number().int().min(1).max(200).default(50);
  const flag = z
    .enum(['true', 'false'])
    .optional()
    .transform((x) => x === 'true');
  const filter = z.object({
    teamId: z.string().min(1).optional(),
    category: z.enum(notificationCategories).optional(),
  });
  const batchIds = z.array(z.string().min(1).max(64)).min(1).max(200);
  const querySchema = filter.extend({
    limit,
    includeOrgWide: flag,
    includeArchived: flag,
    archivedOnly: flag,
    savedOnly: flag,
    unreadOnly: flag,
    severeOnly: flag,
    alertsOnly: flag,
    cursor: z
      .string()
      .max(180)
      .refine((str) => {
        const [at, id, ...rest] = str.split('|');
        return !rest.length && !!id && z.iso.datetime().safeParse(at).success;
      })
      .optional(),
  });
  const scopeFor = async (request: FastifyRequest) => {
    const p = request.fasrunPrincipal!;
    const teamId = options.teamScope?.(request);
    // Always apply the trusted session scope last, including for batch and single-item writes.
    return {
      orgId: p.orgId,
      recipientMemberId: p.memberId ?? p.principalId,
      visibleTeams: await options.visibleTeams?.(request),
      ...(teamId ? { teamId, includeOrgWide: true } : {}),
    };
  };
  server.get(
    `${prefix}/notification-outbox`,
    {
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List organization notification deliveries',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal || !(await options.isOrgAdmin?.(request)))
        return reply.code(403).send({ code: 'entry.forbidden' });
      const q = z
        .object({
          channel: z.enum(['email', 'feishu']).optional(),
          status: z.enum(['failed', 'pending', 'sent']).optional(),
          limit,
        })
        .safeParse(request.query);
      if (!q.success) return reply.code(400).send({ code: 'entry.invalid_query' });
      const { orgId } = request.fasrunPrincipal;
      const [rows, summary] = await Promise.all([
        svc.listOutboxEntries(orgId, q.data.status, q.data.limit, q.data.channel),
        svc.summarizeOutbox(orgId, q.data.channel),
      ]);
      const recipientIds = [...new Set(rows.map((row) => row.recipientMemberId))];
      const names = await options.memberNames?.(orgId, recipientIds);
      return {
        summary,
        items: rows.map(
          ({
            urgent,
            notificationIds,
            id,
            status,
            recipientMemberId,
            channel,
            attempts,
            nextAttemptAt,
            lastError,
            createdAt,
            updatedAt,
          }) => ({
            id,
            status,
            recipientMemberId,
            recipientName: names?.get(recipientMemberId) ?? null,
            channel,
            attempts,
            nextAttemptAt,
            urgent,
            notificationCount: notificationIds.length,
            ...deliveryFailure(lastError),
            createdAt,
            updatedAt,
          }),
        ),
      };
    },
  );

  server.post(
    `${prefix}/notification-outbox/retry-failed`,
    {
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Retry failed organization deliveries',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal || !(await options.isOrgAdmin?.(request)))
        return reply.code(403).send({ code: 'entry.forbidden' });
      const q = z
        .object({ channel: z.enum(['email', 'feishu']).optional(), limit: z.number().int().min(1).max(50).default(50) })
        .strict()
        .safeParse(request.body ?? {});
      if (!q.success) return reply.code(400).send({ code: 'entry.invalid_query' });
      return {
        count: await svc.retryFailedBatch(
          principal.orgId,
          q.data.channel,
          q.data.limit,
          principal.memberId ?? principal.principalId,
          request.id,
        ),
      };
    },
  );
  server.post(
    `${prefix}/notification-outbox/:id/retry`,
    {
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Retry a failed notification in this organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal || !(await options.isOrgAdmin?.(request)))
        return reply.code(403).send({ code: 'entry.forbidden' });
      const ok = await svc.retryOutbox(
        principal.orgId,
        (request.params as { id: string }).id,
        principal.memberId ?? principal.principalId,
        request.id,
      );
      return ok ? { ok } : reply.code(409).send({ code: 'entry.outbox_not_failed' });
    },
  );
  server.get(
    `${prefix}/todos`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List actionable pending/completed/invalidated todos for the authenticated caller or team',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as {
        status?: TodoStatus;
        teamId?: string;
        workId?: string;
        mineOnly?: string;
      };
      const scope = options.teamScope?.(request);
      if (
        query.teamId &&
        (scope ? scope !== query.teamId : options.canViewTeam && !(await options.canViewTeam(request, query.teamId)))
      )
        return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
      const teamId = scope ?? query.teamId;
      const mineOnly = query.mineOnly !== 'false';
      const teams = !mineOnly ? await options.visibleTeams?.(request) : undefined;
      if (teamId && teams && !teams.includes(teamId))
        return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
      const memberId = principal.memberId ?? principal.principalId;
      const rows = await svc.listTodos({
        orgId: principal.orgId,
        ...(mineOnly ? { memberId } : {}),
        ...(teamId ? { teamId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.workId ? { workId: query.workId } : {}),
      });
      const items = teams ? rows.filter((t) => teams.includes(t.teamId)) : rows;
      const pendingCount = items.filter((item) => item.status === 'pending').length;
      const [decorated, capacity] = await Promise.all([
        options.decorateTodos?.(principal.orgId, items),
        teamId ? svc.checkTeamPendingDecisionCapacity(principal.orgId, teamId, 'proactive') : undefined,
      ]);
      return reply.status(200).send({
        items: (decorated ?? items).map((item) => redactSecrets(item)),
        pendingCount,
        ...(capacity
          ? {
              teamPendingCapacity: {
                pendingCount: capacity.pendingCount,
                maxPendingDecisions: capacity.maxPendingDecisions,
                pausedByLimit: !capacity.allowed,
              },
            }
          : {}),
      });
    },
  );

  server.post(
    `${prefix}/todos/:id/resolve`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.answer',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Resolve a pending todo atomically across workbench, Feishu, and GitHub channels',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as {
        channel?: TodoResolutionChannel;
        formData?: unknown;
        selectedOptionId?: string;
        answerText?: string;
        freeTextAnswer?: string;
        adoptedRecommendation?: boolean;
        decision?: 'approve' | 'reject' | 'adopt_recommendation' | 'answer' | 'route_back' | 'add_context_rerun';
        additionalContext?: string;
        targetNodeId?: string;
        confirmedRisk?: boolean;
      };
      const actorId = principal.memberId ?? principal.principalId;
      const baseName =
        principal.actorDisplay || (await options.resolveActorName?.(principal.orgId, actorId)) || actorId;
      const resolvedName = redactSecretString(formatDelegatedActorDisplay(baseName, principal.clientName));
      const effectiveAnswerText = body.answerText ?? body.freeTextAnswer;
      const effectiveDecision = body.decision ?? (body.adoptedRecommendation ? 'adopt_recommendation' : undefined);

      const todo = await svc.getTodo(principal.orgId, params.id);
      const teamId = options.teamScope?.(request);
      if (!todo || (teamId && todo.teamId !== teamId))
        return reply.status(404).send({ status: 404, code: 'entry.todo_not_found' });
      if (!(await canHandleTodo(principal.orgId, todo, actorId, options.canResolveTodo)))
        return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
      const card = todo.decisionCard;
      const note = typeof effectiveAnswerText === 'string' ? effectiveAnswerText.trim() : '';
      const recommendation = card.recommendedOptionId ?? card.options.find((o) => o.recommended)?.id;
      const selected =
        body.selectedOptionId ?? (effectiveDecision === 'adopt_recommendation' ? recommendation : undefined);
      const rework = effectiveDecision === 'route_back' || effectiveDecision === 'add_context_rerun';
      const choice = card.options.find((o) => o.id === selected);
      if (
        (body.selectedOptionId !== undefined && !choice) ||
        ((effectiveDecision === 'approve' || effectiveDecision === 'reject') && !choice) ||
        (rework && selected !== undefined) ||
        (body.additionalContext !== undefined &&
          (!rework || typeof body.additionalContext !== 'string' || body.additionalContext.length > 2000)) ||
        (body.targetNodeId !== undefined &&
          (effectiveDecision !== 'route_back' ||
            typeof body.targetNodeId !== 'string' ||
            !body.targetNodeId.trim() ||
            body.targetNodeId.length > 128)) ||
        (!rework && !choice && (!card.allowFreeTextAnswer || !note)) ||
        (effectiveAnswerText !== undefined && typeof effectiveAnswerText !== 'string') ||
        (!rework && note && !card.allowFreeTextAnswer && !choice?.requireNote) ||
        (choice?.requireNote && !note) ||
        (choice?.danger && body.confirmedRisk !== true) ||
        (effectiveDecision === 'adopt_recommendation' && (!choice || choice.id !== recommendation)) ||
        (effectiveDecision &&
          !['approve', 'reject', 'adopt_recommendation', 'answer', 'add_context_rerun', 'route_back'].includes(
            effectiveDecision,
          )) ||
        (body.channel && !['workbench', 'feishu', 'github', 'cli', 'mcp'].includes(body.channel)) ||
        (choice &&
          ['approve', 'reject'].includes(choice.value) &&
          effectiveDecision &&
          effectiveDecision !== 'adopt_recommendation' &&
          effectiveDecision !== choice.value)
      )
        return reply
          .status(400)
          .send({ status: 400, code: 'entry.invalid_answer', detail: '请检查处理选项、必填说明与风险确认。' });
      let result;
      try {
        result = await svc.resolveTodo({
          ...(todo.gateId?.startsWith('workflow-wait:') ? { formData: body.formData } : {}),
          ...(principal.kind ? { actorKind: principal.kind } : {}),
          interactiveMember:
            principal.kind === 'member' &&
            !!principal.memberId &&
            !principal.agentIdentityId &&
            !principal.serviceScope &&
            !/^(agt_|ai_review)/i.test(principal.principalId) &&
            !/^(agt_|ai_review)/i.test(actorId) &&
            (options.interactiveMember
              ? await options.interactiveMember(request)
              : (!principal.credentialKind || principal.credentialKind === 'oidc') && !principal.scopes) &&
            (body.channel ?? 'workbench') === 'workbench',
          orgId: principal.orgId,
          todoId: params.id,
          actorId,
          actorName: resolvedName,
          channel: body.channel ?? 'workbench',
          ...(body.confirmedRisk === true ? { confirmedRisk: true } : {}),
          ...(body.additionalContext ? { additionalContext: body.additionalContext } : {}),
          ...(body.targetNodeId ? { targetNodeId: body.targetNodeId } : {}),
          ...(choice ? { selectedOptionId: choice.id } : {}),
          ...(note ? { answerText: note } : {}),
          ...(effectiveDecision ? { decision: effectiveDecision } : {}),
          requestId: String(request.id),
        });
      } catch (error) {
        // Other gates may supply their own actionable response, e.g. OAuth precondition (412).
        if (
          todo.gateId?.startsWith('workflow-wait:') &&
          isFasrunError(error) &&
          error.platformCode === ErrorCodes.FORBIDDEN
        )
          return reply.code(403).send({ code: 'entry.forbidden' });
        if (
          todo.gateId?.startsWith('workflow-wait:') &&
          isFasrunError(error) &&
          error.platformCode === ErrorCodes.VALIDATION_FAILED
        )
          return reply.code(422).send({ code: 'workflow.invalid_form' });
        if (!isFasrunError(error) || error.details.problemCode !== 'entry.todo_already_resolved') throw error;
        const name = error.details.resolvedByName;
        const problem = toProblemDetails(error, { reqId: request.id, plugin: 'entry' });
        return reply
          .status(409)
          .type('application/problem+json')
          .send({
            ...problem,
            detail: redactSecretString(problem.detail ?? '已由他人处理'),
            resolvedByName: typeof name === 'string' ? redactSecretString(name) : null,
            resolvedChannel: error.details.resolvedChannel ?? null,
          });
      }
      const primary = result.resolvedTodos.find((t) => t.id === params.id) ?? result.resolvedTodos[0];
      return reply.status(200).send({
        ...result,
        resolvedTodos: result.resolvedTodos.map((item) => redactSecrets(item)),
        syncResults: result.syncResults.map(({ channel, synced }) => ({ channel, synced })),
        ...(primary
          ? {
              todo: redactSecrets(primary),
              todoId: primary.id,
              workId: primary.workId,
              gateId: primary.gateId,
              title: redactSecretString(primary.title),
              status: primary.status,
              resolvedBy: primary.resolvedByName
                ? redactSecretString(primary.resolvedByName)
                : (primary.resolvedBy ?? null),
              resolvedChannel: primary.resolvedChannel ?? body.channel ?? 'workbench',
              actorDisplay: resolvedName,
            }
          : {}),
      });
    },
  );

  server.get(
    `${prefix}/notifications`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List bell notifications (separated from todos) for the authenticated caller',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const parsed = querySchema.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send({ code: 'entry.invalid_query' });
      const query = parsed.data;
      const scope = { teamId: query.teamId, includeOrgWide: query.includeOrgWide, ...(await scopeFor(request)) };
      const [rows, counts] = await Promise.all([
        svc.listNotifications({ ...query, ...scope, limit: query.limit + 1 }),
        svc.notificationCounts(scope),
      ]);
      const page = rows.slice(0, query.limit);
      const items = options.decorateNotifications ? await options.decorateNotifications(principal.orgId, page) : page;
      const last = page.at(-1);
      return {
        items,
        unreadCount: counts.all,
        counts,
        nextCursor: rows.length > query.limit && last ? last.createdAt + '|' + last.id : null,
      };
    },
  );
  server.post(
    `${prefix}/notifications/read-all`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Mark visible notifications as read',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.code(401).send();
      const body = filter
        .extend({ ids: batchIds.optional(), includeOrgWide: z.boolean().optional() })
        .strict()
        .safeParse(request.body ?? {});
      if (!body.success) return reply.code(422).send({ code: 'entry.invalid_filter' });
      return svc.readAll({ ...body.data, ...(await scopeFor(request)) });
    },
  );
  server.post(
    `${prefix}/notifications/unread`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Undo a batch notification read',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.code(401).send();
      const body = z.object({ ids: batchIds }).strict().safeParse(request.body);
      if (!body.success) return reply.code(422).send({ code: 'entry.invalid_filter' });
      return svc.readAll({ ...(await scopeFor(request)), ids: body.data.ids, undo: true });
    },
  );
  for (const action of ['read', 'unread', 'save', 'archive'] as const)
    server.post(
      `${prefix}/notifications/:id/${action}`,
      {
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Update own notification: ' + action,
          },
        },
      },
      async (request, reply) => {
        if (!request.fasrunPrincipal) return reply.code(401).send();
        const body = z
          .object({ saved: z.boolean().optional(), archived: z.boolean().optional() })
          .safeParse(request.body ?? {});
        if (!body.success) return reply.code(400).send();
        const change =
          action === 'save'
            ? { saved: body.data.saved ?? true }
            : action === 'archive'
              ? { archived: body.data.archived ?? true }
              : { read: action === 'read' };
        return svc.updateNotification(await scopeFor(request), (request.params as { id: string }).id, change);
      },
    );

  server.get(
    `${prefix}/notification-preferences`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List notification delivery preferences for the authenticated caller',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const memberId = principal.memberId ?? principal.principalId;
      const items = await svc.listPreferences(principal.orgId, memberId);
      const availableChannels = (await options.availableChannels?.(principal.orgId, memberId)) ?? {
        workbench: true,
        feishu: false,
        email: false,
      };
      return reply.status(200).send({ items, availableChannels });
    },
  );

  server.put(
    `${prefix}/notification-preferences`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Update notification channels for an event type (mandatory items cannot be disabled)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const body = (request.body ?? {}) as { eventType?: string; channels?: string[]; mandatory?: boolean };
      const memberId = principal.memberId ?? principal.principalId;
      if (
        typeof body.eventType !== 'string' ||
        !body.eventType.trim() ||
        !Array.isArray(body.channels) ||
        body.channels.some((c) => !['workbench', 'email', 'feishu'].includes(c))
      )
        return reply.code(422).send();
      const saved = await svc.upsertPreference({
        orgId: principal.orgId,
        memberId,
        eventType: body.eventType ?? '',
        channels: Array.isArray(body.channels) ? body.channels : [],

        actorId: memberId,
      });
      return reply.status(200).send(saved);
    },
  );

  server.get(
    `${prefix}/team-pending-limits`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List team pending-decision limits in the caller organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const scope = options.teamScope?.(request),
        teams = await options.visibleTeams?.(request);
      const items = (await svc.listTeamPendingLimits(principal.orgId)).filter(
        (row) => (!scope || scope === row.teamId) && (!teams || teams.includes(row.teamId)),
      );
      const teamId = (request.query as { teamId?: string }).teamId || scope;
      if (!teamId) return reply.status(200).send({ items });
      if (
        (scope && teamId !== scope) ||
        (teams && !teams.includes(teamId)) ||
        (options.canManageTeam && !(await options.canManageTeam(request, teamId)))
      )
        return reply.code(403).send();
      const capacity = await svc.checkTeamPendingDecisionCapacity(principal.orgId, teamId, 'proactive');
      return reply.status(200).send({ items: items.filter((row) => row.teamId === teamId), capacity });
    },
  );

  server.put(
    `${prefix}/team-pending-limits/:teamId`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Configure a team pending-decision limit (default memberCount * 5)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const params = request.params as { teamId: string };
      const scope = options.teamScope?.(request),
        teams = await options.visibleTeams?.(request);
      if (
        (scope && scope !== params.teamId) ||
        (teams && !teams.includes(params.teamId)) ||
        (options.canManageTeam && !(await options.canManageTeam(request, params.teamId)))
      )
        return reply.status(403).send({ code: 'entry.team_forbidden' });
      const body = (request.body ?? {}) as { memberCount?: number; maxPendingDecisions?: number };
      if (
        body.maxPendingDecisions !== undefined &&
        (!Number.isSafeInteger(body.maxPendingDecisions) ||
          body.maxPendingDecisions < 1 ||
          body.maxPendingDecisions > 2147483647)
      )
        return reply.code(422).send({ detail: '待决定上限必须为正整数' });
      const saved = await svc.configureTeamPendingLimit({
        orgId: principal.orgId,
        teamId: params.teamId,
        memberCount: body.memberCount ?? 1,
        ...(body.maxPendingDecisions !== undefined ? { maxPendingDecisions: body.maxPendingDecisions } : {}),
        actorId: principal.memberId ?? principal.principalId,
        requestId: String(request.id),
      });
      return reply.status(200).send(saved);
    },
  );

  server.get(
    `${prefix}/events/stream`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Subscribe to org-scoped real-time SSE stream for todos, notifications, and execution events',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const actor = principal.memberId ?? principal.principalId;
      const scope = options.teamScope?.(request);
      const { workId } = request.query as { workId?: string };
      if (workId !== undefined && (!workId || !(await options.canViewWork?.(request, workId))))
        return reply.status(403).send({ status: 403 });
      const last = request.headers['last-event-id'];
      const since = typeof last === 'string' && /^\d+$/.test(last) ? Number(last) : NaN;
      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      raw.write(': connected\n\n');

      const ping = setInterval(() => raw.write(': ping\n\n'), 25000);
      let queue = Promise.resolve();
      const unsubscribe = options.eventHub.subscribe(
        principal.orgId,
        (event) => {
          if (raw.writableEnded || raw.destroyed) return;
          const { teamId, assigneeMemberIds, recipientMemberId, escalatedToMemberIds } = event.payload;
          if (workId && event.payload['workId'] !== workId) return;
          if (event.payload['visibility'] === 'private_only' && recipientMemberId !== actor) return;
          if (event.type.startsWith('notification.')) {
            if (recipientMemberId !== actor || (scope && teamId && teamId !== scope)) return;
          } else {
            if (typeof teamId !== 'string' || !teamId || (scope && scope !== teamId)) return;
            if (
              (event.type.startsWith('todo.') || event.type.startsWith('inbox.')) &&
              (!Array.isArray(assigneeMemberIds) || !assigneeMemberIds.includes(actor)) &&
              (!Array.isArray(escalatedToMemberIds) || !escalatedToMemberIds.includes(actor))
            )
              return;
          }
          queue = queue
            .then(async () => {
              if (typeof teamId === 'string') {
                const teams = await options.visibleTeams?.(request);
                if (teams && !teams.includes(teamId)) return;
              }
              const ref = event.payload['workId'];
              // Inbox events use the recipient ACL above. Only Work subscriptions and Work data require work.view.
              if (
                (workId || /^(session|execution|work)\./.test(event.type)) &&
                typeof ref === 'string' &&
                options.canViewWork &&
                !(await options.canViewWork(request, ref))
              )
                return;
              if (!raw.destroyed && !raw.writableEnded)
                raw.write(`id: ${String(event.seq)}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
            })
            .catch(() => {
              raw.destroy();
            });
        },
        Number.isSafeInteger(since) && since >= 0 ? since : undefined,
      );

      raw.on('close', () => {
        clearInterval(ping);
        unsubscribe();
      });
      return reply;
    },
  );
}

/** Registers versioned documentation endpoints (`/docs/llms.txt`, `/docs/llms-full.txt`, `/docs/search`) (SF-8 T008, D-8, R-entry-007.S2). */
export function registerEntryDocsRoutes(server: FastifyInstance, options: RegisterEntryDocsRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const artifacts = options.docsService.generateLlmsArtifacts();

  server.get(
    `${prefix}/docs/llms.txt`,
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Serve versioned llms.txt index for coding agents and IDEs',
        },
      },
    },
    (_request, reply) => reply.status(200).type('text/plain; charset=utf-8').send(artifacts.llmsTxt),
  );

  server.get(
    `${prefix}/docs/llms-full.txt`,
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Serve full versioned llms-full.txt product, OpenAPI, auth, MCP, CLI, and error reference',
        },
      },
    },
    (_request, reply) => reply.status(200).type('text/plain; charset=utf-8').send(artifacts.llmsFullTxt),
  );

  server.get(
    `${prefix}/docs/search`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Search versioned Fasrun documentation matching MCP entry.search_docs',
        },
      },
    },
    (request, reply) => {
      const query = request.query as {
        q?: string;
        query?: string;
        category?: string;
        version?: string;
        limit?: string;
      };
      const searchText = (query.query ?? query.q ?? '').trim();
      if (!searchText) {
        return reply.status(422).type('application/problem+json').send({
          type: 'https://fasrun.dev/errors/entry.docs_query_required',
          title: 'Validation failed',
          status: 422,
          code: 'entry.docs_query_required',
          detail: 'Query parameter "q" or "query" must be non-empty',
        });
      }
      const category =
        query.category && (DOC_CATEGORIES as readonly string[]).includes(query.category)
          ? (query.category as DocCategory)
          : undefined;
      const parsedLimit = query.limit ? Number(query.limit) : undefined;
      const limit =
        parsedLimit !== undefined && Number.isInteger(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 20
          ? parsedLimit
          : undefined;
      const result = options.docsService.searchDocs({
        query: searchText,
        ...(category ? { category } : {}),
        ...(query.version ? { version: query.version } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      return reply.status(200).send(result);
    },
  );
}
