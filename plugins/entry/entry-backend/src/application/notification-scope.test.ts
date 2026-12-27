import Fastify from 'fastify';
import type { NotificationScope, TodoNotificationService } from '@fasrun/plugin-entry-node';
import { createEntryEventStreamHub } from './event-stream-hub.js';
import { registerEntryTodoNotificationRoutes } from './entry-routes.js';
import { describe, it, expect } from 'vitest';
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
    const result = await server.inject('/notifications?teamId=B&includeOrgWide=false');
    expect(result.json()).toMatchObject({ items: [{ teamId: 'A' }, { teamId: null }], unreadCount: 2 });
    const bulk = await server.inject({ url: '/notifications/read-all', method: 'POST', payload: { teamId: 'B' } });
    expect(bulk.json<{ updatedCount: number }>().updatedCount).toBe(2);
    expect(rows.map((n) => n.read)).toEqual([true, false, true]);
  } finally {
    await server.close();
  }
});
