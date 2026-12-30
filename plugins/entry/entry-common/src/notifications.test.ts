import { expect, it } from 'vitest';
import {
  mandatoryDelivery,
  mandatoryNotification,
  canUnsubscribe,
  defaultNotificationChannels,
  normalizeNotificationEventType,
} from './index.js';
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

it('keeps budget thresholds and release approvals mandatory under the same preference', () => {
  for (const topic of ['governance.budget', 'todo.release_approval']) {
    expect(normalizeNotificationEventType(topic)).toBe('governance.budget');
    expect(mandatoryDelivery(topic)).toBe(true);
    expect(mandatoryNotification(topic)).toBe(true);
    expect(defaultNotificationChannels(topic)).toEqual(['workbench', 'email']);
    expect(defaultNotificationChannels(topic, true)).toContain('feishu');
    expect(canUnsubscribe({ deactivatedAt: null }, topic)).toBe(false);
  }
});
