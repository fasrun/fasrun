import { platformMember } from './platform-fixture.js';
// Real PostgreSQL RLS + CoreHost integration tests for governance hierarchical budgets, dual-control security policies, and audit query/verify/export (SF-8 T001, D-1, R-governance-001..003, TC-SEC-012, TC-SEC-013, TC-SEC-014).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  createPostgresDomainEventOutboxStore,
  createGovernanceRepository,
  requestBudgetRelease,
} from '@fasrun/plugin-governance-backend';
import { withOrganizationLock } from '@fasrun/plugin-knowledge-backend';
import { createModelCallRepository } from '@fasrun/plugin-connect-backend';
import {
  PLATFORM_AUDIT_ORG_ID,
  type AuditChainVerificationSummary,
  type AuditExportResult,
  type AuditQueryResponse,
  type BudgetEvaluationResult,
  type BudgetPolicyRecord,
  type BudgetReleaseRecord,
  type BudgetUsageSummary,
  type SecurityPolicyCheckResult,
  type SecurityPolicyProposalRecord,
  type SecurityPolicyRecord,
} from '@fasrun/plugin-governance-common';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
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

describe('Governance Budgets, Dual-Control Security Policies & Audit Query/Export (TC-SEC-012, TC-SEC-013, TC-SEC-014)', () => {
  it('TC-SEC-012 TC-SEC-013 TC-SEC-014 verifies hierarchical budgets, security policy SoD & enforcement, and org/platform audit verification & export with real PostgreSQL RLS', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技 A', slug: 'xinghe-gov-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '星河科技 B', slug: 'xinghe-gov-b', createdBy: 'sys' });
    const teamA = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '支付团队',
      slug: 'pay-gov',
      createdBy: 'sys',
    });
    const otherTeam = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '其他组',
      slug: 'budget-other',
      createdBy: 'sys',
    });
    const otherLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '其他组负责人',
      email: 'other@gov.test',
      createdBy: 'sys',
    });
    const projectId = newId('prj');

    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '组织管理员',
      email: 'admin@gov.test',
      createdBy: 'sys',
    });
    const budgetAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '顾财务',
      email: 'budget@gov.test',
      createdBy: 'sys',
    });
    const teamLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周景行',
      email: 'lead@gov.test',
      createdBy: 'sys',
    });
    await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamA.id, memberId: teamLead.id, createdBy: 'sys' });
    const secAdmin1 = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '安审甲',
      email: 'sec1@gov.test',
      createdBy: 'sys',
    });
    const secAdmin2 = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '安审乙',
      email: 'sec2@gov.test',
      createdBy: 'sys',
    });
    const platAdmin = await platformMember(identityDb);
    const platAuditor = await platformMember(identityDb, 'platform_auditor');

    for (const [memberId, roleCode, scopeType, scopeRefId] of [
      [orgAdmin.id, 'org_admin', 'organization', orgA.id],
      [budgetAdmin.id, 'budget_admin', 'organization', orgA.id],
      [teamLead.id, 'team_lead', 'team', teamA.id],
      [otherLead.id, 'team_lead', 'team', otherTeam.id],
      [teamLead.id, 'team_lead', 'organization', orgA.id],
      [secAdmin1.id, 'security_admin', 'organization', orgA.id],
      [secAdmin2.id, 'security_admin', 'organization', orgA.id],
    ] as const) {
      await authz.assignRole({
        orgId: orgA.id,
        memberId,
        roleCode,
        scopeType,
        scopeRefId,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }

    // TC-SEC-014: platform_admin cannot simultaneously hold platform_auditor (SoD rejection!)
    await expect(
      authz.assignRole({
        orgId: platAdmin.orgId,
        memberId: platAdmin.id,
        roleCode: 'platform_auditor',
        scopeType: 'platform',
        scopeRefId: PLATFORM_AUDIT_ORG_ID,
        actorId: platAdmin.id,
        requestId: newId('req'),
      }),
    ).rejects.toThrow(/separation|platform_admin|platform_auditor/i);

    // Seed real connect.model_call_record entries: 1 team_api ($250) + 1 personal_subscription (0 USD)
    const connectDb = createDatabaseService(appPool, 'connect');
    const modelCallRepo = createModelCallRepository(connectDb);
    const workId = newId('wrk');
    const runTeamApi = await modelCallRepo.createRecord({
      orgId: orgA.id,
      workId,
      executionRunId: newId('run'),
      callMode: 'team_api',
      provider: 'openrouter',
      model: 'claude-sonnet-4-5',
      scopedKeyId: 'th_key_1',
      status: 'active',
      createdBy: teamLead.id,
    });
    await modelCallRepo.finalizeRecord({
      orgId: orgA.id,
      recordId: runTeamApi.id,
      status: 'completed',
      revokedAt: new Date(),
      promptTokens: 80000,
      completionTokens: 20000,
      estimatedCostCents: 25000, // $250.00
    });
    const runSub = await modelCallRepo.createRecord({
      orgId: orgA.id,
      workId,
      executionRunId: newId('run'),
      callMode: 'personal_subscription',
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      scopedKeyId: null,
      status: 'active',
      createdBy: teamLead.id,
    });
    await modelCallRepo.finalizeRecord({
      orgId: orgA.id,
      recordId: runSub.id,
      status: 'completed',
      revokedAt: new Date(),
      promptTokens: 500000,
      completionTokens: 100000,
      estimatedCostCents: 99999, // Must be ignored for personal_subscription!
    });

    // Seed Org B & Platform audit records for isolation + chain verification tests
    await audit.record({ orgId: orgB.id, actorId: 'org_b_admin', requestId: newId('req') }, 'org_b.secret_event', {
      marker: 'ORG_B_ISOLATED',
    });
    await audit.record(
      { orgId: PLATFORM_AUDIT_ORG_ID, actorId: platAdmin.id, requestId: newId('req') },
      'platform.org.provisioned',
      { slug: 'xinghe-gov-a' },
    );

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        const map: Record<string, string> = {
          'tok-admin': orgAdmin.id,
          'tok-budget': budgetAdmin.id,
          'tok-lead': teamLead.id,
          'tok-sec1': secAdmin1.id,
          'tok-sec2': secAdmin2.id,
          'tok-auditor': platAuditor.id,
          'tok-oidc-plat': platAdmin.id,
          'tok-device': orgAdmin.id,
          'tok-device-plat': platAdmin.id,
          'tok-plat': platAdmin.id,
        };
        const memberId = map[token];
        if (!memberId) return Promise.reject(new Error('invalid token'));
        return Promise.resolve({
          ...(token === 'tok-oidc-plat'
            ? { credentialKind: 'oidc' as const, scopes: ['openid', 'profile'] }
            : token.startsWith('tok-device')
              ? { credentialKind: 'device' as const, scopes: ['work.view'] }
              : {}),
          principalId: memberId,
          memberId,
          orgId: memberId === platAuditor.id || memberId === platAdmin.id ? platAuditor.orgId : orgA.id,
          kind: 'member',
        });
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    let warningDate = new Date('2026-12-31T15:59:59Z');
    const host = createCoreHost({
      entryClock: () => warningDate,
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl },
      logger: silent,
      auth: testAuth,
    });
    hosts.push(host);
    await host.backend.start();

    // =========================================================================
    // TC-SEC-012: Hierarchical budgets, downgrade, budget release todo, and personal_subscription exclusion
    // =========================================================================
    const metrics = (token: string) =>
      host.backend.server.inject({ url: '/metrics', headers: { authorization: 'Bearer ' + token } });
    expect((await metrics('tok-oidc-plat')).statusCode).toBe(200);
    expect((await metrics('tok-device-plat')).statusCode).toBe(403);
    expect((await metrics('tok-admin')).statusCode).toBe(403);
    const orgBudgetRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/budgets',
      headers: { authorization: 'Bearer tok-budget' },
      payload: {
        scopeType: 'organization',
        scopeRefId: orgA.id,
        currency: 'USD',
        monthlyLimit: 1000,
        mode: 'warn_only',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
    });
    expect(orgBudgetRes.statusCode).toBe(200);
    const orgPolicy = orgBudgetRes.json<{ policy: BudgetPolicyRecord }>().policy;

    const budgetPath = '/api/governance/v1/budgets';
    const scopedBudgetHeaders = { authorization: 'Bearer tok-budget', 'x-fasrun-team-id': teamA.id };
    const postBudget = (payload: Record<string, unknown>, team: string = teamA.id) =>
      host.backend.server.inject({
        method: 'POST',
        url: budgetPath,
        headers: { ...scopedBudgetHeaders, 'x-fasrun-team-id': team },
        payload,
      });
    const cap = { id: orgPolicy.id, monthlyLimit: 1000, currency: 'USD' };
    const empty = await host.backend.server.inject({ url: budgetPath, headers: scopedBudgetHeaders });
    expect(empty.json()).toEqual({ items: [], count: 0, organizationCap: cap });
    const excess = await postBudget({ scopeType: 'team', scopeRefId: teamA.id, monthlyLimit: 1001 });
    expect(excess.statusCode, excess.body).toBe(422);
    expect(excess.json()).toMatchObject({ detail: expect.stringContaining('上级预算') as unknown });
    const teamBudgetRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/budgets',
      headers: scopedBudgetHeaders,
      payload: {
        scopeType: 'team',
        scopeRefId: teamA.id,
        currency: 'USD',
        monthlyLimit: 300,
        mode: 'hard_limit',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
        downgradeModelProfile: 'openrouter/deepseek-v3-lite',
      },
    });
    expect(teamBudgetRes.statusCode).toBe(200);
    const teamPolicy = teamBudgetRes.json<{ policy: BudgetPolicyRecord }>().policy;

    expect(teamPolicy.parentPolicyId).toBe(orgPolicy.id);
    const another = await postBudget({ scopeType: 'team', scopeRefId: otherTeam.id, monthlyLimit: 250 }, otherTeam.id);
    expect(another.statusCode, another.body).toBe(200);
    const otherPolicy = another.json<{ policy: BudgetPolicyRecord }>().policy;
    const project = {
      scopeType: 'project',
      scopeRefId: 'owner/repo',
      parentPolicyId: teamPolicy.id,
      monthlyLimit: 150,
    };
    const created = await postBudget(project);
    expect(created.statusCode, created.body).toBe(200);
    const child = created.json<{ policy: BudgetPolicyRecord }>().policy;
    expect(child).toMatchObject(project);
    expect((await postBudget({ ...project, monthlyLimit: 301 })).statusCode).toBe(422);
    expect((await postBudget({ scopeType: 'team', scopeRefId: teamA.id, monthlyLimit: 149 })).statusCode).toBe(422);
    const otherProject = { ...project, scopeRefId: 'other/repo', parentPolicyId: otherPolicy.id };
    expect((await postBudget(otherProject, otherTeam.id)).statusCode).toBe(200);
    expect((await postBudget(otherProject)).statusCode).toBe(403);
    expect((await postBudget({ ...otherProject, parentPolicyId: teamPolicy.id })).statusCode).toBe(403);
    expect((await postBudget({ ...project, parentPolicyId: orgPolicy.id })).statusCode).toBe(403);
    const scoped = await host.backend.server.inject({ url: budgetPath, headers: scopedBudgetHeaders });
    expect(
      scoped
        .json<{ items: BudgetUsageSummary[] }>()
        .items.map((r) => r.policy.id)
        .sort(),
    ).toEqual([child.id, teamPolicy.id].sort());
    expect(scoped.json()).toMatchObject({ count: 2, organizationCap: cap });
    expect(scoped.body).not.toContain(otherTeam.id);
    expect(scoped.body).not.toContain(otherPolicy.id);
    expect(scoped.body).not.toContain('other/repo');
    // Project exceeding parent team budget ($400 > $300) MUST return 422
    const invalidChildRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/budgets',
      headers: { authorization: 'Bearer tok-budget' },
      payload: {
        scopeType: 'project',
        scopeRefId: projectId,
        parentPolicyId: teamPolicy.id,
        currency: 'USD',
        monthlyLimit: 400,
        mode: 'warn_only',
      },
    });
    expect(invalidChildRes.statusCode).toBe(422);
    expect(invalidChildRes.json<{ code: string }>().code).toBe('governance.budget_exceeds_parent');

    // Reconciled spend reflects ONLY team_api ($250), personal_subscription excluded ($0)
    const listBudgetsRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/governance/v1/budgets',
      headers: { authorization: 'Bearer tok-budget' },
    });
    expect(listBudgetsRes.statusCode).toBe(200);
    const summaries = listBudgetsRes.json<{ items: BudgetUsageSummary[] }>().items;
    const orgSummary = summaries.find((s) => s.policy.id === orgPolicy.id)!;
    expect(orgSummary.teamApiSpendUsd).toBe(250);
    expect(orgSummary.personalSubscriptionCallCount).toBe(1);
    expect(orgSummary.personalSubscriptionTokens).toBe(600000);

    const evaluateWarning = () =>
      host.backend.server.inject({
        method: 'POST',
        url: '/api/governance/v1/budgets/evaluate',
        headers: { authorization: 'Bearer tok-lead' },
        payload: {
          teamId: teamA.id,
          workId,
          executionId: newId('exe'),
          callMode: 'team_api',
          estimatedCostUsd: 246,
          allowDowngrade: false,
        },
      });
    const warnings = async (recipientMemberId: string) =>
      (await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId })).filter(
        (n) => n.topic === 'governance.budget',
      );
    for (const res of await Promise.all([evaluateWarning(), evaluateWarning()])) {
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json<BudgetEvaluationResult>().action).toBe('warn');
    }
    expect(await warnings(budgetAdmin.id)).toMatchObject([
      {
        severity: 'warning',
        title: '预算使用预警 · 团队',
        summary: '团队预算已使用 82%（达到 80% 预警线），请关注消耗趋势。',
        actionLabel: '查看预算使用',
        actionUrl: '/admin/budgets',
        channelDeliveryStatus: { workbench: 'delivered' },
      },
    ]);
    expect(await warnings(teamLead.id)).toMatchObject([{ teamId: teamA.id, actionUrl: '/admin/team/budgets' }]);
    expect(await warnings(otherLead.id)).toHaveLength(0);
    warningDate = new Date('2026-12-31T16:00:00Z'); // New month in Asia/Shanghai, still December in UTC.
    expect((await evaluateWarning()).statusCode).toBe(200);
    expect(await warnings(budgetAdmin.id)).toHaveLength(2);

    // Org hard_limit overrun: allowDowngrade=true -> auto downgrade; allowDowngrade=false -> require_release + todo created!
    await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/budgets',
      headers: { authorization: 'Bearer tok-budget' },
      payload: {
        scopeType: 'organization',
        scopeRefId: orgA.id,
        currency: 'USD',
        monthlyLimit: 300,
        mode: 'hard_limit',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
        downgradeModelProfile: 'openrouter/deepseek-v3-lite',
      },
    });

    const downgradeRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/budgets/evaluate',
      headers: { authorization: 'Bearer tok-lead' },
      payload: {
        teamId: teamA.id,
        workId,
        executionId: newId('exe'),
        callMode: 'team_api',
        estimatedCostUsd: 80,
        allowDowngrade: true,
      },
    });
    expect(downgradeRes.statusCode).toBe(200);
    expect(downgradeRes.json<BudgetEvaluationResult>().action).toBe('downgrade');

    // Separate locks let the callers contend on the partial index, even within outer transactions.
    const governanceDb = createDatabaseService(appPool, 'governance');
    const executionId = newId('exe');
    let notified = 0;
    const contend = (key: string) =>
      withOrganizationLock(governanceDb, orgA.id, key, async (db) => {
        const repository = createGovernanceRepository(db('governance'));
        const release = await requestBudgetRelease(
          {
            repository,
            audit,
            onBudgetReleaseRequested: () => {
              notified++;
            },
          },
          {
            orgId: orgA.id,
            workId,
            executionId,
            teamId: teamA.id,
            actorId: teamLead.id,
            requestId: newId('req'),
            policy: teamPolicy,
            projectedSpendUsd: 330,
            reason: 'Concurrent budget hold',
          },
        );
        // A caught 23505 would poison this query with 25P02.
        expect(await repository.findBudgetReleaseById(orgA.id, release.id)).toMatchObject({
          status: 'pending',
          executionId,
        });
        return release.id;
      });
    const releases = await Promise.all([contend('one'), contend('two')]);
    expect(releases[0]).toBe(releases[1]);
    expect(notified).toBe(1);

    const hardLimitExecution = newId('exe');
    const evaluateHold = () =>
      host.backend.server.inject({
        method: 'POST',
        url: '/api/governance/v1/budgets/evaluate',
        headers: { authorization: 'Bearer tok-lead' },
        payload: {
          teamId: teamA.id,
          workId,
          executionId: hardLimitExecution,
          callMode: 'team_api',
          estimatedCostUsd: 80,
          allowDowngrade: false,
        },
      });
    const [blockRes, replay] = await Promise.all([evaluateHold(), evaluateHold()]);
    expect(blockRes.statusCode).toBe(200);
    expect(replay.statusCode).toBe(200);
    const blockedEval = blockRes.json<BudgetEvaluationResult>();
    expect(blockedEval.allowed).toBe(false);
    expect(blockedEval.action).toBe('require_release');
    expect(blockedEval.releaseId).toMatch(/^brl_/);

    expect(replay.json<BudgetEvaluationResult>().releaseId).toBe(blockedEval.releaseId);
    // Verify todo created for team_lead/budget_admin & approve via budget.release
    const pendingTodos = await host.todoNotificationService.listTodos({ orgId: orgA.id, status: 'pending' });
    const approvals = pendingTodos.filter((t) => t.kind === 'release_approval' && t.gateId === blockedEval.releaseId);
    expect(approvals).toHaveLength(1);
    expect(
      (
        await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId: budgetAdmin.id })
      ).filter((n) => n.actionUrl === '/todos?filter=budget_release&release=' + blockedEval.releaseId),
    ).toHaveLength(1);
    expect(pendingTodos.find((t) => t.kind === 'release_approval' && t.gateId === blockedEval.releaseId)?.title).toBe(
      '超预算放行审批：组织预算达强制上限',
    );

    expect(
      pendingTodos
        .find((t) => t.gateId === blockedEval.releaseId)
        ?.assigneeMemberIds.slice()
        .sort(),
    ).toEqual([teamLead.id, budgetAdmin.id].sort());
    const approveReleaseRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/governance/v1/budget-releases/${blockedEval.releaseId!}/decide`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { decision: 'approved', reason: 'Critical refund fix' },
    });
    expect(approveReleaseRes.statusCode).toBe(200);
    expect(approveReleaseRes.json<{ release: BudgetReleaseRecord }>().release.status).toBe('approved');

    // =========================================================================
    // An organization override drives both persisted recipients and the actual decision endpoint.
    const ruleUrl = '/api/identity/v1/permission-rules/builtin.budget.release';
    const headers = { authorization: 'Bearer tok-admin' };
    const update = await host.backend.server.inject({
      method: 'PUT',
      url: ruleUrl,
      headers,
      payload: { enabled: true, grantedRoles: ['org_admin'] },
    });
    expect(update.statusCode, update.body).toBe(200);
    const block = async () => {
      const res = await host.backend.server.inject({
        method: 'POST',
        url: '/api/governance/v1/budgets/evaluate',
        headers: { authorization: 'Bearer tok-lead' },
        payload: {
          teamId: teamA.id,
          workId: newId('wrk'),
          executionId: newId('exe'),
          callMode: 'team_api',
          estimatedCostUsd: 80,
          allowDowngrade: false,
        },
      });
      const { releaseId } = res.json<BudgetEvaluationResult>();
      expect(releaseId, res.body).toBeTruthy();
      const todo = (await host.todoNotificationService.listTodos({ orgId: orgA.id, status: 'pending' })).find(
        (t) => t.gateId === releaseId,
      );
      expect(todo).toBeDefined();
      return (await host.todoNotificationService.getTodo(orgA.id, todo!.id))!;
    };
    const custom = await block();
    expect(custom.assigneeMemberIds).toEqual([orgAdmin.id]);
    const decide = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/budget-releases/' + custom.gateId + '/decide',
      headers,
      payload: { decision: 'approved', reason: 'Matrix reviewer' },
    });
    expect(decide.statusCode, decide.body).toBe(200);
    expect(
      (await host.backend.server.inject({ method: 'POST', url: ruleUrl + '/reset', headers, payload: {} })).statusCode,
    ).toBe(200);
    expect((await block()).assigneeMemberIds.slice().sort()).toEqual([teamLead.id, budgetAdmin.id].sort());

    // TC-SEC-013: Dual-control security policy propose/confirm SoD + live checkpoint blocking
    // =========================================================================
    const proposeRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/security-policies/proposals',
      headers: { authorization: 'Bearer tok-sec1' },
      payload: {
        category: 'content_exclusion',
        scopeType: 'organization',
        scopeRefId: orgA.id,
        name: 'Block payroll & secrets',
        rulePayload: { excludedPaths: ['secrets/**', 'payroll/**'], excludedRepos: ['xinghe/payroll'] },
      },
    });
    expect(proposeRes.statusCode).toBe(201);
    const proposal = proposeRes.json<{ proposal: SecurityPolicyProposalRecord }>().proposal;

    const inbox = await host.backend.server.inject({
      method: 'GET',
      url: '/api/governance/v1/security-policies/proposals',
      headers: { authorization: 'Bearer tok-sec2' },
    });
    expect(inbox.statusCode).toBe(200);
    expect(inbox.json<{ teams: { teamId: string }[] }>().teams.map((t) => t.teamId)).toContain(teamA.id);
    expect(inbox.json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ id: proposal.id, proposedByName: '安审甲', status: 'proposed' }),
    );

    const policyPath = '/api/governance/v1/security-policies';
    const securityMessages = async (recipientMemberId: string) =>
      (await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId })).filter((n) =>
        n.topic.startsWith('governance.security_policy.'),
      );
    expect(await securityMessages(secAdmin1.id)).toHaveLength(0);
    expect(await securityMessages(secAdmin2.id)).toContainEqual(
      expect.objectContaining({ actionUrl: '/todos?proposal=security_policy/' + proposal.id }),
    );
    const teamHeaders = { authorization: 'Bearer tok-lead', 'x-fasrun-team-id': teamA.id };
    const submit = (
      scopeType: string,
      scopeRefId: string,
      headers: Record<string, string> = { authorization: 'Bearer tok-sec1' },
    ) =>
      host.backend.server.inject({
        method: 'POST',
        url: policyPath + '/proposals',
        headers,
        payload: {
          category: 'mcp_tool',
          scopeType,
          scopeRefId,
          name: '限制工具 ' + scopeRefId,
          rulePayload: { deniedTools: ['internal.test'] },
        },
      });
    expect((await submit('organization', orgB.id)).statusCode).toBe(422);
    expect((await submit('team', 'invalid')).statusCode).toBe(422);
    expect((await submit('project', '   ')).statusCode).toBe(422);
    expect((await submit('team', teamA.id, teamHeaders)).statusCode).toBe(403);
    expect(
      (await host.backend.server.inject({ url: policyPath + '/proposals', headers: teamHeaders })).statusCode,
    ).toBe(403);
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: policyPath + '/proposals/' + proposal.id + '/reject',
          headers: { authorization: 'Bearer tok-sec1' },
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    // Self-confirmation by secAdmin1 MUST return 403 SoD violation
    const selfConfirmRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/governance/v1/security-policies/proposals/${proposal.id}/confirm`,
      headers: { authorization: 'Bearer tok-sec1' },
      payload: { reason: 'Self approve attempt' },
    });
    expect(selfConfirmRes.statusCode).toBe(403);
    expect(selfConfirmRes.json<{ code: string }>().code).toBe('governance.policy_sod_violation');

    // Before confirmation, policy is NOT active -> check allowed
    const preCheckRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/security-policies/check',
      headers: { authorization: 'Bearer tok-sec2' },
      payload: { category: 'content_exclusion', targetPath: 'secrets/db.key' },
    });
    expect(preCheckRes.json<SecurityPolicyCheckResult>().allowed).toBe(true);

    // Distinct security admin (secAdmin2) confirms -> becomes active & blocks targetPath
    const confirmRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/governance/v1/security-policies/proposals/${proposal.id}/confirm`,
      headers: { authorization: 'Bearer tok-sec2' },
      payload: { reason: 'Verified exclusion list' },
    });
    expect(confirmRes.statusCode).toBe(200);
    expect(await securityMessages(secAdmin1.id)).toContainEqual(
      expect.objectContaining({ actionUrl: '/admin/security-policies', topic: 'governance.security_policy.confirmed' }),
    );
    for (const [teamId, repo] of [
      [teamA.id, 'acme/alpha'],
      [otherTeam.id, 'acme/beta'],
    ] as const) {
      await host.knowledgeService.upsertRepoSetting({
        orgId: orgA.id,
        actorId: orgAdmin.id,
        requestId: newId('req'),
        payload: { repo, teamId, autonomyLevel: 'L1' },
      });
      for (const [scope, ref] of [
        ['team', teamId],
        ['project', repo],
      ] as const) {
        const res = await submit(scope, ref);
        expect(res.statusCode, res.body).toBe(201);
        const row = res.json<{ proposal: SecurityPolicyProposalRecord }>().proposal;
        if (scope === 'project') expect(row.scopeRefId).not.toBe(repo);
        expect((await submit(scope, ref)).statusCode).toBe(409);
        const confirm = await host.backend.server.inject({
          method: 'POST',
          url: policyPath + '/proposals/' + row.id + '/confirm',
          headers: { authorization: 'Bearer tok-sec2' },
          payload: {},
        });
        expect(confirm.statusCode, confirm.body).toBe(200);
      }
    }
    const deniedProposal = (await submit('project', 'unbound-project')).json<{ proposal: { id: string } }>().proposal;
    const decision = await host.backend.server.inject({
      method: 'POST',
      url: policyPath + '/proposals/' + deniedProposal.id + '/reject',
      headers: { authorization: 'Bearer tok-sec2' },
      payload: { reason: '项目不适用' },
    });
    expect(decision.statusCode).toBe(200);
    expect(await securityMessages(secAdmin1.id)).toContainEqual(
      expect.objectContaining({ topic: 'governance.security_policy.rejected', actionUrl: '/admin/security-policies' }),
    );
    const boundaries = await host.backend.server.inject({ url: policyPath, headers: teamHeaders });
    expect(boundaries.statusCode, boundaries.body).toBe(200);
    expect(boundaries.body).toContain('Block payroll');
    expect(boundaries.body).toContain(teamA.id);
    expect(boundaries.body).toContain('acme/alpha');
    expect(boundaries.body).not.toContain('acme/beta');
    expect(boundaries.body).not.toContain(otherTeam.id);
    expect(boundaries.json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ proposedByName: '安审甲', confirmedByName: '安审乙' }),
    );

    const activePolicy = confirmRes.json<{ policy: SecurityPolicyRecord }>().policy;
    expect(activePolicy.proposedBy).toBe(secAdmin1.id);
    expect(activePolicy.confirmedBy).toBe(secAdmin2.id);

    const postCheckRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/security-policies/check',
      headers: { authorization: 'Bearer tok-sec2' },
      payload: { category: 'content_exclusion', targetPath: 'secrets/db.key' },
    });
    expect(postCheckRes.json<SecurityPolicyCheckResult>().allowed).toBe(false);

    // =========================================================================
    // TC-SEC-014: Org/platform audit query isolation, hash chain verification & compliance export audit
    // =========================================================================
    // Org security admin queries Org A audit -> sees Org A only, zero Org B leakage
    const orgAuditRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/governance/v1/audit?chain=organization&limit=100',
      headers: { authorization: 'Bearer tok-sec1' },
    });
    expect(orgAuditRes.statusCode).toBe(200);
    const orgAudit = orgAuditRes.json<AuditQueryResponse>();
    expect(orgAudit.chainOrgId).toBe(orgA.id);
    expect(orgAudit.items.length).toBeGreaterThanOrEqual(5);
    expect(JSON.stringify(orgAudit)).not.toContain('ORG_B_ISOLATED');

    const loadPage = async (cursor?: number) => {
      const response = await host.backend.server.inject({
        method: 'GET',
        url:
          '/api/governance/v1/audit?chain=organization&order=desc&limit=2' +
          (cursor === undefined ? '' : '&cursorSeq=' + cursor),
        headers: { authorization: 'Bearer tok-sec1' },
      });
      expect(response.statusCode).toBe(200);
      return response.json<AuditQueryResponse>();
    };
    const newest = await loadPage();
    expect(newest.nextCursorSeq).toBe(newest.items[1]!.seq);
    const older = await loadPage(newest.nextCursorSeq!);
    expect([...newest.items, ...older.items].map((row) => row.seq)).toEqual(
      orgAudit.items
        .slice(-4)
        .reverse()
        .map((row) => row.seq),
    );

    for (const [action, teamName] of [
      ['team.updated_name', '研发组'],
      ['team.updatedXname', '研发组'],
      ['team.updated_name', '支持组'],
    ]) {
      await audit.record(
        { orgId: orgA.id, actorId: orgAdmin.id, actorDisplay: '测试用户', requestId: newId('req') },
        action!,
        { teamName },
      );
    }
    const conditions = [
      { field: 'actor', operator: 'contains', value: '测试' },
      { field: 'action', operator: 'contains', value: 'UPDATED_' },
      { field: 'team', operator: 'excludes', value: '支持' },
    ];
    const filteredResponse = await host.backend.server.inject({
      method: 'GET',
      url: '/api/governance/v1/audit?conditions=' + encodeURIComponent(JSON.stringify(conditions)),
      headers: { authorization: 'Bearer tok-sec1' },
    });
    expect(filteredResponse.statusCode).toBe(200);
    const matches = filteredResponse.json<AuditQueryResponse>().items;
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ action: 'team.updated_name', details: { teamName: '研发组' } });
    const filteredExport = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/audit/export',
      headers: { authorization: 'Bearer tok-sec1' },
      payload: { conditions, format: 'json' },
    });
    expect(filteredExport.statusCode).toBe(200);
    const result = filteredExport.json<AuditExportResult>();
    expect(result.recordCount).toBe(1);
    expect(result.content).toContain(matches[0]!.id);

    await audit.record(
      { orgId: orgA.id, actorId: budgetAdmin.id, requestId: newId('req') },
      'connect.account_integration_verified',
      {},
    );
    const localized = [
      { field: 'actor', operator: 'equals', value: budgetAdmin.name },
      { field: 'action', operator: 'contains', value: '验证账号集成' },
    ];
    const byLabel = await host.backend.server.inject({
      method: 'GET',
      url: '/api/governance/v1/audit?conditions=' + encodeURIComponent(JSON.stringify(localized)),
      headers: { authorization: 'Bearer tok-sec1' },
    });
    expect(byLabel.statusCode, byLabel.body).toBe(200);
    expect(byLabel.json<AuditQueryResponse>().items).toMatchObject([
      { actorName: budgetAdmin.name, actorId: budgetAdmin.id, action: 'connect.account_integration_verified' },
    ]);
    const byLabelExport = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/audit/export',
      headers: { authorization: 'Bearer tok-sec1' },
      payload: { conditions: localized, format: 'json' },
    });
    expect(byLabelExport.json<AuditExportResult>().recordCount).toBe(1);
    expect(byLabelExport.json<AuditExportResult>().content).toContain('connect.account_integration_verified');

    const auditPath = '/api/governance/v1/audit';
    const auditPage = async (filters: Record<string, string>, token = 'tok-sec1') => {
      const response = await host.backend.server.inject({
        url: auditPath + '?' + new URLSearchParams(filters).toString(),
        headers: { authorization: 'Bearer ' + token },
      });
      expect(response.statusCode, response.body).toBe(200);
      return response.json<AuditQueryResponse>();
    };
    const teamFilter = { teamId: teamA.id, category: 'execution', resource: 'execution', q: 'py-1051', order: 'desc' };
    for (const scope of [{ teamId: teamA.id }, { scopeType: 'team', scopeRefId: teamA.id }]) {
      await audit.record(
        { orgId: orgA.id, actorId: budgetAdmin.id, requestId: newId('req') },
        'orchestration.execution.dispatched',
        { ...scope, workId: 'work_hello', workCode: 'PY-1051', ticketBody: 'never_find_this', clientIp: '127.0.0.1' },
      );
    }
    const one = await auditPage({ ...teamFilter, limit: '1', includeSummary: 'true' });
    expect(one.summary?.total).toBeGreaterThan(2);
    expect(one.summary?.execution).toBeGreaterThanOrEqual(2);
    expect(one.items[0]).toMatchObject({
      teamName: teamA.name,
      actorName: budgetAdmin.name,
      source: 'Web',
      targetLink: { path: '/works?tab=traces&work=work_hello' },
    });
    const two = await auditPage({ ...teamFilter, limit: '1', cursorSeq: String(one.nextCursorSeq) });
    expect(two.summary).toBeUndefined();
    expect(two.items).toHaveLength(1);
    expect(two.hasMore).toBe(false);
    expect((await auditPage({ ...teamFilter, q: 'never_find_this' })).items).toEqual([]);
    for (const q of [budgetAdmin.name, '分派执行', teamA.name])
      expect((await auditPage({ ...teamFilter, q })).items).toHaveLength(2);
    const targeted = await auditPage({ ...teamFilter, targetOrgId: orgA.id }, 'tok-auditor');
    expect(targeted.items[0]).toMatchObject({ actorName: budgetAdmin.name, teamName: teamA.name });
    const saved = await host.backend.server.inject({
      method: 'POST',
      url: auditPath + '/export',
      headers: { authorization: 'Bearer tok-sec1' },
      payload: { ...teamFilter, format: 'json' },
    });
    const exportedRows = JSON.parse(saved.json<AuditExportResult>().content) as { items: { id: string }[] };
    expect(exportedRows.items.map((e) => e.id)).toEqual([one.items[0]!.id, two.items[0]!.id]);
    expect(saved.body).not.toContain('never_find_this');
    const platformPage = await auditPage({ chain: 'platform', includeSummary: 'true' }, 'tok-auditor');
    expect(platformPage.items.length).toBeGreaterThan(0);
    expect(platformPage.items.every((e) => e.orgId === PLATFORM_AUDIT_ORG_ID && !e.targetLink && !e.teamName)).toBe(
      true,
    );
    expect(
      (
        await host.backend.server.inject({
          url: auditPath + '?chain=platform',
          headers: { authorization: 'Bearer tok-plat' },
        })
      ).statusCode,
    ).toBe(403);
    // Org security admin attempting to read platform chain or Org B -> 403
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/governance/v1/audit?chain=platform',
          headers: { authorization: 'Bearer tok-sec1' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: `/api/governance/v1/audit?chain=organization&targetOrgId=${orgB.id}`,
          headers: { authorization: 'Bearer tok-sec1' },
        })
      ).statusCode,
    ).toBe(403);

    // Platform auditor verifies BOTH Org A chain and Platform chain integrity
    const verifyOrgRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/audit/verify',
      headers: { authorization: 'Bearer tok-auditor' },
      payload: { chain: 'organization', targetOrgId: orgA.id },
    });
    expect(verifyOrgRes.statusCode).toBe(200);
    expect(verifyOrgRes.json<AuditChainVerificationSummary>().ok).toBe(true);

    const verifyPlatRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/audit/verify',
      headers: { authorization: 'Bearer tok-auditor' },
      payload: { chain: 'platform' },
    });
    expect(verifyPlatRes.statusCode).toBe(200);
    expect(verifyPlatRes.json<AuditChainVerificationSummary>().ok).toBe(true);
    expect(verifyPlatRes.json<AuditChainVerificationSummary>().checkedCount).toBeGreaterThanOrEqual(1);

    // Compliance CSV export succeeds and appends governance.audit.exported to Org A chain
    const exportRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/audit/export',
      headers: { authorization: 'Bearer tok-sec1' },
      payload: { chain: 'organization', format: 'csv' },
    });
    expect(exportRes.statusCode).toBe(200);
    const exported = exportRes.json<AuditExportResult>();
    expect(exported.format).toBe('csv');
    expect(exported.recordCount).toBeGreaterThanOrEqual(5);
    expect(exported.content).toContain('governance.security_policy.confirmed');

    const adminHeaders = { authorization: 'Bearer tok-admin' };
    const migration = (op: string, payload: object, token = 'tok-admin') =>
      host.backend.server.inject({
        url: '/api/governance/v1/config-bundles/' + op,
        method: 'POST',
        headers: { authorization: 'Bearer ' + token },
        payload,
      });
    expect((await migration('apply', {}, 'tok-auditor')).statusCode).toBe(403);
    expect((await migration('apply', {}, 'tok-lead')).statusCode).toBe(403);
    const snapshot = await migration('export', {});
    expect(snapshot.statusCode, snapshot.body).toBe(200);
    const bundle = {
      ...snapshot.json<Record<string, unknown>>(),
      sections: {
        envTemplates: [
          {
            name: '导入模板',
            templateVersion: '1.0.0',
            timeoutSeconds: 1200,
            executorChain: [{ executor: 'codex', maxAttempts: 1 }],
          },
        ],
        publishedWorkflows: [
          {
            name: '导入流程',
            team: teamA.name,
            limits: {},
            graph: { nodes: [{ kind: 'step', id: 'start', catalogKey: 'prepare', catalogVersion: '1.0.0' }] },
          },
        ],
        proactiveRules: [
          {
            team: teamA.name,
            name: '新规则',
            sourceSystem: 'jira',
            priority: 100,
            autoMinConfidence: 'high',
            cooldownMinutes: 1440,
            dailyLimit: 20,
          },
        ],
        teamDashboardLayouts: [{ team: teamA.name, layout: [{ id: 'work', wide: true }] }],
        securityPolicyTemplates: [
          { category: 'network_egress', name: '测试安全模板', rulePayload: { deniedHosts: ['example.org'] } },
        ],
      },
    };
    const preview = await migration('import-preview', bundle);
    expect(preview.statusCode, preview.body).toBe(200);
    expect(preview.json()).toMatchObject({
      requiresDualApproval: ['securityPolicyTemplates / network_egress / 测试安全模板'],
    });
    const applied = await migration('apply', bundle);
    expect(applied.statusCode, applied.body).toBe(200);
    const snapshots = await host.backend.server.inject({
      url: '/api/governance/v1/config-bundles/snapshots',
      headers: adminHeaders,
    });
    expect(snapshots.statusCode).toBe(200);
    expect(snapshots.json<{ items: unknown[] }>().items).toHaveLength(1);
    expect(snapshots.body).not.toContain('bundleJson');
    const tasks = await host.backend.server.inject({ url: '/api/governance/v1/async-tasks', headers: adminHeaders });
    expect(tasks.statusCode).toBe(200);
    const completed = tasks
      .json<{ items: { kind: string; status: string }[] }>()
      .items.filter((r) => r.status === 'succeeded')
      .map((r) => r.kind);
    expect(completed).toContain('config_bundle_apply');
    expect(completed).toContain('audit_export');
    const repeatPreview = await migration('import-preview', bundle);
    expect(repeatPreview.json<{ skipped: string[] }>().skipped).toHaveLength(5);
    const exportedAgain = await migration('export', {});
    expect(exportedAgain.body).not.toContain('测试安全模板');
    expect(exportedAgain.body).toContain(teamA.name);
    const variables = '/api/connect/v1/runtime-variables';
    const savedVariable = await host.backend.server.inject({
      method: 'PUT',
      url: variables,
      headers: adminHeaders,
      payload: { key: 'BUILD_ENV', kind: 'var', value: 'dev', allowTeamOverride: true },
    });
    expect(savedVariable.statusCode, savedVariable.body).toBe(200);
    const inherited = await host.backend.server.inject({
      url: variables + '?teamId=' + teamA.id,
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(inherited.json()).toMatchObject({ items: [{ key: 'BUILD_ENV', effective: 'dev', source: 'organization' }] });
    const notificationRoute = '/api/entry/v1/notification-routing/organization';
    const route = await host.backend.server.inject({
      url: notificationRoute,
      method: 'PUT',
      headers: adminHeaders,
      payload: { rules: [{ topic: 'work', severity: '*', channels: ['email'] }] },
    });
    expect(route.statusCode, route.body).toBe(200);
    expect(
      (await host.backend.server.inject({ url: notificationRoute, headers: { authorization: 'Bearer tok-lead' } }))
        .statusCode,
    ).toBe(403);
    const leadHeaders = { authorization: 'Bearer tok-lead' };
    const viewUrl = '/api/entry/v1/saved-views';
    const ast = { field: 'teamId', op: 'eq', value: teamA.id };
    const view = await host.backend.server.inject({
      url: viewUrl,
      method: 'POST',
      headers: leadHeaders,
      payload: { target: 'audit', scope: 'team', teamId: teamA.id, name: 'team', isDefault: true, filterAst: ast },
    });
    expect(view.statusCode, view.body).toBe(200);
    const viewId = view.json<{ id: string }>().id;
    const second = await host.backend.server.inject({
      url: viewUrl,
      method: 'POST',
      headers: leadHeaders,
      payload: { target: 'audit', scope: 'team', teamId: teamA.id, name: 'second', filterAst: ast, isDefault: true },
    });
    expect(second.statusCode, second.body).toBe(200);
    const secondId = second.json<{ id: string }>().id;
    const listDefaults = async () =>
      (
        await host.backend.server.inject({ url: viewUrl + '?target=audit&teamId=' + teamA.id, headers: leadHeaders })
      ).json<unknown>();
    expect(await listDefaults()).toMatchObject({
      items: [
        { id: secondId, isDefault: true },
        { id: viewId, isDefault: false },
      ],
    });
    const updated = await host.backend.server.inject({
      url: viewUrl + '/' + viewId,
      method: 'PATCH',
      headers: leadHeaders,
      payload: { isDefault: true },
    });
    expect(updated.statusCode, updated.body).toBe(200);
    const views = await host.backend.server.inject({
      url: viewUrl + '?target=audit&teamId=' + teamA.id,
      headers: leadHeaders,
    });
    expect(views.json()).toMatchObject({
      items: [
        { id: viewId, filterAst: ast, isDefault: true },
        { id: secondId, isDefault: false },
      ],
    });
    const teamAudit = (team: string, headers: Record<string, string>, value = team) =>
      host.backend.server.inject({
        url: '/api/governance/v1/teams/' + team + '/audit/events',
        headers,
        query: { filterAst: JSON.stringify({ ...ast, value }) },
      });
    expect((await teamAudit(teamA.id, adminHeaders)).statusCode).toBe(200);
    const limitedToken = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/me/tokens',
      headers: adminHeaders,
      payload: { name: 'work-only', scopes: ['work.view'], expiresInDays: 1 },
    });
    expect(limitedToken.statusCode).toBe(201);
    const limitedHeaders = {
      authorization: 'Bearer ' + limitedToken.json<{ plaintextToken: string }>().plaintextToken,
    };
    const snapshotId = snapshots.json<{ items: { id: string }[] }>().items[0]!.id;
    const taskId = tasks.json<{ items: { id: string }[] }>().items[0]!.id;
    const protectedRoutes = async (headers: Record<string, string>) => {
      for (const [method, path] of [
        ['GET', 'async-tasks'],
        ['POST', 'async-tasks/' + taskId + '/cancel'],
        ['GET', 'config-bundles/snapshots'],
        ['POST', 'config-bundles/snapshots/' + snapshotId + '/rollback'],
        ['POST', 'config-bundles/export'],
        ['POST', 'config-bundles/import-preview'],
        ['POST', 'config-bundles/apply'],
      ] as const) {
        const result = await host.backend.server.inject({ method, url: '/api/governance/v1/' + path, headers });
        expect(result.statusCode, path).toBe(403);
      }
    };
    await protectedRoutes(limitedHeaders);
    await protectedRoutes({ authorization: 'Bearer tok-device' });
    expect((await teamAudit(teamA.id, limitedHeaders)).statusCode).toBe(403);
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: '/api/governance/v1/teams/' + teamA.id + '/audit/export',
          headers: limitedHeaders,
          payload: { format: 'json' },
        })
      ).statusCode,
    ).toBe(403);
    const own = await teamAudit(teamA.id, leadHeaders);
    expect(own.statusCode, own.body).toBe(200);
    const events = own.json<{ items: { teamId: string; action: string }[] }>().items;
    expect(events.some((e) => e.action === 'entry.saved_view.created')).toBe(true);
    expect(events.every((e) => e.teamId === teamA.id)).toBe(true);
    expect((await teamAudit(otherTeam.id, leadHeaders)).statusCode).toBe(403);
    expect((await teamAudit(teamA.id, leadHeaders, otherTeam.id)).json()).toMatchObject({ items: [] });
    expect((await teamAudit(teamA.id, { authorization: 'Bearer tok-auditor' })).statusCode).toBe(403);
    const objectFilter = await host.backend.server.inject({
      method: 'POST',
      url: '/api/governance/v1/teams/' + teamA.id + '/audit/export',
      headers: leadHeaders,
      payload: { filterAst: ast, format: 'json' },
    });
    expect(objectFilter.statusCode, objectFilter.body).toBe(200);
    expect(objectFilter.json()).toHaveProperty('hasMore');
    const deleted = await host.backend.server.inject({
      method: 'DELETE',
      headers: leadHeaders,
      url: viewUrl + '/' + viewId,
    });
    expect(deleted.statusCode, deleted.body).toBe(200);
    const store = createPostgresDomainEventOutboxStore(createDatabaseService(appPool, 'governance'));
    const eventId = newId('evt'),
      now = new Date().toISOString();
    const record = {
      meta: { eventId, orgId: orgA.id, topic: 'test', publishedAt: now },
      payload: { secret: 'sensitive', ok: true },
      attempts: 0,
      nextAttemptAt: now,
      dead: false,
    };
    await store.enqueue(record);
    await store.markFailed(eventId, { attempts: 5, nextAttemptAt: now, dead: true }, record);
    const eventsApi = '/api/governance/v1/domain-events/';
    const dead = await host.backend.server.inject({ url: eventsApi + 'dead-letters', headers: adminHeaders });
    expect(dead.statusCode, dead.body).toBe(200);
    expect(dead.body).toContain(eventId);
    expect(dead.body).not.toMatch(/sensitive|leaseVersion/);
    expect(dead.body).toContain('lastError');
    const retry = () =>
      host.backend.server.inject({ method: 'POST', url: eventsApi + eventId + '/retry', headers: adminHeaders });
    expect((await retry()).statusCode).toBe(200);
    expect((await retry()).statusCode).toBe(409);
    const postExportAudit = await audit.list!(orgA.id, 500);
    expect(postExportAudit.some((e) => e.action === 'governance.audit.exported')).toBe(true);
    await directoryRepo.deactivateMember(orgA.id, orgAdmin.id);
    await protectedRoutes({ ...adminHeaders, 'x-fasrun-org-id': orgA.id });
    // Without an explicit target, authentication rejects the revoked session first.
    expect(
      (await host.backend.server.inject({ url: '/api/governance/v1/async-tasks', headers: adminHeaders })).statusCode,
    ).toBe(401);
    await directoryRepo.deactivateMember(platAdmin.orgId, platAdmin.id);
    expect((await metrics('tok-oidc-plat')).statusCode).toBe(403);
  }, 60_000);
});
