import { DEFAULT_TEAM_EXECUTION_POLICY, teamBudgetAction } from '@fasrun/plugin-orchestration-common';
import { expect, it } from 'vitest';
import { createMemoryTeamExecutionPolicyRepository } from './team-execution-policy.js';

it('isolates policy versions by organization and team and applies P1 exemptions only at the budget threshold', async () => {
  const repo = createMemoryTeamExecutionPolicyRepository();
  const input = {
    ...DEFAULT_TEAM_EXECUTION_POLICY,
    orgId: 'a',
    teamId: 't',
    updatedByMemberId: 'm',
    defaultPriority: 'P1' as const,
  };
  const first = await repo.upsertTeamExecutionPolicy(input);
  expect(await repo.getTeamExecutionPolicy('b', 't')).toBeUndefined();
  expect(await repo.getTeamExecutionPolicy('a', 'other')).toBeUndefined();
  expect(teamBudgetAction(first, 94.99, 100)).toBe('normal');
  expect(teamBudgetAction(first, 95, 100)).toBe('approval');
  expect(teamBudgetAction(first, 82, 100, { allowP1BudgetExempt: true, budgetDowngradeThresholdPct: 82 })).toBe(
    'approval',
  );
  expect(teamBudgetAction(first, 95, 100, { allowP1BudgetExempt: false, budgetDowngradeThresholdPct: 95 })).toBe(
    'downgrade',
  );
  expect(teamBudgetAction(DEFAULT_TEAM_EXECUTION_POLICY, 95, 100)).toBe('downgrade');
  const second = await repo.upsertTeamExecutionPolicy({ ...input, budgetDowngradeExemptP1: false });
  expect(await repo.listTeamExecutionPolicies('a')).toEqual([second]);
  expect(second).toMatchObject({ id: first.id, version: 2 });
  expect(teamBudgetAction(second, 95, 100)).toBe('downgrade');
});
