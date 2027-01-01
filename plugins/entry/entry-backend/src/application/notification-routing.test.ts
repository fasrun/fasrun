import { it, expect } from 'vitest';
import { routeNotification } from './notification-routing.js';
it('preserves mandatory channels despite overnight silence and empty overrides', () => {
  const now = new Date('2026-01-01T01:00Z');
  const p = {
    rules: [{ topic: '*', severity: '*' as const, channels: [] }],
    quietHours: { enabled: true, startHour: 22, endHour: 8, timeZone: 'UTC' },
  };
  for (const topic of ['governance.budget.hard', 'todo.policy_confirm', 'todo.escalated', 'human_gate.escalated'])
    expect(routeNotification([p], topic, 'error', now)).toBeUndefined();
  expect(routeNotification([p], 'work.created', 'info', now)?.channels).toEqual(['in_app']);
  expect(
    routeNotification(
      [{ rules: [{ topic: 'work', severity: 'error', channels: ['email'] }] }, p],
      'work.failed',
      'error',
      now,
    )?.channels,
  ).toEqual(['email']);
});
