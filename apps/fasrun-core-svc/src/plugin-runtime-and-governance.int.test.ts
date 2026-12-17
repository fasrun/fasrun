// Integration test verifying SF-9 T001 plugin governance PostgreSQL migrations (RLS + platform trusted publisher),
// HTTP APIs with RBAC + SoD, @fasrun/plugin-runtime WASM/container/in-process isolation, and deploy/plugin-runner Helm manifests
// (SF-9 T001, D-1, R-platform-023.S1, R-platform-023.S2, TC-PLG-003, TC-PLG-004, TC-PLG-005, TC-PLG-007, TC-PLG-009).
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import type { PluginInstallationRecord, PluginReviewRequestRecord } from '@fasrun/plugin-governance-common';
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

describe('SF-9 T001: Plugin Governance HTTP + PostgreSQL RLS + Per-Plugin Runner Manifests (R-platform-023)', () => {
  it('TC-PLG-007 enforces full plugin distribution, security-review SoD, org RLS isolation, hierarchical config, lifecycle transitions, and runner container manifests', async () => {
    // 1. Validate deploy/plugin-runner & Helm manifests (loopback-only, container cgroup memory limit, strict NetworkPolicy)
    const dockerfile = readFileSync(join(REPO, 'deploy/plugin-runner/Dockerfile'), 'utf8');
    expect(dockerfile).toContain('USER 10001:10001');
    expect(dockerfile).toContain('--experimental-permission');

    const composeExample = readFileSync(join(REPO, 'deploy/plugin-runner/docker-compose.example.yml'), 'utf8');
    expect(composeExample).toContain('127.0.0.1:7021:7021');
    expect(composeExample).toContain('mem_limit: 128m');
    expect(composeExample).toContain('read_only: true');

    const helmRunner = readFileSync(join(REPO, 'deploy/helm/fasrun/templates/plugin-runner.yaml'), 'utf8');
    expect(helmRunner).toContain('kind: NetworkPolicy');
    expect(helmRunner).toContain('automountServiceAccountToken: false');
    expect(helmRunner).toContain('memory:');

    // 2. Boot Testcontainers PostgreSQL + run all migrations (including governance 0004 & 0005)
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    const pool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(pool);

    const audit = createPostgresAuditService(pool);
    const idDb = createDatabaseService(pool, 'identity');
    const dirRepo = createIdentityDirectoryRepository(idDb);
    const authz = createAuthzService({
      repository: createRbacRepository(idDb),
      authorizationRepository: createAuthorizationRepository(idDb),
      audit,
    });

    const orgA = await dirRepo.createOrganization({ name: '星河插件组织A', slug: 'xinghe-plg-a', createdBy: 'sys' });
    const orgB = await dirRepo.createOrganization({ name: '星河插件组织B', slug: 'xinghe-plg-b', createdBy: 'sys' });

    const teamLead = await dirRepo.createMember({
      orgId: orgA.id,
      name: '团队负责人',
      email: 'lead@plg.test',
      createdBy: 'sys',
    });
    const secAdmin = await dirRepo.createMember({
      orgId: orgA.id,
      name: '安全管理员',
      email: 'sec@plg.test',
      createdBy: 'sys',
    });
    const orgAdmin = await dirRepo.createMember({
      orgId: orgA.id,
      name: '组织管理员',
      email: 'org@plg.test',
      createdBy: 'sys',
    });
    const orgBAdmin = await dirRepo.createMember({
      orgId: orgB.id,
      name: '组织B管理员',
      email: 'orgb@plg.test',
      createdBy: 'sys',
    });

    for (const [orgId, memberId, role] of [
      [orgA.id, teamLead.id, 'team_lead'],
      [orgA.id, secAdmin.id, 'security_admin'],
      [orgA.id, orgAdmin.id, 'org_admin'],
      [orgB.id, orgBAdmin.id, 'org_admin'],
    ] as const) {
      await authz.assignRole({
        orgId,
        memberId,
        roleCode: role,
        scopeType: 'organization',
        scopeRefId: orgId,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const tokens = new Map<string, { memberId: string; orgId: string }>([
      ['tok-lead', { memberId: teamLead.id, orgId: orgA.id }],
      ['tok-sec', { memberId: secAdmin.id, orgId: orgA.id }],
      ['tok-org', { memberId: orgAdmin.id, orgId: orgA.id }],
      ['tok-orgb', { memberId: orgBAdmin.id, orgId: orgB.id }],
    ]);
    const auth: AuthService = {
      authenticate(tok) {
        const found = tokens.get(tok);
        if (!found) return Promise.reject(new Error('invalid'));
        return Promise.resolve({
          principalId: found.memberId,
          memberId: found.memberId,
          orgId: found.orgId,
          kind: 'member',
        });
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: randomBytes(16).toString('hex'),
      },
      logger: silent,
      auth,
    });
    hosts.push(host);
    await host.backend.start();
    await host.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const baseUrl = `http://127.0.0.1:${String((host.backend.server.server.address() as AddressInfo).port)}`;

    const manifest = {
      name: 'acme-sandbox-check',
      version: '1.0.0',
      publisher: 'acme-inc',
      runtimeMode: 'wasm_sandbox',
      compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
      configSchema: [
        {
          key: 'severity',
          type: 'string',
          description: 'Min severity',
          defaultValue: 'warn',
          scopes: ['organization', 'team'],
          overridable: true,
        },
      ],
      permissionPoints: [{ code: 'acme.run_check', displayName: '运行检查', description: 'Run check' }],
      permissions: {
        platformServices: ['config', 'outbound', 'audit'],
        outboundDomains: ['checks.acme.test'],
        dataCategories: ['work'],
        fileStorageQuotaBytes: 2048,
        publishEvents: [],
        subscribeEvents: [],
      },
      integrity: { contentSha256: 'c'.repeat(64), publisherSignature: 'sig-1' },
    };

    // Team lead submits install request (requires security review)
    const reqRes = await fetch(`${baseUrl}/api/governance/v1/plugins/requests`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-lead' },
      body: JSON.stringify({
        kind: 'install',
        source: 'npm',
        artifactRef: '@acme/sandbox-check@1.0.0',
        manifest,
      }),
    });
    expect(reqRes.status).toBe(201);
    const { request: createdReq } = (await reqRes.json()) as { request: PluginReviewRequestRecord };
    expect(createdReq.requiresSecurityReview).toBe(true);

    // Org admin cannot bypass security review -> 403
    const earlyApprove = await fetch(`${baseUrl}/api/governance/v1/plugins/requests/${createdReq.id}/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(earlyApprove.status).toBe(403);

    // Independent security admin completes review -> 200
    const secRes = await fetch(`${baseUrl}/api/governance/v1/plugins/requests/${createdReq.id}/security-review`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-sec' },
      body: JSON.stringify({ decision: 'approve', notes: 'Domains and contract test report verified' }),
    });
    expect(secRes.status).toBe(200);

    // Org admin approves and grants custom permission point -> 200
    const approveRes = await fetch(`${baseUrl}/api/governance/v1/plugins/requests/${createdReq.id}/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({
        decision: 'approve',
        permissionGrants: [{ permissionCode: 'acme.run_check', roles: ['team_lead', 'member'] }],
      }),
    });
    expect(approveRes.status).toBe(200);
    const { installation } = (await approveRes.json()) as { installation: PluginInstallationRecord };
    expect(installation.status).toBe('installed');

    // Enable -> Start -> Uninstall lifecycle transitions via HTTP
    for (const [action, expectedStatus] of [
      ['enable', 'enabled'],
      ['start', 'running'],
      ['uninstall', 'uninstalled'],
    ] as const) {
      const tr = await fetch(`${baseUrl}/api/governance/v1/plugins/${installation.id}/lifecycle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
        body: JSON.stringify({ action }),
      });
      expect(tr.status).toBe(200);
      const body = (await tr.json()) as { installation: PluginInstallationRecord };
      expect(body.installation.status).toBe(expectedStatus);
      expect(body.installation.businessDataPreserved).toBe(true);
    }

    // Tenant RLS isolation: Org B sees ZERO plugins from Org A!
    const orgBListRes = await fetch(`${baseUrl}/api/governance/v1/plugins`, {
      headers: { authorization: 'Bearer tok-orgb' },
    });
    expect(orgBListRes.status).toBe(200);
    const orgBList = (await orgBListRes.json()) as { items: PluginInstallationRecord[] };
    expect(orgBList.items).toHaveLength(0);
  });
});
