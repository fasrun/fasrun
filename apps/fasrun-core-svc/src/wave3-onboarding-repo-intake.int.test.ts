// TC-ONB-001 · R-orchestration-013. Only the upstream GitHub HTTP protocol is stubbed.
import { createHmac, generateKeyPairSync, randomBytes, verify } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  type Backend,
} from '@fasrun/backend-defaults';
import { createIdentityDirectoryRepository, runStartupBootstrap } from '@fasrun/plugin-identity-backend';
import { bootstrapOrganizationDefaults, createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import { createGovernanceRepository } from '@fasrun/plugin-governance-backend';
import { createEnvironmentRepository } from '@fasrun/plugin-environment-backend';
import { createConnectStoreRepository } from '@fasrun/plugin-connect-backend';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { it, expect, inject } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

it('TC-ONB-001 bootstraps isolated tenants, pins GitHub specs and admits direct and signed/pulled works once', async () => {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const storage = mkdtempSync(join(tmpdir(), 'fasrun-onb-'));
  const logger = pino({ level: 'silent' });
  const random = () => randomBytes(32).toString('hex');
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const appToken = random(),
    appRepo = 'owner/app-project';
  let exchanges = 0;
  let repositoryAvailable = true;
  const token = random(),
    webhookSecret = random(),
    internal = random(),
    repo = 'owner/project';
  const sha = 'a'.repeat(40),
    specSha = 'b'.repeat(40);
  const issue = (number: number, user = 42) => ({
    id: 100 + number,
    number,
    title: '修复 ' + number,
    state: 'open',
    user: { id: user, login: 'same-login' },
    body: 'test',
  });
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://127.0.0.1').pathname;
    const bearer = req.headers.authorization ?? '';
    if (path === '/app/installations/12/access_tokens' && req.method === 'POST') {
      const [header, claims, signature] = bearer.slice(7).split('.');
      if (
        claims &&
        signature &&
        verify('RSA-SHA256', Buffer.from(header + '.' + claims), keys.publicKey, Buffer.from(signature, 'base64url'))
      ) {
        exchanges++;
        res.writeHead(201, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ token: appToken }));
        return;
      }
    }
    if (path === '/repos/' + appRepo && bearer === 'Bearer ' + appToken) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ full_name: appRepo, default_branch: 'main' }));
      return;
    }
    const base = '/repos/' + repo;
    const blob = (text: string) => ({ encoding: 'base64', content: Buffer.from(text).toString('base64') });
    const endpoints: Record<string, unknown> = {
      [base]: { full_name: repo, default_branch: 'trunk' },
      [base + '/commits/trunk']: { sha },
      [base + '/git/trees/' + sha]: {
        truncated: false,
        tree: [
          { type: 'blob', path: 'Fasfile', sha },
          { type: 'blob', path: 'fasrun/specs/orders/spec.md', sha: specSha },
        ],
      },
      [base + '/git/blobs/' + sha]: blob(readFileSync(join(root, 'Fasfile'), 'utf8')),
      [base + '/git/blobs/' + specSha]: blob(
        '## Requirements\n### Requirement: R-orders-001 订单校验\n订单必须校验。\n#### Scenario: R-orders-001.S1 校验通过\n- WHEN 输入合法\n- THEN 创建订单\n',
      ),
      [base + '/issues']: [issue(1), issue(2), issue(3, 77), { ...issue(4), pull_request: {} }],
    };
    res.writeHead(
      repositoryAvailable && req.headers.authorization === 'Bearer ' + token && endpoints[path] ? 200 : 404,
      {
        'content-type': 'application/json',
      },
    );
    res.end(JSON.stringify(endpoints[path] ?? {}));
  });
  let core: CoreHost | undefined, connect: Backend | undefined;
  try {
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(root) });
    const database = createDatabaseService(pool, 'identity');
    const owners = { createEnvironmentRepository, createGovernanceRepository };
    const setup = () =>
      runStartupBootstrap(
        { orgName: '灵控智能', orgSlug: 'lingkong' },
        {
          database,
          password: random(),
          masterKey32: randomBytes(32),
          audit: createPostgresAuditService(pool),
          initializeDefaults: (tx, id) => bootstrapOrganizationDefaults(tx, id, owners),
        },
      );
    const { plan } = await setup();
    const orgId = plan.organization.id,
      teamId = plan.team.id;
    const memberId = plan.accounts.find((a) => a.role === 'org_admin')!.memberId;
    const platform = plan.accounts.find((a) => a.role === 'platform_admin')!.memberId;
    const knowledge = createKnowledgeRepository(createDatabaseService(pool, 'knowledge'));
    const templates = await knowledge.listProcessTemplates(orgId);
    expect(templates.map((t) => t.templateKey)).toEqual(
      expect.arrayContaining(['std-feature-flow', 'fast-bugfix-flow', 'legacy-onboarding-flow']),
    );
    await knowledge.upsertGuideline({
      orgId,
      teamId: null,
      category: 'general',
      slug: 'code-review',
      title: '自定义评审',
      contentMarkdown: '保留我的修改',
      createdBy: memberId,
    });
    await setup();
    expect(await knowledge.listProcessTemplates(orgId)).toEqual(templates);
    expect(await knowledge.listGuidelines(orgId)).toContainEqual(expect.objectContaining({ title: '自定义评审' }));
    expect(await createEnvironmentRepository(database).listEnvTemplates(orgId)).toHaveLength(1);
    expect(await createGovernanceRepository(database).listBudgetPolicies(orgId)).toHaveLength(1);
    await createIdentityDirectoryRepository(database).upsertExternalAccountLink({
      orgId,
      provider: 'github',
      externalUserId: '42',
      externalUsername: 'same-login',
      memberId,
      status: 'linked',
      createdBy: memberId,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const local = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const connectModule = new URL('../../fasrun-connect-svc/src/host.ts', import.meta.url);
    const { createConnectHost } = (await import(connectModule.href)) as {
      createConnectHost: (options: {
        env: Record<string, string>;
        logger: typeof logger;
        githubFetch: typeof fetch;
      }) => { backend: Backend };
    };
    const socket = createServer();
    await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve));
    const port = (socket.address() as AddressInfo).port;
    await new Promise<void>((resolve) => socket.close(() => resolve()));
    core = createCoreHost({
      logger,
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internal,
        FASRUN_CORE_STORAGE_DIR: storage,
        FASRUN_CORE_CONNECT_URL: 'http://127.0.0.1:' + port,
      },
      auth: {
        authenticate: (id) => Promise.resolve({ orgId, principalId: id, memberId: id, kind: 'member' }),
        authorize: ({ principal, permission }) =>
          Promise.resolve({
            allowed: permission !== 'integration.manage' || principal.memberId === platform,
          }),
      },
    });
    await core.backend.start();
    const api = core.backend.server;
    const url = await api.listen({ host: '127.0.0.1', port: 0 });
    connect = createConnectHost({
      env: {
        FASRUN_CONNECT_CORE_URL: url,
        FASRUN_CONNECT_INTERNAL_TOKEN: internal,
        FASRUN_CONNECT_MASTER_KEY: randomBytes(32).toString('base64'),
      },
      logger,
      githubFetch: (input, init) =>
        fetch(
          (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).replace(
            'https://api.github.com',
            local,
          ),
          init,
        ),
    }).backend;
    await connect.start();
    await connect.server.listen({ host: '127.0.0.1', port });
    async function request<T = unknown>(path: string, payload?: object, actor = memberId, status = 200) {
      const response = await api.inject({
        method: payload ? 'POST' : 'GET',
        url: '/api/' + path,
        headers: { authorization: 'Bearer ' + actor },
        ...(payload ? { payload } : {}),
      });
      expect([token, webhookSecret, appToken, 'PRIVATE KEY'].some((secret) => response.body.includes(secret))).toBe(
        false,
      );
      expect(response.statusCode, response.statusCode === status ? '' : response.body.slice(0, 450)).toBe(status);
      return response.json<T>();
    }
    const second = await request<{ organization: { orgId: string } }>(
      'identity/v1/platform/organizations',
      {
        name: '第二组织',
        slug: 'org-two',
        firstAdminName: '管理',
        firstAdminEmail: 'admin@second.test',
        initialMonthlyBudgetUsd: 800,
        maxPatDays: 45,
      },
      platform,
      201,
    );
    const other = second.organization.orgId;
    expect(await knowledge.listProcessTemplates(other)).toHaveLength(templates.length);
    const integrations = 'connect/v1/integrations/',
      works = 'orchestration/v1/works';
    const payload = { repo, title: '创建订单', teamId, projectId: 'orders' };
    await request(works, payload, memberId, 422);
    await request(integrations + 'github', { repo, token }, memberId, 403);
    const { id } = await request<{ id: string }>(
      integrations + 'github',
      { repo, token, webhookSecret },
      platform,
      201,
    );
    const store = createConnectStoreRepository(createDatabaseService(pool, 'connect'));
    const app = await request<{ id: string }>(
      integrations + 'github',
      {
        repo: appRepo,
        appId: '34',
        installationId: '12',
        privateKey: keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      },
      platform,
      201,
    );
    await request(integrations + app.id + '/verify', {}, platform);
    expect(exchanges).toBe(2);
    const appSecrets = await store.listEnvelopes(orgId, app.id);
    expect(appSecrets.map((e) => e.secretKind)).toEqual(['private_key']);
    expect(JSON.stringify([appSecrets, await store.findIntegrationById(orgId, app.id)]).includes('PRIVATE KEY')).toBe(
      false,
    );
    const envelopes = await store.listEnvelopes(orgId, id);
    expect(envelopes.map((e) => e.secretKind).sort()).toEqual(['access_token', 'webhook_secret']);
    expect(envelopes.every((e) => e.ciphertext && e.encryptedDek)).toBe(true);
    const stored = JSON.stringify([envelopes, await store.findIntegrationById(orgId, id)]);
    expect(stored.includes(token) || stored.includes(webhookSecret)).toBe(false);
    expect(await store.listEnvelopes(other, id)).toHaveLength(0);
    repositoryAvailable = false;
    await request(integrations + id + '/verify', {}, platform, 422);
    expect((await store.findIntegrationById(orgId, id))?.healthStatus).toBe('degraded');
    repositoryAvailable = true;
    await request(integrations + id + '/verify', {}, platform);
    expect((await store.findIntegrationById(orgId, id))?.healthStatus).toBe('healthy');
    await request(
      'knowledge/v1/repos/connect',
      { repo, integrationId: id, teamId, autonomyLevel: 'L3' },
      memberId,
      422,
    );
    expect(await request('knowledge/v1/repos/connect', { repo, integrationId: id, teamId })).toMatchObject({
      specCount: 1,
    });
    await request('knowledge/v1/repos/sync', { repo });
    expect((await request<{ readOnly: boolean }>('knowledge/v1/fasfile?repo=' + repo)).readOnly).toBe(true);
    expect(JSON.stringify(await request('spec/v1/current?repo=' + repo))).toContain('R-orders-001');
    const created = await request<{ work: { id: string } }>(works, payload, memberId, 201);
    expect(
      (await request<{ authorizationRecordId: string }>(works + '/' + created.work.id)).authorizationRecordId,
    ).toMatch(/^auth_/);
    const raw = JSON.stringify({ action: 'opened', repository: { full_name: repo }, issue: issue(1) });
    const webhook = (signature: string) =>
      connect!.server.inject({
        url: '/webhooks/github?orgId=' + orgId + '&integrationId=' + id,
        method: 'POST',
        payload: raw,
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': 'sha256=' + signature,
          'x-github-delivery': 'delivery-one',
          'x-github-event': 'issues',
        },
      });
    expect((await webhook(random())).statusCode).toBe(401);
    const signature = createHmac('sha256', webhookSecret).update(raw).digest('hex');
    const result = await webhook(signature);
    expect(result.statusCode, result.body).toBe(200);
    expect((await webhook(signature)).statusCode).toBe(200);
    const pull = () => request<{ accepted: number }>(integrations + id + '/sync-issues', { repo, labels: ['bug'] });
    expect(await pull()).toMatchObject({ accepted: 1, pending: 1 });
    expect((await pull()).accepted).toBe(0);
    const list = await request<{ items: unknown[] }>(works);
    expect(await request('entry/v1/workbench-summary')).toMatchObject({
      orgId,
      memberId,
      activeWorks: list.items.length,
      repositories: 1,
      pendingTodos: 3,
      onlineNodes: 0,
      totalNodes: 0,
    });
    expect(list.items).toHaveLength(3);
    expect(list.items).toContainEqual(
      expect.objectContaining({
        externalUrl: 'https://github.com/owner/project/issues/1',
        authorizationRecordId: expect.stringMatching(/^auth_/) as unknown,
      }),
    );
    const todos = (await request<{ items: { id: string }[] }>('entry/v1/todos')).items;
    expect(todos).toHaveLength(3);
    await request('entry/v1/todos/' + todos[0]!.id + '/resolve', {
      selectedOptionId: 'confirm',
      decision: 'answer',
      channel: 'workbench',
    });
    expect((await request<{ items: unknown[] }>('entry/v1/todos?status=pending')).items).toHaveLength(2);
    expect(await request('entry/v1/workbench-summary')).toMatchObject({ pendingTodos: 2 });
    const notices = (await request<{ items: { id: string }[] }>('entry/v1/notifications')).items;
    expect(notices).toHaveLength(3);
    await request('entry/v1/notifications/' + notices[0]!.id + '/read', {});
    expect((await request<{ unreadCount: number }>('entry/v1/notifications')).unreadCount).toBe(2);
    await createIdentityDirectoryRepository(database).upsertExternalAccountLink({
      orgId,
      provider: 'github',
      externalUserId: '77',
      memberId,
      status: 'linked',
      createdBy: memberId,
    });
    expect(await pull()).toMatchObject({ accepted: 1, pending: 0 });
    expect((await pull()).accepted).toBe(0);
    expect((await request<{ items: unknown[] }>(works)).items).toHaveLength(4);
    expect(await knowledge.listRepoSettings(other)).toHaveLength(0);
    expect(await core.orchestrationRepository.listWorks(other)).toHaveLength(0);
  } finally {
    await connect?.stop();
    await core?.stop();
    server.close();
    await pool.end();
    await db.drop();
    rmSync(storage, { recursive: true, force: true });
  }
});
