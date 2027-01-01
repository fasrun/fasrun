import { randomUUID } from 'node:crypto';
import { ErrorCodes, FasrunError, isFasrunError, sha256Hex } from '@fasrun/contracts-core';
import {
  WorkflowCommandSchema,
  WorkflowGraphEventSchema,
  WorkflowWaitKindSchema,
  type WorkflowGraphEvent,
} from '@fasrun/plugin-workflow-common';
import type {
  StepCatalogExtensionPoint,
  StepExecutionResult,
  WorkflowEngineService,
  WorkflowFailure,
  WorkflowStepInput,
  WorkflowRunStatus,
  WorkflowStepResult,
  WaitCheckpoint,
} from '@fasrun/plugin-workflow-node';

interface Run {
  orgId: string;
  runId: string;
  status: Exclude<WorkflowRunStatus, 'paused'>;
  paused: boolean;
  wake?: () => void;
  tokenKey?: string;
}
interface Pending {
  run: Run;
  input: WorkflowStepInput;
  checkpoint: WaitCheckpoint;
}
type WaitInput = Parameters<WorkflowEngineService['createWaitCheckpoint']>[1];

const invalid = (message: string) => new FasrunError(ErrorCodes.VALIDATION_FAILED, message);
const conflict = (message: string) => new FasrunError(ErrorCodes.CONFLICT, message);
const key = (orgId: string, id: string) => JSON.stringify([orgId, id]);
const tokenKey = (orgId: string, token: string) => sha256Hex(new TextEncoder().encode(key(orgId, token)));

