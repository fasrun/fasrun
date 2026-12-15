// HTTP & SSE routes for separated todos, notifications, preferences, team pending limits, and real-time event stream (SF-7 T004, D-4, R-entry-004).
import type { TodoResolutionChannel, TodoStatus } from '@fasrun/plugin-entry-common';
import type { EntryEventStreamHub, TodoNotificationService } from '@fasrun/plugin-entry-node';
import type { FastifyInstance } from 'fastify';

export interface RegisterEntryTodoNotificationRoutesOptions {
  readonly prefix?: string;
  readonly todoNotificationService: TodoNotificationService;
  readonly eventHub: EntryEventStreamHub;
  readonly resolveActorName?: (orgId: string, memberId: string) => Promise<string | undefined>;
}

export function registerEntryTodoNotificationRoutes(
  server: FastifyInstance,
  options: RegisterEntryTodoNotificationRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.todoNotificationService;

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
      const mineOnly = query.mineOnly !== 'false';
      const memberId = principal.memberId ?? principal.principalId;
      const items = await svc.listTodos({
        orgId: principal.orgId,
        ...(mineOnly ? { memberId } : {}),
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.workId ? { workId: query.workId } : {}),
      });
      const pendingCount = items.filter((item) => item.status === 'pending').length;
      return reply.status(200).send({ items, pendingCount });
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
        decision?: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
        actorName?: string;
      };
      const actorId = principal.memberId ?? principal.principalId;
      const resolvedName =
        body.actorName?.trim() ||
        principal.actorDisplay ||
        (await options.resolveActorName?.(principal.orgId, actorId)) ||
        actorId;

      const result = await svc.resolveTodo({
        orgId: principal.orgId,
        todoId: params.id,
        actorId,
        actorName: resolvedName,
        channel: body.channel ?? 'workbench',
        ...(body.selectedOptionId ? { selectedOptionId: body.selectedOptionId } : {}),
        ...(body.answerText !== undefined ? { answerText: body.answerText } : {}),
        ...(body.decision ? { decision: body.decision } : {}),
        requestId: String(request.id),
      });
      return reply.status(200).send(result);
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
      const items = await svc.listNotifications({
        orgId: principal.orgId,
        recipientMemberId: principal.memberId ?? principal.principalId,
        unreadOnly: query.unreadOnly === 'true',
        savedOnly: query.savedOnly === 'true',
      });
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
      const saved = await svc.upsertPreference({
        orgId: principal.orgId,
        memberId,
        eventType: body.eventType ?? '',
        channels: Array.isArray(body.channels) ? body.channels : [],
        ...(body.mandatory !== undefined ? { mandatory: body.mandatory } : {}),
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
      const items = await svc.listTeamPendingLimits(principal.orgId);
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
    (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });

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
        raw.write(`id: ${String(event.seq)}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      });

      request.raw.on('close', () => {
        unsubscribe();
      });
      return reply;
    },
  );
}
