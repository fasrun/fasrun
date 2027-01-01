// Integration test verifying SF-9 T001 plugin governance PostgreSQL migrations (RLS + platform trusted publisher),
// HTTP APIs with RBAC + SoD, @fasrun/plugin-runtime WASM/container/in-process isolation, and deploy/plugin-runner Helm manifests
// (SF-9 T001, D-1, R-platform-023.S1, R-platform-023.S2, TC-PLG-003, TC-PLG-004, TC-PLG-005, TC-PLG-007, TC-PLG-009).
import { createPluginGovernanceRepository, createPluginGovernanceService } from '@fasrun/plugin-governance-backend';
import { createCapabilityRegistry, parsePluginManifest } from '@fasrun/plugin-runtime';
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

    const team = await dirRepo.createTeam({ orgId: orgA.id, name: '研发', slug: 'dev', createdBy: 'sys' });
    const member = await dirRepo.createMember({
      orgId: orgA.id,
      name: '成员',
      email: 'member@plg.test',
      createdBy: 'sys',
    });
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
      [orgA.id, member.id, 'member'],
      [orgA.id, teamLead.id, 'security_admin'],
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

    for (const { id: memberId } of [member, teamLead])
      await dirRepo.addMemberToTeam({ orgId: orgA.id, teamId: team.id, memberId, createdBy: 'sys' });
    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const tokens = new Map<string, { memberId: string; orgId: string }>([
      ['tok-member', { orgId: orgA.id, memberId: member.id }],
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

    const capabilities = createCapabilityRegistry();
    const invoked: string[] = [];
    capabilities.registerCapability({
      extensionPoint: 'entry.workbench_card',
      capabilityId: 'quality',
      contractVersion: '1.0',
      pluginName: 'acme-sandbox-check',
      pluginVersion: '1.0.0',
      invoke: (method, input, ctx) => {
        invoked.push(method);
        expect(ctx.orgId).toBe(orgA.id);
        expect(input).toMatchObject({ teamId: team.id });
        return Promise.resolve([{ type: 'status', tone: 'success', label: '就绪' }]);
      },
    });
    const host = createCoreHost({
      pluginCapabilities: () => capabilities,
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

    const call = async (path: string, actor = 'org', payload?: Record<string, unknown>, expected = 200) => {
      const res = await host.backend.server.inject({
        url: '/api/governance/v1/plugins' + path,
        method: payload ? (path.endsWith('/config') ? 'PUT' : 'POST') : 'GET',
        headers: { authorization: 'Bearer tok-' + actor },
        ...(payload ? { payload } : {}),
      });
      expect(res.statusCode, res.body.slice(0, 300)).toBe(expected);
      return res;
    };
    const dashboard = (actor: string, write = false) =>
      host.backend.server.inject({
        url: '/api/entry/v1/teams/' + team.id + '/dashboard-layout',
        method: write ? 'PUT' : 'GET',
        headers: { authorization: 'Bearer tok-' + actor, 'x-fasrun-team-id': team.id },
        ...(write ? { payload: { layout: [{ id: 'running', wide: true }] } } : {}),
      });
    expect((await dashboard('member', true)).statusCode).toBe(403);
    const saved = await dashboard('lead', true);
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await dashboard('lead')).json()).toEqual({ layout: [{ id: 'running', wide: true }] });
    expect((await dashboard('orgb')).statusCode).toBe(403);
    const getPlugins = async () => (await call('', 'sec')).json<{ items: PluginInstallationRecord[] }>().items;
    const items = await getPlugins();
    expect(items).toHaveLength(6);
    expect(items.filter((p) => p.status === 'running')).toHaveLength(3);
    expect(items.filter((p) => p.status === 'stopped')).toHaveLength(3);
    expect(
      items.every((p) => p.manifest['builtIn'] && p.trustedPublisher && p.installedBy === 'system:builtin-plugin'),
    ).toBe(true);
    const service = createPluginGovernanceService({
      repository: createPluginGovernanceRepository(createDatabaseService(pool, 'governance')),
      audit,
    });
    expect(await service.listTrustedPublishers()).toContainEqual(expect.objectContaining({ publisher: 'Fasrun 官方' }));
    const linear = items.find((p) => p.pluginName.endsWith('linear-ticket'))!;
    const lc = '/' + linear.id + '/lifecycle',
      cfg = '/' + linear.id + '/config';
    await call(lc, 'org', { action: 'start' }, 422);
    await call(cfg, 'org', {
      scopeType: 'organization',
      scopeRefId: orgA.id,
      values: { workspaceKey: 'acme', apiKeyRef: 'linear.key' },
    });
    await call(cfg, 'org', { scopeType: 'team', scopeRefId: team.id, values: { teamKey: 'ENG' } });
    await call(cfg, 'org', { scopeType: 'project', scopeRefId: 'proj', values: { syncComments: false } });
    expect((await call(cfg + '?teamId=' + team.id + '&projectId=proj')).json()).toMatchObject({
      effectiveValues: { workspaceKey: 'acme', apiKeyRef: 'linear.key', teamKey: 'ENG', syncComments: false },
    });
    await call(lc, 'org', { action: 'start' });
    await call(lc, 'org', { action: 'stop' });
    await call(lc, 'org', { action: 'uninstall' }, 409);
    const custom = items.find((p) => p.pluginName.endsWith('custom-workbench-card'))!;
    const config = '/' + custom.id + '/config';
    await call(config, 'org', { scopeType: 'team', scopeRefId: 'invalid', values: {} }, 403);
    await call(config, 'org', { scopeType: 'organization', scopeRefId: orgA.id, values: { cardTitle: '全员公告' } });
    await call(config, 'org', {
      scopeType: 'team',
      scopeRefId: team.id,
      values: { cardTitle: '研发公告', quickLinks: '工作|/works\n恶意|javascript:alert(1)\n外站|//evil.test' },
    });
    const cards = async (suffix = '') =>
      (await call('/workbench-cards' + suffix)).json<{ items: { title: string }[] }>().items;
    expect(await cards()).toContainEqual(expect.objectContaining({ title: '全员公告' }));
    expect(await cards('?teamId=' + team.id)).toContainEqual(
      expect.objectContaining({ title: '研发公告', quickLinks: [{ label: '工作', url: '/works' }] }),
    );
    await call('/' + custom.id + '/lifecycle', 'org', { action: 'stop' });
    await service.seedBuiltInPlugins(orgA.id);
    expect(await cards()).toHaveLength(1);
    expect((await call(config, 'sec')).json()).toMatchObject({ effectiveValues: { cardTitle: '全员公告' } });
    await call('/requests', 'member', undefined, 403);
    const catalog = (await call('/catalog', 'sec')).json<{
      items: { installed: boolean; source: string; artifactRef: string; manifest: Record<string, unknown> }[];
    }>().items;
    expect(catalog.filter((x) => !x.installed)).toHaveLength(3);
    for (const x of catalog) parsePluginManifest(x.manifest);
    const eco = catalog.find((x) => !x.installed)!;
    const created = (
      await call(
        '/requests',
        'lead',
        { kind: 'install', source: eco.source, artifactRef: eco.artifactRef, manifest: eco.manifest },
        201,
      )
    ).json<{ request: PluginReviewRequestRecord }>().request;
    const reqPath = '/requests/' + created.id;
    const notices = async (recipientMemberId: string) =>
      (await host.todoNotificationService.listNotifications({ orgId: orgA.id, recipientMemberId })).map(
        (n) => n.actionUrl,
      );
    const dest = '/todos?proposal=plugin_review/' + created.id;
    expect(await notices(secAdmin.id)).toContain(dest);
    expect(await notices(teamLead.id)).not.toContain(dest);
    await call(reqPath + '/security-review', 'lead', { decision: 'approve' }, 403);
    await call(reqPath + '/security-review', 'sec', { decision: 'approve' });
    expect(await notices(orgAdmin.id)).toContain(dest);
    await call(reqPath + '/approve', 'org', { decision: 'approve' });
    expect(await notices(teamLead.id)).toContain('/admin/plugins');
    expect((await call('/requests', 'sec')).json()).toMatchObject({
      items: [{ requestedByName: teamLead.name, securityReviewedByName: secAdmin.name, approvedByName: orgAdmin.name }],
    });
    const manifest = {
      name: 'acme-sandbox-check',
      capabilities: [
        {
          extensionPoint: 'entry.workbench_card',
          capabilityId: 'quality',
          methodMap: { read: 'read', check: 'check' },
        },
      ],
      extensions: [
        {
          kind: 'workbench_card',
          id: 'health',
          requiredPermissions: ['work.view'],
          card: {
            title: '检查',
            dataBinding: { endpoint: '/api/quality', teamScoped: true },
            sections: [
              {
                type: 'actions',
                items: [
                  { label: '检查', actionId: 'check', kind: 'invoke_capability', permissionPoint: 'acme.run_check' },
                ],
              },
            ],
          },
        },
      ],
      settingsSections: [
        { key: 'team', title: '团队', scope: 'team', fieldKeys: ['severity'], permissionPoint: 'acme.run_check' },
      ],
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

    const card = (actor: string, actionId?: string) =>
      host.backend.server.inject({
        url: '/api/governance/v1/plugins/' + installation.id + '/cards/health',
        method: actionId ? 'POST' : 'GET',
        headers: { authorization: 'Bearer tok-' + actor, 'x-fasrun-team-id': team.id },
        ...(actionId ? { payload: { actionId } } : {}),
      });
    expect((await card('lead')).statusCode).toBe(403);
    await call('/' + installation.id + '/lifecycle', 'org', { action: 'enable' });
    const read = await card('lead');
    expect(read.statusCode, read.body).toBe(200);
    expect(read.json()).toMatchObject([{ label: '就绪' }]);
    expect((await card('lead', 'other')).statusCode).toBe(403);
    expect((await card('org', 'check')).statusCode).toBe(403);
    expect((await card('lead', 'check')).statusCode).toBe(200);
    expect(invoked).toEqual(['read', 'check']);
    const scopedConfig = '/' + installation.id + '/config';
    await call(scopedConfig, 'lead', { scopeType: 'team', scopeRefId: team.id, values: { severity: 'high' } });
    expect((await call(scopedConfig + '?teamId=' + team.id, 'lead')).json()).toMatchObject({
      effectiveValues: { severity: 'high' },
    });
    expect((await call(scopedConfig + '?teamId=' + team.id, 'org')).json()).toMatchObject({ visibleKeys: [] });
    const upgrade = (
      await call(
        '/requests',
        'lead',
        {
          kind: 'upgrade',
          source: 'npm',
          artifactRef: '@acme/sandbox-check@1.1.0',
          manifest: { ...manifest, version: '1.1.0' },
        },
        201,
      )
    ).json<{ request: PluginReviewRequestRecord }>().request;
    await call('/requests/' + upgrade.id + '/approve', 'org', { decision: 'approve' });
    expect((await call('/' + installation.id + '/lifecycle', 'org', { action: 'rollback' })).json()).toMatchObject({
      installation: { version: '1.0.0', manifest: { version: '1.0.0' }, artifactRef: '@acme/sandbox-check@1.0.0' },
    });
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
    expect(orgBList.items).toHaveLength(6);
    expect(orgBList.items.some((p) => ['acme-sandbox-check', created.pluginName].includes(p.pluginName))).toBe(false);
  });
});
