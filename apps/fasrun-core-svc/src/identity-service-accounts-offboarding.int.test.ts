// Real PostgreSQL RLS + CoreHost integration tests for service accounts, directory sync, and 5-step offboarding (SF-8 T002, D-2, R-identity-007, TC-ID-001, TC-ID-002).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { createModelCallRepository } from '@fasrun/plugin-connect-backend';
import {
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
  createServiceAccountRepository,
  createServiceAccountService,
  hashServiceAccountToken,
} from '@fasrun/plugin-identity-backend';
import type {
  DirectorySyncRun,
  ExternalAccountLink,
  IssuedServiceAccountToken,
  Member,
  MemberOffboardingResult,
  ServiceAccount,
} from '@fasrun/plugin-identity-common';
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

describe('Identity Service Accounts, Directory Sync & Five-Step Offboarding (TC-ID-001, TC-ID-002)', () => {
  it('TC-ID-001 TC-ID-002 enforces service account security boundaries, RLS isolation, and full 5-step offboarding workflow with real PostgreSQL', async () => {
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
    const authorizationService = createAuthorizationService({ repository: authRecordRepo, audit });
    const authz = createAuthzService({ repository: rbacRepo, authorizationRepository: authRecordRepo, audit });
    const saRepo = createServiceAccountRepository(identityDb);
    const saServiceForAuth = createServiceAccountService({ repository: saRepo, audit });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技 A', slug: 'xinghe-id-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '星河科技 B', slug: 'xinghe-id-b', createdBy: 'sys' });
    const teamAlpha = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '核心平台组',
      slug: 'core-platform',
      createdBy: 'sys',
    });

    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林管理',
      email: 'admin@id.test',
      source: 'local',
      createdBy: 'sys',
    });
    const teamLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周负责',
      email: 'lead@id.test',
      source: 'idp',
      externalSubject: 'sub-lead',
      createdBy: 'sys',
    });
    const alice = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '陈离职',
      email: 'alice@id.test',
      source: 'idp',
      externalSubject: 'sub-alice',
      createdBy: 'sys',
    });
    const bob = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '王同伴',
      email: 'bob@id.test',
      source: 'idp',
      externalSubject: 'sub-bob',
      createdBy: 'sys',
    });
    const orgBAdmin = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '他组织管理',
      email: 'admin-b@id.test',
      source: 'local',
      createdBy: 'sys',
    });

    for (const m of [teamLead, alice, bob]) {
      await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamAlpha.id, memberId: m.id, createdBy: 'sys' });
    }

    // Role assignments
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
      scopeRefId: teamAlpha.id,
      actorId: 'sys',
      requestId: 'seed-2',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: alice.id,
      roleCode: 'requirement_reviewer',
      scopeType: 'team',
      scopeRefId: teamAlpha.id,
      actorId: 'sys',
      requestId: 'seed-3',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: alice.id,
      roleCode: 'merge_approver',
      scopeType: 'team',
      scopeRefId: teamAlpha.id,
      actorId: 'sys',
      requestId: 'seed-4',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: bob.id,
      roleCode: 'requirement_reviewer',
      scopeType: 'team',
      scopeRefId: teamAlpha.id,
      actorId: 'sys',
      requestId: 'seed-5',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: 'seed-6',
    });

    const tokens = new Map<string, { orgId: string; memberId: string }>([
      ['tok-admin-a', { orgId: orgA.id, memberId: orgAdmin.id }],
      ['tok-admin-b', { orgId: orgB.id, memberId: orgBAdmin.id }],
    ]);

    const realAuthProvider = createIdentityAuthProvider({
      serviceAccountService: saServiceForAuth,
      authzService: authz,
    });
    const auth: AuthService = {
      authenticate: async (credential) => {
        if (credential.startsWith('fas_sat_')) {
          return realAuthProvider.authenticate(credential);
        }
        const entry = tokens.get(credential);
        if (!entry) throw new Error('invalid token');
        return { principalId: entry.memberId, memberId: entry.memberId, orgId: entry.orgId, kind: 'member' };
      },
      authorize: (input) => realAuthProvider.authorize!(input),
    };

    const revokedSessionMemberIds: string[] = [];
    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_PORT: '0' },
      logger: silent,
      auth,
      onMemberOffboardingSessionRevoke: ({ memberId }) => {
        revokedSessionMemberIds.push(memberId);
        return Promise.resolve({
          revokedSessionCount: 3,
          revokedPatCount: 2,
          revokedClientCount: 1,
          revokedAgentTokenCount: 1,
        });
      },
    });
    hosts.push(host);
    await host.backend.start();

    const authHeaders = (token: string) => ({ authorization: `Bearer ${token}` });

    // =========================================================================
    // Part 1: TC-ID-001 (R-identity-007.S1) — Service accounts, token rotation/revocation, security boundaries & RLS
    // =========================================================================
    const otherTeam = await directoryRepo.createTeam({
      orgId: orgB.id,
      name: 'Other team',
      slug: 'foreign-team',
      createdBy: 'sys',
    });
    for (const [route, payload] of [
      ['members', { name: 'Invalid member', email: 'invalid@example.com', teamIds: [otherTeam.id] }],
      ['roles/assign', { memberId: alice.id, roleCode: 'member', scopeType: 'team', scopeRefId: otherTeam.id }],
      ['roles/assign', { memberId: orgBAdmin.id, roleCode: 'member', scopeType: 'team', scopeRefId: teamAlpha.id }],
      ['service-accounts', { scopeType: 'team', scopeRefId: otherTeam.id, name: 'misbound-service' }],
    ] as const) {
      const res = await host.backend.server.inject({
        method: 'POST',
        url: '/api/identity/v1/' + route,
        headers: authHeaders('tok-admin-a'),
        payload,
      });
      expect(res.statusCode, res.body).toBe(403);
    }
    const createSaRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/service-accounts',
      headers: authHeaders('tok-admin-a'),
      payload: {
        scopeType: 'team',
        scopeRefId: teamAlpha.id,
        name: 'team-cron-runner',
        description: 'Triggers scheduled team works and reads open API',
      },
    });
    expect(createSaRes.statusCode).toBe(201);
    const serviceAccount = createSaRes.json<{ serviceAccount: ServiceAccount }>().serviceAccount;
    expect(serviceAccount.scopeType).toBe('team');
    expect(serviceAccount.scopeRefId).toBe(teamAlpha.id);

    // Org B cannot see Org A's service accounts (PostgreSQL FORCE RLS)
    const orgBSaList = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/service-accounts',
      headers: authHeaders('tok-admin-b'),
    });
    expect(orgBSaList.statusCode).toBe(200);
    expect(orgBSaList.json<{ items: ServiceAccount[] }>().items).toHaveLength(0);

    // Reject interactive login & device-auth confirmation for service account
    const interactiveRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/service-accounts/${serviceAccount.id}/interactive-login`,
      headers: authHeaders('tok-admin-a'),
    });
    expect(interactiveRes.statusCode).toBe(403);
    expect(interactiveRes.json<{ code: string }>().code).toBe('identity.service_account_interactive_login_forbidden');

    // Reject assigning human-judgment roles (merge_approver, requirement_reviewer) to service account
    for (const forbiddenRole of ['merge_approver', 'requirement_reviewer'] as const) {
      const assignRes = await host.backend.server.inject({
        method: 'POST',
        url: '/api/identity/v1/roles/assign',
        headers: authHeaders('tok-admin-a'),
        payload: {
          memberId: serviceAccount.id,
          roleCode: forbiddenRole,
          scopeType: 'team',
          scopeRefId: teamAlpha.id,
        },
      });
      expect(assignRes.statusCode).toBe(422);
      expect(assignRes.json<{ code: string }>().code).toBe('identity.service_account_human_role_forbidden');
    }

    // Issue token -> DB stores SHA-256 hash only, NEVER plaintext
    const issueTokRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/service-accounts/${serviceAccount.id}/tokens`,
      headers: authHeaders('tok-admin-a'),
      payload: { scopes: ['work.view', 'work.create'], expiresInDays: 30 },
    });
    expect(issueTokRes.statusCode).toBe(201);
    const issued = issueTokRes.json<IssuedServiceAccountToken>();
    expect(issued.plaintextToken.startsWith(`fas_sat_${orgA.id}_`)).toBe(true);

    const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
    pools.push(ownerPool);
    const rawTokenRows = await ownerPool.query<{ token_hash: string }>(
      'SELECT token_hash FROM identity.service_account_token WHERE id = $1',
      [issued.token.id],
    );
    expect(rawTokenRows.rows[0]?.token_hash).toBe(hashServiceAccountToken(issued.plaintextToken));
    expect(rawTokenRows.rows[0]?.token_hash).not.toBe(issued.plaintextToken);

    // Service account token authenticates against real protected endpoint & obeys scope bounds
    const saAboutRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/about',
      headers: authHeaders(issued.plaintextToken),
    });
    expect(saAboutRes.statusCode).toBe(200);
    const switched = await host.backend.server.inject({
      url: '/api/identity/v1/about',
      headers: { ...authHeaders(issued.plaintextToken), 'x-fasrun-team-id': otherTeam.id },
    });
    expect(switched.statusCode).toBe(403);
    // Out-of-scope admin endpoint is forbidden for this token
    const saForbiddenRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/members',
      headers: authHeaders(issued.plaintextToken),
    });
    expect(saForbiddenRes.statusCode).toBe(403);
    // Device-auth confirm using service account bearer token is rejected & audited
    const deviceStarted = await host.deviceAuthService.start({ clientId: 'cli-test', scopes: ['work.view'] });
    const forged = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/device-auth/confirm',
      headers: authHeaders('tok-admin-a'),
      payload: { userCode: deviceStarted.userCode, orgId: orgB.id, decision: 'approve' },
    });
    expect(forged.statusCode).toBe(403);
    expect(forged.body).toContain('identity.scope_forbidden');
    const foreign = await host.backend.server.inject({
      url: '/api/identity/v1/about',
      headers: { ...authHeaders(issued.plaintextToken), 'x-fasrun-org-id': orgB.id },
    });
    expect(foreign.statusCode).toBe(403);
    const deviceConfirmRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/device-auth/confirm',
      headers: authHeaders(issued.plaintextToken),
      payload: { userCode: deviceStarted.userCode, decision: 'approve' },
    });
    expect(deviceConfirmRes.statusCode).toBe(403);

    // Rotate token -> new token works, old token immediately invalid
    const rotateRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/service-accounts/${serviceAccount.id}/tokens/${issued.token.id}/rotate`,
      headers: authHeaders('tok-admin-a'),
      payload: { revokeOldToken: true, expiresInDays: 60 },
    });
    expect(rotateRes.statusCode).toBe(201);
    const rotated = rotateRes.json<IssuedServiceAccountToken>();
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/about',
          headers: authHeaders(issued.plaintextToken),
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/about',
          headers: authHeaders(rotated.plaintextToken),
        })
      ).statusCode,
    ).toBe(200);

    // =========================================================================
    // Part 2: TC-ID-002 (R-identity-007.S2) — 5-step offboarding via directory sync & manual deactivation
    // =========================================================================
    // Seed Alice's execution node + active execution run
    const aliceNode = await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgA.id,
      declaration: {
        name: 'alice-macbook',
        ownerMemberId: alice.id,
        teamIds: [teamAlpha.id],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'claude-code', version: '1.0.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription', 'team_api'],
        labels: { os: 'macos' },
        cachedRepos: ['xinghe/core'],
        maxConcurrency: 2,
        certFingerprint: 'aa:bb:cc:dd:ee:01',
      },
      status: 'online',
      createdBy: alice.id,
    });
    const authRec = await authorizationService.createRecord({
      orgId: orgA.id,
      policyVersion: '2.17.0',
      scopeType: 'team',
      scopeRefId: teamAlpha.id,
      requestStrength: 'explicit',
      matchedRule: 'builtin.work.create',
      principalId: alice.id,
      source: 'workbench',
      grantedPermissions: ['work.create', 'work.view'],
      receiveScope: [teamAlpha.id],
      actorId: alice.id,
      requestId: 'seed-auth-rec',
    });
    const activeWork = await host.orchestrationRepository.insertWork({
      orgId: orgA.id,
      projectId: newId('prj'),
      sourceEventKey: 'ev:alice-active-work',
      title: '支付退款重构',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: alice.id,
      authorizationRecordId: authRec.id,
      createdBy: alice.id,
    });
    const completedWork = await host.orchestrationRepository.insertWork({
      orgId: orgA.id,
      projectId: newId('prj'),
      sourceEventKey: 'ev:alice-completed-work',
      title: '历史已完成工作',
      status: 'completed',
      phase: 'execution',
      triggerMemberId: alice.id,
      authorizationRecordId: authRec.id,
      createdBy: alice.id,
    });
    const activeRun = await host.environmentRepository.createRun({
      orgId: orgA.id,
      workId: activeWork.id,
      stepRunId: newId('stp'),
      teamId: teamAlpha.id,
      attemptNumber: 1,
      executorKey: 'claude-code',
      callMode: 'team_api',
      nodeId: aliceNode.id,
      branchName: 'feat/refund-refactor',
      status: 'running',
      createdBy: alice.id,
    });

    // Seed 2 pending todos assigned to Alice:
    // 1) spec_review -> Bob is an active requirement_reviewer peer in teamAlpha -> reassigned to Bob
    const specTodo = await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId: activeWork.id,
      gateId: newId('gat'),
      teamId: teamAlpha.id,
      kind: 'spec_review',
      title: '评审退款规格',
      assigneeMemberIds: [alice.id],
      decisionCard: {
        blockingReason: '需要需求评审人确认',
        options: [{ id: 'approve', label: '批准', value: 'approve', recommended: true }],
      },
      actorId: 'sys',
      requestId: 'seed-todo-1',
    });
    // 2) merge_approval -> Alice is the only merge_approver -> escalated to teamLead
    const mergeTodo = await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId: activeWork.id,
      gateId: newId('gat'),
      teamId: teamAlpha.id,
      kind: 'merge_approval',
      title: '审批主干合并',
      assigneeMemberIds: [alice.id],
      decisionCard: {
        blockingReason: '需要合并审批人放行',
        options: [{ id: 'merge', label: '允许合并', value: 'merge', recommended: true }],
      },
      actorId: 'sys',
      requestId: 'seed-todo-2',
    });

    // Seed a team_api model call record to confirm team API usage/keys stay untouched
    const connectDb = createDatabaseService(appPool, 'connect');
    const modelCallRepo = createModelCallRepository(connectDb);
    const teamApiCall = await modelCallRepo.createRecord({
      orgId: orgA.id,
      workId: activeWork.id,
      executionRunId: activeRun.id,
      callMode: 'team_api',
      provider: 'openrouter',
      model: 'claude-sonnet-4',
      scopedKeyId: 'th_key_team_alpha',
      status: 'active',
      createdBy: serviceAccount.id,
    });

    // Trigger 5-step offboarding via directory sync marking Alice inactive + adding Carol + queuing ambiguous link
    const syncRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/directory-sync',
      headers: authHeaders('tok-admin-a'),
      payload: {
        provider: 'keycloak',
        deactivateMissing: false,
        members: [
          {
            externalSubject: 'sub-alice',
            name: '陈离职',
            email: 'alice@id.test',
            active: false,
            teamSlugs: [],
            externalLinks: [],
          },
          {
            externalSubject: 'sub-carol',
            name: '赵新人',
            email: 'carol@id.test',
            active: true,
            teamSlugs: ['core-platform'],
            externalLinks: [
              { provider: 'feishu', externalUserId: 'fs-ambig-carol', externalUsername: 'carol-dup', ambiguous: true },
            ],
          },
        ],
      },
    });
    expect(syncRes.statusCode).toBe(200);
    const syncBody = syncRes.json<{
      run: DirectorySyncRun;
      addedMembers: Member[];
      offboardedMembers: MemberOffboardingResult[];
      pendingLinks: ExternalAccountLink[];
    }>();
    expect(syncBody.run.addedCount).toBe(1);
    expect(syncBody.run.deactivatedCount).toBe(1);
    expect(syncBody.run.pendingLinkCount).toBe(1);

    const offboarded = syncBody.offboardedMembers[0]!;
    expect(offboarded.memberId).toBe(alice.id);
    expect(offboarded.triggeredBy).toBe('directory_sync');

    // Step 1 assertions: member deactivated (not deleted), sessions/PAT/clients revoked
    const aliceAfter = await directoryRepo.getMemberById(orgA.id, alice.id);
    expect(aliceAfter?.deactivatedAt).not.toBeNull();
    expect(revokedSessionMemberIds).toContain(alice.id);
    expect(offboarded.step1AccountAndCredentials.revokedSessionCount).toBe(3);
    expect(offboarded.step1AccountAndCredentials.revokedPatCount).toBe(2);
    expect(offboarded.step1AccountAndCredentials.revokedClientCount).toBe(1);

    // Step 2 assertions: Alice's node cert revoked, removed from teams, active run requeued for infra retry
    const nodeAfter = await host.environmentRepository.findNodeById(orgA.id, aliceNode.id);
    expect(nodeAfter?.status).toBe('revoked');
    expect(nodeAfter?.certRevokedAt).not.toBeNull();
    expect(nodeAfter?.teamIds).toEqual([]);
    expect(await host.environmentRepository.isCertificateRevoked(orgA.id, aliceNode.certFingerprint)).toBe(true);
    const runAfter = await host.environmentRepository.findRunById(orgA.id, activeRun.id);
    expect(runAfter?.infraRetryCount).toBeGreaterThanOrEqual(1);
    expect(runAfter?.nodeId).toBeNull();
    expect(offboarded.step2Nodes.revokedNodeIds).toEqual([aliceNode.id]);
    expect(offboarded.step2Nodes.requeuedRunIds).toEqual([activeRun.id]);

    // Step 3 assertions: unfinished work paused, completed work untouched, work_transfer todo created for teamLead
    const activeWorkAfter = await host.orchestrationRepository.findWorkById(orgA.id, activeWork.id);
    expect(activeWorkAfter?.status).toBe('waiting_human_gate');
    expect(activeWorkAfter?.pendingHumanItems.some((item) => item.kind === 'work_transfer')).toBe(true);
    const completedWorkAfter = await host.orchestrationRepository.findWorkById(orgA.id, completedWork.id);
    expect(completedWorkAfter?.status).toBe('completed');
    expect(offboarded.step3Works.pausedWorkIds).toEqual([activeWork.id]);
    expect(offboarded.step3Works.createdTransferTodoIds).toHaveLength(1);
    const transferTodo = await host.todoNotificationService.getTodo(
      orgA.id,
      offboarded.step3Works.createdTransferTodoIds[0]!,
    );
    expect(transferTodo?.kind).toBe('work_transfer');
    expect(transferTodo?.assigneeMemberIds).toEqual([teamLead.id]);

    // Step 4 assertions: spec_review reassigned to Bob; merge_approval escalated to teamLead
    const specTodoAfter = await host.todoNotificationService.getTodo(orgA.id, specTodo.id);
    expect(specTodoAfter?.assigneeMemberIds).toEqual([bob.id]);
    expect(specTodoAfter?.escalationLevel).toBe(0);
    const mergeTodoAfter = await host.todoNotificationService.getTodo(orgA.id, mergeTodo.id);
    expect(mergeTodoAfter?.assigneeMemberIds).toEqual([teamLead.id]);
    expect(mergeTodoAfter?.escalatedToMemberIds).toEqual([teamLead.id]);
    expect(mergeTodoAfter?.escalationLevel).toBe(1);

    // Step 5 assertions: history, team API records, and team service account + bearer token remain intact & usable
    expect(offboarded.step5Preservation).toEqual({
      historyPreserved: true,
      teamApiKeysUntouched: true,
      serviceAccountsUntouched: true,
    });
    const modelCallsAfter = await modelCallRepo.listRecords(orgA.id);
    expect(modelCallsAfter.some((c) => c.id === teamApiCall.id)).toBe(true);
    const saAfterOffboard = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/about',
      headers: authHeaders(rotated.plaintextToken),
    });
    expect(saAfterOffboard.statusCode).toBe(200);

    // Admin confirms ambiguous external link from directory sync
    const pendingRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/external-links/pending',
      headers: authHeaders('tok-admin-a'),
    });
    expect(pendingRes.statusCode).toBe(200);
    const pendingLinks = pendingRes.json<{ items: ExternalAccountLink[] }>().items;
    expect(pendingLinks).toHaveLength(1);
    const confirmLinkRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/external-links/${pendingLinks[0]!.id}/confirm`,
      headers: authHeaders('tok-admin-a'),
      payload: { memberId: syncBody.addedMembers[0]!.id },
    });
    expect(confirmLinkRes.statusCode).toBe(200);
    expect(confirmLinkRes.json<{ link: ExternalAccountLink }>().link.status).toBe('linked');

    // Verify full 5-step audit trail + service account boundary denials in PostgreSQL audit log
    const auditRecords = await audit.list!(orgA.id, 100);
    const actions = auditRecords.map((r) => r.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'identity.service_account_created',
        'identity.service_account_interactive_login_denied',
        'identity.service_account_human_role_denied',
        'identity.service_account_token_issued',
        'identity.service_account_token_rotated',
        'identity.offboarding.step1_account_revoked',
        'identity.offboarding.step2_nodes_revoked',
        'identity.offboarding.step3_works_paused',
        'identity.offboarding.step4_todos_reassigned',
        'identity.offboarding.step5_preserved',
        'identity.member_offboarded',
        'identity.directory_sync_completed',
        'identity.external_account_confirmed',
      ]),
    );

    // Revoke rotated service account token -> immediately rejected
    const revokeSaTokRes = await host.backend.server.inject({
      method: 'DELETE',
      url: `/api/identity/v1/service-accounts/${serviceAccount.id}/tokens/${rotated.token.id}`,
      headers: authHeaders('tok-admin-a'),
    });
    expect(revokeSaTokRes.statusCode).toBe(200);
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/about',
          headers: authHeaders(rotated.plaintextToken),
        })
      ).statusCode,
    ).toBe(401);

    const device = await host.deviceAuthService.start({ clientId: 'fasrun-cli', scopes: ['work.view'] });
    await host.deviceAuthService.confirm({
      userCode: device.userCode,
      actorId: newId('mem'),
      orgId: orgA.id,
      decision: 'approve',
      requestId: newId('req'),
    });
    const exchanged = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/device-auth/token',
      payload: { deviceCode: device.deviceCode, clientId: 'fasrun-cli' },
    });
    expect(exchanged.statusCode).toBe(200);
    const missing = await host.backend.server.inject({
      url: '/api/identity/v1/about',
      headers: authHeaders(exchanged.json<{ access_token: string }>().access_token),
    });
    expect(missing.statusCode).toBe(401);
    expect(missing.body).toContain('identity.member_not_found_or_deactivated');
    await directoryRepo.deactivateOrganization(orgB.id);
    const disabled = await host.backend.server.inject({
      url: '/api/identity/v1/about',
      headers: authHeaders('tok-admin-b'),
    });
    expect(disabled.statusCode).toBe(403);
    expect(disabled.body).toContain('identity.organization_inactive');
    // Manual deactivation endpoint also executes 5-step workflow cleanly
    const manualDeactivateRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/members/${bob.id}/deactivate`,
      headers: authHeaders('tok-admin-a'),
      payload: { reason: 'manual_admin_offboarding' },
    });
    expect(manualDeactivateRes.statusCode).toBe(200);
    expect(manualDeactivateRes.json<{ offboarding: MemberOffboardingResult }>().offboarding.triggeredBy).toBe('manual');
  });
});
