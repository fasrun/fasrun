// Ordered executor chain controller ([claude-code, codex, agy]), infra retry separation, and active-elapsed execution timer (SF-6 T004, D-4, R-environment-004).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { ExecutorChainEntry, ExecutorKey } from '@fasrun/plugin-environment-common';

export const DEFAULT_CHAIN_MAX_INFRA_RETRIES = 3;

export type ExecutionFailureKind =
  | 'infra_heartbeat_lost'
  | 'infra_node_offline'
  | 'infra_provider_outage'
  | 'check_failed'
  | 'zero_commits'
  | 'executor_error'
  | 'timeout'
  | 'hook_failed';

export function isInfrastructureFailure(kind: ExecutionFailureKind): boolean {
  return kind === 'infra_heartbeat_lost' || kind === 'infra_node_offline' || kind === 'infra_provider_outage';
}

/** Deterministic agent branch naming per D-4: `fasrun/<workId>/attempt-<n>`. */
export function formatAttemptBranchName(workId: string, attemptNumber: number): string {
  if (!Number.isInteger(attemptNumber) || attemptNumber < 1) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `attemptNumber must be a positive integer; got ${attemptNumber}`,
    );
  }
  return `fasrun/${workId}/attempt-${attemptNumber}`;
}

/** Total executor attempts across the entire chain, aligned with orchestration validator retry/budget checks. */
export function calculateTotalChainAttempts(chain: readonly ExecutorChainEntry[]): number {
  return chain.reduce((sum, entry) => sum + entry.maxAttempts, 0);
}

export interface ExecutionChainState {
  readonly workId: string;
  readonly executorIndex: number;
  readonly executorKey: ExecutorKey;
  readonly model?: string;
  readonly executorAttempt: number;
  readonly attemptNumber: number;
  readonly infraRetryCount: number;
  readonly branchName: string;
  readonly resumeFromBranch?: string;
}

export interface PendingHumanEscalation {
  readonly workId: string;
  readonly reason: 'executor_chain_exhausted' | 'infra_retry_exhausted';
  readonly attemptedExecutors: readonly ExecutorKey[];
  readonly totalAttempts: number;
  readonly infraRetryCount: number;
  readonly lastFailureKind: ExecutionFailureKind;
  readonly lastBranchName: string;
  readonly summary: string;
}

export type ExecutionChainDecision =
  | {
      readonly action: 'infra_retry';
      readonly nextState: ExecutionChainState;
    }
  | {
      readonly action: 'retry_same_executor';
      readonly nextState: ExecutionChainState;
    }
  | {
      readonly action: 'switch_executor';
      readonly previousExecutor: ExecutorKey;
      readonly nextExecutor: ExecutorKey;
      readonly nextState: ExecutionChainState;
    }
  | {
      readonly action: 'needs_human';
      readonly pendingHumanItem: PendingHumanEscalation;
    };

export function planInitialExecutionAttempt(chain: readonly ExecutorChainEntry[], workId: string): ExecutionChainState {
  const first = chain[0];
  if (!first) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Execution chain must contain at least one executor entry', {
      problemCode: 'environment.empty_executor_chain',
    });
  }
  return {
    workId,
    executorIndex: 0,
    executorKey: first.executor,
    ...(first.model !== undefined ? { model: first.model } : {}),
    executorAttempt: 1,
    attemptNumber: 1,
    infraRetryCount: 0,
    branchName: formatAttemptBranchName(workId, 1),
  };
}

/**
 * Pure state transition for the ordered executor chain (R-environment-004.S1, TC-DSP-004):
 * - Infrastructure failures increment `infraRetryCount` (up to `maxInfraRetries`, default 3) WITHOUT
 *   consuming `executorAttempt` or `attemptNumber`, resuming on the same branch.
 * - Logical/coding failures consume `executorAttempt` up to the current entry's `maxAttempts`, then
 *   advance to the next executor in the chain (`claude-code -> codex -> agy`), resuming from the prior
 *   attempt branch HEAD.
 * - Exhausting either `maxInfraRetries` or the entire executor chain transitions to `needs_human`.
 */
