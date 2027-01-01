// Unit tests for ExecutionClosureCoordinator (SF-6 T011/T012, D-11, R-orchestration-009).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { ErrorCodes, newId } from '@fasrun/contracts-core';
import type { MultiRepoMergeCoordinator } from '@fasrun/plugin-connect-node';
import type { AuthzService } from '@fasrun/plugin-identity-node';
import type { WorkRecord } from '@fasrun/plugin-orchestration-common';
import { describe, expect, it } from 'vitest';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { DurableRuntime } from '../infrastructure/runtime/durable-runtime.js';
import { createStepCatalogRegistry } from './catalog-registry.js';
import { createExecutionClosureCoordinator, type NodeControlFrameDispatch } from './execution-closure.js';

function makeWork(orgId: string, triggerMemberId: string): WorkRecord {
  const now = new Date().toISOString();
  return {
    teamId: 'team',
    workKey: 'WRK-1001',
    workSeq: 1001,
    id: newId('wrk'),
    orgId,
    projectId: newId('prj'),
    sourceEventKey: `evt:${newId('msg')}`,
    title: 'Closure unit test work',
    status: 'executing',
    phase: 'execution',
    triggerMemberId,
    authorizationRecordId: newId('ath'),
    currentCfvId: null,
    replanCount: 0,
    maxReplans: 3,
    pendingHumanItems: [],
    createdAt: now,
    updatedAt: now,
    createdBy: triggerMemberId,
    version: 1,
  };
}

function makeFixture(allowAuthz = true) {
  const orgId = newId('org');
  const triggerId = newId('usr');
  const reviewerId = newId('usr');
  const approverId = newId('usr');
  let work = makeWork(orgId, triggerId);

  const repository = {
    findWorkById: (_o: string, id: string) => Promise.resolve(id === work.id ? work : undefined),
    updateWork: (_o: string, _id: string, patch: Partial<WorkRecord>) => {
      work = { ...work, ...patch, version: work.version + 1 };
      return Promise.resolve(work);
    },
  } as unknown as OrchestrationRepository;

  const authz = {
    check: () =>
      Promise.resolve(allowAuthz ? { allowed: true } : { allowed: false, reason: 'missing required permission' }),
  } as unknown as AuthzService;

  const submittedMessages: unknown[] = [];
  const durableRuntime = {
    submitHumanMessage: (input: unknown) => {
      submittedMessages.push(input);
      return Promise.resolve({
        workflowId: 'wf_msg',
        getResult: () => Promise.resolve({ delivered: true }),
      });
    },
  } as unknown as DurableRuntime;

  const frames: NodeControlFrameDispatch[] = [];
  const audit = createInMemoryAuditService();
  const stepCatalog = createStepCatalogRegistry();
  stepCatalog.registerStep({
    key: 'spec.archive',
    version: '1.0.0',
    kind: 'system',
    requiredPermissions: ['spec.write'],
    execute: () =>
      Promise.resolve({
        outputs: {
          sourcePrefix: 'changes/SF-1-demo',
          archivePrefix: 'changes/archive/2026-12-14-SF-1-demo',
          updatedSpecs: { 'specs/demo/spec.md': '# demo' },
        },
      }),
  });

  let mergeStatus: 'completed' | 'needs_human' | 'repair_required' = 'completed';
  const mergeCoordinator: MultiRepoMergeCoordinator = {
    executeMultiRepoMerge: () =>
      Promise.resolve({
        status: mergeStatus,
        orderedRepos: ['acme/app'],
        outcomes: [],
        mergedPrs: mergeStatus === 'completed' ? [{ repo: 'acme/app', pullNumber: 10, mode: 'merge_queue' }] : [],
        pendingPrs: mergeStatus === 'completed' ? [] : [{ repo: 'acme/app', pullNumber: 10 }],
        rolledBack: false,
      }),
  };

  const coordinator = createExecutionClosureCoordinator({
    repository,
    authz,
    durableRuntime,
    stepCatalog,
    mergeCoordinator,
    sendNodeControlFrame: (frame) => {
      frames.push(frame);
      return true;
    },
    audit,
  });

  return {
    orgId,
    triggerId,
    reviewerId,
    approverId,
    work,
    coordinator,
    frames,
    submittedMessages,
    setMergeStatus: (s: 'completed' | 'needs_human' | 'repair_required') => {
      mergeStatus = s;
    },
  };
}

