// HTTP & SSE routes for separated todos, notifications, preferences, team pending limits, versioned docs, and real-time event stream (SF-7 T004, SF-8 T008, D-4, D-8, R-entry-004, R-entry-007).
import { isFasrunError, toProblemDetails, redactSecrets, redactSecretString } from '@fasrun/contracts-core';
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
  isOrgAdmin?: (request: FastifyRequest) => Promise<boolean>;
  visibleTeams?: (request: FastifyRequest) => Promise<readonly string[] | undefined>;
  canManageTeam?: (request: FastifyRequest, teamId: string) => Promise<boolean>;
  decorateNotifications?: (orgId: string, items: readonly NotificationItem[]) => Promise<readonly NotificationItem[]>;
  canViewTeam?: (request: FastifyRequest, teamId: string) => Promise<boolean>;
  decorateTodos?: (orgId: string, items: readonly TodoItem[]) => Promise<unknown[]>;
  readonly prefix?: string;
  readonly todoNotificationService: TodoNotificationService;
  readonly eventHub: EntryEventStreamHub;
  readonly teamScope?: (request: FastifyRequest) => string | null | undefined;
  readonly resolveActorName?: (orgId: string, memberId: string) => Promise<string | undefined>;
}

export function registerEntryTodoNotificationRoutes(
  server: FastifyInstance,
  options: RegisterEntryTodoNotificationRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.todoNotificationService;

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
        selectedOptionId?: string;
        answerText?: string;
        freeTextAnswer?: string;
        adoptedRecommendation?: boolean;
        decision?: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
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
      if (!todo.assigneeMemberIds.includes(actorId) && !todo.escalatedToMemberIds?.includes(actorId))
        return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
      const card = todo.decisionCard;
      const note = typeof effectiveAnswerText === 'string' ? effectiveAnswerText.trim() : '';
      const recommendation = card.recommendedOptionId ?? card.options.find((o) => o.recommended)?.id;
      const selected =
        body.selectedOptionId ?? (effectiveDecision === 'adopt_recommendation' ? recommendation : undefined);
      const choice = card.options.find((o) => o.id === selected);
      if (
        (body.selectedOptionId !== undefined && !choice) ||
        ((effectiveDecision === 'approve' || effectiveDecision === 'reject') && !choice) ||
        (!choice && (!card.allowFreeTextAnswer || !note)) ||
        (effectiveAnswerText !== undefined && typeof effectiveAnswerText !== 'string') ||
        (note && !card.allowFreeTextAnswer && !choice?.requireNote) ||
        (choice?.requireNote && !note) ||
        (choice?.danger && body.confirmedRisk !== true) ||
        (effectiveDecision === 'adopt_recommendation' && (!choice || choice.id !== recommendation)) ||
        (effectiveDecision && !['approve', 'reject', 'adopt_recommendation', 'answer'].includes(effectiveDecision)) ||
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
          orgId: principal.orgId,
          todoId: params.id,
          actorId,
          actorName: resolvedName,
          channel: body.channel ?? 'workbench',
          ...(choice ? { selectedOptionId: choice.id } : {}),
          ...(note ? { answerText: note } : {}),
          ...(effectiveDecision ? { decision: effectiveDecision } : {}),
          requestId: String(request.id),
        });
      } catch (error) {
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
      const query = request.query as { unreadOnly?: string; savedOnly?: string };
      const rows = await svc.listNotifications({
        orgId: principal.orgId,
        recipientMemberId: principal.memberId ?? principal.principalId,
        unreadOnly: query.unreadOnly === 'true',
        savedOnly: query.savedOnly === 'true',
      });
      const items = options.decorateNotifications ? await options.decorateNotifications(principal.orgId, rows) : rows;
      const unreadCount = items.filter((item) => item.readAt === null).length;
      return reply.status(200).send({ items, unreadCount });
    },
  );

  server.post(
    `${prefix}/notifications/:id/read`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Mark a notification as read for the authenticated caller',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const params = request.params as { id: string };
      const updated = await svc.markNotificationRead(
        principal.orgId,
        principal.memberId ?? principal.principalId,
        params.id,
      );
      return reply.status(200).send(updated);
    },
  );

  server.post(
    `${prefix}/notifications/:id/save`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Bookmark or unbookmark a notification for the authenticated caller',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as { saved?: boolean };
      const updated = await svc.toggleNotificationSaved(
        principal.orgId,
        principal.memberId ?? principal.principalId,
        params.id,
        body.saved !== false,
      );
      return reply.status(200).send(updated);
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
      const items = await svc.listPreferences(principal.orgId, principal.memberId ?? principal.principalId);
      return reply.status(200).send({ items });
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
      return reply.status(200).send({ items });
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
      const scope = options.teamScope?.(request),
        teams = await options.visibleTeams?.(request);
      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      raw.write(': connected\n\n');

      const unsubscribe = options.eventHub.subscribe(principal.orgId, (event) => {
        if (raw.writableEnded || raw.destroyed) return;
        const { teamId, assigneeMemberIds, recipientMemberId } = event.payload;
        if (event.type.startsWith('notification.')) {
          if (recipientMemberId !== actor || (scope && teamId && teamId !== scope)) return;
        } else {
          if (
            typeof teamId !== 'string' ||
            !teamId ||
            (scope && scope !== teamId) ||
            (teams && !teams.includes(teamId))
          )
            return;
          if (
            event.type.startsWith('todo.') &&
            (!Array.isArray(assigneeMemberIds) || !assigneeMemberIds.includes(actor))
          )
            return;
        }
        raw.write(`id: ${String(event.seq)}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      });

      request.raw.on('close', () => {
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
