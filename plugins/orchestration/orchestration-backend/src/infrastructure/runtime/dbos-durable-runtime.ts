// Real DBOS Transact + PostgreSQL implementation of DurableRuntime (SF-5 T012, D-13, R-orchestration-006).
import { DBOS, type WorkflowHandle } from '@dbos-inc/dbos-sdk';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { PendingHumanItem, PlanDocument, PlanStep, StepRunRecord } from '@fasrun/plugin-orchestration-common';
import {
  buildStepIdempotencyKey,
  computePlanTopologicalWaves,
  findReusableStepRun,
} from '../../application/step-idempotency.js';
import { resolveStepInputs, resolveInputLabels } from '../../application/step-inputs.js';
import type { OrchestrationRepository } from '../orchestration-repository.js';
import {
  INTERPRETER_PROTOCOL_VERSION,
  type DurableRuntime,
  type DurableRuntimeStepExecutor,
  type DurableStepExecutionResult,
  type DurableWorkExecutionInput,
  type DurableWorkExecutionResult,
  type DurableWorkflowHandle,
  type GateDecisionPayload,
  type GateLifecycleEvent,
  type HumanMessageDispatchInput,
  type HumanMessageDispatchResult,
} from './durable-runtime.js';

export interface DbosDurableRuntimeOptions {
  /** PostgreSQL connection URL for DBOS system database (uses dedicated `dbos` schema). */
  readonly systemDatabaseUrl: string;
  /** DBOS system schema name (defaults to `'dbos'`, strictly separate from plugin schemas). */
  readonly systemDatabaseSchemaName?: string;
  /** DBOS application name (defaults to `'fasrun-orchestration'`). */
  readonly applicationName?: string;
  /** Fixed interpreter protocol version (defaults to `'fasrun-interpreter-v1'`, D-13). */
  readonly applicationVersion?: string;
  /** Stable executor ID so restarted instances recover prior PENDING workflows automatically. */
  readonly executorId?: string;
  /** Concurrency limit on `work_queue` (both worker and global concurrency). */
  readonly workQueueConcurrency?: number;
  /** Name of the concurrency-limited step queue (defaults to `'work_queue'`). */
  readonly workQueueName?: string;
  /** Name of the independent priority human-message queue (defaults to `'message_queue'`). */
  readonly messageQueueName?: string;
  /** Queue dispatch minimum polling interval in ms (defaults to 50ms for responsive execution). */
  readonly queueMinPollingIntervalMs?: number;
  /** Polling interval in ms for `DBOS.recv` gate waits (defaults to 50ms). */
  readonly recvPollingIntervalMs?: number;
  /** Optional override for gate reminder/escalation window in ms (otherwise uses `step.gate.timeoutSeconds * 1000`). */
  readonly gateWindowOverrideMs?: number;
  /** Optional DBOS log level (defaults to `'warn'`). */
  readonly logLevel?: string;
  /** Orchestration PostgreSQL repository. */
  readonly repository: OrchestrationRepository;
  /** Pluggable step executor for `system` and `agent` steps. */
  readonly stepExecutor: DurableRuntimeStepExecutor;
  /** Optional handler invoked on `message_queue` when a human message is dispatched. */
  readonly onHumanMessage?: (input: HumanMessageDispatchInput) => Promise<void>;
  /** Optional observer invoked on human gate lifecycle transitions (`waiting | reminder | escalated | resolved`). */
  readonly onGateEvent?: (event: GateLifecycleEvent) => Promise<void> | void;
  /** Optional audit service for recording gate reminders, escalations, and resolutions. */
  readonly audit?: AuditService;
}

interface StepSubWorkflowInput {
  readonly orgId: string;
  readonly workId: string;
  readonly cfvId: string;
  readonly versionNumber: number;
  readonly actorId: string;
  readonly step: PlanStep;
  readonly definitionHash: string;
  readonly idempotencyKey: string;
  readonly resolvedInputs: Readonly<Record<string, unknown>>;
  readonly inputRefs?: Readonly<Record<string, string>>;
  readonly replayMode: boolean;
}

function extractStoredOutputs(run: StepRunRecord): Readonly<Record<string, unknown>> {
  const raw = run.metadata['outputs'];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Readonly<Record<string, unknown>>;
  }
  return { ...run.outputRefs };
}

function wrapHandle<T>(handle: WorkflowHandle<T>): DurableWorkflowHandle<T> {
  return {
    workflowId: handle.workflowID,
    async getResult() {
      return handle.getResult();
    },
    async getStatus() {
      const status = await handle.getStatus();
      return status ? status.status : null;
    },
  };
}

