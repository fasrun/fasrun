// Extension points for registering versioned steps and condition evaluators into orchestration (SF-5 T004, D-10, R-orchestration-002).
import { createExtensionPoint } from '@fasrun/backend-plugin-api';
import type { DataLabels } from '@fasrun/contracts-core';
import type {
  AiReviewFinding,
  AiReviewRuleInput,
  DataTypeName,
  PlanStepKind,
} from '@fasrun/plugin-orchestration-common';

export interface StepExecutionContext {
  readonly orgId: string;
  readonly workId: string;
  readonly stepId: string;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly inputLabels: Readonly<Record<string, DataLabels>>;
  readonly replayMode?: boolean;
  readonly actorId: string;
  readonly requestId: string;
}

export interface StepExecutionResult {
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly requestReplan?: boolean;
  readonly replanReason?: string;
}

export interface StepCatalogEntry {
  readonly key: string;
  readonly version: string;
  readonly kind: PlanStepKind;
  readonly description?: string;
  readonly inputSchema?: Readonly<Record<string, DataTypeName>>;
  readonly outputSchema?: Readonly<Record<string, DataTypeName>>;
  readonly requiredPermissions?: readonly string[];
  /** System steps must be deterministic for replay conformance (TC-CF-019). */
  readonly deterministic?: boolean;
  execute(ctx: StepExecutionContext): Promise<StepExecutionResult>;
}

export interface StepCatalogExtensionPoint {
  registerStep(entry: StepCatalogEntry): void;
  getStep(key: string, version?: string): StepCatalogEntry | undefined;
  listSteps(): readonly StepCatalogEntry[];
}

export type ConditionEvaluator = (
  params: Readonly<Record<string, unknown>>,
  context: Readonly<Record<string, unknown>>,
) => boolean;

export interface ConditionCatalogEntry {
  readonly key: string;
  readonly version: string;
  readonly description?: string;
  evaluate: ConditionEvaluator;
}

export interface ConditionCatalogExtensionPoint {
  registerCondition(entry: ConditionCatalogEntry): void;
  getCondition(key: string, version?: string): ConditionCatalogEntry | undefined;
  listConditions(): readonly ConditionCatalogEntry[];
}

/** Extension point allowing plugins (connect, spec, identity, etc.) to register versioned control-flow steps. */
export const stepCatalogExtensionPoint = createExtensionPoint<StepCatalogExtensionPoint>({
  id: 'orchestration.stepCatalog',
});

/** Extension point allowing plugins to register deterministic condition evaluators for plans and RBAC rules. */
export const conditionCatalogExtensionPoint = createExtensionPoint<ConditionCatalogExtensionPoint>({
  id: 'orchestration.conditionCatalog',
});

export interface AiReviewAdapterInput {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly pullNumber?: number;
  readonly diff: string;
  readonly changedFiles: readonly string[];
  readonly matchedReviewRules: readonly AiReviewRuleInput[];
  readonly fasfileConstraintsSummary?: string;
}

export interface AiReviewerAdapter {
  review(input: AiReviewAdapterInput): Promise<{
    readonly findings: readonly AiReviewFinding[];
    readonly summary?: string;
  }>;
}

export interface AiReviewerExtensionPoint {
  setReviewer(adapter: AiReviewerAdapter): void;
  getReviewer(): AiReviewerAdapter | undefined;
}

/** Extension point allowing a replaceable AI reviewer implementation to power `review.ai_review@1.0.0` (D-10, R-orchestration-008). */
export const aiReviewerExtensionPoint = createExtensionPoint<AiReviewerExtensionPoint>({
  id: 'orchestration.aiReviewer',
});
