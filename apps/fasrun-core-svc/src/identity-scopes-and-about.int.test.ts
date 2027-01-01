import { platformMember } from './platform-fixture.js';
// PostgreSQL RLS + CoreHost integration tests for scope switcher, per-request withOrg isolation, and B20 About Fasrun (SF-7 T002, D-2, R-identity-006.S2, TC-PRF-002).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, X509Certificate } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { ExecutionNodeDeclaration } from '@fasrun/plugin-environment-common';
import { createNodeGrpcClient } from '@fasrun/plugin-environment-backend';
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
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Scope switcher, per-request withOrg isolation, and B20 About Fasrun (R-identity-006.S2)', () => {
  it.each(['path', 'inline'])('TC-PRF-002 scopes, isolation, B20 and enrollment (%s CA)', async (mode) => {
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

    const auditMember = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '组织审计员',
      email: 'audit@orga.test',
      createdBy: 'system:test',
    });
    await rbacRepo.insertRoleAssignment({
      orgId: orgA.id,
      memberId: auditMember.id,
      roleCode: 'org_auditor',
      scopeType: 'organization',
      scopeRefId: orgA.id,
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

    // Also create a platform_auditor in the platform organization to confirm ANY authenticated role can read B20 /about.
    const auditorA = await platformMember(identityDb, 'platform_auditor');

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
            orgId: auditorA.orgId,
            kind: 'member',
          });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuthProvider.authorize ? { authorize: (input) => baseAuthProvider.authorize!(input) } : {}),
    };

    const root = mkdtempSync(join(tmpdir(), 'frn-enrollment-'));
    tempDirs.push(root);
    const ca = join(root, 'ca');
    execFileSync('sh', [join(REPO, 'tools/init-local-node-ca.sh'), ca], { stdio: 'pipe' });
    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        ...(mode === 'inline'
          ? {
              FASRUN_CORE_GRPC_CA_CERT: readFileSync(join(ca, 'ca.crt'), 'utf8'),
              FASRUN_CORE_GRPC_CA_KEY: readFileSync(join(ca, 'ca.key'), 'utf8'),
            }
          : {
              FASRUN_CORE_GRPC_CA_CERT_PATH: join(ca, 'ca.crt'),
              FASRUN_CORE_GRPC_CA_KEY_PATH: join(ca, 'ca.key'),
            }),
        FASRUN_CORE_GRPC_CERT_PATH: join(ca, 'server.crt'),
        FASRUN_CORE_GRPC_KEY_PATH: join(ca, 'server.key'),
        FASRUN_CORE_GRPC_HOST: '127.0.0.1',
        FASRUN_CORE_GRPC_PORT: '0',
        FASRUN_CORE_GRPC_SERVER_NAME: 'localhost',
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
        executors: [
          {
            executor: 'claude-code',
            version: '1.0.0',
            personalSubscriptionLoggedIn: true,
            models: [{ id: 'claude-sonnet', label: 'Sonnet', defaultEffort: 'high', supportedEfforts: ['high'] }],
          },
        ],
        enabledCallModes: ['personal_subscription'],
        labels: { arch: 'arm64' },
        cachedRepos: ['org/sample'],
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
        teamIds: [],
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

    const platformScopes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/me/scopes',
      headers: { authorization: 'Bearer token-auditor-orga' },
    });
    expect(platformScopes.statusCode).toBe(200);
    const platformClient = await appPool.connect();
    try {
      await platformClient.query('BEGIN');
      await platformClient.query("SELECT set_config('fasrun.org_id',$1,true)", [auditorA.orgId]);
      const defaults = await platformClient.query('SELECT id FROM knowledge.process_template WHERE org_id=$1', [
        auditorA.orgId,
      ]);
      expect(defaults.rows).toHaveLength(0);
    } finally {
      await platformClient.query('ROLLBACK');
      platformClient.release();
    }

    // 1. Fetch accessible scopes for Alice: workbench has Org A + Org B, admin has ONLY Org B, Org C never appears.
    const scopesRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/scopes',
      headers: { authorization: 'Bearer token-alice-orga' },
    });
    expect(scopesRes.statusCode).toBe(200);
    const platformPeer = await directoryRepo.createMember({
      orgId: auditorA.orgId,
      name: 'Platform peer',
      email: 'platform-peer@example.com',
      externalSubject: 'dual-scope',
      createdBy: 'sys',
    });
    await rbacRepo.insertRoleAssignment({
      orgId: auditorA.orgId,
      memberId: platformPeer.id,
      roleCode: 'platform_admin',
      scopeType: 'platform',
      scopeRefId: auditorA.orgId,
      createdBy: 'sys',
    });
    const auditScopes = await host.scopeService.listAccessibleScopes({
      principalId: auditMember.id,
      currentOrgId: orgA.id,
    });
    expect(auditScopes.adminScopes[0]?.teams).toMatchObject([{ teamId: teamA.id, roles: ['org_auditor'] }]);
    expect(auditScopes.workbenchScopes[0]?.teams).toEqual([]);
    const discovered = await host.scopeService.listAccessibleScopes({
      principalId: aliceA.id,
      currentOrgId: orgA.id,
      externalSubject: 'dual-scope',
    });
    expect(discovered.adminScopes.map((s) => s.orgId)).toContain(auditorA.orgId);
    const scopes = scopesRes.json<AccessibleScopesResponse>();
    expect(scopes.workbenchScopes.map((s) => s.memberName)).toEqual([aliceA.name, aliceB.name]);
    expect(scopes.adminScopes[0]?.memberName).toBe(aliceB.name);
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
    expect(list.body).not.toContain('a'.repeat(32));
    expect(items.find((n) => n.nodeId === shared.id)).not.toHaveProperty('certFingerprint');
    expect(items.find((n) => n.nodeId === shared.id)).toMatchObject({
      executorDetails: [{ personalSubscriptionLoggedIn: false }],
    });
    expect(list.json()).toMatchObject({
      concurrencyLimits: {
        orgActiveRuns: 0,
        teamMaxConcurrency: expect.any(Number) as unknown,
        orgMaxConcurrency: expect.any(Number) as unknown,
      },
    });
    expect(items.find((n) => n.hostname === 'alice-macbook-pro')).toMatchObject({
      labels: { arch: 'arm64' },
      executorDetails: [{ executor: 'claude-code', models: [{ id: 'claude-sonnet', supportedEfforts: ['high'] }] }],
      cachedRepos: ['org/sample'],
      personalQuotaCooldownUntil: null,
      lastAckSeq: null,
      offlineSpoolPendingCount: null,
      certFingerprint: expect.stringMatching(/^sha256:/) as unknown,
    });
    const nodeId = items.find((n) => n.hostname === 'alice-macbook-pro')!.nodeId;
    const path = machines + '/' + nodeId;
    const post = (action: string, payload: object) =>
      host.backend.server.inject({ method: 'POST', url: path + '/' + action, headers, payload });
    const settings = { revision: 0, teamIds: [teamB.id], enabledCallModes: ['team_api'] };
    expect((await post('settings', { ...settings, teamIds: [teamA.id] })).statusCode).toBe(403);
    for (const labels of [
      { os: 'x' },
      { arch: 'y' },
      { 'fasrun.paused': 'true' },
      { 'bad key': 'x' },
      { codexToken: 'value' },
      { custom: '~/.codex/auth.json' },
    ])
      expect((await post('settings', { ...settings, labels })).statusCode).toBe(422);
    expect(
      (
        await host.backend.server.inject({
          method: 'PATCH',
          url: '/api/environment/v1/nodes/' + nodeId,
          headers,
          payload: { ...settings, paused: true, name: 'node-revised', maxConcurrency: 6, labels: { gpu: 'm4' } },
        })
      ).statusCode,
    ).toBe(200);
    expect((await host.environmentRepository.findNodeById(orgB.id, nodeId))?.labels).toMatchObject({
      arch: 'arm64',
      gpu: 'm4',
    });

    expect((await post('settings', settings)).statusCode).toBe(409);
    const unassigned = items.find((n) => n.hostname === 'alice-old-linux')!;
    const patchAdmission = () =>
      host.backend.server.inject({
        method: 'PATCH',
        url: machines + '/' + unassigned.nodeId + '/settings',
        headers,
        payload: { revision: 0, paused: true },
      });
    expect((await patchAdmission()).statusCode).toBe(200);
    expect((await patchAdmission()).statusCode).toBe(409);
    expect((await host.environmentRepository.findNodeById(orgB.id, unassigned.nodeId))?.teamIds).toEqual([]);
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
    expect(reconnect).toMatchObject({
      name: 'node-revised',
      maxConcurrency: 6,
      labels: { 'fasrun.paused': 'true', gpu: 'm4' },
      settingsRevision: 1,
      teamIds: [teamB.id],
      enabledCallModes: ['team_api'],
    });
    expect(
      (
        await host.backend.server.inject({
          method: 'GET',
          url: path + '/runs',
          headers: { authorization: 'Bearer token-alice-orga' },
        })
      ).statusCode,
    ).toBe(404);
    expect((await post('settings', { ...settings, paused: false, revision: 1 })).statusCode).toBe(200);
    const resumed = await host.environmentRepository.findNodeById(orgB.id, nodeId);
    expect(resumed?.labels['fasrun.paused']).toBeUndefined();
    expect((await post('remove', { confirmed: false, revision: 2 })).statusCode).toBe(422);
    for (const reason of ['  ', 'a'.repeat(501)])
      expect((await post('remove', { confirmed: true, revision: 2, reason })).statusCode).toBe(422);
    const fixture = await appPool.connect();
    try {
      await fixture.query("SELECT set_config('fasrun.org_id', $1, false)", [orgB.id]);
      await fixture.query("UPDATE environment.execution_node SET last_seen_at=now()-interval '2 hours' WHERE id=$1", [
        nodeId,
      ]);
      for (const url of ['/api/environment/v1/nodes', '/api/environment/v1/machines']) {
        const staleList = await host.backend.server.inject({ method: 'GET', url, headers });
        expect(staleList.statusCode).toBe(200);
        expect(
          staleList.json<{ items: { nodeId: string; status: string }[] }>().items.find((item) => item.nodeId === nodeId)
            ?.status,
        ).toBe('offline');
      }
      const setRuns = (count: number) =>
        fixture.query('UPDATE environment.execution_node SET active_runs=$1 WHERE id=$2', [count, nodeId]);
      expect((await setRuns(1)).rowCount).toBe(1);
      expect((await post('remove', { confirmed: true, revision: 2, reason: '设备退役' })).statusCode).toBe(409);
      await setRuns(0);
      expect((await post('remove', { confirmed: true, revision: 2, reason: '设备退役' })).statusCode).toBe(200);
      expect(
        (await fixture.query('SELECT reason FROM environment.node_certificate_revocation WHERE node_id=$1', [nodeId]))
          .rows,
      ).toEqual([{ reason: '设备退役' }]);
    } finally {
      fixture.release(true);
    }
    expect(await host.environmentRepository.isCertificateRevoked(orgB.id, 'a'.repeat(32))).toBe(true);

    // 7. Any authenticated role (including platform_auditor who does NOT hold work.view) can read B20 /about.
    const aboutAuditorRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/identity/v1/about',
      headers: { authorization: 'Bearer token-auditor-orga' },
    });
    expect(aboutAuditorRes.statusCode).toBe(200);
    expect(aboutAuditorRes.json<AboutFasrunResponse>().license).toBe('AGPL-3.0-only');

    const issue = (teamId: string | null) =>
      host.backend.server.inject({ method: 'POST', url: machines + '/join-token', headers, payload: { teamId } });
    expect((await issue('outside')).statusCode).toBe(403);
    const extraTeam = await directoryRepo.createTeam({
      orgId: orgB.id,
      name: '第二团队',
      slug: 'extra-b',
      createdBy: 'system:test',
    });
    const first = await issue(null);
    expect(first.statusCode, first.statusCode === 200 ? '' : first.body).toBe(200);
    const fresh = await issue(teamB.id);
    const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const enroll = (token: string) =>
      host.backend.server.inject({
        method: 'POST',
        url: machines + '/enroll',
        headers: { authorization: 'Bearer ' + token },
        payload: {
          publicKey: pair.publicKey.export({ format: 'pem', type: 'spki' }),
          declaration: {
            name: 'test-machine',
            nodeVersion: '0.5.0',
            ownerMemberId: peer.id,
            teamIds: ['outside'],
            executors: [{ executor: 'codex', version: '1.0.0' }],
            enabledCallModes: ['team_api'],
          },
        },
      });
    expect((await enroll(first.json<{ token: string }>().token)).statusCode).toBe(401);
    const registered = await enroll(fresh.json<{ token: string }>().token);
    expect(registered.statusCode, registered.statusCode === 200 ? '' : registered.body).toBe(200);
    expect((await enroll(fresh.json<{ token: string }>().token)).statusCode).toBe(401);
    const record = registered.json<{
      nodeId: string;
      port: number;
      ca: string;
      certificate: string;
      declaration: ExecutionNodeDeclaration;
    }>();
    expect(new X509Certificate(record.certificate).subject.split('\n')).toContain('OU=' + orgB.id);
    expect(record.declaration).toMatchObject({ ownerMemberId: aliceB.id, teamIds: [teamB.id] });
    const connection = {
      orgId: orgB.id,
      target: '127.0.0.1:' + record.port,
      declaration: { ...record.declaration, teamIds: ['outside'], labels: { 'fasrun.certExpiresAt': 'fake' } },
      tls: {
        serverNameOverride: 'localhost',
        caCertPem: record.ca,
        clientCertPem: record.certificate,
        clientKeyPem: pair.privateKey.export({ format: 'pem', type: 'pkcs8' }),
      },
    };
    const other = createNodeGrpcClient({ ...connection, orgId: orgA.id, autoReconnect: false });
    try {
      await other.start();
      await expect(other.waitForConnected(2000)).rejects.toThrow(/enrollment|organization/);
    } finally {
      await other.stop();
    }
    const client = createNodeGrpcClient({ ...connection, readSpoolPendingCount: () => 3, heartbeatIntervalMs: 50 });
    try {
      await client.start();
      expect(await client.waitForConnected(4000)).toBe(record.nodeId);
      const readNode = () => host.environmentRepository.findNodeById(orgB.id, record.nodeId);
      const online = await readNode();
      expect(online).toMatchObject({ status: 'online', teamIds: [teamB.id] });
      await delay(350);
      expect((await readNode())!.lastSeenAt).not.toBe(online!.lastSeenAt);
      const refreshed = await host.backend.server.inject({ method: 'GET', url: machines, headers });
      expect(refreshed.json<{ items: unknown[] }>().items).toContainEqual(
        expect.objectContaining({
          nodeId: record.nodeId,
          owned: true,
          status: 'online',
          executors: ['codex 1.0.0'],
          lastAckSeq: expect.any(Number) as unknown,
          offlineSpoolPendingCount: 3,
          mtlsCertExpiresAt: new Date(new X509Certificate(record.certificate).validTo).toISOString(),
        }),
      );
      const snapshot = () => host.backend.server.inject({ url: '/api/entry/v1/admin-runtime', headers });
      expect((await snapshot()).json<{ nodes: unknown[] }>().nodes).toContainEqual(
        expect.objectContaining({
          nodeId: record.nodeId,
          offlineSpoolPendingCount: 3,
          enabledCallModes: ['team_api'],
          paused: false,
        }),
      );
      const removed = await host.backend.server.inject({
        method: 'POST',
        url: machines + '/' + record.nodeId + '/remove',
        headers,
        payload: { confirmed: true, revision: 0 },
      });
      expect(removed.statusCode).toBe(200);
      for (let i = 0; i < 40 && client.isConnected(); i++) await delay(25);
      expect(client.isConnected()).toBe(false);
      expect(await readNode()).toMatchObject({ status: 'revoked', teamIds: [] });
      expect((await snapshot()).json<{ nodes: unknown[] }>().nodes).toContainEqual(
        expect.objectContaining({ nodeId: record.nodeId, status: 'revoked' }),
      );
      const history = await host.backend.server.inject({ url: machines + '?includeRevoked=1', headers });
      expect(history.json<{ items: unknown[] }>().items).toContainEqual(
        expect.objectContaining({ nodeId: record.nodeId, status: 'revoked' }),
      );
    } finally {
      await client.stop();
    }
    const revoked = createNodeGrpcClient({ ...connection, autoReconnect: false });
    try {
      await revoked.start();
      await expect(revoked.waitForConnected(2000)).rejects.toThrow(/revoked/);
    } finally {
      await revoked.stop();
    }
    const all = await issue(null);
    const both = await enroll(all.json<{ token: string }>().token);
    expect(both.statusCode).toBe(200);
    const allRecord = await host.environmentRepository.findNodeById(orgB.id, both.json<{ nodeId: string }>().nodeId);
    expect(allRecord?.teamIds.slice().sort()).toEqual([teamB.id, extraTeam.id].sort());
    expect(allRecord?.status).toBe('offline');

    // 8. All M3 identity contracts are included in the aggregated OpenAPI 3.1.0 document.
    const openApi = generateOpenApi31Document(ALL_RESOURCE_HTTP_CONTRACTS);
    expect(openApi.paths['/api/identity/v1/device-auth/start']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/device-auth/confirm']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/device-auth/token']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/scopes']).toBeDefined();
    expect(openApi.paths['/api/identity/v1/about']).toBeDefined();
  });
});
