// Non-blocking pre-execution cost estimate reminder builder (SF-6 T010, D-10, R-orchestration-008.S1, TC-ORCHESTRATION-011).
import type {
  PlanDocument,
  StepCostBreakdownEntry,
  WorkCostEstimateReminder,
} from '@fasrun/plugin-orchestration-common';
import { computeStepBudgetCostCents } from './validator/validate-plan.js';

/**
 * Computes the pre-execution estimated cost breakdown across all plan steps (including retry ceilings)
 * to notify the trigger member immediately after the 5 deterministic validations succeed (non-blocking).
 */
export function buildWorkCostEstimateReminder(input: {
  readonly orgId: string;
  readonly workId: string;
  readonly triggerMemberId: string;
  readonly cfvId: string;
  readonly plan: PlanDocument;
  readonly now?: Date;
}): WorkCostEstimateReminder {
  const stepBreakdown: StepCostBreakdownEntry[] = input.plan.steps.map((step) => {
    const baseCostCents = step.estimatedCostCents ?? 0;
    const maxAttempts = 1 + (step.retry?.maxRetries ?? 0);
    const maxCostCents = computeStepBudgetCostCents(step);
    return {
      stepId: step.id,
      stepKey: step.catalogKey,
      baseCostCents,
      maxAttempts,
      maxCostCents,
    };
  });

  const estimatedTotalCostCents = stepBreakdown.reduce((sum, item) => sum + item.maxCostCents, 0);

  return {
    orgId: input.orgId,
    workId: input.workId,
    triggerMemberId: input.triggerMemberId,
    cfvId: input.cfvId,
    estimatedTotalCostCents,
    stepBreakdown,
    nonBlocking: true,
    emittedAt: (input.now ?? new Date()).toISOString(),
  };
}
