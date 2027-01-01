import { z } from 'zod';

export const AutopilotVerificationModeSchema = z.enum(['ai_auto', 'custom']);
export const AutopilotDirectionSchema = z.enum(['minimize', 'maximize']);
export const AutopilotRoleTerminologySchema = z.enum(['engineering', 'codename']);
export type AutopilotVerificationMode = z.infer<typeof AutopilotVerificationModeSchema>;
export type AutopilotDirection = z.infer<typeof AutopilotDirectionSchema>;
export type AutopilotRoleTerminology = z.infer<typeof AutopilotRoleTerminologySchema>;
const iterations = z.int().min(1).max(200),
  seconds = z.int().min(30).max(1800),
  dollars = z.number().min(0.1).max(500),
  branches = z.int().min(1).max(5);
export const AutopilotStopLimitsSchema = z.strictObject({
  maxIterations: iterations.default(20),
  perIterationTimeoutSec: seconds.default(300),
  maxRunCostUsd: dollars.default(5),
  patienceNoImprove: z.int().min(1).max(50).default(4),
});
export type AutopilotStopLimits = z.infer<typeof AutopilotStopLimitsSchema>;
export function isSensitiveAutopilotPath(value: string): boolean {
  return /(?:^|\/)(?:\.ssh|\.aws|\.config\/gh|\.fasrun|\.git)(?:\/|$)/i.test(value);
}
// Reject aliases instead of silently collapsing traversal or empty components.
export function normalizeAutopilotPath(value: string): string | null {
  if (
    !value ||
    value.length > 512 ||
    /[:\\\p{Cc}]/u.test(value) ||
    isSensitiveAutopilotPath(value) ||
    value.split('/').some((p) => !p || p === '.' || p === '..') ||
    ['__proto__', 'constructor', 'prototype'].includes(value)
  )
    return null;
  return value;
}
const path = z.string().refine((v) => normalizeAutopilotPath(v) !== null, '需要规范且非敏感的仓库相对路径');

