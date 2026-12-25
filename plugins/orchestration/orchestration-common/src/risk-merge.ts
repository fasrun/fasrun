// Shared contracts for risk-graded auto-merge engine, deterministic floor, non-negative AI review delta,
// observation mode, and 5 mandatory human-approval interception classes (SF-9 T004, D-4, R-orchestration-012, TC-MRG-002, TC-MRG-003).
import { z } from 'zod';
import { AiReviewSeveritySchema, type AiReviewFinding, type AiReviewRuleInput } from './review.js';

export const MERGE_RULE_MODES = ['observe', 'auto', 'disabled'] as const;
export type MergeRuleMode = (typeof MERGE_RULE_MODES)[number];

export const MERGE_RULE_SCOPE_TYPES = ['organization', 'team'] as const;
export type MergeRuleScopeType = (typeof MERGE_RULE_SCOPE_TYPES)[number];

export const MERGE_ASSESSMENT_DECISIONS = [
  'observed_candidate',
  'auto_approved',
  'manual_required',
  'blocked_by_ai',
] as const;
export type MergeAssessmentDecision = (typeof MERGE_ASSESSMENT_DECISIONS)[number];

export const REPO_AUTONOMY_LEVELS = ['L1', 'L2', 'L3'] as const;
export type RepoAutonomyLevel = (typeof REPO_AUTONOMY_LEVELS)[number];

export const PR_KINDS = ['code', 'spec'] as const;
export type MergePrKind = (typeof PR_KINDS)[number];

export const DEFAULT_CI_CONFIG_PATH_PATTERNS = [
  '.github/workflows/',
  '.gitlab-ci.yml',
  'Jenkinsfile',
  '.circleci/',
] as const;

export const MANDATORY_MANUAL_REASONS = [
  'spec_pr',
  'ci_config_modified',
  'upstream_fork_pr',
  'high_risk_path_touched',
  'multi_repo_group_ineligible',
  'autonomy_not_l3',
  'task_spec_unconfirmed',
  'checks_not_passed',
  'score_exceeds_threshold',
  'rule_disabled',
] as const;
export type MandatoryManualReason = (typeof MANDATORY_MANUAL_REASONS)[number];

export const UpsertMergeAutoRuleInputSchema = z
  .object({
    scopeType: z.enum(MERGE_RULE_SCOPE_TYPES),
    scopeRefId: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    ruleVersion: z.string().min(1).max(32).default('1.0.0'),
    mode: z.enum(MERGE_RULE_MODES).default('observe'),
    maxRiskScore: z.number().int().min(0).max(100).default(25),
    extraHighRiskPaths: z.array(z.string().min(1).max(256)).default([]),
    orgMaxThreshold: z.number().int().min(0).max(100).optional(),
  })
  .strict();

export type UpsertMergeAutoRulePayload = z.infer<typeof UpsertMergeAutoRuleInputSchema>;

const AiReviewFindingInputSchema = z
  .object({
    file: z.string().min(1),
    line: z.number().int().positive().optional(),
    severity: AiReviewSeveritySchema,
    ruleId: z.string().optional(),
    domain: z.string().optional(),
    message: z.string().min(1),
    suggestion: z.string().optional(),
  })
  .strict();

const AiReviewRuleInputSchema = z
  .object({
    id: z.string().optional(),
    domain: z.string().min(1),
    description: z.string().optional(),
    match_paths: z.array(z.string()),
    instructions: z.string().min(1),
    severity: AiReviewSeveritySchema,
  })
  .strict();

const MultiRepoPeerSchema = z
  .object({
    repo: z.string().min(1),
    pullNumber: z.number().int().positive(),
    eligibleForAutoMerge: z.boolean(),
    reason: z.string().optional(),
  })
  .strict();

export const EvaluateMergeRiskInputSchema = z
  .object({
    workId: z.string().min(1).max(128),
    teamId: z.string().min(1).max(128),
    repo: z.string().min(1).max(256),
    pullNumber: z.number().int().positive(),
    prKind: z.enum(PR_KINDS).default('code'),
    repoAutonomyLevel: z.enum(REPO_AUTONOMY_LEVELS).default('L2'),
    isUpstreamFork: z.boolean().default(false),
    taskSpecConfirmedByHuman: z.boolean().default(true),
    allChecksPassed: z.boolean().default(true),
    changedFiles: z.array(z.string().min(1)).default([]),
    linesChanged: z.number().int().min(0).default(0),
    coverageDeltaPercent: z.number().min(-100).max(100).default(0),
    testsAddedOrModified: z.boolean().default(true),
    fasfileHighRiskPaths: z.array(z.string().min(1)).default([]),
    fasfileReviewRules: z.array(AiReviewRuleInputSchema).default([]),
    aiReview: z
      .object({
        findings: z.array(AiReviewFindingInputSchema).default([]),
        requestedScoreDelta: z.number().optional(),
        summary: z.string().optional(),
      })
      .strict()
      .default({ findings: [] }),
    multiRepoGroup: z
      .object({
        groupId: z.string().min(1),
        peers: z.array(MultiRepoPeerSchema),
      })
      .strict()
      .optional(),
  })
  .strict();

export type EvaluateMergeRiskPayload = z.infer<typeof EvaluateMergeRiskInputSchema>;

export const RecordMergeOutcomeTrackingInputSchema = z
  .object({
    reverted: z.boolean().optional(),
    linkedDefectId: z.string().min(1).max(128).nullable().optional(),
  })
  .strict();

export type RecordMergeOutcomeTrackingPayload = z.infer<typeof RecordMergeOutcomeTrackingInputSchema>;

export interface DeterministicRiskSignals {
  readonly fileCount: number;
  readonly linesChanged: number;
  readonly fileScore: number;
  readonly lineScore: number;
  readonly highRiskPathScore: number;
  readonly coverageScore: number;
  readonly missingTestScore: number;
  readonly matchedHighRiskPaths: readonly string[];
  readonly deterministicFloor: number;
}

export interface MergeAutoRuleRecord {
  readonly id: string;
  readonly orgId: string;
  readonly scopeType: MergeRuleScopeType;
  readonly scopeRefId: string;
  readonly name: string;
  readonly ruleVersion: string;
  readonly mode: MergeRuleMode;
  readonly maxRiskScore: number;
  readonly extraHighRiskPaths: readonly string[];
  readonly orgMaxThreshold: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface MergeRiskAssessmentRecord {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly teamId: string;
  readonly ruleId: string | null;
  readonly ruleName: string;
  readonly ruleVersion: string;
  readonly repo: string;
  readonly pullNumber: number;
  readonly prKind: MergePrKind;
  readonly deterministicFloor: number;
  readonly aiDelta: number;
  readonly aiBlockingIssues: number;
  readonly countsAsHumanApproval: false;
  readonly finalScore: number;
  readonly matchedHighRiskPaths: readonly string[];
  readonly matchedReviewRuleIds: readonly string[];
  readonly signals: DeterministicRiskSignals;
  readonly decision: MergeAssessmentDecision;
  readonly mandatoryManualReasons: readonly MandatoryManualReason[];
  readonly approvalComment: string | null;
  readonly enqueuedMergeQueue: boolean;
  readonly reverted: boolean;
  readonly linkedDefectId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface MergeRiskEvaluationResult {
  readonly threshold?: number;
  readonly assessment: MergeRiskAssessmentRecord;
  readonly requiresRepair: boolean;
  readonly repairFeedback?: string;
  readonly matchedFasfileRules: readonly AiReviewRuleInput[];
  readonly aiFindings: readonly AiReviewFinding[];
}