/**
 * Creates a real DBOS Transact + PostgreSQL `DurableRuntime` implementing D-13 & R-orchestration-006:
 * - Orchestrator workflow (`workflowID = work.id`, runs outside `work_queue`)
 * - Step sub-workflows (`workflowID = <work>:<phase>:v<ver>:<step>`, runs on concurrency-limited `work_queue`)
 * - Human message workflow (runs on independent `message_queue`, never blocked by saturated `work_queue`)
 * - Human gates using `DBOS.recv('review:<stepId>', { deadlineEpochMS })` with persisted `deadline_at`,
 *   reminder on first timeout, escalation on second timeout, and zero topic cross-talk.
 */
export function createDbosDurableRuntime(options: DbosDurableRuntimeOptions): DurableRuntime {
  const applicationName = options.applicationName ?? 'fasrun-orchestration';
  const applicationVersion = options.applicationVersion ?? INTERPRETER_PROTOCOL_VERSION;
  const systemDatabaseSchemaName = options.systemDatabaseSchemaName ?? 'dbos';
  const workQueueName = options.workQueueName ?? 'work_queue';
  const messageQueueName = options.messageQueueName ?? 'message_queue';
  const workQueueConcurrency = options.workQueueConcurrency ?? 4;
  const queueMinPollingIntervalMs = options.queueMinPollingIntervalMs ?? 50;
  const recvPollingIntervalMs = options.recvPollingIntervalMs ?? 50;

  let orchestratorWf: ((input: DurableWorkExecutionInput) => Promise<DurableWorkExecutionResult>) | undefined;
  let stepSubWf: ((input: StepSubWorkflowInput) => Promise<DurableStepExecutionResult>) | undefined;
  let messageWf: ((input: HumanMessageDispatchInput) => Promise<HumanMessageDispatchResult>) | undefined;
  let started = false;

  async function emitGateEvent(event: GateLifecycleEvent): Promise<void> {
    if (options.onGateEvent) {
      await options.onGateEvent(event);
    }
  }

  async function runStepSubWorkflowImpl(subInput: StepSubWorkflowInput): Promise<DurableStepExecutionResult> {
    await DBOS.runStep(
      async () => {
        await options.repository.upsertStepRun({
          orgId: subInput.orgId,
          workId: subInput.workId,
          cfvId: subInput.cfvId,
          stepId: subInput.step.id,
          stepKind: subInput.step.kind,
          catalogKey: subInput.step.catalogKey,
          catalogVersion: subInput.step.catalogVersion,
          definitionHash: subInput.definitionHash,
          idempotencyKey: subInput.idempotencyKey,
          status: 'running',
          ...(subInput.inputRefs ? { inputRefs: subInput.inputRefs } : {}),
          createdBy: subInput.actorId,
        });
      },
      { name: `mark_running_${subInput.step.id}` },
    );

    const execResult = await DBOS.runStep(
      async () =>
        options.stepExecutor.executeStep({
          orgId: subInput.orgId,
          workId: subInput.workId,
          cfvId: subInput.cfvId,
          versionNumber: subInput.versionNumber,
          step: subInput.step,
          definitionHash: subInput.definitionHash,
          idempotencyKey: subInput.idempotencyKey,
          resolvedInputs: subInput.resolvedInputs,
          inputLabels: await resolveInputLabels(
            options.repository,
            subInput.orgId,
            subInput.resolvedInputs,
            subInput.inputRefs,
          ),
          replayMode: subInput.replayMode,
        }),
      { name: `exec_${subInput.step.id}` },
    );

    await DBOS.runStep(
      async () => {
        await options.repository.upsertStepRun({
          orgId: subInput.orgId,
          workId: subInput.workId,
          cfvId: subInput.cfvId,
          stepId: subInput.step.id,
          stepKind: subInput.step.kind,
          catalogKey: subInput.step.catalogKey,
          catalogVersion: subInput.step.catalogVersion,
          definitionHash: subInput.definitionHash,
          idempotencyKey: subInput.idempotencyKey,
          status: 'completed',
          ...(execResult.outputRefs ? { outputRefs: execResult.outputRefs } : {}),
          metadata: {
            ...(execResult.metadata ?? {}),
            outputs: execResult.outputs,
          },
          createdBy: subInput.actorId,
        });
      },
      { name: `mark_completed_${subInput.step.id}` },
    );

    return execResult;
  }

  async function runHumanGateStep(params: {
    readonly orgId: string;
    readonly workId: string;
    readonly cfvId: string;
    readonly actorId: string;
    readonly step: PlanStep;
    readonly definitionHash: string;
    readonly idempotencyKey: string;
  }): Promise<
    { readonly outcome: 'resolved'; readonly decision: GateDecisionPayload } | { readonly outcome: 'escalated' }
  > {
    const { orgId, workId, cfvId, actorId, step, definitionHash, idempotencyKey } = params;
    const windowMs = options.gateWindowOverrideMs ?? (step.gate?.timeoutSeconds ?? 60) * 1000;
    const topic = `review:${step.id}`;

    // Step 1: Persist or reload original absolute deadline_at so restarts never reset the gate clock (TC-CF-004, TC-CF-005).
    const gateInit = await DBOS.runStep(
      async () => {
        const existing = await options.repository.findStepRun(orgId, cfvId, step.id);
        if (existing?.deadlineAt) {
          return {
            deadline1Ms: Date.parse(existing.deadlineAt),
            alreadyReminded: existing.reminderSentAt !== null,
          };
        }
        const deadline1Ms = Date.now() + windowMs;
        await options.repository.upsertStepRun({
          orgId,
          workId,
          cfvId,
          stepId: step.id,
          stepKind: 'human_gate',
          catalogKey: step.catalogKey,
          catalogVersion: step.catalogVersion,
          definitionHash,
          idempotencyKey,
          status: 'waiting_gate',
          deadlineAt: new Date(deadline1Ms),
          createdBy: actorId,
        });
        await options.repository.updateWork({
          orgId,
          workId,
          status: 'waiting_human_gate',
        });
        await emitGateEvent({
          kind: 'waiting',
          orgId,
          workId,
          cfvId,
          stepId: step.id,
          deadlineAt: new Date(deadline1Ms).toISOString(),
        });
        return { deadline1Ms, alreadyReminded: false };
      },
      { name: `gate_init_${step.id}` },
    );

    // Step 2: Wait in orchestrator workflow (0 work_queue slots!) until decision or Window 1 deadline.
    const decision1 = await DBOS.recv<GateDecisionPayload>(topic, {
      deadlineEpochMS: gateInit.deadline1Ms,
      pollingIntervalMs: recvPollingIntervalMs,
    });

    if (decision1 !== null) {
      await DBOS.runStep(
        async () => {
          await options.repository.upsertStepRun({
            orgId,
            workId,
            cfvId,
            stepId: step.id,
            stepKind: 'human_gate',
            catalogKey: step.catalogKey,
            catalogVersion: step.catalogVersion,
            definitionHash,
            idempotencyKey,
            status: decision1.decision === 'approved' ? 'completed' : 'failed',
            metadata: { decision: decision1 },
            createdBy: actorId,
          });
          await options.repository.updateWork({ orgId, workId, status: 'executing' });
          if (options.audit) {
            await options.audit.record(
              { orgId, actorId: decision1.actorId, requestId: newId('req') },
              'orchestration.human_gate_resolved',
              { workId, cfvId, stepId: step.id, decision: decision1.decision },
            );
          }
          await emitGateEvent({ kind: 'resolved', orgId, workId, cfvId, stepId: step.id, decision: decision1 });
        },
        { name: `gate_resolve_${step.id}` },
      );
      return { outcome: 'resolved', decision: decision1 };
    }

    // Window 1 expired -> persist reminderSentAt and start Window 2 (TC-CF-005).
    const reminderState = await DBOS.runStep(
      async () => {
        const now = new Date();
        const deadline2Ms = now.getTime() + windowMs;
        await options.repository.upsertStepRun({
          orgId,
          workId,
          cfvId,
          stepId: step.id,
          stepKind: 'human_gate',
          catalogKey: step.catalogKey,
          catalogVersion: step.catalogVersion,
          definitionHash,
          idempotencyKey,
          status: 'waiting_gate',
          reminderSentAt: now,
          deadlineAt: new Date(deadline2Ms),
          createdBy: actorId,
        });
        if (options.audit) {
          await options.audit.record(
            { orgId, actorId: 'system:orchestration', requestId: newId('req') },
            'orchestration.human_gate_reminder',
            { workId, cfvId, stepId: step.id, nextDeadlineAt: new Date(deadline2Ms).toISOString() },
          );
        }
        await emitGateEvent({
          kind: 'reminder',
          orgId,
          workId,
          cfvId,
          stepId: step.id,
          deadlineAt: new Date(deadline2Ms).toISOString(),
        });
        return { deadline2Ms };
      },
      { name: `gate_remind_${step.id}` },
    );

    // Window 2: Wait until decision or escalation deadline.
    const decision2 = await DBOS.recv<GateDecisionPayload>(topic, {
      deadlineEpochMS: reminderState.deadline2Ms,
      pollingIntervalMs: recvPollingIntervalMs,
    });

    if (decision2 !== null) {
      await DBOS.runStep(
        async () => {
          await options.repository.upsertStepRun({
            orgId,
            workId,
            cfvId,
            stepId: step.id,
            stepKind: 'human_gate',
            catalogKey: step.catalogKey,
            catalogVersion: step.catalogVersion,
            definitionHash,
            idempotencyKey,
            status: decision2.decision === 'approved' ? 'completed' : 'failed',
            metadata: { decision: decision2 },
            createdBy: actorId,
          });
          await options.repository.updateWork({ orgId, workId, status: 'executing' });
          if (options.audit) {
            await options.audit.record(
              { orgId, actorId: decision2.actorId, requestId: newId('req') },
              'orchestration.human_gate_resolved',
              { workId, cfvId, stepId: step.id, decision: decision2.decision, afterReminder: true },
            );
          }
          await emitGateEvent({ kind: 'resolved', orgId, workId, cfvId, stepId: step.id, decision: decision2 });
        },
        { name: `gate_resolve_after_reminder_${step.id}` },
      );
      return { outcome: 'resolved', decision: decision2 };
    }

    // Window 2 expired -> persist escalatedAt, queue pending human item, and escalate (TC-CF-005).
    await DBOS.runStep(
      async () => {
        const now = new Date();
        await options.repository.upsertStepRun({
          orgId,
          workId,
          cfvId,
          stepId: step.id,
          stepKind: 'human_gate',
          catalogKey: step.catalogKey,
          catalogVersion: step.catalogVersion,
          definitionHash,
          idempotencyKey,
          status: 'blocked',
          escalatedAt: now,
          createdBy: actorId,
        });
        const work = await options.repository.findWorkById(orgId, workId);
        if (work) {
          const escalationItem: PendingHumanItem = {
            id: newId('itm'),
            kind: 'gate_escalation',
            assigneeMemberId: work.triggerMemberId,
            summary: `Human gate "${step.id}" escalated after reminder timeout`,
            createdAt: now.toISOString(),
          };
          await options.repository.updateWork({
            orgId,
            workId,
            status: 'needs_human',
            pendingHumanItems: [...work.pendingHumanItems, escalationItem],
          });
        }
        if (options.audit) {
          await options.audit.record(
            { orgId, actorId: 'system:orchestration', requestId: newId('req') },
            'orchestration.human_gate_escalated',
            { workId, cfvId, stepId: step.id, escalationRoles: step.gate?.escalationRoles ?? [] },
          );
        }
        await emitGateEvent({ kind: 'escalated', orgId, workId, cfvId, stepId: step.id });
      },
      { name: `gate_escalate_${step.id}` },
    );

    return { outcome: 'escalated' };
  }

  async function runOrchestratorWorkflowImpl(input: DurableWorkExecutionInput): Promise<DurableWorkExecutionResult> {
    if (!stepSubWf) {
      throw new Error('DBOS step sub-workflow is not registered');
    }

    const loaded = await DBOS.runStep(
      async () => {
        const cfv = await options.repository.findControlFlowVersionById(input.orgId, input.cfvId);
        if (!cfv) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Control flow version "${input.cfvId}" not found`);
        }
        const priorStepRuns = input.reuseFromCfvId
          ? await options.repository.listStepRunsByCfv(input.orgId, input.reuseFromCfvId)
          : [];
        return {
          plan: cfv.planDocument,
          phase: cfv.phase,
          versionNumber: cfv.versionNumber,
          priorStepRuns,
        };
      },
      { name: 'load_control_flow_version' },
    );

    const plan: PlanDocument = loaded.plan;
    const { waves, definitionHashes } = computePlanTopologicalWaves(plan);
    const initialInputs = input.initialInputs ?? {};
    const outputsByStep: Record<string, Readonly<Record<string, unknown>>> = {};
    const refsByStep: Record<string, Readonly<Record<string, string>>> = {};
    const completedStepIds: string[] = [];
    const reusedStepIds: string[] = [];
    const escalatedStepIds: string[] = [];

    for (const wave of waves) {
      const gateSteps: PlanStep[] = [];
      const queuedSteps: Array<{
        readonly step: PlanStep;
        readonly definitionHash: string;
        readonly idempotencyKey: string;
      }> = [];

      // Partition wave deterministically: check replan reuse first, then separate gates vs work_queue steps.
      for (const step of wave) {
        const definitionHash = definitionHashes[step.id] ?? '';
        const computedKey = buildStepIdempotencyKey(input.workId, loaded.phase, step.id, definitionHash);

        const reusable = findReusableStepRun(loaded.priorStepRuns, step.id, definitionHash);
        if (reusable) {
          const reusedOutputs = await DBOS.runStep(
            async () => {
              const outputs = extractStoredOutputs(reusable);
              await options.repository.upsertStepRun({
                orgId: input.orgId,
                workId: input.workId,
                cfvId: input.cfvId,
                stepId: step.id,
                stepKind: step.kind,
                catalogKey: step.catalogKey,
                catalogVersion: step.catalogVersion,
                definitionHash: reusable.definitionHash,
                idempotencyKey: reusable.idempotencyKey,
                status: 'completed',
                inputRefs: reusable.inputRefs,
                outputRefs: reusable.outputRefs,
                metadata: {
                  ...reusable.metadata,
                  reusedFromStepRunId: reusable.id,
                  outputs,
                },
                createdBy: input.actorId,
              });
              return outputs;
            },
            { name: `reuse_step_${step.id}` },
          );
          outputsByStep[step.id] = reusedOutputs;
          refsByStep[step.id] = reusable.outputRefs;
          completedStepIds.push(step.id);
          reusedStepIds.push(step.id);
          continue;
        }

        if (step.kind === 'human_gate') {
          gateSteps.push(step);
        } else {
          queuedSteps.push({ step, definitionHash, idempotencyKey: computedKey });
        }
      }

      // Enqueue all non-gate steps in this wave onto concurrency-limited `work_queue` in deterministic sorted order.
      const handles: Array<{ readonly step: PlanStep; readonly handle: WorkflowHandle<DurableStepExecutionResult> }> =
        [];
      for (const item of queuedSteps) {
        const subWorkflowId = `${input.workId}:${loaded.phase}:v${String(loaded.versionNumber)}:${item.step.id}`;
        const { resolvedInputs, inputRefs } = resolveStepInputs(item.step, initialInputs, outputsByStep, refsByStep);
        const handle = await DBOS.startWorkflow(stepSubWf, {
          workflowID: subWorkflowId,
          queueName: workQueueName,
        })({
          orgId: input.orgId,
          workId: input.workId,
          cfvId: input.cfvId,
          versionNumber: loaded.versionNumber,
          actorId: input.actorId,
          step: item.step,
          definitionHash: item.definitionHash,
          idempotencyKey: item.idempotencyKey,
          resolvedInputs,
          inputRefs,
          replayMode: false,
        });
        handles.push({ step: item.step, handle });
      }

      for (const entry of handles) {
        const result = await entry.handle.getResult();
        outputsByStep[entry.step.id] = result.outputs;
        if (result.outputRefs) refsByStep[entry.step.id] = result.outputRefs;
        completedStepIds.push(entry.step.id);
      }

      // Execute human gates directly in orchestrator workflow (never occupying work_queue slots!).
      for (const gateStep of gateSteps) {
        const definitionHash = definitionHashes[gateStep.id] ?? '';
        const idempotencyKey = buildStepIdempotencyKey(input.workId, loaded.phase, gateStep.id, definitionHash);
        const gateOutcome = await runHumanGateStep({
          orgId: input.orgId,
          workId: input.workId,
          cfvId: input.cfvId,
          actorId: input.actorId,
          step: gateStep,
          definitionHash,
          idempotencyKey,
        });

        if (gateOutcome.outcome === 'escalated') {
          escalatedStepIds.push(gateStep.id);
          return {
            workId: input.workId,
            cfvId: input.cfvId,
            status: 'needs_human',
            completedStepIds,
            reusedStepIds,
            escalatedStepIds,
            outputsByStep,
          };
        }

        outputsByStep[gateStep.id] = {
          decision: gateOutcome.decision.decision,
          actorId: gateOutcome.decision.actorId,
          note: gateOutcome.decision.note ?? '',
        };
        if (gateOutcome.decision.decision !== 'approved') {
          return {
            workId: input.workId,
            cfvId: input.cfvId,
            status: 'failed',
            completedStepIds,
            reusedStepIds,
            escalatedStepIds,
            outputsByStep,
          };
        }
        completedStepIds.push(gateStep.id);
      }
    }

    await DBOS.runStep(
      async () => {
        await options.repository.updateWork({
          orgId: input.orgId,
          workId: input.workId,
          status: 'completed',
        });
      },
      { name: 'mark_work_completed' },
    );

    return {
      workId: input.workId,
      cfvId: input.cfvId,
      status: 'completed',
      completedStepIds,
      reusedStepIds,
      escalatedStepIds,
      outputsByStep,
    };
  }

  async function runHumanMessageWorkflowImpl(input: HumanMessageDispatchInput): Promise<HumanMessageDispatchResult> {
    const handledAt = await DBOS.runStep(
      async () => {
        if (options.onHumanMessage) {
          await options.onHumanMessage(input);
        }
        return new Date().toISOString();
      },
      { name: 'dispatch_human_message' },
    );
    return {
      messageId: input.messageId,
      workId: input.workId,
      handledAt,
      status: 'accepted',
    };
  }

  return {
    applicationVersion,
    workQueueName,
    messageQueueName,

    async start() {
      if (started) return;

      DBOS.setConfig({
        name: applicationName,
        systemDatabaseUrl: options.systemDatabaseUrl,
        systemDatabaseSchemaName,
        applicationVersion,
        ...(options.executorId ? { executorID: options.executorId } : {}),
        logLevel: options.logLevel ?? 'warn',
        runMigrations: true,
      });

      stepSubWf = DBOS.registerWorkflow(runStepSubWorkflowImpl, {
        name: 'fasrun_step_subworkflow',
        className: 'FasrunOrchestration',
      });
      orchestratorWf = DBOS.registerWorkflow(runOrchestratorWorkflowImpl, {
        name: 'fasrun_orchestrator_workflow',
        className: 'FasrunOrchestration',
      });
      messageWf = DBOS.registerWorkflow(runHumanMessageWorkflowImpl, {
        name: 'fasrun_message_workflow',
        className: 'FasrunOrchestration',
      });

      await DBOS.launch();

      await DBOS.registerQueue(workQueueName, {
        workerConcurrency: workQueueConcurrency,
        globalConcurrency: workQueueConcurrency,
        minPollingIntervalMs: queueMinPollingIntervalMs,
        onConflict: 'always_update',
      });
      await DBOS.registerQueue(messageQueueName, {
        minPollingIntervalMs: queueMinPollingIntervalMs,
        onConflict: 'always_update',
      });

      started = true;
    },

    async shutdown(shutdownOpts) {
      if (!started && !DBOS.isInitialized()) return;
      started = false;
      orchestratorWf = undefined;
      stepSubWf = undefined;
      messageWf = undefined;
      await DBOS.shutdown({
        deregister: shutdownOpts?.deregister ?? true,
        ...(shutdownOpts?.workflowCompletionTimeoutMS !== undefined
          ? { workflowCompletionTimeoutMS: shutdownOpts.workflowCompletionTimeoutMS }
          : {}),
      });
    },

    async startWorkExecution(input) {
      if (!started || !orchestratorWf) {
        throw new Error('DBOS DurableRuntime must be started before starting work execution');
      }
      const workflowID = input.workflowIdOverride ?? input.workId;
      const handle = await DBOS.startWorkflow(orchestratorWf, { workflowID })(input);
      return wrapHandle(handle);
    },

    retrieveWorkExecution(workflowId) {
      const handle = DBOS.retrieveWorkflow<DurableWorkExecutionResult>(workflowId);
      return wrapHandle(handle);
    },

    async sendGateDecision(workflowId, stepId, decision, idempotencyKey) {
      await DBOS.send(workflowId, decision, `review:${stepId}`, idempotencyKey);
    },

    async submitHumanMessage(input) {
      if (!started || !messageWf) {
        throw new Error('DBOS DurableRuntime must be started before submitting human messages');
      }
      const handle = await DBOS.startWorkflow(messageWf, {
        workflowID: `msg:${input.workId}:${input.messageId}`,
        queueName: messageQueueName,
      })(input);
      return wrapHandle(handle);
    },

    async getWorkflowStatus(workflowId) {
      const status = await DBOS.getWorkflowStatus(workflowId);
      return status ? status.status : null;
    },
  };
}

// The SDK's initial CREATE SCHEMA requires database CREATE even with IF NOT EXISTS.
export function migrateDbos(connectionString: string, applicationRole?: string) {
  return DBOS.migrate(connectionString, applicationRole ? { applicationRole } : undefined);
}
