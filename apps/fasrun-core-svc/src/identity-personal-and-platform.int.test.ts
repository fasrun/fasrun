import { outgoingMail } from './outgoing-mail.js';
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { platformMember } from './platform-fixture.js';
// Real PostgreSQL RLS + CoreHost integration tests for B19 personal settings (<= 90-day PAT + logout) and platform-level organization provisioning & settings (SF-8 T003, D-3, R-identity-008, R-identity-009, TC-PRF-003, TC-PLT-001).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
  hashPersonalAccessToken,
} from '@fasrun/plugin-identity-backend';
import type {
  IssuedPersonalAccessToken,
  LogoutResponse,
  Member,
  MemberConnectionsResponse,
  MemberPermissionsResponse,
  MemberPreference,
  MemberProfileResponse,
  PersonalAccessToken,
  PlatformBackupHealthReport,
  PlatformOrganizationSummary,
  PlatformReleaseRecord,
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

describe('Personal Settings, <= 90-Day PAT, Logout & Platform Admin Isolation (TC-PRF-003, TC-PLT-001)', () => {
  it('TC-PRF-003 TC-PLT-001 verifies B19 four tabs, PAT <= 90d & hash storage, logout isolation, platform org provisioning, retention floor, staging gate, backup alert, and role isolation with real PostgreSQL', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);
    const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
    pools.push(ownerPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const rbacRepo = createRbacRepository(identityDb);
    const authz = createAuthzService({
      repository: rbacRepo,
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    // Seed platform org + tenant org A + members with distinct roles
    await directoryRepo.createOrganization({
      id: PLATFORM_ORG_ID,
      name: 'Fasrun Platform',
      slug: 'fasrun-platform',
      createdBy: 'sys',
    });
    const orgA = await directoryRepo.createOrganization({
      name: '星河科技',
      slug: 'xinghe-t003',
      maxPatDays: 90,
      createdBy: 'sys',
    });
    const teamA = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '核心平台组',
      slug: 'core-t003',
      createdBy: 'sys',
    });

    const devMember = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林开发',
      email: 'dev@xinghe.test',
      source: 'idp',
      externalSubject: 'kc-dev',
      createdBy: 'sys',
    });
    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '王组织管',
      email: 'orgadmin@xinghe.test',
      source: 'idp',
      externalSubject: 'kc-orgadmin',
      createdBy: 'sys',
    });
    const operatorMember = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '赵运维',
      email: 'ops@xinghe.test',
      source: 'idp',
      externalSubject: 'kc-ops',
      createdBy: 'sys',
    });
    const purePlatformAdmin = await platformMember(identityDb);

    await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamA.id, memberId: devMember.id, createdBy: 'sys' });

    await authz.assignRole({
      orgId: orgA.id,
      memberId: devMember.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: teamA.id,
      actorId: 'sys',
      requestId: 'seed-1',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'seed-2',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: operatorMember.id,
      roleCode: 'operator',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'seed-3',
    });

    const sessionTokens = new Map<string, { orgId: string; memberId: string }>([
      ['sess-dev-browser', { orgId: orgA.id, memberId: devMember.id }],
      ['sess-org-admin', { orgId: orgA.id, memberId: orgAdmin.id }],
      ['sess-operator', { orgId: orgA.id, memberId: operatorMember.id }],
      ['sess-platform-admin', { orgId: purePlatformAdmin.orgId, memberId: purePlatformAdmin.id }],
    ]);

    const baseAuthProvider = createIdentityAuthProvider({ authzService: authz });
    const auth: AuthService = {
      authenticate: (credential) => {
        const entry = sessionTokens.get(credential);
        if (!entry) throw new Error('invalid session token');
        return Promise.resolve({
          principalId: entry.memberId,
          memberId: entry.memberId,
          orgId: entry.orgId,
          kind: 'member',
        });
      },
      authorize: (input) => baseAuthProvider.authorize!(input),
    };

    const oldKey = randomBytes(32).toString('base64');
    const host = createCoreHost({
      env: {
        FASRUN_MAIL_MASTER_KEY: oldKey,
        FASRUN_PORTAL_BASE_URL: 'https://portal.example.test',
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_PORT: '0',
        FASRUN_CORE_GITHUB_CLIENT_ID: 'test-app',
      },
      githubDeviceFetch: (url, init) => {
        if (url === 'https://github.com/login/device/code')
          return Promise.resolve(
            Response.json({
              device_code: 'server-only',
              user_code: 'mock-code',
              expires_in: 900,
              interval: 0.001,
            }),
          );
        if (
          url === 'https://github.com/login/oauth/access_token' &&
          init?.body instanceof URLSearchParams &&
          init.body.get('device_code') === 'server-only'
        )
          return Promise.resolve(Response.json({ access_token: 'mock-only' }));
        if (
          url === 'https://api.github.com/user' &&
          new Headers(init?.headers).get('authorization') === 'Bearer mock-only'
        )
          return Promise.resolve(Response.json({ id: 12345, login: 'test-developer' }));
        throw Error('Unexpected GitHub request');
      },
      logger: silent,
      auth,
    });
    hosts.push(host);
    await host.backend.start();

    const authHeaders = (token: string) => ({ authorization: `Bearer ${token}` });

    // Seed a machine owned by devMember & an authorized MCP client
    const seededNode = await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgA.id,
      declaration: {
        name: 'dev-macbook',
        ownerMemberId: devMember.id,
        teamIds: [teamA.id],
        nodeVersion: '0.5.0',
        executors: [{ executor: 'claude-code', version: '1.0.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription'],
        labels: { os: 'macos' },
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: '11:22:33:44:55:66',
      },
      status: 'online',
      createdBy: devMember.id,
    });
    await host.personalSettingsService.recordAuthorizedClient({
      orgId: orgA.id,
      memberId: devMember.id,
      clientId: 'claude-desktop-mcp',
      clientName: 'Claude Desktop MCP',
      scopes: ['work.view'],
      actorId: devMember.id,
    });

    // =========================================================================
    // Part 1: TC-PRF-003 (R-identity-008.S1 & S2) — B19 four tabs, <= 90d PAT, logout isolation
    // =========================================================================
    const checks = vi.spyOn(host.personalSettingsService, 'isSessionRevoked');
    const profileRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/me/profile',
      headers: authHeaders('sess-dev-browser'),
    });
    expect(profileRes.statusCode).toBe(200);
    expect(checks).toHaveBeenCalledTimes(1);
    const profile = profileRes.json<MemberProfileResponse>();
    expect(profile.readOnly).toBe(true);
    expect(profile.member.email).toBe('dev@xinghe.test');
    expect(profile.machines).toHaveLength(1);

    const permRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/identity/v1/me/permissions?teamId=${teamA.id}`,
      headers: authHeaders('sess-dev-browser'),
    });
    expect(permRes.statusCode).toBe(200);
    expect(checks).toHaveBeenCalledTimes(2);
    checks.mockRestore();
    expect(permRes.json<MemberPermissionsResponse>().rolesByScope[0]?.roles).toContain('member');

    const prefs = async (payload?: object) =>
      (
        await host.backend.server.inject({
          method: payload ? 'PUT' : 'GET',
          url: '/api/identity/v1/me/preferences',
          headers: authHeaders('sess-dev-browser'),
          ...(payload ? { payload } : {}),
        })
      ).json<{ preferences: MemberPreference }>().preferences;
    const zone = async (timezone: string) =>
      expect(
        (
          await host.backend.server.inject({
            method: 'PATCH',
            url: '/api/identity/v1/organization',
            headers: authHeaders('sess-org-admin'),
            payload: { timezone },
          })
        ).statusCode,
      ).toBe(200);
    expect((await prefs()).navigateOnNotificationClick).toBe(true);
    expect((await prefs({ navigateOnNotificationClick: false })).navigateOnNotificationClick).toBe(false);
    await prefs({ theme: 'dark' });
    await zone('Asia/Tokyo');
    expect(await prefs()).toMatchObject({ timezone: 'Asia/Tokyo', timezoneSource: 'organization' });
    await prefs({ timezone: 'UTC' });
    await zone('Asia/Taipei');
    expect(await prefs()).toMatchObject({ timezone: 'UTC', timezoneSource: 'personal' });
    await prefs({ timezone: null });
    await zone('Asia/Shanghai');
    expect(await prefs()).toMatchObject({ timezone: 'Asia/Shanghai', timezoneSource: 'organization' });
    const prefPutRes = await host.backend.server.inject({
      method: 'PUT',
      url: '/api/identity/v1/me/preferences',
      headers: authHeaders('sess-dev-browser'),
      payload: { theme: 'dark', timezone: 'Asia/Tokyo', defaultTeamId: teamA.id },
    });
    expect(prefPutRes.statusCode).toBe(200);
    expect(prefPutRes.json<{ preferences: MemberPreference }>().preferences.theme).toBe('dark');

    const onboarding = {
      welcomedAt: new Date().toISOString(),
      dismissed: true,
      skippedStepIds: ['member.local'],
      completedStepIds: ['member.mine'],
    };
    const mail = {
      locale: 'zh-TW',
      frequency: 'daily',
      quietStart: '22:00',
      quietEnd: '07:30',
      timezone: 'Asia/Taipei',
      urgentBypass: true,
    };
    for (const payload of [{ onboarding }, { mail }]) {
      expect(
        (
          await host.backend.server.inject({
            method: 'PUT',
            url: '/api/identity/v1/me/preferences',
            headers: authHeaders('sess-dev-browser'),
            payload,
          })
        ).statusCode,
      ).toBe(200);
    }
    expect(
      (
        await host.backend.server.inject({
          url: '/api/identity/v1/me/preferences',
          headers: authHeaders('sess-dev-browser'),
        })
      ).json(),
    ).toMatchObject({
      preferences: {
        onboarding,
        mail: { ...mail, timezone: 'Asia/Tokyo' },
        theme: 'dark',
        navigateOnNotificationClick: false,
      },
    });
    expect((await prefs({ navigateOnNotificationClick: true })).navigateOnNotificationClick).toBe(true);
    // 120-day PAT rejected with 422 identity.pat_ttl_exceeded
    const pat120Res = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/me/tokens',
      headers: authHeaders('sess-dev-browser'),
      payload: { name: 'too-long-120d', scopes: ['work.view'], expiresInDays: 120 },
    });
    expect(pat120Res.statusCode).toBe(422);
    expect(pat120Res.json<{ code: string }>().code).toBe('identity.pat_ttl_exceeded');

    // 30-day PAT created: plaintext + CLI usage returned once, DB stores SHA-256 hash only
    const pat30Res = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/me/tokens',
      headers: authHeaders('sess-dev-browser'),
      payload: { name: 'dev-cli-30d', scopes: ['work.view', 'work.create'], expiresInDays: 30 },
    });
    expect(pat30Res.statusCode).toBe(201);
    const issuedPat = pat30Res.json<IssuedPersonalAccessToken>();
    expect(issuedPat.plaintextToken.startsWith(`fas_pat_${orgA.id}_`)).toBe(true);
    expect(issuedPat.cliUsage.endpointEnv).toContain('FASRUN_ENDPOINT=');
    expect(issuedPat.cliUsage.apiKeyEnv).toContain('FASRUN_API_KEY=');
    expect(issuedPat.cliUsage.recommendedLoginHint).toContain('fasrun login');

    const rawPatRows = await ownerPool.query<{ token_hash: string }>(
      'SELECT token_hash FROM identity.personal_access_token WHERE id = $1',
      [issuedPat.token.id],
    );
    expect(rawPatRows.rows[0]?.token_hash).toBe(hashPersonalAccessToken(issuedPat.plaintextToken));
    expect(rawPatRows.rows[0]?.token_hash).not.toBe(issuedPat.plaintextToken);

    // Subsequent list never returns plaintext or hash
    const listPatRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/me/tokens',
      headers: authHeaders('sess-dev-browser'),
    });
    expect(listPatRes.statusCode).toBe(200);
    const listedPats = listPatRes.json<{ items: PersonalAccessToken[] }>().items;
    expect(listedPats).toHaveLength(1);
    expect(JSON.stringify(listedPats)).not.toContain(issuedPat.plaintextToken);

    const github = (action: string, payload: Record<string, unknown>, session = 'sess-dev-browser') =>
      host.backend.server.inject({
        method: 'POST',
        url: '/api/identity/v1/me/github/' + action,
        headers: authHeaders(session),
        payload,
      });
    const start = await github('start', {});
    expect(start.statusCode).toBe(200);
    expect(start.body).not.toContain('server-only');
    const challenge = { id: start.json<{ id: string }>().id };
    expect((await github('verify', challenge, 'sess-org-admin')).statusCode).toBe(410);
    expect((await github('verify', challenge)).json()).toEqual({ linked: true });
    expect((await github('verify', challenge)).statusCode).toBe(410);
    const links = async () =>
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/me/connections',
          headers: authHeaders('sess-dev-browser'),
        })
      ).json<MemberConnectionsResponse>().externalLinks;
    const link = (await links()).find((l) => l.provider === 'github')!;
    expect(link).toMatchObject({ externalUsername: 'test-developer', issuesEnabled: true });
    const change = { linkId: link.id, enabled: false, repository: 'team/orders' };
    expect((await github('issues', change, 'sess-org-admin')).statusCode).toBe(404);
    expect((await github('issues', { ...change, repository: 'invalid' })).statusCode).toBe(422);
    expect((await github('issues', change)).statusCode).toBe(204);
    expect(await links()).toContainEqual(
      expect.objectContaining({ issuesEnabled: false, issuesRepository: 'team/orders' }),
    );
    expect((await github('unlink', { linkId: link.id }, 'sess-org-admin')).statusCode).toBe(404);
    expect((await github('unlink', { linkId: link.id })).statusCode).toBe(204);
    expect((await links()).some((l) => l.id === link.id)).toBe(false);

    // Logout terminates ONLY browser session -> old session gets 401 while PAT & authorized client remain active (200)
    const logoutRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/auth/logout',
      headers: authHeaders('sess-dev-browser'),
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.json<LogoutResponse>().patUnaffected).toBe(true);

    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/me/profile',
          headers: authHeaders('sess-dev-browser'),
        })
      ).statusCode,
    ).toBe(401);

    for (const roleCode of ['platform_admin', 'platform_auditor', 'org_admin']) {
      const denied = await host.backend.server.inject({
        method: 'POST',
        url: '/api/identity/v1/roles/assign',
        headers: authHeaders('sess-org-admin'),
        payload: {
          memberId: orgAdmin.id,
          roleCode,
          scopeType: roleCode === 'org_admin' ? 'organization' : 'platform',
          scopeRefId: PLATFORM_ORG_ID,
        },
      });
      expect(denied.statusCode).toBe(403);
    }
    expect(
      (await audit.list!(orgA.id)).filter(
        (e) => e.action === 'identity.role_assignment_denied_platform_escalation' && e.actorId === orgAdmin.id,
      ),
    ).toHaveLength(3);
    const reviewer = await directoryRepo.createMember({
      orgId: PLATFORM_ORG_ID,
      name: 'Platform reviewer',
      email: 'reviewer@platform.test',
      createdBy: 'sys',
    });
    const assignment = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/roles/assign',
      headers: authHeaders('sess-platform-admin'),
      payload: {
        memberId: reviewer.id,
        roleCode: 'platform_auditor',
        scopeType: 'platform',
        scopeRefId: PLATFORM_ORG_ID,
      },
    });
    expect(assignment.statusCode).toBe(201);
    const platformRoles = '/api/identity/v1/platform/roles';
    const headers = authHeaders('sess-platform-admin');
    const list = await host.backend.server.inject({ method: 'GET', url: platformRoles, headers });
    expect(list.statusCode, list.body).toBe(200);
    const administrator = list
      .json<{ items: { id: string; roleCode: string }[] }>()
      .items.find((row: { roleCode: string }) => row.roleCode === 'platform_admin')!;
    const clash = await host.backend.server.inject({
      method: 'POST',
      url: platformRoles + '/assign',
      headers,
      payload: { memberId: reviewer.id, roleCode: 'platform_admin' },
    });
    expect(clash.statusCode, clash.body).toBe(409);
    const last = await host.backend.server.inject({
      method: 'POST',
      url: platformRoles + '/' + administrator.id + '/revoke',
      headers,
      payload: {},
    });
    expect(last.statusCode, last.body).toBe(409);
    const platformInvite = '/api/identity/v1/platform/members/invite';
    const publisherUrl = '/api/governance/v1/platform/trusted-publishers';
    for (const roleCode of ['operator', 'platform_auditor'] as const) {
      const email = roleCode + '@invitations.test';
      const invited = await host.backend.server.inject({
        method: 'POST',
        url: platformInvite,
        headers,
        payload: { name: '平台人员', email, roleCode },
      });
      expect(invited.statusCode, invited.body).toBe(201);
      const { member, acceptUrl } = invited.json<{ member: { id: string }; acceptUrl: string }>();
      const pending = await host.backend.server.inject({ url: platformRoles, headers });
      expect(pending.json<{ invitations: unknown[] }>().invitations).toMatchObject([
        { roleCode, email, status: 'pending' },
      ]);
      expect(pending.body).not.toContain('token');
      expect(
        pending
          .json<{ items: { memberId: string }[] }>()
          .items.some((r: { memberId: string }) => r.memberId === member.id),
      ).toBe(false);
      const accept = () =>
        host.backend.server.inject({
          method: 'POST',
          url: '/api/identity/v1/invitations/accept',
          payload: { token: acceptUrl.split('token=')[1] },
        });
      const accepted = await accept();
      expect(accepted.statusCode, accepted.body).toBe(200);
      expect((await accept()).statusCode).toBe(409);
      const assigned = await host.backend.server.inject({ url: platformRoles, headers });
      expect(assigned.json<{ items: unknown[] }>().items).toContainEqual(
        expect.objectContaining({ roleCode, memberId: member.id, scopeType: 'platform', scopeRefId: PLATFORM_ORG_ID }),
      );
      sessionTokens.set(roleCode, { orgId: PLATFORM_ORG_ID, memberId: member.id });
      for (const url of [platformRoles, publisherUrl])
        expect((await host.backend.server.inject({ url, headers: authHeaders(roleCode) })).statusCode).toBe(403);
    }
    const inviteConflict = await host.backend.server.inject({
      method: 'POST',
      url: platformInvite,
      headers,
      payload: { name: '审计员', email: reviewer.email, roleCode: 'platform_admin' },
    });
    expect(inviteConflict.statusCode).toBe(409);
    const extra = await host.backend.server.inject({
      method: 'POST',
      url: platformRoles + '/assign',
      headers,
      payload: { memberId: purePlatformAdmin.id, roleCode: 'operator' },
    });
    const { assignment: operator } = extra.json<{ assignment: { id: string; roleCode: string } }>();
    expect(operator.roleCode).toBe('operator');
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: platformRoles + '/' + operator.id + '/revoke',
          headers,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);
    const publisher = { publisher: '@platform-test', signingKeyRef: 'kms://plugin-signing', notes: 'partner' };
    for (const url of [platformInvite, publisherUrl])
      expect(
        (
          await host.backend.server.inject({
            method: 'POST',
            url,
            headers: authHeaders('sess-org-admin'),
            payload: publisher,
          })
        ).statusCode,
      ).toBe(403);
    const registration = await host.backend.server.inject({
      method: 'POST',
      url: publisherUrl,
      headers,
      payload: publisher,
    });
    expect(registration.statusCode, registration.body).toBe(201);
    expect(
      (await host.backend.server.inject({ url: publisherUrl, headers })).json<{ items: unknown[] }>().items,
    ).toContainEqual(expect.objectContaining(publisher));
    const crossOrgPat = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/me/connections',
      headers: { ...authHeaders(issuedPat.plaintextToken), 'x-fasrun-org-id': PLATFORM_ORG_ID },
    });
    expect(crossOrgPat.statusCode).toBe(403);
    expect(crossOrgPat.body).toContain('identity.credential_org_bound');
    const patAccessRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/me/connections',
      headers: authHeaders(issuedPat.plaintextToken),
    });
    expect(patAccessRes.statusCode).toBe(200);
    const connections = patAccessRes.json<MemberConnectionsResponse>();
    expect(connections.authorizedClients.some((c) => c.clientId === 'claude-desktop-mcp' && c.revokedAt === null)).toBe(
      true,
    );

    // Revoking PAT invalidates it immediately
    const revokePatRes = await host.backend.server.inject({
      method: 'DELETE',
      url: `/api/identity/v1/me/tokens/${issuedPat.token.id}`,
      headers: authHeaders(issuedPat.plaintextToken),
    });
    expect(revokePatRes.statusCode).toBe(200);
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/me/profile',
          headers: authHeaders(issuedPat.plaintextToken),
        })
      ).statusCode,
    ).toBe(401);

    // =========================================================================
    // Part 2: TC-PLT-001 (R-identity-009.S1 & S2) — Platform admin APIs & strict role isolation
    // =========================================================================
    // Provision new organization -> creates org + first org_admin + initial org budget cap + platform audit
    const provRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/platform/organizations',
      headers: authHeaders('sess-platform-admin'),
      payload: {
        name: '极光研发',
        slug: 'aurora-rd',
        firstAdminName: '陈极光',
        firstAdminEmail: 'admin@aurora.test',
        initialMonthlyBudgetUsd: 800,
        maxPatDays: 45,
      },
    });
    expect(provRes.statusCode).toBe(201);
    const provBody = provRes.json<{ organization: PlatformOrganizationSummary; firstAdmin: Member }>();
    const firstInvite = provRes.json<{ invitations: { items: { acceptUrl: string }[] } }>().invitations.items[0]!;
    expect(firstInvite.acceptUrl).toMatch(/^\/invite\/accept\?token=/);
    const tenants = '/api/identity/v1/platform/organizations';
    const ledger = await host.backend.server.inject({ url: tenants, headers });
    expect(ledger.body).not.toContain('admin@aurora.test');
    expect(ledger.json<{ items: PlatformOrganizationSummary[] }>().items).toContainEqual(
      expect.objectContaining({
        orgId: provBody.organization.orgId,
        metrics: { teamCount: 1, activeMemberCount: 1, onlineNodeCount: 0 },
      }),
    );
    const resend = await host.backend.server.inject({
      method: 'POST',
      url: tenants + '/' + provBody.organization.orgId + '/resend-admin-invite',
      headers,
      payload: {},
    });
    expect(resend.statusCode, resend.body).toBe(200);
    const newLink = resend.json<{ invitations: { items: { acceptUrl: string }[] } }>().invitations.items[0]!.acceptUrl;
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: '/api/identity/v1/invitations/accept',
          payload: { token: firstInvite.acceptUrl.split('token=')[1] },
        })
      ).statusCode,
    ).toBe(409);
    const actions = (await audit.list!(PLATFORM_ORG_ID, 100)).map((e) => e.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'identity.platform_member_invited',
        'identity.platform_role_assigned',
        'identity.platform_role_revoked',
        'platform.organization_admin_invite_resent',
        'governance.platform.trusted_publisher_registered',
      ]),
    );
    const confirmFirst = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/invitations/accept',
      payload: { token: newLink.split('token=')[1] },
    });
    expect(confirmFirst.statusCode, confirmFirst.body).toBe(200);
    expect(confirmFirst.json()).toMatchObject({ orgId: provBody.organization.orgId, memberId: provBody.firstAdmin.id });
    expect(provBody.organization.slug).toBe('aurora-rd');
    expect(provBody.firstAdmin.email).toBe('admin@aurora.test');

    // Verify initial org budget cap was created in governance
    const newOrgBudgets = await host.governanceBudgetService.listBudgetUsageSummaries(provBody.organization.orgId);
    expect(newOrgBudgets.some((b) => b.policy.scopeType === 'organization' && b.policy.monthlyLimit === 800)).toBe(
      true,
    );

    // Bootstrap tenants exist in the directory without a platform registry entry.
    const platformRoot = '/api/identity/v1/platform/organizations/';
    const quota = await host.backend.server.inject({
      method: 'PATCH',
      url: platformRoot + orgA.id,
      headers,
      payload: { maxPatDays: 60, initialMonthlyBudgetUsd: 900 },
    });
    expect(quota.statusCode, quota.body).toBe(200);
    expect(quota.json()).toMatchObject({
      organization: { orgId: orgA.id, maxPatDays: 60, initialMonthlyBudgetUsd: 900 },
    });
    expect(
      (await host.governanceBudgetService.listBudgetUsageSummaries(orgA.id)).some((b) => b.policy.monthlyLimit === 900),
    ).toBe(true);
    const archived = await directoryRepo.createOrganization({
      name: '初装团队',
      slug: 'legacy-team',
      createdBy: 'sys',
    });
    await directoryRepo.deactivateOrganization(archived.id);
    const restored = await host.backend.server.inject({
      method: 'POST',
      url: platformRoot + archived.id + '/reactivate',
      headers,
      payload: {},
    });
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json()).toMatchObject({ organization: { orgId: archived.id, status: 'active' } });
    const orgUrl = '/api/identity/v1/platform/organizations/' + provBody.organization.orgId;
    const edit = await host.backend.server.inject({
      method: 'PATCH',
      url: orgUrl,
      headers,
      payload: { name: '新组织', initialMonthlyBudgetUsd: 700, maxPatDays: 30 },
    });
    expect(edit.statusCode, edit.body).toBe(200);
    expect(edit.json<{ organization: PlatformOrganizationSummary }>().organization).toMatchObject({
      maxPatDays: 30,
      name: '新组织',
    });
    expect(
      (await host.governanceBudgetService.listBudgetUsageSummaries(provBody.organization.orgId)).some(
        (b) => b.policy.monthlyLimit === 700,
      ),
    ).toBe(true);
    for (const action of ['deactivate', 'reactivate']) {
      const res = await host.backend.server.inject({
        method: 'POST',
        url: orgUrl + '/' + action,
        headers,
        payload: {},
      });
      expect(res.statusCode, res.body).toBe(200);
    }
    // Reject logs retention = 3 days (< 7d minimum) with 422
    const settingsUrl = '/api/identity/v1/platform/settings';
    const platformHeaders = authHeaders('sess-platform-admin');
    const password = randomBytes(20).toString('base64');
    const savedMail = await host.backend.server.inject({
      method: 'PUT',
      url: settingsUrl,
      headers: platformHeaders,
      payload: { notificationChannels: { emailSmtpPassword: password, emailHttpSecret: password } },
    });
    expect(savedMail.json()).toMatchObject({
      settings: { notificationChannels: { emailSmtpPasswordConfigured: true, emailHttpSecretConfigured: true } },
    });
    expect(savedMail.body).not.toContain(password);
    expect(
      JSON.stringify(
        (await ownerPool.query("select * from identity.platform_setting where setting_key='platform_settings'")).rows,
      ),
    ).not.toContain(password);
    const probe = () =>
      host.backend.server.inject({
        method: 'POST',
        url: settingsUrl + '/notifications/test',
        headers: platformHeaders,
        payload: { channel: 'email', recipientEmail: 'test@example.com' },
      });
    expect((await probe()).statusCode).toBe(422);
    const unsubscribe: string[] = [];
    const subjects: string[] = [];
    const mailBodies: string[] = [];
    const verifyDestination = async (html: string, path: string) => {
      const target = new URL(/href="([^"]+)"/.exec(html)![1]!);
      expect(target.pathname).toBe('/api/entry/v1/mail/open');
      const response = await host.backend.server.inject({ method: 'GET', url: target.pathname + target.search });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ path });
    };
    const senders: string[] = [];
    let sent = false;
    const smtp = createServer((socket) => {
      socket.write('220 ready\r\n');
      let data = false;
      let encodedHtml: string | undefined;
      createInterface({ input: socket })
        .on('error', () => undefined)
        .on('line', (line) => {
          const subject = /^Subject: =\?UTF-8\?B\?(.+)\?=$/.exec(line)?.[1];
          if (subject) subjects.push(Buffer.from(subject, 'base64').toString());
          if (line.startsWith('MAIL FROM:')) senders.push(line);
          if (line.startsWith('List-Unsubscribe: <')) unsubscribe.push(line.slice('List-Unsubscribe: <'.length, -1));
          if (line === 'QUIT') {
            socket.end('221 bye\r\n');
            return;
          }
          if (data && line !== '.') {
            if (line.startsWith('Content-Type: text/html')) encodedHtml = '';
            else if (encodedHtml !== undefined && line.startsWith('--')) {
              mailBodies.push(Buffer.from(encodedHtml, 'base64').toString());
              encodedHtml = undefined;
            } else if (encodedHtml !== undefined && !line.startsWith('Content-Transfer-Encoding:')) encodedHtml += line;
            return;
          }
          if (data) sent = true;
          data = line === 'DATA';
          socket.write(data ? '354 data\r\n' : '250 ok\r\n');
        });
    });
    smtp.listen(0, '127.0.0.1');
    await once(smtp, 'listening');
    try {
      const configured = await host.backend.server.inject({
        method: 'PUT',
        url: settingsUrl,
        headers: platformHeaders,
        payload: {
          notificationChannels: {
            emailEnabled: true,
            emailSmtpHost: '127.0.0.1',
            emailSmtpPort: (smtp.address() as { port: number }).port,
            emailSmtpSecurity: 'none',
            emailFromAddress: 'mail@example.com',
          },
        },
      });
      expect(configured.statusCode).toBe(200);
      expect((await probe()).statusCode).toBe(200);
      expect(sent).toBe(true);
      const platformMail = mailBodies.at(-1)!;
      expect(platformMail).toContain('SMTP · 匿名中继');
      expect(platformMail).not.toMatch(/所属组织|共 1|数量/);
      await verifyDestination(platformMail, '/admin/platform/settings');
      const receipt = await host.backend.server.inject({ url: settingsUrl, headers: platformHeaders });
      expect(receipt.json()).toMatchObject({
        settings: {
          notificationChannels: {
            lastTestStatus: 'ok',
            lastTestRecipient: 'test@example.com',
            emailSmtpPasswordConfigured: false,
            emailHttpSecretConfigured: true,
          },
        },
      });
      const url = '/api/identity/v1/organization/mail-service';
      const testMail = () =>
        host.backend.server.inject({
          method: 'POST',
          url: url + '/test',
          headers: authHeaders('sess-org-admin'),
          payload: { recipient: 'user@example.com' },
        });
      sent = false;
      const unavailable = await testMail();
      expect(unavailable.statusCode).toBe(400);
      expect(unavailable.body).toContain('当前组织尚未配置发信服务');
      expect(sent).toBe(false);
      const saveSmtp = (config: object, credentials: object = {}) =>
        host.backend.server.inject({
          method: 'PUT',
          url,
          headers: authHeaders('sess-org-admin'),
          payload: {
            mailConfig: {
              provider: 'smtp',
              smtpHost: '127.0.0.1',
              smtpPort: (smtp.address() as { port: number }).port,
              fromAddress: 'org@example.com',
              ...config,
            },
            ...credentials,
          },
        });
      const relay = { smtpSecurity: 'none' };
      const password = { smtpPassword: 'test-only' };
      for (const response of [await saveSmtp({ ...relay, smtpUser: 'user' }), await saveSmtp(relay, password)]) {
        expect(response.statusCode).toBe(400);
        expect(response.body).toContain('无加密（匿名中继）模式不支持配置用户名或密码');
      }
      const noUser = await saveSmtp({ smtpUser: '  ' }, password);
      expect(noUser.statusCode).toBe(400);
      expect(noUser.body).toContain('配置 SMTP 密码时请同时填写用户名');
      expect((await saveSmtp({ smtpUser: 'user' })).statusCode).toBe(400);
      const authenticated = await saveSmtp({ smtpUser: ' user ', replyTo: '  ' }, password);
      expect(authenticated.statusCode, authenticated.body).toBe(200);
      expect(authenticated.json()).toMatchObject({
        mailConfig: { smtpUser: 'user', replyTo: null },
        mailSmtpPasswordConfigured: true,
      });
      expect((await saveSmtp({})).statusCode).toBe(400);
      expect((await saveSmtp({ smtpUser: 'user', smtpSecurity: 'tls' })).statusCode).toBe(400);
      expect((await saveSmtp({ smtpUser: 'user' }, { clearSecret: true })).statusCode).toBe(400);
      const orgConfig = await saveSmtp({ ...relay, smtpUser: '  ' });
      expect(orgConfig.statusCode, orgConfig.body).toBe(200);
      expect(orgConfig.json()).toMatchObject({ mailSmtpPasswordConfigured: false });
      expect(orgConfig.json()).not.toHaveProperty('mailConfig.smtpUser');
      expect((await testMail()).json()).toMatchObject({ lastTestStatus: 'ok', lastTestRecipient: 'u***@example.com' });
      expect(sent).toBe(true);
      expect(subjects.at(-1)).toMatch(/^\[Fasrun通知\] /);
      const orgMail = mailBodies.at(-1)!;
      for (const field of [orgA.name, 'SMTP · 匿名中继', '发送时间', 'GMT+8']) expect(orgMail).toContain(field);
      expect(orgMail).not.toMatch(/共 1|数量|127\.0\.0\.1/);
      await verifyDestination(orgMail, '/admin/mail');
      for (let n = 1; n < 5; n++) expect((await testMail()).statusCode).toBe(200);
      expect((await testMail()).statusCode).toBe(429);
      senders.length = 0;
      const service = host.todoNotificationService;
      const toggleNotificationMail = async (notificationMailEnabled: boolean) => {
        const response = await host.backend.server.inject({
          method: 'PATCH',
          url: '/api/identity/v1/organization',
          headers: authHeaders('sess-org-admin'),
          payload: { notificationMailEnabled },
        });
        expect(response.statusCode, response.body).toBe(200);
      };
      // The organization switch gates even required notifications, but not invitation mail.
      await toggleNotificationMail(false);
      const muted = await service.createNotification({
        orgId: orgA.id,
        recipientMemberId: devMember.id,
        actorId: 'system',
        topic: 'governance.budget',
        severity: 'warning',
        title: '预算使用预警',
        summary: '预算已达到预警线',
      });
      expect(muted.channelDeliveryStatus).not.toHaveProperty('email');
      expect(
        (await service.listOutboxEntries(orgA.id)).some(
          (row) => row.channel === 'email' && row.notificationIds.includes(muted.id),
        ),
      ).toBe(false);
      const invite = await host.backend.server.inject({
        method: 'POST',
        url: '/api/identity/v1/invitations',
        headers: authHeaders('sess-org-admin'),
        payload: { emails: ['onboarding@example.com'], roleCode: 'viewer', teamIds: [teamA.id] },
      });
      expect(invite.statusCode, invite.body).toBeLessThan(300);
      expect(senders).toEqual(['MAIL FROM:<org@example.com>']);
      expect(mailBodies.at(-1)).toContain(orgA.name);
      expect(mailBodies.at(-1)).not.toMatch(/共 1|数量|发信通道/);
      await toggleNotificationMail(true);
      await service.createNotification({
        orgId: orgA.id,
        recipientMemberId: devMember.id,
        actorId: devMember.id,
        topic: 'environment.node',
        severity: 'warning',
        urgent: true,
        title: 'private note',
        summary: 'private log',
      });
      const result = await service.dispatchPendingOutbox(orgA.id);
      expect(result.failedIds).toEqual([]);
      expect(unsubscribe.length).toBeGreaterThan(0);
      expect(mailBodies.at(-1)).toContain(orgA.name);
      expect(mailBodies.at(-1)).not.toMatch(/private note|private log|SMTP ·/);
      const grant = new URL(unsubscribe.at(-1)!).searchParams.get('token')!;
      const rotated = outgoingMail({
        organization: () => Promise.resolve(undefined),
        key: 'new:' + randomBytes(32).toString('base64') + ',v1:' + oldKey,
        portal: undefined,
        workKey: () => Promise.resolve(undefined),
        member: () => Promise.resolve(undefined),
        preference: () => Promise.resolve(undefined),
        document: () => Promise.resolve(undefined),
      });
      expect(rotated.verify(grant, 'unsubscribe')).toMatchObject({ member: devMember.id, topic: 'environment.node' });
      expect(rotated.verify(grant, 'open')).toBeUndefined();
      const click = (token: string) =>
        host.backend.server.inject({ method: 'POST', url: '/api/entry/v1/mail/unsubscribe', payload: { token } });
      expect((await click(grant + 'x')).statusCode).toBe(403);
      // Simulate valid links issued before offboarding or a topic becoming mandatory.
      const signedGrant = (member: string, topic: string) => {
        const body = Buffer.from(
          JSON.stringify({ action: 'unsubscribe', org: orgA.id, member, topic, expires: Date.now() + 60000 }),
        ).toString('base64url');
        return (
          body +
          '.' +
          createHmac('sha256', Buffer.from(oldKey, 'base64'))
            .update('fasrun-mail-v1:' + body)
            .digest('base64url')
        );
      };
      for (const topic of [
        'security.account',
        'member.welcome',
        'todo.escalated',
        'governance.budget',
        'todo.release_approval',
      ]) {
        const token = signedGrant(devMember.id, topic);
        expect(rotated.verify(token, 'unsubscribe')?.topic).toBe(topic);
        expect((await click(token)).statusCode).toBe(403);
      }
      const former = await directoryRepo.createMember({
        orgId: orgA.id,
        name: '前成员',
        email: 'former@xinghe.test',
        source: 'idp',
        externalSubject: 'kc-former',
        createdBy: 'sys',
      });
      const oldLink = signedGrant(former.id, 'environment.node');
      await directoryRepo.deactivateMember(orgA.id, former.id);
      expect((await click(oldLink)).statusCode).toBe(403);
      expect((await click(grant)).statusCode).toBe(200);
      expect(
        (await service.listPreferences(orgA.id, devMember.id)).find((r) => r.eventType === 'environment.node')
          ?.channels,
      ).not.toContain('email');
      for (const [topic, title, label] of [
        ['todo.needs_human', '工作執行異常，需人工介入', '前往工作台處理'],
        ['todo.waiting_input', '工作等待你補充說明', '回覆澄清'],
        ['identity.role_assigned', '你的角色權限已變更', '查看我的權限'],
        ['todo.release_approval', '已達預算硬上限', '審批放行請求'],
        ['governance.budget', '預算使用預警', '查看預算使用'],
      ] as const) {
        await service.createNotification({
          orgId: orgA.id,
          recipientMemberId: devMember.id,
          actorId: 'system',
          topic,
          severity: 'warning',
          urgent: true,
          title: 'private note',
          summary: 'private log',
          externalChannels: ['email'],
        });
        expect((await service.dispatchPendingOutbox(orgA.id)).failedIds).toEqual([]);
        expect(subjects.at(-1)).toContain(title);
        const body = mailBodies.at(-1)!;
        expect(body).toContain(label);
        expect(body).not.toMatch(/private note|private log/);
        await verifyDestination(
          body,
          topic === 'identity.role_assigned'
            ? '/?profile=roles'
            : topic === 'governance.budget'
              ? '/admin/budgets'
              : '/todos',
        );
      }
      const digest = await service.createNotification({
        orgId: orgA.id,
        recipientMemberId: devMember.id,
        actorId: 'system',
        topic: 'work.digest',
        title: '工作已交付',
        summary: '工作已交付',
        severity: 'info',
      });
      const queued = (await service.listOutboxEntries(orgA.id)).find(
        (row) => row.channel === 'email' && row.notificationIds.includes(digest.id),
      );
      expect(queued?.nextAttemptAt).toContain('T00:00:00.000Z'); // 09:00 Asia/Tokyo
      expect(receipt.body).not.toContain(password);
    } finally {
      smtp.close();
    }
    const lowRetentionRes = await host.backend.server.inject({
      method: 'PUT',
      url: '/api/identity/v1/platform/settings',
      headers: authHeaders('sess-platform-admin'),
      payload: { dataRetention: { logs: 3 } },
    });
    expect(lowRetentionRes.statusCode).toBe(422);
    expect(lowRetentionRes.json<{ code: string }>().code).toBe('identity.retention_below_minimum');

    const releasesUrl = '/api/identity/v1/platform/releases';
    const baseline = async () =>
      (
        await host.backend.server.inject({
          url: '/api/orchestration/v1/organization/execution-policy',
          headers: authHeaders('sess-org-admin'),
        })
      ).json<{ platformBaseline: { nodeVersionPolicy: { minSupportedVersion: string } } }>().platformBaseline
        .nodeVersionPolicy;
    const initialPolicy = await baseline();
    const candidate = {
      componentVersion: '0.5.9',
      releaseType: 'patch',
      minNodeVersion: '0.6.0',
      maxNodeVersion: '0.9.0',
    };
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: releasesUrl,
          headers,
          payload: { ...candidate, maxNodeVersion: '0.1.0' },
        })
      ).statusCode,
    ).toBe(422);
    const created = await host.backend.server.inject({ method: 'POST', url: releasesUrl, headers, payload: candidate });
    expect(created.statusCode, created.body).toBe(201);
    const releaseId = created.json<{ release: PlatformReleaseRecord }>().release.id;
    const impact = await host.backend.server.inject({ url: releasesUrl, headers });
    expect(impact.json<{ incompatibleMachines: unknown[] }>().incompatibleMachines).toEqual([
      { orgId: orgA.id, orgName: orgA.name, nodeId: seededNode.id, name: 'dev-macbook', version: '0.5.0' },
    ]);
    expect(await baseline()).toEqual(initialPolicy);
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: releasesUrl + '/' + releaseId + '/approve',
          headers,
          payload: {},
        })
      ).statusCode,
    ).toBe(200);
    expect(await baseline()).toMatchObject({ minSupportedVersion: '0.6.0', maxSupportedVersion: '0.9.0' });
    const opHeaders = authHeaders('operator');
    expect((await host.backend.server.inject({ url: releasesUrl, headers: opHeaders })).statusCode).toBe(403);
    const backupUrl = '/api/identity/v1/platform/backups';
    expect((await host.backend.server.inject({ url: backupUrl, headers: opHeaders })).statusCode).toBe(200);
    expect(
      (
        await host.backend.server.inject({
          method: 'PUT',
          url: backupUrl,
          headers: opHeaders,
          payload: { walArchiveHealthy: true },
        })
      ).statusCode,
    ).toBe(403);

    // Reject approving minor release without passed staging acceptance with 422
    const relCreateRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/identity/v1/platform/releases',
      headers: authHeaders('sess-platform-admin'),
      payload: {
        componentVersion: '0.6.0',
        releaseType: 'minor',
        minNodeVersion: '0.5.0',
        stagingAcceptanceStatus: 'not_run',
      },
    });
    expect(relCreateRes.statusCode).toBe(201);
    const relId = relCreateRes.json<{ release: PlatformReleaseRecord }>().release.id;
    const relBlockRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/identity/v1/platform/releases/${relId}/approve`,
      headers: authHeaders('sess-platform-admin'),
      payload: {},
    });
    expect(relBlockRes.statusCode).toBe(422);
    expect(relBlockRes.json<{ code: string }>().code).toBe('identity.staging_acceptance_required');

    expect(await baseline()).toMatchObject({ minSupportedVersion: '0.6.0', maxSupportedVersion: '0.9.0' });
    expect(
      (await host.backend.server.inject({ url: releasesUrl, headers })).json<{ incompatibleMachines: unknown[] }>()
        .incompatibleMachines,
    ).toEqual([]);
    // Inject WAL archive failure count > 0 -> GET /platform/backups returns alertLevel: 'critical'
    const bakUpdateRes = await host.backend.server.inject({
      method: 'PUT',
      url: '/api/identity/v1/platform/backups',
      headers: authHeaders('sess-platform-admin'),
      payload: {
        lastFullBackupAt: new Date().toISOString(),
        walArchiveHealthy: false,
        walArchiveFailedCount: 2,
        offlineKeyCustodians: ['安全负责人 A'],
      },
    });
    expect(bakUpdateRes.statusCode).toBe(200);
    expect(bakUpdateRes.json<PlatformBackupHealthReport>().alertLevel).toBe('critical');

    // Verify platform audit chain recorded provisioning & release block
    const platformAudits = await audit.list!(PLATFORM_ORG_ID, 50);
    expect(platformAudits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'platform.organization_provisioned',
        'platform.release_created',
        'platform.release_approval_blocked',
        'platform.backup_status_updated',
      ]),
    );

    // Role isolation matrix (R-identity-009.S2):
    // 1) Pure platform_admin accessing org work/todos (`work.view`) or org budgets (`cost.view`) -> 403!
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/entry/v1/todos',
          headers: authHeaders('sess-platform-admin'),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/governance/v1/budgets',
          headers: authHeaders('sess-platform-admin'),
        })
      ).statusCode,
    ).toBe(403);

    // 2) Pure org_admin accessing ANY /platform/* endpoint -> 403!
    for (const url of [
      '/api/identity/v1/platform/organizations',
      '/api/identity/v1/platform/settings',
      '/api/identity/v1/platform/releases',
      '/api/identity/v1/platform/backups',
    ]) {
      expect(
        (
          await host.backend.server.inject({
            method: 'GET',
            url,
            headers: authHeaders('sess-org-admin'),
          })
        ).statusCode,
      ).toBe(403);
    }

    // Tenant operators cannot read platform backups.
    const opsBackupRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/platform/backups',
      headers: authHeaders('sess-operator'),
    });
    expect(opsBackupRes.statusCode).toBe(403);
    const backup = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/platform/backups',
      headers: authHeaders('sess-platform-admin'),
    });
    expect(backup.statusCode).toBe(200);
    expect(backup.json<PlatformBackupHealthReport>().alertLevel).toBe('critical');

    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/platform/organizations',
          headers: authHeaders('sess-operator'),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: '/api/identity/v1/platform/settings',
          headers: authHeaders('sess-operator'),
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await host.backend.server.inject({
          method: 'PUT',
          url: '/api/identity/v1/platform/backups',
          headers: authHeaders('sess-operator'),
          payload: { walArchiveFailedCount: 0 },
        })
      ).statusCode,
    ).toBe(403);
  });
});
