import { expect, it } from 'vitest';
import {
  UpdateTeamExecutionPolicySchema,
  resolveAutopilotPolicy,
  DEFAULT_TEAM_EXECUTION_POLICY,
} from '@fasrun/plugin-orchestration-common';
import { createMemoryTeamExecutionPolicyRepository } from '../infrastructure/team-execution-policy.js';
it('inherits missing keys, clamps a weaker team, and retains tighter local overrides', async () => {
  const patch = { autopilot: { maxIterationsCap: 12 } };
  expect(UpdateTeamExecutionPolicySchema.parse(patch)).toEqual(patch);
  const org = {
    enabled: false,
    forceFreezeEvalFiles: true,
    requireIndependentReview: true,
    maxIterationsCap: 10,
    maxParallelBranchesCap: 2,
    maxRunCostUsdCap: 1,
    maxPerIterationTimeoutSecCap: 60,
  };
  const repo = createMemoryTeamExecutionPolicyRepository();
  const input = { orgId: 'org', teamId: 'team', updatedByMemberId: 'member', ...DEFAULT_TEAM_EXECUTION_POLICY };
  await repo.upsertTeamExecutionPolicy(input);
  expect(resolveAutopilotPolicy(org, (await repo.getTeamExecutionPolicy('org', 'team'))?.autopilot).autopilot).toEqual(
    org,
  );
  const weak = {
    enabled: true,
    forceFreezeEvalFiles: false,
    requireIndependentReview: false,
    maxIterationsCap: 11,
    maxParallelBranchesCap: 3,
    maxRunCostUsdCap: 2,
    maxPerIterationTimeoutSecCap: 61,
  };
  const result = resolveAutopilotPolicy(org, weak);
  expect(result.autopilot).toEqual(org);
  expect(result.clampedFields).toHaveLength(7);
  expect(resolveAutopilotPolicy(org, { maxIterationsCap: 3 }).autopilot).toEqual({ ...org, maxIterationsCap: 3 });
});

it('does not let undefined team options erase an explicit organization default', () => {
  const org = { maxIterationsCap: 4, forceFreezeEvalFiles: false };
  expect(
    resolveAutopilotPolicy(org, { maxIterationsCap: undefined, forceFreezeEvalFiles: undefined }).autopilot,
  ).toMatchObject(org);
});
