import Fastify from 'fastify';
import type { NotificationScope, TodoNotificationService } from '@fasrun/plugin-entry-node';
import { createEntryEventStreamHub } from './event-stream-hub.js';
import { registerEntryTodoNotificationRoutes } from './entry-routes.js';
import { createTodoNotificationService } from './todo-notification-service.js';
import { createM3EntryMcpTools } from './m3-mcp-tools.js';
import { describe, it, expect, vi } from 'vitest';
import {
  canUnsubscribe,
  defaultNotificationChannels,
  normalizeNotificationEventType,
  NotificationActionUrlSchema,
} from '@fasrun/plugin-entry-common';
describe('notification scope and safety', () => {
  it('rejects external, protocol-relative and ambiguous destinations', () => {
    for (const target of ['//evil.com', 'https://evil.com', '/\\evil.com', '/\t/evil.com', '/' + 'a'.repeat(512)])
      expect(NotificationActionUrlSchema.safeParse(target).success).toBe(false);
    expect(NotificationActionUrlSchema.parse('/?profile=pat')).toBe('/?profile=pat');
  });
  it('keeps mandatory topics and inactive accounts out of one-click opt out', () => {
    const member = { deactivatedAt: null };
    for (const topic of ['security.account', 'member.welcome', 'todo.escalated'])
      expect(canUnsubscribe(member, topic)).toBe(false);
    expect(canUnsubscribe({ deactivatedAt: new Date() }, 'todo.review')).toBe(false);
    expect(canUnsubscribe(member, 'todo.review')).toBe(true);
    expect(normalizeNotificationEventType('todo.work_transfer')).toBe('todo.review');
    expect(defaultNotificationChannels('todo.review')).toEqual(['workbench']);
    expect(defaultNotificationChannels('security.account')).toEqual(['workbench', 'email']);
  });
});

it('pins reads, counts and read-all to the active team even with conflicting filters', async () => {
  const server = Fastify();
  const rows = [
    { teamId: 'A', read: false },
    { teamId: 'B', read: false },
    { teamId: null, read: false },
  ];
  const select = (s: NotificationScope) =>
    rows.filter((row) => (row.teamId === null ? s.includeOrgWide : s.teamId === row.teamId));
  server.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunPrincipal: { orgId: 'org', memberId: 'member' } });
    done();
  });
  registerEntryTodoNotificationRoutes(server, {
    eventHub: createEntryEventStreamHub(),
    teamScope: () => 'A',
    visibleTeams: () => Promise.resolve(['A', 'B']),
    todoNotificationService: {
      listNotifications: (s: NotificationScope) => Promise.resolve(select(s)),
      notificationCounts: (s: NotificationScope) => Promise.resolve({ all: select(s).filter((n) => !n.read).length }),
      readAll: (s: NotificationScope) => {
        for (const row of select(s)) row.read = true;
        return Promise.resolve({ updatedCount: select(s).length });
      },
    } as unknown as TodoNotificationService,
  });
  try {
    for (const url of ['/notifications/read-all', '/notifications/unread']) {
      for (const ids of [Array.from({ length: 201 }, (_, i) => String(i)), ['a'.repeat(65)]]) {
        expect((await server.inject({ url, method: 'POST', payload: { ids } })).statusCode).toBe(422);
      }
    }
    const result = await server.inject('/notifications?teamId=B&includeOrgWide=false');
    expect(result.json()).toMatchObject({ items: [{ teamId: 'A' }, { teamId: null }], unreadCount: 2 });
    const bulk = await server.inject({ url: '/notifications/read-all', method: 'POST', payload: { teamId: 'B' } });
    expect(bulk.json<{ updatedCount: number }>().updatedCount).toBe(2);
    expect(rows.map((n) => n.read)).toEqual([true, false, true]);
  } finally {
    await server.close();
  }
});

