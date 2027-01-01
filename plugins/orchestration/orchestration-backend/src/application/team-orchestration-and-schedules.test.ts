// Unit tests for team orchestration workbench/transfer/dispatch, DBOS schedule rules, and HTTP routes (SF-8 T004, D-4, R-orchestration-010, TC-ID-003, TC-TEAM-001).
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { AuthorizationRecord, AuthzCheckRequest, AuthzDecision } from '@fasrun/plugin-identity-common';
import type { AuthorizationService, AuthzService, CreateAuthorizationRecordInput } from '@fasrun/plugin-identity-node';
import type { ControlFlowVersion, ScheduleRuleRecord, WorkRecord } from '@fasrun/plugin-orchestration-common';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { registerOrchestrationRoutes } from './orchestration-routes.js';
import {
  createScheduleRuleService,
  isValidCronExpression,
  matchesCronAt,
  scheduleDue,
  registerDbosScheduledRuleTrigger,
} from './schedule-rule-service.js';
import { createTeamOrchestrationService } from './team-orchestration-service.js';

function createMemoryAudit(): {
  audit: AuditService;
  events: Array<{ action: string; details: Record<string, unknown> }>;
} {
  const events: Array<{ action: string; details: Record<string, unknown> }> = [];
  const audit: AuditService = {
    record: (_ctx, action, details): Promise<void> => {
      events.push({ action, details: { ...(details ?? {}) } });
      return Promise.resolve();
    },
  };
  return { audit, events };
}

