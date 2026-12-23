// PostgreSQL RLS + CoreHost integration tests for scope switcher, per-request withOrg isolation, and B20 About Fasrun (SF-7 T002, D-2, R-identity-006.S2, TC-PRF-002).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { ALL_RESOURCE_HTTP_CONTRACTS, generateOpenApi31Document } from '@fasrun/plugin-entry-backend';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
  FASRUN_ORG_HEADER,
} from '@fasrun/plugin-identity-backend';
import type { AboutFasrunResponse, AccessibleScopesResponse } from '@fasrun/plugin-identity-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Scope switcher, per-request withOrg isolation, and B20 About Fasrun (R-identity-006.S2)', () => {
  it('TC-PRF-002 lists only authorized scopes, resets withOrg per request without cross-org leaks, and returns full B20 compliance info', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const rbacRepo = createRbacRepository(identityDb);
    const authz = createAuthzService({
      repository: rbacRepo,
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    // Three organizations: Alice has member in Org A, org_admin in Org B, and NO role in Org C.
    const orgA = await directoryRepo.createOrganization({
      name: '星河科技研发部 A',
      slug: 'star-river-a',
      createdBy: 'system:test',
    });
    const orgB = await directoryRepo.createOrganization({
      name: '星河科技平台部 B',
      slug: 'star-river-b',
      createdBy: 'system:test',
    });
    const orgC = await directoryRepo.createOrganization({
      name: '外部隔离组织 C',
      slug: 'isolated-org-c',
      createdBy: 'system:test',
    });

    const teamA = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '支付核心团队',
      slug: 'payments-a',
      createdBy: 'system:test',
    });
    const teamB = await directoryRepo.createTeam({
      orgId: orgB.id,
      name: '基础设施团队',
      slug: 'infra-b',
      createdBy: 'system:test',
    });
    await directoryRepo.createTeam({
      orgId: orgC.id,
      name: '机密团队 C',
      slug: 'secret-c',
      createdBy: 'system:test',
    });

    const aliceSubject = 'oidc-sub-alice-sf7';
    const aliceA = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林晓',
      email: 'alice@orga.test',
      externalSubject: aliceSubject,
      createdBy: 'system:test',
    });
    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamA.id,
      memberId: aliceA.id,
      createdBy: 'system:test',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: aliceA.id,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });

    const aliceB = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '林晓',
      email: 'alice@orgb.test',
      externalSubject: aliceSubject,
      createdBy: 'system:test',
    });
    await directoryRepo.addMemberToTeam({
      orgId: orgB.id,
      teamId: teamB.id,
      memberId: aliceB.id,
      createdBy: 'system:test',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: aliceB.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });

    // Org C has its own member; Alice has no membership/roles in Org C.
    const charlieC = await directoryRepo.createMember({
      orgId: orgC.id,
      name: '外部管理员',
      email: 'charlie@orgc.test',
      externalSubject: 'oidc-sub-charlie',
      createdBy: 'system:test',
    });
    await authz.assignRole({
      orgId: orgC.id,
      memberId: charlieC.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgC.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });

    // Also create a platform_auditor member in Org A to confirm ANY authenticated role can read B20 /about.
    const auditorA = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '审计员周明',
      email: 'auditor@orga.test',
      externalSubject: 'oidc-sub-auditor',
      createdBy: 'system:test',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: auditorA.id,
      roleCode: 'platform_auditor',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });

    const baseAuthProvider = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'token-alice-orga') {
          return Promise.resolve({
            principalId: aliceA.id,
            memberId: aliceA.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        if (token === 'token-auditor-orga') {
          return Promise.resolve({
            principalId: auditorA.id,
            memberId: auditorA.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuthProvider.authorize ? { authorize: (input) => baseAuthProvider.authorize!(input) } : {}),
    };

    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_PRODUCT_VERSION: '0.3.0',
        FASRUN_CORE_SOURCE_REF: 'v0.3.0',
        FASRUN_CORE_MIN_NODE_VERSION: '0.2.0',
        FASRUN_CORE_MAX_NODE_VERSION: '1.9.9',
      },
      logger: pino({ level: 'silent' }),
      auth: testAuth,
      listCandidateOrgIds: () => [orgA.id, orgB.id, orgC.id],
    });
    hosts.push(host);

    // Mount two org-scoped verification routes on the host to verify withOrg reset and org-specific RBAC across switches.
    host.backend.server.get(
      '/api/identity/v1/test-scoped-teams',
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal!;
        const teams = await directoryRepo.listTeams(principal.orgId);
        return reply.send({
          orgId: principal.orgId,
          memberId: principal.principalId,
          teamSlugs: teams.map((t) => t.slug),
        });
      },
    );
    host.backend.server.get(
      '/api/identity/v1/test-admin-only',
      {
        config: {
          fasrunAuth: {
            permission: 'member.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal!;
        return reply.send({ orgId: principal.orgId, ok: true });
      },
    );

    await host.backend.start();

    // Register two execution nodes owned by Alice in Org B: one compatible (0.5.0) and one below min (0.1.0).
    await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgB.id,
      declaration: {
        ownerMemberId: aliceB.id,
        name: 'alice-macbook-pro',
        nodeVersion: '0.5.0',
        teamIds: [teamB.id],
        executors: [{ executor: 'claude-code', version: '1.0.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription'],
        labels: { arch: 'arm64' },
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: 'a'.repeat(32),
      },
      status: 'online',
      createdBy: aliceB.id,
    });
    await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgB.id,
      declaration: {
        ownerMemberId: aliceB.id,
        name: 'alice-old-linux',
        nodeVersion: '0.1.0',
        teamIds: [teamB.id],
        executors: [{ executor: 'codex', version: '0.5.0', personalSubscriptionLoggedIn: false }],
        enabledCallModes: ['team_api'],
        labels: { os: 'linux' },
        cachedRepos: [],
        maxConcurrency: 1,
        certFingerprint: 'b'.repeat(32),
      },
      status: 'incompatible',
      createdBy: aliceB.id,
    });

    // 1. Fetch accessible scopes for Alice: workbench has Org A + Org B, admin has ONLY Org B, Org C never appears.
    const scopesRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/scopes',
      headers: { authorization: 'Bearer token-alice-orga' },
    });
    expect(scopesRes.statusCode).toBe(200);
    const scopes = scopesRes.json<AccessibleScopesResponse>();
    expect(scopes.workbenchScopes.map((s) => s.orgId)).toEqual([orgA.id, orgB.id]);
    expect(scopes.adminScopes.map((s) => s.orgId)).toEqual([orgB.id]);
    expect(scopes.workbenchScopes.some((s) => s.orgId === orgC.id)).toBe(false);
    expect(scopes.adminScopes.some((s) => s.orgId === orgC.id)).toBe(false);
    expect(scopes.workbenchScopes[0]?.orgRoles).toEqual(['member']);
    expect(scopes.adminScopes[0]?.orgRoles).toEqual(['org_admin']);

    // 2. Request under default Org A reads ONLY Org A teams; admin-only route denied in Org A.
    const teamsARes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/test-scoped-teams',
      headers: { authorization: 'Bearer token-alice-orga' },
    });
    expect(teamsARes.statusCode).toBe(200);
    expect(teamsARes.json()).toEqual({ orgId: orgA.id, memberId: aliceA.id, teamSlugs: ['payments-a'] });

    const adminDeniedInA = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/test-admin-only',
      headers: { authorization: 'Bearer token-alice-orga' },
    });
    expect(adminDeniedInA.statusCode).toBe(403);

    // 3. Switch scope to Org B via X-Fasrun-Org-Id: enters fresh withOrg(orgB), returns ONLY Org B data, no Org A leak, and allows admin-only route!
    const teamsBRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/test-scoped-teams',
      headers: { authorization: 'Bearer token-alice-orga', [FASRUN_ORG_HEADER]: orgB.id },
    });
    expect(teamsBRes.statusCode).toBe(200);
    expect(teamsBRes.json()).toEqual({ orgId: orgB.id, memberId: aliceB.id, teamSlugs: ['infra-b'] });

    const adminAllowedInB = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/test-admin-only',
      headers: { authorization: 'Bearer token-alice-orga', [FASRUN_ORG_HEADER]: orgB.id },
    });
    expect(adminAllowedInB.statusCode).toBe(200);
    expect(adminAllowedInB.json()).toEqual({ orgId: orgB.id, ok: true });

    // 4. Subsequent request without header resets cleanly to Org A (never reuses previous request's Org B session!).
    const teamsAResetRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/test-scoped-teams',
      headers: { authorization: 'Bearer token-alice-orga' },
    });
    expect(teamsAResetRes.statusCode).toBe(200);
    expect(teamsAResetRes.json()).toEqual({ orgId: orgA.id, memberId: aliceA.id, teamSlugs: ['payments-a'] });

    // 5. Attempting to switch to unauthorized Org C is blocked with 403.
    const forbiddenOrgC = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/test-scoped-teams',
      headers: { authorization: 'Bearer token-alice-orga', [FASRUN_ORG_HEADER]: orgC.id },
    });
    expect(forbiddenOrgC.statusCode).toBe(403);

    // 6. B20 About Fasrun endpoint returns product version, AGPL-3.0 source link, node version compatibility, and generated third-party licenses.
    const aboutBRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/about',
      headers: { authorization: 'Bearer token-alice-orga', [FASRUN_ORG_HEADER]: orgB.id },
    });
    expect(aboutBRes.statusCode).toBe(200);
    const aboutB = aboutBRes.json<AboutFasrunResponse>();
    expect(aboutB.productName).toBe('Fasrun 帆驭');
    expect(aboutB.productVersion).toBe('0.3.0');
    expect(aboutB.license).toBe('AGPL-3.0-only');
    expect(aboutB.sourceCodeUrl).toBe('https://github.com/fasrun/fasrun/tree/v0.3.0');
    expect(aboutB.docsUrl).toBe('https://fasrun.dev');
    expect(aboutB.nodeVersionPolicy).toEqual({ minSupportedVersion: '0.2.0', maxSupportedVersion: '1.9.9' });
    expect(aboutB.memberNodes).toHaveLength(2);
    const compatibleNode = aboutB.memberNodes.find((n) => n.name === 'alice-macbook-pro');
    const incompatibleNode = aboutB.memberNodes.find((n) => n.name === 'alice-old-linux');
    expect(compatibleNode).toMatchObject({ name: 'alice-macbook-pro', version: '0.5.0', compatible: true });
    expect(incompatibleNode).toMatchObject({ name: 'alice-old-linux', version: '0.1.0', compatible: false });
    expect(incompatibleNode?.upgradeHint).toContain('0.2.0');
    expect(aboutB.thirdPartyLicenses.length).toBeGreaterThan(100);
    expect(aboutB.thirdPartyLicenses.some((pkg) => pkg.name === 'fastify' && pkg.license === 'MIT')).toBe(true);
    expect(aboutB.thirdPartyLicenses.some((pkg) => pkg.name === 'zod')).toBe(true);

    const headers = { authorization: 'Bearer token-alice-orga', [FASRUN_ORG_HEADER]: orgB.id };
    const peer = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '测试成员',
      email: 'peer@orgb.test',
      externalSubject: 'peer-b',
      createdBy: 'system:test',
    });
    const shared = await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgB.id,
      declaration: {
        ownerMemberId: peer.id,
        name: 'shared-node',
        nodeVersion: '0.5.0',
        teamIds: [teamB.id],
        executors: [{ executor: 'codex', version: '1.0.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['team_api'],
        labels: {},
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: 'c'.repeat(32),
      },
      status: 'online',
      createdBy: peer.id,
    });
    const machines = '/api/environment/v1/machines';
    const list = await host.backend.server.inject({ method: 'GET', url: machines, headers });
    expect(list.statusCode).toBe(200);
    const { items } = list.json<{ items: { owned: boolean; nodeId: string; hostname: string }[] }>();
    expect(items).toHaveLength(3);
    expect(items.find((i) => i.nodeId === shared.id)).toMatchObject({ owned: false });
    expect(
      (
        await host.backend.server.inject({
          method: 'POST',
          url: machines + '/' + shared.id + '/remove',
          headers,
          payload: { confirmed: true, revision: 0 },
        })
      ).statusCode,
    ).toBe(403);
    expect(list.body).not.toContain('certFingerprint');
    const nodeId = items.find((n) => n.hostname === 'alice-macbook-pro')!.nodeId;
    const path = machines + '/' + nodeId;
    const post = (action: string, payload: object) =>
      host.backend.server.inject({ method: 'POST', url: path + '/' + action, headers, payload });
    const settings = { revision: 0, teamIds: [teamB.id], enabledCallModes: ['team_api'] };
    expect((await post('settings', { ...settings, teamIds: [teamA.id] })).statusCode).toBe(403);
    expect((await post('settings', settings)).statusCode).toBe(200);
    expect((await post('settings', settings)).statusCode).toBe(409);
    const reconnect = await host.environmentRepository.upsertNodeByCertFingerprint({
      orgId: orgB.id,
      declaration: {
        ownerMemberId: aliceB.id,
        name: 'alice-macbook-pro',
        nodeVersion: '0.5.0',
        teamIds: [],
        executors: [{ executor: 'codex', version: '1.0.0', personalSubscriptionLoggedIn: true }],
        enabledCallModes: ['personal_subscription'],
        labels: {},
        cachedRepos: [],
        maxConcurrency: 2,
        certFingerprint: 'a'.repeat(32),
      },
      status: 'online',
      createdBy: aliceB.id,
    });
    expect(reconnect).toMatchObject({ settingsRevision: 1, teamIds: [teamB.id], enabledCallModes: ['team_api'] });
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: path + '/runs',
          headers: { authorization: 'Bearer token-alice-orga' },
        })
      ).statusCode,
    ).toBe(404);
    expect((await post('remove', { confirmed: false, revision: 1 })).statusCode).toBe(422);
    expect((await post('remove', { confirmed: true, revision: 1 })).statusCode).toBe(200);
    expect(await host.environmentRepository.isCertificateRevoked(orgB.id, 'a'.repeat(32))).toBe(true);

    // 7. Any authenticated role (including platform_auditor who does NOT hold work.view) can read B20 /about.
    const aboutAuditorRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/about',
      headers: { authorization: 'Bearer token-auditor-orga' },
    });
    expect(aboutAuditorRes.statusCode).toBe(200);
    expect(aboutAuditorRes.json<AboutFasrunResponse>().license).toBe('AGPL-3.0-only');

    // 8. All M3 identity contracts are included in the aggregated OpenAPI 3.1.0 document.
    const openApi = generateOpenApi31Document(ALL_RESOURCE_HTTP_CONTRACTS);
    expect(openApi.paths['/api/identity/v1/device-auth/start']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/device-auth/confirm']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/device-auth/token']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/scopes']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/about']).toBeDefined();
  });
});