it('scopes the MCP items and unread total to the bound team plus personal notices', async () => {
  const listNotifications = vi.fn((scope: NotificationScope) =>
    Promise.resolve(
      ['A', 'B', null]
        .filter((team) =>
          team === null ? scope.includeOrgWide : scope.visibleTeams?.includes(team) && scope.teamId === team,
        )
        .map((team) => ({ id: team ?? 'personal', readAt: null })),
    ),
  );
  const tool = createM3EntryMcpTools({
    todoNotificationService: { listNotifications } as unknown as TodoNotificationService,
  }).find((t) => t.name === 'entry.list_notifications')!;
  const result = await tool.execute(
    {},
    {
      orgId: 'org',
      principalId: 'member',
      teamId: 'A',
      visibleTeamIds: ['A', 'B'],
      actorDisplay: 'test',
      permissions: ['work.view'],
      readOnlyMode: true,
      requestId: 'req',
    },
  );
  expect(result).toMatchObject({ items: [{ id: 'A' }, { id: 'personal' }], unreadCount: 2 });
  expect(listNotifications).toHaveBeenCalledWith(
    expect.objectContaining({
      recipientMemberId: 'member',
      teamId: 'A',
      includeOrgWide: true,
      visibleTeams: ['A', 'B'],
    }),
  );
});

it('publishes committed individual and batch updates only to the recipient', async () => {
  const eventHub = createEntryEventStreamHub();
  const publish = vi.spyOn(eventHub, 'publish');
  const pending: (() => void)[] = [];
  const service = createTodoNotificationService({
    eventHub,
    afterCommit: (cb: () => void) => pending.push(cb),
    repository: {
      updateNotification: () => Promise.resolve({ teamId: 'A' }),
      readAll: () => Promise.resolve(['two']),
      notificationCounts: () => Promise.resolve({ all: 0 }),
    },
  } as unknown as Parameters<typeof createTodoNotificationService>[0]);
  const scope = { orgId: 'org', recipientMemberId: 'member', teamId: 'A' };
  await service.updateNotification(scope, 'one', { read: true });
  await service.readAll(scope);
  expect(publish).not.toHaveBeenCalled();
  pending.forEach((cb) => cb());
  expect(publish.mock.calls).toEqual([
    ['org', 'notification.updated', { recipientMemberId: 'member', teamId: 'A' }],
    ['org', 'notification.updated', { recipientMemberId: 'member' }],
  ]);
});

it('sends direct and aggregated mandatory mail during quiet hours while deferring ordinary messages', async () => {
  const deferOutbox = vi.fn();
  const deliver = vi.fn();
  const welcome = { topic: 'member.welcome' };
  const ordinary = { topic: 'work.digest' };
  const rows = [welcome, { items: [ordinary, welcome] }, ordinary].map((payload, index) => ({
    payload,
    id: String(index),
    urgent: false,
    channel: 'email',
    recipientMemberId: 'member',
    version: 1,
    notificationIds: [],
  }));
  const service = createTodoNotificationService({
    clock: () => new Date('2026-12-20T23:00:00Z'),
    mailPreference: () =>
      Promise.resolve({ quietStart: '22:00', quietEnd: '08:00', timezone: 'UTC', urgentBypass: false }),
    repository: {
      listDueOutboxEntries: () => Promise.resolve(rows),
      deferOutbox,
      markOutboxSent: () => Promise.resolve(true),
      updateNotificationChannelStatus: vi.fn(),
    },
    outboxDelivery: { deliver },
  } as unknown as Parameters<typeof createTodoNotificationService>[0]);
  expect((await service.dispatchPendingOutbox('org')).sentIds).toEqual(['0', '1']);
  expect(deliver).toHaveBeenCalledTimes(2);
  expect(deferOutbox).toHaveBeenCalledWith('org', '2', new Date('2026-12-21T08:00:00Z'), 1);
});

it('sends one actionable notice per unique assignee with the work reference and reason', async () => {
  const insertNotification = vi.fn((row: object) => Promise.resolve(row));
  const service = createTodoNotificationService({
    audit: { record: vi.fn() },
    repository: {
      insertTodo: (input: object) => Promise.resolve({ ...input, id: 'tod_1', todoCode: 'TDO-1001-2' }),
      insertNotification,
      enqueueOutbox: vi.fn(),
      getPreference: vi.fn(),
    },
  } as unknown as Parameters<typeof createTodoNotificationService>[0]);
  for (const [kind, title, actionLabel, severity] of [
    ['merge_approval', '待确认合并', '前往确认合并', 'info'],
    ['spec_review', '待确认规格', '前往评审规格', 'info'],
    ['waiting_input', '执行器向你提问', '回复澄清', 'info'],
    ['needs_human', '执行异常需介入', '前往处理', 'warning'],
    ['release_approval', '待审批超预算放行', '前往审批', 'warning'],
  ] as const) {
    insertNotification.mockClear();
    await service.createTodo({
      orgId: 'org',
      workId: 'work',
      gateId: 'gate',
      teamId: 'team',
      kind,
      title: '测试工作',
      assigneeMemberIds: ['one', 'one'],
      decisionCard: { blockingReason: '阻塞原因', options: [] },
      actorId: 'actor',
      requestId: 'request',
    });
    expect(insertNotification.mock.calls).toMatchObject([
      [{ title, actionLabel, severity, recipientMemberId: 'one', summary: 'WRK-1001 · 测试工作 · 阻塞原因' }],
    ]);
  }
});

