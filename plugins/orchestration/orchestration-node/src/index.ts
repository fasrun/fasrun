// Extension points for registering versioned steps and condition evaluators into orchestration (SF-5 T004, D-10, R-orchestration-002).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type { DataLabels } from '@fasrun/contracts-core';
import type {
  AiReviewFinding,
  AiReviewRuleInput,
  ConvertProactiveObservationPayload,
  ConvertProactiveObservationResult,
  CreateProactiveRulePayload,
  CreateScheduleRulePayload,
  CreateWorkbenchWorkPayload,
  CreateWorkbenchWorkResult,
  DataTypeName,
  DispatchBudgetReleasePayload,
  DispatchBudgetReleaseResult,
  DispatchReorderPayload,
  DispatchReorderResult,
  EvaluateMergeRiskPayload,
  EvaluateProactiveEventPayload,
  IgnoreProactiveObservationPayload,
  MergeAutoRuleRecord,
  MergeRiskAssessmentRecord,
  MergeRiskEvaluationResult,
  PlanStepKind,
  ProactiveEventEvaluationResult,
  ProactiveObservationRecord,
  ProactiveObservationStatus,
  ProactiveCalibrationSummary,
  ProactiveSources,
  UpdateFeishuGroup,
  ProactiveOrganizationSummary,
  ProactiveRuleRun,
  ProactiveRunFilter,
  ProactiveDryRun,
  ProactivePolicyRecord,
  ProactiveRuleRecord,
  RecordMergeOutcomeTrackingPayload,
  ScheduleRuleRecord,
  ScheduleTriggerOutcome,
  TransferWorkPayload,
  TransferWorkResult,
  TriageConfidenceLevel,
  UpdateProactiveRulePayload,
  UpdateScheduleRulePayload,
  UpsertMergeAutoRulePayload,
  UpsertProactivePolicyPayload,
  WorkRecord,
  WorkListOptions,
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

/** Team orchestration service for B6 workbench work start, offboarding work transfer, and C1 dispatch controls (SF-8 T004, D-4, R-orchestration-010). */
export interface TeamOrchestrationService {
  listWorks(orgId: string, options?: WorkListOptions): Promise<readonly WorkRecord[]>;
  recordTriageConfidence(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly confidence: TriageConfidenceLevel;
    readonly reason: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly work: WorkRecord;
    readonly enteredClarificationLoop: boolean;
    /** Invariant: untrusted triage confidence NEVER reduces required human/validation gates (R-knowledge-002). */
    readonly canReduceRequiredGates: false;
  }>;
  createWorkFromWorkbench(input: {
    readonly onboardingReviewHours?: number;
    readonly orgId: string;
    readonly payload: CreateWorkbenchWorkPayload;
    readonly triggerMemberId: string;
    readonly principalKind?: 'member' | 'service' | undefined;
    readonly grantedScopes?: readonly string[] | undefined;
    readonly idempotencyKey?: string | undefined;
    readonly requestId: string;
  }): Promise<CreateWorkbenchWorkResult>;
  transferWork(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly payload: TransferWorkPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TransferWorkResult>;
  reorderDispatchQueue(input: {
    readonly orgId: string;
    readonly payload: DispatchReorderPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<DispatchReorderResult>;
  releaseBudgetBlockedExecution(input: {
    readonly orgId: string;
    readonly payload: DispatchBudgetReleasePayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<DispatchBudgetReleaseResult>;
}

export const teamOrchestrationServiceRef = createServiceRef<TeamOrchestrationService>({
  id: 'orchestration.teamOrchestrationService',
  scope: 'root',
});

/** Pre-authorized DBOS scheduled task rule service enforcing service account + team_api + skip-if-active + pending limit pause (SF-8 T004, D-4, R-orchestration-010.S1). */
export interface ScheduleRuleService {
  deleteRule(input: { orgId: string; ruleId: string; actorId: string; requestId: string }): Promise<void>;
  createRule(input: {
    readonly orgId: string;
    readonly payload: CreateScheduleRulePayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ScheduleRuleRecord>;
  getRule(orgId: string, ruleId: string): Promise<ScheduleRuleRecord | undefined>;
  listRules(orgId: string, filter?: { readonly teamId?: string }): Promise<readonly ScheduleRuleRecord[]>;
  updateRule(input: {
    readonly orgId: string;
    readonly ruleId: string;
    readonly payload: UpdateScheduleRulePayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ScheduleRuleRecord>;
  triggerScheduledRule(input: {
    readonly orgId: string;
    readonly ruleId: string;
    readonly requestId: string;
    readonly triggeredBy?: string;
  }): Promise<ScheduleTriggerOutcome>;
}

export const scheduleRuleServiceRef = createServiceRef<ScheduleRuleService>({
  id: 'orchestration.scheduleRuleService',
  scope: 'root',
});

/** Proactive work rules, three-tier reception mode (off/observe/auto), and observation triage service (SF-9 T003, D-3, R-orchestration-011). */
export interface ProactiveWorkService {
  seedTeamPresets(input: {
    orgId: string;
    teamId: string;
    actorId: string;
    requestId: string;
    onlyKeys?: readonly string[] | undefined;
  }): Promise<{ created: number; skipped: number }>;
  calibration(orgId: string, teamId: string): Promise<ProactiveCalibrationSummary>;
  listRuleRuns(orgId: string, filter: ProactiveRunFilter): Promise<ProactiveRuleRun[]>;
  dryRun(orgId: string, draft: CreateProactiveRulePayload): Promise<ProactiveDryRun>;
  organizationSummary(orgId: string, actorId: string): Promise<ProactiveOrganizationSummary>;
  emergencyStop(orgId: string, actorId: string, requestId: string): Promise<ProactivePolicyRecord>;
  updateFeishuGroup?(input: {
    orgId: string;
    actorId: string;
    requestId: string;
    change: UpdateFeishuGroup;
  }): Promise<void>;
  teamSources(orgId: string, teamId: string): Promise<ProactiveSources>;
  deleteRule(input: { orgId: string; ruleId: string; actorId: string; requestId: string }): Promise<void>;
  listPolicies(orgId: string): Promise<readonly ProactivePolicyRecord[]>;
  upsertPolicy(input: {
    readonly orgId: string;
    readonly payload: UpsertProactivePolicyPayload;
    readonly actorId: string;
    readonly actorRoles: readonly string[];
    readonly requestId: string;
  }): Promise<ProactivePolicyRecord>;
  listRules(orgId: string, filter?: { readonly teamId?: string }): Promise<readonly ProactiveRuleRecord[]>;
  createRule(input: {
    readonly orgId: string;
    readonly payload: CreateProactiveRulePayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ProactiveRuleRecord>;
  updateRule(input: {
    readonly orgId: string;
    readonly ruleId: string;
    readonly payload: UpdateProactiveRulePayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ProactiveRuleRecord>;
  evaluateIncomingEvent(input: {
    readonly orgId: string;
    readonly payload: EvaluateProactiveEventPayload;
    readonly requestId: string;
  }): Promise<ProactiveEventEvaluationResult>;
  getObservation?(orgId: string, id: string): Promise<ProactiveObservationRecord | undefined>;
  getRule?(orgId: string, id: string): Promise<ProactiveRuleRecord | undefined>;
  listObservations(
    orgId: string,
    filter?: { readonly teamId?: string; readonly status?: ProactiveObservationStatus },
  ): Promise<readonly ProactiveObservationRecord[]>;
  convertObservation(input: {
    readonly orgId: string;
    readonly observationId: string;
    readonly payload: ConvertProactiveObservationPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ConvertProactiveObservationResult>;
  ignoreObservation(input: {
    readonly orgId: string;
    readonly observationId: string;
    readonly payload: IgnoreProactiveObservationPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ProactiveObservationRecord>;
}

export const proactiveWorkServiceRef = createServiceRef<ProactiveWorkService>({
  id: 'orchestration.proactiveWorkService',
  scope: 'root',
});

/** Risk-graded auto-merge engine service: deterministic floor, non-negative AI review delta, observation mode, and 5 mandatory human-approval guards (SF-9 T004, D-4, R-orchestration-012). */
export interface RiskGradedMergeService {
  listRules(orgId: string): Promise<readonly MergeAutoRuleRecord[]>;
  upsertRule(input: {
    readonly orgId: string;
    readonly payload: UpsertMergeAutoRulePayload;
    readonly actorId: string;
    readonly actorRoles: readonly string[];
    readonly requestId: string;
  }): Promise<MergeAutoRuleRecord>;
  listAssessments(
    orgId: string,
    filter?: { readonly teamId?: string; readonly workId?: string },
  ): Promise<readonly MergeRiskAssessmentRecord[]>;
  evaluatePullRequest(input: {
    readonly orgId: string;
    readonly payload: EvaluateMergeRiskPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<MergeRiskEvaluationResult>;
  recordOutcomeTracking(input: {
    readonly orgId: string;
    readonly assessmentId: string;
    readonly payload: RecordMergeOutcomeTrackingPayload;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<MergeRiskAssessmentRecord>;
}

export const riskGradedMergeServiceRef = createServiceRef<RiskGradedMergeService>({
  id: 'orchestration.riskGradedMergeService',
  scope: 'root',
});
