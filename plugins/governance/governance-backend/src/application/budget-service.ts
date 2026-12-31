// Hierarchical budget management, team API cost reconciliation, auto-downgrade, and release workflow (SF-8 T001, D-1, R-governance-001, TC-SEC-012).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  BUDGET_SCOPE_RANK,
  UpsertBudgetPolicyInputSchema,
  type BudgetEvaluationResult,
  type BudgetPolicyRecord,
  type BudgetReleaseRecord,
  type BudgetUsageSummary,
  type EvaluateExecutionBudgetInput,
  type GovernanceCostSample,
} from '@fasrun/plugin-governance-common';
import type { BudgetEvaluator } from '@fasrun/plugin-governance-node';
import type { GovernanceRepository } from '../infrastructure/governance-repository.js';

export type GovernanceCostSourceFn = (orgId: string) => Promise<readonly GovernanceCostSample[]>;

export interface BudgetReleaseRequestedEvent {
  readonly orgId: string;
  readonly release: BudgetReleaseRecord;
  readonly policy: BudgetPolicyRecord;
  readonly teamId?: string;
}

// Dispatch passes its transaction-bound repository and todo writer so retries reuse the approval.
export async function requestBudgetRelease(
  options: CreateGovernanceBudgetServiceOptions,
  input: {
    orgId: string;
    teamId?: string | undefined;
    workId: string;
    executionId: string;
    actorId: string;
    requestId: string;
    policy: BudgetPolicyRecord;
    projectedSpendUsd: number;
    estimatedCostUsd?: number;
    reason: string;
  },
) {
  const {
    orgId,
    teamId,
    workId,
    executionId,
    actorId,
    requestId,
    policy,
    reason,
    projectedSpendUsd,
    estimatedCostUsd,
  } = input;
  const findPending = async () =>
    (await options.repository.listBudgetReleases(orgId, 'pending')).find(
      (r) => r.executionId === executionId && r.workId === workId,
    );
  const pending = await findPending();
  if (pending) return pending;
  let release: BudgetReleaseRecord;
  try {
    release = await options.repository.createBudgetRelease({
      orgId,
      workId,
      executionId,
      budgetPolicyId: policy.id,
      requestedBy: actorId,
      actorId,
      reason,
    });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if ([error, cause].some((e) => e && typeof e === 'object' && 'code' in e && e.code === '23505')) {
      const existing = await findPending();
      if (existing) return existing;
    }
    throw error;
  }
  await options.audit.record({ orgId, actorId, requestId }, 'governance.budget.release_requested', {
    releaseId: release.id,
    policyId: policy.id,
    scopeType: policy.scopeType,
    workId,
    executionId,
    projectedSpendUsd,
    monthlyLimit: policy.monthlyLimit,
    ...(estimatedCostUsd === undefined ? {} : { estimatedCostUsd }),
    ...(teamId ? { teamId } : {}),
  });
  await options.onBudgetReleaseRequested?.({ orgId, release, policy, ...(teamId ? { teamId } : {}) });
  return release;
}