export function advanceExecutionChain(input: {
  readonly chain: readonly ExecutorChainEntry[];
  readonly currentState: ExecutionChainState;
  readonly failureKind: ExecutionFailureKind;
  readonly maxInfraRetries?: number;
}): ExecutionChainDecision {
  const maxInfraRetries = input.maxInfraRetries ?? DEFAULT_CHAIN_MAX_INFRA_RETRIES;
  const { chain, currentState, failureKind } = input;
  const currentEntry = chain[currentState.executorIndex];
  if (!currentEntry) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid executorIndex ${currentState.executorIndex}`);
  }

  if (isInfrastructureFailure(failureKind)) {
    const nextInfraRetryCount = currentState.infraRetryCount + 1;
    if (nextInfraRetryCount <= maxInfraRetries) {
      return {
        action: 'infra_retry',
        nextState: {
          ...currentState,
          infraRetryCount: nextInfraRetryCount,
          resumeFromBranch: currentState.branchName,
        },
      };
    }

    const attemptedExecutors = chain.slice(0, currentState.executorIndex + 1).map((e) => e.executor);
    return {
      action: 'needs_human',
      pendingHumanItem: {
        workId: currentState.workId,
        reason: 'infra_retry_exhausted',
        attemptedExecutors,
        totalAttempts: currentState.attemptNumber,
        infraRetryCount: nextInfraRetryCount,
        lastFailureKind: failureKind,
        lastBranchName: currentState.branchName,
        summary: `Infrastructure failure (${failureKind}) exceeded max ${maxInfraRetries} automatic retries`,
      },
    };
  }

  // Logical/coding failure: consume current executor's attempt budget first
  if (currentState.executorAttempt < currentEntry.maxAttempts) {
    const nextAttemptNumber = currentState.attemptNumber + 1;
    return {
      action: 'retry_same_executor',
      nextState: {
        workId: currentState.workId,
        executorIndex: currentState.executorIndex,
        executorKey: currentEntry.executor,
        ...(currentEntry.model !== undefined ? { model: currentEntry.model } : {}),
        executorAttempt: currentState.executorAttempt + 1,
        attemptNumber: nextAttemptNumber,
        infraRetryCount: 0,
        branchName: formatAttemptBranchName(currentState.workId, nextAttemptNumber),
        resumeFromBranch: currentState.branchName,
      },
    };
  }

  // Current executor exhausted: advance to next executor in chain
  const nextIndex = currentState.executorIndex + 1;
  const nextEntry = chain[nextIndex];
  if (nextEntry) {
    const nextAttemptNumber = currentState.attemptNumber + 1;
    return {
      action: 'switch_executor',
      previousExecutor: currentEntry.executor,
      nextExecutor: nextEntry.executor,
      nextState: {
        workId: currentState.workId,
        executorIndex: nextIndex,
        executorKey: nextEntry.executor,
        ...(nextEntry.model !== undefined ? { model: nextEntry.model } : {}),
        executorAttempt: 1,
        attemptNumber: nextAttemptNumber,
        infraRetryCount: 0,
        branchName: formatAttemptBranchName(currentState.workId, nextAttemptNumber),
        resumeFromBranch: currentState.branchName,
      },
    };
  }

  // Entire chain exhausted -> escalate to needs_human
  return {
    action: 'needs_human',
    pendingHumanItem: {
      workId: currentState.workId,
      reason: 'executor_chain_exhausted',
      attemptedExecutors: chain.map((e) => e.executor),
      totalAttempts: currentState.attemptNumber,
      infraRetryCount: currentState.infraRetryCount,
      lastFailureKind: failureKind,
      lastBranchName: currentState.branchName,
      summary: `All executors in chain [${chain.map((e) => e.executor).join(' -> ')}] exhausted after ${currentState.attemptNumber} attempts (last failure: ${failureKind})`,
    },
  };
}

export interface ExecutionChainController {
  planInitial(chain: readonly ExecutorChainEntry[], workId: string): ExecutionChainState;
  handleFailure(input: {
    readonly orgId: string;
    readonly chain: readonly ExecutorChainEntry[];
    readonly currentState: ExecutionChainState;
    readonly failureKind: ExecutionFailureKind;
    readonly actorId: string;
    readonly requestId: string;
    readonly maxInfraRetries?: number;
  }): Promise<ExecutionChainDecision>;
}

/** Audit-backed execution chain controller for orchestration / control-plane integration (D-4). */
export function createExecutionChainController(deps: { readonly audit?: AuditService } = {}): ExecutionChainController {
  return {
    planInitial: planInitialExecutionAttempt,
    async handleFailure(input) {
      const decision = advanceExecutionChain({
        chain: input.chain,
        currentState: input.currentState,
        failureKind: input.failureKind,
        ...(input.maxInfraRetries !== undefined ? { maxInfraRetries: input.maxInfraRetries } : {}),
      });

      if (deps.audit) {
        const ctx = { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId };
        if (decision.action === 'needs_human') {
          await deps.audit.record(ctx, 'environment.chain.needs_human', {
            workId: decision.pendingHumanItem.workId,
            reason: decision.pendingHumanItem.reason,
            attemptedExecutors: decision.pendingHumanItem.attemptedExecutors,
            totalAttempts: decision.pendingHumanItem.totalAttempts,
            infraRetryCount: decision.pendingHumanItem.infraRetryCount,
            lastFailureKind: decision.pendingHumanItem.lastFailureKind,
            lastBranchName: decision.pendingHumanItem.lastBranchName,
          });
        } else if (decision.action === 'switch_executor') {
          await deps.audit.record(ctx, 'environment.chain.executor_switched', {
            workId: decision.nextState.workId,
            previousExecutor: decision.previousExecutor,
            nextExecutor: decision.nextExecutor,
            attemptNumber: decision.nextState.attemptNumber,
            branchName: decision.nextState.branchName,
          });
        } else if (decision.action === 'infra_retry') {
          await deps.audit.record(ctx, 'environment.chain.infra_retry', {
            workId: decision.nextState.workId,
            executorKey: decision.nextState.executorKey,
            attemptNumber: decision.nextState.attemptNumber,
            infraRetryCount: decision.nextState.infraRetryCount,
            failureKind: input.failureKind,
          });
        } else {
          await deps.audit.record(ctx, 'environment.chain.attempt_retried', {
            workId: decision.nextState.workId,
            executorKey: decision.nextState.executorKey,
            executorAttempt: decision.nextState.executorAttempt,
            attemptNumber: decision.nextState.attemptNumber,
            branchName: decision.nextState.branchName,
          });
        }
      }

      return decision;
    },
  };
}

/**
 * Active-elapsed execution timeout tracker that strictly excludes `waiting_input` pauses (R-environment-004.S2, TC-DSP-005).
 */
export class ActiveExecutionTimer {
  private readonly timeoutMs: number;
  private readonly clock: () => number;
  private readonly onTimeout: () => void;

  private activeElapsedMs = 0;
  private runningSince: number | undefined;
  private paused = false;
  private timedOut = false;
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: { readonly timeoutMs: number; readonly onTimeout: () => void; readonly clock?: () => number }) {
    this.timeoutMs = Math.max(1, options.timeoutMs);
    this.onTimeout = options.onTimeout;
    this.clock = options.clock ?? (() => Date.now());
  }

  start(): void {
    if (this.stopped || this.timedOut) return;
    this.paused = false;
    this.runningSince = this.clock();
    this.armTimer();
  }

  pauseForInput(): number {
    if (this.stopped || this.timedOut || this.paused) {
      return this.getActiveElapsedMs();
    }
    this.accumulate();
    this.paused = true;
    this.runningSince = undefined;
    this.clearTimer();
    return this.activeElapsedMs;
  }

  resumeFromInput(): void {
    if (this.stopped || this.timedOut || !this.paused) return;
    this.paused = false;
    this.runningSince = this.clock();
    this.armTimer();
  }

  stop(): number {
    if (!this.stopped) {
      this.accumulate();
      this.stopped = true;
      this.runningSince = undefined;
      this.clearTimer();
    }
    return this.activeElapsedMs;
  }

  getActiveElapsedMs(): number {
    if (this.runningSince !== undefined && !this.paused && !this.stopped) {
      return this.activeElapsedMs + Math.max(0, this.clock() - this.runningSince);
    }
    return this.activeElapsedMs;
  }

  isPaused(): boolean {
    return this.paused;
  }

  hasTimedOut(): boolean {
    return this.timedOut;
  }

  /** Evaluates timeout immediately against current clock (useful for deterministic clock-driven tests). */
  checkNow(): boolean {
    if (this.stopped || this.timedOut || this.paused) return this.timedOut;
    if (this.getActiveElapsedMs() >= this.timeoutMs) {
      this.triggerTimeout();
      return true;
    }
    return false;
  }

  private accumulate(): void {
    if (this.runningSince !== undefined) {
      this.activeElapsedMs += Math.max(0, this.clock() - this.runningSince);
      this.runningSince = undefined;
    }
  }

  private armTimer(): void {
    this.clearTimer();
    const remaining = this.timeoutMs - this.getActiveElapsedMs();
    if (remaining <= 0) {
      this.triggerTimeout();
      return;
    }
    this.timer = setTimeout(() => {
      if (!this.checkNow() && !this.paused && !this.stopped) this.armTimer();
    }, remaining);
    this.timer.unref();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private triggerTimeout(): void {
    if (this.timedOut || this.stopped) return;
    this.accumulate();
    this.timedOut = true;
    this.clearTimer();
    this.onTimeout();
  }
}
