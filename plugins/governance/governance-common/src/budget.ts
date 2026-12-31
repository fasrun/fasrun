// Hierarchical budget management, cost reconciliation, and release contracts (SF-8 T001, D-1, R-governance-001).
import { z } from 'zod';

export const BUDGET_SCOPE_TYPES = ['organization', 'team', 'project', 'member'] as const;
export type BudgetScopeType = (typeof BUDGET_SCOPE_TYPES)[number];

/** Ordering rank from broadest (0) to narrowest (3) for parent/child limit enforcement. */
export const BUDGET_SCOPE_RANK: Readonly<Record<BudgetScopeType, number>> = {
  organization: 0,
  team: 1,
  project: 2,
  member: 3,
};

export const BUDGET_MODES = ['warn_only', 'hard_limit'] as const;
export type BudgetMode = (typeof BUDGET_MODES)[number];

export const BUDGET_RELEASE_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type BudgetReleaseStatus = (typeof BUDGET_RELEASE_STATUSES)[number];

export const UpsertBudgetPolicyInputSchema = z
  .object({
    scopeType: z.enum(BUDGET_SCOPE_TYPES),
    scopeRefId: z.string().min(1).max(200),
    parentPolicyId: z.string().min(1).max(200).nullable().optional(),
    currency: z.string().min(3).max(10).default('USD'),
    monthlyLimit: z.number().positive().finite(),
    mode: z.enum(BUDGET_MODES).default('warn_only'),
    warnThresholdPct: z.number().int().min(1).max(100).default(80),
    hardThresholdPct: z.number().int().min(1).max(100).default(100),
    downgradeModelProfile: z.string().min(1).max(120).nullable().optional(),
  })
  .strict();

export type UpsertBudgetPolicyInput = z.infer<typeof UpsertBudgetPolicyInputSchema>;

export interface BudgetPolicyRecord {
  readonly id: string;
  readonly orgId: string;
  readonly scopeType: BudgetScopeType;
  readonly scopeRefId: string;
  readonly parentPolicyId: string | null;
  readonly currency: string;
  /** Numeric USD limit serialized with exact precision (persisted as numeric(18,6)). */
  readonly monthlyLimit: number;
  readonly mode: BudgetMode;
  readonly warnThresholdPct: number;
  readonly hardThresholdPct: number;
  readonly downgradeModelProfile: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface BudgetUsageSummary {
  readonly policy: BudgetPolicyRecord;
  /** Team API USD spend reconciled from model call records (personal subscription NEVER included). */
  readonly teamApiSpendUsd: number;
  readonly usagePct: number;
  readonly teamApiCallCount: number;
  /** Personal subscription call count tracked separately with zero monetary cost. */
  readonly personalSubscriptionCallCount: number;
  readonly personalSubscriptionTokens: number;
  readonly warnTriggered: boolean;
  readonly hardLimitTriggered: boolean;
}

export const EvaluateExecutionBudgetInputSchema = z
  .object({
    orgId: z.string().min(1),
    teamId: z.string().min(1).optional(),
    projectId: z.string().min(1).optional(),
    memberId: z.string().min(1).optional(),
    workId: z.string().min(1),
    executionId: z.string().min(1),
    callMode: z.enum(['team_api', 'personal_subscription']),
    estimatedCostUsd: z.number().nonnegative().finite().default(0),
    allowDowngrade: z.boolean().default(true),
    actorId: z.string().min(1),
    requestId: z.string().min(1),
  })
  .strict();

export type EvaluateExecutionBudgetInput = z.infer<typeof EvaluateExecutionBudgetInputSchema>;

export type BudgetEvaluationAction = 'allow' | 'warn' | 'downgrade' | 'require_release';

export interface BudgetEvaluationResult {
  readonly allowed: boolean;
  readonly action: BudgetEvaluationAction;
  readonly personalSubscriptionExcluded: boolean;
  readonly matchedPolicyId?: string;
  readonly matchedScopeType?: BudgetScopeType;
  readonly currentSpendUsd: number;
  readonly projectedSpendUsd: number;
  readonly monthlyLimitUsd?: number;
  readonly downgradeModelProfile?: string;
  readonly releaseId?: string;
  readonly reason?: string;
}

export interface BudgetReleaseRecord {
  readonly estimatedCostUsd?: number;
  readonly projectedSpendUsd?: number;
  readonly monthlyLimitUsd?: number;
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly budgetPolicyId: string;
  readonly requestedBy: string;
  readonly approvedBy: string | null;
  readonly status: BudgetReleaseStatus;
  readonly reason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const DecideBudgetReleaseInputSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    reason: z.string().min(1).max(500).optional(),
  })
  .strict();

export type DecideBudgetReleaseInput = z.infer<typeof DecideBudgetReleaseInputSchema>;

/** Raw cost sample supplied by connect/orchestration for budget reconciliation. */
export interface GovernanceCostSample {
  readonly workId: string;
  readonly executionId: string;
  readonly teamId?: string | null;
  readonly projectId?: string | null;
  readonly memberId?: string | null;
  readonly callMode: 'team_api' | 'personal_subscription';
  readonly costUsd: number;
  readonly tokens: number;
}
