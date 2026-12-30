import { it, expect } from 'vitest';
import {
  ConditionGroupSchema,
  CreateProactiveRuleInputSchema,
  EvaluateProactiveEventInputSchema,
} from '@fasrun/plugin-orchestration-common';
import { matchesProactiveRule, proactiveContext, guardReason } from './proactive-evaluation.js';
const event = EvaluateProactiveEventInputSchema.parse({
  teamId: 'team',
  sourceSystem: 'github',
  externalEventId: 'event',
  repo: 'org/api',
  title: 'fix',
  labels: ['Bug'],
  fields: { priority: '7', branch: 'main', severity: 'high' },
});
const rule = CreateProactiveRuleInputSchema.parse({
  teamId: 'team',
  projectId: 'project',
  name: 'Test',
  sourceSystem: 'GitHub',
  repoPattern: 'org/*',
  matchLabels: ['bug'],
});
it('bounds flat conditions and evaluates all, any, and exclusions before legacy fields', () => {
  const group = ConditionGroupSchema.parse({
    must: [
      { field: 'labels', operator: 'contains', value: 'bug' },
      { field: 'severity', operator: 'exists' },
      { field: 'priority', operator: 'gte', value: 6 },
      { field: 'priority', operator: 'lte', value: 7 },
      { field: 'branch', operator: 'neq', value: 'test' },
      { field: 'branch', operator: 'not_in', value: ['test', 'dev'] },
      { field: 'repo', operator: 'not_contains', value: 'private' },
    ],
    should: [
      { field: 'severity', operator: 'in', value: ['high', 'critical'] },
      { field: 'priority', operator: 'eq', value: 9 },
    ],
    mustNot: [{ field: 'branch', operator: 'eq', value: 'release' }],
  });
  const check = (patch: Record<string, string>) =>
    matchesProactiveRule(
      { ...rule, matchLabels: ['missing'], conditionGroup: group },
      { ...event, fields: { ...event.fields, ...patch } },
    );
  expect(check({})).toBe(true);
  expect(check({ priority: '7abc' })).toBe(false);
  expect(check({ severity: 'low' })).toBe(false);
  expect(check({ branch: 'release' })).toBe(false);
  expect(matchesProactiveRule(rule, event)).toBe(true);
  expect(ConditionGroupSchema.safeParse({ must: Array(33).fill(group.must[0]) }).success).toBe(false);
  expect(ConditionGroupSchema.safeParse({ must: [group] }).success).toBe(false);
});
it('routes scan and bug signals and enforces confidence before budget', () => {
  expect(proactiveContext(event)).toMatchObject({ workType: 'bug', specLevel: 'standard' });
  expect(proactiveContext({ ...event, fields: { ...event.fields, eventType: 'dependabot_alert' } })).toMatchObject({
    source: 'scan',
    workType: 'maintenance',
    severity: 'high',
  });
  const usage = { count: 0, duplicate: false };
  expect(guardReason(rule, event, usage, true)).toBe('below_confidence_threshold');
  expect(guardReason({ ...rule, autoMinConfidence: 'medium' }, event, usage, true)).toBe('budget_blocked');
});
