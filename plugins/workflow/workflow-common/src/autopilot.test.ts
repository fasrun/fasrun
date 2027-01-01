import { it, expect } from 'vitest';
import {
  AutopilotConfigSchema,
  AutopilotPolicyCeilingSchema,
  checkFrozenFileIntegrity,
  clampAutopilotConfigByPolicy,
  evaluateAutopilotStopReason,
  evaluateRatchetDecision,
  isStrictlyBetterMetric,
} from './autopilot.js';

const config = AutopilotConfigSchema.parse({
  enabled: true,
  verificationMode: 'ai_auto',
  acceptanceCriteria: '降低延迟',
  metricName: 'p99_ms',
  direction: 'minimize',
  targetValue: 40,
});
const input = {
  ...config,
  frozenChecksumOk: true,
  executorModel: 'writer',
  reviewerModel: 'reviewer',
  reviewPassed: true,
  testsPassed: true,
  baselineMetric: 52,
  currentBest: 38.2,
  metricValue: 39.4,
};
it('discards #8 even when it meets the target after a better #7', () => {
  expect(evaluateRatchetDecision(input)).toEqual({
    status: 'discarded',
    discardReason: 'not_better_than_best',
    improved: false,
    bestMetricAfter: 38.2,
  });
  expect(evaluateRatchetDecision({ ...input, metricValue: 38.2 }).status).toBe('discarded');
  expect(evaluateRatchetDecision({ ...input, metricValue: 53 }).discardReason).toBe('metric_regression');
  expect(evaluateRatchetDecision({ ...input, metricValue: 37 })).toMatchObject({ status: 'kept', bestMetricAfter: 37 });
  expect(evaluateRatchetDecision({ ...input, ratchetKeepBetterOnly: false }).status).toBe('kept');
  expect(isStrictlyBetterMetric(4, 3, 'maximize')).toBe(true);
  expect(isStrictlyBetterMetric(3, 3, 'maximize')).toBe(false);
});
it('detects added, changed and missing files, prioritizes integrity before test, review and metrics', () => {
  expect(checkFrozenFileIntegrity({ a: 'a', b: 'b' }, { b: 'c', c: 'c' })).toEqual({
    ok: false,
    violatedPaths: ['a', 'b', 'c'],
  });
  expect(checkFrozenFileIntegrity({ x: 'abc' }, { x: 'abc' }).ok).toBe(true);
  expect(evaluateRatchetDecision({ ...input, frozenChecksumOk: false, crashed: true }).discardReason).toBe(
    'frozen_file_violation',
  );
  expect(evaluateRatchetDecision({ ...input, crashed: true, testsPassed: false }).discardReason).toBe('crashed');
  expect(evaluateRatchetDecision({ ...input, timedOut: true })).toMatchObject({
    status: 'crashed',
    discardReason: 'timeout',
  });
  expect(evaluateRatchetDecision({ ...input, testsPassed: false }).discardReason).toBe('test_failed');
  for (const overrides of [{ reviewerModel: 'writer' }, { reviewerModel: null }, { reviewPassed: false }]) {
    expect(evaluateRatchetDecision({ ...input, ...overrides, metricValue: 30 }).discardReason).toBe(
      'independent_review_rejected',
    );
  }
});
it('enforces all four stop limits and safe defaults', () => {
  expect(config.stopLimits).toEqual({
    maxIterations: 20,
    maxRunCostUsd: 5,
    perIterationTimeoutSec: 300,
    patienceNoImprove: 4,
  });
  const s = { bestAttemptNo: 1, bestMetric: 41, totalAttempts: 1, accumulatedCostUsd: 0, consecutiveNoImprove: 0 };
  expect(evaluateAutopilotStopReason(s, config)).toBeNull();
  expect(evaluateAutopilotStopReason({ ...s, totalAttempts: 20 }, config)).toBe('max_iterations');
  expect(evaluateAutopilotStopReason({ ...s, accumulatedCostUsd: 5 }, config)).toBe('budget_cap_exceeded');
  expect(evaluateAutopilotStopReason({ ...s, consecutiveNoImprove: 4 }, config)).toBe('patience_exhausted');
  expect(evaluateAutopilotStopReason({ ...s, bestMetric: 40 }, config)).toBe('target_reached_waiting_merge');
  expect(evaluateAutopilotStopReason(s, { ...config, direction: 'maximize' })).toBe('target_reached_waiting_merge');
});
it('clamps all policy dimensions without mutating input', () => {
  const r = clampAutopilotConfigByPolicy(
    { ...config, freezeEvalFiles: false, independentReview: false },
    AutopilotPolicyCeilingSchema.parse({
      enabled: false,
      maxIterationsCap: 3,
      maxPerIterationTimeoutSecCap: 40,
      maxParallelBranchesCap: 2,
      maxRunCostUsdCap: 1,
    }),
  );
  expect(r.clampedFields).toHaveLength(7);
  expect(r.config).toMatchObject({
    enabled: false,
    freezeEvalFiles: true,
    independentReview: true,
    parallelBranches: 2,
    stopLimits: { maxIterations: 3, maxRunCostUsd: 1, perIterationTimeoutSec: 40 },
  });
  expect(config.stopLimits.maxIterations).toBe(20);
  expect(AutopilotConfigSchema.safeParse({ ...config, immutableEvalPaths: ['../escape'] }).success).toBe(false);
});

it('does not promote a baseline or replace a better result in non-ratchet mode', () => {
  expect(evaluateRatchetDecision({ ...input, ratchetKeepBetterOnly: false })).toMatchObject({
    improved: false,
    bestMetricAfter: 38.2,
    status: 'kept',
  });
  const baseline = {
    bestMetric: 39,
    bestAttemptNo: 0,
    totalAttempts: 1,
    consecutiveNoImprove: 1,
    accumulatedCostUsd: 0,
  };
  expect(evaluateAutopilotStopReason(baseline, config)).toBeNull();
  expect(
    evaluateAutopilotStopReason({ ...baseline, totalAttempts: 20, accumulatedCostUsd: 5, bestAttemptNo: 20 }, config),
  ).toBe('target_reached_waiting_merge');
});
it('allows ordinary metric capture but rejects invalid, recursive or backtracking patterns', () => {
  for (const metricRegex of ['[', '(a+)+', '(a|aa)*', '(a)\\1', '(\\d*){2,}', '.*foo.*', '(a+)?+'])
    expect(AutopilotConfigSchema.safeParse({ ...config, metricRegex }).success).toBe(false);
  expect(AutopilotConfigSchema.safeParse({ ...config, metricRegex: 'p99=(\\d+(?:\\.\\d+)?)' }).success).toBe(true);
});