export interface CreateGovernanceBudgetServiceOptions {
  readonly repository: GovernanceRepository;
  readonly audit: AuditService;
  readonly costSource?: GovernanceCostSourceFn;
  readonly onBudgetWarning?: (input: {
    readonly teamId?: string;
    readonly orgId: string;
    readonly policy: BudgetPolicyRecord;
    readonly projectedSpendUsd: number;
    readonly workId: string;
    readonly executionId: string;
  }) => Promise<void> | void;
  readonly onBudgetReleaseRequested?: (event: BudgetReleaseRequestedEvent) => Promise<void> | void;
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function sampleMatchesPolicy(sample: GovernanceCostSample, policy: BudgetPolicyRecord): boolean {
  switch (policy.scopeType) {
    case 'organization':
      return true;
    case 'team':
      return sample.teamId === policy.scopeRefId;
    case 'project':
      return sample.projectId === policy.scopeRefId;
    case 'member':
      return sample.memberId === policy.scopeRefId;
  }
}

function executionMatchesPolicy(input: EvaluateExecutionBudgetInput, policy: BudgetPolicyRecord): boolean {
  switch (policy.scopeType) {
    case 'organization':
      return policy.scopeRefId === input.orgId;
    case 'team':
      return input.teamId !== undefined && policy.scopeRefId === input.teamId;
    case 'project':
      return input.projectId !== undefined && policy.scopeRefId === input.projectId;
    case 'member':
      return input.memberId !== undefined && policy.scopeRefId === input.memberId;
  }
}

function summarizeSamplesForPolicy(
  policy: BudgetPolicyRecord,
  samples: readonly GovernanceCostSample[],
): BudgetUsageSummary {
  let teamApiSpendUsd = 0;
  let teamApiCallCount = 0;
  let personalSubscriptionCallCount = 0;
  let personalSubscriptionTokens = 0;

  for (const sample of samples) {
    if (!sampleMatchesPolicy(sample, policy)) continue;
    if (sample.callMode === 'personal_subscription') {
      // Personal subscription NEVER contributes monetary USD cost (R-governance-001.S2).
      personalSubscriptionCallCount += 1;
      personalSubscriptionTokens += sample.tokens;
    } else {
      teamApiSpendUsd += sample.costUsd;
      teamApiCallCount += 1;
    }
  }

  teamApiSpendUsd = roundUsd(teamApiSpendUsd);
  const usagePct = policy.monthlyLimit > 0 ? Math.round((teamApiSpendUsd / policy.monthlyLimit) * 10000) / 100 : 0;
  return {
    policy,
    teamApiSpendUsd,
    usagePct,
    teamApiCallCount,
    personalSubscriptionCallCount,
    personalSubscriptionTokens,
    warnTriggered: usagePct >= policy.warnThresholdPct,
    hardLimitTriggered: policy.mode === 'hard_limit' && usagePct >= policy.hardThresholdPct,
  };
}

export function createGovernanceBudgetService(options: CreateGovernanceBudgetServiceOptions): BudgetEvaluator {
  const loadCosts: GovernanceCostSourceFn = options.costSource ?? (() => Promise.resolve([]));

  return {
    async upsertBudgetPolicy(input) {
      const parsed = UpsertBudgetPolicyInputSchema.parse(input.payload);
      const existingPolicies = await options.repository.listBudgetPolicies(input.orgId);

      // 1. Validate explicit parentPolicyId hierarchy and limit bound
      let resolvedParent: BudgetPolicyRecord | undefined;
      if (parsed.parentPolicyId) {
        resolvedParent = existingPolicies.find((p) => p.id === parsed.parentPolicyId);
        if (!resolvedParent) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Parent budget policy "${parsed.parentPolicyId}" not found`,
            { parentPolicyId: parsed.parentPolicyId, problemCode: 'governance.budget_parent_not_found' },
          );
        }
        if (BUDGET_SCOPE_RANK[resolvedParent.scopeType] >= BUDGET_SCOPE_RANK[parsed.scopeType]) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Parent scope "${resolvedParent.scopeType}" must be broader than child scope "${parsed.scopeType}"`,
            { problemCode: 'governance.budget_invalid_hierarchy' },
          );
        }
      } else if (parsed.scopeType !== 'organization') {
        // Fallback: validate against org-level budget if one exists
        resolvedParent = existingPolicies.find((p) => p.scopeType === 'organization' && p.scopeRefId === input.orgId);
      }

      if (resolvedParent && parsed.monthlyLimit > resolvedParent.monthlyLimit) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Budget limit ${String(parsed.monthlyLimit)} ${parsed.currency} exceeds parent "${resolvedParent.scopeType}" limit ${String(resolvedParent.monthlyLimit)} ${resolvedParent.currency}`,
          {
            problemCode: 'governance.budget_exceeds_parent',
            parentPolicyId: resolvedParent.id,
            parentMonthlyLimit: resolvedParent.monthlyLimit,
            requestedMonthlyLimit: parsed.monthlyLimit,
          },
        );
      }

      // 2. Also ensure reducing a parent budget does not fall below existing child policies linked to it
      const existingSelf = existingPolicies.find(
        (p) => p.scopeType === parsed.scopeType && p.scopeRefId === parsed.scopeRefId,
      );
      if (existingSelf) {
        const exceedingChild = existingPolicies.find(
          (child) => child.parentPolicyId === existingSelf.id && child.monthlyLimit > parsed.monthlyLimit,
        );
        if (exceedingChild) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Budget limit ${String(parsed.monthlyLimit)} cannot be smaller than child policy "${exceedingChild.id}" (${String(exceedingChild.monthlyLimit)})`,
            {
              problemCode: 'governance.budget_below_child',
              childPolicyId: exceedingChild.id,
              childMonthlyLimit: exceedingChild.monthlyLimit,
            },
          );
        }
      }

      const saved = await options.repository.upsertBudgetPolicy({
        orgId: input.orgId,
        scopeType: parsed.scopeType,
        scopeRefId: parsed.scopeRefId,
        parentPolicyId: parsed.parentPolicyId ?? resolvedParent?.id ?? null,
        currency: parsed.currency,
        monthlyLimit: parsed.monthlyLimit,
        mode: parsed.mode,
        warnThresholdPct: parsed.warnThresholdPct,
        hardThresholdPct: parsed.hardThresholdPct,
        downgradeModelProfile: parsed.downgradeModelProfile ?? null,
        actorId: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'governance.budget.upserted',
        {
          policyId: saved.id,
          scopeType: saved.scopeType,
          scopeRefId: saved.scopeRefId,
          monthlyLimit: saved.monthlyLimit,
          currency: saved.currency,
          mode: saved.mode,
          previousLimit: existingSelf?.monthlyLimit ?? null,
        },
      );
      return saved;
    },

    async listBudgetUsageSummaries(orgId) {
      const [policies, samples] = await Promise.all([options.repository.listBudgetPolicies(orgId), loadCosts(orgId)]);
      return policies.map((policy) => summarizeSamplesForPolicy(policy, samples));
    },

    async evaluateExecutionBudget(input): Promise<BudgetEvaluationResult> {
      // Personal subscription NEVER counts toward USD budget or triggers monetary limits (R-governance-001.S2).
      if (input.callMode === 'personal_subscription') {
        return {
          allowed: true,
          action: 'allow',
          personalSubscriptionExcluded: true,
          currentSpendUsd: 0,
          projectedSpendUsd: 0,
          reason:
            'Personal subscription executions are tracked by subscription quota only and excluded from USD budgets.',
        };
      }

      const [policies, samples] = await Promise.all([
        options.repository.listBudgetPolicies(input.orgId),
        loadCosts(input.orgId),
      ]);

      // Evaluate from narrowest scope (member -> project -> team -> organization) so tightest limit applies first
      const matching = policies
        .filter((p) => executionMatchesPolicy(input, p))
        .sort((a, b) => BUDGET_SCOPE_RANK[b.scopeType] - BUDGET_SCOPE_RANK[a.scopeType]);

      let warnMatch: { policy: BudgetPolicyRecord; currentSpendUsd: number; projectedSpendUsd: number } | undefined;

      for (const policy of matching) {
        const summary = summarizeSamplesForPolicy(policy, samples);
        const projectedSpendUsd = roundUsd(summary.teamApiSpendUsd + input.estimatedCostUsd);
        const projectedPct = policy.monthlyLimit > 0 ? (projectedSpendUsd / policy.monthlyLimit) * 100 : 0;

        if (policy.mode === 'hard_limit' && projectedPct >= policy.hardThresholdPct) {
          if (input.allowDowngrade && policy.downgradeModelProfile) {
            await options.audit.record(
              { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
              'governance.budget.downgraded',
              {
                policyId: policy.id,
                scopeType: policy.scopeType,
                workId: input.workId,
                executionId: input.executionId,
                currentSpendUsd: summary.teamApiSpendUsd,
                projectedSpendUsd,
                monthlyLimit: policy.monthlyLimit,
                downgradeModelProfile: policy.downgradeModelProfile,
              },
            );
            return {
              allowed: true,
              action: 'downgrade',
              personalSubscriptionExcluded: false,
              matchedPolicyId: policy.id,
              matchedScopeType: policy.scopeType,
              currentSpendUsd: summary.teamApiSpendUsd,
              projectedSpendUsd,
              monthlyLimitUsd: policy.monthlyLimit,
              downgradeModelProfile: policy.downgradeModelProfile,
              reason: `Projected spend ${String(projectedSpendUsd)} ${policy.currency} reached hard limit; downgraded to ${policy.downgradeModelProfile}.`,
            };
          }

          const release = await requestBudgetRelease(options, {
            ...input,
            policy,
            projectedSpendUsd,
            reason: `Hard limit exceeded on ${policy.scopeType} budget (${String(projectedSpendUsd)} / ${String(policy.monthlyLimit)} ${policy.currency}); downgrade disallowed or unconfigured.`,
          });
          return {
            allowed: false,
            action: 'require_release',
            personalSubscriptionExcluded: false,
            matchedPolicyId: policy.id,
            matchedScopeType: policy.scopeType,
            currentSpendUsd: summary.teamApiSpendUsd,
            projectedSpendUsd,
            monthlyLimitUsd: policy.monthlyLimit,
            releaseId: release.id,
            reason: `Projected spend reached hard limit on ${policy.scopeType} budget; requires team_lead or budget_admin release.`,
          };
        }

        if (!warnMatch && projectedPct >= policy.warnThresholdPct) {
          warnMatch = { policy, currentSpendUsd: summary.teamApiSpendUsd, projectedSpendUsd };
        }
      }

      if (warnMatch) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'governance.budget.warning_triggered',
          {
            policyId: warnMatch.policy.id,
            scopeType: warnMatch.policy.scopeType,
            workId: input.workId,
            executionId: input.executionId,
            currentSpendUsd: warnMatch.currentSpendUsd,
            projectedSpendUsd: warnMatch.projectedSpendUsd,
            monthlyLimit: warnMatch.policy.monthlyLimit,
          },
        );
        await options.onBudgetWarning?.({
          ...(input.teamId ? { teamId: input.teamId } : {}),
          orgId: input.orgId,
          policy: warnMatch.policy,
          projectedSpendUsd: warnMatch.projectedSpendUsd,
          workId: input.workId,
          executionId: input.executionId,
        });
        return {
          allowed: true,
          action: 'warn',
          personalSubscriptionExcluded: false,
          matchedPolicyId: warnMatch.policy.id,
          matchedScopeType: warnMatch.policy.scopeType,
          currentSpendUsd: warnMatch.currentSpendUsd,
          projectedSpendUsd: warnMatch.projectedSpendUsd,
          monthlyLimitUsd: warnMatch.policy.monthlyLimit,
          reason: `Projected spend reached ${String(warnMatch.policy.warnThresholdPct)}% warning threshold.`,
        };
      }

      const orgSpend = samples.filter((s) => s.callMode === 'team_api').reduce((acc, s) => acc + s.costUsd, 0);
      return {
        allowed: true,
        action: 'allow',
        personalSubscriptionExcluded: false,
        currentSpendUsd: roundUsd(orgSpend),
        projectedSpendUsd: roundUsd(orgSpend + input.estimatedCostUsd),
      };
    },

    listBudgetReleases(orgId, status) {
      return options.repository.listBudgetReleases(orgId, status);
    },

    async decideBudgetRelease(input) {
      const existing = await options.repository.findBudgetReleaseById(input.orgId, input.releaseId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Budget release "${input.releaseId}" not found`, {
          releaseId: input.releaseId,
          problemCode: 'governance.budget_release_not_found',
        });
      }
      if (existing.status !== 'pending') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Budget release "${input.releaseId}" is already ${existing.status}`,
          {
            releaseId: input.releaseId,
            status: existing.status,
            problemCode: 'governance.budget_release_already_decided',
          },
        );
      }

      const updated = await options.repository.updateBudgetReleaseDecision({
        orgId: input.orgId,
        releaseId: input.releaseId,
        status: input.payload.decision,
        approvedBy: input.actorId,
        reason: input.payload.reason ?? null,
      });
      if (!updated)
        throw new FasrunError(ErrorCodes.CONFLICT, '预算放行请求已处理', {
          problemCode: 'governance.budget_release_already_decided',
        });
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        input.payload.decision === 'approved'
          ? 'governance.budget.release_approved'
          : 'governance.budget.release_rejected',
        {
          releaseId: existing.id,
          workId: existing.workId,
          executionId: existing.executionId,
          budgetPolicyId: existing.budgetPolicyId,
          reason: input.payload.reason ?? null,
        },
      );
      return updated;
    },
  };
}