export function classify(error: unknown): WorkflowFailure {
  const transient =
    isFasrunError(error, ErrorCodes.UPSTREAM_UNAVAILABLE) ||
    (error instanceof Error &&
      (error.name === 'TimeoutError' ||
        ('code' in error && ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED'].includes(String(error.code)))));
  return {
    errorCode:
      isFasrunError(error) && Object.values(ErrorCodes).includes(error.platformCode)
        ? error.platformCode
        : 'WORKFLOW_STEP_FAILED',
    errorKind: transient ? 'transient' : 'permanent',
  };
}

/** One instruction lifecycle per run. W1 checkpoints belong to this host instance only. */
export function createWorkflowEngine({
  stepCatalog,
  now = Date.now,
}: {
  stepCatalog: Pick<StepCatalogExtensionPoint, 'getStep'>;
  now?: () => number;
}): WorkflowEngineService {
  const runs = new Map<string, Run>();
  // A consumed token retains only its tenant-scoped digest, never the payload or context.
  const waits = new Map<string, Pending | null>();
  const listeners = new Set<(event: WorkflowGraphEvent) => void>();
  const at = () => new Date(now()).toISOString();
  const identity = ({ orgId, runId }: Run) => ({ orgId, runId, at: at() });
  function emit(event: WorkflowGraphEvent) {
    const safe = Object.freeze(WorkflowGraphEventSchema.parse(event));
    // Dispatch after the current transition commits, so observers cannot re-enter it.
    for (const listener of listeners) {
      void Promise.resolve()
        .then(() => listener(safe))
        .catch(() => undefined);
    }
  }
  function lookup({ step }: WorkflowStepInput) {
    if (!step.catalogVersion) throw invalid('A pinned workflow step version is required');
    const entry = stepCatalog.getStep(step.catalogKey, step.catalogVersion);
    if (!entry) throw new FasrunError(ErrorCodes.NOT_FOUND, 'Workflow step version is not registered');
    return entry;
  }
  function begin(input: WorkflowStepInput): Run {
    const {
      context: { orgId },
      runId,
      step,
    } = input;
    const id = key(orgId, runId);
    if (runs.has(id)) throw conflict('Run already started');
    const run: Run = { orgId, runId, status: 'running', paused: false };
    const start = identity(run);
    const started = WorkflowGraphEventSchema.safeParse({ ...start, stepId: step.id, type: 'node_started' });
    if (!started.success) throw invalid('Invalid workflow identifiers');
    runs.set(id, run);
    emit({ ...start, type: 'run_started' });
    emit(started.data);
    return run;
  }
  function finish(run: Run, status: 'resolved' | 'failed' | 'aborted') {
    if (run.tokenKey) waits.set(run.tokenKey, null);
    delete run.tokenKey;
    run.status = status;
    run.paused = false;
    run.wake?.();
    delete run.wake;
    emit({ ...identity(run), type: 'run_finished', status });
  }

  function checkpoint(input: WorkflowStepInput, wait: WaitInput, active?: Run): WaitCheckpoint {
    const {
      runId,
      step,
      context: { orgId },
    } = input;
    const waitToken = wait.waitToken ?? randomUUID();
    if (
      !WorkflowWaitKindSchema.safeParse(wait.kind).success ||
      (step.waitKind && step.waitKind !== wait.kind) ||
      typeof waitToken !== 'string' ||
      !waitToken.trim() ||
      waitToken.trim() !== waitToken ||
      (wait.timeoutAt !== undefined && !Number.isFinite(Date.parse(wait.timeoutAt)))
    ) {
      throw invalid('Invalid workflow wait');
    }
    const digest = tokenKey(orgId, waitToken);
    if (waits.has(digest)) throw conflict('Wait token already used');
    const record = Object.freeze({
      orgId,
      runId,
      stepId: step.id,
      catalogKey: step.catalogKey,
      catalogVersion: step.catalogVersion,
      waitKind: wait.kind,
      waitToken,
      ...(wait.timeoutAt ? { timeoutAt: wait.timeoutAt } : {}),
    });
    const run = active ?? begin(input);
    run.status = 'waiting';
    run.tokenKey = digest;
    waits.set(digest, { run, input, checkpoint: record });
    emit({ ...identity(run), stepId: step.id, type: 'node_waiting', waitKind: record.waitKind });
    return record;
  }
  function fail(run: Run, { step }: WorkflowStepInput, failure: WorkflowFailure): WorkflowStepResult {
    emit({ ...identity(run), stepId: step.id, type: 'node_failed', ...failure });
    const strategy = step.errorStrategy;
    if (strategy?.mode === 'default_value') {
      finish(run, 'resolved');
      return { status: 'resolved', outputs: strategy.defaultOutputs, ...failure };
    }
    finish(run, 'failed');
    return {
      status: 'failed',
      ...failure,
      ...(strategy?.mode === 'fail_branch' ? { targetStepId: strategy.targetStepId } : {}),
    };
  }

  async function invoke(
    run: Run,
    input: WorkflowStepInput,
    execute: () => Promise<StepExecutionResult>,
  ): Promise<WorkflowStepResult> {
    let result: StepExecutionResult | undefined;
    let failure: WorkflowFailure | undefined;
    try {
      result = await execute();
    } catch (error) {
      failure = classify(error);
    }
    // Pause is cooperative. A late completion must never resurrect an aborted run.
    while (run.paused)
      await new Promise<void>((resolve) => {
        run.wake = resolve;
      });
    if (run.status === 'aborted') throw conflict('Run was aborted');
    if (!result || result.status === 'failed') {
      return fail(
        run,
        input,
        failure ?? {
          errorCode: 'WORKFLOW_STEP_FAILED',
          errorKind: result?.errorKind === 'transient' ? 'transient' : 'permanent',
        },
      );
    }
    if (result.status === 'waiting') {
      try {
        if (!result.wait) throw invalid('Missing workflow wait');
        return { status: 'waiting', checkpoint: checkpoint(input, result.wait, run) };
      } catch (error) {
        return fail(run, input, classify(error));
      }
    }
    emit({ ...identity(run), stepId: input.step.id, type: 'node_succeeded' });
    finish(run, 'resolved');
    return { ...result, status: 'resolved' };
  }

  async function resumeWait(
    orgId: string,
    waitToken: string,
    resumePayload: unknown,
    actorId: string,
  ): Promise<WorkflowStepResult> {
    const digest = tokenKey(orgId, waitToken);
    const pending = waits.get(digest);
    if (pending === undefined) throw new FasrunError(ErrorCodes.NOT_FOUND, 'Wait checkpoint not found');
    if (!pending) throw conflict('Wait token already consumed');
    const { run, input, checkpoint: record } = pending;
    if (run.paused || run.status !== 'waiting') throw conflict('Run is not ready to resume');
    if (!actorId.trim()) throw invalid('Resume requires an actor');
    if (record.timeoutAt && now() >= Date.parse(record.timeoutAt)) {
      emit({
        ...identity(run),
        stepId: record.stepId,
        type: 'node_failed',
        errorCode: ErrorCodes.PRECONDITION_FAILED,
        errorKind: 'permanent',
      });
      finish(run, 'failed');
      throw new FasrunError(ErrorCodes.PRECONDITION_FAILED, 'Wait checkpoint expired');
    }
    const entry = lookup(input);
    if (!entry.resume) throw invalid('Step does not support resume');
    // Claim synchronously, before notifying listeners or yielding to the handler.
    waits.set(digest, null);
    delete run.tokenKey;
    run.status = 'running';
    emit({ ...identity(run), stepId: record.stepId, type: 'node_resumed' });
    return invoke(run, input, () =>
      entry.resume!({
        ...structuredClone(input.context),
        stepId: record.stepId,
        waitToken,
        resumePayload,
        resumedBy: actorId,
      }),
    );
  }

  return {
    subscribeEvents(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async executeStepWithResume(request) {
      const input = structuredClone(request);
      const entry = lookup(input);
      const run = begin(input);
      return invoke(run, input, () => entry.execute({ ...structuredClone(input.context), stepId: input.step.id }));
    },
    createWaitCheckpoint(input, wait) {
      lookup(input);
      return checkpoint(structuredClone(input), wait);
    },
    resumeWait,
    async sendCommand(orgId, runId, raw) {
      const parsed = WorkflowCommandSchema.safeParse(raw);
      if (!parsed.success) throw invalid('Invalid workflow command');
      const command = parsed.data;
      const run = runs.get(key(orgId, runId));
      if (!run) throw new FasrunError(ErrorCodes.NOT_FOUND, 'Run not found');
      if (run.status === 'aborted' && command.type === 'abort') return { status: 'aborted' };
      if (run.status !== 'running' && run.status !== 'waiting') throw conflict('Run already finished');
      if (command.type === 'abort') {
        finish(run, 'aborted');
        return { status: 'aborted' };
      }
      if (command.type === 'pause') {
        run.paused = true;
        return { status: 'paused' };
      }
      if (command.waitToken && tokenKey(orgId, command.waitToken) !== run.tokenKey)
        throw conflict('Wait does not belong to run');
      run.paused = false;
      run.wake?.();
      delete run.wake;
      if (command.waitToken) {
        const result = await resumeWait(orgId, command.waitToken, command.payload, 'system:workflow');
        return { status: result.status, result };
      }
      return { status: run.status };
    },
  };
}