describe('ExecutionClosureCoordinator unit tests (SF-6 T012 coverage)', () => {
  it('handles clarification questions via message_queue and pause/resume/cancel/takeover interventions', async () => {
    const f = makeFixture();
    const runId = newId('run');
    const nodeId = newId('nod');

    const q = await f.coordinator.recordExecutionQuestion({
      orgId: f.orgId,
      workId: f.work.id,
      runId,
      nodeId,
      questionId: 'q-1',
      prompt: 'Choose retry backoff?',
      actorId: 'svc_node',
      requestId: 'req_q1',
    });
    expect(q.answered).toBe(false);

    const ans = await f.coordinator.answerExecutionQuestion({
      orgId: f.orgId,
      workId: f.work.id,
      questionId: 'q-1',
      answer: 'Use 5s exponential backoff',
      actorId: f.triggerId,
      requestId: 'req_ans1',
    });
    expect(ans.resumed).toBe(true);
    expect(ans.dispatchedViaMessageQueue).toBe(true);
    expect(ans.nodeFrameSent).toBe(true);
    expect(f.submittedMessages).toHaveLength(1);
    expect(f.frames.some((fr) => fr.kind === 'input_answer')).toBe(true);

    // Pause, resume, cancel (preserves branch), takeover (locks auto-retry)
    const paused = await f.coordinator.interveneWork({
      orgId: f.orgId,
      workId: f.work.id,
      action: 'pause',
      nodeId,
      runId,
      actorId: f.triggerId,
      requestId: 'req_pause',
    });
    expect(paused.status).toBe('waiting_human_gate');

    const resumed = await f.coordinator.interveneWork({
      orgId: f.orgId,
      workId: f.work.id,
      action: 'resume',
      nodeId,
      runId,
      actorId: f.triggerId,
      requestId: 'req_resume',
    });
    expect(resumed.status).toBe('executing');

    const takenOver = await f.coordinator.interveneWork({
      orgId: f.orgId,
      workId: f.work.id,
      action: 'takeover',
      nodeId,
      runId,
      actorId: f.reviewerId,
      requestId: 'req_takeover',
    });
    expect(takenOver.autoRetryLocked).toBe(true);

    const cancelled = await f.coordinator.interveneWork({
      orgId: f.orgId,
      workId: f.work.id,
      action: 'cancel',
      nodeId,
      runId,
      branchName: 'fasrun/wrk/attempt-1',
      actorId: f.triggerId,
      requestId: 'req_cancel',
    });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.branchPreserved).toBe(true);
    expect(cancelled.branchName).toBe('fasrun/wrk/attempt-1');

    // RBAC denial blocks intervention
    const denied = makeFixture(false);
    await expect(
      denied.coordinator.interveneWork({
        orgId: denied.orgId,
        workId: denied.work.id,
        action: 'pause',
        actorId: denied.triggerId,
        requestId: 'req_denied',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
  });

  it('enforces SoD approvals and handles completed, rebase_conflict, and needs_human merge outcomes', async () => {
    const f = makeFixture();

    await expect(
      f.coordinator.recordCodePrApproval({
        orgId: f.orgId,
        workId: f.work.id,
        repo: 'acme/app',
        pullNumber: 10,
        approvalKind: 'independent_review',
        approverMemberId: f.triggerId,
        requestId: 'req_sod',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    await f.coordinator.recordCodePrApproval({
      orgId: f.orgId,
      workId: f.work.id,
      repo: 'acme/app',
      pullNumber: 10,
      approvalKind: 'independent_review',
      approverMemberId: f.reviewerId,
      requestId: 'req_rev',
    });
    await f.coordinator.recordCodePrApproval({
      orgId: f.orgId,
      workId: f.work.id,
      repo: 'acme/app',
      pullNumber: 10,
      approvalKind: 'merge_approval',
      approverMemberId: f.approverId,
      requestId: 'req_mrg',
    });
    expect(f.coordinator.getCodePrApprovalState(f.work.id, 'acme/app', 10)?.mergeApproverId).toBe(f.approverId);

    const baseInput = {
      orgId: f.orgId,
      workId: f.work.id,
      pullRequests: [
        { repo: 'acme/app', pullNumber: 10, integrationId: newId('int'), dependsOnRepos: [], ciPassed: true },
      ],
      specFiles: { 'config.yaml': 'version: 1\n' },
      changeDir: 'SF-1-demo',
      actorId: f.approverId,
      requestId: 'req_close',
    };

    f.setMergeStatus('repair_required');
    const conflictRes = await f.coordinator.completeCodePrMergeAndArchive(baseInput);
    expect(conflictRes.status).toBe('repair_required');

    f.setMergeStatus('needs_human');
    const humanRes = await f.coordinator.completeCodePrMergeAndArchive(baseInput);
    expect(humanRes.status).toBe('needs_human');

    f.setMergeStatus('completed');
    const okRes = await f.coordinator.completeCodePrMergeAndArchive(baseInput);
    expect(okRes.status).toBe('completed');
    expect(okRes.archiveResult?.archivePrefix).toBe('changes/archive/2026-12-14-SF-1-demo');
  });
});

it('routes experiment review to a distinct authorized human without approving the PR', async () => {
  for (const allowed of [true, false]) {
    const f = makeFixture(allowed);
    const request = {
      orgId: f.orgId,
      teamId: 'team',
      workId: f.work.id,
      actorId: f.approverId,
      requestId: 'request',
      actorKind: 'member' as const,
      candidateIds: [f.approverId, f.triggerId, 'agt_1'],
    };
    await expect(f.coordinator.selectExperimentReviewer(request)).rejects.toThrow();
    for (const actorKind of ['service', 'agent'] as const)
      await expect(
        f.coordinator.selectExperimentReviewer({ ...request, actorKind, candidateIds: [f.reviewerId] }),
      ).rejects.toThrow();
    const result = f.coordinator.selectExperimentReviewer({
      ...request,
      candidateIds: [...request.candidateIds, f.reviewerId],
    });
    if (allowed) expect(await result).toBe(f.reviewerId);
    else await expect(result).rejects.toThrow();
    expect(f.coordinator.getCodePrApprovalState(f.work.id, 'repo', 1)).toBeUndefined();
  }
});