function createMemoryRepo(): {
  repo: OrchestrationRepository;
  works: Map<string, WorkRecord>;
  rules: Map<string, ScheduleRuleRecord>;
  cfvs: ControlFlowVersion[];
} {
  const works = new Map<string, WorkRecord>();
  const rules = new Map<string, ScheduleRuleRecord>();
  const cfvs: ControlFlowVersion[] = [];
  const now = () => new Date().toISOString();

  const partialRepo: Pick<
    OrchestrationRepository,
    | 'insertWork'
    | 'findWorkById'
    | 'findWorkBySourceEventKey'
    | 'listWorks'
    | 'updateWork'
    | 'appendControlFlowVersion'
    | 'findControlFlowVersionById'
    | 'listControlFlowVersions'
    | 'insertScheduleRule'
    | 'getScheduleRuleById'
    | 'listScheduleRules'
    | 'updateScheduleRule'
    | 'recordScheduleRuleOutcome'
  > = {
    insertWork: (input) => {
      const w: WorkRecord = {
        workKey: 'WRK-1001',
        workSeq: 1001,
        id: newId('wrk'),
        orgId: input.orgId,
        projectId: input.projectId,
        sourceEventKey: input.sourceEventKey,
        title: input.title,
        workType: input.workType ?? 'feature',
        source: input.source ?? 'workbench',
        callMode: input.callMode ?? 'team_api',
        teamId: input.teamId ?? null,
        repo: input.repo ?? null,
        processTemplateId: input.processTemplateId ?? null,
        scheduleRuleId: input.scheduleRuleId ?? null,
        dispatchPriority: input.dispatchPriority ?? 0,
        status: input.status,
        phase: input.phase,
        triggerMemberId: input.triggerMemberId,
        authorizationRecordId: input.authorizationRecordId,
        currentCfvId: null,
        replanCount: 0,
        maxReplans: input.maxReplans ?? 2,
        pendingHumanItems: [],
        createdAt: now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: 1,
      };
      works.set(w.id, w);
      return Promise.resolve(w);
    },
    findWorkById: (orgId, workId) => {
      const w = works.get(workId);
      return Promise.resolve(w && w.orgId === orgId ? w : undefined);
    },
    findWorkBySourceEventKey: (orgId, sourceEventKey) =>
      Promise.resolve([...works.values()].find((w) => w.orgId === orgId && w.sourceEventKey === sourceEventKey)),
    listWorks: (orgId) =>
      Promise.resolve(
        [...works.values()]
          .filter((w) => w.orgId === orgId)
          .sort((a, b) => (b.dispatchPriority ?? 0) - (a.dispatchPriority ?? 0)),
      ),
    updateWork: (input) => {
      const existing = works.get(input.workId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: WorkRecord = {
        ...existing,
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.phase !== undefined ? { phase: input.phase } : {}),
        ...(input.currentCfvId !== undefined ? { currentCfvId: input.currentCfvId } : {}),
        ...(input.replanCount !== undefined ? { replanCount: input.replanCount } : {}),
        ...(input.pendingHumanItems !== undefined ? { pendingHumanItems: input.pendingHumanItems } : {}),
        ...(input.triggerMemberId !== undefined ? { triggerMemberId: input.triggerMemberId } : {}),
        ...(input.authorizationRecordId !== undefined ? { authorizationRecordId: input.authorizationRecordId } : {}),
        ...(input.dispatchPriority !== undefined ? { dispatchPriority: input.dispatchPriority } : {}),
        ...(input.triageConfidence !== undefined ? { triageConfidence: input.triageConfidence } : {}),
        ...(input.triageConfidenceReason !== undefined ? { triageConfidenceReason: input.triageConfidenceReason } : {}),
        updatedAt: now(),
        version: existing.version + 1,
      };
      works.set(updated.id, updated);
      return Promise.resolve(updated);
    },
    appendControlFlowVersion: (input) => {
      const cfv: ControlFlowVersion = {
        id: newId('cfv'),
        orgId: input.orgId,
        workId: input.workId,
        versionNumber: cfvs.filter((c) => c.workId === input.workId).length + 1,
        phase: input.phase,
        source: input.source,
        planDocument: input.planDocument,
        validationOk: input.validationOk,
        validationIssues: input.validationIssues,
        structureSignature: input.structureSignature,
        changeReason: input.changeReason,
        createdAt: now(),
        createdBy: input.createdBy,
      };
      cfvs.push(cfv);
      return Promise.resolve(cfv);
    },
    findControlFlowVersionById: (orgId, cfvId) =>
      Promise.resolve(cfvs.find((c) => c.orgId === orgId && c.id === cfvId)),
    listControlFlowVersions: (orgId, workId) =>
      Promise.resolve(cfvs.filter((c) => c.orgId === orgId && c.workId === workId)),
    insertScheduleRule: (input) => {
      const r: ScheduleRuleRecord = {
        id: newId('scr'),
        orgId: input.orgId,
        teamId: input.teamId,
        projectId: input.projectId,
        repo: input.repo,
        name: input.name,
        cronExpr: input.cronExpr,
        timezone: input.timezone ?? 'UTC',
        processTemplateId: input.processTemplateId ?? null,
        serviceAccountId: input.serviceAccountId,
        enabled: input.enabled ?? true,
        preAuthorizedBy: input.preAuthorizedBy,
        preAuthorizationRecordId: input.preAuthorizationRecordId,
        lastTriggeredAt: null,
        lastWorkId: null,
        lastSkipReason: null,
        createdAt: now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: 1,
      };
      rules.set(r.id, r);
      return Promise.resolve(r);
    },
    getScheduleRuleById: (orgId, ruleId) => {
      const r = rules.get(ruleId);
      return Promise.resolve(r && r.orgId === orgId ? r : undefined);
    },
    listScheduleRules: (orgId, filter) =>
      Promise.resolve(
        [...rules.values()].filter((r) => r.orgId === orgId && (!filter?.teamId || r.teamId === filter.teamId)),
      ),
    updateScheduleRule: (input) => {
      const existing = rules.get(input.ruleId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: ScheduleRuleRecord = {
        ...existing,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.cronExpr !== undefined ? { cronExpr: input.cronExpr } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.processTemplateId !== undefined ? { processTemplateId: input.processTemplateId } : {}),
        ...(input.serviceAccountId !== undefined ? { serviceAccountId: input.serviceAccountId } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        updatedAt: now(),
        version: existing.version + 1,
      };
      rules.set(updated.id, updated);
      return Promise.resolve(updated);
    },
    recordScheduleRuleOutcome: (input) => {
      const existing = rules.get(input.ruleId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: ScheduleRuleRecord = {
        ...existing,
        ...(input.lastTriggeredAt !== undefined
          ? { lastTriggeredAt: input.lastTriggeredAt ? input.lastTriggeredAt.toISOString() : null }
          : {}),
        ...(input.lastWorkId !== undefined ? { lastWorkId: input.lastWorkId } : {}),
        ...(input.lastSkipReason !== undefined ? { lastSkipReason: input.lastSkipReason } : {}),
        updatedAt: now(),
        version: existing.version + 1,
      };
      rules.set(updated.id, updated);
      return Promise.resolve(updated);
    },
  };

  return { repo: partialRepo as OrchestrationRepository, works, rules, cfvs };
}

function createAuthMocks(
  allow = true,
  customReason?: string,
): {
  authzService: AuthzService;
  authorizationService: AuthorizationService;
  createdAuthRecords: AuthorizationRecord[];
} {
  const createdAuthRecords: AuthorizationRecord[] = [];
  const authzService = {
    check: (req: AuthzCheckRequest): Promise<AuthzDecision> =>
      Promise.resolve({
        allowed: allow,
        permission: req.permission,
        ...(allow ? { matchedRule: 'builtin.work.create' } : {}),
        ...(customReason ? { reason: customReason } : {}),
      }),
  } as unknown as AuthzService;

  const authorizationService = {
    createRecord: (input: CreateAuthorizationRecordInput): Promise<AuthorizationRecord> => {
      const rec: AuthorizationRecord = {
        id: newId('auth'),
        orgId: input.orgId,
        policyVersion: input.policyVersion,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        requestStrength: input.requestStrength,
        matchedRule: input.matchedRule,
        principalId: input.principalId,
        source: input.source,
        grantedPermissions: [...input.grantedPermissions],
        receiveScope: [...input.receiveScope],
        createdAt: new Date().toISOString(),
        createdBy: input.actorId,
      };
      createdAuthRecords.push(rec);
      return Promise.resolve(rec);
    },
  } as unknown as AuthorizationService;

  return { authzService, authorizationService, createdAuthRecords };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TeamOrchestrationService (TC-TEAM-001)', () => {
  const orgId = 'org_team_001';
  const teamId = 'tem_core_001';
  const projectId = 'prj_billing_001';

  it('replays an active task but allows a new attempt with the same key after cancellation', async () => {
    const { repo, works } = createMemoryRepo();
    const { audit } = createMemoryAudit();
    const { authzService, authorizationService } = createAuthMocks(true);
    const service = createTeamOrchestrationService({ repository: repo, audit, authzService, authorizationService });
    const start = (targetTaskId = 'T001') =>
      service.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'mbr_alice',
        requestId: newId('req'),
        idempotencyKey: 'same-task',
        payload: {
          teamId,
          projectId,
          repo: 'xinghe/billing-api',
          workType: 'feature',
          title: '实现任务',
          goal: '更新测试',
          callMode: 'personal_subscription',
          maxReplans: 2,
          specChangeDir: 'SF-1',
          targetTaskId,
        },
      });
    const first = await start();
    expect((await start()).work.id).toBe(first.work.id);
    works.set(first.work.id, { ...first.work, status: 'cancelled' });
    await expect(start('T002')).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    const retry = await start();
    expect(retry.work.id).not.toBe(first.work.id);
    expect((await start()).work.id).toBe(retry.work.id);
    expect(works.size).toBe(2);
    expect(works.get(first.work.id)?.status).toBe('cancelled');
  });

  it('TC-TEAM-001 creates work from B6 workbench with immutable authorization record and front CFV', async () => {
    const { repo } = createMemoryRepo();
    const { audit, events } = createMemoryAudit();
    const { authzService, authorizationService, createdAuthRecords } = createAuthMocks(true);

    const svc = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
    });

    const created = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'mbr_alice',
      requestId: 'req_1',
      payload: {
        teamId,
        projectId,
        repo: 'xinghe/billing-api',
        workType: 'feature',
        title: '账单导出支持按月汇总',
        goal: '支持月度汇总导出',
        callMode: 'team_api',
        processTemplateId: 'tpl_std_1',
        maxReplans: 3,
      },
    });

    expect(created.work.source).toBe('workbench');
    expect(created.work.workType).toBe('feature');
    expect(created.work.callMode).toBe('team_api');
    expect(created.work.teamId).toBe(teamId);
    expect(created.work.repo).toBe('xinghe/billing-api');
    expect(created.work.currentCfvId).toBe(created.frontControlFlow.id);
    expect(created.authorizationRecordId).toBe(createdAuthRecords[0]?.id);
    expect(createdAuthRecords[0]?.source).toBe('workbench');
    expect(events.some((e) => e.action === 'orchestration.work_created_from_workbench')).toBe(true);

    const listed = await svc.listWorks(orgId);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.work.id);
  });

  it('rejects workbench work creation for deactivated member or missing work.create permission', async () => {
    const { repo } = createMemoryRepo();
    const { audit } = createMemoryAudit();
    const { authzService: allowAuthz, authorizationService } = createAuthMocks(true);

    const deactivatedSvc = createTeamOrchestrationService({
      repository: repo,
      authzService: allowAuthz,
      authorizationService,
      audit,
      isMemberActive: () => Promise.resolve(false),
    });

    await expect(
      deactivatedSvc.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'mbr_offboarded',
        requestId: 'req_deact',
        payload: {
          teamId,
          projectId,
          repo: 'xinghe/billing-api',
          workType: 'bug',
          title: '修复计费精度',
          goal: '',
          callMode: 'personal_subscription',
          maxReplans: 2,
        },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN, details: { problemCode: 'identity.member_deactivated' } });

    const { authzService: denyAuthz } = createAuthMocks(false, 'Viewer cannot create works');
    const deniedSvc = createTeamOrchestrationService({
      repository: repo,
      authzService: denyAuthz,
      authorizationService,
      audit,
    });
    await expect(
      deniedSvc.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'mbr_viewer',
        requestId: 'req_deny',
        payload: {
          teamId,
          projectId,
          repo: 'xinghe/billing-api',
          workType: 'bug',
          title: '修复计费精度',
          goal: '',
          callMode: 'team_api',
          maxReplans: 2,
        },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      details: { problemCode: 'orchestration.work_create_denied' },
    });

    const { authzService: denyDefaultReason } = createAuthMocks(false);
    const deniedSvc2 = createTeamOrchestrationService({
      repository: repo,
      authzService: denyDefaultReason,
      authorizationService,
      audit,
    });
    await expect(
      deniedSvc2.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'mbr_viewer',
        requestId: 'req_deny2',
        payload: {
          teamId,
          projectId,
          repo: 'xinghe/billing-api',
          workType: 'bug',
          title: '修复计费精度',
          goal: '',
          callMode: 'team_api',
          maxReplans: 2,
        },
      }),
    ).rejects.toThrow(/lacks work\.create/);
  });

  it('TC-TEAM-001 transfers paused work with fresh immutable authorization record or cancels it, and validates edge cases', async () => {
    const { repo, works } = createMemoryRepo();
    const { audit, events } = createMemoryAudit();
    const { authzService, authorizationService, createdAuthRecords } = createAuthMocks(true);
    const resolvedHooks: Array<{ workId: string; action: string }> = [];
    const activeMembers = new Set(['mbr_lead', 'mbr_bob']);

    const svc = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
      isMemberActive: (_o, m) => Promise.resolve(activeMembers.has(m)),
      onWorkTransferResolved: (ev) => {
        resolvedHooks.push({ workId: ev.workId, action: ev.action });
        return Promise.resolve();
      },
    });

    await expect(
      svc.transferWork({
        orgId,
        workId: 'wrk_missing',
        payload: { action: 'cancel' },
        actorId: 'mbr_lead',
        requestId: 'req_nf',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const work1 = await repo.insertWork({
      orgId,
      projectId,
      sourceEventKey: 'workbench:evt_1',
      title: '离职前发起的前段工作',
      teamId,
      status: 'waiting_human_gate',
      phase: 'front',
      triggerMemberId: 'mbr_alice',
      authorizationRecordId: 'auth_old_1',
      createdBy: 'mbr_alice',
    });
    await repo.updateWork({
      orgId,
      workId: work1.id,
      pendingHumanItems: [
        {
          id: 'phi_1',
          kind: 'work_transfer',
          assigneeMemberId: 'mbr_lead',
          summary: '待转交',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'phi_2',
          kind: 'late_message',
          assigneeMemberId: 'mbr_bob',
          summary: '保留项',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    await expect(
      svc.transferWork({
        orgId,
        workId: work1.id,
        payload: { action: 'transfer' },
        actorId: 'mbr_lead',
        requestId: 'req_notarget',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'orchestration.transfer_target_required' },
    });

    await expect(
      svc.transferWork({
        orgId,
        workId: work1.id,
        payload: { action: 'transfer', newTriggerMemberId: 'mbr_inactive' },
        actorId: 'mbr_lead',
        requestId: 'req_inactive',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'orchestration.transfer_target_inactive' },
    });

    vi.spyOn(authzService, 'check').mockResolvedValueOnce({ allowed: false, permission: 'work.create' });
    await expect(
      svc.transferWork({
        orgId,
        workId: work1.id,
        payload: { action: 'transfer', newTriggerMemberId: 'mbr_bob' },
        actorId: 'mbr_lead',
        requestId: 'req_forbid',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      details: { problemCode: 'orchestration.transfer_target_forbidden' },
    });

    const transferred = await svc.transferWork({
      orgId,
      workId: work1.id,
      payload: { action: 'transfer', newTriggerMemberId: 'mbr_bob', reason: '接管离职工作' },
      actorId: 'mbr_lead',
      requestId: 'req_ok',
    });
    expect(transferred.action).toBe('transfer');
    expect(transferred.previousTriggerMemberId).toBe('mbr_alice');
    expect(transferred.work.triggerMemberId).toBe('mbr_bob');
    expect(transferred.work.status).toBe('front_running');
    expect(transferred.work.authorizationRecordId).toBe(transferred.newAuthorizationRecordId);
    expect(transferred.newAuthorizationRecordId).not.toBe('auth_old_1');
    expect(transferred.work.pendingHumanItems).toHaveLength(1);
    expect(createdAuthRecords.at(-1)?.source).toBe('work_transfer');
    expect(resolvedHooks).toContainEqual({ workId: work1.id, action: 'transfer' });

    const execWork = await repo.insertWork({
      orgId,
      projectId,
      sourceEventKey: 'workbench:evt_exec',
      title: '执行中工作',
      teamId: null,
      status: 'waiting_human_gate',
      phase: 'execution',
      triggerMemberId: 'mbr_alice',
      authorizationRecordId: 'auth_old_exec',
      createdBy: 'mbr_alice',
    });
    const execTransferred = await svc.transferWork({
      orgId,
      workId: execWork.id,
      payload: { action: 'transfer', newTriggerMemberId: 'mbr_bob' },
      actorId: 'mbr_lead',
      requestId: 'req_exec_ok',
    });
    expect(execTransferred.work.status).toBe('executing');

    const cancelWork = await repo.insertWork({
      orgId,
      projectId,
      sourceEventKey: 'workbench:evt_cancel',
      title: '待取消工作',
      teamId,
      status: 'waiting_human_gate',
      phase: 'front',
      triggerMemberId: 'mbr_alice',
      authorizationRecordId: 'auth_old_cancel',
      createdBy: 'mbr_alice',
    });
    const cancelled = await svc.transferWork({
      orgId,
      workId: cancelWork.id,
      payload: { action: 'cancel', reason: '需求已废弃' },
      actorId: 'mbr_lead',
      requestId: 'req_cancel',
    });
    expect(cancelled.action).toBe('cancel');
    expect(cancelled.work.status).toBe('cancelled');
    expect(events.some((e) => e.action === 'orchestration.work_transfer_cancelled')).toBe(true);

    works.set(cancelWork.id, { ...cancelled.work, status: 'cancelled' });
    await expect(
      svc.transferWork({
        orgId,
        workId: cancelWork.id,
        payload: { action: 'transfer', newTriggerMemberId: 'mbr_bob' },
        actorId: 'mbr_lead',
        requestId: 'req_term',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONFLICT,
      details: { problemCode: 'orchestration.work_already_terminal' },
    });
  });

  it('TC-TEAM-001 reorders dispatch queue priorities and handles budget release approval/rejection', async () => {
    const { repo } = createMemoryRepo();
    const { audit } = createMemoryAudit();
    const { authzService, authorizationService } = createAuthMocks(true);

    const w1 = await repo.insertWork({
      orgId,
      projectId,
      sourceEventKey: 'evt:w1',
      title: '工作 A',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: 'mbr_lead',
      authorizationRecordId: 'auth_1',
      createdBy: 'mbr_lead',
    });
    const w2 = await repo.insertWork({
      orgId,
      projectId,
      sourceEventKey: 'evt:w2',
      title: '工作 B',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: 'mbr_lead',
      authorizationRecordId: 'auth_2',
      createdBy: 'mbr_lead',
    });

    const unconfiguredSvc = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
    });
    await expect(
      unconfiguredSvc.releaseBudgetBlockedExecution({
        orgId,
        payload: { releaseId: 'bre_1', decision: 'approved' },
        actorId: 'mbr_lead',
        requestId: 'req_unconf',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.SERVICE_NOT_IMPLEMENTED });

    const wake = vi.fn(() => Promise.resolve());
    const approvedHook = vi.fn(() => Promise.resolve(true));
    const decideMock = vi.fn((input: { releaseId: string; decision: 'approved' | 'rejected' }) =>
      Promise.resolve({
        id: input.releaseId,
        workId: w1.id,
        executionId: 'exe_1',
        status: input.decision,
      }),
    );

    const svc = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
      decideBudgetRelease: decideMock,
      onQueueReordered: wake,
      onBudgetReleaseApproved: approvedHook,
    });

    const reordered = await svc.reorderDispatchQueue({
      orgId,
      payload: { orderedWorkIds: [w2.id, w1.id, w2.id], reason: '优先处理线上缺陷' },
      actorId: 'mbr_lead',
      requestId: 'req_reorder',
    });
    expect(wake).toHaveBeenCalledWith(orgId);
    expect(reordered.reordered).toEqual([
      { workId: w2.id, dispatchPriority: 2 },
      { workId: w1.id, dispatchPriority: 1 },
    ]);
    const listed = await svc.listWorks(orgId);
    expect(listed.map((w) => w.id)).toEqual([w2.id, w1.id]);

    await expect(
      svc.reorderDispatchQueue({
        orgId,
        payload: { orderedWorkIds: ['wrk_not_exist'] },
        actorId: 'mbr_lead',
        requestId: 'req_reorder_nf',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const approved = await svc.releaseBudgetBlockedExecution({
      orgId,
      payload: { releaseId: 'bre_approve', decision: 'approved', reason: '核心版本放行' },
      actorId: 'mbr_lead',
      requestId: 'req_bre_ok',
    });
    expect(approved).toEqual({
      releaseId: 'bre_approve',
      workId: w1.id,
      executionId: 'exe_1',
      decision: 'approved',
      dispatched: true,
    });

    const rejected = await svc.releaseBudgetBlockedExecution({
      orgId,
      payload: { releaseId: 'bre_reject', decision: 'rejected' },
      actorId: 'mbr_lead',
      requestId: 'req_bre_rej',
    });
    expect(rejected.dispatched).toBe(false);
    expect(approvedHook).toHaveBeenCalledTimes(1);

    const svcCustom = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
      decideBudgetRelease: decideMock,
    });
    const customRes = await svcCustom.releaseBudgetBlockedExecution({
      orgId,
      payload: { releaseId: 'bre_custom', decision: 'approved' },
      actorId: 'mbr_lead',
      requestId: 'req_bre_custom',
    });
    expect(customRes.dispatched).toBe(false);
  });
});

describe('ScheduleRuleService & DBOS wrapper (TC-ID-003)', () => {
  const orgId = 'org_sched_001';
  const teamId = 'tem_platform_001';
  const projectId = 'prj_deps_001';

  it('validates 5-field cron expressions accurately', () => {
    expect(isValidCronExpression('0 9 * * 1-5')).toBe(true);
    expect(isValidCronExpression('*/15 0,12 1-15 * *')).toBe(true);
    expect(isValidCronExpression('0 9 * *')).toBe(false);
    expect(isValidCronExpression('invalid cron expr here now')).toBe(false);
  });

  it('TC-ID-003 enforces pre-auth, service account + team_api trigger, skip-if-active, pending limit pause, and disabled skip', async () => {
    const { repo, works } = createMemoryRepo();
    const { audit, events } = createMemoryAudit();
    const { authorizationService, createdAuthRecords } = createAuthMocks(true);

    let saActive = true;
    let pendingAllowed = true;
    const svc = createScheduleRuleService({
      getOrganizationTimezone: () => Promise.resolve('Asia/Taipei'),
      repository: repo,
      authorizationService,
      audit,
      verifyActiveServiceAccount: (_o, saId) => Promise.resolve(saActive && saId === 'svc_bot_001'),
      checkTeamPendingCapacity: (_o, tId, triggerSource) =>
        Promise.resolve(
          pendingAllowed
            ? {
                allowed: true,
                teamId: tId,
                pendingCount: 1,
                maxPendingDecisions: 5,
                triggerSource,
                reason: 'within capacity',
              }
            : {
                allowed: false,
                status: 'paused_by_pending_limit' as const,
                teamId: tId,
                pendingCount: 5,
                maxPendingDecisions: 5,
                triggerSource,
                reason: 'Team pending decision limit reached',
              },
        ),
      clock: () => new Date('2026-06-01T09:00:00.000Z'),
    });

    await expect(
      svc.createRule({
        orgId,
        actorId: 'mbr_lead',
        requestId: 'req_bad_cron',
        payload: {
          teamId,
          projectId,
          repo: 'xinghe/core',
          name: '每周依赖升级',
          cronExpr: '0 9 * *',
          timezone: 'UTC',
          serviceAccountId: 'svc_bot_001',
          enabled: true,
        },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'orchestration.invalid_cron_expr' },
    });

    await expect(
      svc.createRule({
        orgId,
        actorId: 'mbr_lead',
        requestId: 'req_bad_sa',
        payload: {
          teamId,
          projectId,
          repo: 'xinghe/core',
          name: '每周依赖升级',
          cronExpr: '0 9 * * 1',
          timezone: 'UTC',
          serviceAccountId: 'svc_unknown',
          enabled: true,
        },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'orchestration.invalid_service_account' },
    });

    const rule = await svc.createRule({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_create_rule',
      payload: {
        teamId,
        projectId,
        repo: 'xinghe/core',
        name: '每周一依赖安全扫描与升级',
        cronExpr: '0 9 * * 1',

        processTemplateId: 'tpl_maint_1',
        serviceAccountId: 'svc_bot_001',
        enabled: true,
      },
    });
    expect(rule.timezone).toBe('Asia/Taipei');
    expect(rule.preAuthorizedBy).toBe('mbr_lead');
    expect(rule.preAuthorizationRecordId).toBe(createdAuthRecords[0]?.id);
    expect(createdAuthRecords[0]?.source).toBe('schedule_pre_authorization');
    expect(await svc.getRule(orgId, rule.id)).toEqual(rule);
    expect(await svc.listRules(orgId, { teamId })).toHaveLength(1);

    const t1 = await svc.triggerScheduledRule({ orgId, ruleId: rule.id, requestId: 'req_trig_1' });
    expect(t1.status).toBe('triggered');
    if (t1.status !== 'triggered') throw new Error('expected triggered');
    expect(t1.callMode).toBe('team_api');
    expect(t1.work.source).toBe('scheduled');
    expect(t1.work.callMode).toBe('team_api');
    expect(t1.work.triggerMemberId).toBe('svc_bot_001');
    expect(t1.work.authorizationRecordId).toBe(rule.preAuthorizationRecordId);
    expect(t1.rule.lastWorkId).toBe(t1.work.id);
    expect(t1.rule.lastTriggeredAt).toBe('2026-06-01T09:00:00.000Z');

    const t2 = await svc.triggerScheduledRule({ orgId, ruleId: rule.id, requestId: 'req_trig_2' });
    expect(t2.status).toBe('skipped_previous_active');
    if (t2.status !== 'skipped_previous_active') throw new Error('expected skipped_previous_active');
    expect(t2.activeWorkId).toBe(t1.work.id);
    expect(t2.rule.lastSkipReason).toBe('previous_work_still_active');
    expect(works.size).toBe(1);

    works.set(t1.work.id, { ...t1.work, status: 'completed' });
    pendingAllowed = false;
    const t3 = await svc.triggerScheduledRule({ orgId, ruleId: rule.id, requestId: 'req_trig_3' });
    expect(t3.status).toBe('paused_by_pending_limit');
    expect(t3.rule.lastSkipReason).toBe('paused_by_pending_limit');
    expect(works.size).toBe(1);

    pendingAllowed = true;
    saActive = false;
    await expect(
      svc.triggerScheduledRule({ orgId, ruleId: rule.id, requestId: 'req_trig_sa_off' }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONFLICT,
      details: { problemCode: 'orchestration.service_account_deactivated' },
    });

    saActive = true;
    const updated = await svc.updateRule({
      orgId,
      ruleId: rule.id,
      actorId: 'mbr_lead',
      requestId: 'req_upd',
      payload: {
        enabled: false,
        name: '暂停的依赖扫描',
        cronExpr: '30 9 * * 1',
        timezone: 'UTC',
        processTemplateId: null,
      },
    });
    expect(updated.enabled).toBe(false);
    expect(updated.cronExpr).toBe('30 9 * * 1');

    const t4 = await svc.triggerScheduledRule({ orgId, ruleId: rule.id, requestId: 'req_trig_dis' });
    expect(t4.status).toBe('skipped_disabled');
    expect(t4.rule.lastSkipReason).toBe('rule_disabled');

    await svc.updateRule({
      orgId,
      ruleId: rule.id,
      actorId: 'mbr_lead',
      requestId: 'req_upd2',
      payload: { enabled: true },
    });
    await expect(
      svc.updateRule({
        orgId,
        ruleId: 'scr_missing',
        actorId: 'mbr_lead',
        requestId: 'req_nf',
        payload: { enabled: false },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      svc.triggerScheduledRule({ orgId, ruleId: 'scr_missing', requestId: 'req_nf2' }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const t5 = await svc.triggerScheduledRule({ orgId, ruleId: rule.id, requestId: 'req_trig_5' });
    expect(t5.status).toBe('triggered');
    expect(works.size).toBe(2);
    expect(events.some((e) => e.action === 'orchestration.schedule_rule_triggered')).toBe(true);
  });

  it('registers DBOS durable workflow & step wrapper for scheduled rule triggers', async () => {
    const { repo } = createMemoryRepo();
    const { audit } = createMemoryAudit();
    const { authorizationService } = createAuthMocks(true);
    const svc = createScheduleRuleService({ repository: repo, authorizationService, audit });

    const rule = await svc.createRule({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_dbos_create',
      payload: {
        teamId,
        projectId,
        repo: 'xinghe/core',
        name: 'DBOS 定时触发',
        cronExpr: '0 8 * * *',
        timezone: 'UTC',
        serviceAccountId: 'svc_bot_001',
        enabled: true,
      },
    });

    const runStepSpy = vi.spyOn(DBOS, 'runStep').mockImplementation((fn) => fn());
    const regWfSpy = vi.spyOn(DBOS, 'registerWorkflow').mockImplementation((fn) => fn);

    const triggerWorkflow = registerDbosScheduledRuleTrigger(svc, 'test_dbos_schedule_wf');
    const outcome = await triggerWorkflow({ orgId, ruleId: rule.id, requestId: 'req_dbos_run' });

    expect(regWfSpy).toHaveBeenCalledWith(expect.any(Function), { name: 'test_dbos_schedule_wf' });
    expect(runStepSpy).toHaveBeenCalledWith(expect.any(Function), { name: 'test_dbos_schedule_wf_step' });
    expect(outcome.status).toBe('triggered');
  });
});

describe('registerOrchestrationRoutes HTTP contract & error mapping', () => {
  it('handles all orchestration endpoints, auth guards, and problem+json error codes', async () => {
    const { repo } = createMemoryRepo();
    const { audit } = createMemoryAudit();
    const { authzService, authorizationService } = createAuthMocks(true);

    const teamOrchestrationService = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
      decideBudgetRelease: (input) =>
        Promise.resolve({
          id: input.releaseId,
          workId: 'wrk_budget_1',
          executionId: 'exe_budget_1',
          status: input.decision,
        }),
    });
    const scheduleRuleService = createScheduleRuleService({
      repository: repo,
      authorizationService,
      audit,
    });

    const server = Fastify();
    let authed = true;
    server.addHook('preHandler', (req, _reply, done) => {
      if (authed) {
        req.fasrunPrincipal = {
          principalId: 'mbr_lead',
          memberId: 'mbr_lead',
          orgId: 'org_http_1',
          kind: 'member',
        };
      }
      done();
    });
    registerOrchestrationRoutes(server, {
      prefix: '/api/orchestration/v1',
      teamOrchestrationService,
      scheduleRuleService,
    });

    authed = false;
    for (const [method, url] of [
      ['GET', '/api/orchestration/v1/works'],
      ['POST', '/api/orchestration/v1/works'],
      ['POST', '/api/orchestration/v1/works/wrk_1/transfer'],
      ['GET', '/api/orchestration/v1/schedules'],
      ['POST', '/api/orchestration/v1/schedules'],
      ['PUT', '/api/orchestration/v1/schedules/scr_1'],
      ['POST', '/api/orchestration/v1/schedules/scr_1/trigger'],
      ['POST', '/api/orchestration/v1/dispatch/reorder'],
      ['POST', '/api/orchestration/v1/dispatch/budget-release'],
    ] as const) {
      const res = await server.inject({ method, url });
      expect(res.statusCode).toBe(401);
    }

    authed = true;
    const badWorkRes = await server.inject({ method: 'POST', url: '/api/orchestration/v1/works', payload: {} });
    expect(badWorkRes.statusCode).toBe(422);
    expect(badWorkRes.headers['content-type']).toContain('application/problem+json');

    const createdWorkRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      payload: {
        teamId: 'tem_1',
        projectId: 'prj_1',
        repo: 'xinghe/app',
        workType: 'feature',
        title: 'HTTP 发起的工作',
        callMode: 'team_api',
      },
    });
    expect(createdWorkRes.statusCode).toBe(201);
    const createdWork = createdWorkRes.json<{ work: WorkRecord }>();

    const listWorksRes = await server.inject({ method: 'GET', url: '/api/orchestration/v1/works' });
    expect(listWorksRes.statusCode).toBe(200);
    expect(listWorksRes.json<{ count: number }>().count).toBe(1);

    const filtered = (filterAst: string) => server.inject({ url: '/api/orchestration/v1/works', query: { filterAst } });
    expect(
      (await filtered(JSON.stringify({ field: 'hasAutopilot', op: 'eq', value: true }))).json<{ count: number }>()
        .count,
    ).toBe(0);
    expect(
      (await filtered(JSON.stringify({ field: 'repo', op: 'eq', value: 'xinghe/app' }))).json<{ count: number }>()
        .count,
    ).toBe(1);
    for (const invalid of ['{', JSON.stringify({ field: 'secret', op: 'exists' }), ' '.repeat(8193)])
      expect((await filtered(invalid)).statusCode).toBe(422);
    let seq = 0;
    const scan = vi
      .spyOn(teamOrchestrationService, 'listWorks')
      .mockImplementation(() =>
        Promise.resolve(Array.from({ length: 201 }, () => ({ ...createdWork.work, id: 'wrk_' + ++seq }))),
      );
    const truncated = await filtered(JSON.stringify({ field: 'repo', op: 'eq', value: 'absent' }));
    expect(truncated.json()).toMatchObject({ items: [], hasMore: true });
    expect(truncated.json<{ nextCursor: string }>().nextCursor).toEqual(expect.any(String));
    expect(scan).toHaveBeenCalledTimes(10);
    scan.mockRestore();
    const transferRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${createdWork.work.id}/transfer`,
      payload: { action: 'transfer', newTriggerMemberId: 'mbr_bob' },
    });
    expect(transferRes.statusCode).toBe(200);

    const nfTransfer = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works/wrk_missing/transfer',
      payload: { action: 'cancel' },
    });
    expect(nfTransfer.statusCode).toBe(404);

    const createRuleRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/schedules',
      payload: {
        teamId: 'tem_1',
        projectId: 'prj_1',
        repo: 'xinghe/app',
        name: '每日巡检',
        cronExpr: '0 8 * * *',
        serviceAccountId: 'svc_bot_1',
      },
    });
    expect(createRuleRes.statusCode).toBe(201);
    const ruleId = createRuleRes.json<{ rule: ScheduleRuleRecord }>().rule.id;

    const listRulesRes = await server.inject({ method: 'GET', url: '/api/orchestration/v1/schedules?teamId=tem_1' });
    expect(listRulesRes.statusCode).toBe(200);
    expect(listRulesRes.json<{ count: number }>().count).toBe(1);

    const updateRuleRes = await server.inject({
      method: 'PUT',
      url: `/api/orchestration/v1/schedules/${ruleId}`,
      payload: { name: '每日巡检 v2' },
    });
    expect(updateRuleRes.statusCode).toBe(200);

    const triggerRuleRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/schedules/${ruleId}/trigger`,
    });
    expect(triggerRuleRes.statusCode).toBe(200);
    expect(triggerRuleRes.json<{ status: string }>().status).toBe('triggered');

    const reorderRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/dispatch/reorder',
      payload: { orderedWorkIds: [createdWork.work.id] },
    });
    expect(reorderRes.statusCode).toBe(200);

    const budgetRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/dispatch/budget-release',
      payload: { releaseId: 'bre_http_1', decision: 'approved' },
    });
    expect(budgetRes.statusCode).toBe(200);

    vi.spyOn(teamOrchestrationService, 'reorderDispatchQueue')
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.UNAUTHORIZED, 'unauth'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.FORBIDDEN, 'forbid'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFLICT, 'conflict'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFIG_INVALID, 'internal'))
      .mockRejectedValueOnce(new Error('unexpected boom'));

    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/orchestration/v1/dispatch/reorder',
          payload: { orderedWorkIds: ['w'] },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/orchestration/v1/dispatch/reorder',
          payload: { orderedWorkIds: ['w'] },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/orchestration/v1/dispatch/reorder',
          payload: { orderedWorkIds: ['w'] },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/orchestration/v1/dispatch/reorder',
          payload: { orderedWorkIds: ['w'] },
        })
      ).statusCode,
    ).toBe(500);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/orchestration/v1/dispatch/reorder',
          payload: { orderedWorkIds: ['w'] },
        })
      ).statusCode,
    ).toBe(500);

    await server.close();
  });

  it('TC-EXT-002 & TC-KNW-001 covers service-account work creation, Idempotency-Key deduplication/race, and triage confidence recording', async () => {
    const { repo, works, cfvs } = createMemoryRepo();
    const { audit } = createMemoryAudit();
    const { authzService, authorizationService } = createAuthMocks(true);
    let serviceActive = true;
    const svc = createTeamOrchestrationService({
      repository: repo,
      authzService,
      authorizationService,
      audit,
      isServiceAccountActive: () => Promise.resolve(serviceActive),
    });
    const orgId = 'org_m5_cov';
    const basePayload = {
      teamId: 'tem_001',
      projectId: 'prj_001',
      repo: 'xinghe/billing-api',
      title: 'Open API idempotent work',
      goal: 'Verify idempotent service-account work creation',
      workType: 'feature' as const,
      callMode: 'team_api' as const,
      maxReplans: 2,
    };

    // Deactivated service account rejected
    serviceActive = false;
    await expect(
      svc.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'svc_001',
        principalKind: 'service',
        payload: basePayload,
        requestId: 'req_sa_1',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    serviceActive = true;

    // Service account without grantedScopes falls back to authzService (denied case)
    const deniedAuth = createAuthMocks(false);
    const deniedSvc = createTeamOrchestrationService({
      repository: repo,
      authzService: deniedAuth.authzService,
      authorizationService: deniedAuth.authorizationService,
      audit,
    });
    await expect(
      deniedSvc.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'svc_002',
        principalKind: 'service',
        payload: basePayload,
        requestId: 'req_sa_2',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Service account without grantedScopes allowed via authzService fallback
    const saFallback = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'svc_003',
      principalKind: 'service',
      payload: basePayload,
      requestId: 'req_sa_3',
    });
    expect(saFallback.work.id).toMatch(/^wrk_/);

    // Idempotency-Key > 240 chars rejected
    await expect(
      svc.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'svc_001',
        principalKind: 'service',
        grantedScopes: ['work.create'],
        idempotencyKey: 'k'.repeat(241),
        payload: basePayload,
        requestId: 'req_sa_long',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_FAILED });

    // Service account with grantedScopes + Idempotency-Key creates once and replays idempotently
    const first = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'svc_001',
      principalKind: 'service',
      grantedScopes: ['work.create'],
      idempotencyKey: 'idem-ext-001',
      payload: basePayload,
      requestId: 'req_idem_1',
    });
    const replay1 = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'svc_001',
      principalKind: 'service',
      grantedScopes: ['work.create'],
      idempotencyKey: 'idem-ext-001',
      payload: basePayload,
      requestId: 'req_idem_2',
    });
    expect(replay1.deduplicated).toBe(true);
    expect(replay1.work.id).toBe(first.work.id);

    // Replay fallback when currentCfvId is missing -> reads listControlFlowVersions, and then fallback plan if empty
    const stored = works.get(first.work.id)!;
    works.set(first.work.id, { ...stored, currentCfvId: null });
    const replay2 = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'svc_001',
      principalKind: 'service',
      grantedScopes: ['work.create'],
      idempotencyKey: 'idem-ext-001',
      payload: basePayload,
      requestId: 'req_idem_3',
    });
    expect(replay2.deduplicated).toBe(true);
    cfvs.splice(0, cfvs.length);
    const replay3 = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'svc_001',
      principalKind: 'service',
      grantedScopes: ['work.create'],
      idempotencyKey: 'idem-ext-001',
      payload: basePayload,
      requestId: 'req_idem_4',
    });
    expect(replay3.frontControlFlow.changeReason).toBe('idempotent_replay');

    // Simulate concurrent unique constraint 23505 race on insertWork
    const findSpy = vi.spyOn(repo, 'findWorkBySourceEventKey');
    findSpy.mockResolvedValueOnce(undefined).mockResolvedValueOnce(works.get(first.work.id));
    vi.spyOn(repo, 'insertWork').mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: '23505' }));
    const raced = await svc.createWorkFromWorkbench({
      orgId,
      triggerMemberId: 'svc_001',
      principalKind: 'service',
      grantedScopes: ['work.create'],
      idempotencyKey: 'idem-ext-001',
      payload: basePayload,
      requestId: 'req_idem_race',
    });
    expect(raced.deduplicated).toBe(true);

    // Non-23505 error rethrows
    vi.spyOn(repo, 'findWorkBySourceEventKey').mockResolvedValueOnce(undefined);
    vi.spyOn(repo, 'insertWork').mockRejectedValueOnce(new Error('db_down'));
    await expect(
      svc.createWorkFromWorkbench({
        orgId,
        triggerMemberId: 'svc_001',
        principalKind: 'service',
        grantedScopes: ['work.create'],
        idempotencyKey: 'idem-ext-err',
        payload: basePayload,
        requestId: 'req_idem_err',
      }),
    ).rejects.toThrow('db_down');

    // recordTriageConfidence: not found, high, low (with blank reason & custom reason)
    await expect(
      svc.recordTriageConfidence({
        orgId,
        workId: 'wrk_missing',
        confidence: 'high',
        reason: 'ok',
        actorId: 'usr_1',
        requestId: 'req_tc_0',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const highRes = await svc.recordTriageConfidence({
      orgId,
      workId: first.work.id,
      confidence: 'high',
      reason: 'Clear spec and tests',
      actorId: 'usr_1',
      requestId: 'req_tc_1',
    });
    expect(highRes.enteredClarificationLoop).toBe(false);
    expect(highRes.canReduceRequiredGates).toBe(false);

    const lowRes = await svc.recordTriageConfidence({
      orgId,
      workId: first.work.id,
      confidence: 'low',
      reason: '   ',
      actorId: 'usr_1',
      requestId: 'req_tc_2',
    });
    expect(lowRes.enteredClarificationLoop).toBe(true);
    expect(lowRes.work.status).toBe('waiting_human_gate');
  });
});

