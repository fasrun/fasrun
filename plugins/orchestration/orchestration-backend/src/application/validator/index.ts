export { executeValidatedPlan, type PlanExecutionOutcome, type StepExecutionHandler } from './interpreter.js';
export {
  computeStepBudgetCostCents,
  DEFAULT_VALID_GATE_ROLES,
  matchesExcludedPath,
  validatePlan,
  type ConditionCatalogLookup,
  type PlanBudgetContext,
  type PlanValidationCategory,
  type PlanValidationContext,
  type PlanValidationIssue,
  type PlanValidationResult,
  type StepCatalogLookup,
} from './validate-plan.js';
