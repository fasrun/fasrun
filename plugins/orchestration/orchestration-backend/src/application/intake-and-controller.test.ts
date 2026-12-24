// Unit tests for work intake service and two-phase controller (SF-5 T018, coverage threshold verification for application layer >= 80%).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import type { FileStorageService } from '@fasrun/backend-plugin-api';
import { FasrunError } from '@fasrun/contracts-core';
import type { AuthorizationService, AuthzService } from '@fasrun/plugin-identity-node';
import type {
  ControlFlowVersion,
  OrchestrationDataObject,
  PlanDocument,
  WorkDiscussionLink,
  WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import { describe, expect, it } from 'vitest';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { createStepCatalogRegistry } from './catalog-registry.js';
import { createDataFlowEngine } from './data-flow-engine.js';
import { createWorkIntakeService } from './intake-service.js';
import { createTwoPhaseController } from './two-phase-controller.js';

function createInMemoryOrchestrationEnv() {
  const works = new Map<string, WorkRecord>();
  const cfvs = new Map<string, ControlFlowVersion>();
  const objects = new Map<string, OrchestrationDataObject>();
  const links: WorkDiscussionLink[] = [];
  const blobs = new Map<string, Uint8Array>();
  let seq = 0;

  const repository = {
    findWorkBySourceEventKey(orgId: string, key: string) {
      return Promise.resolve([...works.values()].find((w) => w.orgId === orgId && w.sourceEventKey === key));
    },
    findWorkById(orgId: string, workId: string) {
      const w = works.get(workId);
      return Promise.resolve(w && w.orgId === orgId ? w : undefined);
    },
    insertWork(input: Parameters<OrchestrationRepository['insertWork']>[0]) {
      seq += 1;
      const now = new Date().toISOString();
      const work: WorkRecord = {
        workKey: 'WRK-1001',
        workSeq: 1001,
        id: `wrk_${seq}`,
        orgId: input.orgId,
        projectId: input.projectId,
        sourceEventKey: input.sourceEventKey,
        title: input.title,
        status: input.status,
        phase: input.phase,
        triggerMemberId: input.triggerMemberId,
        authorizationRecordId: input.authorizationRecordId,
        currentCfvId: null,
        replanCount: 0,
        maxReplans: input.maxReplans ?? 2,
        pendingHumanItems: [],
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      works.set(work.id, work);
      return Promise.resolve(work);
    },
    updateWork(input: Parameters<OrchestrationRepository['updateWork']>[0]) {
      const existing = works.get(input.workId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: WorkRecord = {
        ...existing,
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.phase !== undefined ? { phase: input.phase } : {}),
        ...(input.currentCfvId !== undefined ? { currentCfvId: input.currentCfvId } : {}),
        ...(input.replanCount !== undefined ? { replanCount: input.replanCount } : {}),
        ...(input.pendingHumanItems !== undefined ? { pendingHumanItems: input.pendingHumanItems } : {}),
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      works.set(updated.id, updated);
      return Promise.resolve(updated);
    },
    linkDiscussion(input: Parameters<OrchestrationRepository['linkDiscussion']>[0]) {
      seq += 1;
      const link: WorkDiscussionLink = {
        id: `wdl_${seq}`,
        orgId: input.orgId,
        workId: input.workId,
        discussionId: input.discussionId,
        role: input.role,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: input.createdBy,
        version: 1,
      };
      links.push(link);
      return Promise.resolve(link);
    },
    appendControlFlowVersion(input: Parameters<OrchestrationRepository['appendControlFlowVersion']>[0]) {
      seq += 1;
      const existingCount = [...cfvs.values()].filter((c) => c.workId === input.workId).length;
      const cfv: ControlFlowVersion = {
        id: `cfv_${seq}`,
        orgId: input.orgId,
        workId: input.workId,
        phase: input.phase,
        versionNumber: existingCount + 1,
        source: input.source,
        planDocument: input.planDocument,
        validationOk: input.validationOk,
        validationIssues: input.validationIssues,
        structureSignature: input.structureSignature,
        changeReason: input.changeReason,
        createdAt: new Date().toISOString(),
        createdBy: input.createdBy,
      };
      cfvs.set(cfv.id, cfv);
      return Promise.resolve(cfv);
    },
    findControlFlowVersionById(orgId: string, cfvId: string) {
      const c = cfvs.get(cfvId);
      return Promise.resolve(c && c.orgId === orgId ? c : undefined);
    },
    listControlFlowVersions(orgId: string, workId: string) {
      return Promise.resolve([...cfvs.values()].filter((c) => c.orgId === orgId && c.workId === workId));
    },
    insertDataObject(input: Parameters<OrchestrationRepository['insertDataObject']>[0]) {
      seq += 1;
      const obj: OrchestrationDataObject = {
        id: `dat_${seq}`,
        orgId: input.orgId,
        workId: input.workId ?? null,
        dataRef: input.dataRef,
        storageKey: input.storageKey,
        sourceLabel: input.sourceLabel,
        trust: input.trust,
        isExcluded: input.isExcluded,
        readScope: [...input.readScope],
        sizeBytes: input.sizeBytes,
        createdAt: new Date().toISOString(),
        createdBy: input.createdBy,
      };
      objects.set(`${input.orgId}:${input.dataRef}`, obj);
      return Promise.resolve(obj);
    },
    findDataObjectByRef(orgId: string, dataRef: string) {
      return Promise.resolve(objects.get(`${orgId}:${dataRef}`));
    },
  } as unknown as OrchestrationRepository;

  const fileStorage: FileStorageService = {
    put(key, bytes) {
      blobs.set(key, typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes);
      return Promise.resolve();
    },
    get(key) {
      return Promise.resolve(blobs.get(key));
    },
  };

  const audit = createInMemoryAuditService();
  const dataFlowEngine = createDataFlowEngine({ repository, fileStorage, audit });

  const allowedUsers = new Set(['mem_alice']);
  const authz = {
    check(input: { readonly principalId: string; readonly permission: string }) {
      const allowed = allowedUsers.has(input.principalId);
      return Promise.resolve({
        allowed,
        matchedRule: allowed ? 'builtin.allow' : 'default.deny',
        reason: allowed ? undefined : 'Not permitted',
      });
    },
    getEffectivePermissions() {
      return Promise.resolve({
        permissions: ['work.view', 'work.create', 'work.answer'],
        roles: ['org_admin'],
      });
    },
  } as unknown as AuthzService;

  const authorizationService = {
    createRecord(input: { readonly orgId: string; readonly requestStrength: string }) {
      return Promise.resolve({
        id: 'auth_1',
        orgId: input.orgId,
        policyVersion: 'v1',
        grantedPermissions: ['work.view', 'work.answer'],
        receiveScope: ['org'],
        requestStrength: input.requestStrength,
      });
    },
    getRecord() {
      return Promise.resolve({
        id: 'auth_1',
        orgId: 'org_1',
        policyVersion: 'v1',
        grantedPermissions: ['work.view', 'work.answer'],
        receiveScope: ['org'],
      });
    },
    verifyCheckpoint() {
      return Promise.resolve({
        valid: true,
        record: {
          id: 'auth_1',
          orgId: 'org_1',
          policyVersion: 'v1',
          grantedPermissions: ['work.view', 'work.answer'],
          receiveScope: ['org'],
        },
      });
    },
    isRevoked() {
      return Promise.resolve(false);
    },
  } as unknown as AuthorizationService;

  return { repository, dataFlowEngine, audit, authz, authorizationService, allowedUsers };
}

describe('WorkIntakeService and TwoPhaseController unit coverage (SF-5 T018)', () => {
  it('handles intake admission, bot=inferred downgrade, dedup, rejection, two-phase planning, replanning, and late message routing', async () => {
    const env = createInMemoryOrchestrationEnv();
    const writebacks: string[] = [];

    const intake = createWorkIntakeService({
      repository: env.repository,
      authz: env.authz,
      authorizationService: env.authorizationService,
      audit: env.audit,
      writeback: {
        executeWriteback(input: { readonly idempotencyKey: string }) {
          writebacks.push(input.idempotencyKey);
          return Promise.resolve({
            receiptId: 'wbr_1',
            idempotencyKey: input.idempotencyKey,
            deduplicated: false,
            externalId: 'comment-1',
          });
        },
      } as unknown as NonNullable<Parameters<typeof createWorkIntakeService>[0]['writeback']>,
    });

    // 1) Denied member -> rejected with writeback.
    const denied = await intake.intake({
      orgId: 'org_1',
      projectId: 'proj_1',
      sourceEventKey: 'gh:issue:1',
      source: 'github',
      title: 'Unauthorized',
      discussionId: 'dsc_1',
      triggerMemberId: 'mem_unauthorized',
      memberActive: true,
      writebackTarget: { integrationId: 'ext_1', repo: 'org/repo', issueNumber: 1 },
      requestId: 'req_1',
    });
    expect(denied.accepted).toBe(false);

    // 2) Bot trigger forces inferred strength; duplicate event deduplicates cleanly.
    const accepted = await intake.intake({
      orgId: 'org_1',
      projectId: 'proj_1',
      sourceEventKey: 'gh:issue:2',
      source: 'github',
      title: 'Bot issue',
      discussionId: 'dsc_2',
      triggerMemberId: 'mem_alice',
      memberActive: true,
      isBot: true,
      requestedStrength: 'explicit',
      maxReplans: 1,
      writebackTarget: { integrationId: 'ext_1', repo: 'org/repo', issueNumber: 2 },
      requestId: 'req_2',
    });
    expect(accepted.accepted).toBe(true);
    if (!accepted.accepted) return;
    expect(accepted.requestStrength).toBe('inferred');

    const dedup = await intake.intake({
      orgId: 'org_1',
      projectId: 'proj_1',
      sourceEventKey: 'gh:issue:2',
      source: 'github',
      title: 'Bot issue',
      discussionId: 'dsc_2',
      triggerMemberId: 'mem_alice',
      memberActive: true,
      requestId: 'req_3',
    });
    expect(dedup.accepted).toBe(true);
    if (dedup.accepted) expect(dedup.deduplicated).toBe(true);

    // 3) Two-phase controller: untrusted spec blocked; confirmed spec plans execution; runtime messages & late messages handled.
    const stepCatalog = createStepCatalogRegistry();
    stepCatalog.registerStep({
      key: 'agent.implement',
      version: '1.0.0',
      kind: 'agent',
      description: 'Agent step',
      requiredPermissions: ['work.answer'],
      deterministic: false,
      execute: () => Promise.resolve({ outputs: {} }),
    });

    const validExecPlan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf-exec-1',
      initialInputs: {},
      steps: [
        {
          id: 'step_a',
          kind: 'agent',
          catalogKey: 'agent.implement',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { out: 'string' },
          requiredPermissions: ['work.answer'],
          taskRef: 'T1',
          estimatedCostCents: 10,
        },
        {
          id: 'step_b',
          kind: 'agent',
          catalogKey: 'agent.implement',
          catalogVersion: '1.0.0',
          dependsOn: ['step_a'],
          inputs: {},
          outputs: { out: 'string' },
          requiredPermissions: ['work.answer'],
          taskRef: 'T2',
          estimatedCostCents: 10,
        },
      ],
    };

    const controller = createTwoPhaseController({
      repository: env.repository,
      dataFlowEngine: env.dataFlowEngine,
      authz: env.authz,
      authorizationService: env.authorizationService,
      planner: { plan: () => Promise.resolve(validExecPlan) },
      audit: env.audit,
    });

    const untrustedObj = await env.dataFlowEngine.registerObject({
      orgId: 'org_1',
      workId: accepted.work.id,
      kind: 'spec',
      logicalId: 'draft-1',
      content: 'draft',
      labels: { source: 'ticket', trust: 'untrusted', excluded: false },
      createdBy: 'mem_alice',
    });
    const confirmedObj = await env.dataFlowEngine.confirmObject({
      orgId: 'org_1',
      workId: accepted.work.id,
      kind: 'spec',
      logicalId: 'req-1',
      content: 'confirmed spec',
      confirmedBy: 'mem_alice',
    });

    const validationContext = {
      stepCatalog,
      grantedPermissions: ['work.view', 'work.answer'],
      budget: { remainingCents: 500, hardCapCents: 1000 },
      specTasks: ['T1', 'T2'],
      requiredGateRoles: [],
    };

    await expect(
      controller.confirmSpecAndPlanExecution({
        orgId: 'org_1',
        workId: accepted.work.id,
        workflowVersion: 'wf-exec-1',
        envTemplateVersion: 'env-1',
        confirmedSpecRefs: [{ layer: 'requirements', dataRef: untrustedObj.dataRef }],
        validationContext,
        actorId: 'mem_alice',
        requestId: 'req_4',
      }),
    ).rejects.toThrowError(FasrunError);

    const planned = await controller.confirmSpecAndPlanExecution({
      orgId: 'org_1',
      workId: accepted.work.id,
      workflowVersion: 'wf-exec-1',
      envTemplateVersion: 'env-1',
      confirmedSpecRefs: [{ layer: 'requirements', dataRef: confirmedObj.dataRef }],
      validationContext,
      actorId: 'mem_alice',
      requestId: 'req_5',
    });
    expect(planned.work.status).toBe('executing');

    // Unauthorized sender -> recorded_as_untrusted_data.
    const unauthMsg = await controller.handleRuntimeMessage({
      orgId: 'org_1',
      workId: accepted.work.id,
      senderMemberId: 'mem_other',
      messageText: 'please change plan',
      source: 'github_comment',
      workflowVersion: 'wf-exec-1',
      envTemplateVersion: 'env-1',
      confirmedSpecRefs: [{ layer: 'requirements', dataRef: confirmedObj.dataRef }],
      validationContext,
      requestId: 'req_6',
    });
    expect(unauthMsg.kind).toBe('recorded_as_untrusted_data');

    // Authorized sender -> replanned (count=1), then second replan exceeds maxReplans=1 -> needs_human.
    const replan1 = await controller.handleRuntimeMessage({
      orgId: 'org_1',
      workId: accepted.work.id,
      senderMemberId: 'mem_alice',
      messageText: 'adjust step b',
      source: 'workbench',
      workflowVersion: 'wf-exec-1',
      envTemplateVersion: 'env-1',
      confirmedSpecRefs: [{ layer: 'requirements', dataRef: confirmedObj.dataRef }],
      validationContext,
      requestId: 'req_7',
    });
    expect(replan1.kind).toBe('replanned');

    const replan2 = await controller.handleRuntimeMessage({
      orgId: 'org_1',
      workId: accepted.work.id,
      senderMemberId: 'mem_alice',
      messageText: 'adjust again',
      source: 'workbench',
      workflowVersion: 'wf-exec-1',
      envTemplateVersion: 'env-1',
      confirmedSpecRefs: [{ layer: 'requirements', dataRef: confirmedObj.dataRef }],
      validationContext,
      requestId: 'req_8',
    });
    expect(replan2.kind).toBe('needs_human');

    // Late message routing: forward to next pending agent step, then queue for trigger when all completed.
    const forwarded = await controller.routeLateMessage({
      orgId: 'org_1',
      workId: accepted.work.id,
      completedStepIds: ['step_a'],
      senderMemberId: 'mem_alice',
      messageText: 'late hint',
      source: 'github',
      requestId: 'req_9',
    });
    expect(forwarded.action).toBe('forwarded_to_agent_step');

    const queued = await controller.routeLateMessage({
      orgId: 'org_1',
      workId: accepted.work.id,
      completedStepIds: ['step_a', 'step_b'],
      senderMemberId: 'mem_alice',
      messageText: 'very late hint',
      source: 'github',
      requestId: 'req_10',
    });
    expect(queued.action).toBe('queued_for_trigger');
  });
});
