// Unit tests for ExecutionChainController ([claude-code -> codex -> agy]), infra retry separation, and ActiveExecutionTimer (SF-6 T004, D-4, TC-DSP-004, TC-DSP-005).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { ExecutorChainEntry } from '@fasrun/plugin-environment-common';
import { describe, expect, it } from 'vitest';
import {
  ActiveExecutionTimer,
  advanceExecutionChain,
  calculateTotalChainAttempts,
  createExecutionChainController,
  formatAttemptBranchName,
  planInitialExecutionAttempt,
} from './execution-chain.js';

const DEFAULT_CHAIN: readonly ExecutorChainEntry[] = [
  { executor: 'claude-code', maxAttempts: 2, model: 'claude-sonnet-4-6' },
  { executor: 'codex', maxAttempts: 2, model: 'gpt-5-codex' },
  { executor: 'agy', maxAttempts: 2, model: 'gemini-2.5-pro' },
];

describe('ExecutionChainController & ActiveExecutionTimer (R-environment-004)', () => {
  it('TC-DSP-004 retries same executor up to maxAttempts, switches across [claude-code -> codex -> agy], escalates to needs_human when exhausted, and separates up to 3 infra retries', async () => {
    const audit = createInMemoryAuditService();
    const controller = createExecutionChainController({ audit });
    const orgId = newId('org');
    const workId = newId('wrk');
    const actorId = newId('mem');

    expect(calculateTotalChainAttempts(DEFAULT_CHAIN)).toBe(6);

    // Attempt 1: claude-code (attempt 1/2)
    let state = controller.planInitial(DEFAULT_CHAIN, workId);
    expect(state).toMatchObject({
      executorIndex: 0,
      executorKey: 'claude-code',
      executorAttempt: 1,
      attemptNumber: 1,
      infraRetryCount: 0,
      branchName: formatAttemptBranchName(workId, 1),
    });

    // Infrastructure failures (3 times) MUST NOT consume executorAttempt or attemptNumber
    for (let infra = 1; infra <= 3; infra += 1) {
      const infraDecision = await controller.handleFailure({
        orgId,
        chain: DEFAULT_CHAIN,
        currentState: state,
        failureKind:
          infra === 1 ? 'infra_heartbeat_lost' : infra === 2 ? 'infra_node_offline' : 'infra_provider_outage',
        actorId,
        requestId: `req-infra-${infra}`,
      });
      expect(infraDecision.action).toBe('infra_retry');
      if (infraDecision.action === 'infra_retry') {
        expect(infraDecision.nextState.attemptNumber).toBe(1);
        expect(infraDecision.nextState.executorAttempt).toBe(1);
        expect(infraDecision.nextState.infraRetryCount).toBe(infra);
        expect(infraDecision.nextState.resumeFromBranch).toBe(state.branchName);
        state = infraDecision.nextState;
      }
    }

    // 4th consecutive infrastructure failure -> needs_human (infra_retry_exhausted)
    const infraExhausted = advanceExecutionChain({
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'infra_heartbeat_lost',
    });
    expect(infraExhausted).toMatchObject({
      action: 'needs_human',
      pendingHumanItem: {
        workId,
        reason: 'infra_retry_exhausted',
        infraRetryCount: 4,
      },
    });

    // Reset to fresh state and walk full logical chain: claude-code (2) -> codex (2) -> agy (2) -> needs_human
    state = planInitialExecutionAttempt(DEFAULT_CHAIN, workId);

    // Fail 1 (check_failed) -> claude-code attempt 2/2 (total attempt 2), resuming from attempt-1 branch
    const d1 = await controller.handleFailure({
      orgId,
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'check_failed',
      actorId,
      requestId: 'req-d1',
    });
    expect(d1.action).toBe('retry_same_executor');
    if (d1.action !== 'retry_same_executor') throw new Error('expected retry_same_executor');
    expect(d1.nextState).toMatchObject({
      executorKey: 'claude-code',
      executorAttempt: 2,
      attemptNumber: 2,
      branchName: formatAttemptBranchName(workId, 2),
      resumeFromBranch: formatAttemptBranchName(workId, 1),
    });
    state = d1.nextState;

    // Fail 2 (zero_commits) -> switch from claude-code to codex (attempt 1/2, total attempt 3)
    const d2 = await controller.handleFailure({
      orgId,
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'zero_commits',
      actorId,
      requestId: 'req-d2',
    });
    expect(d2).toMatchObject({
      action: 'switch_executor',
      previousExecutor: 'claude-code',
      nextExecutor: 'codex',
      nextState: {
        executorKey: 'codex',
        executorAttempt: 1,
        attemptNumber: 3,
        branchName: formatAttemptBranchName(workId, 3),
        resumeFromBranch: formatAttemptBranchName(workId, 2),
      },
    });
    if (d2.action !== 'switch_executor') throw new Error('expected switch_executor');
    state = d2.nextState;

    // Fail 3 -> codex attempt 2/2 (total attempt 4)
    const d3 = await controller.handleFailure({
      orgId,
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'check_failed',
      actorId,
      requestId: 'req-d3',
    });
    if (d3.action !== 'retry_same_executor') throw new Error('expected retry_same_executor');
    expect(d3.nextState).toMatchObject({ executorKey: 'codex', executorAttempt: 2, attemptNumber: 4 });
    state = d3.nextState;

    // Fail 4 -> switch from codex to agy (attempt 1/2, total attempt 5)
    const d4 = await controller.handleFailure({
      orgId,
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'executor_error',
      actorId,
      requestId: 'req-d4',
    });
    expect(d4).toMatchObject({
      action: 'switch_executor',
      previousExecutor: 'codex',
      nextExecutor: 'agy',
      nextState: { executorKey: 'agy', executorAttempt: 1, attemptNumber: 5 },
    });
    if (d4.action !== 'switch_executor') throw new Error('expected switch_executor');
    state = d4.nextState;

    // Fail 5 -> agy attempt 2/2 (total attempt 6)
    const d5 = await controller.handleFailure({
      orgId,
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'check_failed',
      actorId,
      requestId: 'req-d5',
    });
    if (d5.action !== 'retry_same_executor') throw new Error('expected retry_same_executor');
    expect(d5.nextState).toMatchObject({ executorKey: 'agy', executorAttempt: 2, attemptNumber: 6 });
    state = d5.nextState;

    // Fail 6 -> entire chain exhausted -> needs_human + audit!
    const d6 = await controller.handleFailure({
      orgId,
      chain: DEFAULT_CHAIN,
      currentState: state,
      failureKind: 'check_failed',
      actorId,
      requestId: 'req-d6',
    });
    expect(d6).toMatchObject({
      action: 'needs_human',
      pendingHumanItem: {
        workId,
        reason: 'executor_chain_exhausted',
        attemptedExecutors: ['claude-code', 'codex', 'agy'],
        totalAttempts: 6,
        lastBranchName: formatAttemptBranchName(workId, 6),
      },
    });

    const records = (await audit.list?.(orgId)) ?? [];
    expect(records.some((r) => r.action === 'environment.chain.executor_switched')).toBe(true);
    expect(records.some((r) => r.action === 'environment.chain.needs_human')).toBe(true);
  });

  it('TC-DSP-005 ActiveExecutionTimer strictly excludes waiting_input duration from the execution timeout budget', () => {
    let nowMs = 1_000_000;
    let timedOutCount = 0;

    // 60-minute budget (3_600_000ms)
    const timer = new ActiveExecutionTimer({
      timeoutMs: 3_600_000,
      clock: () => nowMs,
      onTimeout: () => {
        timedOutCount += 1;
      },
    });

    timer.start();
    // Run 30 minutes
    nowMs += 1_800_000;
    expect(timer.checkNow()).toBe(false);
    expect(timer.getActiveElapsedMs()).toBe(1_800_000);

    // Pause for human clarification for 3 FULL HOURS (10_800_000ms) -> MUST NOT count toward timeout!
    timer.pauseForInput();
    expect(timer.isPaused()).toBe(true);
    nowMs += 10_800_000;
    expect(timer.checkNow()).toBe(false);
    expect(timer.getActiveElapsedMs()).toBe(1_800_000);
    expect(timedOutCount).toBe(0);

    // Resume and run another 29 minutes (total active = 59 minutes < 60m)
    timer.resumeFromInput();
    nowMs += 1_740_000;
    expect(timer.checkNow()).toBe(false);
    expect(timer.getActiveElapsedMs()).toBe(3_540_000);

    // Run 2 more minutes (total active = 61 minutes >= 60m) -> times out!
    nowMs += 120_000;
    expect(timer.checkNow()).toBe(true);
    expect(timer.hasTimedOut()).toBe(true);
    expect(timedOutCount).toBe(1);
    timer.stop();
  });
});