// Metric capture is deliberately a subset of JS regex: no assertions, references,
// or repeated groups. Escaped characters and bracket classes are single atoms.
export function isSafeMetricRegex(value: string) {
  if (!value.length || value.length > 512 || /\\(?:[1-9]|k<)|\(\?(?!:)/.test(value)) return false;
  try {
    new RegExp(value);
  } catch {
    return false;
  }
  const pattern = value.replace(/\\.|\[(?:\\.|[^\]\\])*\]/g, 'x');
  if (/\)(?:[+*]|\{)/.test(pattern)) return false;
  return !/\{\d{5}|,\d{5}|(?:\.\*|\.\+).*(?:\.\*|\.\+)/.test(pattern);
}
const paths = z.array(path).max(500);
const hashes = z.record(path, z.string().regex(/^[0-9a-f]{64}$/)).refine((h) => Object.keys(h).length <= 500);
const label = z.string().trim().min(1).max(160);
const verification = {
  verificationMode: AutopilotVerificationModeSchema,
  acceptanceCriteria: z.string().trim().min(1).max(4000),
  verifyCommand: z.string().trim().min(1).max(512).optional(),
  metricName: label,
  metricUnit: z.string().max(32).optional(),
  metricRegex: z.string().max(512).refine(isSafeMetricRegex, '不支持的指标提取表达式').optional(),
  direction: AutopilotDirectionSchema,
  targetValue: z.number().optional(),
  immutableEvalPaths: paths.default([]),
  writablePaths: paths.default([]),
};
export const AutopilotConfigSchema = z.strictObject({
  enabled: z.boolean(),
  ...verification,
  ratchetKeepBetterOnly: z.boolean().default(true),
  freezeEvalFiles: z.boolean().default(true),
  independentReview: z.boolean().default(true),
  parallelBranches: branches.default(3),
  stopLimits: AutopilotStopLimitsSchema.prefault({}),
  roleTerminology: AutopilotRoleTerminologySchema.default('engineering'),
});
export type AutopilotConfig = z.infer<typeof AutopilotConfigSchema>;
export const AutopilotAttemptStatusSchema = z.enum(['baseline', 'running', 'kept', 'discarded', 'failed', 'crashed']);
export type AutopilotAttemptStatus = z.infer<typeof AutopilotAttemptStatusSchema>;
export const AutopilotDiscardReasonSchema = z.enum([
  'metric_regression',
  'not_better_than_best',
  'test_failed',
  'frozen_file_violation',
  'independent_review_rejected',
  'timeout',
  'crashed',
]);
export type AutopilotDiscardReason = z.infer<typeof AutopilotDiscardReasonSchema>;
const runId = z.string().regex(/^wfe_[0-9A-HJKMNP-TV-Z]{26}$/),
  count = z.int().nonnegative(),
  date = z.iso.datetime(),
  metric = z.number().nullable(),
  cost = z.number().nonnegative();
const status = z.enum(['running', 'paused', 'waiting_human_merge', 'completed', 'stopped', 'failed']);
const review = z.enum(['approved', 'rejected']).nullable();
export const ExperimentAttemptSchema = z.strictObject({
  id: z.string().regex(/^wfa_[0-9A-HJKMNP-TV-Z]{26}$/),
  experimentRunId: runId,
  workId: label,
  attemptNo: count,
  parentAttemptNo: count.nullable(),
  branchSlot: branches.nullable(),
  worktreeRef: label.nullable(),
  gitArchiveRef: z.string().min(1),
  executorModel: label,
  reviewerModel: label.nullable(),
  hypothesis: z.string().max(8192),
  status: AutopilotAttemptStatusSchema,
  discardReason: AutopilotDiscardReasonSchema.nullable(),
  metricValue: metric,
  metricDelta: metric,
  bestMetricAfter: metric,
  diffStat: z.string().max(4096).nullable(),
  changedFiles: paths,
  diffPatch: z.string().max(524288).nullable(),
  verifyLog: z.string().max(262144).nullable(),
  reviewDecision: review,
  reviewSummary: z.string().max(8192).nullable(),
  frozenChecksumOk: z.boolean(),
  costUsd: cost,
  durationMs: count.max(2147483647),
  createdAt: date,
  completedAt: date.nullable(),
});
export type ExperimentAttempt = z.infer<typeof ExperimentAttemptSchema>;
const counters = { baselineMetric: metric, bestMetric: metric, keptAttempts: count, totalAttempts: count };
export const ExperimentRunSchema = z.strictObject({
  id: runId,
  orgId: label,
  teamId: label,
  workId: label,
  workKey: label,
  workflowRunId: label.nullable(),
  status,
  config: AutopilotConfigSchema,
  ...counters,
  bestAttemptNo: count,
  discardedAttempts: count,
  failedAttempts: count,
  consecutiveNoImprove: count,
  accumulatedCostUsd: cost,
  pendingOperation: z
    .discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('review'), gateId: z.string().min(1), requestedBy: label }),
      z.strictObject({ kind: z.literal('command'), id: label, command: z.enum(['pause', 'resume', 'abort']) }),
    ])
    .nullable()
    .default(null),
  stopReason: z.string().nullable(),
  frozenSha256Map: hashes,
  activeBranches: z
    .array(
      z.strictObject({
        branchSlot: branches,
        worktreeRef: label,
        status: z.enum(['running', 'paused', 'stopped']),
        guidance: z.string().max(4000).nullable(),
        parentAttemptNo: count,
      }),
    )
    .max(5),
  createdAt: date,
  updatedAt: date,
});
export type ExperimentRun = z.infer<typeof ExperimentRunSchema>;
export const AutopilotWorkSummarySchema = z.strictObject({
  experimentRunId: runId,
  status,
  metricName: label,
  metricUnit: z.string().nullable(),
  ...counters,
  pendingHumanMerge: z.boolean(),
});
export type AutopilotWorkSummary = z.infer<typeof AutopilotWorkSummarySchema>;
export const VerificationPreviewRequestSchema = z.strictObject({
  ...verification,
  metricName: label.default('tests_passed'),
  direction: AutopilotDirectionSchema.default('maximize'),
  teamId: label.optional(),
  workId: label.optional(),
  repoRef: label.optional(),
  stack: z.enum(['go', 'node', 'python']).optional(),
  files: paths.default([]),
});
export const VerificationPreviewResultSchema = z.strictObject({
  derivedCommand: z.string(),
  dryRunPassed: z.boolean(),
  durationMs: count,
  baselineMetric: metric,
  testsPassedCount: count,
  testsTotalCount: count,
  suggestedFrozenPaths: paths,
  suggestedWritablePaths: paths,
  frozenSha256Map: hashes,
  warnings: z.array(z.string()),
});
export type VerificationPreviewRequest = z.infer<typeof VerificationPreviewRequestSchema>;
export type VerificationPreviewResult = z.infer<typeof VerificationPreviewResultSchema>;
const policyFields = {
  enabled: z.boolean(),
  forceFreezeEvalFiles: z.boolean(),
  requireIndependentReview: z.boolean(),
  maxIterationsCap: iterations,
  maxParallelBranchesCap: branches,
  maxPerIterationTimeoutSecCap: seconds,
  maxRunCostUsdCap: dollars,
};
// A partial update must not materialize defaults for keys inherited from the organization.
export const AutopilotPolicyOverridesSchema = z.strictObject(policyFields).partial();
export const AutopilotPolicyCeilingSchema = z.strictObject({
  enabled: policyFields.enabled.default(true),
  forceFreezeEvalFiles: policyFields.forceFreezeEvalFiles.default(true),
  requireIndependentReview: policyFields.requireIndependentReview.default(true),
  maxIterationsCap: iterations.default(200),
  maxParallelBranchesCap: branches.default(5),
  maxPerIterationTimeoutSecCap: seconds.default(1800),
  maxRunCostUsdCap: dollars.default(500),
});
export type AutopilotPolicyCeiling = z.infer<typeof AutopilotPolicyCeilingSchema>;
export function checkFrozenFileIntegrity(expected: Record<string, string>, actual: Record<string, string>) {
  const violatedPaths = [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .filter((p) => !Object.hasOwn(expected, p) || !Object.hasOwn(actual, p) || expected[p] !== actual[p])
    .sort();
  return { ok: violatedPaths.length === 0, violatedPaths };
}
export function isStrictlyBetterMetric(candidate: number, currentBest: number, direction: AutopilotDirection) {
  return (
    Number.isFinite(candidate) &&
    Number.isFinite(currentBest) &&
    (direction === 'minimize' ? candidate < currentBest : candidate > currentBest)
  );
}
interface DecisionInput extends Pick<
  AutopilotConfig,
  'independentReview' | 'ratchetKeepBetterOnly' | 'direction' | 'targetValue'
> {
  frozenChecksumOk: boolean;
  crashed?: boolean;
  timedOut?: boolean;
  testsPassed: boolean;
  reviewPassed: boolean;
  executorModel: string;
  reviewerModel: string | null;
  metricValue: number | null;
  currentBest: number | null;
  baselineMetric: number | null;
}
export function evaluateRatchetDecision(
  i: DecisionInput,
): Pick<ExperimentAttempt, 'status' | 'discardReason' | 'bestMetricAfter'> & { improved: boolean } {
  const reject = (status: 'failed' | 'crashed' | 'discarded', discardReason: AutopilotDiscardReason) => ({
    status,
    discardReason,
    improved: false,
    bestMetricAfter: i.currentBest,
  });
  if (!i.frozenChecksumOk) return reject('failed', 'frozen_file_violation');
  if (i.timedOut || i.crashed) return reject('crashed', i.timedOut ? 'timeout' : 'crashed');
  if (!i.testsPassed || i.metricValue === null || !Number.isFinite(i.metricValue))
    return reject('failed', 'test_failed');
  if (
    i.independentReview &&
    (!i.reviewPassed ||
      !i.reviewerModel?.trim() ||
      i.reviewerModel.trim().toLowerCase() === i.executorModel.trim().toLowerCase())
  )
    return reject('discarded', 'independent_review_rejected');
  const improved = i.currentBest === null || isStrictlyBetterMetric(i.metricValue, i.currentBest, i.direction);
  if (i.ratchetKeepBetterOnly && !improved)
    return reject(
      'discarded',
      i.baselineMetric !== null && isStrictlyBetterMetric(i.baselineMetric, i.metricValue, i.direction)
        ? 'metric_regression'
        : 'not_better_than_best',
    );
  return { status: 'kept', discardReason: null, improved, bestMetricAfter: improved ? i.metricValue : i.currentBest };
}
export function evaluateAutopilotStopReason(
  s: Pick<
    ExperimentRun,
    'totalAttempts' | 'accumulatedCostUsd' | 'consecutiveNoImprove' | 'bestMetric' | 'bestAttemptNo'
  >,
  config: AutopilotConfig,
) {
  const l = config.stopLimits;
  if (
    s.bestAttemptNo > 0 &&
    config.targetValue !== undefined &&
    s.bestMetric !== null &&
    (config.direction === 'minimize' ? s.bestMetric <= config.targetValue : s.bestMetric >= config.targetValue)
  )
    return 'target_reached_waiting_merge';
  if (s.totalAttempts >= l.maxIterations) return 'max_iterations';
  if (s.accumulatedCostUsd >= l.maxRunCostUsd) return 'budget_cap_exceeded';
  if (s.consecutiveNoImprove >= l.patienceNoImprove) return 'patience_exhausted';
  return null;
}
export function clampAutopilotConfigByPolicy(input: AutopilotConfig, p: AutopilotPolicyCeiling) {
  const config = { ...input, stopLimits: { ...input.stopLimits } };
  const clampedFields: string[] = [];
  if (!p.enabled && config.enabled) {
    config.enabled = false;
    clampedFields.push('enabled');
  }
  if (p.forceFreezeEvalFiles && !config.freezeEvalFiles) {
    config.freezeEvalFiles = true;
    clampedFields.push('freezeEvalFiles');
  }
  if (p.requireIndependentReview && !config.independentReview) {
    config.independentReview = true;
    clampedFields.push('independentReview');
  }
  if (config.parallelBranches > p.maxParallelBranchesCap) {
    config.parallelBranches = p.maxParallelBranchesCap;
    clampedFields.push('parallelBranches');
  }
  for (const k of ['maxIterations', 'maxRunCostUsd', 'perIterationTimeoutSec'] as const) {
    const cap = k === 'perIterationTimeoutSec' ? p.maxPerIterationTimeoutSecCap : p[`${k}Cap`];
    if (config.stopLimits[k] > cap) {
      config.stopLimits[k] = cap;
      clampedFields.push('stopLimits.' + k);
    }
  }
  return { config, clampedFields };
}
export const StartExperimentSchema = z.strictObject({
  teamId: label.optional(),
  workId: label,
  workflowRunId: label.optional(),
  config: AutopilotConfigSchema,
  baselineMetric: metric.optional(),
  frozenSha256Map: hashes.optional(),
});
export const RecordAttemptSchema = ExperimentAttemptSchema.pick({
  executorModel: true,
  hypothesis: true,
  durationMs: true,
  costUsd: true,
}).extend({
  branchSlot: branches,
  parentAttemptNo: count.optional(),
  reviewerModel: label.nullable().default(null),
  metricValue: metric.default(null),
  reviewDecision: review.default(null),
  reviewSummary: ExperimentAttemptSchema.shape.reviewSummary.default(null),
  diffStat: ExperimentAttemptSchema.shape.diffStat.default(null),
  changedFiles: z.array(z.string().max(512)).max(500).default([]),
  diffPatch: ExperimentAttemptSchema.shape.diffPatch.default(null),
  verifyLog: ExperimentAttemptSchema.shape.verifyLog.default(null),
  actualSha256Map: hashes.default({}),
  testsPassed: z.boolean(),
  crashed: z.boolean().default(false),
  timedOut: z.boolean().default(false),
});
export const GuidanceSchema = z.strictObject({ guidance: z.string().trim().min(1).max(4000) });
export const ExperimentCommandSchema = z.strictObject({ command: z.enum(['pause', 'resume', 'abort']) });
export const PromoteExperimentSchema = z.strictObject({ note: z.string().max(1000).optional() });
export const ExperimentBlobQuerySchema = z.strictObject({ includeBlobs: z.enum(['0', '1']).optional() });
export const ExperimentQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(2147483647).default(0),
  teamId: label.optional(),
  workId: label.optional(),
  status: status.optional(),
});
