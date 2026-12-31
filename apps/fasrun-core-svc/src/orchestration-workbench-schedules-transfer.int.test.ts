// Real PostgreSQL RLS + CoreHost integration tests for workbench work creation, DBOS scheduled task rules, offboarding work transfer, and dispatch queue/budget release (SF-8 T004, D-4, R-orchestration-010, TC-ID-003, TC-TEAM-001).
import { evaluateTeamBudget } from './execution-budget.js';
import {
  DEFAULT_ORGANIZATION_EXECUTION_POLICY,
  DEFAULT_TEAM_EXECUTION_POLICY,
} from '@fasrun/plugin-orchestration-common';
import { sendWorkDigest, workReviewer } from './work-lifecycle.js';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { createEntryTodoNotificationRepository } from '@fasrun/plugin-entry-backend';
import { newId } from '@fasrun/contracts-core';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import type { MemberOffboardingResult, ServiceAccount } from '@fasrun/plugin-identity-common';
import type {
  CreateWorkbenchWorkResult,
  DispatchBudgetReleaseResult,
  DispatchReorderResult,
  ScheduleRuleRecord,
  ScheduleTriggerOutcome,
  TransferWorkResult,
  WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Orchestration Workbench, Scheduled Task Rules, Offboarding Transfer & Dispatch Controls (TC-ID-003, TC-TEAM-001)', () => {
  it('TC-ID-003 TC-TEAM-001 verifies workbench work start, scheduled rule skip-if-active + pending-limit pause, offboarding work transfer with re-signed auth record, dispatch reorder, budget release, and cross-org RLS isolation', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const rbacRepo = createRbacRepository(identityDb);
    const authRecordRepo = createAuthorizationRepository(identityDb);
    const authz = createAuthzService({ repository: rbacRepo, authorizationRepository: authRecordRepo, audit });

    const orgA = await directoryRepo.createOrganization({
      name: '星河科技 A',
      slug: 'xinghe-orch-a',
      createdBy: 'sys',
    });
    const orgB = await directoryRepo.createOrganization({
      name: '星河科技 B',
      slug: 'xinghe-orch-b',
      createdBy: 'sys',
    });
    const teamCore = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '核心平台组',
      slug: 'core-platform',
      createdBy: 'sys',
    });

    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林管理',
      email: 'admin@orch.test',
      source: 'local',
      createdBy: 'sys',
    });
    const teamLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周负责',
      email: 'lead@orch.test',
      source: 'idp',
      externalSubject: 'sub-lead',
      createdBy: 'sys',
    });
    const alice = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '陈开发',
      email: 'alice@orch.test',
      source: 'idp',
      externalSubject: 'sub-alice',
      createdBy: 'sys',
    });
    const bob = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '王接任',
      email: 'bob@orch.test',
      source: 'idp',
      externalSubject: 'sub-bob',
      createdBy: 'sys',
    });
    const orgBLead = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '他组织负责',
      email: 'lead-b@orch.test',
      source: 'local',
      createdBy: 'sys',
    });

    for (const m of [teamLead, alice, bob]) {
      await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamCore.id, memberId: m.id, createdBy: 'sys' });
    }

    await authz.assignRole({
      orgId: orgA.id,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'seed-1',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: teamLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamCore.id,
      actorId: 'sys',
      requestId: 'seed-2',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: teamLead.id,
      roleCode: 'budget_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'seed-3',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: teamLead.id,
      roleCode: 'operator',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'seed-4',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: alice.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: teamCore.id,
      actorId: 'sys',
      requestId: 'seed-5',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: bob.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: teamCore.id,
      actorId: 'sys',
      requestId: 'seed-6',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBLead.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: 'seed-7',
    });

    const tokens = new Map<string, { memberId: string; orgId: string }>([
      ['tok-admin', { memberId: orgAdmin.id, orgId: orgA.id }],
      ['tok-lead', { memberId: teamLead.id, orgId: orgA.id }],
      ['tok-alice', { memberId: alice.id, orgId: orgA.id }],
      ['tok-bob', { memberId: bob.id, orgId: orgA.id }],
      ['tok-orgb', { memberId: orgBLead.id, orgId: orgB.id }],
    ]);

    const releaseDenied = new Set<string>();
    const auth: AuthService = {
      authenticate: (credential) => {
        const entry = tokens.get(credential);
        if (!entry) return Promise.reject(new Error('Invalid token'));
        return Promise.resolve({
          principalId: entry.memberId,
          memberId: entry.memberId,
          orgId: entry.orgId,
          kind: 'member',
        });
      },
      authorize: async (input) => {
        if (input.permission === 'authenticated') return { allowed: true };
        if (input.permission === 'budget.release' && releaseDenied.has(input.principal.principalId))
          return { allowed: false };
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: {
            orgId: input.principal.orgId,
            ...(input.principal.orgId === orgA.id ? { teamId: teamCore.id } : {}),
          },
          requestId: newId('req'),
        });
        return {
          allowed: decision.allowed,
          ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
          ...(decision.reason ? { reason: decision.reason } : {}),
        };
      },
    };

    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: silent,
      auth,
      governanceCostSource: () =>
        Promise.resolve([
          {
            workId: 'wrk_prior',
            executionId: 'exe_prior',
            teamId: teamCore.id,
            callMode: 'team_api',
            costUsd: 95,
            tokens: 100_000,
          },
        ]),
    });
    hosts.push(host);
    await host.backend.start();

    const server = host.backend.server;
    const projectId = newId('prj');

    // =========================================================================
    // PART 1 (TC-ID-003): Service account + Pre-authorized DBOS Schedule Rule
    // =========================================================================
    const saRes = await server.inject({
      method: 'POST',
      url: '/api/identity/v1/service-accounts',
      headers: { authorization: 'Bearer tok-admin' },
      payload: {
        name: '周度依赖升级机器人',
        scopeType: 'team',
        scopeRefId: teamCore.id,
        description: '用于定时任务触发',
      },
    });
    expect(saRes.statusCode).toBe(201);
    const serviceAccount = saRes.json<{ serviceAccount: ServiceAccount }>().serviceAccount;

    const createRuleRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/schedules',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        teamId: teamCore.id,
        projectId,
        repo: 'xinghe/billing-api',
        name: '每周一依赖安全更新',
        cronExpr: '0 9 * * 1',
        timezone: 'Asia/Shanghai',
        processTemplateId: 'tpl_maintenance_v1',
        serviceAccountId: serviceAccount.id,
        enabled: true,
      },
    });
    expect(createRuleRes.statusCode).toBe(201);
    const createdRule = createRuleRes.json<{ rule: ScheduleRuleRecord }>().rule;
    expect(createdRule.preAuthorizedBy).toBe(teamLead.id);
    expect(createdRule.preAuthorizationRecordId).toMatch(/^auth_/);

    // Pre-authorization record persisted in identity.authorization_record
    const preAuthRecord = await authRecordRepo.findAuthorizationRecordById(
      orgA.id,
      createdRule.preAuthorizationRecordId,
    );
    expect(preAuthRecord?.source).toBe('schedule_pre_authorization');
    expect(preAuthRecord?.principalId).toBe(teamLead.id);

    // Trigger #1 -> creates scheduled work with serviceAccountId + team_api + preAuthorizationRecordId
    const trig1Res = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/schedules/${createdRule.id}/trigger`,
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(trig1Res.statusCode).toBe(200);
    const trig1 = trig1Res.json<ScheduleTriggerOutcome>();
    expect(trig1.status).toBe('triggered');
    if (trig1.status !== 'triggered') throw new Error('expected triggered');
    expect(trig1.work.source).toBe('scheduled');
    expect(trig1.work.callMode).toBe('team_api');
    expect(trig1.work.triggerMemberId).toBe(serviceAccount.id);
    expect(trig1.work.authorizationRecordId).toBe(createdRule.preAuthorizationRecordId);
    expect(trig1.work.scheduleRuleId).toBe(createdRule.id);
    expect(workReviewer(trig1.work, createdRule)).toBe(teamLead.id);
    expect(workReviewer(trig1.work)).toBeUndefined();
    expect(workReviewer({ triggerMemberId: alice.id, scheduleRuleId: null })).toBe(alice.id);

    // Trigger #2 while previous scheduled work is still active -> skipped_previous_active
    const trig2Res = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/schedules/${createdRule.id}/trigger`,
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(trig2Res.statusCode).toBe(200);
    const trig2 = trig2Res.json<ScheduleTriggerOutcome>();
    expect(trig2.status).toBe('skipped_previous_active');
    if (trig2.status !== 'skipped_previous_active') throw new Error('expected skipped_previous_active');
    expect(trig2.activeWorkId).toBe(trig1.work.id);
    expect(trig2.rule.lastSkipReason).toBe('previous_work_still_active');

    // Complete previous scheduled work, configure team pending limit = 1, create 1 pending todo -> Trigger #3 paused_by_pending_limit
    await host.orchestrationRepository.updateWork({
      orgId: orgA.id,
      workId: trig1.work.id,
      status: 'completed',
    });
    await sendWorkDigest(
      host.todoNotificationService,
      trig1.work,
      workReviewer(trig1.work, createdRule),
      serviceAccount.id,
    );
    const digests = async (recipientMemberId: string) =>
      (await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId })).filter(
        (n) => n.topic === 'work.digest' && n.workId === trig1.work.id,
      );
    expect(await digests(teamLead.id)).toHaveLength(1);
    expect(await digests(serviceAccount.id)).toHaveLength(0);
    expect(
      (await host.todoNotificationService.listOutboxEntries(orgA.id)).some(
        (o) => o.recipientMemberId === serviceAccount.id,
      ),
    ).toBe(false);
    await host.todoNotificationService.configureTeamPendingLimit({
      orgId: orgA.id,
      teamId: teamCore.id,
      memberCount: 1,
      maxPendingDecisions: 1,
      actorId: teamLead.id,
      requestId: 'req-limit-1',
    });
    const capTodo = await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId: trig1.work.id,
      gateId: newId('gat'),
      teamId: teamCore.id,
      kind: 'release_approval',
      title: '占满待决策上限的测试待办',
      assigneeMemberIds: [teamLead.id],
      decisionCard: {
        blockingReason: '等待团队负责人确认',
        options: [{ id: 'ok', label: '确认', value: 'ok', recommended: true }],
        recommendedOptionId: 'ok',
        allowFreeTextAnswer: false,
      },
      actorId: teamLead.id,
      requestId: 'req-cap-todo',
    });

    const trig3Res = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/schedules/${createdRule.id}/trigger`,
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(trig3Res.statusCode).toBe(200);
    const trig3 = trig3Res.json<ScheduleTriggerOutcome>();
    expect(trig3.status).toBe('paused_by_pending_limit');
    expect(trig3.rule.lastSkipReason).toBe('paused_by_pending_limit');

    // Invalidate capTodo so subsequent tests have headroom
    await host.todoNotificationService.invalidateGateTodos({
      orgId: orgA.id,
      gateId: capTodo.gateId,
      reason: 'test_cleanup',
      actorId: teamLead.id,
      requestId: 'req-cap-clean',
    });

    const deletionId = newId('req');
    const deletion = await server.inject({
      method: 'DELETE',
      url: '/api/orchestration/v1/schedules/' + createdRule.id,
      headers: { authorization: 'Bearer tok-lead', 'x-request-id': deletionId },
    });
    expect(deletion.statusCode, deletion.body).toBe(200);
    expect(await audit.list!(orgA.id)).toContainEqual(
      expect.objectContaining({
        action: 'orchestration.schedule_rule.deleted',
        requestId: deletionId,
        details: { ruleId: createdRule.id },
      }),
    );
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/api/orchestration/v1/schedules',
          headers: { authorization: 'Bearer tok-lead' },
        })
      ).body,
    ).not.toContain(createdRule.id);
    // Cross-org RLS isolation: orgB cannot see orgA's schedule rules
    const orgBSchedules = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/schedules',
      headers: { authorization: 'Bearer tok-orgb' },
    });
    expect(orgBSchedules.statusCode).toBe(200);
    expect(orgBSchedules.json<{ count: number }>().count).toBe(0);

    // =========================================================================
    // PART 2 (TC-TEAM-001): B6 Workbench Work Start -> Offboarding Pause -> Work Transfer
    // =========================================================================
    await host.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
      payload: { repo: 'xinghe/billing-api', teamId: teamCore.id, autonomyLevel: 'L1' },
    });
    const wb1Res = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer tok-alice' },
      payload: {
        teamId: teamCore.id,
        projectId,
        repo: 'xinghe/billing-api',
        workType: 'feature',
        title: '账单导出按月汇总接口',
        callMode: 'team_api',
        processTemplateId: 'tpl_feature_v1',
      },
    });
    expect(wb1Res.statusCode).toBe(201);
    const wb1 = wb1Res.json<CreateWorkbenchWorkResult>();
    expect(wb1.work.source).toBe('workbench');
    expect(wb1.work.triggerMemberId).toBe(alice.id);
    expect(wb1.work.currentCfvId).toBe(wb1.frontControlFlow.id);

    const edit = (token: string, patch: object = {}) =>
      server.inject({
        method: 'PUT',
        url: '/api/orchestration/v1/works/' + wb1.work.id + '/details',
        headers: { authorization: 'Bearer ' + token },
        payload: { version: wb1.work.version, title: '账单导出支持按月份筛选', description: '按自然月筛选', ...patch },
      });
    expect((await edit('tok-bob')).statusCode).toBe(403);
    expect([403, 404]).toContain((await edit('tok-orgb')).statusCode);
    expect((await edit('tok-lead', { title: '  ' })).statusCode).toBe(422);
    expect((await edit('tok-lead', { repo: 'other/repo' })).statusCode).toBe(422);
    const saved = await edit('tok-lead');
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await edit('tok-lead')).statusCode).toBe(409);
    const details = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/works/' + wb1.work.id,
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(details.json()).toMatchObject({
      id: wb1.work.id,
      workKey: wb1.work.workKey,
      title: '账单导出支持按月份筛选',
      description: '按自然月筛选',
      version: wb1.work.version + 1,
      authorizationRecordId: wb1.work.authorizationRecordId,
    });
    const context = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/works/' + wb1.work.id + '?context=1',
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(context.json()).toMatchObject({ id: wb1.work.id, workKey: wb1.work.workKey, goal: '按自然月筛选' });
    const wb2Res = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer tok-alice' },
      payload: {
        teamId: teamCore.id,
        projectId,
        repo: 'xinghe/billing-api',
        workType: 'bug',
        title: '临时待取消修复任务',
        callMode: 'personal_subscription',
      },
    });
    expect(wb2Res.statusCode).toBe(201);
    const wb2 = wb2Res.json<CreateWorkbenchWorkResult>();

    // Offboard Alice -> automatically pauses both unfinished works & creates work_transfer todos for teamLead
    const offboardRes = await server.inject({
      method: 'POST',
      url: `/api/identity/v1/members/${alice.id}/deactivate`,
      headers: { authorization: 'Bearer tok-admin' },
      payload: { triggeredBy: 'manual_admin', reason: '员工离职' },
    });
    expect(offboardRes.statusCode).toBe(200);
    const offboarded = offboardRes.json<{ offboarding: MemberOffboardingResult }>().offboarding;
    expect(offboarded.step3Works.pausedWorkIds).toEqual(expect.arrayContaining([wb1.work.id, wb2.work.id]));
    expect(offboarded.step3Works.createdTransferTodoIds.length).toBeGreaterThanOrEqual(2);

    // Team lead transfers wb1 to Bob -> re-signs fresh immutable AuthorizationRecord & resumes work
    const transferRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${wb1.work.id}/transfer`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        action: 'transfer',
        newTriggerMemberId: bob.id,
        reason: '陈开发离职，由王接任继续推进',
      },
    });
    expect(transferRes.statusCode).toBe(200);
    const transferResult = transferRes.json<TransferWorkResult>();
    expect(transferResult.action).toBe('transfer');
    expect(transferResult.previousTriggerMemberId).toBe(alice.id);
    expect(transferResult.work.triggerMemberId).toBe(bob.id);
    expect(transferResult.work.status).toBe('front_running');
    expect(transferResult.newAuthorizationRecordId).toMatch(/^auth_/);
    expect(transferResult.newAuthorizationRecordId).not.toBe(wb1.authorizationRecordId);

    const resignedAuthRecord = await authRecordRepo.findAuthorizationRecordById(
      orgA.id,
      transferResult.newAuthorizationRecordId!,
    );
    expect(resignedAuthRecord?.source).toBe('work_transfer');
    expect(resignedAuthRecord?.principalId).toBe(bob.id);

    // Pending work_transfer todo for wb1 was invalidated on transfer
    const remainingWb1Todos = await host.todoNotificationService.listTodos({
      orgId: orgA.id,
      workId: wb1.work.id,
      status: 'pending',
    });
    expect(remainingWb1Todos.filter((t) => t.kind === 'work_transfer')).toHaveLength(0);

    // Team lead cancels wb2
    const cancelRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${wb2.work.id}/transfer`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { action: 'cancel', reason: '重复任务直接取消' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json<TransferWorkResult>().work.status).toBe('cancelled');

    // =========================================================================
    // PART 3 (TC-TEAM-001): C1 Dispatch Queue Reorder & Over-Budget Execution Release
    // =========================================================================
    const wb3Res = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer tok-bob' },
      payload: {
        teamId: teamCore.id,
        projectId,
        repo: 'xinghe/billing-api',
        workType: 'maintenance',
        title: '低优先级重构工作',
        callMode: 'team_api',
      },
    });
    expect(wb3Res.statusCode).toBe(201);
    const wb3 = wb3Res.json<CreateWorkbenchWorkResult>();

    const queueRun = (workId: string, attemptNumber: number) =>
      host.environmentRepository.createRun({
        orgId: orgA.id,
        teamId: teamCore.id,
        workId,
        attemptNumber,
        stepRunId: newId('stp'),
        createdBy: bob.id,
        executorKey: 'codex',
        callMode: 'team_api',
        queueReason: 'budget_hold',
        branchName: 'budget-check',
      });
    const held = await queueRun(wb1.work.id, 21);
    const unrelated = await queueRun(wb3.work.id, 22);
    const runtime = (token: string, teamId?: string) =>
      server.inject({
        url: '/api/entry/v1/admin-runtime' + (teamId ? '?workbench=1&overview=1&teamId=' + teamId : ''),
        headers: { authorization: 'Bearer ' + token },
      });
    const reorderRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/dispatch/reorder',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        orderedWorkIds: [wb3.work.id, wb1.work.id],
        reason: '插队提升重构任务优先级',
      },
    });
    expect(reorderRes.statusCode).toBe(200);
    expect(reorderRes.json<DispatchReorderResult>().reordered).toEqual([
      { workId: wb3.work.id, dispatchPriority: 2 },
      { workId: wb1.work.id, dispatchPriority: 1 },
    ]);

    const snapshot = await runtime('tok-lead');
    expect(snapshot.statusCode, snapshot.body).toBe(200);
    expect(
      snapshot
        .json<{ dispatchQueue: { id: string }[] }>()
        .dispatchQueue.filter((r) => [held.id, unrelated.id].includes(r.id)),
    ).toMatchObject([
      { id: unrelated.id, dispatchPriority: 2, released: true, priority: 'P2' },
      { id: held.id, dispatchPriority: 1, released: false, priority: 'P2' },
    ]);
    expect((await runtime('tok-bob')).statusCode).toBe(403);
    const orderedWorksRes = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(orderedWorksRes.statusCode).toBe(200);
    const orderedWorks = orderedWorksRes.json<{ items: WorkRecord[] }>().items;
    expect(orderedWorks[0]?.id).toBe(wb3.work.id);
    expect(orderedWorks[1]?.id).toBe(wb1.work.id);

    // Upsert hard_cap team budget (limit $100, current spend $95, projected $10 -> require_release)
    await host.governanceBudgetService.upsertBudgetPolicy({
      orgId: orgA.id,
      payload: {
        scopeType: 'team',
        scopeRefId: teamCore.id,
        currency: 'USD',
        monthlyLimit: 100,
        mode: 'hard_limit',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
      actorId: teamLead.id,
      requestId: 'req-budget-policy',
    });

    const capacity = () => host.todoNotificationService.checkTeamPendingDecisionCapacity(orgA.id, teamCore.id, 'human');
    const before = (await capacity()).pendingCount;
    const evalRes = await host.governanceBudgetService.evaluateExecutionBudget({
      orgId: orgA.id,
      teamId: teamCore.id,
      projectId,
      workId: wb1.work.id,
      executionId: held.id,
      callMode: 'team_api',
      estimatedCostUsd: 10,
      allowDowngrade: false,
      actorId: bob.id,
      requestId: 'req-budget-eval',
    });
    expect(evalRes.action).toBe('require_release');
    expect(evalRes.releaseId).toBeTruthy();
    expect((await capacity()).pendingCount).toBe(before);

    const reviewer = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '预算复核',
      email: 'review@example.com',
      createdBy: 'sys',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: reviewer.id,
      roleCode: 'budget_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'budget-access',
    });
    tokens.set('tok-budget', { memberId: reviewer.id, orgId: orgA.id });
    const otherTeam = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '独立团队',
      slug: 'budget-other',
      createdBy: 'sys',
    });
    // tok-lead also holds organization-wide operator and budget roles. Use a team-only lead for isolation.
    const scopedLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '团队负责人',
      email: 'scoped-lead@example.com',
      createdBy: 'sys',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: scopedLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamCore.id,
      actorId: 'sys',
      requestId: 'scope-lead',
    });
    tokens.set('tok-scoped-lead', { memberId: scopedLead.id, orgId: orgA.id });
    expect((await runtime('tok-scoped-lead', teamCore.id)).statusCode).toBe(200);
    expect((await runtime('tok-scoped-lead', otherTeam.id)).statusCode).toBe(403);
    await host.governanceBudgetService.upsertBudgetPolicy({
      orgId: orgA.id,
      actorId: teamLead.id,
      requestId: 'other-policy',
      payload: {
        scopeType: 'team',
        scopeRefId: otherTeam.id,
        currency: 'USD',
        monthlyLimit: 200,
        mode: 'hard_limit',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
    });
    const dashboard = (token: string) =>
      server.inject({
        url: '/api/entry/v1/admin-runtime?workbench=1&overview=1',
        headers: { authorization: 'Bearer ' + token },
      });
    const personal = await dashboard('tok-budget');
    expect(personal.statusCode, personal.body).toBe(200);
    expect(personal.json()).toMatchObject({
      completedToday: 0,
      dispatchQueue: [{ id: held.id, queueReason: 'budget_hold', canDispatch: false }],
      nodes: [],
    });
    expect(personal.json<{ budgets: unknown[] }>().budgets).toHaveLength(2);
    await authz.assignRole({
      orgId: orgA.id,
      memberId: scopedLead.id,
      roleCode: 'operator',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'scope-operator',
    });
    releaseDenied.add(scopedLead.id);
    expect((await dashboard('tok-scoped-lead')).json()).toMatchObject({
      budgetReleases: [{ canDecide: false }],
      budgets: [{ teamId: teamCore.id, limit: 100 }],
    });
    const scoped = (await runtime('tok-lead', otherTeam.id)).json<{
      completedToday: number;
      capacities: { teamId: string; pendingCount: number }[];
    }>();
    expect(scoped.completedToday).toBeTypeOf('number');
    expect(scoped.capacities[0]?.pendingCount).toBeTypeOf('number');
    expect(scoped).toMatchObject({
      teamId: otherTeam.id,
      capacities: [{ teamId: otherTeam.id }],
      dispatchQueue: [],
      budgetReleases: [],
    });
    const filtered = await runtime('tok-budget', otherTeam.id);
    expect(filtered.statusCode, filtered.body).toBe(200);
    expect(filtered.json()).toMatchObject({ teamId: otherTeam.id, budgetReleases: [], pendingBudgetReleaseCount: 0 });
    const budgetOnly = await runtime('tok-budget');
    expect(budgetOnly.statusCode, budgetOnly.body).toBe(200);
    expect(budgetOnly.json()).toMatchObject({
      nodes: [],
      dispatchQueue: [],
      escalations: [],
      teamBacklogs: [],
      budgetReleases: [
        {
          id: evalRes.releaseId,
          requestedByName: bob.name,
          workKey: wb1.work.workKey,
          teamName: teamCore.name,
          projectedSpendUsd: evalRes.projectedSpendUsd,
          monthlyLimitUsd: 100,
        },
      ],
    });
    const todos = await host.todoNotificationService.listTodos({ orgId: orgA.id, status: 'pending' });
    const todo = todos.find((t) => t.gateId === evalRes.releaseId)!;
    await createEntryTodoNotificationRepository(createDatabaseService(appPool, 'entry')).escalateTodo({
      orgId: orgA.id,
      todoId: todo.id,
      nextLevel: 1,
      addMemberIds: [teamLead.id],
      now: new Date(),
    });
    const escalations = (await runtime('tok-lead')).json<{ escalations: { todoId: string; escalatedTo: string }[] }>()
      .escalations;
    expect(escalations.find((t) => t.todoId === todo.id)?.escalatedTo).toContain(teamLead.name);

    // Team lead / budget admin approves release via C1 dispatch endpoint
    const releaseRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/dispatch/budget-release',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        releaseId: evalRes.releaseId,
        decision: 'approved',
        reason: '批准本次超预算执行放行',
      },
    });
    expect(releaseRes.statusCode).toBe(200);
    const released = releaseRes.json<DispatchBudgetReleaseResult>();
    expect(released.releaseId).toBe(evalRes.releaseId);
    expect(released.decision).toBe('approved');
    // No node is online. Approval releases only this attempt and must not claim a successful dispatch.
    expect(released.dispatched).toBe(false);
    expect((await host.environmentRepository.findRunById(orgA.id, held.id))?.queueReason).toBeNull();
    expect((await host.environmentRepository.findRunById(orgA.id, unrelated.id))?.queueReason).toBe('budget_hold');
    expect((await runtime('tok-budget')).json()).toMatchObject({ budgetReleases: [], pendingBudgetReleaseCount: 0 });
    expect(await host.todoNotificationService.getTodo(orgA.id, todo.id)).toMatchObject({
      status: 'completed',
      resolvedBy: teamLead.id,
    });

    // The other queued run hits the P1 threshold before crossing the hard budget limit.
    const usage = (await host.governanceBudgetService.listBudgetUsageSummaries(orgA.id)).find(
      (row) => row.policy.scopeRefId === teamCore.id,
    )!;
    expect(usage.teamApiSpendUsd).toBe(95);
    const p1 = { ...DEFAULT_TEAM_EXECUTION_POLICY, defaultPriority: 'P1' as const };
    const budgetFor = (work: WorkRecord, allowP1BudgetExempt = true) =>
      evaluateTeamBudget(
        work,
        usage,
        { ...DEFAULT_ORGANIZATION_EXECUTION_POLICY, allowP1BudgetExempt },
        p1,
        audit,
        () => Promise.resolve([teamLead.id, scopedLead.id]),
      );
    expect(budgetFor({ ...wb3.work, scheduleRuleId: 'cron' })?.hold).toBe(false);
    expect(budgetFor(wb3.work, false)?.hold).toBe(false);
    const budget = budgetFor(wb3.work)!;
    expect(budget.hold).toBe(true);
    const govern = createDatabaseService(appPool, 'governance');
    for (const request of ['first', 'retry'])
      await budget.requestRelease(govern, unrelated.id, request, host.todoNotificationService);
    const pending = (await host.governanceBudgetService.listBudgetReleases(orgA.id, 'pending')).filter(
      (row) => row.executionId === unrelated.id,
    );
    expect(pending).toHaveLength(1);
    expect(pending[0]?.reason).toContain('95%');
    const approvals = (await host.todoNotificationService.listTodos({ orgId: orgA.id, status: 'pending' })).filter(
      (todo) => todo.kind === 'release_approval' && todo.gateId === pending[0]?.id,
    );
    expect(approvals).toHaveLength(1);
    expect(
      (await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId: teamLead.id })).filter(
        (n) => n.actionUrl === '/todos?filter=budget_release&release=' + pending[0]!.id,
      ),
    ).toHaveLength(1);
    expect(
      (
        await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId: scopedLead.id })
      ).filter((n) => n.actionUrl === '/todos?todo=' + approvals[0]!.id),
    ).toHaveLength(1);
    // Verify all key audit actions were recorded in PostgreSQL
    const auditLogs = await audit.list!(orgA.id, 100);
    const actions = new Set(auditLogs.map((a) => a.action));
    expect(actions.has('orchestration.schedule_rule_created')).toBe(true);
    expect(actions.has('orchestration.schedule_rule_triggered')).toBe(true);
    expect(actions.has('orchestration.schedule_rule_skipped_active_work')).toBe(true);
    expect(actions.has('orchestration.schedule_rule_paused_pending_limit')).toBe(true);
    expect(actions.has('orchestration.work_details_updated')).toBe(true);
    expect(actions.has('orchestration.work_created_from_workbench')).toBe(true);
    expect(actions.has('orchestration.work_transferred')).toBe(true);
    expect(actions.has('orchestration.work_transfer_cancelled')).toBe(true);
    expect(actions.has('orchestration.dispatch_queue_reordered')).toBe(true);
    expect(actions.has('orchestration.dispatch_budget_released')).toBe(true);
  });
});
