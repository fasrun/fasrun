import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type { DataLabels } from '@fasrun/contracts-core';
import type {
  DataTypeName,
  PlanStepKind,
  PlanStep,
  WorkflowCommand,
  WorkflowGraphEvent,
  WorkflowWaitKind,
  ApprovalForm,
} from '@fasrun/plugin-workflow-common';

export interface StepExecutionContext {
  readonly orgId: string;
  readonly workId: string;
  readonly stepId: string;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly inputLabels: Readonly<Record<string, DataLabels>>;
  readonly replayMode?: boolean;
  readonly dryRun?: boolean;
  readonly actorId: string;
  readonly requestId: string;
}

export interface StepResumeContext extends StepExecutionContext {
  readonly waitToken: string;
  readonly resumePayload: unknown;
  readonly resumedBy: string;
}

export interface StepWait {
  readonly approvalFormSchema?: ApprovalForm;
  readonly delaySec?: number;
  readonly resumeAt?: string;
  readonly kind: WorkflowWaitKind;
  readonly waitToken: string;
  readonly timeoutAt?: string;
  readonly summary?: string;
}

export interface StepExecutionResult {
  readonly status?: 'resolved' | 'waiting' | 'failed';
  readonly wait?: StepWait;
  readonly errorKind?: 'transient' | 'permanent';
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
  /** Opt in only when execute is read-only or enforces dryRun. */
  readonly supportsDryRun?: boolean;
  execute(ctx: StepExecutionContext): Promise<StepExecutionResult>;
  resume?(ctx: StepResumeContext): Promise<StepExecutionResult>;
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

export interface TriggerCatalogEntry {
  readonly key: string;
  readonly version: string;
  readonly kind: 'event' | 'schedule' | 'webhook' | 'manual';
  readonly description?: string;
}

export interface TriggerCatalogExtensionPoint {
  registerTrigger(entry: TriggerCatalogEntry): void;
  getTrigger(key: string, version?: string): TriggerCatalogEntry | undefined;
  listTriggers(): readonly TriggerCatalogEntry[];
}

export const workflowStepCatalogExtensionPoint = createExtensionPoint<StepCatalogExtensionPoint>({
  id: 'workflow.stepCatalog',
});
export const workflowConditionCatalogExtensionPoint = createExtensionPoint<ConditionCatalogExtensionPoint>({
  id: 'workflow.conditionCatalog',
});
export const workflowTriggerExtensionPoint = createExtensionPoint<TriggerCatalogExtensionPoint>({
  id: 'workflow.triggers',
});

export interface WorkflowStepInput {
  readonly runId: string;
  readonly step: Pick<PlanStep, 'id' | 'catalogKey' | 'catalogVersion' | 'waitKind' | 'errorStrategy'>;
  readonly context: Omit<StepExecutionContext, 'stepId'>;
}

export interface WaitCheckpoint {
  readonly orgId: string;
  readonly runId: string;
  readonly stepId: string;
  readonly catalogKey: string;
  readonly catalogVersion: string;
  readonly waitKind: WorkflowWaitKind;
  readonly waitToken: string;
  readonly timeoutAt?: string;
}

export type WorkflowFailure = Pick<Extract<WorkflowGraphEvent, { type: 'node_failed' }>, 'errorCode' | 'errorKind'>;
export type WorkflowStepResult =
  | (StepExecutionResult & { readonly status: 'resolved' } & Partial<WorkflowFailure>)
  | { readonly status: 'waiting'; readonly checkpoint: WaitCheckpoint }
  | ({ readonly status: 'failed'; readonly targetStepId?: string } & WorkflowFailure);

export type WorkflowRunStatus = 'running' | 'paused' | 'waiting' | 'resolved' | 'failed' | 'aborted';
export interface WorkflowEngineService {
  executeStepWithResume(input: WorkflowStepInput): Promise<WorkflowStepResult>;
  createWaitCheckpoint(
    input: WorkflowStepInput,
    wait: Omit<StepWait, 'waitToken'> & { readonly waitToken?: string },
  ): WaitCheckpoint;
  resumeWait(orgId: string, waitToken: string, payload: unknown, actorId: string): Promise<WorkflowStepResult>;
  sendCommand(
    orgId: string,
    runId: string,
    command: WorkflowCommand,
  ): Promise<{ readonly status: WorkflowRunStatus; readonly result?: WorkflowStepResult }>;
  subscribeEvents(listener: (event: WorkflowGraphEvent) => void): () => void;
}

export const workflowEngineServiceRef = createServiceRef<WorkflowEngineService>({
  id: 'workflow.engine',
  scope: 'root',
});
export * from './catalog-registry.js';
export * from './autopilot.js';
export type RuntimeVariableResolver = (ctx: {
  orgId: string;
  teamId?: string;
  input: unknown;
}) => Promise<{ resolved: unknown; usedSecrets: string[] }>;