it('checks organization email readiness before recording any delivery, even for required mail', async () => {
  const enqueueOutbox = vi.fn();
  const emailAvailable = vi.fn().mockResolvedValue(false);
  const service = createTodoNotificationService({
    emailAvailable,
    feishuAvailable: () => Promise.resolve(false),
    repository: {
      insertNotification: (row: object) => Promise.resolve(row),
      enqueueOutbox,
      getPreference: vi.fn().mockResolvedValue({ channels: ['workbench', 'email'] }),
    },
  } as unknown as Parameters<typeof createTodoNotificationService>[0]);
  for (const topic of ['work.digest', 'governance.budget', 'todo.release_approval']) {
    const notice = await service.createNotification({
      orgId: 'org',
      recipientMemberId: 'member',
      actorId: 'system',
      topic,
      title: '通知',
      summary: '通知内容',
      severity: 'info',
    });
    expect(emailAvailable).toHaveBeenCalledWith('org', topic);
    expect(notice.actionUrl).toBeNull();
    expect(notice.channelDeliveryStatus).toEqual({ workbench: 'delivered' });
  }
  expect(enqueueOutbox).not.toHaveBeenCalled();
  for (const eventType of ['governance.budget', 'todo.release_approval']) {
    await expect(
      service.upsertPreference({
        orgId: 'org',
        memberId: 'member',
        actorId: 'member',
        eventType,
        channels: ['workbench'],
      }),
    ).rejects.toMatchObject({ code: 'FASRUN_FORBIDDEN' });
  }
});

it('scopes outbox totals by channel, masks raw errors and audits one bounded batch', async () => {
  const app = Fastify();
  let admin = false;
  const summary = { total: 67, failed: 62, pending: 2, sent: 3 };
  const summarizeOutbox = vi.fn().mockResolvedValue(summary),
    record = vi.fn(),
    retryFailedBatch = vi.fn().mockResolvedValue(50);
  const service = createTodoNotificationService({
    repository: {
      summarizeOutbox,
      retryFailedBatch,
      listOutboxEntries: () =>
        Promise.resolve(
          ['ECONNREFUSED', 'HTTP 403', 'stacktrace'].map((reason, id) => ({
            id,
            notificationIds: ['n', 'n2'],
            urgent: true,
            status: 'failed',
            lastError: reason + ' key=never-expose',
          })),
        ),
    },
    audit: { record },
  } as unknown as Parameters<typeof createTodoNotificationService>[0]);
  app.addHook('onRequest', (req, _res, done) => {
    Object.assign(req, { fasrunPrincipal: { orgId: 'o', memberId: 'admin' } });
    done();
  });
  registerEntryTodoNotificationRoutes(app, {
    eventHub: createEntryEventStreamHub(),
    todoNotificationService: service,
    isOrgAdmin: () => Promise.resolve(admin),
  });
  const retry = (limit = 50) =>
    app.inject({ method: 'POST', url: '/notification-outbox/retry-failed', payload: { channel: 'email', limit } });
  try {
    expect((await retry()).statusCode).toBe(403);
    admin = true;
    const result = await app.inject({ url: '/notification-outbox?channel=email&status=failed' });
    expect(result.json()).toMatchObject({
      summary,
      items: [
        { errorKind: 'transient', urgent: true, notificationCount: 2 },
        { errorKind: 'config' },
        { errorKind: 'unknown' },
      ],
    });
    expect(result.body).not.toMatch(/never-expose|stacktrace/);
    expect(summarizeOutbox).toHaveBeenCalledWith('o', 'email');
    expect((await retry(51)).statusCode).toBe(400);
    expect((await retry()).json()).toEqual({ count: 50 });
    expect(retryFailedBatch).toHaveBeenCalledExactlyOnceWith('o', 'email', 50, expect.any(Date));
    expect(record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ orgId: 'o', actorId: 'admin' }),
      'entry.outbox_batch_retried',
      { count: 50, channel: 'email' },
    );
  } finally {
    await app.close();
  }
});
