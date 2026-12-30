import { expect, it } from 'vitest';
import { defaultNotificationChannels, normalizeNotificationEventType } from './index.js';
it('only defaults actionable events to Feishu and groups grants with revocations', () => {
  for (const topic of ['identity.role_assigned', 'identity.role_revoked'])
    expect(normalizeNotificationEventType(topic)).toBe('identity.role');
  for (const topic of [
    'identity.role_assigned',
    'identity.role_revoked',
    'todo.review',
    'todo.merge_approval',
    'todo.waiting_input',
    'todo.needs_human',
    'todo.due',
    'todo.escalated',
    'todo.release_approval',
    'governance.budget',
    'environment.node',
  ]) {
    expect(defaultNotificationChannels(topic, true)).toContain('feishu');
    expect(defaultNotificationChannels(topic, false)).not.toContain('feishu');
  }
  for (const topic of ['member.welcome', 'security.account', 'work.digest'])
    expect(defaultNotificationChannels(topic, true)).toEqual(['workbench', 'email']);
  expect(defaultNotificationChannels('work.progress', true)).toEqual(['workbench']);
});
