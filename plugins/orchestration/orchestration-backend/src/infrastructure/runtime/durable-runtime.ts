// DurableRuntime infrastructure contract decoupling orchestration from DBOS SDK internals (SF-5 T012, D-13, R-orchestration-006).
import type { DataLabels } from '@fasrun/contracts-core';
import type { PlanStep } from '@fasrun/plugin-orchestration-common';

export const INTERPRETER_PROTOCOL_VERSION = 'fasrun-interpreter-v1';

export interface DurableWorkExecutionInput {
  readonly orgId: string;
  readonly workId: string;
  readonly cfvId: string;
  readonly actorId: string;
  /** Optional explicit DBOS workflowID override (defaults to `workId` for v1; replans can pass `${workId}:v${ver}`). */
  readonly workflowIdOverride?: string;
  /** Optional previous CFV ID whose unchanged completed steps should be reused verbatim (TC-CF-003). */
  readonly reuseFromCfvId?: string;
  /** Optional initial input values keyed by `PlanDocument.initialInputs` names. */
  readonly initialInputs?: Readonly<Record<string, unknown>>;
}

export interface DurableStepExecutionContext {
  readonly orgId: string;
  readonly workId: string;
  readonly cfvId: string;
  readonly versionNumber: number;
  readonly step: PlanStep;
  readonly definitionHash: string;
  readonly idempotencyKey: string;
  readonly resolvedInputs: Readonly<Record<string, unknown>>;
  readonly inputLabels?: Readonly<Record<string, DataLabels>>;
  readonly replayMode: boolean;
}

export interface DurableStepExecutionResult {
  readonly outputs: Readonly<Record<string, unknown>>;
  readonly outputRefs?: Readonly<Record<string, string>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface GateDecisionPayload {
  readonly decision: 'approved' | 'rejected' | 'changes_requested';
  readonly actorId: string;
  readonly note?: string;
  readonly decidedAt?: string;
}

export interface GateLifecycleEvent {
  readonly kind: 'waiting' | 'reminder' | 'escalated' | 'resolved';
  readonly orgId: string;
  readonly workId: string;
  readonly cfvId: string;
  readonly stepId: string;
  readonly deadlineAt?: string;
  readonly decision?: GateDecisionPayload;
}

export interface DurableWorkExecutionResult {
  readonly workId: string;
  readonly cfvId: string;
  readonly status: 'completed' | 'needs_human' | 'failed';
  readonly completedStepIds: readonly string[];
  readonly reusedStepIds: readonly string[];
  readonly escalatedStepIds: readonly string[];
  readonly outputsByStep: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

export interface HumanMessageDispatchInput {
  readonly orgId: string;
  readonly workId: string;
  readonly senderMemberId: string;
  readonly messageId: string;
  readonly body: string;
  readonly receivedAt: string;
}

export interface HumanMessageDispatchResult {
  readonly messageId: string;
  readonly workId: string;
  readonly handledAt: string;
  readonly status: 'accepted';
}

export interface DurableWorkflowHandle<T> {
  readonly workflowId: string;
  getResult(): Promise<T>;
  getStatus(): Promise<string | null>;
}

export interface DurableRuntimeStepExecutor {
  executeStep(ctx: DurableStepExecutionContext): Promise<DurableStepExecutionResult>;
}

export interface DurableRuntime {
  readonly applicationVersion: string;
  readonly workQueueName: string;
  readonly messageQueueName: string;

  /** Initializes the underlying durable runtime, connects to PostgreSQL, recovers pending workflows, and registers queues. */
  start(): Promise<void>;

  /** Gracefully stops the durable runtime and releases database connections. */
  shutdown(options?: { readonly deregister?: boolean; readonly workflowCompletionTimeoutMS?: number }): Promise<void>;

  /** Starts a durable plan execution workflow (`workflowID = workId` by default, outside `work_queue`). */
  startWorkExecution(input: DurableWorkExecutionInput): Promise<DurableWorkflowHandle<DurableWorkExecutionResult>>;

  /** Retrieves a handle to an already-started or recovered durable execution workflow. */
  retrieveWorkExecution(workflowId: string): DurableWorkflowHandle<DurableWorkExecutionResult>;

  /** Delivers a human gate decision to the workflow's independent `review:<stepId>` mailbox topic. */
  sendGateDecision(
    workflowId: string,
    stepId: string,
    decision: GateDecisionPayload,
    idempotencyKey?: string,
  ): Promise<void>;

  /** Dispatches a human message onto the independent `message_queue`, bypassing any saturated `work_queue`. */
  submitHumanMessage(input: HumanMessageDispatchInput): Promise<DurableWorkflowHandle<HumanMessageDispatchResult>>;

  /** Queries the current DBOS status string of a workflow (e.g. PENDING, ENQUEUED, SUCCESS, ERROR). */
  getWorkflowStatus(workflowId: string): Promise<string | null>;
}
