// Pre-execution cost estimate reminder, AI review findings, and check-pipeline contracts (SF-6 T010, D-10, R-orchestration-008).
import { z } from 'zod';

export const WORK_COST_ESTIMATED_TOPIC = 'orchestration.work.cost_estimated';

export interface StepCostBreakdownEntry {
  readonly stepId: string;
  readonly stepKey: string;
  readonly baseCostCents: number;
  readonly maxAttempts: number;
  readonly maxCostCents: number;
}

/** Non-blocking pre-execution cost estimate reminder emitted to the trigger member after all 5 plan validations pass. */
export interface WorkCostEstimateReminder {
  readonly orgId: string;
  readonly workId: string;
  readonly triggerMemberId: string;
  readonly cfvId: string;
  readonly estimatedTotalCostCents: number;
  readonly stepBreakdown: readonly StepCostBreakdownEntry[];
  readonly nonBlocking: true;
  readonly emittedAt: string;
}

export const AI_REVIEW_SEVERITIES = ['info', 'warning', 'blocking'] as const;
export const AiReviewSeveritySchema = z.enum(AI_REVIEW_SEVERITIES);
export type AiReviewSeverity = z.infer<typeof AiReviewSeveritySchema>;

export interface AiReviewRuleInput {
  readonly id?: string | undefined;
  readonly domain: string;
  readonly description?: string | undefined;
  readonly match_paths: readonly string[];
  readonly instructions: string;
  readonly severity: AiReviewSeverity;
}

export interface AiReviewFinding {
  readonly file: string;
  readonly line?: number | undefined;
  readonly severity: AiReviewSeverity;
  readonly ruleId?: string | undefined;
  readonly domain?: string | undefined;
  readonly message: string;
  readonly suggestion?: string | undefined;
}

/**
 * Structured output of `review.ai_review@1.0.0`.
 * Strictly informational (`event: 'COMMENT'`, `approved: false`): NEVER counts as a human PR approval (R-orchestration-008.S2).
 */
export interface AiReviewResult {
  readonly reviewKind: 'ai_review';
  readonly event: 'COMMENT';
  readonly approved: false;
  readonly passed: boolean;
  readonly blockingCount: number;
  readonly warningCount: number;
  readonly infoCount: number;
  readonly matchedRuleIds: readonly string[];
  readonly findings: readonly AiReviewFinding[];
  readonly markdownBody: string;
  readonly writebackReceiptId?: string;
}

export interface PrHumanApprovalState {
  readonly aiCountsAsApproval: false;
  readonly independentReviewerApproved: boolean;
  readonly mergeApproverApproved: boolean;
  readonly readyForHumanReview: boolean;
}

export interface ExternalCheckOutcomeItem {
  readonly adapterKey?: string | undefined;
  readonly checkName: string;
  readonly status: 'pass' | 'warn' | 'fail';
  readonly summary: string;
  readonly detailsUrl?: string | undefined;
  readonly reason?: string | undefined;
  readonly checkedAt?: string | undefined;
}

export interface CheckPipelineOutcome {
  readonly passed: boolean;
  readonly stage: 'ci' | 'execution_scope' | 'ai_review' | 'external_checks' | 'completed';
  readonly requiresRepair: boolean;
  readonly repairFeedback?: string;
  readonly ciCheck?: { readonly ok: boolean; readonly summary: string };
  readonly scopeCheck?: {
    readonly ok: boolean;
    readonly forbiddenHits: readonly unknown[];
    readonly outOfScopeFiles: readonly string[];
    readonly missingTestCases: readonly string[];
    readonly summary: string;
  };
  readonly aiReview?: AiReviewResult;
  readonly externalChecks?: {
    readonly ok: boolean;
    readonly results: readonly ExternalCheckOutcomeItem[];
    readonly summaryMarkdown: string;
  };
  readonly humanApprovalState: PrHumanApprovalState;
}
