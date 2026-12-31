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
import {
  createConnectStoreRepository,
  decryptSecretEnvelope,
  parseMasterKeyring,
  createModelCallRepository,
  memberOAuthStore,
} from '@fasrun/plugin-connect-backend';
import {
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createInvitationService,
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
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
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
  it('requires mailbox proof for reusable links and enforces the parent limit across concurrent redemptions', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    const pool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(pool);
    const database = createDatabaseService(pool, 'identity');
    const directory = createIdentityDirectoryRepository(database);
    const actorId = newId('mem');
    const org = await directory.createOrganization({ name: '邀请测试', slug: 'proof', createdBy: actorId });
    const team = await directory.createTeam({ orgId: org.id, slug: 'one', name: '第一组', createdBy: actorId });
    const sent = new Map<string, string>();
    const service = createInvitationService({
      database,
      audit: createPostgresAuditService(pool),
      candidates: () => Promise.resolve([]),
      subject: () => Promise.resolve(undefined),
      send: (email, path) => {
        sent.set(email, path.split('token=')[1]!);
        return Promise.resolve();
      },
    });
    const manager = { orgId: org.id, actorId, teams: [team.id], admin: false, requestId: newId('req') };
    const { items } = await service.create(manager, {
      source: 'link',
      teamIds: [team.id],
      maxUses: 1,
      allowedDomains: ['example.org'],
    });
    const link = items[0]!;
    if (!('acceptUrl' in link)) throw Error('missing link');
    const token = link.acceptUrl.split('token=')[1]!;
    for (const email of ['one@example.org', 'two@example.org']) {
      expect(await service.accept({ token, email })).toEqual({ verificationRequired: true });
      expect(await directory.findMemberByEmail(org.id, email)).toBeUndefined();
    }
    expect(sent.size).toBe(2);
    const attempts = await Promise.allSettled(Array.from(sent.values(), (proof) => service.accept({ token: proof })));
    expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const joined = await directory.listMembersInTeam(org.id, team.id);
    expect(joined).toHaveLength(1);
    expect((await service.preview(token)).status).toBe('accepted');
    const managed = (await service.list(manager)).items;
    expect(managed).toMatchObject([{ usedCount: 1, status: 'accepted' }]);
    expect(managed[0]).not.toHaveProperty('invitedBy');
    expect(managed[0]).not.toHaveProperty('acceptedMemberId');
    const [record] = (await service.list({ ...manager, admin: true })).items;
    expect(record).toMatchObject({ invitedBy: actorId, acceptedMemberId: joined[0]!.id });
    expect(record?.createdAt).toBeInstanceOf(Date);
  });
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
      ['tok-lead', { orgId: orgA.id, memberId: teamLead.id }],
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
        const restricted = credential === 'tok-restricted-lead';
        const entry = tokens.get(restricted ? 'tok-lead' : credential);
        if (!entry) throw new Error('invalid token');
        return {
          principalId: entry.memberId,
          memberId: entry.memberId,
          orgId: entry.orgId,
          kind: 'member',
          ...(restricted ? { credentialKind: 'device' as const, scopes: ['work.view'] } : {}),
        };
      },
      authorize: (input) => realAuthProvider.authorize!(input),
    };

    const revokedSessionMemberIds: string[] = [];
    const master = Buffer.alloc(32, 19).toString('base64');
    const host = createCoreHost({
      env: {
        FASRUN_CORE_CONNECT_URL: 'http://127.0.0.1:1',
        FASRUN_CORE_INTERNAL_TOKEN: 'i'.repeat(48),
        FASRUN_MAIL_MASTER_KEY: master,
        FASRUN_PORTAL_BASE_URL: 'https://portal.example.test',
        FASRUN_CONNECT_MASTER_KEY: master,
        FASRUN_DIRECTORY_ORG_ID: orgB.id,
        FASRUN_FEISHU_APP_ID: 'cli_heal',
        FASRUN_FEISHU_APP_SECRET: 'startup-secret',
        FASRUN_FEISHU_API_BASE_URL: 'https://open.larksuite.com',
        FASRUN_SLACK_BOT_TOKEN: 'private-slack-startup',
        FASRUN_SLACK_TEAM_ID: 'T123',
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_PORT: '0',
      },
      listCandidateOrgIds: () => [orgA.id, orgB.id],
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

    for (const path of ['', '/' + serviceAccount.id + '/tokens']) {
      const listed = await host.backend.server.inject({
        method: 'GET',
        url: '/api/identity/v1/service-accounts' + path,
        headers: authHeaders('tok-admin-a'),
      });
      expect(listed.statusCode).toBe(200);
      expect(listed.json<{ items: { creatorName: string }[] }>().items[0]?.creatorName).toBe(orgAdmin.name);
      expect(listed.body).not.toContain(issued.plaintextToken);
      expect(listed.body).not.toContain('tokenHash');
    }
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

    const teamScim = await host.backend.server.inject({
      url: '/scim/v2/Users',
      headers: authHeaders(issued.plaintextToken),
    });
    expect(teamScim.statusCode, teamScim.body).toBe(403);
    expect(teamScim.headers['content-type']).toContain('application/scim+json');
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
    const secondTeam = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '交付团队',
      slug: 'delivery',
      createdBy: 'sys',
    });
    for (const p of [orgAdmin, alice])
      await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: secondTeam.id, memberId: p.id, createdBy: 'sys' });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: orgAdmin.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: secondTeam.id,
      actorId: 'sys',
      requestId: 'lead-2',
    });
    const otherWork = await host.orchestrationRepository.insertWork({
      orgId: orgA.id,
      teamId: secondTeam.id,
      projectId: newId('prj'),
      sourceEventKey: 'ev:other-work',
      title: '第二团队交付',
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
    const oauth = memberOAuthStore(connectDb, orgA.id, alice.id);
    await oauth.start('test');
    await oauth.save({
      externalId: '42',
      externalUsername: 'alice',
      tokenExpiresAt: null,
      refreshExpiresAt: null,
      scopes: [],
      envelope: {
        secretKind: 'access_token',
        masterKeyId: 'v1',
        encryptedDek: 'test',
        dekIv: 'test',
        dekAuthTag: 'test',
        ciphertext: 'test',
        iv: 'a'.repeat(16),
        authTag: 'b'.repeat(24),
        keyFingerprint: 'test',
      },
    });
    expect(await oauth.read()).toBeDefined();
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
    expect(await oauth.read()).toBeUndefined();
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
    expect(new Set(offboarded.step3Works.pausedWorkIds)).toEqual(new Set([activeWork.id, otherWork.id]));
    const transfers = await Promise.all(
      offboarded.step3Works.createdTransferTodoIds.map((id) => host.todoNotificationService.getTodo(orgA.id, id)),
    );
    expect(transfers).toHaveLength(2);
    expect(transfers.find((t) => t?.workId === otherWork.id)).toMatchObject({
      teamId: secondTeam.id,
      assigneeMemberIds: [orgAdmin.id],
    });
    const transferTodo = transfers.find((t) => t?.workId === activeWork.id);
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
    // Invitations use real routes, scoped roles and the same RLS database as offboarding.
    const api = (
      route: string,
      payload?: object,
      as = 'tok-admin-a',
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = payload ? 'POST' : 'GET',
    ) =>
      host.backend.server.inject({
        method,
        url: '/api/identity/v1/' + route,
        headers: as
          ? { ...authHeaders(as), ...(as.endsWith('-lead') ? { 'x-fasrun-team-id': teamAlpha.id } : {}) }
          : {},
        ...(payload ? { payload } : {}),
      });
    {
      const info = (await api('organization/info')).json<{
        version: number;
        createdAt: string;
        stats: { teamCount: number; memberCount: number };
      }>();
      expect(info).toMatchObject({ slug: orgA.slug });
      expect(info.createdAt).toBeTruthy();
      expect(info.version).toBeGreaterThan(0);
      expect(info.stats.teamCount).toBeGreaterThan(0);
      expect(info.stats.memberCount).toBeGreaterThan(0);
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      const patch = (payload: object) => api('organization', payload, 'tok-admin-a', 'PATCH');
      const watermark = { name: false, email: false, custom: '', timestamp: true, opacity: 21 };
      expect((await patch({ watermark: { ...watermark, opacity: 51 } })).statusCode).toBe(422);
      for (const path of ['organization', 'teams/' + teamAlpha.id]) {
        const route = path + '/logo';
        expect((await api(route)).statusCode).toBe(404);
        const saved =
          path === 'organization'
            ? await patch({ expectedVersion: info.version, logoPng: png, watermark })
            : await api(path, { logoPng: png }, 'tok-admin-a', 'PATCH');
        expect(saved.statusCode, saved.body).toBe(200);
        if (path === 'organization') {
          expect(saved.json()).toMatchObject({ version: info.version + 1 });
          const stale = await patch({ expectedVersion: info.version, timezone: 'UTC' });
          expect(stale.statusCode).toBe(409);
          expect(stale.json()).toMatchObject({ version: info.version + 1 });
          expect((await api('organization/info')).json()).toMatchObject({ watermark });
        }
        const image = await api(route, undefined, 'tok-lead');
        expect(image.statusCode, image.body).toBe(200);
        expect(image.rawPayload.toString('base64')).toBe(png);
        expect(image.headers.etag).toMatch(/^W\//);
        expect(image.headers).toMatchObject({
          'content-type': 'image/png',
          'x-content-type-options': 'nosniff',
          'cache-control': 'private, max-age=300',
        });
        expect(
          (
            await host.backend.server.inject({
              url: '/api/identity/v1/' + route,
              headers: { ...authHeaders('tok-admin-a'), 'if-none-match': String(image.headers.etag) },
            })
          ).statusCode,
        ).toBe(304);
        expect((await api(route, undefined, 'tok-admin-b')).statusCode).toBe(404);
      }
      const scopes = await api('me/scopes');
      expect(scopes.body).toContain('logoVersion');
      expect(scopes.body).not.toContain(png);
      const mailUrl = 'organization/mail-service';
      const cfg = { provider: 'http_api', endpointUrl: 'https://example.test/a', fromAddress: 'org@example.test' };
      const save = await api(mailUrl, { mailConfig: cfg, httpSecret: 'mail-private-value' }, 'tok-admin-a', 'PUT');
      expect(save.statusCode, save.body).toBe(200);
      expect(save.json()).toMatchObject({ mailHttpSecretConfigured: true });
      const view = await api('organization/info');
      expect(view.body).not.toContain('mail-private-value');
      expect(view.body).not.toContain('mailSecretEnvelope');
      expect((await api('organization/info', undefined, 'tok-admin-b')).json()).toMatchObject({
        mailConfig: null,
        mailHttpSecretConfigured: false,
      });
      expect(
        (
          await api(mailUrl, { mailConfig: { ...cfg, endpointUrl: 'https://example.test/b' } }, 'tok-admin-a', 'PUT')
        ).json(),
      ).toMatchObject({ mailHttpSecretConfigured: false });
    }
    // A selected team is not sufficient authority over a record in a different scope.
    for (const [scopeType, scopeRefId] of [
      ['team', secondTeam.id],
      ['organization', orgA.id],
      ['team', teamAlpha.id],
    ] as const) {
      const target = await authorizationService.createRecord({
        orgId: orgA.id,
        policyVersion: '2.17.0',
        scopeType,
        scopeRefId,
        requestStrength: 'explicit',
        matchedRule: 'builtin.work.create',
        principalId: bob.id,
        source: 'workbench',
        grantedPermissions: ['work.create'],
        receiveScope: [scopeRefId],
        actorId: bob.id,
        requestId: 'check-' + scopeRefId,
      });
      const result = await api('authorizations/' + target.id + '/revoke', { reason: '重新授权' }, 'tok-lead');
      const own = scopeRefId === teamAlpha.id;
      expect(result.statusCode, result.body).toBe(own ? 200 : 403);
      expect(await authorizationService.isRevoked(orgA.id, target.id)).toBe(own);
    }
    const impact = await api('members/' + orgAdmin.id + '/offboarding-preview');
    expect(impact.statusCode, impact.body).toBe(200);
    expect(impact.json()).toMatchObject({ canOffboard: false });
    expect(impact.body).toContain('管理员');
    const teamResult = await api('teams', { name: '新增团队', slug: 'fresh' });
    expect(teamResult.statusCode, teamResult.body).toBe(201);
    const teamId = teamResult.json<{ team: { id: string } }>().team.id;
    expect((await api('teams/' + teamId, { name: '更新团队' }, 'tok-admin-a', 'PATCH')).statusCode).toBe(200);
    expect((await api('teams/' + teamId + '/members', { memberId: orgAdmin.id })).statusCode).toBe(200);
    expect(
      (await api('teams/' + teamId + '/members/' + orgAdmin.id, undefined, 'tok-admin-a', 'DELETE')).statusCode,
    ).toBe(200);
    const scopedAccount = { name: 'alpha-bot', scopeType: 'team', scopeRefId: teamAlpha.id };
    const createdBot = await api('service-accounts', scopedAccount, 'tok-lead');
    expect(createdBot.statusCode, createdBot.body).toBe(201);
    const path =
      'service-accounts/' + createdBot.json<{ serviceAccount: ServiceAccount }>().serviceAccount.id + '/tokens';
    for (const permission of [
      'member.manage',
      'budget.manage',
      'service_account.manage',
      'audit.view',
      'policy.propose',
      'integration.manage',
      'env_template.manage',
    ]) {
      const denied = await api(path, { scopes: ['work.view', permission], expiresInDays: 30 }, 'tok-lead');
      expect(denied.statusCode, permission + denied.body).toBe(403);
    }
    const valid = await api(path, { scopes: ['work.view'], expiresInDays: 30 }, 'tok-lead');
    expect(valid.statusCode, valid.body).toBe(201);
    const token = valid.json<IssuedServiceAccountToken>();
    const badRotation = await api(
      path + '/' + token.token.id + '/rotate',
      { scopes: ['member.manage'], revokeOldToken: true, expiresInDays: 30 },
      'tok-lead',
    );
    expect(badRotation.statusCode, badRotation.body).toBe(403);
    expect((await api('members/' + bob.id + '/deactivate', {}, token.plaintextToken)).statusCode).toBe(403);
    expect((await api('service-accounts', { ...scopedAccount, scopeRefId: teamId }, 'tok-lead')).statusCode).toBe(403);
    expect(
      (await api('service-accounts', { ...scopedAccount, scopeType: 'organization', scopeRefId: orgA.id }, 'tok-lead'))
        .statusCode,
    ).toBe(403);
    const listBots = await api('service-accounts?scopeType=team&scopeRefId=' + teamAlpha.id, undefined, 'tok-lead');
    expect(listBots.body).toContain('alpha-bot');
    const direct = await api('members', {
      name: '双角色',
      title: '开发工程师',
      email: 'roles@identity.test',
      teamIds: [teamAlpha.id],
      roleCodes: ['member', 'design_reviewer'],
    });
    expect(direct.statusCode, direct.body).toBe(201);
    const effective = await api(
      'effective-permissions?scopeType=team&scopeRefId=' +
        teamAlpha.id +
        '&memberId=' +
        direct.json<{ member: { id: string } }>().member.id,
      undefined,
      'tok-lead',
    );
    expect(effective.statusCode, effective.body).toBe(200);
    expect(effective.json<{ permissions: unknown[] }>().permissions).toHaveLength(35);
    expect(effective.body).toContain('design_reviewer');
    // The designated contact may change while other team leads retain their own grants.
    const directId = direct.json<{ member: { id: string } }>().member.id;
    expect(
      (
        await api(
          'roles/assign',
          { memberId: directId, roleCode: 'merge_approver', scopeType: 'team', scopeRefId: teamAlpha.id },
          'tok-restricted-lead',
        )
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await api(
          'effective-permissions?scopeType=team&scopeRefId=' + teamAlpha.id + '&memberId=' + directId,
          undefined,
          'tok-restricted-lead',
        )
      ).statusCode,
    ).toBe(403);
    for (const leadMemberId of [orgAdmin.id, teamLead.id, directId]) {
      const changed = await api(
        'teams/' + teamId,
        { leadMemberId, revokePreviousLead: leadMemberId === directId },
        'tok-admin-a',
        'PATCH',
      );
      expect(changed.statusCode, changed.body).toBe(200);
    }
    const teams = await api('teams');
    expect(
      teams.json<{ items: { id: string; leadMemberId: string }[] }>().items.find((t) => t.id === teamId)?.leadMemberId,
    ).toBe(directId);
    const leads = (await api('members?teamId=' + teamId))
      .json<{ items: { id: string; roles: { roleCode: string; scopeRefId: string }[] }[] }>()
      .items.filter((p) => p.roles.some((r) => r.roleCode === 'team_lead' && r.scopeRefId === teamId))
      .map((p) => p.id);
    expect(leads.sort()).toEqual([orgAdmin.id, directId].sort());
    const cleared = await api('teams/' + teamId, { leadMemberId: null }, 'tok-admin-a', 'PATCH');
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json()).toMatchObject({ team: { leadMemberId: null } });
    const exitNode = await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgA.id,
      declaration: {
        name: 'direct-mac',
        ownerMemberId: directId,
        teamIds: [teamAlpha.id, teamId],
        nodeVersion: '0.5.0',
        executors: [],
        enabledCallModes: ['personal_subscription'],
        labels: {},
        cachedRepos: [],
        maxConcurrency: 1,
        certFingerprint: 'aa:bb:cc:dd:ee:02',
      },
      status: 'online',
      createdBy: directId,
    });
    const exitWork = await host.orchestrationRepository.insertWork({
      orgId: orgA.id,
      teamId,
      projectId: newId('prj'),
      sourceEventKey: 'ev:team-exit',
      title: '成员移出团队',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: directId,
      authorizationRecordId: authRec.id,
      createdBy: directId,
    });
    const exitTodo = await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId: exitWork.id,
      gateId: newId('gat'),
      teamId,
      kind: 'spec_review',
      title: '成员移出团队',
      assigneeMemberIds: [directId],
      decisionCard: { blockingReason: '待评审', options: [{ id: 'approve', label: '批准', value: 'approve' }] },
      actorId: 'sys',
      requestId: 'exit-todo',
    });
    const exit = await api('teams/' + teamId + '/members/' + directId, undefined, 'tok-admin-a', 'DELETE');
    expect(exit.statusCode, exit.body).toBe(200);
    expect((await host.environmentRepository.findNodeById(orgA.id, exitNode.id))?.teamIds).toEqual([teamAlpha.id]);
    expect((await host.orchestrationRepository.findWorkById(orgA.id, exitWork.id))?.status).toBe('waiting_human_gate');
    expect((await host.todoNotificationService.getTodo(orgA.id, exitTodo.id))?.assigneeMemberIds).toEqual([
      orgAdmin.id,
    ]);
    expect((await directoryRepo.listTeams(orgA.id)).find((t) => t.id === teamId)?.leadMemberId).toBe(orgAdmin.id);
    const invite = { teamIds: [teamAlpha.id], emails: ['New@identity.test'], roleCode: 'viewer' };
    for (const roleCode of [
      'org_admin',
      'team_lead',
      'budget_admin',
      'security_admin',
      'platform_admin',
      'platform_auditor',
    ]) {
      expect((await api('invitations', { ...invite, roleCode }, 'tok-lead')).statusCode).toBe(403);
    }
    expect((await api('invitations', { ...invite, teamIds: [teamId] }, 'tok-lead')).statusCode).toBe(403);
    expect((await api('invitations', { ...invite, roleCode: 'platform_admin' })).statusCode).toBe(403);
    const deptPath = 'teams/' + teamAlpha.id + '/departments';
    const dept = await api(deptPath, { name: '即将归档' }, 'tok-lead');
    expect(dept.statusCode, dept.body).toBe(200);
    const departmentId = dept.json<{ id: string }>().id;
    const issuedInvitation = await api(
      'invitations',
      { ...invite, departmentId, roleCodes: ['viewer', 'design_reviewer'] },
      'tok-lead',
    );
    expect(issuedInvitation.statusCode, issuedInvitation.body).toBe(201);
    const extract = (r: typeof issuedInvitation) => r.json<{ items: { id: string; acceptUrl: string }[] }>().items[0]!;
    const issuedRow = extract(issuedInvitation);
    const archive = await api(deptPath + '/' + departmentId, undefined, 'tok-lead', 'DELETE');
    expect(archive.statusCode, archive.body).toBe(200);
    let code = issuedRow.acceptUrl.split('token=')[1]!;
    const pending = await api('invitations');
    expect(pending.body).not.toContain(code);
    expect(pending.body).not.toContain('tokenHash');
    expect(pending.json()).toMatchObject({ mailReady: false });
    expect(issuedRow).toMatchObject({ delivery: 'failed', lastSentAt: null });
    const resent = await api('invitations/' + issuedRow.id + '/resend', {}, 'tok-lead');
    expect(resent.statusCode, resent.body).toBe(200);
    expect(resent.json()).toMatchObject({ email: 'new@identity.test', delivery: 'failed', lastSentAt: null });
    expect((await api('invitations/preview?token=' + code, undefined, '')).statusCode).toBe(409);
    code = resent.json<{ acceptUrl: string }>().acceptUrl.split('token=')[1]!;
    const preview = await api('invitations/preview?token=' + code, undefined, '');
    expect(preview.statusCode, preview.body).toBe(200);
    expect(preview.body).not.toContain('new@identity.test');
    expect((await api('invitations/accept', { token: code, email: 'other@identity.test' }, '')).statusCode).toBe(403);
    const responses = await Promise.all([1, 2].map(() => api('invitations/accept', { token: code, name: 'new' }, '')));
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const added = await directoryRepo.findMemberByEmail(orgA.id, 'NEW@identity.test');
    expect(added?.email).toBe('new@identity.test');
    const memberAccessPath = 'members/' + added!.id;
    expect((await api('members/' + orgAdmin.id + '/disable', {})).statusCode).toBe(403);
    expect((await api(memberAccessPath + '/disable', {}, 'tok-lead')).statusCode).toBe(403);
    expect((await api(memberAccessPath + '/disable', {})).statusCode).toBe(200);
    const disabledMember = await directoryRepo.getMemberById(orgA.id, added!.id);
    expect(disabledMember?.suspended).toBe(true);
    expect(disabledMember?.deactivatedAt).toEqual(expect.any(String));
    expect((await api('members?q=new')).json()).toMatchObject({ items: [{ suspended: true, status: 'deactivated' }] });
    expect((await api(memberAccessPath + '/reactivate', {})).statusCode).toBe(403);
    expect((await api(memberAccessPath + '/enable', {})).statusCode).toBe(200);
    expect(await directoryRepo.getMemberById(orgA.id, added!.id)).toMatchObject({
      suspended: false,
      deactivatedAt: null,
    });
    const memberList = await api('members?q=new&teamId=' + teamAlpha.id, undefined, 'tok-lead');
    expect(memberList.statusCode, memberList.body).toBe(200);
    const role = memberList.json<{ items: { roles: { assignmentId: string; roleCode: string }[] }[] }>().items[0]!
      .roles[0]!;
    expect(
      memberList
        .json<{ items: { roles: { roleCode: string }[] }[] }>()
        .items[0]!.roles.map((a: { roleCode: string }) => a.roleCode)
        .sort(),
    ).toEqual(['design_reviewer', 'viewer']);
    expect((await api('roles/' + role.assignmentId + '/revoke', {}, 'tok-lead')).statusCode).toBe(200);
    expect((await api('roles/' + role.assignmentId + '/revoke', {})).statusCode).toBe(403);
    const link = extract(
      await api(
        'invitations',
        { source: 'link', teamIds: [teamAlpha.id], allowedDomains: ['identity.test'], maxUses: 2 },
        'tok-lead',
      ),
    );
    const reset = (id: string) => api('invitations/' + id + '/reset', {}, 'tok-lead');
    expect((await reset(link.id)).statusCode).toBe(409);
    const issuedLinks = await Promise.all(
      [1, 2].map(async () =>
        extract(
          await api(
            'invitations',
            { source: 'link', teamIds: [teamAlpha.id], maxUses: 50, expiresInHours: 24 },
            'tok-lead',
          ),
        ),
      ),
    );
    const latest = (await api('invitations')).json<{ items: { id: string; status: string }[] }>();
    const matching = latest.items.filter((row) => issuedLinks.some((c) => c.id === row.id));
    expect(matching.map((r) => r.status).sort()).toEqual(['pending', 'revoked']);
    const original = issuedLinks.find((c) => matching.some((row) => row.id === c.id && row.status === 'pending'))!;
    const attempts = await Promise.all([reset(original.id), reset(original.id)]);
    expect(attempts.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const replacement = extract(attempts.find((r) => r.statusCode === 200)!);
    expect(replacement.id).not.toBe(original.id);
    const readLink = () => api('invitations/' + replacement.id + '/link', undefined, 'tok-lead');
    const stored = await readLink();
    expect(stored.statusCode).toBe(200);
    expect(stored.json()).toEqual({ acceptUrl: replacement.acceptUrl });
    expect(stored.headers['cache-control']).toContain('no-store');
    expect(replacement).toMatchObject({ maxUses: 50, usedCount: 0, teamIds: [teamAlpha.id], roleCode: 'member' });
    const previewLink = async (url: string) =>
      (await api('invitations/preview?token=' + url.split('token=')[1], undefined, '')).json<{ status: string }>();
    expect((await previewLink(original.acceptUrl)).status).toBe('revoked');
    expect((await previewLink(replacement.acceptUrl)).status).toBe('pending');
    expect((await api('invitations/' + replacement.id + '/revoke', {}, 'tok-lead')).statusCode).toBe(200);
    expect((await previewLink(replacement.acceptUrl)).status).toBe('revoked');
    expect((await readLink()).statusCode).toBe(409);
    const linkToken = link.acceptUrl.split('token=')[1]!;
    expect((await api('invitations/accept', { token: linkToken, email: 'a@other.test' }, '')).statusCode).toBe(403);
    expect((await api('invitations/' + link.id + '/revoke', {}, 'tok-lead')).statusCode).toBe(200);
    expect((await api('invitations/accept', { token: linkToken, email: 'a@identity.test' }, '')).statusCode).toBe(409);
    const second = await api('invitations', { emails: [teamLead.email], roleCode: 'org_admin' }, 'tok-admin-b');
    expect(
      (await api('invitations/accept', { token: extract(second).acceptUrl.split('token=')[1] }, '')).statusCode,
    ).toBe(200);
    expect((await directoryRepo.findMemberByEmail(orgB.id, teamLead.email))?.externalSubject).toBe('sub-lead');
    expect((await api('me/scopes', undefined, 'tok-lead')).body).toContain(orgB.id);

    const soloInvite = extract(
      await api('invitations', { ...invite, teamIds: [teamId], emails: ['solo@identity.test'] }),
    );
    const multiInvite = extract(
      await api('invitations', { ...invite, teamIds: [teamId, teamAlpha.id], emails: ['multi@identity.test'] }),
    );
    expect((await api('teams/' + teamId + '/deactivate', {})).statusCode).toBe(200);
    expect((await api('invitations/accept', { token: soloInvite.acceptUrl.split('token=')[1] }, '')).statusCode).toBe(
      409,
    );
    const acceptedMulti = await api('invitations/accept', { token: multiInvite.acceptUrl.split('token=')[1] }, '');
    expect(acceptedMulti.statusCode, acceptedMulti.body).toBe(200);
    const multi = await directoryRepo.findMemberByEmail(orgA.id, 'multi@identity.test');
    expect((await directoryRepo.listTeamsForMember(orgA.id, multi!.id)).map((t) => t.id)).toEqual([teamAlpha.id]);
    const issueDirectoryToken = async (org: string, as: string, scope = 'directory.sync') => {
      const service = await api(
        'service-accounts',
        { scopeType: 'organization', scopeRefId: org, name: 'scim-' + scope },
        as,
      );
      expect(service.statusCode, service.body).toBe(201);
      const issued = await api(
        'service-accounts/' + service.json<{ serviceAccount: ServiceAccount }>().serviceAccount.id + '/tokens',
        { scopes: [scope], expiresInDays: 7 },
        as,
      );
      expect(issued.statusCode, issued.body).toBe(201);
      return issued.json<IssuedServiceAccountToken>().plaintextToken;
    };
    const disabledToken = await issueDirectoryToken(orgB.id, 'tok-admin-b');
    await directoryRepo.deactivateOrganization(orgB.id);
    const disabled = await host.backend.server.inject({
      url: '/api/identity/v1/about',
      headers: authHeaders('tok-admin-b'),
    });
    expect(disabled.statusCode).toBe(403);
    expect(disabled.body).toContain('identity.organization_inactive');
    // A suspension must not bypass offboarding or restore old grants after departure.
    expect((await api('members/' + bob.id + '/disable', {})).statusCode).toBe(200);
    expect((await api('members/' + bob.id + '/offboarding-preview')).json()).toMatchObject({ canOffboard: true });
    const manualDeactivateRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/members/${bob.id}/deactivate`,
      headers: authHeaders('tok-admin-a'),
      payload: { reason: 'manual_admin_offboarding' },
    });
    expect((await api('members/' + bob.id + '/enable', {})).statusCode).toBe(403);
    expect((await api('members', { email: bob.email, name: '重复' })).statusCode).toBe(409);
    expect((await api('invitations', { emails: [bob.email] })).statusCode).toBe(409);
    expect(
      (
        await api('members/' + bob.id + '/reactivate', {
          teamIds: [teamAlpha.id],
          roleCodes: ['member', 'merge_approver'],
        })
      ).statusCode,
    ).toBe(200);
    expect((await directoryRepo.getMemberById(orgA.id, bob.id))?.deactivatedAt).toBeNull();
    const activated = await api('members?q=' + encodeURIComponent(bob.email) + '&teamId=' + teamAlpha.id);
    expect(activated.body).toContain('merge_approver');
    expect(manualDeactivateRes.statusCode).toBe(200);
    expect(manualDeactivateRes.json<{ offboarding: MemberOffboardingResult }>().offboarding.triggeredBy).toBe('manual');
    // SCIM transport, RLS, organization-scope tokens, and the real lifecycle hooks.
    const scimToken = await issueDirectoryToken(orgA.id, 'tok-admin-a');
    const callScim = async (
      path: string,
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
      payload?: object,
      token = scimToken,
    ) => {
      const res = await host.backend.server.inject({
        url: '/scim/v2/' + path,
        method,
        headers: {
          ...(token ? authHeaders(token) : {}),
          ...(payload ? { 'content-type': 'application/scim+json' } : {}),
        },
        ...(payload ? { payload } : {}),
      });
      if (res.statusCode !== 204) expect(res.headers['content-type'], res.body).toContain('application/scim+json');
      return res;
    };
    for (const [token, status] of [
      ['', 401],
      [issued.plaintextToken, 401],
      [disabledToken, 403],
      [await issueDirectoryToken(orgA.id, 'tok-admin-a', 'work.view'), 403],
    ] as const) {
      const denied = await callScim('Users', 'GET', undefined, token);
      expect(denied.statusCode, denied.body).toBe(status);
      expect(denied.json()).toMatchObject({
        schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
        status: String(status),
      });
    }
    for (const path of ['ServiceProviderConfig', 'Schemas', 'ResourceTypes'])
      expect((await callScim(path)).statusCode).toBe(200);
    const scim = 'organization/scim';
    expect((await api(scim, undefined, 'tok-lead')).statusCode).toBe(403);
    expect((await api(scim, {}, 'tok-lead')).statusCode).toBe(403);
    expect((await api(scim)).json()).toMatchObject({ configured: false });
    const init = await api(scim, { defaultTtlDays: 120 });
    expect(init.statusCode, init.body).toBe(200);
    const key = init.json<{ plaintextToken: string }>().plaintextToken;
    expect(key).toMatch(/^fas_sat_/);
    const testKey = async (value: string) => (await callScim('Users', 'GET', undefined, value)).statusCode;
    expect(await testKey(key)).toBe(200);
    const state = await api(scim);
    expect(state.body).not.toContain(key);
    expect(state.json()).toMatchObject({ enabled: true, defaultTtlDays: 120, tokens: [{ status: 'active' }] });
    expect((await api(scim, {})).body).not.toContain('plaintextToken');
    expect((await api(scim, { enabled: false }, 'tok-admin-a', 'PATCH')).json()).toMatchObject({ enabled: false });
    expect(await testKey(key)).toBe(403);
    await api(scim, { enabled: true }, 'tok-admin-a', 'PATCH');
    expect(await testKey(key)).toBe(200);
    const refreshed = (await api(scim + '/tokens/refresh', {})).json<{
      plaintextToken: string;
      tokens: { id: string }[];
    }>();
    expect(await testKey(key)).toBe(401);
    expect(await testKey(refreshed.plaintextToken)).toBe(200);
    await api(scim + '/tokens/' + refreshed.tokens[0]!.id + '/revoke', {});
    expect(await testKey(refreshed.plaintextToken)).toBe(401);
    const last = (await api(scim + '/tokens/refresh', {})).json<{ plaintextToken: string }>().plaintextToken;
    expect((await api(scim, {}, 'tok-admin-a', 'DELETE')).json()).toMatchObject({ configured: false });
    expect(await testKey(last)).toBe(401);
    const newUser = { externalId: 'scim-001', userName: 'new@scim.test', displayName: 'SCIM One' };
    const created = await callScim('Users', 'POST', newUser);
    expect(created.statusCode, created.body).toBe(201);
    const uid = created.json<{ id: string }>().id;
    const userPath = 'Users/' + uid;
    expect((await callScim('Users/' + orgBAdmin.id)).statusCode).toBe(404);
    expect((await callScim('Users?filter=userName%20co%20%22a%22')).json()).toMatchObject({
      status: '400',
      scimType: 'invalidFilter',
    });
    expect((await callScim('Users?count=0')).json()).toMatchObject({ itemsPerPage: 0, Resources: [] });
    expect((await callScim(userPath, 'PATCH', { Operations: [{ op: 'replace', path: 'active' }] })).statusCode).toBe(
      400,
    );
    expect((await callScim(userPath)).json()).toMatchObject({ active: true, displayName: 'SCIM One' });
    expect((await callScim('Users', 'POST', newUser)).json()).toMatchObject({ status: '409', scimType: 'uniqueness' });
    const filter = (key: string, value: string) =>
      '?count=1&startIndex=1&filter=' + encodeURIComponent(key + ' eq "' + value + '"');
    for (const [key, value] of Object.entries(newUser).slice(0, 2))
      expect((await callScim('Users' + filter(key, value))).json()).toMatchObject({
        totalResults: 1,
        Resources: [{ id: uid }],
      });
    const patch = (path: string, value: unknown, op = 'replace') => ({ Operations: [{ op, path, value }] });
    expect(
      (
        await callScim(userPath, 'PATCH', {
          Operations: [{ op: 'replace', value: { displayName: 'SCIM Two', emails: [{ value: 'two@scim.test' }] } }],
        })
      ).json(),
    ).toMatchObject({ id: uid, displayName: 'SCIM Two', emails: [{ value: 'two@scim.test' }] });
    expect(
      (await callScim(userPath, 'PUT', { userName: 'three@scim.test', name: { formatted: 'Three' } })).json(),
    ).toMatchObject({ id: uid, displayName: 'Three' });
    for (const [path, value] of [
      ['emails[type eq "work"].value', 'work@scim.test'],
      ['emails[primary eq true].value', 'primary@scim.test'],
    ] as const) {
      expect((await callScim(userPath, 'PATCH', patch(path, value))).json()).toMatchObject({
        id: uid,
        emails: [{ value }],
      });
    }
    const members = [{ value: uid }];
    const scimGroup = await callScim('Groups', 'POST', { externalId: 'team-1', displayName: 'Directory', members });
    expect(scimGroup.statusCode, scimGroup.body).toBe(201);
    const gid = scimGroup.json<{ id: string }>().id;
    const groupPath = 'Groups/' + gid;
    const { createProactiveWorkRepository } = await import('@fasrun/plugin-orchestration-backend');
    const scimPresets = createProactiveWorkRepository(createDatabaseService(appPool, 'orchestration'));
    expect((await scimPresets.getPolicy(orgA.id, 'organization', orgA.id))?.mode).toBe('observe');
    const initialRules = await scimPresets.listRules(orgA.id, { teamId: gid });
    expect(initialRules).toHaveLength(5);
    expect(initialRules.filter((rule) => rule.enabled)).toHaveLength(4);
    const invalidPatch = await callScim(groupPath, 'PATCH', {
      Operations: [
        { op: 'replace', path: 'displayName', value: 'Discarded' },
        { op: 'add', path: 'members', value: [{ value: orgBAdmin.id }] },
      ],
    });
    expect(invalidPatch.statusCode, invalidPatch.body).toBe(400);
    expect((await callScim(groupPath)).json()).toMatchObject({ displayName: 'Directory', members });
    expect(
      (await callScim('Groups', 'POST', { displayName: 'Directory', externalId: 'team-1', members })).json(),
    ).toMatchObject({ id: gid });
    expect(await scimPresets.listRules(orgA.id, { teamId: gid })).toEqual(initialRules);
    expect((await callScim('Groups' + filter('externalId', 'team-1'))).json()).toMatchObject({
      totalResults: 1,
      Resources: [{ id: gid }],
    });
    expect((await callScim('Groups' + filter('displayName', 'Directory'))).json()).toMatchObject({
      totalResults: 1,
      Resources: [{ id: gid, members }],
    });
    expect(await rbacRepo.listActiveRoleAssignments(orgA.id, uid)).toMatchObject([
      { roleCode: 'member', scopeType: 'team', scopeRefId: gid },
    ]);
    expect((await callScim('Groups/' + teamAlpha.id, 'DELETE')).statusCode).toBe(403);
    expect(
      (await callScim(groupPath, 'PATCH', patch('members[value eq "' + uid + '"]', undefined, 'remove'))).json(),
    ).toMatchObject({ members: [] });
    expect(await rbacRepo.listActiveRoleAssignments(orgA.id, uid)).toHaveLength(0);
    expect((await callScim(groupPath, 'PATCH', patch('members', members, 'add'))).json()).toMatchObject({ members });
    expect((await callScim(groupPath, 'PUT', { displayName: 'New', members })).json()).toMatchObject({
      displayName: 'New',
    });
    const userOauth = memberOAuthStore(connectDb, orgA.id, uid);
    await userOauth.start('test');

    await userOauth.save({
      externalId: '142',
      externalUsername: 'alice',
      tokenExpiresAt: null,
      refreshExpiresAt: null,
      scopes: [],
      envelope: {
        secretKind: 'access_token',
        masterKeyId: 'v1',
        encryptedDek: 'test',
        dekIv: 'test',
        dekAuthTag: 'test',
        ciphertext: 'test',
        iv: 'a'.repeat(16),
        authTag: 'b'.repeat(24),
        keyFingerprint: 'test',
      },
    });
    expect(await userOauth.read()).toBeDefined();

    const ended = await callScim(userPath, 'PATCH', patch('active', 'false'));
    expect(ended.statusCode, ended.body).toBe(200);
    expect(ended.json()).toMatchObject({ active: false });
    expect(revokedSessionMemberIds).toContain(uid);
    expect(await directoryRepo.listTeamsForMember(orgA.id, uid)).toHaveLength(0);
    expect(await rbacRepo.listActiveRoleAssignments(orgA.id, uid)).toHaveLength(0);
    expect(await userOauth.read()).toBeUndefined();
    expect((await callScim(userPath, 'PATCH', patch('active', 'true'))).json()).toMatchObject({ active: true });
    expect((await callScim(groupPath, 'PATCH', patch('members', members))).json()).toMatchObject({ members });
    expect((await callScim(groupPath, 'DELETE')).statusCode).toBe(204);
    expect(await directoryRepo.listTeamsForMember(orgA.id, uid)).toHaveLength(0);
    expect((await callScim(userPath, 'DELETE')).statusCode).toBe(204);
    expect((await callScim(userPath)).json()).toMatchObject({ active: false });
    const slackRun = await saRepo.insertDirectorySyncRun({
      orgId: orgA.id,
      provider: 'slack',
      addedCount: 2,
      deactivatedCount: 1,
      pendingLinkCount: 0,
      status: 'completed',
      summary: { updatedCount: 3 },
      createdBy: orgAdmin.id,
    });
    // Audit times use the host clock, whereas sync runs use the PostgreSQL container clock.
    // Establish an explicit order even when those clocks differ.
    await ownerPool.query(
      `update identity.directory_sync_run set created_at =
        (select max(created_at) + interval '1 second' from governance.audit_event where org_id = $1)
        where org_id = $1 and id = $2`,
      [orgA.id, slackRun.id],
    );
    const firstLog = await api('organization/directory-sync/logs?source=all&pageSize=1');
    expect(firstLog.json()).toMatchObject({
      items: [{ source: 'slack', summary: { added: 2, deactivated: 1, updated: 3 } }],
    });
    expect((await api('organization/directory-sync/logs?source=slack&pageSize=1&page=2')).json()).toMatchObject({
      total: 1,
      items: [],
    });
    const filteredLogs = async (q: string, status = 'completed') =>
      (
        await api('organization/directory-sync/logs?pageSize=1&status=' + status + '&q=' + encodeURIComponent(q))
      ).json<unknown>();
    expect(await filteredLogs('停用成员')).toMatchObject({ items: [{ action: 'identity.scim_user_deleted' }] });
    expect(await filteredLogs(slackRun.id)).toMatchObject({ total: 1, items: [{ id: slackRun.id }] });
    expect(await filteredLogs('更新 3')).toMatchObject({ items: [{ id: slackRun.id }] });
    expect(await filteredLogs(slackRun.id, 'failed')).toMatchObject({ total: 0, items: [] });
    expect(await filteredLogs('%')).toMatchObject({ total: 0 });
    const logs = await api('organization/directory-sync/logs?source=scim&pageSize=2');
    expect(logs.statusCode, logs.body).toBe(200);
    expect(logs.json()).toMatchObject({
      items: [{ action: 'identity.scim_user_deleted' }, { action: 'identity.scim_group_deleted' }],
    });
    expect((await api('organization/directory-sync/logs', undefined, 'tok-lead')).statusCode).toBe(403);
    const store = createConnectStoreRepository(createDatabaseService(appPool, 'connect'));
    const initialized = await store.listIntegrations(orgB.id);
    expect(initialized.find((row) => row.provider === 'feishu')?.config).toMatchObject({
      appId: 'cli_heal',
      apiBaseUrl: 'https://open.larksuite.com',
      source: 'startup',
    });
    const slackStartup = initialized.find((row) => row.config.provider === 'slack')!;
    expect(slackStartup).toMatchObject({ provider: 'custom', config: { workspaceId: 'T123', source: 'startup' } });
    const [envelope] = await store.listEnvelopes(orgB.id, slackStartup.id);
    expect(envelope?.secretKind).toBe('access_token');
    expect(decryptSecretEnvelope(parseMasterKeyring(master), envelope!)).toBe('private-slack-startup');
    const startupEvents = (await audit.list!(orgB.id)).filter((e) => e.action === 'connect.startup_slack_bootstrapped');
    expect(startupEvents).toHaveLength(1);
    expect(JSON.stringify([startupEvents, initialized, envelope])).not.toContain('private-slack-startup');
    await store.disableIntegration(orgB.id, slackStartup.id, new Date());
    const restarted = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_PORT: '0',
        FASRUN_CONNECT_MASTER_KEY: master,
        FASRUN_DIRECTORY_ORG_ID: orgB.id,
        FASRUN_SLACK_BOT_TOKEN: 'replacement-slack-startup',
      },
      logger: silent,
      auth,
    });
    hosts.push(restarted);
    await restarted.backend.start();
    expect((await store.listIntegrations(orgB.id)).filter((row) => row.config.provider === 'slack')).toMatchObject([
      { id: slackStartup.id, healthStatus: 'disabled' },
    ]);
    const accountPath = 'organization/account-integrations/feishu';
    const payload = {
      appId: 'cli_test',
      appSecret: 'private-app-secret',
      verificationToken: 'secret-token',
      encryptKey: 'encrypt-secret',
      scope: ['oc_test'],
    };
    expect((await api(accountPath, payload, 'tok-lead', 'PUT')).statusCode).toBe(403);
    for (const key of ['verificationToken', 'encryptKey']) {
      const incomplete = await api(accountPath, { ...payload, [key]: '' }, 'tok-admin-a', 'PUT');
      expect(incomplete.statusCode).toBe(422);
      expect(incomplete.json<{ detail: string }>().detail).toContain('Verification Token 与 Encrypt Key');
    }
    const saved = await api(accountPath, payload, 'tok-admin-a', 'PUT');
    expect(saved.statusCode, saved.body).toBe(200);
    const integrationId = saved.json<{ integrationId: string }>().integrationId;
    expect(saved.json()).toMatchObject({
      hasAppSecret: true,
      hasVerificationToken: true,
      hasEncryptKey: true,
      scope: ['oc_test'],
    });
    const before = await store.listEnvelopes(orgA.id, integrationId);
    expect(before).toHaveLength(3);
    expect(
      decryptSecretEnvelope(
        parseMasterKeyring(master),
        before.find((e) => e.secretKind === 'app_secret')!,
      ),
    ).toBe(payload.appSecret);
    await api(accountPath, { appId: payload.appId, appSecret: '', scope: [] }, 'tok-admin-a', 'PUT');
    expect(await store.listEnvelopes(orgA.id, integrationId)).toEqual(before);
    const info = await api('organization/info');
    for (const secret of [payload.appSecret, payload.verificationToken, payload.encryptKey])
      expect(info.body + saved.body).not.toContain(secret);
    expect(info.json()).toMatchObject({ accountIntegrations: { feishu: { integrationId, scope: [] } } });
    const clearCallbacks = { appId: payload.appId, clearCallbackSecrets: true };
    expect(
      (await api(accountPath, { ...clearCallbacks, encryptKey: 'unexpected' }, 'tok-admin-a', 'PUT')).statusCode,
    ).toBe(422);
    const callbacksCleared = await api(accountPath, clearCallbacks, 'tok-admin-a', 'PUT');
    expect(callbacksCleared.statusCode, callbacksCleared.body).toBe(200);
    expect(callbacksCleared.json()).toMatchObject({
      integrationId,
      hasAppSecret: true,
      hasVerificationToken: false,
      hasEncryptKey: false,
    });
    expect(await store.listEnvelopes(orgA.id, integrationId)).toEqual(
      before.filter((e) => e.secretKind === 'app_secret'),
    );
    const catalog = (token: string) =>
      host.backend.server.inject({
        method: 'GET',
        url: '/internal/entry/v1/feishu/connections',
        headers: { 'x-fasrun-internal-token': token },
      });
    const discovery = () => catalog('i'.repeat(48));
    expect((await catalog('wrong')).statusCode).not.toBe(200);
    const mode = (connectionMode: string, extras = {}) =>
      api(accountPath, { appId: payload.appId, connectionMode, ...extras }, 'tok-admin-a', 'PUT');
    expect((await mode('webhook')).statusCode).toBe(422);
    expect((await mode('websocket', { verificationToken: 'unexpected' })).statusCode).toBe(422);
    expect((await mode('websocket')).json()).toMatchObject({ connectionMode: 'websocket', hasAppSecret: true });
    const discovered = await discovery();
    expect(discovered.json()).toEqual({
      items: [
        { orgId: orgA.id, integrationId, version: (await store.findIntegrationById(orgA.id, integrationId))!.version },
      ],
    });
    expect(discovered.body).not.toContain(payload.appSecret);
    expect((await api(accountPath + '/connection-status', undefined, 'tok-lead')).statusCode).toBe(403);
    expect((await api(accountPath + '/connection-status')).json()).toEqual({ state: 'unavailable' });
    expect((await mode('webhook', { verificationToken: 'paired', encryptKey: 'key' })).json()).toMatchObject({
      connectionMode: 'webhook',
    });
    expect((await discovery()).json()).toEqual({ items: [] });
    expect((await mode('websocket', { clearCallbackSecrets: true })).statusCode).toBe(200);
    const noGateway = await restarted.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/' + accountPath + '/verify',
      headers: authHeaders('tok-admin-a'),
      payload: {},
    });
    expect(noGateway.json<{ verifyError: string }>().verifyError).toContain('接入网关尚未配置');
    const messagePath = accountPath + '/test-message';
    expect((await api(messagePath, {}, 'tok-lead')).statusCode).toBe(403);
    expect((await api(messagePath, {})).json<{ detail: string }>().detail).toContain('当前账号尚未关联飞书');
    await directoryRepo.upsertExternalAccountLink({
      orgId: orgA.id,
      provider: 'feishu',
      externalUserId: 'ou_admin_test',
      memberId: orgAdmin.id,
      status: 'linked',
      createdBy: orgAdmin.id,
    });
    expect((await api(messagePath, { openId: 'ou_other' })).statusCode).toBe(422);
    const slackPath = 'organization/account-integrations/slack';
    const slackSaved = await api(slackPath, { accessToken: 'slack-private', workspaceId: 'T12' }, 'tok-admin-a', 'PUT');
    expect(slackSaved.body).not.toContain('slack-private');
    expect(slackSaved.json()).toMatchObject({ workspaceId: 'T12', hasAccessToken: true });
    const slackId = slackSaved.json<{ integrationId: string }>().integrationId;
    const fetchGateway = vi.spyOn(globalThis, 'fetch');
    try {
      fetchGateway.mockRejectedValueOnce(Error('private-network-info'));
      const unreachable = await api(accountPath + '/verify', {});
      expect(unreachable.json<{ verifyError: string }>().verifyError).toContain('接入网关不可达');
      expect(unreachable.body).not.toContain('private-network-info');
      fetchGateway.mockResolvedValueOnce(Response.json({ detail: 'private upstream error' }, { status: 422 }));
      const rejected = await api(accountPath + '/verify', {});
      expect(rejected.json()).toMatchObject({ healthStatus: 'degraded' });
      expect(rejected.json<{ verifyError: string }>().verifyError).toContain('凭据或权限');
      expect(rejected.body).not.toContain('private upstream error');
      expect((await api('organization/info')).body).not.toContain('verifyError');
      for (const [path, id] of [
        [accountPath, integrationId],
        [slackPath, slackId],
      ] as const) {
        fetchGateway.mockResolvedValueOnce(Response.json({ id, healthStatus: 'healthy' }));
        const checked = await api(path + '/verify', {});
        expect(checked.json()).toMatchObject({ integrationId: id, healthStatus: 'healthy', bound: true });
        expect((await store.findIntegrationById(orgA.id, id))?.healthStatus).toBe('healthy');
      }
      const toggle = (feishu: boolean) => api('organization', { accountProviders: { feishu } }, 'tok-admin-a', 'PATCH');
      expect((await toggle(false)).statusCode).toBe(200);
      expect((await api(messagePath, {})).statusCode).toBe(422);
      expect((await toggle(true)).statusCode).toBe(200);
      expect((await api('organization/info')).json()).toMatchObject({
        accountProviders: { feishu: true, slack: false },
      });
      for (let count = 0; count < 4; count++) {
        fetchGateway.mockResolvedValueOnce(Response.json({ messageId: 'om_test' }));
        const sent = await api(messagePath, {});
        expect(sent.statusCode, sent.body).toBe(200);
        expect(sent.json()).toEqual({ sent: true });
      }
      const [endpoint, options] = fetchGateway.mock.calls.at(-1)!;
      expect((endpoint as URL).pathname).toContain('/feishu/send-card');
      const sentMessage = JSON.parse(options?.body as string) as { card: { footerNote: string } };
      expect(sentMessage.card.footerNote).toContain(orgA.name + ' · ');
      expect(sentMessage).toMatchObject({
        orgId: orgA.id,
        integrationId,
        receiveIdType: 'open_id',
        receiveId: 'ou_admin_test',
        card: {
          subtitle: orgA.name,
          body: { items: [{ actionUrl: 'https://portal.example.test/admin/accounts' }] },
        },
      });
      const count = fetchGateway.mock.calls.length;
      expect((await api(messagePath, {})).statusCode).toBe(429);
      expect(fetchGateway).toHaveBeenCalledTimes(count);
    } finally {
      fetchGateway.mockRestore();
    }
    expect((await api(slackPath, {}, 'tok-admin-a', 'DELETE')).statusCode).toBe(200);

    expect((await api(accountPath, {}, 'tok-admin-a', 'DELETE')).statusCode).toBe(200);
    expect((await store.findIntegrationById(orgA.id, integrationId))?.healthStatus).toBe('disabled');
    expect((await api('organization/info')).json()).toMatchObject({ accountProviders: {} });

    expect((await audit.list!(orgA.id)).map((e) => e.action)).toEqual(
      expect.arrayContaining([
        'identity.scim_user_created',
        'identity.scim_user_updated',
        'identity.scim_user_deleted',
        'identity.scim_group_deleted',
      ]),
    );
  });
});