it('matches local Cron minutes including lists, ranges, DST and Sunday, rejects invalid inputs and suppresses repeat scans', () => {
  const now = new Date('2026-07-05T01:15:43Z');
  expect(matchesCronAt('*/15 7-9 * 1,7 7', now, 'Asia/Taipei')).toBe(true);
  expect(matchesCronAt('15 9 * * 0', now, 'UTC')).toBe(false);
  expect(matchesCronAt('15 21 4 7 *', now, 'America/New_York')).toBe(true);
  for (const bad of [
    '*/0 * * * *',
    '60 9 * * *',
    '1 25 * * *',
    '1 2 0 * *',
    '* * * 13 *',
    '* * * * 8',
    '* * * *',
    '5-1 * * * *',
  ])
    expect(matchesCronAt(bad, now, 'UTC')).toBe(false);
  expect(matchesCronAt('* * * * *', now, 'Invalid/timezone')).toBe(false);
  const rule = { enabled: true, cronExpr: '* * * * *', timezone: 'UTC', lastTriggeredAt: '2026-07-05T01:15:00Z' };
  expect(scheduleDue(rule, now)).toBe(false);
  expect(scheduleDue(rule, new Date('2026-07-05T01:16:00Z'))).toBe(true);
  expect(scheduleDue({ ...rule, enabled: false, lastTriggeredAt: null }, now)).toBe(false);
});
