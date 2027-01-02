import { createEntryTodoNotificationRepository } from '@fasrun/plugin-entry-backend';
import { ExecutionNodeDeclarationSchema } from '@fasrun/plugin-environment-common';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { createCoreConnectWritebackService } from '@fasrun/plugin-connect-backend';
import type { ExecuteWritebackRequest } from '@fasrun/plugin-connect-common';
import { createLocalFileStorage } from '@fasrun/backend-defaults';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import { createEntrySearchRepository } from '@fasrun/plugin-entry-backend';
import { generateEphemeralMtlsCerts } from './test-mtls.js';
import { createNodeGrpcClient, collectE2eVisualEvidence } from '@fasrun/plugin-environment-backend';
import { vi } from 'vitest';
import { createSpecRepository, syncCurrentSpecs } from '@fasrun/plugin-spec-backend';
import { defaultMappings, type IntegrationHealthOverview } from '@fasrun/plugin-connect-common';
// TC-ONB-001 · R-orchestration-013. Stub upstream GitHub, Jira and Feishu HTTP responses.
import { execFileSync } from 'node:child_process';
import { readGitRemote, type GitReader } from '@fasrun/plugin-connect-backend';
import { createHmac, generateKeyPairSync, randomBytes, verify } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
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
import { newId } from '@fasrun/contracts-core';
import {
  createIdentityDirectoryRepository,
  createAuthorizationRepository,
  teamUserGroups,
  createRbacRepository,
  runStartupBootstrap,
} from '@fasrun/plugin-identity-backend';
import { bootstrapOrganizationDefaults, createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import { createGovernanceRepository } from '@fasrun/plugin-governance-backend';
import { createEnvironmentRepository, createNodeRegistryService } from '@fasrun/plugin-environment-backend';
import {
  memberOAuthStore,
  createConnectStoreRepository,
  createModelCallRepository,
} from '@fasrun/plugin-connect-backend';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { it, expect, inject } from 'vitest';
import { createControlledAutopilotPreview, createCoreHost, type CoreHost } from './host.js';
import { parseTrunk } from './trunk-parser.js';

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
  let testReadable = false;
  let batchReads = 0;
  let legacySnapshot = false;
  const parse = vi.fn((files: Record<string, string>) =>
    process.env.FASRUN_TRUNK_PARSER
      ? parseTrunk(files)
      : Promise.resolve(Object.fromEntries(Object.keys(files).map((path) => [path, []]))),
  );
  let collaborationAvailable = true;
  const replacement = random();
  const token = random(),
    webhookSecret = random(),
    internal = random(),
    repo = 'owner/project';
  const sha = 'a'.repeat(40),
    specSha = 'b'.repeat(40);
  const ordersMarkdown =
    '## Requirements\n### Requirement: R-orders-001 订单校验\n订单必须校验。\n#### Scenario: R-orders-001.S1 校验通过\n- WHEN 输入合法\n- THEN 创建订单\n';
  const issue = (number: number, user = 42) => ({
    id: 100 + number,
    number,
    title: '修复 ' + number,
    state: 'open',
    user: { id: user, login: 'same-login' },
    body: 'test',
  });
  const tempDirs: string[] = [];
  const certs = generateEphemeralMtlsCerts(tempDirs);
  let bio = '';
  const comments = new Set<string>();
  const gatewayAdmin = randomBytes(24).toString('hex');
  let issueRequests = 0;
  let issued = 0,
    unconfigured = false;
  const revoked = new Set<string>();
  const receivedKeys = new Set<string>();
  let commitSha = '',
    readonlyWork = '',
    ciReady = false;
  // Wave 3 exercises manual specification approval. Wave 4 opts in through stepExecutors.
  const fixturePolicy = readFileSync(join(root, 'Fasfile'), 'utf8') + '\nspec_first: false\n';
  const publishRepo = join(storage, 'publish.git');
  let pull: Record<string, unknown> | undefined;
  let solo = false;
  let externalReview: number | undefined;
  let requireReview = false;
  let selfAuthored = false;
  let oauthEnabled = false;
  let oauthTrigger = false;
  let refreshCount = 0;
  const approvals: unknown[] = [];
  const access = 'mock-user-' + randomBytes(10).toString('hex');
  const refreshToken = 'mock-refresh-' + randomBytes(10).toString('hex');
  let wave4 = false,
    reviewRequested = false,
    repairChecksPassed = false,
    mergedSpec = false;
  let archiveUnavailable = false;
  const mergedArchives = new Set<string>();
  const prs = new Map<
    string,
    { number: number; head: { ref: string; sha: string }; base: { ref: string }; title: string }
  >();
  const stages: { payload: Record<string, unknown>; complete: (result: object) => void }[] = [];

  const aiComments: string[] = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url!, 'http://127.0.0.1').pathname;
    if (path.startsWith('/admin/v1/keys')) {
      if (req.headers.authorization !== 'Bearer ' + gatewayAdmin) {
        res.writeHead(401);
        res.end();
        return;
      }
      if (path.endsWith('/revoke')) {
        revoked.add(path.split('/')[4]!);
        res.end(
          JSON.stringify({
            revokedAt: new Date().toISOString(),
            usage: { promptTokens: 2, completionTokens: 3, estimatedCostCents: 1 },
          }),
        );
      } else {
        const keyId = 'key-' + ++issued;
        let requestBody = '';
        req.on('data', (chunk) => {
          requestBody += chunk;
        });
        req.on('end', () => {
          res.end(
            JSON.stringify({
              keyId,
              apiKey: 'fixture-' + keyId,
              allowedModels: (JSON.parse(requestBody) as { allowedModels: string[] }).allowedModels,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            }),
          );
        });
      }
      return;
    }
    if (path.startsWith('/repo.git/')) {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('reader:' + token).toString('base64')) {
        res.writeHead(403);
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const response = execFileSync('git', ['http-backend'], {
          input: Buffer.concat(chunks),
          env: {
            PATH: process.env.PATH,
            GIT_HTTP_EXPORT_ALL: '1',
            GIT_PROJECT_ROOT: storage,
            PATH_INFO: path,
            REQUEST_METHOD: req.method,
            QUERY_STRING: req.url!.split('?')[1] ?? '',
            CONTENT_TYPE: req.headers['content-type'] ?? '',
            CONTENT_LENGTH: req.headers['content-length'] ?? '',
            REMOTE_ADDR: '127.0.0.1',
            HTTP_GIT_PROTOCOL: (req.headers['git-protocol'] as string) ?? '',
          },
        });
        const end = response.indexOf('\r\n\r\n');
        for (const header of response.subarray(0, end).toString().split('\r\n')) {
          const colon = header.indexOf(':');
          if (colon > 0) res.setHeader(header.slice(0, colon), header.slice(colon + 1).trim());
        }
        res.end(response.subarray(end + 4));
      });
      return;
    }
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
    if (path === '/installation/repositories' && bearer === 'Bearer ' + appToken) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ repositories: [{ full_name: 'fasrun/app-a' }] }));
      return;
    }
    if (path === '/repos/' + appRepo && bearer === 'Bearer ' + appToken) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ full_name: appRepo, default_branch: 'main' }));
      return;
    }
    const currentRepo = /^\/repos\/(fasrun\/(?:app-a|special-repo|app-b))(?:\/|$)/.exec(path)?.[1] ?? repo;
    const base = '/repos/' + currentRepo;
    if (path === '/users/same-login') {
      res.end(JSON.stringify({ id: 42, login: 'same-login', bio }));
      return;
    }
    const send = (value: unknown) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(value));
    };
    if (wave4 && path.startsWith(base + '/')) {
      const route = path.slice(base.length);
      const shaAt = (ref: string) =>
        execFileSync('git', ['--git-dir=' + publishRepo, 'rev-parse', ref])
          .toString()
          .trim();
      const snapshot = (pr: NonNullable<ReturnType<typeof prs.get>>) => {
        const merged = (mergedSpec && pr.number === 216) || mergedArchives.has(pr.head.ref);
        return {
          ...pr,
          id: 123000 + pr.number,
          user: { login: 'writer' },
          head: { ...pr.head, sha: shaAt(pr.head.ref), repo: { full_name: currentRepo } },
          state: merged ? 'closed' : 'open',
          merged,
          updated_at: new Date().toISOString(),
        };
      };
      if (route === '/pulls' && req.method === 'GET' && req.url?.includes('head=')) {
        const head = new URL(req.url, 'http://127.0.0.1').searchParams.get('head')!.split(':')[1]!;
        const pr = prs.get(head);
        send(pr ? [snapshot(pr)] : []);
        return;
      }
      if (route === '/pulls' && req.method === 'POST') {
        let body = '';
        req.on('data', (c) => {
          body += c;
        });
        req.on('end', () => {
          const data = JSON.parse(body) as { head: string; base: string; title: string };
          if (archiveUnavailable && data.head.endsWith('-archive')) {
            res.writeHead(422);
            res.end('{}');
            return;
          }
          const pr = {
            number: 216 + prs.size,
            head: { ref: data.head, sha: shaAt(data.head) },
            base: { ref: data.base },
            title: data.title,
          };
          prs.set(data.head, pr);
          send(snapshot(pr));
        });
        return;
      }
      const existing = [...prs.values()].find((p) => route === '/pulls/' + p.number);
      if (existing) {
        send(snapshot(existing));
        return;
      }
      if (externalReview && route.endsWith('/reviews')) {
        const target = [...prs.values()].find((p) => route === '/pulls/' + p.number + '/reviews')!;
        send([
          {
            user: { type: 'User', login: 'reviewer', id: externalReview },
            state: 'APPROVED',
            commit_id: shaAt(target.head.ref),
          },
        ]);
        return;
      }
      if (reviewRequested && route === '/pulls/217/reviews') {
        const codePr = [...prs.values()].find((item) => item.number === 217)!;
        send([
          {
            user: { login: 'reviewer', type: 'User' },
            state: 'CHANGES_REQUESTED',
            commit_id: shaAt(codePr.head.ref),
            body: '请修复链接。token=should-be-hidden',
          },
        ]);
        return;
      }
      if (route.endsWith('/check-runs')) {
        if (solo) {
          const check_runs =
            'design-system-gates visual-regression typecheck lint format commitlint test changesets spec-first gitleaks license-check dco migration-check spec-validate trivy'
              .split(' ')
              .map((name) => ({ name, status: 'completed', conclusion: 'success' }));
          send({ check_runs, total_count: check_runs.length });
          return;
        }
        send({
          total_count: 1,
          check_runs: [
            {
              name: 'lint',
              status: 'completed',
              conclusion: reviewRequested || repairChecksPassed ? 'success' : 'failure',
              output: { title: 'lint failed', summary: 'token=should-be-hidden' },
            },
          ],
        });
        return;
      }
      if (route.endsWith('/statuses') || route.endsWith('/reviews') || route.endsWith('/comments')) {
        send(req.method === 'POST' ? { id: 5 } : []);
        return;
      }
    }
    if (path === base + '/pulls' && req.method === 'GET' && req.url?.includes('head=')) {
      if (decodeURIComponent(req.url).includes(':' + 'fasrun/' + readonlyWork + '&')) {
        res.writeHead(403);
        res.end();
        return;
      }
      send(pull ? [pull] : []);
      return;
    }
    if (path === base + '/pulls' && req.method === 'POST') {
      let body = '';
      req.on('data', (data) => {
        body += data;
      });
      req.on('end', () => {
        const data = JSON.parse(body) as { title: string; head: string; base: string };
        pull = {
          id: 123215,
          number: 215,
          user: { login: 'writer' },
          title: data.title,
          head: { ref: data.head, sha: commitSha, repo: { full_name: currentRepo } },
          base: { ref: data.base },
          state: 'open',
          merged: false,
          updated_at: new Date().toISOString(),
        };
        send(pull);
      });
      return;
    }
    if (path === base + '/pulls/215') {
      send(pull);
      return;
    }
    if (path === base + '/issues/215/comments') {
      if (req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          aiComments.push((JSON.parse(body) as { body: string }).body);
          send({ id: 999 });
        });
      } else send(aiComments.map((body) => ({ body })));
      return;
    }
    if (path === base + '/pulls/215/reviews') {
      send(
        (solo ? ['writer'] : ['writer', 'independent']).map((login) => ({
          user: { type: 'User', login },
          state: 'APPROVED',
          commit_id: commitSha,
        })),
      );
      return;
    }
    if (path === base + '/commits/' + commitSha + '/statuses') {
      send([]);
      return;
    }
    if (path === base + '/commits/' + commitSha + '/check-runs') {
      const check_runs =
        'design-system-gates visual-regression typecheck lint format commitlint test changesets spec-first gitleaks license-check dco migration-check spec-validate trivy'
          .split(' ')
          .map((name) => ({
            name,
            status: ciReady ? 'completed' : 'in_progress',
            conclusion: ciReady ? 'success' : null,
          }));
      send({ check_runs, total_count: check_runs.length });
      return;
    }
    if (path.endsWith('/comments')) {
      if (req.method === 'POST') comments.add(String(req.headers['idempotency-key']));
      res.end('[]');
      return;
    }
    const blob = (text: string) => ({ encoding: 'base64', content: Buffer.from(text).toString('base64') });
    const endpoints: Record<string, unknown> = {
      '/user': { login: 'maintainer' },
      '/orgs/fasrun': { login: 'fasrun' },
      [base]: { full_name: currentRepo, default_branch: 'trunk' },
      [base + '/commits/trunk']: { sha },
      [base + '/actions/runs']: {
        workflow_runs: [
          {
            id: 102,
            name: 'CI',
            head_sha: sha,
            head_branch: 'feature',
            event: 'push',
            updated_at: '2026-01-01T00:00:00Z',
            status: 'completed',
            conclusion: 'failure',
          },
          {
            id: 101,
            name: 'CI',
            head_sha: '0'.repeat(40),
            head_branch: 'trunk',
            event: 'push',
            updated_at: '2026-01-01T00:00:00Z',
            status: 'completed',
            conclusion: 'failure',
          },
          {
            id: 100,
            name: 'CI',
            head_sha: sha,
            head_branch: 'trunk',
            event: 'push',
            updated_at: '2026-01-01T00:00:00Z',
            status: 'completed',
            conclusion: 'success',
          },
        ],
      },
      [base + '/git/trees/' + sha]: {
        truncated: false,
        tree: [
          { type: 'blob', path: 'Fasfile', sha, size: 1000 },
          ...(currentRepo === 'fasrun/app-a'
            ? Array.from({ length: 50 }, (_, i) => ({
                type: 'blob',
                path: 'tests/' + i + '.test.ts',
                sha: 'd'.repeat(40),
                size: 90,
              }))
            : []),
          ...(currentRepo === 'fasrun/app-a' || currentRepo === 'fasrun/special-repo'
            ? [{ type: 'blob', path: 'tests/order.test.ts', sha: 'c'.repeat(40), size: 90 }]
            : []),
          { type: 'blob', path: 'fasrun/specs/orders/spec.md', sha: specSha, size: 500 },
          ...(currentRepo === 'fasrun/special-repo'
            ? [
                { type: 'blob', path: 'fasrun/changes/demo/tasks.md', sha: 'e'.repeat(40), size: 80 },
                { type: 'blob', path: 'fasrun/changes/demo/meta.yaml', sha: 'f'.repeat(40), size: 30 },
                { type: 'blob', path: 'fasrun/changes/archive/old/tasks.md', sha: '0'.repeat(40), size: 50 },
              ]
            : []),
        ],
      },
      [base + '/git/blobs/' + sha]: blob(fixturePolicy),
      [base + '/git/blobs/' + 'c'.repeat(40)]:
        currentRepo === 'fasrun/special-repo' && !testReadable
          ? null
          : currentRepo === 'fasrun/special-repo'
            ? blob('// no annotations')
            : blob('// R-orders-001.S1 TC-ORD-001 private test source'),
      [base + '/git/blobs/' + specSha]: blob(ordersMarkdown),
      [base + '/git/blobs/' + 'e'.repeat(40)]: blob('- [x] T001 测试\n- [ ] T002 开发'),
      [base + '/git/blobs/' + 'f'.repeat(40)]: blob('title: 主干变更'),
      [base + '/issues']: [issue(1), issue(2), issue(3, 77), { ...issue(4), pull_request: {} }],
    };
    res.writeHead(
      repositoryAvailable &&
        [token, replacement].some((value) => req.headers.authorization === 'Bearer ' + value) &&
        endpoints[path]
        ? 200
        : 404,
      {
        'content-type': 'application/json',
      },
    );
    res.end(JSON.stringify(endpoints[path] ?? {}));
  });
  let core: CoreHost | undefined, connect: Backend | undefined;
  try {
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(root) });
    const fixture = join(storage, 'source');
    mkdirSync(join(fixture, 'fasrun/specs/sample'), { recursive: true });
    writeFileSync(join(fixture, 'Fasfile'), fixturePolicy);
    writeFileSync(
      join(fixture, 'fasrun/specs/sample/spec.md'),
      '## Requirements\n### Requirement: R-sample-001 同步\n必须同步。\n#### Scenario: R-sample-001.S1 同步成功\n- WHEN 有变更\n- THEN 同步\n',
    );
    writeFileSync(join(fixture, 'fasrun-service.yaml'), 'name: Orders\nowner: Dev\n');
    writeFileSync(join(fixture, 'example.ts'), 'export function example() {}');
    writeFileSync(join(fixture, '.env.ts'), 'export const omitted=1');
    writeFileSync(join(fixture, 'sample.test.ts'), '// R-sample-001.S1 TC-SAMPLE-001');
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: fixture,
        env: { PATH: process.env.PATH, HOME: storage, GIT_CONFIG_NOSYSTEM: '1' },
      });
    git('init', '-q', '-b', 'release');
    git('add', '.');
    git('-c', 'user.name=test', '-c', 'user.email=test@example.test', 'commit', '-qm', 'repository');
    git('clone', '--bare', '-q', '.', join(storage, 'repo.git'));
    git('branch', 'trunk');
    git('branch', 'main');
    git('clone', '--bare', '-q', '.', publishRepo);
    const baseCommitSha = git('rev-parse', 'HEAD').toString().trim();
    writeFileSync(join(fixture, 'README.md'), 'local delivery');
    git('add', 'README.md');
    git('-c', 'user.name=test', '-c', 'user.email=test@example.test', 'commit', '-qm', 'local delivery');
    commitSha = git('rev-parse', 'HEAD').toString().trim();
    git('bundle', 'create', 'attempt.bundle', baseCommitSha + '..HEAD');
    const bundleBase64 = readFileSync(join(fixture, 'attempt.bundle')).toString('base64');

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
    const lead = plan.accounts.find((a) => a.role === 'team_lead')!.memberId;
    const platform = plan.accounts.find((a) => a.role === 'platform_admin')!.memberId;
    const security = (
      await createIdentityDirectoryRepository(database).createMember({
        orgId,
        name: '安全管理员',
        email: 'security@example.test',
        createdBy: memberId,
      })
    ).id;
    const restoreLead = async () => {
      const directory = createIdentityDirectoryRepository(database);
      const roles = createRbacRepository(database);
      await directory.reactivateMember(orgId, lead, memberId);
      expect(await roles.listActiveRoleAssignments(orgId, lead)).toHaveLength(0);
      await directory.addMemberToTeam({ orgId, teamId, memberId: lead, createdBy: memberId });
      await roles.insertRoleAssignment({
        orgId,
        memberId: lead,
        roleCode: 'team_lead',
        scopeType: 'team',
        scopeRefId: teamId,
        createdBy: memberId,
      });
    };
    const knowledge = createKnowledgeRepository(createDatabaseService(pool, 'knowledge'));
    const templates = await knowledge.listProcessTemplates(orgId);
    expect(templates).toHaveLength(6);
    expect(templates.map((t) => t.templateKey)).toEqual(
      expect.arrayContaining([
        'small-change',
        'standard-bugfix',
        'three-layer-feature',
        'clarify-first',
        'dependency-security-fix',
      ]),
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
    const envs = await createEnvironmentRepository(database).listEnvTemplates(orgId);
    expect(envs).toHaveLength(4);
    expect(envs.map((e) => e.requiredLabels)).toEqual(
      expect.arrayContaining([
        { node: '24' },
        { node: '24', postgres: '17' },
        { go: '1.24', network: 'offline' },
        { node: '24', chrome: 'true' },
      ]),
    );
    expect(await createGovernanceRepository(database).listBudgetPolicies(orgId)).toHaveLength(1);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const local = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
    const connectModule = new URL('../../fasrun-connect-svc/src/host.ts', import.meta.url);
    const { createConnectHost } = (await import(connectModule.href)) as {
      createConnectHost: (options: {
        env: Record<string, string>;
        logger: typeof logger;
        linearFetch: typeof fetch;
        feishuBitableFetch: typeof fetch;
        qualityGateFetch: typeof fetch;
        collaborationFetch: typeof fetch;
        githubFetch: typeof fetch;
        gitReader: GitReader;
        localPublishRepo: string;
      }) => { backend: Backend };
    };
    const socket = createServer();
    await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve));
    const port = (socket.address() as AddressInfo).port;
    await new Promise<void>((resolve) => socket.close(() => resolve()));
    let experimentPermissions = false;
    let hideUsage = false,
      interveneOnly = false;
    let budgetChecks = 0;
    const outbound: ExecuteWritebackRequest[] = [];
    core = createCoreHost({
      autopilotPreviewProvider: createControlledAutopilotPreview(() => {
        const source = readFileSync(join(fixture, 'example.ts'));
        return Promise.resolve({
          files: new Map([['sample.test.ts', readFileSync(join(fixture, 'sample.test.ts'))]]),
          testsTotalCount: 1,
          testsPassedCount: source.toString() === 'export function example() {}' ? 1 : 0,
          baselineMetric: 60,
        });
      }),
      trunkParser: parse,
      connectStoreClient: createCoreConnectWritebackService({
        connectGatewayUrl: 'https://connect.test',
        internalToken: internal,
        fetchFn: (path, init) => {
          expect(path).toBe('https://connect.test/internal/connect/v1/writebacks/execute');
          if (typeof init?.body !== 'string') throw Error('Expected JSON writeback body');
          outbound.push(JSON.parse(init.body) as ExecuteWritebackRequest);
          return Promise.resolve(Response.json({ receiptId: 'test-receipt' }));
        },
      }),
      nodeGrpc: {
        host: '127.0.0.1',
        port: 0,
        tls: { caCertPem: certs.caCertPem, serverCertPem: certs.serverCertPem, serverKeyPem: certs.serverKeyPem },
      },
      logger,
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internal,
        FASRUN_CORE_STORAGE_DIR: storage,
        FASRUN_CORE_CONNECT_URL: 'http://127.0.0.1:' + port,
      },
      auth: {
        authenticate: (id) =>
          Promise.resolve({
            orgId: id === platform ? PLATFORM_ORG_ID : orgId,
            principalId: id,
            memberId: id,
            kind: 'member',
          }),
        authorize: ({ principal, permission, resource }) => {
          if (experimentPermissions && permission === 'work.intervene')
            return Promise.resolve({ allowed: principal.memberId === resource?.['triggerMemberId'] });
          if (interveneOnly && permission === 'work.create') return Promise.resolve({ allowed: false });
          if (permission === 'budget.manage') {
            budgetChecks++;
            return Promise.resolve({ allowed: false });
          }
          return Promise.resolve({
            allowed:
              permission === 'cost.view'
                ? !hideUsage
                : permission === 'policy.confirm'
                  ? principal.memberId === security
                  : !['integration.manage', 'plugin.approve'].includes(permission) || principal.memberId === memberId,
          });
        },
      },
    });
    await core.backend.start();
    const api = core.backend.server;
    const url = await api.listen({ host: '127.0.0.1', port: 0 });
    let grade = 'A',
      observedAuth = '',
      gateCalls = 0;
    const linearSecret = randomBytes(24).toString('hex');
    let linearVersion = '2026-01-01T00:00:00Z';
    const tableVersions = new Map<string, number>();
    const linearComments: string[] = [];
    let linearClosed = false,
      linearAuth = false,
      tableAuth = false,
      tableError = false;
    const tableRows = new Map<string, string>(),
      tableWrites: string[] = [];
    connect = createConnectHost({
      linearFetch: async (url, init) => {
        if (url !== 'https://api.linear.app/graphql' || init?.redirect !== 'error') throw Error('Wrong target');
        linearAuth = new Headers(init.headers).get('Authorization') === linearSecret;
        const { query, variables } = (await new Response(typeof init.body === 'string' ? init.body : '').json()) as {
          query: string;
          variables: { input: { body: string; stateId: string } };
        };
        if (query.includes('commentCreate')) {
          linearComments.push(variables.input.body);
          linearVersion = new Date(Date.parse(linearVersion) + 1000).toISOString();
          return Response.json({
            data: { commentCreate: { success: true, comment: { issue: { updatedAt: linearVersion } } } },
          });
        }
        if (query.includes('issueUpdate')) {
          linearClosed = variables.input.stateId === 'done';
          linearVersion = new Date(Date.parse(linearVersion) + 1000).toISOString();
          return Response.json({
            data: { issueUpdate: { success: linearClosed, issue: { updatedAt: linearVersion } } },
          });
        }
        if (query.includes('issue(id:'))
          return Response.json({
            data: {
              issue: {
                identifier: 'ENG-123',
                updatedAt: linearVersion,
                state: { type: linearClosed ? 'completed' : 'started' },
                team: { states: { nodes: [{ id: 'done', type: 'completed' }] } },
                comments: { nodes: linearComments.map((body) => ({ body })) },
              },
            },
          });
        if (query.includes('workflowStates'))
          return Response.json({
            data: {
              teams: { nodes: [{ key: 'ENG' }] },
              workflowStates: { nodes: [{ name: 'Started' }] },
              issueLabels: { nodes: [{ name: 'bug' }] },
            },
          });
        if (query.includes('issues('))
          return Response.json({
            data: {
              issues: {
                nodes: [
                  {
                    id: 'lin1',
                    identifier: 'ENG-123',
                    updatedAt: linearVersion,
                    title: 'Linear 需求',
                    description: 'issue ' + linearSecret,
                    url: 'https://linear.app/acme/issue/ENG-123',
                    state: { type: 'started', name: 'Doing' },
                    labels: { nodes: [] },
                  },
                ],
              },
            },
          });
        return Response.json({
          data: { organization: { urlKey: 'Acme' }, teams: { nodes: [{ key: 'ENG', name: '研发' }] } },
        });
      },
      feishuBitableFetch: async (url, init) => {
        if (typeof url !== 'string') throw Error('Wrong target');
        const path = url;
        if (!path.startsWith('https://open.feishu.cn/open-apis/') || init?.redirect !== 'error')
          throw Error('Wrong target');
        if (path.includes('tenant_access_token'))
          return Response.json({ code: 0, tenant_access_token: 'tenant-access', expire: 7200 });
        if (tableError) return Response.json({ code: 999 });
        tableAuth = new Headers(init.headers).get('Authorization') === 'Bearer tenant-access';
        const success = (data: unknown) => Response.json({ code: 0, data });
        if (path.includes('/fields?')) return success({ items: [{ field_name: 'workKey' }, { field_name: 'title' }] });
        if (path.includes('search?'))
          return success({
            items: [
              { record_id: 'recNew', fields: { title: '飞书表格线索' } },
              { record_id: 'recOld', fields: { title: '关联记录', workKey: 'WRK-123' } },
            ],
          });
        const body = (await new Response(typeof init.body === 'string' ? init.body : '').json()) as {
          filter: { conditions: [{ value: [string] }] };
          fields: { workKey: string; status: string };
        };
        if (path.endsWith('search')) {
          const existing = tableRows.get(body.filter.conditions[0].value[0]);
          return success({
            items: existing ? [{ record_id: existing, last_modified_time: tableVersions.get(existing) }] : [],
          });
        }
        const { workKey, status } = body.fields;
        const existing = tableRows.get(workKey);
        if (existing && (!path.endsWith('/' + existing) || init.method !== 'PUT')) throw Error('duplicate');
        tableWrites.push(workKey + ':' + init.method + ':' + status);
        const record_id = existing ?? 'rec' + tableRows.size;
        tableRows.set(workKey, record_id);
        const modified = (tableVersions.get(record_id) ?? Date.now() + 30000) + 1000;
        tableVersions.set(record_id, modified);
        return success({ record: { record_id, last_modified_time: modified } });
      },

      qualityGateFetch: (url, init) => {
        if ((url instanceof URL ? url.href : url) !== 'https://sonar.internal/check' || init?.redirect !== 'error')
          throw Error('unexpected quality endpoint');
        observedAuth = new Headers(init.headers).get('authorization') ?? '';
        gateCalls++;
        if (grade === 'offline') throw Error('Unavailable');
        return Promise.resolve(Response.json({ grade, status: 'pass', summary: observedAuth }));
      },
      env: {
        FASRUN_CONNECT_CORE_URL: url,
        FASRUN_GITHUB_OAUTH_CLIENT_ID: 'test-app',
        FASRUN_GITHUB_OAUTH_CLIENT_SECRET: randomBytes(32).toString('hex'),
        FASRUN_CONNECT_MODEL_GATEWAY_URL: local,
        FASRUN_CONNECT_MODEL_GATEWAY_ORG_ID: orgId,
        FASRUN_CONNECT_MODEL_GATEWAY_ADMIN_TOKEN: gatewayAdmin,
        FASRUN_CONNECT_GIT_HOSTS: 'git.example.test,gitlab.example.test',
        FASRUN_CONNECT_INTERNAL_TOKEN: internal,
        FASRUN_CONNECT_MASTER_KEY: randomBytes(32).toString('base64'),
      },
      logger,
      localPublishRepo: 'file://' + publishRepo,
      gitReader: (remote, basic, snapshot, trunk) => {
        if (!remote.startsWith('https://') || !remote.endsWith('.git')) throw new Error('Invalid Git URL');
        if (remote === 'https://github.com/fasrun/app-a.git') {
          batchReads++;
          return Promise.resolve({
            repo: 'fasrun/app-a',
            branch: 'trunk',
            sha,
            fasfile: fixturePolicy,
            specFiles: { 'fasrun/specs/orders/spec.md': ordersMarkdown },
            testTraces: [
              {
                file: 'tests/order.test.ts',
                scenarioIds: ['R-orders-001.S1'],
                testCaseIds: ['TC-ORD-001'],
                passed: true,
              },
            ],
          });
        }
        return readGitRemote(local + '/repo.git', basic, snapshot, trunk).then((data) =>
          legacySnapshot ? { ...data, fasfile: '' } : data,
        );
      },
      collaborationFetch: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!collaborationAvailable || init?.redirect !== 'error')
          return Promise.resolve(new Response(null, { status: 403 }));
        if (
          url === 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal' &&
          typeof init.body === 'string' &&
          init.body.includes(token)
        ) {
          return Promise.resolve(Response.json({ code: 0, tenant_access_token: appToken, expire: 120 }));
        }
        if (
          new Headers(init.headers).get('authorization') ===
          'Basic ' + Buffer.from('example@example.test:' + token).toString('base64')
        ) {
          if (url === 'https://example.atlassian.net/rest/api/3/myself')
            return Promise.resolve(Response.json({ accountId: 'acct' }));
          if (url === 'https://example.atlassian.net/rest/api/3/project/APP')
            return Promise.resolve(Response.json({ key: 'APP' }));
        }
        return Promise.resolve(new Response(null, { status: 403 }));
      },
      githubFetch: (input, init) => {
        if (input === 'https://github.com/login/oauth/access_token') {
          if (!(init?.body instanceof URLSearchParams)) throw Error('Expected OAuth form');
          const params = init.body;
          const refresh = params.has('refresh_token');
          if (refresh) {
            expect(params.get('refresh_token')).toBe(refreshToken);
            refreshCount++;
          } else expect(params.get('code_verifier')).toHaveLength(43);
          return Promise.resolve(
            Response.json({
              access_token: refresh ? access + '-renewed' : access,
              expires_in: refresh ? 3600 : 1,
              refresh_token: refreshToken,
              refresh_token_expires_in: 86400,
            }),
          );
        }
        if (
          input === 'https://api.github.com/user' &&
          new Headers(init?.headers).get('authorization')?.startsWith('Bearer ' + access)
        )
          return Promise.resolve(
            Response.json(oauthTrigger ? { id: 42, login: 'same-login' } : { id: 877, login: 'reviewer' }),
          );
        if (typeof input === 'string' && input.endsWith('/reviews') && init?.method === 'POST') {
          if (typeof init.body !== 'string') throw Error('Expected review JSON');
          expect(new Headers(init.headers).get('authorization')).toBe('Bearer ' + access + '-renewed');
          const data = JSON.parse(init.body) as { commit_id: string };
          approvals.push(data);
          externalReview = 877;
          requireReview = false;
          return Promise.resolve(Response.json({ user: { id: 877 }, state: 'APPROVED', commit_id: data.commit_id }));
        }
        return fetch(
          (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).replace(
            'https://api.github.com',
            local,
          ),
          init,
        );
      },
    }).backend;
    connect.server.addHook('onRequest', async (req, reply) => {
      if (req.url.endsWith('/execution-keys/issue')) issueRequests++;
      if (unconfigured && req.url.endsWith('/execution-keys/ready')) return reply.send({ ready: false });
      if (unconfigured && req.url.endsWith('/execution-keys/issue')) return reply.code(404).send({ configured: false });
    });
    // Local git performs the merge immediately. Delay visibility of that merge at
    // the Connect boundary to exercise the separate approval and polling transactions.
    let queueState: 'waiting' | 'merged' | undefined;
    let queueNumber: number | undefined;
    connect.server.addHook('preSerialization', async (req, reply, payload) => {
      if (req.url !== '/internal/connect/v1/github' || reply.statusCode !== 200) return payload;
      if ((req.body as { action: string }).action === 'oauthStatus' && !oauthEnabled) return { enabled: false };
      if (selfAuthored && (req.body as { action: string }).action === 'syncPr')
        return { ...(payload as object), author: 'REVIEWER', reviewDecision: null };
      if (requireReview && (req.body as { action: string }).action === 'syncPr')
        return { ...(payload as object), reviewDecision: 'REVIEW_REQUIRED' };
      if (!queueState) return payload;
      const op = req.body as { action: string; prNumber: number };
      if (op.action === 'mergePr') queueNumber = op.prNumber;
      if (queueNumber === undefined || op.prNumber !== queueNumber) return payload;
      const merged = queueState === 'merged';
      return {
        ...(payload as object),
        state: merged ? 'closed' : 'open',
        merged,
        mergeQueued: !merged,
        mergeQueuePosition: merged ? null : 2,
      };
    });
    await connect.start();
    await connect.server.listen({ host: '127.0.0.1', port });
    async function request<T = unknown>(path: string, payload?: object, actor = memberId, status = 200) {
      const response = await api.inject({
        method:
          path.endsWith('/permission-rules/builtin.pr.merge') ||
          (payload && path.endsWith('/execution-policy')) ||
          path.endsWith('/me/preferences') ||
          path.endsWith('/mappings') ||
          path.endsWith('/settings') ||
          (payload && path.endsWith('/config')) ||
          (payload && path.endsWith('/repo-settings'))
            ? 'PUT'
            : payload
              ? 'POST'
              : 'GET',
        url: '/api/' + path,
        headers: { authorization: 'Bearer ' + actor },
        ...(payload ? { payload } : {}),
      });
      expect(
        [token, replacement, webhookSecret, appToken, access, refreshToken, 'PRIVATE KEY'].some((secret) =>
          response.body.includes(secret),
        ),
      ).toBe(false);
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
    await request(integrations + 'github', { repo, token }, platform, 403);
    const { id } = await request<{ id: string }>(
      integrations + 'github',
      { repo, token, webhookSecret },
      memberId,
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
      memberId,
      201,
    );
    await request(integrations + app.id + '/verify', {}, memberId);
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
    await request(integrations + id + '/verify', {}, memberId, 422);
    expect((await store.findIntegrationById(orgId, id))?.healthStatus).toBe('degraded');
    repositoryAvailable = true;
    expect(
      await request(
        integrations + id + '/test',
        { name: 'GitHub', scope: [repo], policies: { readOnly: false, reconciliation: true } },
        memberId,
      ),
    ).toMatchObject({ verified: true });
    expect((await store.findIntegrationById(orgId, id))?.healthStatus).toBe('healthy');
    await request(integrations + id + '/verify', {}, memberId);
    expect((await store.findIntegrationById(orgId, id))?.healthStatus).toBe('healthy');
    await request(
      'knowledge/v1/repos/connect',
      { repo, integrationId: id, teamId, autonomyLevel: 'L3' },
      memberId,
      422,
    );
    const strategyPath = 'orchestration/v1/teams/' + teamId + '/execution-policy';
    const customEnv = await core.environmentRepository.createEnvTemplate({
      orgId,
      createdBy: memberId,
      template: {
        name: '团队环境',
        templateVersion: '1.0.0',
        executorChain: [{ executor: 'agy', maxAttempts: 2 }],
        callModePreference: 'personal_first',
        allowApiFallback: false,
        requiredLabels: { node: '24' },
        allowedDomains: [],
        allowedModels: [],
        allowedTools: [],
        preHooks: [],
        postHooks: [],
        timeoutSeconds: 3270,
      },
    });
    expect(await request(strategyPath)).toMatchObject({
      policy: { defaultEnvTemplateId: null },
      orgBaseline: {
        envTemplates: expect.arrayContaining([
          expect.objectContaining({ id: customEnv.id, executorChain: ['agy'] }),
        ]) as unknown,
      },
    });
    await request(strategyPath, { defaultEnvTemplateId: customEnv.id });
    await request(strategyPath, { teamMaxConcurrency: null });
    expect(await request(strategyPath)).toMatchObject({ policy: { defaultEnvTemplateId: customEnv.id } });
    expect(await request('knowledge/v1/repos/connect', { repo, integrationId: id, teamId })).toMatchObject({
      specCount: 1,
      effectiveEnvTemplateId: customEnv.id,
    });
    expect((await knowledge.getRepoSetting(orgId, repo))?.defaultEnvTemplateId).toBeNull();
    const workOptions = 'orchestration/v1/work-create-options?' + new URLSearchParams({ teamId, repo }).toString();
    expect(await request(workOptions)).toMatchObject({ executorKey: 'agy' });
    const boundRepos = async (id: string) =>
      (await request<{ items: { id: string; referencedRepos: string[] }[] }>('environment/v1/templates')).items.find(
        (row) => row.id === id,
      )?.referencedRepos;
    expect(await boundRepos(customEnv.id)).toContain(repo);
    await request(strategyPath, { defaultEnvTemplateId: null });
    expect(await request(workOptions)).toMatchObject({ executorKey: envs[0]!.executorChain[0]!.executor });
    expect(await boundRepos(envs[0]!.id)).toContain(repo);
    expect(await boundRepos(customEnv.id)).not.toContain(repo);
    await request('knowledge/v1/repos/sync', { repo });
    expect((await request<{ readOnly: boolean }>('knowledge/v1/fasfile?repo=' + repo)).readOnly).toBe(true);
    expect(JSON.stringify(await request('spec/v1/current?repo=' + repo))).toContain('R-orders-001');
    const challenge = await request<{ mode: string; id: string; code: string }>('identity/v1/me/github/start', {});
    expect(challenge.mode).toBe('connector');
    const verifyLogin = { id: challenge.id, repo, login: 'same-login' };
    await request('identity/v1/me/github/verify', verifyLogin, memberId, 422);
    bio = challenge.code;
    expect(await request('identity/v1/me/github/verify', verifyLogin)).toEqual({ linked: true });
    await request('identity/v1/me/github/verify', verifyLogin, memberId, 410);
    const oauth = 'connect/v1/me/github-oauth';
    const authorize = async (actor: string) => {
      const { url: location } = await request<{ url: string }>(oauth + '/start', {}, actor);
      const params = new URL(location).searchParams;
      expect(params.get('code_challenge_method')).toBe('S256');
      return oauth + '/callback?code=test-code&state=' + params.get('state');
    };
    // Verify the existing personal binding before another member links a different account.
    await request(await authorize(memberId), undefined, memberId, 409);
    oauthTrigger = true;
    await request(await authorize(memberId), undefined, memberId);
    oauthTrigger = false;

    const orgPolicyPath = 'orchestration/v1/organization/execution-policy';
    const initialPolicy = await request<{
      platformBaseline: { defaultConcurrency: { orgMaxConcurrency: number; defaultTeamMaxConcurrency: number } };
    }>(orgPolicyPath);
    const { defaultConcurrency } = initialPolicy.platformBaseline;
    expect(defaultConcurrency.defaultTeamMaxConcurrency).toBeGreaterThan(0);
    expect(defaultConcurrency.defaultTeamMaxConcurrency).toBeLessThanOrEqual(defaultConcurrency.orgMaxConcurrency);
    expect(initialPolicy).toMatchObject({
      policy: {
        autopilot: {
          enabled: true,
          forceFreezeEvalFiles: true,
          requireIndependentReview: true,
          maxParallelBranchesCap: 5,
        },
      },
    });
    await request(orgPolicyPath, { autopilot: { maxIterationsCap: 6, maxParallelBranchesCap: 2 } });
    expect(
      await request(strategyPath, { autopilot: { maxIterationsCap: 12, forceFreezeEvalFiles: false } }),
    ).toMatchObject({
      policy: { autopilot: { maxIterationsCap: 6, maxParallelBranchesCap: 2, forceFreezeEvalFiles: true } },
      clampedFields: expect.arrayContaining([
        'autopilot.maxIterationsCap',
        'autopilot.forceFreezeEvalFiles',
      ]) as unknown,
    });
    await request(strategyPath, { autopilot: { maxIterationsCap: 3 } });
    expect(await request(workOptions)).toMatchObject({
      autopilot: { maxIterationsCap: 3, forceFreezeEvalFiles: true },
    });
    await request(strategyPath, { autopilot: { maxRunCostUsdCap: 1.5 } });
    hideUsage = true;
    try {
      const reset = await request(strategyPath, { autopilot: {} });
      expect(reset).toMatchObject({ hasHiddenBudgetOverride: true, policy: { autopilot: { maxIterationsCap: 6 } } });
      expect(JSON.stringify(reset)).not.toContain('maxRunCostUsdCap');
      expect(await request(strategyPath)).toMatchObject({ hasHiddenBudgetOverride: true });
      await request(strategyPath, { autopilot: { maxRunCostUsdCap: 300 } }, memberId, 403);
      await request(strategyPath, { autopilot: { enabled: true } });
    } finally {
      hideUsage = false;
    }
    expect((await request<{ autopilotOverrides: unknown }>(strategyPath)).autopilotOverrides).toEqual({
      enabled: true,
      maxRunCostUsdCap: 1.5,
    });
    expect(await request(strategyPath, { autopilot: {} })).toMatchObject({
      autopilotOverrides: {},
      policy: { autopilot: { maxIterationsCap: 6 } },
    });
    expect((await request<{ autopilotOverrides: unknown }>(strategyPath)).autopilotOverrides).toEqual({});
    expect(await request(workOptions)).toMatchObject({ autopilot: { maxIterationsCap: 6, maxParallelBranchesCap: 2 } });
    await request(
      works,
      {
        ...payload,
        autopilot: {
          enabled: true,
          verificationMode: 'ai_auto',
          metricName: 'p99',
          direction: 'minimize',
          acceptanceCriteria: '降低延迟',
          immutableEvalPaths: ['missing.spec.ts'],
        },
      },
      memberId,
      422,
    );
    const created = await request<{ work: { id: string } }>(
      works,
      {
        ...payload,
        autopilot: {
          enabled: true,
          verificationMode: 'ai_auto',
          metricName: 'p99',
          direction: 'minimize',
          acceptanceCriteria: '降低延迟',
        },
      },
      memberId,
      201,
    );
    const replayPath = 'workflow/v1/experiments/by-work/' + created.work.id;
    const experiment = await request<{ run: { id: string; frozenSha256Map: Record<string, string> } }>(replayPath);
    expect(experiment).toMatchObject({
      run: { workId: created.work.id, teamId, config: { parallelBranches: 2, stopLimits: { maxIterations: 6 } } },
      attempts: [{ status: 'baseline', attemptNo: 0 }],
    });
    const experimentUrl = 'workflow/v1/experiments/' + experiment.run.id;
    experimentPermissions = true;
    await request(experimentUrl + '/command', { command: 'pause' }, lead, 403);
    await request(experimentUrl + '/branches/1/guidance', { guidance: '对照测试' });
    await request(experimentUrl + '/command', { command: 'pause' });
    await request(experimentUrl + '/command', { command: 'resume' });
    await request(experimentUrl + '/attempts', {
      branchSlot: 1,
      executorModel: 'writer',
      reviewerModel: 'verifier',
      hypothesis: 'cache',
      metricValue: 42,
      testsPassed: true,
      reviewDecision: 'approved',
      actualSha256Map: experiment.run.frozenSha256Map,
      durationMs: 1,
      costUsd: 0.1,
    });
    for (const selectedOptionId of ['reject', 'reviewed']) {
      const { reviewId } = await request<{ reviewId: string }>(experimentUrl + '/promote-review', { note: '核验基准' });
      const todo = await core.todoNotificationService.getTodo(orgId, reviewId);
      expect(todo?.decisionCard.blockingReason).toContain('核验基准');
      const decisionPath = 'entry/v1/todos/' + reviewId + '/resolve';
      const selection = { selectedOptionId, decision: 'answer', answerText: '补充原因' };
      await request(decisionPath, selection, memberId, 403);
      expect(todo?.assigneeMemberIds[0]).toBeTruthy();
      await request(decisionPath, selection, todo!.assigneeMemberIds[0]);
      expect(await request(replayPath)).toMatchObject({
        run: { status: selectedOptionId === 'reject' ? 'paused' : 'completed' },
      });
      if (selectedOptionId === 'reject') await request(experimentUrl + '/command', { command: 'resume' });
    }
    experimentPermissions = false;
    expect(await request(works)).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          id: created.work.id,
          autopilotSummary: expect.objectContaining({ experimentRunId: experiment.run.id }) as unknown,
        }),
      ]) as unknown,
    });

    expect(
      (await request<{ authorizationRecordId: string }>(works + '/' + created.work.id)).authorizationRecordId,
    ).toMatch(/^auth_/);
    const raw = JSON.stringify({
      action: 'opened',
      repository: { full_name: repo },
      issue: { ...issue(1), body: '@fasrun 请处理' },
    });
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
    const syncState = async () =>
      (await request<IntegrationHealthOverview>('connect/v1/integrations')).items.find((i) => i.id === id)!;
    const beforePull = await syncState();
    expect(beforePull.lastIssueSyncAt).toBeUndefined();
    const cache = await knowledge.getLatestFasfileCache(orgId, repo);
    expect(cache?.parsedSummary.integrationId).toBe(id);
    expect(beforePull.lastRepositorySyncAt).toBe(cache!.syncedAt);
    expect((await knowledge.listRepositorySyncTimes(other)).has(id)).toBe(false);
    expect(await pull()).toMatchObject({ accepted: 1, pending: 1 });
    const afterPull = await syncState();
    expect(Date.parse(afterPull.lastIssueSyncAt!)).toBeGreaterThan(0);
    expect(afterPull.lastSyncedAt).toBeNull();
    expect(afterPull.lastSyncStatus).toBe('none');
    expect((await pull()).accepted).toBe(0);
    const list = await request<{ items: unknown[] }>(works);
    expect(await request('entry/v1/workbench-summary')).toMatchObject({
      orgId,
      memberId,
      activeWorks: list.items.length,
      currentSpecs: 1,
      repositories: 1,
      pendingTodos: 3,
      onlineNodes: 0,
      totalNodes: 0,
    });
    const secondTeam = await createIdentityDirectoryRepository(database).createTeam({
      orgId,
      name: '测试组',
      slug: 'testing',
      createdBy: memberId,
    });
    const scoped = async (path: string, team?: string, organization = orgId) => {
      const response = await api.inject({
        method: 'GET',
        url: '/api/' + path,
        headers: {
          authorization: 'Bearer ' + memberId,
          'x-fasrun-org-id': organization,
          ...(team ? { 'x-fasrun-team-id': team } : {}),
        },
      });
      return response;
    };
    expect((await scoped(replayPath, secondTeam.id)).statusCode).toBe(403);
    for (const page of ['analytics', 'costs', 'activity']) {
      const report = await scoped('insight/v1/me/' + page + '?fromDate=2026-12-13&toDate=2026-12-15', secondTeam.id);
      expect(report.statusCode).toBe(200);
      expect(report.json()).toMatchObject({ orgId, scope: { teamIds: [secondTeam.id] } });
      expect(report.json()).not.toHaveProperty('details');
      const path = 'insight/v1/me/' + page + '?details=1&fromDate=2026-12-13&toDate=2026-12-15';
      const detail = await scoped(path, secondTeam.id);
      expect(detail.statusCode).toBe(200);
      expect(detail.json<{ details: { teams: unknown[] } }>().details.teams).toEqual([
        { id: secondTeam.id, name: secondTeam.name },
      ]);
      expect((await scoped(path, undefined, other)).statusCode).toBe(403);
    }
    expect((await scoped('entry/v1/admin-runtime', secondTeam.id)).json()).toMatchObject({
      orgId,
      memberId,
      teamId: secondTeam.id,
      dispatchQueue: [],
    });
    expect((await scoped('entry/v1/admin-runtime', undefined, other)).statusCode).toBe(403);
    expect(budgetChecks).toBe(0);
    const summaryPath = 'entry/v1/workbench-summary';
    expect((await scoped(summaryPath, secondTeam.id)).json()).toMatchObject({
      teamId: secondTeam.id,
      activeWorks: 0,
      currentSpecs: 0,
      repositories: 0,
      pendingTodos: 0,
    });
    expect((await scoped(summaryPath)).json()).toMatchObject({
      teamId: null,
      activeWorks: 3,
      currentSpecs: 1,
      repositories: 1,
      pendingTodos: 3,
    });
    expect((await scoped(summaryPath, teamId)).json()).toMatchObject({ teamId, activeWorks: 3 });
    expect((await scoped('identity/v1/me/permissions')).json()).toMatchObject({ effective: { roles: ['org_admin'] } });
    expect((await scoped(summaryPath, undefined, other)).statusCode).toBe(403);
    expect(list.items).toHaveLength(3);
    expect(list.items).toContainEqual(
      expect.objectContaining({
        externalTicketKey: 'owner/project#1',
        externalTicketLabel: '#1',
        externalTicketProvider: 'github',
        externalUrl: 'https://github.com/owner/project/issues/1',
        authorizationRecordId: expect.stringMatching(/^auth_/) as unknown,
      }),
    );
    const todos = (await request<{ items: { id: string; workId: string }[] }>('entry/v1/todos')).items;
    expect(todos).toHaveLength(3);
    await request('entry/v1/todos/' + todos[0]!.id + '/resolve', {
      selectedOptionId: 'confirm',
      decision: 'answer',
      channel: 'workbench',
    });
    const timing = await request<{ intakeMs: number; intakeConfirmationMs: number }>(
      works + '/' + todos[0]!.workId + '?context=1',
    );
    expect(timing.intakeMs).toBeGreaterThanOrEqual(0);
    const timeline = await request<{ messages: { messageKind: string; linkedTodoId: string }[] }>(
      'entry/v1/works/' + todos[0]!.workId + '/session',
    );
    expect(timeline.messages.filter((m) => m.linkedTodoId === todos[0]!.id).map((m) => m.messageKind)).toEqual([
      'gate_card',
      'gate_decision',
    ]);
    expect(timing.intakeConfirmationMs).toBeGreaterThanOrEqual(0);
    expect((await request<{ items: unknown[] }>('entry/v1/todos?status=pending')).items).toContainEqual(
      expect.objectContaining({ kind: 'spec_review', workId: todos[0]!.workId }),
    );
    expect(await request('entry/v1/workbench-summary')).toMatchObject({ pendingTodos: 3 });
    const notices = (await request<{ items: { id: string; title: string }[] }>('entry/v1/notifications')).items;
    expect(notices.filter((n) => n.title === '待确认受理')).toHaveLength(3);
    expect(notices).toHaveLength(4); // One per intake plus the spec gate.
    await request('entry/v1/notifications/' + notices[0]!.id + '/read', {});
    expect((await request<{ unreadCount: number }>('entry/v1/notifications')).unreadCount).toBe(3);
    await createIdentityDirectoryRepository(database).upsertExternalAccountLink({
      orgId,
      provider: 'github',
      externalUserId: '77',
      memberId: plan.accounts.find((a) => a.role === 'member')!.memberId,
      status: 'linked',
      createdBy: memberId,
    });
    expect(await pull()).toMatchObject({ accepted: 1, pending: 0 });
    expect((await pull()).accepted).toBe(0);
    expect((await request<{ items: unknown[] }>(works)).items).toHaveLength(4);
    expect(await knowledge.listRepoSettings(other)).toHaveLength(0);
    expect(await core.orchestrationRepository.listWorks(other)).toHaveLength(0);
    // The drawer may only reference authorized existing sources. The signed
    // workbench trigger and the original issue remain independent.
    {
      const catalogPath = 'orchestration/v1/work-create-options?' + new URLSearchParams({ teamId, repo }).toString();
      const catalog = await request<{
        branch: string;
        ticketProviders: string[];
        references: { kind: string; id: string; repo: string; provider?: string; externalUrl?: string }[];
      }>(catalogPath);
      expect(catalog.branch).toBeTruthy();
      const ticket = catalog.references.find((r) => r.kind === 'ticket' && r.repo === repo)!;
      expect(catalog.ticketProviders).toContain('github');
      expect(ticket.provider).toBe('github');
      expect(ticket.externalUrl).toContain('https://github.com/' + repo + '/issues/');
      expect(catalog.references.filter((r) => r.kind === 'webhook')).toHaveLength(1);
      expect(catalog.references.filter((r) => r.kind === 'ticket').length).toBeGreaterThan(1);
      await request(
        'orchestration/v1/work-create-options?' + new URLSearchParams({ teamId: secondTeam.id, repo }).toString(),
        undefined,
        memberId,
        403,
      );
      const launch = {
        placement: 'auto',
        executor: 'auto',
        permission: 'policy',
        specLevel: 'standard',
        endMode: 'spec_only',
        branch: catalog.branch,
        reference: { kind: 'ticket', id: ticket.id },
      };
      const projectId = (await knowledge.getRepoSetting(orgId, repo))!.id;
      const submission = { ...payload, projectId, launch };
      await request(works, { ...submission, projectId: 'wrong' }, memberId, 403);
      await request(works, { ...submission, launch: { ...launch, branch: 'stale' } }, memberId, 409);
      await request(
        works,
        { ...submission, launch: { ...launch, reference: { kind: 'chat', id: ticket.id } } },
        memberId,
        403,
      );
      await request(works, { ...submission, launch: { ...launch, permission: 'auto_all' } }, memberId, 422);
      await request(works, { ...submission, launch: { ...launch, endMode: 'auto_merge' } }, memberId, 422);
      await request(works, { ...submission, callMode: 'personal_subscription' }, memberId, 409);
      await request(works, { ...submission, launch: { ...launch, placement: { nodeId: 'missing' } } }, memberId, 409);
      expect((await request<{ items: unknown[] }>(works)).items).toHaveLength(4);
      const submit = () =>
        api.inject({
          method: 'POST',
          url: '/api/' + works,
          headers: { authorization: 'Bearer ' + memberId, 'idempotency-key': 'launch-spec-only' },
          payload: submission,
        });
      const result = await submit();
      expect(result.statusCode, result.body.slice(0, 300)).toBe(201);
      const work = result.json<{ work: { id: string } }>().work;
      expect((await submit()).json<{ work: { id: string } }>().work.id).toBe(work.id);
      expect(await request(works + '/' + work.id)).toMatchObject({
        source: 'workbench',
        teamId,
        projectId,
        phase: 'front',
        launch,
      });

      const registry = createNodeRegistryService({
        repository: core.environmentRepository,
        audit: createPostgresAuditService(pool),
      });
      async function register(name: string, digit: string, team: string, shared = false) {
        const result = await registry.registerOrUpdateNode({
          orgId,
          actorId: memberId,
          requestId: 'register-' + name,
          declaration: {
            name,
            ownerMemberId: memberId,
            teamIds: team ? [team] : [],
            nodeVersion: '0.5.0',
            executors: [{ executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: true }],
            enabledCallModes: shared ? ['team_api'] : ['team_api', 'personal_subscription'],
            labels: {},
            cachedRepos: [],
            maxConcurrency: 1,
            certFingerprint: 'sha256:' + digit.repeat(64),
          },
        });
        expect(result.accepted).toBe(true);
        return result.node.id;
      }
      const readSummary = async () =>
        (await request<{ items: { id: string; latestRun?: { status: string } }[] }>(works + '?summary=1')).items.find(
          (item) => item.id === work.id,
        );
      expect(await readSummary()).toMatchObject({ progress: { specLevel: launch.specLevel, endMode: launch.endMode } });
      const recordAttempt = async (attemptNumber: number, status: 'completed' | 'failed', scope = teamId) =>
        core!.environmentRepository.createRun({
          orgId,
          workId: work.id,
          teamId: scope,
          stepRunId: newId('stp'),
          attemptNumber,
          executorKey: 'agy',
          callMode: 'team_api',
          branchName: 'attempt-' + attemptNumber,
          status,
          createdBy: memberId,
        });
      const firstAttempt = await recordAttempt(1, 'failed');
      expect((await readSummary())?.latestRun?.status).toBe('failed');
      const secondAttempt = await recordAttempt(2, 'completed');
      const calls = createModelCallRepository(createDatabaseService(pool, 'connect'));
      const addCall = async (
        executionRunId: string,
        promptTokens: number,
        completionTokens: number,
        estimatedCostCents: number,
      ) => {
        const record = await calls.createRecord({
          orgId,
          workId: work.id,
          executionRunId,
          provider: 'test',
          model: 'test',
          scopedKeyId: null,
          status: 'active',
          createdBy: memberId,
        });
        await calls.finalizeRecord({
          orgId,
          recordId: record.id,
          status: 'completed',
          revokedAt: new Date(),
          promptTokens,
          completionTokens,
          estimatedCostCents,
        });
      };
      await addCall(firstAttempt.id, 1200, 300, 35);
      await addCall(secondAttempt.id, 90000, 10000, 382);
      await addCall(secondAttempt.id, 20000, 8000, 100);
      const foreignRun = await recordAttempt(3, 'failed', secondTeam.id);
      await addCall(foreignRun.id, 1, 1, 999);
      expect(await readSummary()).toMatchObject({ costCents: 517 });
      const overviewPath = 'entry/v1/workbench-summary?overview=1&weekStart=' + (Date.now() - 86400000);
      const summaryWithCapacity = (await scoped(overviewPath, teamId)).json<{
        overview: { backlog: { pending: number; limit: number } };
      }>();
      expect(summaryWithCapacity.overview.backlog.pending).toBeGreaterThanOrEqual(0);
      expect(summaryWithCapacity.overview.backlog.limit).toBeGreaterThan(0);
      expect(summaryWithCapacity).toMatchObject({
        overview: {
          failed24h: 1,
          personalSubscriptionCalls: 0,
          incompatibleNodes: 0,
          repoStats: { [repo]: { currentSpecs: 1, openDrifts: expect.any(Number) as unknown } },
          runs: [],
          completedThisWeek: 0,
        },
      });
      expect((await scoped(overviewPath, secondTeam.id)).json()).toMatchObject({
        overview: { failed24h: 0, runs: [] },
      });
      const allTeams = (await scoped(overviewPath)).json<{
        overview: { backlog: { limit: number; pending: number; highestTeam: { teamId: string } } };
      }>();
      expect(allTeams.overview.backlog.limit).toBeGreaterThan(summaryWithCapacity.overview.backlog.limit);
      expect(allTeams.overview.backlog.pending).toBeGreaterThanOrEqual(summaryWithCapacity.overview.backlog.pending);
      expect(allTeams.overview.backlog.highestTeam.teamId).toBe(teamId);
      expect(summaryWithCapacity.overview.backlog).not.toHaveProperty('highestTeam');
      expect((await scoped(overviewPath, undefined, other)).statusCode).toBe(403);
      expect((await scoped('entry/v1/workbench-summary', teamId)).json()).not.toHaveProperty('overview');
      expect((await readSummary())?.latestRun).toMatchObject({ status: 'completed', attemptNumber: 2 });
      expect(await request(works + '/' + work.id + '?summary=1')).toMatchObject({
        latestRun: { status: 'completed', attemptNumber: 2 },
      });
      const detail = await request<{ runs: unknown[] }>(works + '/' + work.id + '?context=1');
      expect(detail.runs).toHaveLength(2);
      expect(detail.runs[0]).toMatchObject({
        attemptNumber: 2,
        executorKey: 'agy',
        branchName: 'attempt-2',
        status: 'completed',
        tokens: 128000,
        promptTokens: 110000,
        completionTokens: 18000,
        costCents: 482,
      });
      expect(detail.runs[1]).toMatchObject({ attemptNumber: 1, tokens: 1500, costCents: 35 });
      hideUsage = true;
      const restricted = await request<{ runs: unknown[] }>(works + '/' + work.id + '?context=1');
      hideUsage = false;
      expect(restricted.runs).toHaveLength(2);
      for (const run of restricted.runs) {
        for (const field of ['tokens', 'costCents', 'promptTokens', 'completionTokens'])
          expect(run).not.toHaveProperty(field);
      }
      const personal = await core.environmentRepository.createRun({
        orgId,
        workId: work.id,
        teamId,
        stepRunId: newId('stp'),
        attemptNumber: 4,
        executorKey: 'agy',
        callMode: 'personal_subscription',
        branchName: 'personal',
        status: 'completed',
        createdBy: memberId,
      });
      await calls.createRecord({
        orgId,
        workId: work.id,
        executionRunId: personal.id,
        provider: 'test',
        model: 'test',
        scopedKeyId: null,
        callMode: 'personal_subscription',
        status: 'completed',
        createdBy: memberId,
      });
      hideUsage = true;
      const privateSummary = (await scoped(overviewPath, teamId)).json<{ overview: unknown }>();
      hideUsage = false;
      expect(privateSummary.overview).toMatchObject({ personalSubscriptionCalls: 1 });
      expect(privateSummary.overview).not.toHaveProperty('tokens');
      expect((await scoped('entry/v1/workbench-summary?overview=1', teamId)).json()).toMatchObject({
        overview: { personalSubscriptionCalls: 1 },
      });
      expect((await scoped(overviewPath, secondTeam.id)).json()).toMatchObject({
        overview: { personalSubscriptionCalls: 0, repoStats: {} },
      });
      const privateId = await register('private', 'd', '');
      const sharedId = await register('shared', 'e', '', true);
      const runtime = await api.inject({
        method: 'GET',
        url: '/api/entry/v1/admin-runtime',
        headers: {
          authorization: 'Bearer ' + lead,
          'x-fasrun-org-id': orgId,
          'x-fasrun-team-id': teamId,
        },
      });
      expect(runtime.statusCode, runtime.body).toBe(200);
      const visibleNodes = runtime.json<{ nodes: { nodeId: string; teamIds: string[] }[] }>().nodes;
      expect(visibleNodes.some((n) => n.nodeId === privateId)).toBe(false);
      expect(visibleNodes.find((n) => n.nodeId === sharedId)).toMatchObject({ teamIds: [], teamNames: [] });
      for (const [nodeId, digit] of [
        [privateId, 'd'],
        [sharedId, 'e'],
      ] as const) {
        await core.environmentRepository.revokeNodeCertificate({
          orgId,
          nodeId,
          certFingerprint: 'sha256:' + digit.repeat(64),
          reason: 'test complete',
          revokedBy: memberId,
        });
      }
      const removedA = await register('removed-a', '3', teamId, true);
      const removedB = await register('removed-b', '1', secondTeam.id, true);
      const personalA = await register('removed-personal', '2', teamId);
      for (const [nodeId, digit] of [
        [removedA, '3'],
        [removedB, '1'],
        [personalA, '2'],
      ] as const) {
        await core.environmentRepository.revokeNodeCertificate({
          orgId,
          nodeId,
          certFingerprint: 'sha256:' + digit.repeat(64),
          reason: 'test',
          revokedBy: memberId,
          clearTeamIds: nodeId !== personalA,
        });
      }
      async function history(actor: string, path: string) {
        const data = await request<{ items?: { nodeId: string }[]; nodes?: { nodeId: string }[] }>(
          path,
          undefined,
          actor,
        );
        return (data.nodes ?? data.items ?? []).map((n) => n.nodeId);
      }
      for (const path of ['environment/v1/machines?includeRevoked=1', 'entry/v1/admin-runtime']) {
        const response = await scoped(path, teamId);
        expect(response.statusCode, response.body).toBe(200);
        type AuditNode = { nodeId: string; originalTeams?: string[]; originalTeamIds?: string[] };
        const result = response.json<{ nodes?: AuditNode[]; items?: AuditNode[] }>();
        const visible = result.nodes ?? result.items ?? [];
        expect(visible.map((n) => n.nodeId)).not.toContain(removedB);
        const own = visible.find((n) => n.nodeId === removedA);
        expect(own).toBeDefined();
        if (result.items) expect(own).toMatchObject({ originalTeams: [plan.team.name], originalTeamIds: [teamId] });
        const restricted = await history(lead, path);
        for (const id of [removedA, removedB, personalA, sharedId, privateId]) expect(restricted).not.toContain(id);
        expect(await history(memberId, path)).toEqual(expect.arrayContaining([removedB, personalA]));
      }
      const managedId = await register('team-managed', 'f', teamId, true);
      const adminAction = (id: string, actor: string, action: string) =>
        api.inject({
          method: 'POST',
          url: '/api/environment/v1/nodes/' + id + '/admin-action',
          headers: {
            authorization: 'Bearer ' + actor,
            'x-fasrun-org-id': orgId,
            'x-fasrun-team-id': teamId,
          },
          payload: { action, reason: 'maintenance' },
        });
      expect((await adminAction(managedId, security, 'pause')).statusCode).toBe(403);
      expect((await adminAction(managedId, lead, 'pause')).json()).toMatchObject({ paused: true });
      expect((await adminAction(managedId, lead, 'resume')).json()).toMatchObject({ paused: false });
      expect((await adminAction(managedId, memberId, 'revoke')).json()).toMatchObject({ status: 'revoked' });
      const normalMachines = await request<{ items: { nodeId: string }[] }>(
        'environment/v1/machines?includeRevoked=1',
        undefined,
        security,
      );
      expect(normalMachines.items.some((n) => n.nodeId === managedId)).toBe(false);
      const otherNode = await register('other-team', 'a', secondTeam.id);
      expect((await adminAction(otherNode, lead, 'pause')).statusCode).toBe(403);
      const spare = await register('spare', 'b', teamId);
      const chosen = await register('chosen', 'c', teamId);
      expect((await adminAction(chosen, lead, 'revoke')).statusCode).toBe(403);
      expect((await adminAction(chosen, lead, 'pause')).statusCode).toBe(403);
      const options = await request<{ nodes: { id: string; name: string }[] }>(catalogPath);
      expect(options).toMatchObject({
        modelsByExecutor: { agy: expect.arrayContaining([{ id: 'gemini-2.5-pro' }]) as unknown },
      });
      expect(options.nodes.find((n) => n.id === chosen)).toMatchObject({
        executors: [{ executorKey: 'agy', personalSubscriptionLoggedIn: true }],
      });
      expect(options.nodes.map((n) => n.id).sort()).toEqual([chosen, spare].sort());
      const pinned = (nodeId: string) => ({
        ...submission,
        callMode: 'team_api',
        launch: { ...launch, endMode: 'open_pr', placement: { nodeId } },
      });
      await request(works, pinned(otherNode), memberId, 409);
      const pinExecutor = (nodeId: string, executor: string) => ({
        ...pinned(nodeId),
        launch: { ...pinned(nodeId).launch, executor },
      });
      expect(JSON.stringify(await request(works, pinExecutor(chosen, 'claude-code'), memberId, 409))).toContain(
        '所选机器未安装 Claude Code',
      );
      await request(works, pinExecutor(chosen, 'unsupported'), memberId, 422);
      await request(
        works,
        {
          ...pinned(chosen),
          launch: {
            ...pinned(chosen).launch,
            executor: 'agy',
            modelSelection: { mode: 'explicit', model: 'gpt-5-codex' },
          },
        },
        memberId,
        403,
      );
      const placed = await request<{ work: { id: string } }>(works, pinned(chosen), memberId, 201);
      expect(await request(works + '/' + placed.work.id + '?context=1')).toMatchObject({
        planned: { machine: 'chosen', auto: false, executor: 'auto', ownMachine: true },
        runs: [],
      });
      const dispatch = (attemptNumber: number) =>
        core!.executionScheduler.dispatchExecutionRun({
          orgId,
          workId: placed.work.id,
          stepRunId: newId('stp'),
          teamId,
          triggerMemberId: memberId,
          executorKey: 'agy',
          attemptNumber,
          branchName: 'fasrun/placement/attempt-' + attemptNumber,
          actorId: memberId,
          requestId: 'pin-' + attemptNumber,
          template: {
            name: 'placement',
            templateVersion: '1.0.0',
            executorChain: [{ executor: 'agy', maxAttempts: 2 }],
            callModePreference: 'personal_first',
            allowApiFallback: true,
            requiredLabels: {},
            allowedDomains: [],
            allowedTools: [],
            allowedModels: [],
            preHooks: [],
            postHooks: [],
            timeoutSeconds: 3600,
          },
        });
      const strategy = 'orchestration/v1/teams/' + teamId + '/execution-policy';
      await request(strategy, { teamMaxConcurrency: 1 });
      expect(await request('environment/v1/machines')).toMatchObject({
        concurrencyLimits: { teamMaxConcurrencyByTeam: { [teamId]: 1 } },
      });
      expect(await dispatch(1)).toMatchObject({ dispatched: true, node: { id: chosen }, callMode: 'team_api' });
      const assigned = await request<{ runs: { nodeCode: string }[] }>(works + '/' + placed.work.id + '?context=1');
      expect(assigned.runs[0]).toMatchObject({ machine: 'chosen', ownMachine: true });
      expect(assigned.runs[0]?.nodeCode).toMatch(/^NOD-/);
      // Team cap binds before the per-node capacity check.
      const waiting = await dispatch(2);
      expect(!waiting.dispatched && waiting.detail).toContain('Team "');
      expect(waiting).toMatchObject({
        dispatched: false,
        queueReason: 'concurrency_full',
        run: { nodeId: null },
      });
      const orgStrategy = 'orchestration/v1/organization/execution-policy';
      await request(orgStrategy, { orgMaxConcurrency: 1, defaultTeamMaxConcurrency: 1 });
      const blocked = await dispatch(3);
      expect(!blocked.dispatched && blocked.detail).toContain('Organization concurrency limit');
      await request(orgStrategy, {
        orgMaxConcurrency: 16,
        defaultTeamMaxConcurrency: 4,
        minNodeVersion: '0.6.0',
        recommendedNodeVersion: '0.6.0',
      });
      expect(await dispatch(4)).toMatchObject({ dispatched: false, queueReason: 'no_online_node' });
      await request(orgStrategy, { minNodeVersion: null, recommendedNodeVersion: null });
      await request(strategy, { teamMaxConcurrency: null });

      const liveRun = (await core.environmentRepository.listRunsByWork(orgId, placed.work.id)).find(
        (r) => r.nodeId === chosen,
      )!;
      await core.environmentRepository.recordRunProgress(orgId, liveRun.id, chosen, {
        status: 'running',
        actualModel: 'gemini-2.5-pro',
      });
      expect((await scoped(overviewPath, teamId)).json()).toMatchObject({
        overview: {
          runs: [
            {
              workId: placed.work.id,
              executor: 'agy',
              modelLabel: 'gemini-2.5-pro',
              callMode: 'team_api',
              repo,
              nodeCode: assigned.runs[0]!.nodeCode,
            },
          ],
        },
      });
      // Resolve real workbench and connector admissions through the public APIs.
      const resolveGate = async (workId: string, kind: string, option: string, actor = memberId) => {
        const pending = await request<{ items: { id: string; workId: string; kind: string }[] }>(
          'entry/v1/todos?status=pending',
          undefined,
          actor,
        );
        const todo = pending.items.find((t) => t.workId === workId && t.kind === kind);
        expect(todo, JSON.stringify(pending.items.map((t) => t.kind))).toBeDefined();
        await request(
          'entry/v1/todos/' + todo!.id + '/resolve',
          {
            ...(option === 'continue' ? { answerText: 'continue' } : { selectedOptionId: option }),
            decision: option === 'approve' ? 'approve' : 'answer',
            channel: 'workbench',
          },
          actor,
        );
      };
      type Detail = {
        steps: { status: string; stepId: string; summary: string }[];
        reviewPrs: { prNumber: number; ready: boolean; baseBranch: string }[];
        deliverySummary: { prSkippedReason?: string };
        latestExecutionId: string;
        latestTraceId: string;
        queueReason: string;
        availableActions: string[];
        workKey: string;
        latestExecutionCode: string;
        layers: { layer: string; content?: string }[];
        runs: {
          delivery?: { commitSha: string };
          id: string;
          status: string;
          traceId: string;
          executionCode: string;
          attemptNumber: number;
        }[];
      };
      const context = (id: string) => request<Detail>(works + '/' + id + '?context=1');
      // Hold the todo UPDATE after beforeResolve commits the merge, then force a poll in that gap.
      async function approveWithConcurrentSync(
        workId: string,
        kind: 'spec_review' | 'merge_approval',
        actor = memberId,
      ) {
        const lock = new pg.Client({ connectionString: db.ownerUrl });
        const orchestration = createOrchestrationRepository(createDatabaseService(pool, 'orchestration'));
        const stepId = kind === 'spec_review' ? 'front_draft_spec' : 'open_code_pr';
        await lock.connect();
        let approval: Promise<void> | undefined;
        try {
          await lock.query('BEGIN');
          const pending = await lock.query(
            "SELECT id FROM entry.todo_item WHERE org_id=$1 AND work_id=$2 AND kind=$3 AND status='pending' FOR UPDATE",
            [orgId, workId, kind],
          );
          expect(pending.rowCount).toBeGreaterThan(0);
          await store.recordIntegrationHealth(orgId, id, 'degraded');
          queueState = 'waiting';
          approval = resolveGate(workId, kind, 'approve', actor);
          await Promise.race([
            approval,
            vi.waitFor(
              async () => {
                const step = (await orchestration.listStepRunsByWork(orgId, workId)).find((s) => s.stepId === stepId);
                expect(step?.metadata).toMatchObject({
                  mergedBy: actor,
                  pr: { merged: false, mergeQueued: true, status: 'merge_queued', mergeQueuePosition: 2 },
                });
              },
              { timeout: 5000 },
            ),
          ]);
          await request(works + '/' + workId + '/sync-pr', {});
          expect(await request(works + '/' + workId)).toMatchObject({ status: 'waiting_human_gate' });
        } finally {
          await lock.query('ROLLBACK');
          await lock.end();
          await approval;
        }
        await request(works + '/' + workId + '/sync-pr', {});
        expect(await request(works + '/' + workId)).toMatchObject({ status: 'waiting_human_gate' });
        const progress = { gateKind: kind, mergeQueued: true, mergeQueuePosition: 2 };
        expect(await request(works + '/' + workId + '?summary=1')).toMatchObject({ progress });
        expect(await context(workId)).toMatchObject({
          progress,
          prChain: expect.arrayContaining([expect.objectContaining({ status: 'merge_queued' })]) as unknown,
        });
        queueState = 'merged';
        await request(works + '/' + workId + '/sync-pr', {});
        queueState = undefined;
        queueNumber = undefined;
        await store.recordIntegrationHealth(orgId, id, 'healthy');
      }
      const direct = created.work.id;
      const owner = new pg.Pool({ connectionString: db.ownerUrl });
      try {
        await owner.query(
          "UPDATE environment.execution_run SET node_id=$1, call_mode='personal_subscription', usage_summary=$2 WHERE org_id=$3 AND id=$4",
          [chosen, { promptTokens: 90000, completionTokens: 4000, totalTokens: 94000 }, orgId, firstAttempt.id],
        );
        hideUsage = true;
        const personal = (await context(work.id)).runs.find((r) => r.id === firstAttempt.id);
        hideUsage = false;
        expect(personal).toMatchObject({
          machine: 'chosen',
          tokens: 94000,
          promptTokens: 90000,
          completionTokens: 4000,
        });
        expect(personal).not.toHaveProperty('costCents');
        const connector = await store.createIntegrationWithEnvelopes({
          orgId,
          provider: 'jira',
          name: 'Jira test',
          scope: ['PAY'],
          config: {},
          healthStatus: 'healthy',
          envelopes: [],
          createdBy: memberId,
        });
        expect(connector.connectorCode).toMatch(/^CON-\d+$/);
        await linkJira(owner, orgId, direct, connector.id);
      } finally {
        await owner.end();
      }

      const synced = todos.find((t) => t.workId !== direct)!.workId;
      readonlyWork = (await context(synced)).workKey;
      for (const id of [direct, synced]) {
        if (id !== todos[0]!.workId) await resolveGate(id, 'waiting_input', 'confirm');
        await resolveGate(id, 'spec_review', 'approve');
        expect(await context(id)).toMatchObject({
          queueReason: 'no_online_node',
          runs: [{ status: 'queued' }],
        });
      }
      const fixtureDb = new pg.Pool({ connectionString: db.ownerUrl });
      try {
        await fixtureDb.query(
          "update spec.spec_layer set pr_url='https://github.com/example/local/pull/214', pr_number=214 where work_id=$1 and org_id=$2 and layer='requirements'",
          [direct, orgId],
        );
      } finally {
        await fixtureDb.end();
      }
      const failedWork = todos.find((t) => t.workId !== direct && t.workId !== synced)!.workId;
      const failureDispatches: Record<string, unknown>[] = [];
      let attempts = 0;
      const frames: string[] = [];
      const executorFrames = new Map<string, { executor: unknown; model: unknown; timeoutMs: unknown }>();
      const deliver = {
        linesChanged: 1,
        commitSha,
        baseCommitSha,
        bundleBase64,
        changedFiles: ['README.md'],
        diffStat: 'README.md | 1 +',
        commitSubject: 'local delivery',
        checksPassed: true,
        newCommitCount: 1,
        reviewFindings: [
          { file: 'README.md', line: 1, severity: 'warning', message: '请补充使用示例', suggestion: '增加示例' },
        ],
        actualModel: 'gpt-5-codex-actual',
        reviewModel: 'gpt-review',
      };
      const enrolledDeclaration = ExecutionNodeDeclarationSchema.parse({
        name: 'test-node',
        ownerMemberId: memberId,
        teamIds: [teamId],
        nodeVersion: '0.5.0',
        labels: { node: '24' },
        cachedRepos: [repo],
        maxConcurrency: 1,
        certFingerprint: certs.clientFingerprint,
        enabledCallModes: ['team_api', 'personal_subscription'],
        executors: [
          { executor: 'codex', version: '1.0.0', personalSubscriptionLoggedIn: false },
          {
            executor: 'agy',
            version: '1.5.26',
            personalSubscriptionLoggedIn: false,
            models: [{ id: 'gemini-neon-medium', label: 'Gemini Neon (Medium)' }],
          },
          { executor: 'claude-code', version: '2.0.0', personalSubscriptionLoggedIn: false },
        ],
      });
      await createEnvironmentRepository(createDatabaseService(pool, 'environment')).upsertNodeByCertFingerprint({
        orgId: orgId,
        declaration: enrolledDeclaration,
        status: 'offline',
        createdBy: enrolledDeclaration.ownerMemberId,
      });
      let loseTakeoverAck = false;
      const steered: string[] = [];
      const client = createNodeGrpcClient({
        orgId,
        target: '127.0.0.1:' + core.nodeGrpcServer!.getBoundPort(),
        tls: {
          caCertPem: certs.caCertPem,
          clientCertPem: certs.clientCertPem,
          clientKeyPem: certs.clientKeyPem,
          serverNameOverride: 'localhost',
        },
        declaration: enrolledDeclaration,
        onFrameReceived(frame) {
          if (frame.kind === 'takeover') {
            if (loseTakeoverAck) return;
            client.sendFrame({
              kind: 'status',
              runId: frame.runId!,
              payload: {
                status: 'taken_over',
                branchName: 'work/attempt',
                headCommitSha: commitSha,
                changedFiles: ['a.ts'],
                diffStat: 'a.ts | 1 +',
              },
            });
            return;
          }
          if (frame.kind === 'steer') {
            const message = frame.payload as { messageId: string; actorId: string; text: string };
            steered.push(message.text);
            for (const status of ['delivered', 'acknowledged', 'applied', 'delivered'])
              client.sendFrame({
                kind: 'telemetry',
                runId: frame.runId!,
                payload: {
                  receipt: { messageId: message.messageId, status },
                  progress: { planItems: [], currentStep: '验证', activeTool: 'Bash' },
                },
              });
            return;
          }
          if (frame.kind === 'input_answer') {
            if (frame.payload.answer === 'review:' + commitSha) {
              client.sendFrame({
                kind: 'status',
                runId: frame.runId!,
                payload: { ...deliver, status: 'completed', exitCode: 0, tokens: { totalTokens: 15 } },
              });
              return;
            }
            frames.push(String(frame.payload.answer));
            return;
          }
          if (frame.kind === 'cancel') {
            frames.push('cancel');
            return;
          }
          if (frame.kind !== 'dispatch') return;
          frames.push('dispatch');
          if (frame.payload.modelGatewayUrl === local && !JSON.stringify(frame).includes(gatewayAdmin))
            receivedKeys.add(String(frame.payload.modelScopedApiKey));
          const { traceId, parentSpanId, workId } = frame.payload;
          const send = (kind: 'status' | 'log' | 'question' | 'telemetry', payload: Record<string, unknown>) =>
            client.sendFrame({ kind, runId: frame.runId!, payload: { ...payload, traceId, parentSpanId } });
          send('status', { status: 'running' });
          if (wave4) {
            stages.push({
              payload: frame.payload,
              complete: (result) => send('status', { ...result, status: 'completed', exitCode: 0 }),
            });
            return;
          }
          send('log', { text: 'test log token=should-be-hidden' });
          if (frame.payload.executorKey === 'agy') {
            executorFrames.set(String(workId), {
              executor: frame.payload.executorKey,
              model: frame.payload.model,
              timeoutMs: frame.payload.timeoutMs,
            });
            return;
          }
          if (workId === failedWork) {
            failureDispatches.push(frame.payload);
            attempts++;
            if (attempts <= 2)
              send('status', {
                status: 'failed',
                exitCode: 1,
                summary:
                  attempts === 1
                    ? '首次执行超时'
                    : '提交历史已改写基线提交，请基于基线 HEAD 新增提交，严禁 amend 或改写基线历史。',
              });
            else send('question', { questionId: 'q1', prompt: 'continue?' });
            return;
          }
          if (workId === direct && frames.length === 1) {
            send('telemetry', {
              activity: {
                state: 'running_tool',
                lastActivity: '运行 pnpm typecheck',
                quietSeconds: 1,
                inFlightTools: ['运行 pnpm typecheck'],
              },
              tokens: { promptTokens: 11, completionTokens: 4, totalTokens: 15 },
            });
            return;
          }
          send('status', { ...deliver, status: 'review_scope' });
        },
      });
      try {
        await client.start();
        await client.waitForConnected();
        await vi.waitFor(async () => expect((await context(direct)).runs[0]?.status).toBe('running'), {
          timeout: 5000,
        });
        const firstRunId = (await context(direct)).latestExecutionId;
        const snapshot = async () => (await core!.environmentRepository.findRunById(orgId, firstRunId))?.usageSummary;
        await vi.waitFor(async () => expect(await snapshot()).toMatchObject({ totalTokens: 15 }), { timeout: 5000 });
        expect((await context(direct)).runs[0]).toMatchObject({
          activity: { state: 'running_tool', lastActivity: '运行 pnpm typecheck' },
        });
        const steer = works + '/' + direct + '/runs/' + firstRunId + '/steer';
        await request(steer, { text: '越权' }, security, 403);
        await request(steer, { text: '跨租户' }, platform, 403);
        await request(steer, { text: '改变授权', scope: 'admin' }, memberId, 400);
        const sent = await request<{ messageId: string }>(steer, { text: '补齐验证' });
        await vi.waitFor(
          async () =>
            expect((await context(direct)).runs[0]).toMatchObject({
              instructions: [{ messageId: sent.messageId, status: 'applied' }],
              progress: { activeTool: 'Bash', currentStep: '验证' },
            }),
          { timeout: 5000 },
        );
        expect(steered).toEqual(['补齐验证']);
        await request(works + '/' + direct + '/pause', {});
        expect(await request(steer, { text: '暂停期间排队' })).toMatchObject({ status: 'deferred' });
        expect((await context(direct)).runs[0]).toMatchObject({
          instructions: [{ status: 'applied' }, { status: 'deferred' }],
        });
        expect(steered).toHaveLength(1);
        await vi.waitFor(() => expect(frames).toContain('cancel'));
        expect((await context(direct)).availableActions).toContain('resume');
        const directSummary = () => request(works + '?summary=1&limit=1&q=' + direct);
        expect(await directSummary()).toMatchObject({
          items: [{ id: direct, status: 'needs_human', progress: { paused: true } }],
        });
        expect(await snapshot()).toMatchObject({ totalTokens: 15 });
        // Billed team usage still comes from the model gateway.
        expect((await context(direct)).runs[0]).toMatchObject({ tokens: 5 });
        await request(works + '/' + direct + '/resume', {});
        expect(await directSummary()).toMatchObject({ items: [{ id: direct, progress: { paused: false } }] });
        for (const id of [direct, synced]) {
          await vi.waitFor(async () => expect((await context(id)).runs[0]?.status).toBe('completed'), {
            timeout: 5000,
          });
          await vi.waitFor(
            async () => expect((await context(id)).steps.map((s) => s.status)).toContain('waiting_gate'),
            { timeout: 8000 },
          );
          const deliveryInfo = await context(id);
          expect(deliveryInfo.steps).toHaveLength(6);
          expect(deliveryInfo).toMatchObject({
            controlFlow: {
              source: 'planner',
              cacheSummary: '未复用缓存的控制流',
              validation: {
                ok: true,
                checks: ['structure', 'permission', 'budget', 'spec_coverage', 'gate'].map((key) => ({
                  key,
                  passed: true,
                })),
              },
              history: expect.arrayContaining([
                expect.objectContaining({ phase: 'front' }),
                expect.objectContaining({ phase: 'execution', stepCount: 6 }),
              ]) as unknown,
              steps: expect.arrayContaining([
                expect.objectContaining({ phase: 'front' }),
                expect.objectContaining({
                  stepId: 'execute_work',
                  dataScope: expect.stringContaining('工作分支') as unknown,
                  outputRefs: expect.arrayContaining([expect.stringMatching(/^ref:\/\//)]) as unknown,
                }),
                expect.objectContaining({ stepId: 'merge_review_gate', status: 'waiting_gate' }),
              ]) as unknown,
            },
            aiReview: {
              countsAsHumanApproval: false,
              reviewModel: 'gpt-review',
              counts: { blocking: 0, warning: 1 },
              findings: [{ file: 'README.md', line: 1, severity: 'warning' }],
            },
            executionChecks: {
              items: expect.arrayContaining([
                expect.objectContaining({ kind: 'scope_check', status: 'passed' }),
              ]) as unknown,
            },
            e2eEvidence: null,
          });

          expect(deliveryInfo.deliverySummary).toMatchObject({
            commitSha,
            changedFiles: ['README.md'],
            scopePassed: true,
            aiBlockingIssuesCount: 0,
          });
          expect(deliveryInfo.runs[0]).toMatchObject({
            actualModel: 'gpt-5-codex-actual',
            resolvedModel: expect.any(String) as unknown,
            modelRoutingReason: expect.any(String) as unknown,
          });
          if (id === direct) {
            expect(deliveryInfo.reviewPrs, JSON.stringify(deliveryInfo.steps)).toMatchObject([
              { prNumber: 215, ready: false, independentReviewers: ['independent'] },
            ]);
            expect(deliveryInfo).toMatchObject({
              prChain: [
                { kind: 'spec', prNumber: 214 },
                { kind: 'code', prNumber: 215, dependsOnPrNumber: 214 },
              ],
              riskAssessment: {
                riskScore: expect.any(Number) as unknown,
                signals: expect.any(Array) as unknown,
                autoMerged: false,
              },
              mergeConditions: expect.arrayContaining([
                expect.objectContaining({ text: expect.stringContaining('职责分离') as unknown, met: true }),
              ]) as unknown,
            });
            // A fallback lead still needs passing CI.
            const mine = (actor: string) =>
              request<{ items: { id: string; assigneeMemberIds: string[] }[]; pendingCount: number }>(
                'entry/v1/todos?mineOnly=true&status=pending&workId=' + id,
                undefined,
                actor,
              );
            const first = await mine(lead);
            expect(first).toMatchObject({ pendingCount: 1, items: [{ assigneeMemberIds: [lead] }] });
            const gateId = first.items[0]!.id;
            const approve = (actor: string, status: number) =>
              request(
                'entry/v1/todos/' + gateId + '/resolve',
                { selectedOptionId: 'approve', decision: 'approve', channel: 'workbench' },
                actor,
                status,
              );
            await approve(lead, 409);
            expect(aiComments).toHaveLength(1);
            expect(
              git('--git-dir=' + publishRepo, 'rev-parse', 'main')
                .toString()
                .trim(),
            ).toBe(baseCommitSha);
            expect(
              git('--git-dir=' + publishRepo, 'rev-parse', 'fasrun/' + deliveryInfo.workKey + '-attempt-2')
                .toString()
                .trim(),
            ).toBe(commitSha);
            const evidenceDir = join(storage, 'screenshots');
            mkdirSync(evidenceDir);
            writeFileSync(
              join(evidenceDir, 'home.png'),
              Buffer.from(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
                'base64',
              ),
            );
            const fileStorage = createLocalFileStorage(storage);
            const runId = deliveryInfo.latestExecutionId;
            const [artifact] = await collectE2eVisualEvidence({
              orgId,
              runId,
              workId: id,
              stepId: 'execute_work',
              attemptNumber: 2,
              evidenceDir,
              fileStorage,
            });
            await fileStorage.put(
              'evidence/' + orgId + '/' + runId + '/manifest.json',
              Buffer.from(
                JSON.stringify({
                  status: 'passed',
                  testAccountMask: '••••',
                  captured: { [artifact!.ref]: artifact!.capturedAt },
                }),
              ),
            );
            const evidenceDb = new pg.Pool({ connectionString: db.ownerUrl });
            try {
              await evidenceDb.query(
                'update environment.execution_run set evidence_refs=$1::jsonb where org_id=$2 and id=$3',
                [JSON.stringify([artifact!.ref]), orgId, runId],
              );
            } finally {
              await evidenceDb.end();
            }
            expect(await context(id)).toMatchObject({
              e2eEvidence: {
                prNumber: 215,
                status: 'passed',
                stepCount: 1,
                testAccountMask: '••••',
                steps: [{ index: 1, screenshotRef: artifact!.ref }],
              },
            });
            ciReady = true;
            const vault = 'connect/v1/plugin-secrets';
            const secretRef = 'sonar:team/ci';
            const secrets = { secretRef, label: '团队代码质量', allowedDomains: ['sonar.internal'] };
            await request(vault, undefined, platform, 403);
            await request(vault, { ...secrets, secretValue: token });
            await request(vault, { ...secrets, secretValue: replacement });
            expect(await request(vault)).toMatchObject({ count: 1, items: [secrets] });
            const storedRefs = (await store.listIntegrations(orgId)).filter((i) => i.config.secretRef === secretRef);
            expect(storedRefs).toHaveLength(1);
            const storedKeys = await store.listEnvelopes(orgId, storedRefs[0]!.id);
            expect(storedKeys).toHaveLength(1);
            expect(JSON.stringify([storedKeys, storedRefs])).not.toContain(replacement);
            const pluginRoot = 'governance/v1/plugins';
            const builtins = (await request<{ items: { id: string; pluginName: string }[] }>(pluginRoot)).items;
            const gate = pluginRoot + '/' + builtins.find((p) => p.pluginName.endsWith('external-quality-gate'))!.id;
            for (const endpointUrl of [
              'http://sonar.internal',
              'https://127.0.0.1',
              'https://sonar.internal@evil.test',
              'https://evil.test',
            ]) {
              const denied = await connect.server.inject({
                method: 'POST',
                url: '/internal/connect/v1/plugins/quality-gate/evaluate',
                headers: { 'x-fasrun-internal-token': internal },
                payload: { orgId, endpointUrl, apiTokenRef: secretRef, dryRun: true },
              });
              expect(denied.statusCode).toBe(422);
            }
            expect(gateCalls).toBe(0);
            const gateConfig = (endpointUrl: string, status = 200) =>
              request(
                gate + '/config',
                { scopeType: 'organization', scopeRefId: orgId, values: { endpointUrl, apiTokenRef: secretRef } },
                memberId,
                status,
              );
            await gateConfig('http://sonar.internal', 422);
            await gateConfig('https://evil.invalid', 422);
            await gateConfig('https://sonar.internal/check');
            expect(await request(gate + '/test', {})).toMatchObject({ status: 'pass', ok: true });
            expect(observedAuth === 'Bearer ' + replacement).toBe(true);
            await request(gate + '/lifecycle', { action: 'start' });
            grade = 'C';
            expect(await request(gate + '/test', {})).toMatchObject({
              status: 'fail',
              summary: '质量评级 C 低于最低要求 B',
            });
            const sync = () =>
              request<{ reviewPrs: { ready: boolean; externalChecks: { status: string; name: string }[] }[] }>(
                works + '/' + id + '/sync-pr',
                {},
              );
            grade = 'offline';
            expect((await sync()).reviewPrs[0]?.ready).toBe(false);
            grade = 'C';
            const rejected = (await sync()).reviewPrs[0]!;
            expect(rejected.ready).toBe(false);
            expect(rejected.externalChecks).toContainEqual(
              expect.objectContaining({ name: '外部质量门禁', status: 'failed' }),
            );
            grade = 'A';
            const passed = (await sync()).reviewPrs[0]!;
            expect(passed.ready).toBe(true);
            expect(passed.externalChecks).toContainEqual(
              expect.objectContaining({ name: '外部质量门禁', status: 'passed' }),
            );
            await request(gate + '/lifecycle', { action: 'stop' });
            const beforeStop = gateCalls;
            expect(JSON.stringify(await sync())).not.toContain('外部质量门禁');
            expect(gateCalls).toBe(beforeStop);
            expect(
              (
                await api.inject({
                  method: 'DELETE',
                  url: '/api/' + vault + '/' + encodeURIComponent(secretRef),
                  headers: { authorization: 'Bearer ' + memberId },
                })
              ).statusCode,
            ).toBe(200);
            expect(await request(vault)).toMatchObject({ count: 0 });
            await request(gate + '/test', {}, memberId, 422);
            expect(await request(works + '/' + id + '/sync-pr', {})).toMatchObject({ reviewPrs: [{ ready: true }] });
            // Independent GitHub approval alone does not allow self-approval in a multi-person org.
            await approve(memberId, 403);
            expect(await mine(memberId)).toMatchObject({ pendingCount: 0, items: [] });
            const roles = createRbacRepository(database);
            const assign = (actor: string, roleCode: 'merge_approver' | 'team_lead', scopeRefId: string) =>
              roles.insertRoleAssignment({
                orgId,
                memberId: actor,
                roleCode,
                scopeType: 'team',
                scopeRefId,
                createdBy: memberId,
              });
            const foreign = await assign(security, 'team_lead', secondTeam.id);
            expect(await mine(security)).toMatchObject({ pendingCount: 0, items: [] });
            await approve(security, 403);
            await roles.revokeRoleAssignment(orgId, foreign.id);
            const orgLead = await roles.insertRoleAssignment({
              orgId,
              memberId: security,
              roleCode: 'team_lead',
              scopeType: 'organization',
              scopeRefId: orgId,
              createdBy: memberId,
            });
            expect(await mine(security)).toMatchObject({ pendingCount: 1, items: [{ id: gateId }] });
            await roles.revokeRoleAssignment(orgId, orgLead.id);
            // An explicit reviewer supersedes even a lead with a stored assignment.
            const explicit = await assign(security, 'merge_approver', teamId);
            expect(await mine(security)).toMatchObject({ items: [{ id: gateId, assigneeMemberIds: [security] }] });
            expect(await mine(lead)).toMatchObject({ pendingCount: 0, items: [] });
            await approve(lead, 403);
            await roles.revokeRoleAssignment(orgId, explicit.id);
            const directory = createIdentityDirectoryRepository(database);
            const others = (await directory.listMembers(orgId)).filter((m) => !m.deactivatedAt && m.id !== memberId);
            for (const other of others) await directory.deactivateMember(orgId, other.id);
            solo = true;
            expect(await request(works + '/' + id + '/sync-pr', {})).toMatchObject({
              reviewPrs: [{ ready: true, soloSelfHosting: true, independentReviewers: [] }],
            });
            const source = 'refs/heads/fasrun/' + deliveryInfo.workKey + '-attempt-2';
            await expect(resolveGate(id, 'merge_approval', 'approve')).rejects.toThrow('提交发起人');
            expect(await request(works + '/' + id)).toMatchObject({ status: 'waiting_human_gate' });
            // Only the initiator and a new lead are active. No rewrite of the old todo is needed.
            await directory.reactivateMember(orgId, security, memberId);
            await directory.addMemberToTeam({ orgId, teamId, memberId: security, createdBy: memberId });
            solo = false;
            // A group grant must also move an existing PR gate to the current approver.
            const groups = teamUserGroups(database, orgId, teamId);
            const group = await groups.save(memberId, '', { name: '架构评审组' });
            await groups.save(memberId, group!, { add: [security, memberId] });
            await groups.save(memberId, group!, { roles: ['merge_approver'] });
            const mergeRule = 'identity/v1/permission-rules/builtin.pr.merge';
            const designOnly = { enabled: true, grantedRoles: ['design_reviewer'] };
            await request(mergeRule, designOnly);
            expect(await mine(security)).toMatchObject({ pendingCount: 0 });
            await approve(security, 403);
            await groups.save(memberId, group!, { roles: ['design_reviewer'] });
            expect(await mine(security)).toMatchObject({ items: [{ id: gateId, assigneeMemberIds: [security] }] });
            await request(mergeRule, { ...designOnly, enabled: false });
            expect(await mine(security)).toMatchObject({ pendingCount: 0 });
            await approve(security, 403);
            await request(mergeRule + '/reset', {});
            expect(await mine(security)).toMatchObject({ pendingCount: 0 });
            await request(mergeRule, designOnly);
            const original = await core.todoNotificationService.getTodo(orgId, gateId);
            expect(original?.assigneeMemberIds).toEqual([lead]);
            await approve(memberId, 403);
            expect(await mine(security)).toMatchObject({
              pendingCount: 1,
              items: [{ id: gateId, assigneeMemberIds: [security] }],
            });
            expect(await request(works + '/' + id + '?context=1', undefined, security)).toMatchObject({
              approvers: [{ memberId: security }],
              todos: expect.arrayContaining([expect.objectContaining({ id: gateId, canResolve: true })]) as unknown,
            });
            git('--git-dir=' + publishRepo, 'update-ref', source, baseCommitSha, commitSha);
            await expect(resolveGate(id, 'merge_approval', 'approve', security)).rejects.toThrow(/合并冲突|提交已变化/);
            expect(await request(works + '/' + id)).toMatchObject({ status: 'waiting_human_gate' });
            git('--git-dir=' + publishRepo, 'update-ref', source, commitSha, baseCommitSha);
            await approveWithConcurrentSync(id, 'merge_approval', security);
            expect((await core.todoNotificationService.getTodo(orgId, gateId))?.resolvedBy).toBe(security);
            await request(mergeRule + '/reset', {});
            await groups.save(memberId, group!, { delete: true });
            // Losing the group's last matching grant also invalidates the trigger's old OAuth credential.
            expect(await request(oauth + '/status', undefined, memberId)).toMatchObject({ authorized: false });
            oauthTrigger = true;
            await request(await authorize(memberId), undefined, memberId);
            oauthTrigger = false;
            const target = 'refs/heads/' + deliveryInfo.reviewPrs[0]!.baseBranch;
            expect(
              git('--git-dir=' + publishRepo, 'rev-parse', target)
                .toString()
                .trim(),
            ).toBe(commitSha);
            git('--git-dir=' + publishRepo, 'update-ref', target, baseCommitSha, commitSha);
            for (const other of others)
              if (other.id === lead) await restoreLead();
              else if (other.id !== security) await directory.reactivateMember(orgId, other.id, memberId);
          } else {
            expect(deliveryInfo.deliverySummary.prSkippedReason).toContain('验收');
            await resolveGate(id, 'acceptance', 'approve');
          }
          expect((await context(id)).steps.slice(-2).map((s) => s.status)).toEqual(['completed', 'completed']);
          expect(await request(works + '/' + id)).toMatchObject({ status: 'completed' });
          const {
            latestExecutionId,
            latestTraceId,
            runs,
            workKey,
            latestExecutionCode: executionCode,
          } = await context(id);
          expect(workKey).toMatch(/^WRK-\d+$/);
          expect(executionCode).toBe(workKey.replace('WRK-', 'EXE-') + '-' + runs[0]!.attemptNumber);
          expect(runs[0]?.executionCode).toBe(executionCode);
          expect(await request(works + '?q=' + executionCode.toLowerCase())).toMatchObject({
            count: 1,
            items: [{ id, workKey, latestRun: { executionCode } }],
          });
          const summaries = await request<{ items: { id: string }[] }>(works + '?summary=1');
          expect(summaries.items.find((w) => w.id === id)).toMatchObject({ latestExecutionId, latestTraceId });
          expect(runs[0]).toMatchObject({ traceId: latestTraceId, id: latestExecutionId });
          const logs = await request<{ items: { text: string }[] }>(
            works + '/' + id + '/runs/' + latestExecutionId + '/logs',
          );
          expect(logs.items[0]?.text).toContain('REDACTED');
          const traces = 'insight/v1/traces';
          const extra = await request<{
            nodeCode: string;
            externalTicketKey: string | null;
            externalTicketLabel: string | null;
            todos: { todoCode: string }[];
          }>(works + '/' + id + '?context=1');
          if (id === direct) expect(extra.externalTicketKey).toBe('PAY-456');
          expect(extra.nodeCode).toMatch(/^NOD-\d+$/);
          expect(extra.todos).toContainEqual(
            expect.objectContaining({ todoCode: workKey.replace('WRK-', 'TDO-') + '-1' }),
          );
          const aliases = [extra.nodeCode, ...new Set([extra.externalTicketKey!, extra.externalTicketLabel!])];
          for (const q of [workKey, executionCode, executionCode.replace('EXE-', 'run-'), ...aliases]) {
            const result = await request<{ groups: { items: { code: string }[] }[] }>(
              'entry/v1/search?q=' + encodeURIComponent(q),
            );
            expect(
              result.groups.flatMap((g) => g.items.map((r) => r.code)),
              q,
            ).toContain(q === extra.nodeCode ? q : /^(run|exe)-/i.test(q) ? executionCode : workKey);
          }

          for (const q of [workKey, executionCode, extra.externalTicketKey!]) {
            const url = '?q=' + encodeURIComponent(q);
            expect((await scoped('entry/v1/search' + url, secondTeam.id)).json()).toMatchObject({ totalCount: 0 });
            expect((await scoped(traces + url, secondTeam.id)).json()).toMatchObject({ items: [] });
          }
          for (const filter of [
            'workId=' + id,
            'executionId=' + latestExecutionId,
            'traceId=' + latestTraceId,
            ...aliases.map((key) => 'q=' + encodeURIComponent(key)),
            'q=' + workKey.toLowerCase(),
            'workId=' + workKey,
            'executionId=' + executionCode.toLowerCase(),
            'q=' + executionCode.replace('EXE-', 'RUN-'),
            'q=' + id,
            'q=' + latestExecutionId,
            'q=' + latestTraceId,
          ])
            expect((await request<{ items: unknown[] }>(traces + '?' + filter)).items).toContainEqual(
              expect.objectContaining({
                traceId: latestTraceId,
                workKey,
                executionCode,
                externalTicketKey: extra.externalTicketKey,
              }),
            );
          const detail = await request<{
            spans: { kind: string; events: unknown[] }[];
            logs: unknown[];
            auditEvents: { payload: Record<string, unknown> }[];
          }>(traces + '/' + latestTraceId);
          expect(detail).toMatchObject({ workKey, executionCode });
          expect(detail.spans).toContainEqual(
            expect.objectContaining({
              kind: 'model_call',
              attributes: expect.objectContaining({
                'gen_ai.response.model': 'gpt-5-codex-actual',
                'gen_ai.request.model': expect.stringMatching(/^gpt-/) as unknown,
                'fasrun.model.tier': expect.any(String) as unknown,
                'fasrun.model.routing_reason': expect.any(String) as unknown,
              }) as unknown,
            }),
          );
          expect(await request(traces + '?q=WRK-999999')).toEqual({ items: [], count: 0 });
          expect(detail.spans.map((s) => s.kind)).toEqual(expect.arrayContaining(['step_run', 'gate_wait']));
          expect(detail.spans.some((s) => s.events.length)).toBe(true);
          expect(detail.logs.length).toBeGreaterThan(0);
          const receipt = detail.auditEvents.find(
            (ev) => ev.payload.traceId === latestTraceId && ev.payload.executionId === latestExecutionId,
          );
          expect(receipt?.payload.workId).toBe(id);
          expect(receipt?.payload.stepRunId).toBeTruthy();
          expect(receipt?.payload.controlFlowVersion).toBeTruthy();
          expect(JSON.stringify(detail)).not.toContain('should-be-hidden');
        }
        await vi.waitFor(() => expect(comments.has('fasrun-completed-' + synced)).toBe(true));
        if (failedWork !== todos[0]!.workId) await resolveGate(failedWork, 'waiting_input', 'confirm');
        unconfigured = true;
        await resolveGate(failedWork, 'spec_review', 'approve');
        expect(await request(works + '/' + failedWork)).toMatchObject({ status: 'needs_human' });
        expect(JSON.stringify(await request('entry/v1/todos?status=pending'))).toContain(
          '未配置团队模型网关，请在「连接器」配置模型网关或改用个人订阅',
        );
        expect(attempts).toBe(0);
        unconfigured = false;
        await resolveGate(failedWork, 'needs_human', 'retry');
        await vi.waitFor(async () => expect((await context(failedWork)).availableActions).toContain('retry'), {
          timeout: 5000,
        });
        expect(attempts).toBe(2);
        expect(failureDispatches[1]).toMatchObject({ previousFailure: '首次执行超时' });
        expect(failureDispatches[1]).not.toHaveProperty('humanAnswer');
        expect(failureDispatches[1]).not.toHaveProperty('answer');
        const exhaustion =
          '执行链已耗尽，请检查日志后重试。最近一次失败：提交历史已改写基线提交，请基于基线 HEAD 新增提交，严禁 amend 或改写基线历史。';
        expect((await context(failedWork)).steps).toContainEqual(
          expect.objectContaining({ stepId: 'execute_work', status: 'failed', summary: exhaustion }),
        );
        const pendingRetries = await request<{ items: { workId: string; kind: string }[] }>(
          'entry/v1/todos?status=pending',
        );
        expect(pendingRetries.items.find((t) => t.workId === failedWork && t.kind === 'needs_human')).toMatchObject({
          decisionCard: { blockingReason: exhaustion },
        });
        await request(works + '/' + failedWork + '/retry', {});
        await vi.waitFor(async () => expect((await context(failedWork)).runs[0]?.status).toBe('waiting_input'), {
          timeout: 5000,
        });
        expect(await context(failedWork)).toMatchObject({ conversations: [{ status: 'pending', answer: '' }] });
        await resolveGate(failedWork, 'waiting_input', 'continue');
        expect(await context(failedWork)).toMatchObject({ conversations: [{ answer: 'continue' }] });
        await vi.waitFor(() => expect(frames).toContain('continue'));
        const revokedWork = await createOrchestrationRepository(
          createDatabaseService(pool, 'orchestration'),
        ).findWorkById(orgId, failedWork);
        await createAuthorizationRepository(database).insertAuthorizationRevocation({
          orgId,
          authorizationRecordId: revokedWork!.authorizationRecordId,
          reason: '撤销工作权限',
          createdBy: memberId,
          revokedBy: memberId,
        });
        const revokedRun = (await context(failedWork)).latestExecutionId;
        await request(
          works + '/' + failedWork + '/runs/' + revokedRun + '/steer',
          { text: '撤销后不得进入会话' },
          memberId,
          403,
        );
        await vi.waitFor(() => expect(frames.filter((f) => f === 'cancel')).toHaveLength(2));
        expect(steered).toHaveLength(1);
        expect(await request(works + '/' + failedWork)).toMatchObject({ status: 'needs_human' });
        await request(works + '/' + failedWork + '/cancel', {});
        await vi.waitFor(() => expect(frames.filter((f) => f === 'cancel')).toHaveLength(2));
        expect(await request(works + '/' + failedWork)).toMatchObject({ status: 'cancelled' });
        // Select a real connected node and an executor outside the default Codex chain.
        const connected = await request<typeof options>(catalogPath);
        expect(connected).toMatchObject({
          modelsByExecutor: { agy: [{ id: 'gemini-neon-medium', label: 'Gemini Neon (Medium)' }] },
        });
        const reportModels = async () => {
          client.sendFrame({
            kind: 'heartbeat',
            payload: {
              executors: [
                {
                  executor: 'codex',
                  version: '1.0.0',
                  personalSubscriptionLoggedIn: false,
                  models: [{ id: 'gpt-5-codex' }],
                },
                {
                  executor: 'agy',
                  version: '1.5.26',
                  personalSubscriptionLoggedIn: false,
                  models: [{ id: 'gemini-4-neon-medium' }],
                },
                { executor: 'claude-code', version: '2.0.0', personalSubscriptionLoggedIn: false },
              ],
            },
          });
          await vi.waitFor(async () =>
            expect(await request<typeof options>(catalogPath)).toMatchObject({
              modelsByExecutor: { agy: [{ id: 'gemini-4-neon-medium' }] },
            }),
          );
        };
        await reportModels();
        const nodeId = connected.nodes.find((n) => n.name === 'test-node')!.id;
        expect(
          JSON.stringify(
            await request(works, { ...pinExecutor(nodeId, 'agy'), callMode: 'personal_subscription' }, memberId, 409),
          ),
        ).toContain('所选机器未登录 Google Antigravity CLI 个人订阅');
        for (const executor of ['claude-code', 'codex']) {
          const created = await request<{ work: { id: string } }>(works, pinExecutor(nodeId, executor), memberId, 201);
          expect(await context(created.work.id)).toMatchObject({ planned: { executor } });
          await request(works + '/' + created.work.id + '/cancel', {});
        }
        await request(strategyPath, { defaultEnvTemplateId: customEnv.id });
        const agy = (await request<{ work: { id: string } }>(works, pinExecutor(nodeId, 'agy'), memberId, 201)).work.id;
        await resolveGate(agy, 'waiting_input', 'confirm');
        await resolveGate(agy, 'spec_review', 'approve');
        await vi.waitFor(
          () =>
            expect(executorFrames.get(agy)).toEqual({
              executor: 'agy',
              model: 'gemini-4-neon-medium',
              timeoutMs: 3270000,
            }),
          {
            timeout: 5000,
          },
        );
        const agyRun = await core.environmentRepository.findRunById(orgId, (await context(agy)).latestExecutionId);
        expect(agyRun).toMatchObject({
          nodeId,
          executorKey: 'agy',
          resolvedModel: 'gemini-4-neon-medium',
          reasoningEffort: null,
        });
        await request(works + '/' + agy + '/takeover', { reason: '人工修改' });
        await vi.waitFor(async () => expect((await context(agy)).runs[0]?.status).toBe('taken_over'), {
          timeout: 5000,
        });
        await request(works + '/' + agy + '/handback', { note: '已修改，请继续' });
        await vi.waitFor(async () => expect((await context(agy)).runs[0]?.status).toBe('running'), { timeout: 5000 });
        loseTakeoverAck = true;
        const detachedRun = (await context(agy)).latestExecutionId;
        await request(works + '/' + agy + '/takeover', { reason: '节点失联' });
        expect(revoked.has('key-' + issued)).toBe(true);
        await core.nodeGrpcServer!.scanHeartbeats(new Date(Date.now() + 3600000));
        expect(await core.environmentRepository.findRunById(orgId, detachedRun)).toMatchObject({
          status: 'taken_over',
        });
        await vi.waitFor(() => expect(core!.nodeGrpcServer!.isNodeConnected(nodeId)).toBe(true), { timeout: 10000 });
        await reportModels();
        await request(works + '/' + agy + '/handback', { note: '恢复连接' });
        await vi.waitFor(async () => expect((await context(agy)).runs[0]?.status).toBe('running'), { timeout: 5000 });
        await request(works + '/' + agy + '/cancel', {});
        await request(strategyPath, { defaultEnvTemplateId: null });
        expect(issued).toBe(9);
        expect(revoked.size).toBe(issued);
        expect(receivedKeys).toEqual(new Set([...revoked].map((id) => 'fixture-' + id)));
        expect((await request<{ items: unknown[] }>('entry/v1/todos?status=pending')).items).not.toContainEqual(
          expect.objectContaining({ workId: failedWork }),
        );
        // TC-SELF-001 · reuse the authenticated local PostgreSQL, HTTP and mTLS fixtures.
        wave4 = true;
        const dual = {
          ...pinned(nodeId),
          maxReplans: 4,
          launch: {
            ...pinned(nodeId).launch,
            reference: { ...launch.reference, writeback: true },
            stepExecutors: {
              spec_draft: { executor: 'agy' },
              code_execute: { executor: 'codex' },
              ai_review: { executor: 'agy' },
              ci_repair: { executor: 'codex' },
            },
          },
        };
        await request(
          works,
          {
            ...dual,
            launch: {
              ...dual.launch,
              stepExecutors: { spec_draft: { executor: 'agy', modelId: 'not-in-node-catalog' } },
            },
          },
          memberId,
          409,
        );
        const invalidModel = await request(
          works,
          {
            ...dual,
            launch: {
              ...dual.launch,
              executor: 'codex',
              modelSelection: { mode: 'explicit', model: 'gpt-custom-unreported' },
            },
          },
          memberId,
          409,
        );
        expect(JSON.stringify(invalidModel)).toContain('在线节点未上报该模型');
        const draftOnly = await request<{ work: { id: string } }>(
          works,
          {
            ...dual,
            launch: {
              ...dual.launch,
              endMode: 'spec_only',
              reference: launch.reference,
              stepExecutors: {
                ...dual.launch.stepExecutors,
                code_execute: { executor: 'codex', modelId: 'not-in-node-catalog' },
              },
            },
          },
          memberId,
          201,
        );

        const self = (await request<{ work: { id: string } }>(works, dual, memberId, 201)).work.id;
        const key = (await request<{ workKey: string }>(works + '/' + self)).workKey;
        const path = works + '/' + self;
        const stage = async (i: number, role: string, executorKey: string) => {
          await vi.waitFor(
            async () => {
              if (!stages[i]) {
                const detail = await context(self);
                expect(
                  stages[i],
                  role +
                    JSON.stringify(detail)
                      .match(
                        /.{0,15}(?:失败|不符合|需人工|未发布|等待|summary|queueReason|status|validation|校验).{0,65}/g,
                      )
                      ?.join(' '),
                ).toBeDefined();
              }
            },
            { timeout: 4000 },
          );
          expect(stages[i]!.payload).toMatchObject({ stageRole: role, executorKey });
          return stages[i]!;
        };
        const commit = (files: string[], content: Record<string, string> = {}) => {
          const base = git('rev-parse', 'HEAD').toString().trim();
          for (const file of files) {
            mkdirSync(join(fixture, file, '..'), { recursive: true });
            writeFileSync(join(fixture, file), content[file] ?? '# TC-SELF-' + stages.length + ' ' + base);
          }
          git('add', '--', ...files);
          git('-c', 'user.name=test', '-c', 'user.email=test@example.test', 'commit', '-qsm', 'feat: self');
          const sha = git('rev-parse', 'HEAD').toString().trim();
          const file = join(storage, sha + '.bundle');
          git('bundle', 'create', file, base + '..HEAD');
          return {
            ...deliver,
            baseCommitSha: base,
            commitSha: sha,
            changedFiles: files.sort(),
            bundleBase64: readFileSync(file).toString('base64'),
            reviewFindings: [],
          };
        };
        git('checkout', '-q', '--detach', baseCommitSha);
        await resolveGate(self, 'waiting_input', 'confirm');
        const draft = await stage(0, 'spec_draft', 'agy');
        const specResult = commit(
          ['requirements.md', 'tasks.md', 'design.md', 'meta.yaml', 'specs/sample/spec.md'].map(
            (file) => 'fasrun/changes/SF-12-self-hosting/' + file,
          ),
        );
        draft.complete({
          ...specResult,
          sandboxMode: 'macos_seatbelt',
          specValidated: true,
          specDocuments: {
            requirements: '仅更新 README.md',
            design: '文档',
            tasks: '- [x] T001 检查\n- [ ] T005 更新 README.md',
          },
        });
        const waitPr = async (number: number) =>
          vi.waitFor(
            async () => {
              const info = await request<{ prChain: { prNumber: number }[] }>(path + '?context=1');
              expect(
                info.prChain.at(-1)?.prNumber,
                JSON.stringify(info)
                  .match(/.{0,40}(?:失败|不符合|需人工|未发布|等待|summary).{0,85}/g)
                  ?.join(' '),
              ).toBe(number);
            },
            { timeout: 5000 },
          );
        await waitPr(216);
        const specDetail = await context(self);
        expect(specDetail.layers.find((l) => l.layer === 'requirements')?.content).toBe('仅更新 README.md');
        expect(specDetail.layers.find((l) => l.layer === 'design')?.content).toBe('文档');
        expect(specDetail).toMatchObject({
          deliveryStage: 'awaiting_spec_pr_merge',
          specDirectory: 'fasrun/changes/SF-12-self-hosting',
          planTasks: ['[x] T001 检查', '[ ] T005 更新 README.md'],
          runs: [
            {
              sandboxMode: 'macOS Seatbelt',
              delivery: { commitSha: specResult.commitSha, changedFiles: specResult.changedFiles },
            },
          ],
        });
        const revise = (file: string) => {
          const next = commit(['fasrun/changes/SF-12-self-hosting/' + file]);
          git('push', '-q', publishRepo, 'HEAD:refs/heads/fasrun/' + key + '-spec');
          return next;
        };
        const revision = revise('requirements.md');
        await request(path + '/sync-pr', {});
        expect(JSON.stringify(await context(self))).toContain('规格 PR 已更新至 ' + revision.commitSha.slice(0, 8));
        expect(stages).toHaveLength(1);
        const mergedRevision = revise('design.md');
        const spec = prs.get('fasrun/' + key + '-spec')!;
        git(
          '--git-dir=' + publishRepo,
          'update-ref',
          'refs/heads/' + spec.base.ref,
          mergedRevision.commitSha,
          baseCommitSha,
        );
        const specApprovals = 'entry/v1/todos?mineOnly=true&status=pending&workId=' + self;
        const specGate = await request<{ items: { id: string }[] }>(specApprovals, undefined, lead);
        expect(specGate).toMatchObject({ items: [{ kind: 'spec_review', assigneeMemberIds: [lead] }] });
        const specRoles = createRbacRepository(database);
        const reviewer = await specRoles.insertRoleAssignment({
          orgId,
          memberId: security,
          roleCode: 'merge_approver',
          scopeType: 'team',
          scopeRefId: teamId,
          createdBy: memberId,
        });
        expect(await request(specApprovals, undefined, lead)).toMatchObject({ items: [], pendingCount: 0 });
        expect(await request(specApprovals, undefined, security)).toMatchObject({
          items: [{ id: specGate.items[0]!.id, assigneeMemberIds: [security] }],
          pendingCount: 1,
        });
        await specRoles.revokeRoleAssignment(orgId, reviewer.id);
        await request(
          'entry/v1/todos/' + specGate.items[0]!.id + '/resolve',
          { selectedOptionId: 'approve', decision: 'approve' },
          memberId,
          403,
        );
        mergedSpec = true;
        const sendPrEvent = async (event: string, body: object, delivery = event) => {
          const payload = JSON.stringify({ repository: { full_name: repo }, ...body });
          const response = await connect!.server.inject({
            url: '/webhooks/github?orgId=' + orgId + '&integrationId=' + id,
            method: 'POST',
            payload,
            headers: {
              'content-type': 'application/json',
              'x-hub-signature-256': 'sha256=' + createHmac('sha256', webhookSecret).update(payload).digest('hex'),
              'x-github-delivery': 'wave4-' + delivery,
              'x-github-event': event,
            },
          });
          expect(response.statusCode, response.body).toBe(200);
        };
        const closed = {
          action: 'closed',
          pull_request: { ...spec, id: 123216, state: 'closed', merged: true, user: { login: 'writer' } },
        };
        await sendPrEvent('pull_request', closed);
        await sendPrEvent('pull_request', closed);
        const code = await stage(1, 'code_execute', 'codex');
        expect(code.payload.fetchBaseBeforeAttempt).toBe(true);
        expect(code.payload).toMatchObject({ specChangeDir: 'SF-12-self-hosting', targetTaskId: 'T005' });
        const firstCode = commit(['README.md']);
        code.complete(firstCode);
        const review = await stage(2, 'ai_review', 'agy');
        expect(review.payload.reviewBundle).toBeDefined();
        expect(code.payload.baseBundle).toMatchObject({
          headSha: mergedRevision.commitSha,
          ref: 'refs/heads/' + spec.base.ref,
        });
        expect(review.payload.goal).toContain('fasrun/changes/SF-12-self-hosting/');
        expect(review.payload).toMatchObject({
          title: code.payload.title,
          specChangeDir: 'SF-12-self-hosting',
          baseBundle: { headSha: firstCode.baseCommitSha },
        });
        review.complete({ reviewModel: 'gemini-4-neon-medium', reviewFindings: [] });
        await waitPr(217);
        await vi.waitFor(() =>
          expect(outbound.map((x) => x.idempotencyKey)).toEqual([
            'work:' + self + ':created',
            'work:' + self + ':pr:216',
            'work:' + self + ':pr:217',
          ]),
        );
        expect(outbound[2]?.payload).toMatchObject({
          actionKind: 'issue_comment',
          body: key + ' · 已打开 PR https://github.com/' + repo + '/pull/217',
        });
        expect(prs.get('fasrun/' + key)?.title).toMatch(/^SF-12 T005 /);
        expect(code.payload.goal).toContain('fasrun/changes/SF-12-self-hosting/');
        expect(await context(self)).toMatchObject({
          prChain: [{ status: 'merged' }, { dependsOnPrNumber: 216 }],
          runs: ['ai_review', 'code_execute', 'spec_draft'].map((stageRole) => ({
            stageRole,
            modelSource: 'launch.stepExecutors',
          })),
          executionChecks: { executionCode: 'EXE-' + key.split('-')[1] + '-2' },
        });
        for (const index of [3, 5]) {
          if (index === 3) {
            const policyDb = new pg.Pool({ connectionString: db.ownerUrl });
            try {
              await policyDb.query(
                'update knowledge.fasfile_cache set raw_content=raw_content || $3 where org_id=$1 and repo=$2',
                [orgId, repo, '\nautoRepairOnCiFailure: true\nmaxCiRepairAttempts: 4\n'],
              );
            } finally {
              await policyDb.end();
            }
            const check = {
              action: 'completed',
              check_run: { conclusion: 'failure', pull_requests: [{ ...prs.get('fasrun/' + key), id: 123217 }] },
            };
            await sendPrEvent('check_run', check);
            await sendPrEvent('check_run', check);
          } else {
            reviewRequested = true;
            const rejected = {
              action: 'submitted',
              pull_request: { ...prs.get('fasrun/' + key), id: 123217, state: 'open', user: { login: 'writer' } },
              review: { id: 700, user: { login: 'reviewer' }, state: 'changes_requested', body: '请修复链接。' },
            };
            await sendPrEvent('pull_request_review', rejected);
            await sendPrEvent('pull_request_review', rejected);
          }
          const repair = await stage(index, 'ci_repair', 'codex');
          expect(repair.payload).toMatchObject({
            baseBundle: { ref: 'refs/heads/fasrun/' + key, headSha: git('rev-parse', 'HEAD').toString().trim() },
            resumeBranch: 'fasrun/' + key,
            headSha: git('rev-parse', 'HEAD').toString().trim(),
            diagnostics: { taint: 'untrusted' },
          });
          expect(JSON.stringify(repair.payload)).not.toContain('should-be-hidden');
          if (index === 5) expect(JSON.stringify(repair.payload.diagnostics)).toContain('请修复链接');
          repair.complete(commit(['README.md']));
          (await stage(index + 1, 'ai_review', 'agy')).complete({
            reviewModel: 'gemini-4-neon-medium',
            reviewFindings: [],
          });
          await vi.waitFor(
            async () => {
              expect(await context(self)).toMatchObject({
                repairing: false,
                repairAttempts: (index - 1) / 2,
                prChain: [{ prNumber: 216 }, { prNumber: 217, commitSha: git('rev-parse', 'HEAD').toString().trim() }],
              });
            },
            { timeout: 5000 },
          );
        }
        reviewRequested = false;
        repairChecksPassed = true;
        interveneOnly = true;
        expect(await request(path + '/repair-options')).toMatchObject({
          nodes: expect.arrayContaining([expect.objectContaining({ id: nodeId })]) as unknown,
        });
        interveneOnly = false;
        const history = await context(self);
        expect(history.runs.flatMap((r) => (r.delivery ? [r.delivery.commitSha] : []))).toEqual(
          expect.arrayContaining([specResult.commitSha, firstCode.commitSha]),
        );
        expect(history.runs.filter((r) => 'delivery' in r)).toHaveLength(4);
        await request(path + '/review', {});
        (await stage(7, 'ai_review', 'agy')).complete({});
        await vi.waitFor(async () => expect(await request(path)).toMatchObject({ status: 'needs_human' }), {
          timeout: 5000,
        });
        expect(await request(path + '/sync-pr', {})).toMatchObject({
          reviewPrs: [{ prNumber: 217, aiBlockingIssuesCount: 0 }],
        });
        await request(path + '/review', {});
        const rerun = await stage(8, 'ai_review', 'agy');
        expect(rerun.payload.reviewBundle).toMatchObject({ head: git('rev-parse', 'HEAD').toString().trim() });
        rerun.complete({ reviewFindings: [], reviewModel: 'gemini-4-neon-medium' });
        await vi.waitFor(async () => expect(await request(path)).toMatchObject({ status: 'waiting_human_gate' }), {
          timeout: 8000,
        });
        const manual = await request<{ canReturn: boolean; evidenceRunId: string }>(path + '?context=1');
        expect(manual.canReturn).toBe(true);
        expect(manual).toMatchObject({
          reviewPrs: [
            {
              branch: 'fasrun/' + key,
              riskScore: expect.any(Number) as unknown,
              generatedByExecutionCode: expect.any(String) as unknown,
            },
          ],
        });
        const pendingReturn = await request<{ items: { id: string; kind: string }[] }>(specApprovals, undefined, lead);
        const mergeTodo = pendingReturn.items.find((t) => t.kind === 'merge_approval')!;
        expect(mergeTodo).toBeDefined();
        const beforeReturn = (await core.orchestrationRepository.findWorkById(orgId, self))!;
        await core.orchestrationRepository.updateWork({ orgId, workId: self, replanCount: beforeReturn.maxReplans });
        await request(
          'entry/v1/todos/' + mergeTodo.id + '/resolve',
          { decision: 'add_context_rerun', additionalContext: '预算已耗尽' },
          lead,
          409,
        );
        expect(await core.todoNotificationService.getTodo(orgId, mergeTodo.id)).toMatchObject({ status: 'pending' });
        await core.orchestrationRepository.updateWork({ orgId, workId: self, replanCount: beforeReturn.replanCount });
        await request(path + '/return-for-repair', { runId: manual.evidenceRunId, reason: '完善说明' });
        const returned = await stage(9, 'ci_repair', 'codex');
        expect(JSON.stringify(returned.payload.diagnostics)).toContain('完善说明');
        const base = git('rev-parse', 'HEAD').toString().trim();
        returned.complete(commit(['README.md']));
        (await stage(10, 'ai_review', 'agy')).complete({
          reviewFindings: [{ file: 'README.md', severity: 'blocking', message: '遗漏安装说明' }],
        });
        const again = await stage(11, 'ci_repair', 'codex');
        expect(JSON.stringify(again.payload.diagnostics)).toContain('遗漏安装说明');
        expect(again.payload.headSha).toBe(base);
        git('checkout', '-q', '--detach', base);
        again.complete(commit(['README.md']));
        (await stage(12, 'ai_review', 'agy')).complete({ reviewFindings: [] });
        await vi.waitFor(async () => expect(await request(path)).toMatchObject({ status: 'waiting_human_gate' }), {
          timeout: 8000,
        });
        // Exercise the CI cap separately from the work's replan cap.
        const limits = new pg.Pool({ connectionString: db.ownerUrl });
        try {
          await limits.query('update orchestration.work set max_replans=5 where org_id=$1 and id=$2', [orgId, self]);
          await request(path + '/repair-pr', {});
          const notices = (
            await core.todoNotificationService.listNotifications({ orgId, recipientMemberId: memberId })
          ).filter((n) => n.workId === self);
          expect(notices.filter((n) => n.summary.includes('原分支 CI 续修已达上限，请人工处理 PR #217'))).toMatchObject(
            [{ topic: 'todo.needs_human', severity: 'warning' }],
          );
          expect(notices.some((n) => n.topic.startsWith('ci_repair.'))).toBe(false);
          await limits.query('update orchestration.work set max_replans=4 where org_id=$1 and id=$2', [orgId, self]);
        } finally {
          await limits.end();
        }
        await request(path + '/review', {});
        (await stage(13, 'ai_review', 'agy')).complete({ reviewFindings: [{}] });
        await vi.waitFor(async () => expect(await request(path)).toMatchObject({ status: 'needs_human' }), {
          timeout: 5000,
        });
        await request(path + '/repair-pr', {});
        expect(await request(path)).toMatchObject({ status: 'needs_human', replanCount: 4 });
        expect((await context(self)).availableActions).not.toContain('retry');
        expect(stages).toHaveLength(14);
        expect(prs.size).toBe(2);
        const restorePolicy = new pg.Pool({ connectionString: db.ownerUrl });
        try {
          await restorePolicy.query(
            "update knowledge.fasfile_cache set raw_content=replace(raw_content,$3,'') where org_id=$1 and repo=$2",
            [orgId, repo, '\nautoRepairOnCiFailure: true\nmaxCiRepairAttempts: 4\n'],
          );
        } finally {
          await restorePolicy.end();
        }
        // A second spec-only workflow is approved in Fasrun, without an external merge webhook.
        const directory = createIdentityDirectoryRepository(database);
        const others = (await directory.listMembers(orgId)).filter((m) => !m.deactivatedAt && m.id !== memberId);
        for (const other of others) await directory.deactivateMember(orgId, other.id);
        solo = true;
        await resolveGate(draftOnly.work.id, 'waiting_input', 'confirm');
        const only = await stage(14, 'spec_draft', 'agy');
        git('checkout', '-q', '--detach', mergedRevision.commitSha);
        const draftResult = commit(specResult.changedFiles);
        only.complete({
          ...draftResult,
          sandboxMode: 'macos_seatbelt',
          specValidated: true,
          specDocuments: { requirements: '规格确认', design: '文档', tasks: '- [ ] T005 更新 README.md' },
        });
        await vi.waitFor(
          async () =>
            expect(await context(draftOnly.work.id)).toMatchObject({ deliveryStage: 'awaiting_spec_pr_merge' }),
          { timeout: 8000 },
        );
        const draftPath = works + '/' + draftOnly.work.id;
        const branch = 'refs/heads/fasrun/' + (await context(draftOnly.work.id)).workKey + '-spec';
        const external = commit(['fasrun/changes/SF-12-self-hosting/design.md']);
        git('push', '-q', publishRepo, 'HEAD:' + branch);
        await request(draftPath + '/sync-pr', {});
        await expect(resolveGate(draftOnly.work.id, 'spec_review', 'approve')).rejects.toThrow(
          '规格 PR 提交与已校验版本不一致',
        );
        expect(await request(draftPath)).toMatchObject({ status: 'waiting_human_gate' });
        expect(
          git('--git-dir=' + publishRepo, 'rev-parse', spec.base.ref)
            .toString()
            .trim(),
        ).toBe(mergedRevision.commitSha);
        git('--git-dir=' + publishRepo, 'update-ref', branch, draftResult.commitSha, external.commitSha);
        await request(draftPath + '/sync-pr', {});
        await restoreLead();
        await approveWithConcurrentSync(draftOnly.work.id, 'spec_review', lead);
        await directory.deactivateMember(orgId, lead);
        const approvedLayers = await createSpecRepository(createDatabaseService(pool, 'spec')).listSpecLayersByWork(
          orgId,
          draftOnly.work.id,
        );
        expect(approvedLayers.map((l) => l.approvedBy)).toEqual([[lead], [lead], [lead]]);
        expect(await request(works + '/' + draftOnly.work.id)).toMatchObject({ status: 'completed' });
        expect(
          git('--git-dir=' + publishRepo, 'rev-parse', spec.base.ref)
            .toString()
            .trim(),
        ).toBe(draftResult.commitSha);

        git('checkout', '-q', '--detach', draftResult.commitSha);
        let cursor = 15;
        const root = 'governance/v1/plugins';
        const extensions = (await request<{ items: { id: string; pluginName: string }[] }>(root)).items;
        const extension = (suffix: string) => root + '/' + extensions.find((p) => p.pluginName.endsWith(suffix))!.id;
        const linear = extension('linear-ticket'),
          table = extension('feishu-bitable');
        const configure = (path: string, values: object) =>
          request(path + '/config', { scopeType: 'organization', scopeRefId: orgId, values });
        const vaultPath = 'connect/v1/plugin-secrets';
        await request(vaultPath, {
          secretRef: 'linear.eng',
          secretValue: linearSecret,
          label: 'Linear',
          allowedDomains: ['api.linear.app'],
        });
        const linearConfig = {
          workspaceKey: 'acme',
          teamKey: 'ENG',
          apiKeyRef: 'linear.eng',
          syncComments: true,
          autoCloseOnMerge: true,
        };
        await configure(linear, { ...linearConfig, workspaceKey: 'other' });
        expect(await request(linear + '/test', {})).toMatchObject({ ok: false });
        await configure(linear, linearConfig);
        const probe = await request(linear + '/test', {});
        expect(probe, JSON.stringify(probe)).toMatchObject({ ok: true, matchedTeam: { key: 'ENG' } });
        expect(linearAuth).toBe(true);
        await request(linear + '/sync', { teamId }, memberId, 422);
        await request(linear + '/lifecycle', { action: 'start' });
        for (let n = 0; n < 2; n++)
          expect(await request(linear + '/sync', { teamId })).toMatchObject({ ok: true, syncedCount: 1 });
        const syncSources = () =>
          request<{ items: { id: string; name: string }[] }>('connect/v1/integrations/sync-sources');
        const discover = async (name: string) => {
          const source = (await syncSources()).items.find((i) => i.name === name);
          expect(source).toBeDefined();
          return request('connect/v1/integrations/' + source!.id + '/discover-schema', {});
        };
        expect(await discover('Linear')).toMatchObject({ fallback: false });
        const linked = (
          await request<{ references: { provider?: string; id: string }[] }>(catalogPath)
        ).references.filter((i) => i.provider === 'Linear');
        expect(linked).toHaveLength(1);
        expect(linked[0]).toMatchObject({ label: '[Linear] ENG-123', writebackSupported: true });
        const raw = JSON.stringify({
          type: 'Issue',
          action: 'update',
          data: { id: 'lin1', identifier: 'ENG-123', title: 'Update' },
        });
        const hook = (key: string) =>
          connect!.server.inject({
            method: 'POST',
            url: '/webhooks/linear/' + orgId,
            headers: {
              'content-type': 'application/json',
              'linear-signature': createHmac('sha256', key).update(raw).digest('hex'),
            },
            payload: raw,
          });
        expect((await hook('wrong')).statusCode).toBe(403);
        expect((await hook(linearSecret)).statusCode).toBe(200);
        expect((await hook(linearSecret)).statusCode).toBe(200);
        await request(vaultPath, {
          secretRef: 'table.eng',
          secretValue: 'tenant-access',
          label: 'Bitable',
          allowedDomains: ['open.feishu.cn'],
        });
        const tableConfig = {
          appToken: 'bitable1',
          tableId: 'table1',
          credentialRef: 'table.eng',
          syncDirection: 'bidirectional',
          syncOnStatusChange: true,
        };
        await configure(table, tableConfig);
        expect(await request(table + '/test', {})).toMatchObject({ ok: true, fieldNames: ['workKey', 'title'] });
        await request(table + '/lifecycle', { action: 'start' });
        expect(await discover('飞书多维表格')).toMatchObject({ fallback: false });
        for (const pulledCount of [1, 0])
          expect(await request(table + '/sync', { teamId, projectId: repo })).toMatchObject({ ok: true, pulledCount });
        for (const payload of [
          { ...tableConfig, tableId: '../table' },
          { ...tableConfig, appToken: 'a/bc' },
          { ...tableConfig, credentialRef: 'feishu:foreign' },
        ]) {
          const res = await connect.server.inject({
            method: 'POST',
            url: '/internal/connect/v1/plugins/feishu-bitable/test',
            headers: { 'x-fasrun-internal-token': internal },
            payload: { orgId, ...payload },
          });
          expect(res.statusCode).toBe(422);
        }
        for (const scenario of ['single', 'continue', 'external', 'split']) {
          tableError = scenario === 'continue';
          const count = scenario === 'single' ? 1 : 2;
          const specChangeDir = 'SF-4' + count + '-delivery-' + scenario;
          const root = 'fasrun/changes/' + specChangeDir + '/';
          const tasksPath = root + 'tasks.md';
          const markdown = (done: number) =>
            Array.from(
              { length: count },
              (_, index) =>
                '- [' + (index < done ? 'x' : ' ') + '] T00' + (index + 1) + ' 更新 README.md — 对应 R-search-001',
            ).join('\n');
          const documents = {
            [root + 'requirements.md']: '更新文档',
            [root + 'design.md']: '# 设计\n更新文档',
            [tasksPath]: markdown(0),
            [root + 'specs/search/spec.md']:
              '## ADDED Requirements\n### Requirement: R-search-001 搜索\n系统必须支持搜索。\n#### Scenario: R-search-001.S1 查询\n- GIVEN 文档\n- WHEN 搜索\n- THEN 返回结果\n',
          };
          commit(Object.keys(documents), documents);
          git('push', '-q', publishRepo, 'HEAD:refs/heads/' + spec.base.ref);
          const previousIssues = issueRequests;
          if (scenario === 'single') {
            unconfigured = true;
            client.sendFrame({
              kind: 'heartbeat',
              payload: {
                executors: [
                  {
                    executor: 'codex',
                    version: '1.0.0',
                    personalSubscriptionLoggedIn: true,
                    models: [{ id: 'gpt-5-codex' }],
                  },
                  {
                    executor: 'agy',
                    version: '1.5.26',
                    personalSubscriptionLoggedIn: false,
                    models: [{ id: 'gemini-4-neon-medium' }],
                  },
                ],
              },
            });
            await vi.waitFor(async () => {
              const options = await request<{ teamApiReady: boolean; nodes: { id: string; personal: boolean }[] }>(
                catalogPath,
              );
              expect(options.teamApiReady).toBe(false);
              expect(options.nodes.find((n) => n.id === nodeId)?.personal).toBe(true);
            });
          }
          const input = {
            ...dual,
            ...(scenario === 'single' ? { callMode: undefined, title: '长标题'.repeat(150) } : {}),
            launch:
              scenario === 'single'
                ? undefined
                : {
                    ...dual.launch,
                    reference:
                      scenario === 'external' ? { kind: 'ticket', id: linked[0]!.id, writeback: true } : undefined,
                  },
            specChangeDir,
            targetTaskId: 'T001',
          };
          const child = await request<{ work: { id: string } }>(works, input, memberId, 201);
          let id = child.work.id;
          for (let task = 1; task <= count; task++) {
            const split = task > 1 && scenario === 'split';
            if (split)
              id = (await request<{ work: { id: string } }>(works, { ...input, targetTaskId: 'T002' }, memberId, 201))
                .work.id;
            const url = works + '/' + id;
            if (task > 1 && !split) await request(url + '/continue-task', {});
            const code = await stage(cursor++, 'code_execute', 'codex');
            if (scenario === 'single') {
              expect(child.work).toMatchObject({ callMode: 'personal_subscription' });
              expect(code.payload).not.toHaveProperty('modelScopedApiKey');
              expect(issueRequests).toBe(previousIssues);
              expect(await request(works, input)).toMatchObject({ deduplicated: true, work: { id } });
              unconfigured = false;
            }
            const taskId = 'T00' + task;
            expect(code.payload).toMatchObject({ specChangeDir, targetTaskId: taskId });
            expect(code.payload.goal).toContain('必须基于当前基线 HEAD 新增独立提交');
            expect(code.payload.goal).toContain('严禁 git commit --amend、git rebase 或 git reset');
            expect(code.payload.goal).toContain('若对应代码此前已合入主干');
            expect(code.payload.goal).toContain('在本轮新增的提交中将 ' + tasksPath);
            expect(code.payload.goal).toContain('- [x] ' + taskId);
            const tasks = markdown(task);
            code.complete({ ...commit([tasksPath, 'README.md'], { [tasksPath]: tasks }), specDocuments: { tasks } });
            (await stage(cursor++, 'ai_review', scenario === 'single' ? 'codex' : 'agy')).complete({
              reviewFindings: [],
            });
            await vi.waitFor(async () => expect(await request(url)).toMatchObject({ status: 'waiting_human_gate' }), {
              timeout: 8000,
            });
            archiveUnavailable = scenario === 'single';
            if (scenario === 'continue') {
              await restoreLead();
              const gate = (await core.orchestrationRepository.listStepRunsByWork(orgId, id)).find(
                (s) => s.stepId === 'merge_review_gate' && s.status === 'waiting_gate',
              )!;
              const gateId = String(gate.metadata['gateId']);
              const todo = async () =>
                (
                  await createEntryTodoNotificationRepository(createDatabaseService(pool, 'entry')).listTodos({
                    orgId,
                    workId: id,
                    gateId,
                  })
                )[0];
              if (task === 1) {
                requireReview = true;
                await expect(resolveGate(id, 'merge_approval', 'approve', lead)).rejects.toThrow(
                  '该仓库开启了 GitHub 分支保护',
                );
                requireReview = false;
                expect(await request(url + '/sync-pr', {})).toMatchObject({
                  reviewPrs: [{ reviewDecision: null, independentReviewers: [], ready: true }],
                });
                oauthEnabled = true;
                requireReview = true;
                const resolve = (actor: string, status: number) =>
                  todo().then((item) =>
                    request(
                      'entry/v1/todos/' + item!.id + '/resolve',
                      { decision: 'approve', selectedOptionId: 'approve', channel: 'workbench' },
                      actor,
                      status,
                    ),
                  );
                expect(await resolve(lead, 412)).toMatchObject({ code: 'connect.github_user_auth_required' });
                const callback = await authorize(lead);
                const nonce = new URLSearchParams(callback.split('?')[1]).get('state')!;
                expect(await memberOAuthStore(createDatabaseService(pool, 'connect'), other, lead).consume(nonce)).toBe(
                  false,
                );
                await request(callback, undefined, memberId, 403);
                expect(await request(oauth + '/status', undefined, memberId)).toMatchObject({ authorized: true });
                await resolve(memberId, 403);
                expect(await request(callback, undefined, lead)).toMatchObject({
                  authorized: true,
                  externalUsername: 'reviewer',
                });
                selfAuthored = true;
                await expect(resolveGate(id, 'merge_approval', 'approve', lead)).rejects.toThrow('PR 作者');
                expect((await todo())?.status).toBe('pending');
                selfAuthored = false;
                await request(callback, undefined, lead, 403);
                const inspect = new pg.Pool({ connectionString: db.ownerUrl });
                try {
                  const stored = await inspect.query(
                    'SELECT * FROM connect.member_oauth_credential WHERE org_id=$1 AND member_id=$2',
                    [orgId, lead],
                  );
                  expect(stored.rows[0]).toMatchObject({ external_user_id: '877', key_id: 'v1' });
                  for (const secret of [access, refreshToken])
                    expect(JSON.stringify(stored.rows)).not.toContain(secret);
                } finally {
                  await inspect.end();
                }
                const revoke = async () =>
                  expect(
                    (
                      await api.inject({
                        method: 'DELETE',
                        url: '/api/' + oauth,
                        headers: { authorization: 'Bearer ' + lead },
                      })
                    ).statusCode,
                  ).toBe(200);
                await revoke();
                expect(await request(oauth + '/status', undefined, lead)).toMatchObject({
                  enabled: true,
                  authorized: false,
                });
                await resolve(lead, 412);
                expect(approvals).toHaveLength(0);
                await request(await authorize(lead), undefined, lead);
                expect(await request(oauth + '/status', undefined, lead)).toMatchObject({ authorized: true });
                await resolveGate(id, 'merge_approval', 'approve', lead);
                expect(refreshCount).toBe(1);
                expect(approvals).toEqual([
                  expect.objectContaining({
                    event: 'APPROVE',
                    commit_id: expect.stringMatching(/^[a-f0-9]{40}$/) as unknown,
                  }),
                ]);
                expect((await todo())?.resolvedBy).toBe(lead);
                const events = await createPostgresAuditService(pool).list!(orgId, Number.MAX_SAFE_INTEGER);
                expect(events.map((e) => e.action)).toEqual(
                  expect.arrayContaining(['connect.member_oauth.connected', 'connect.member_oauth.revoked']),
                );
                expect(events).toContainEqual(
                  expect.objectContaining({
                    action: 'orchestration.pr.merged',
                    actorId: lead,
                    details: expect.objectContaining({
                      approvalChannel: 'workbench_github_oauth',
                      approverGithubId: '877',
                    }) as unknown,
                  }),
                );
                for (const secret of [access, refreshToken]) expect(JSON.stringify(events)).not.toContain(secret);
                await revoke();
                externalReview = undefined;
                oauthEnabled = false;
              } else {
                const pr = prs.get('fasrun/' + (await context(id)).workKey + '-t002')!;
                const approveFromGitHub = async (user: number) => {
                  externalReview = user;
                  await sendPrEvent(
                    'pull_request_review',
                    {
                      action: 'submitted',
                      pull_request: { ...pr, id: 123000 + pr.number, state: 'open', user: { login: 'writer' } },
                      review: {
                        id: 900 + user,
                        state: 'approved',
                        user: { login: 'reviewer', id: user },
                        body: 'LGTM',
                      },
                    },
                    'approval-' + user,
                  );
                };
                await approveFromGitHub(876);
                expect(await todo()).toMatchObject({ status: 'pending' });
                expect((await context(id)).steps).toContainEqual(
                  expect.objectContaining({
                    stepId: 'merge_review_gate',
                    summary: expect.stringContaining('未绑定') as unknown,
                  }),
                );
                await approveFromGitHub(42);
                expect(await todo()).toMatchObject({ status: 'pending' });
                await directory.upsertExternalAccountLink({
                  orgId,
                  memberId: lead,
                  provider: 'github',
                  externalUserId: '877',
                  externalUsername: 'reviewer',
                  createdBy: lead,
                  status: 'linked',
                });
                const config = (await knowledge.getRepoSetting(orgId, repo))!;
                const updatePolicy = (autoMergeOnExternalApproval: boolean) =>
                  request('knowledge/v1/repo-settings', {
                    repo,
                    teamId,
                    defaultEnvTemplateId: config.defaultEnvTemplateId,
                    defaultProcessTemplateId: config.defaultProcessTemplateId,
                    autonomyLevel: config.autonomyLevel,
                    autoMergeOnExternalApproval,
                  });
                await updatePolicy(false);
                externalReview = 877;
                expect(await request(url + '/sync-pr', {})).toMatchObject({
                  reviewPrs: [{ autoMergeOnExternalApproval: false }],
                });
                expect(await todo()).toMatchObject({ status: 'pending' });
                await updatePolicy(true);
                queueState = 'waiting';
                await approveFromGitHub(877);
                expect(await todo()).toMatchObject({
                  status: 'completed',
                  resolvedChannel: 'github',
                  resolvedBy: lead,
                });
                expect(await context(id)).toMatchObject({ progress: { mergeQueued: true, mergeQueuePosition: 2 } });
                const approvals = (await createPostgresAuditService(pool).list!(orgId, Number.MAX_SAFE_INTEGER)).filter(
                  (a) => a.action === 'orchestration.pr.merged_by_github_approval',
                );
                expect(approvals).toHaveLength(1);
                expect(approvals[0]).toMatchObject({
                  actorId: lead,
                  details: {
                    approverMemberId: lead,
                    approverGithubId: '877',
                    prNumber: pr.number,
                    commitSha: pr.head.sha,
                  },
                });
                queueState = 'merged';
                await request(url + '/sync-pr', {});
                queueNumber = undefined;
                queueState = undefined;
                externalReview = undefined;
              }
              await directory.deactivateMember(orgId, lead);
            } else {
              await restoreLead();
              await resolveGate(id, 'merge_approval', 'approve', lead);
              await directory.deactivateMember(orgId, lead);
            }
            if (archiveUnavailable) {
              expect(await request(url)).toMatchObject({ status: 'needs_human' });
              const observer = new pg.Pool({ connectionString: db.ownerUrl });
              try {
                expect(
                  (
                    await observer.query(
                      'select id from spec.archived_design_index where org_id=$1 and change_name=$2',
                      [orgId, specChangeDir],
                    )
                  ).rowCount,
                ).toBe(0);
              } finally {
                await observer.end();
              }
              archiveUnavailable = false;
              commit(['README.md']);
              git('push', '-q', publishRepo, 'HEAD:refs/heads/' + spec.base.ref);
              await request(url + '/sync-pr', {});
            }
            const detail = await context(id);
            expect(detail).toMatchObject({ planTasks: tasks.split('\n').map((line) => line.slice(2)) });
            expect(prs.has('fasrun/' + detail.workKey + '-' + taskId.toLowerCase())).toBe(true);
            const archive = 'fasrun/' + detail.workKey + '-archive';
            expect(detail.layers).toContainEqual(
              expect.objectContaining({
                layer: 'tasks',
                status: 'approved',
                version: split ? 2 : task + 1,
                content: tasks,
              }),
            );
            expect(detail).toMatchObject({
              prChain: expect.arrayContaining([expect.objectContaining({ kind: 'code', taskId })]) as unknown,
            });
            if (task < count) {
              expect(detail).toMatchObject({ taskContinuation: { taskId: 'T002' } });
              expect(prs.has(archive)).toBe(false);
              await request(url + '/continue-task', { taskId: 'T001' }, memberId, 409);
              if (scenario === 'external') {
                await request(url + '/sync-pr', {});
                expect(await context(id)).toMatchObject({ taskContinuation: { taskId: 'T002' } });
                const endpoint = 'spec/v1/changes/archive';
                const payload = { repo: input.repo, changeDir: specChangeDir };
                await request(endpoint, { ...payload, changeDir: '../archive' }, memberId, 422);
                await request(endpoint, payload, memberId, 409);
                commit([tasksPath], { [tasksPath]: markdown(2) });
                git('push', '-q', publishRepo, 'HEAD:refs/heads/' + spec.base.ref);
                const receipt = await request<{
                  prNumber: number;
                  prUrl: string;
                  archivePath: string;
                  indexed: boolean;
                }>(endpoint, payload);
                expect(receipt.indexed).toBe(true);
                expect(receipt.archivePath).toContain('fasrun/changes/archive/');
                expect(receipt.prNumber).toBe(prs.get('fasrun/archive-' + specChangeDir)?.number);
                expect(receipt.prUrl).toContain('/pull/' + receipt.prNumber);
                expect(
                  git(
                    '--git-dir=' + publishRepo,
                    'show',
                    'fasrun/archive-' + specChangeDir + ':' + receipt.archivePath + '/tasks.md',
                  ).toString(),
                ).toContain('[x] T002');
                const dbCheck = new pg.Pool({ connectionString: db.ownerUrl });
                try {
                  expect(
                    (
                      await dbCheck.query(
                        'select id from spec.archived_design_index where org_id=$1 and change_name=$2',
                        [orgId, specChangeDir],
                      )
                    ).rowCount,
                  ).toBe(1);
                } finally {
                  await dbCheck.end();
                }
                await request(url + '/sync-pr', {});
                expect(await request(url)).toMatchObject({ status: 'completed' });
                expect(await context(id)).toMatchObject({
                  layers: expect.arrayContaining([
                    expect.objectContaining({ layer: 'tasks', version: 3, content: markdown(2) }),
                  ]) as unknown,
                  prChain: [{ kind: 'code' }, { kind: 'archive' }],
                });
                break;
              }
            } else {
              expect(await request(url), JSON.stringify(detail.steps.slice(-3))).toMatchObject({ status: 'completed' });
              if (split) {
                expect(await request(works + '/' + child.work.id)).toMatchObject({ status: 'completed' });
                expect(await context(child.work.id)).toMatchObject({
                  planTasks: tasks.split('\n').map((line) => line.slice(2)),
                });
              }
              expect(split ? await context(child.work.id) : detail).toMatchObject({
                prChain: [
                  ...Array.from({ length: count }, (_, i) => ({ kind: 'code', taskId: 'T00' + (i + 1) })),
                  { kind: 'archive' },
                ],
              });
              expect(
                git('--git-dir=' + publishRepo, 'show', archive + ':fasrun/specs/search/spec.md').toString(),
              ).toContain('R-search-001');
              const files = git('--git-dir=' + publishRepo, 'ls-tree', '-r', '--name-only', archive).toString();
              expect(files).toContain('-' + specChangeDir + '/tasks.md');
              expect(files).not.toContain(tasksPath);
              const observer = new pg.Pool({ connectionString: db.ownerUrl });
              try {
                expect(
                  (
                    await observer.query(
                      'select id from spec.archived_design_index where org_id=$1 and change_name=$2',
                      [orgId, specChangeDir],
                    )
                  ).rowCount,
                ).toBe(1);
              } finally {
                await observer.end();
              }
              await request(works, input, memberId, 409);
              if (split) {
                expect(detail).toMatchObject({ archiveSummary: expect.stringContaining('待合入') as unknown });
                git('--git-dir=' + publishRepo, 'update-ref', 'refs/heads/' + spec.base.ref, 'refs/heads/' + archive);
                mergedArchives.add(archive);
                await request(url + '/sync-pr', {});
                expect(await context(id)).toMatchObject({
                  archiveSummary: expect.stringContaining('已合入') as unknown,
                });
              }
            }
          }
        }
        for (const other of others) await directory.reactivateMember(orgId, other.id, memberId);
        solo = false;
        await vi.waitFor(() => expect(linearClosed).toBe(true), { timeout: 5000 });
        expect(linearComments.some((x) => x.includes('已打开 PR'))).toBe(true);
        expect(linearComments.some((x) => x.includes('工作已完成'))).toBe(true);
        expect(new Set(linearComments).size).toBe(linearComments.length);
        const marker = linearComments[0]!.match(/fasrun-wb:([^ ]+)/)![1]!;
        const repeat = await connect.server.inject({
          method: 'POST',
          url: '/internal/connect/v1/plugins/linear/writeback',
          headers: { 'x-fasrun-internal-token': internal },
          payload: { orgId, apiKeyRef: 'linear.eng', issueId: 'lin1', commentBody: 'repeat', idempotencyKey: marker },
        });
        expect(repeat.json()).toMatchObject({ commented: false });
        await request(linear + '/lifecycle', { action: 'stop' });
        await request(linear + '/sync', { teamId }, memberId, 422);
        expect((await hook(linearSecret)).statusCode).toBe(403);
        expect(
          tableWrites.some(
            (x) => x.includes(':POST:') && tableWrites.some((y) => y.startsWith(x.split(':')[0] + ':PUT:')),
          ),
        ).toBe(true);
        await request(table + '/lifecycle', { action: 'stop' });
        for (const name of ['linear.eng', 'table.eng'])
          expect(
            (
              await api.inject({
                method: 'DELETE',
                url: '/api/' + vaultPath + '/' + name,
                headers: { authorization: 'Bearer ' + memberId },
              })
            ).statusCode,
          ).toBe(200);
        wave4 = false;
      } finally {
        await client.stop();
      }
      const specOnly = await request<{ work: { id: string } }>(
        works,
        {
          ...submission,
          launch: { ...launch, reference: { ...launch.reference, writeback: true }, specLevel: 'full' },
        },
        memberId,
        201,
      );
      await resolveGate(specOnly.work.id, 'waiting_input', 'confirm');
      const reviewUrl = 'entry/v1/todos?mineOnly=true&status=pending&workId=' + specOnly.work.id;
      const ownReview = (await request<{ items: { id: string }[] }>(reviewUrl)).items[0]!;
      await request('entry/v1/todos/' + ownReview.id + '/resolve', {
        decision: 'route_back',
        targetNodeId: 'front_draft_spec',
        additionalContext: '补充边界条件',
      });
      expect(await core.todoNotificationService.getTodo(orgId, ownReview.id)).toMatchObject({ status: 'completed' });
      await resolveGate(specOnly.work.id, 'spec_review', 'approve');
      expect(await request(works + '/' + specOnly.work.id)).toMatchObject({ status: 'completed' });
      expect((await context(specOnly.work.id)).runs).toHaveLength(0);
      await vi.waitFor(() => expect(outbound.at(-1)?.idempotencyKey).toBe('work:' + specOnly.work.id + ':completed'));
      expect(outbound).toHaveLength(5);
      // Save a new process version through Knowledge, then launch against the very same repository.
      expect((await knowledge.getRepoSetting(orgId, repo))!.defaultProcessTemplateId).toBeNull();
      const oldId = templates.find((t) => t.templateKey === 'three-layer-feature')!.id;
      expect((await core.orchestrationRepository.findWorkById(orgId, ticket.id))?.processTemplateId).toBe(oldId);
      const prior = (await knowledge.getProcessTemplateById(orgId, oldId))!;
      const setting = (await knowledge.getRepoSetting(orgId, repo))!;
      const saveFallback = (defaultProcessTemplateId: string | null) =>
        request('knowledge/v1/repo-settings', {
          teamId,
          repo,
          defaultProcessTemplateId,
          defaultEnvTemplateId: setting.defaultEnvTemplateId,
          autonomyLevel: setting.autonomyLevel,
        });
      const fallback = templates.find((t) => t.templateKey === 'dependency-security-fix')!.id;
      await saveFallback(fallback);
      expect(await request(catalogPath)).toMatchObject({
        processes: { defaultId: fallback, repoFallbackWorkflowId: fallback },
      });
      expect(await request(works, { ...submission, workType: 'maintenance' }, memberId, 201)).toMatchObject({
        work: { processTemplateId: fallback },
        frontControlFlow: { planDocument: { metadata: { workflowMatch: { fallbackUsed: true } } } },
      });
      expect(await request(works, submission, memberId, 201)).toMatchObject({ work: { processTemplateId: oldId } });
      await saveFallback(null);
      const route = 'knowledge/v1/processes';
      const edit = (allowed: string[], defaultLevel: string) => ({
        expectedVersion: prior.templateVersion,
        templateKey: prior.templateKey,
        name: prior.name,
        applicableWorkTypes: prior.applicableWorkTypes,
        frontPhaseDefinition: { ...prior.frontPhaseDefinition, specLevels: { allowed, defaultLevel } },
      });
      const small = { ...launch, specLevel: 'small', endMode: 'open_pr' };
      const clarify = { ...launch, specLevel: 'clarify', endMode: 'clarify_only' };
      await request(works, { ...submission, processTemplateId: oldId, launch: small }, memberId, 422);
      for (const [workType, specLevel, key] of [
        ['feature', 'small', 'small-change'],
        ['bug', 'standard', 'standard-bugfix'],
        ['feature', 'standard', 'three-layer-feature'],
      ] as const) {
        const id = templates.find((t) => t.templateKey === key)!.id;
        expect(
          await request(works, { ...submission, workType, launch: { ...launch, specLevel } }, memberId, 201),
        ).toMatchObject({
          work: { processTemplateId: id },
          frontControlFlow: { planDocument: { metadata: { workflowMatch: { id, fallbackUsed: false } } } },
        });
      }
      await request(route, edit([], 'standard'), memberId, 422);
      await request(route, edit(['small'], 'standard'), memberId, 422);
      await request(route, edit(['small', 'small'], 'small'), memberId, 422);
      const { template } = await request<{ template: { id: string } }>(
        route,
        edit(['small', 'clarify'], 'small'),
        memberId,
        201,
      );
      const refreshed = await request<{ processes: { defaultId: string; items: { id: string }[] } }>(catalogPath);
      expect(refreshed.processes.defaultId).toBeNull();
      expect(refreshed.processes.items.find((p) => p.id === template.id)).toMatchObject({
        defaultLevel: 'small',
        allowed: ['small', 'clarify'],
      });
      expect(refreshed.processes.items.some((p) => p.id === oldId)).toBe(false);
      expect((await core.orchestrationRepository.findWorkById(orgId, work.id))?.processTemplateId).toBe(oldId);
      await request(works, { ...submission, processTemplateId: oldId }, memberId, 409);
      await request(works, submission, memberId, 422);
      await request(works, { ...submission, launch: { ...clarify, endMode: 'open_pr' } }, memberId, 422);
      expect(
        await request(works, { ...submission, processTemplateId: template.id, launch: small }, memberId, 201),
      ).toMatchObject({
        work: { processTemplateId: template.id },
        frontControlFlow: {
          planDocument: {
            metadata: { specLayers: ['requirements'] },
            steps: [
              { taskRef: 'requirements' },
              { catalogKey: 'spec.validate' },
              { gate: { requiredRoles: ['requirement_reviewer'] } },
            ],
          },
        },
      });
      await request('identity/v1/me/preferences', {
        mail: {
          frequency: 'daily',
          timezone: 'Asia/Taipei',
          quietStart: null,
          quietEnd: null,
          urgentBypass: true,
          locale: 'zh-TW',
        },
      });
      const clarification = await request<{ work: { id: string } }>(
        works,
        { ...submission, launch: clarify },
        memberId,
        201,
      );
      await resolveGate(clarification.work.id, 'waiting_input', 'confirm');
      const clarificationTodos = await request<{
        items: { workId: string; decisionCard: { blockingReason: string } }[];
      }>('entry/v1/todos?status=pending');
      expect(
        clarificationTodos.items.find((t) => t.workId === clarification.work.id)?.decisionCard.blockingReason,
      ).toContain('待补项');
      await resolveGate(clarification.work.id, 'acceptance', 'approve');
      expect(await request(works + '/' + clarification.work.id)).toMatchObject({ status: 'completed' });
      const digest = (await core.todoNotificationService.listOutboxEntries(orgId)).find(
        (row) =>
          row.channel === 'email' &&
          row.recipientMemberId === memberId &&
          row.coalesceKey?.includes('work.digest') &&
          JSON.stringify(row.payload).includes(clarification.work.id),
      );
      const delivered = (
        await core.todoNotificationService.listNotifications({ orgId, recipientMemberId: memberId })
      ).filter((n) => n.topic === 'work.digest' && n.workId === clarification.work.id);
      expect(delivered).toHaveLength(1);
      expect(delivered[0]?.title).toMatch(/^工作已交付 · WRK-/);
      expect(delivered[0]?.summary).toMatch(/^「.+」已完成交付。$/);
      expect(digest).toBeUndefined(); // Daily preference alone does not configure an email transport.
      expect((await context(clarification.work.id)).runs).toHaveLength(0);
      const triage = await request<{ work: { id: string } }>(
        works,
        { ...submission, processTemplateId: template.id, launch: clarify },
        memberId,
        201,
      );
      expect(triage).toMatchObject({
        frontControlFlow: { planDocument: { metadata: { specLayers: [] }, steps: [{ id: 'front_triage' }] } },
      });
      expect(
        await request(works + '/' + triage.work.id + '/triage-confidence', {
          confidence: 'high',
          reason: '已澄清目标',
        }),
      ).toMatchObject({ work: { status: 'completed' } });
    }
    const policies = 'governance/v1/security-policies';
    const proposals = policies + '/proposals';
    const { items } = await request<{
      items: {
        id: string;
        scopeType: string;
        scopeRefId: string;
        category: string;
        name: string;
        rulePayload: Record<string, unknown>;
      }[];
    }>(policies);
    const baseline = items.find((p) => p.rulePayload.maxAutonomyLevel === 'L2')!;
    const proposal = {
      targetPolicyId: baseline.id,
      scopeType: baseline.scopeType,
      scopeRefId: orgId,
      category: baseline.category,
      name: baseline.name,
      rulePayload: { ...baseline.rulePayload, maxAutonomyLevel: 'L3' },
    };
    const limit = async () =>
      (await request<{ orgMaxAutonomyLevel: string }>('knowledge/v1/repo-settings')).orgMaxAutonomyLevel;
    await request(proposals, { ...proposal, scopeRefId: other }, memberId, 422);
    await request(proposals, { ...proposal, rulePayload: { maxAutonomyLevel: 'L3' } }, memberId, 409);
    const propose = async (actor: string) =>
      (await request<{ proposal: { id: string } }>(proposals, proposal, actor, 201)).proposal.id;
    // An independent policy exercises SoD while the baseline has its own pending change.
    const own =
      proposals +
      '/' +
      (
        await request<{ proposal: { id: string } }>(
          proposals,
          {
            scopeType: 'organization',
            scopeRefId: orgId,
            category: 'network_egress',
            name: '出站复核',
            rulePayload: { deniedHosts: ['private.example'] },
          },
          security,
          201,
        )
      ).proposal.id;
    await request(own + '/confirm', {}, security, 403);
    const pending = proposals + '/' + (await propose(memberId));
    await request(proposals, proposal, memberId, 409);
    expect(await limit()).toBe('L2');
    await request(pending + '/confirm', {}, memberId, 403);
    await request(pending + '/confirm', {}, security);
    await request(pending + '/confirm', {}, security, 409);
    await request(own + '/confirm', {}, security, 403);
    await bootstrapOrganizationDefaults(database, orgId, owners);
    expect(await limit()).toBe('L3');
    const credentials = { username: 'reader', token };
    const otherTemplates = await createEnvironmentRepository(database).listEnvTemplates(other);
    expect(otherTemplates).toHaveLength(4);
    await request(strategyPath, { defaultEnvTemplateId: otherTemplates[0]!.id }, memberId, 422);
    await request(strategyPath, { defaultEnvTemplateId: newId('env') }, memberId, 422);
    expect(otherTemplates.some((t) => envs.some((e) => e.id === t.id))).toBe(false);
    await request(integrations + 'custom', { ...credentials, repo: 'untrusted.example.test/org/repo' }, memberId, 422);
    await request(
      integrations + 'gitee',
      { ...credentials, repo: 'gitee.com/org/repo', token: random() },
      memberId,
      422,
    );
    for (const [provider, key] of [
      ['gitlab', 'gitlab.com/team/sub/Project'],
      ['gitlab', 'gitlab.example.test/org/repo'],
      ['gitee', 'gitee.com/org/repo'],
      ['custom', 'git.example.test/org/repo'],
    ] as const) {
      await request(integrations + provider, { ...credentials, repo: key }, platform, 403);
      const registration = await request<{ id: string }>(
        integrations + provider,
        { ...credentials, repo: key },
        memberId,
        201,
      );
      const saved = await store.findIntegrationById(orgId, registration.id);
      expect(saved?.provider).toBe(provider);
      expect(await store.findIntegrationById(other, registration.id)).toBeUndefined();
      const serialized = JSON.stringify([registration, saved, await store.listEnvelopes(orgId, registration.id)]);
      expect(serialized).not.toContain(token);
      expect(serialized).not.toContain(Buffer.from('reader:' + token).toString('base64'));
      await request(integrations + registration.id + '/verify', {}, memberId);
      const input = { repo: key, provider, teamId, integrationId: registration.id };
      await request(
        'knowledge/v1/repos/connect',
        { ...input, defaultEnvTemplateId: otherTemplates[0]!.id },
        memberId,
        422,
      );
      await request('knowledge/v1/repos/connect', { ...input, integrationId: id }, memberId, 422);
      const env = envs.find((e) => e.requiredLabels.go)!;
      expect(await request('knowledge/v1/repos/connect', { ...input, defaultEnvTemplateId: env.id })).toMatchObject({
        branch: 'release',
        specCount: 1,
      });
      expect((await knowledge.getRepoSetting(orgId, key))?.defaultEnvTemplateId).toBe(env.id);
      expect(await request('knowledge/v1/repos/sync', { repo: key })).toMatchObject({
        branch: 'release',
        specCount: 1,
      });
      expect(await request('spec/v1/catalog?repo=' + encodeURIComponent(key))).toMatchObject({
        branch: 'release',
        traceVerified: true,
        coveredScenarios: 1,
      });
      expect(JSON.stringify(await request('spec/v1/current?repo=' + encodeURIComponent(key)))).toContain(
        'R-sample-001',
      );
    }
    const trunkRepo = 'git.example.test/org/repo';
    const removeBinding = () =>
      api.inject({
        method: 'DELETE',
        url: '/api/knowledge/v1/repo-settings?repo=' + encodeURIComponent(trunkRepo),
        headers: { authorization: 'Bearer ' + memberId },
      });
    expect(await request('knowledge/v1/code-map/update', { repo: trunkRepo })).toMatchObject({
      codeMap: { incremental: false },
    });
    const catalogPlugin = (
      await request<{ items: { id: string; pluginName: string }[] }>('governance/v1/plugins')
    ).items.find((p) => p.pluginName.endsWith('service-catalog'))!;
    const catalogPath = 'governance/v1/plugins/' + catalogPlugin.id;
    const preview = () =>
      request<{ samples: string[]; count: number }>(catalogPath + '/test', { projectId: trunkRepo });
    expect((await preview()).samples.join(' ')).toContain('fasrun-service.yaml');
    expect(parse.mock.calls[0]?.[0]).toHaveProperty(['example.ts']);
    expect(parse.mock.calls[0]?.[0]).not.toHaveProperty(['.env.ts']);
    expect(await request('knowledge/v1/code-map?repo=' + encodeURIComponent(trunkRepo))).toMatchObject({
      repo: trunkRepo,
      branch: 'release',
      generator: 'tree-sitter',
      ...(process.env.FASRUN_TRUNK_PARSER ? { totalSymbols: 1 } : {}),
    });
    expect(await request('knowledge/v1/code-map/update', { repo: trunkRepo })).toMatchObject({
      codeMap: { incremental: true },
    });
    const lookupService = () =>
      request<{ items: { title: string; data: { summary: string } }[] }>('knowledge/v1/context-sources/query', {
        sourceId: 'fasrun.builtin.service-catalog',
        query: '服务目录',
        serviceName: trunkRepo,
      });
    expect(
      (await lookupService()).items.find((item) => item.title.includes('fasrun-service.yaml'))?.data.summary,
    ).toContain('Orders');
    const exclusion = await core.securityPolicyService.proposeChange({
      orgId,
      proposedBy: memberId,
      requestId: newId('req'),
      payload: {
        category: 'content_exclusion',
        scopeType: 'organization',
        scopeRefId: orgId,
        name: '隐藏服务目录文件',
        rulePayload: { excludedPaths: ['fasrun-service.yaml'] },
      },
    });
    await core.securityPolicyService.confirmProposal({
      orgId,
      proposalId: exclusion.id,
      confirmedBy: security,
      requestId: newId('req'),
    });
    expect(JSON.stringify(await lookupService())).not.toContain('fasrun-service.yaml');
    await request(catalogPath + '/config', {
      scopeType: 'project',
      scopeRefId: trunkRepo,
      values: { maxContextEntries: 1 },
    });
    expect((await preview()).count).toBe(1);
    await request(catalogPath + '/lifecycle', { action: 'stop' });
    expect((await preview()).count).toBe(0);
    expect((await lookupService()).items).toHaveLength(0);
    expect(parse).toHaveBeenCalledTimes(1);
    await request(
      'knowledge/v1/code-map/update',
      { repo: trunkRepo, branch: 'release', commitSha: 'aaaa0000', files: { 'forged.ts': 'export const forged=true' } },
      memberId,
      403,
    );
    expect((await removeBinding()).statusCode).toBe(204);
    expect(await knowledge.getRepoSetting(orgId, trunkRepo)).toBeFalsy();
    expect(await knowledge.getLatestFasfileCache(orgId, trunkRepo)).toBeFalsy();
    await request('knowledge/v1/code-map?repo=' + encodeURIComponent(trunkRepo), undefined, memberId, 404);
    legacySnapshot = true;
    await request('knowledge/v1/repos/connect', { repo: trunkRepo, teamId, provider: 'custom' });
    const legacy = { repo: trunkRepo, gateTimeoutHours: 48 };
    const accepted = await request<{ workKey: string }>('knowledge/v1/onboarding/draft', legacy);
    expect(accepted.workKey).toMatch(/^WRK-/);
    expect(await request('knowledge/v1/onboarding/draft', legacy)).toMatchObject({ workKey: accepted.workKey });
    legacySnapshot = false;
    expect(await request('knowledge/v1/repo-settings')).toMatchObject({ activity: { [trunkRepo]: { count: 1 } } });
    const blocked = await removeBinding();
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({ code: 'knowledge.repo_has_active_works' });
    // TC-ONB-001: scope precedence, management RBAC and tenant-scoped credential lifecycle.
    const registerScope = async (scope: string | string[]) =>
      (await request<{ id: string }>(integrations + 'github', { scope, token }, memberId, 201)).id;
    const wildcard = await registerScope('fasrun/*');
    const exact = await registerScope('fasrun/special-repo');
    await request('knowledge/v1/repos/connect', { repo: 'fasrun/app-a', teamId, integrationId: exact }, memberId, 422);
    for (const [key, expected] of [
      ['fasrun/app-a', wildcard],
      ['fasrun/special-repo', exact],
    ] as const) {
      await request('knowledge/v1/repos/connect', { repo: key, teamId });
      expect((await knowledge.getLatestFasfileCache(orgId, key))?.parsedSummary.integrationId).toBe(expected);
    }
    const specs = 'spec/v1/';
    const target = 'fasrun/special-repo';
    const summaries = async () => (await request<{ items: { repo: string }[] }>(specs + 'repos/summary')).items;
    expect(batchReads).toBeGreaterThan(0);
    const rows = await summaries();
    expect(rows.find((r) => r.repo === 'fasrun/app-a')).toMatchObject({
      teamId,
      capabilityCount: 1,
      requirementCount: 1,
      scenarioCount: 1,
      coveredScenarioCount: 1,
      traceVerified: true,
    });
    expect(rows.find((r) => r.repo === target)).toMatchObject({ coveredScenarioCount: 0, traceVerified: false });
    expect(await request(specs + 'current?repo=' + target)).toMatchObject({ traceVerified: false });
    await request(specs + 'drifts/scan', { repo: target }, memberId, 409);
    expect(await request(specs + 'drifts?repo=' + target)).toMatchObject({ count: 0 });
    testReadable = true;
    expect(await request('knowledge/v1/repos/sync', { repo: target })).toMatchObject({ traceVerified: true });
    expect((await summaries()).find((r) => r.repo === target)).toMatchObject({
      openDriftCount: 1,
      highDriftCount: 1,
      traceVerified: true,
    });
    const catalog = await request(specs + 'catalog?repo=fasrun/app-a');
    expect(catalog).toMatchObject({
      mainline: { revision: sha, runId: 100, status: 'success' },
      capabilities: [{ capability: 'orders' }],
      lifecycle: { reports: [], repoChanges: [] },
    });
    expect(await request(specs + 'catalog?repo=' + target)).toMatchObject({
      capabilities: [{ capability: 'orders' }],
      lifecycle: {
        repoChanges: [{ changeDir: 'demo', title: '主干变更', totalCount: 2, doneCount: 1, readyToArchive: false }],
      },
    });
    expect(JSON.stringify(catalog)).toContain('TC-ORD-001');
    expect(JSON.stringify(catalog)).not.toContain('private test source');
    expect(
      (await scoped(specs + 'repos/summary', secondTeam.id)).json<{ items: unknown[] }>().items,
    ).not.toContainEqual(expect.objectContaining({ repo: target }));
    expect((await scoped(specs + 'catalog?repo=' + target, secondTeam.id)).statusCode).toBe(404);
    const search = specs + 'search?q=R-orders-001.S1&limit=1&offset=';
    const first = await request<{ items: { repo: string }[]; total: number }>(search + '0');
    expect(first.total).toBeGreaterThanOrEqual(2);
    expect(first.items).toHaveLength(1);
    const nextPage = await request<{ items: { repo: string }[] }>(search + '1');
    expect(nextPage).toMatchObject({ total: first.total, items: [{ requirementId: 'R-orders-001' }] });
    expect(nextPage.items[0]!.repo).not.toBe(first.items[0]!.repo);
    expect(await request(search + '999')).toEqual({ items: [], total: first.total });
    expect(await request(specs + 'search?repo=' + target + '&q=' + encodeURIComponent('输入合法'))).toMatchObject({
      total: 1,
      items: [{ repo: target }],
    });
    expect((await scoped(search + '0&repo=' + target, secondTeam.id)).json()).toMatchObject({ total: 0 });
    expect(await request(specs + 'drifts/scan', { repo: 'fasrun/app-a' })).toMatchObject({ findingCount: 0 });
    const scan = await request<{ findings: { id: string }[] }>(specs + 'drifts/scan', { repo: target });
    expect(scan.findings).toMatchObject([{ sourceKind: 'missing_test_trace', scenarioId: 'R-orders-001.S1' }]);
    await request(specs + 'drifts/scan', { repo: target, includePeriodicAudit: false });
    expect((await summaries()).find((r) => r.repo === target)).toMatchObject({
      openDriftCount: 1,
      traceVerified: true,
    });
    expect(await request(specs + 'current?repo=' + target)).toMatchObject({ traceVerified: true, coveredScenarios: 0 });
    testReadable = false;
    expect(await request('knowledge/v1/repos/sync', { repo: target })).toMatchObject({ traceVerified: true });
    expect(await request(specs + 'current?repo=' + target)).toMatchObject({
      traceVerified: true,
      mainline: { runId: 100 },
    });
    testReadable = true;
    const fix = specs + 'drifts/' + scan.findings[0]!.id + '/create-work';
    const driftUrl = specs + 'drifts/' + scan.findings[0]!.id;
    const dismissal = { category: '误报', reason: '已由其他测试覆盖并通过人工复核' };
    for (const action of ['dismiss', 'reopen']) {
      const otherTeam = await api.inject({
        method: 'POST',
        url: '/api/' + driftUrl + '/' + action,
        headers: { authorization: 'Bearer ' + memberId, 'x-fasrun-org-id': orgId, 'x-fasrun-team-id': secondTeam.id },
        payload: action === 'dismiss' ? dismissal : {},
      });
      expect(otherTeam.statusCode).toBe(404);
    }
    await request(driftUrl + '/dismiss', { ...dismissal, reason: '短' }, memberId, 422);
    expect(await request(driftUrl + '/dismiss', dismissal)).toMatchObject({
      status: 'dismissed',
      evidence: { dismissal },
    });
    await request(driftUrl + '/dismiss', dismissal, memberId, 409);
    await request(fix, { confirmed: true }, memberId, 409);
    expect(await request(specs + 'drifts/scan', { repo: target })).toMatchObject({
      findings: [{ status: 'dismissed' }],
    });
    expect(await request(driftUrl + '/reopen', {})).toMatchObject({ status: 'open' });
    await request(fix, { confirmed: false }, memberId, 422);
    const repaired = await request<{ workId: string }>(
      fix,
      { confirmed: true, direction: 'code', title: '订单追溯修正', notes: '补齐缺失断言' },
      memberId,
      201,
    );
    await request(driftUrl + '/dismiss', dismissal, memberId, 409);
    await request(fix, { confirmed: true }, memberId, 409);
    expect(repaired).toMatchObject({ finding: { status: 'work_created', linkedWorkId: repaired.workId } });
    const fixResult = await request<{ workKey: string; description: string }>(works + '/' + repaired.workId);
    expect(fixResult).toMatchObject({
      teamId,
      repo: target,
      projectId: target,
      title: '订单追溯修正',
    });
    expect(fixResult.description).toContain('修代码补测试');
    expect(await request(works + '/' + fixResult.workKey + '?summary=1')).toMatchObject({ id: repaired.workId });
    expect((await scoped(works + '/' + fixResult.workKey, secondTeam.id)).statusCode).toBe(404);
    expect((await summaries()).find((r) => r.repo === target)).toMatchObject({
      openDriftCount: 0,
      workCreatedDriftCount: 1,
    });
    // TC-SPC-012 — proposed edits, report provenance and isolation.
    const baseSpec = { repo: target, revision: sha, capability: 'orders' };
    const delta = {
      ...baseSpec,
      operation: 'edit',
      requirementId: 'R-orders-001',
      confirmed: true,
      title: '订单校验修订',
      body: '订单金额必须正确',
      scenarios: [{ id: 'R-orders-001.S1', title: '确认金额', body: '- WHEN 输入合法\n- THEN 创建订单' }],
    };
    await request(specs + 'changes', { ...delta, confirmed: false }, memberId, 422);
    await request(specs + 'changes', { ...delta, revision: 'stale' }, memberId, 409);
    const specDraft = await request<{ workId: string }>(specs + 'changes', delta, memberId, 201);
    await request(specs + 'changes', delta, memberId, 409);
    const report = {
      ...baseSpec,
      runAt: new Date().toISOString(),
      results: [{ scenarioId: 'R-orders-001.S1', passed: false, diagnostic: '订单断言失败' }],
    };
    await request(specs + 'test-reports', report, memberId, 201);
    expect((await summaries()).find((r) => r.repo === target)).toMatchObject({ mainlineFailed: true });
    await request(specs + 'test-reports', report, memberId, 409);
    expect(await request(specs + 'catalog?repo=' + target)).toMatchObject({
      lifecycle: { reports: [report], changes: [{ workId: specDraft.workId, status: 'draft', request: delta }] },
      capabilities: [{ requirements: [{ title: '订单校验' }] }],
    });
    expect(await request(specs + 'catalog?repo=fasrun/app-a')).toMatchObject({
      lifecycle: { reports: [], changes: [] },
    });
    const linkTarget = { ...baseSpec, repo: 'fasrun/app-a', confirmed: true, requirementId: 'R-orders-001' };
    const link = { ...linkTarget, scenarioId: 'R-orders-001.S1', testCaseId: 'TC-ORD-001' };
    await request(
      specs + 'changes',
      { ...link, operation: 'bind', testFile: 'test.ts', testFn: 'orders' },
      memberId,
      409,
    );
    await request(specs + 'changes', { ...link, operation: 'unbind' }, memberId, 201);
    await request(
      specs + 'changes',
      {
        ...delta,
        operation: 'create',
        requirementId: 'R-orders-002',
        scenarios: [{ ...delta.scenarios[0], id: 'R-orders-002.S1' }],
      },
      memberId,
      201,
    );
    await request(specs + 'changes', { ...delta, capability: 'other', operation: 'create' }, memberId, 409);
    const specDb = createDatabaseService(pool, 'spec');
    const workId = specDraft.workId;
    await createSpecRepository(specDb).upsertChangeProposal({
      orgId,
      workId,
      changeDir: 'fasrun/changes/' + workId + '/',
      deltaDataRef: 'ref://spec/requests/' + workId,
      status: 'approved',
      createdBy: memberId,
    });
    const merged =
      '## Requirements\n### Requirement: R-orders-001 订单校验修订\n订单金额必须正确\n#### Scenario: R-orders-001.S1 确认金额\n- WHEN 输入合法\n- THEN 创建订单\n';
    const resync = (body: string) =>
      syncCurrentSpecs(specDb, orgId, target, { 'fasrun/specs/orders/spec.md': body }, 'b'.repeat(40), memberId);
    const statuses = async () =>
      (
        await request<{ lifecycle: { changes: { workId: string; status: string }[] } }>(
          specs + 'catalog?repo=' + target,
        )
      ).lifecycle.changes.find((row) => row.workId === workId)?.status;
    await resync(merged.replace('确认金额', '其他场景'));
    expect(await statuses()).toBe('approved');
    await resync(merged);
    expect(await statuses()).toBe('archived');
    const removal = await request<{ workId: string }>(
      specs + 'changes',
      {
        ...baseSpec,
        confirmed: true,
        requirementId: 'R-orders-001',
        operation: 'delete',
        removalReason: '旧版订单入口已经停止使用',
        migrationPath: '使用新版订单流程替代原有入口',
      },
      memberId,
      201,
    );
    const removedWork = await request<{ description: string }>(works + '/' + removal.workId);
    expect(removedWork.description).toMatch(
      /REMOVED[\s\S]*旧版订单入口已经停止使用[\s\S]*使用新版订单流程替代原有入口/,
    );
    const multi = await registerScope(['fasrun/app-b', 'fasrun/special-repo']);
    await request(integrations + multi + '/verify', {});
    await request(integrations + 'github', { scope: 'fasrun/app-a,fasrun/unavailable', token }, memberId, 422);
    await request(
      integrations + 'gitlab',
      { ...credentials, scope: 'gitlab.com/group/*', sampleRepo: 'gitlab.com/group/sub/repo' },
      memberId,
      201,
    );
    await request(integrations + 'custom', { ...credentials, scope: 'untrusted.example.test/group/*' }, memberId, 422);
    const overview = () => request<IntegrationHealthOverview>('connect/v1/integrations');
    await request('connect/v1/integrations', undefined, platform, 403);
    const unverified = await request<{ id: string; healthStatus: string }>(
      integrations + 'gitlab',
      { ...credentials, scope: 'gitlab.com/fasrun/*' },
      memberId,
      201,
    );
    expect(unverified.healthStatus).toBe('unknown');
    const eligible = async () => (await store.probeTargets(orgId)).some((target) => target.id === unverified.id);
    expect(await eligible()).toBe(false);
    const probeRepo = 'gitlab.com/fasrun/test';
    await request('knowledge/v1/repos/connect', { repo: probeRepo, provider: 'gitlab', teamId });
    expect(await eligible()).toBe(true);
    expect((await store.findIntegrationById(orgId, unverified.id))?.config.sampleRepo).toBe(probeRepo);
    await request(integrations + unverified.id + '/verify', {});
    const initial = await overview();
    expect(initial.items.find((i) => i.id === unverified.id)?.healthStatus).toBe('healthy');
    expect(initial.totalCount).toBe(initial.items.length);
    expect(initial.healthyCount).toBe(initial.items.filter((i) => i.healthStatus === 'healthy').length);
    expect(initial.inboundEvents24h).toBeGreaterThan(0);
    expect(initial.medianLatencyMs).toEqual(expect.any(Number));
    expect(initial.failedRetries24h).toBe(0);
    expect(initial.executorSecretsCount).toBe(0);
    expect(initial.gatewaySecretsCount).toBe(initial.items.reduce((total, i) => total + i.credentials.length, 0));
    expect(initial.items.find((i) => i.id === id)?.lastEvent).toBeTruthy();
    const mappings = defaultMappings('github');
    mappings.fieldMapping.title = { field: 'summary', direction: 'both' };
    mappings.teamStatusMapping.push({ teamId, workStatus: 'done', ticketStatus: 'Closed' });
    // Editing only a GitHub App display name must not reissue tokens or rewrite its PEM.
    const appWildcard = await request<{ id: string }>(
      integrations + 'github',
      {
        name: 'GitHub · fasrun/* (App)',
        scope: ['fasrun/*'],
        appId: '34',
        installationId: '12',
        privateKey: keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      },
      memberId,
      201,
    );
    const original = (await overview()).items.find((i) => i.id === appWildcard.id)!;
    const originalSecrets = await store.listEnvelopes(orgId, appWildcard.id);
    const beforeRename = exchanges;
    const rename = {
      name: 'Fasrun 团队主仓库',
      scope: original.scope,
      policies: original.policies,
      version: original.version,
    };
    await request(integrations + appWildcard.id + '/settings', rename);
    expect((await overview()).items.find((i) => i.id === appWildcard.id)?.name).toBe(rename.name);
    expect(await store.listEnvelopes(orgId, appWildcard.id)).toEqual(originalSecrets);
    expect(exchanges).toBe(beforeRename);
    const basePath = integrations + exact + '/';
    const rotation = { secretKind: 'access_token', secret: replacement };
    for (const [action, data] of [
      ['rotate', rotation],
      ['mappings', mappings],
      ['disable', {}],
      ['enable', {}],
      ['settings', {}],
    ] as const)
      await request(basePath + action, data, platform, 403);
    await request(
      basePath + 'mappings',
      { ...mappings, teamStatusMapping: [{ teamId: other, workStatus: 'done', ticketStatus: 'Done' }] },
      memberId,
      422,
    );
    await request(basePath + 'mappings', mappings);
    const [oldSecret] = await store.listEnvelopes(orgId, exact);
    await request(basePath + 'rotate', rotation);
    const [newSecret] = await store.listEnvelopes(orgId, exact);
    expect(newSecret!.ciphertext).not.toBe(oldSecret!.ciphertext);
    expect(newSecret!.keyFingerprint).not.toBe(oldSecret!.keyFingerprint);
    expect(newSecret!.version).toBe(oldSecret!.version + 1);
    await request(basePath + 'verify', {});
    const updated = await overview();
    expect(updated.lastRotatedAt).toBeTruthy();
    expect(updated.items.find((i) => i.id === exact)).toMatchObject({
      ...mappings,
      lastRotatedAt: updated.lastRotatedAt,
      keyFingerprint: newSecret!.keyFingerprint,
    });
    const settings = {
      name: 'Special repositories',
      scope: ['fasrun/special-repo', 'fasrun/app-a'],
      policies: { readOnly: true, reconciliation: false },
      mappings,
      version: (await store.findIntegrationById(orgId, exact))!.version,
    };
    await request(basePath + 'settings', { ...settings, scope: ['fasrun/unavailable'] }, memberId, 422);
    await request(basePath + 'test', settings);
    expect((await store.findIntegrationById(orgId, exact))!.version).toBe(settings.version);
    await request(basePath + 'settings', settings);
    await request(basePath + 'settings', settings, memberId, 409);
    expect((await overview()).items.find((i) => i.id === exact)).toMatchObject({
      name: settings.name,
      scope: settings.scope,
      policies: settings.policies,
      ...mappings,
      checks: [{ status: 'healthy' }, { status: 'healthy' }, { status: 'healthy', source: 'registration' }],
    });
    const edit = {
      ...settings,
      version: (await store.findIntegrationById(orgId, exact))!.version,
      replacement: { secretKind: 'access_token', secret: token },
    };
    await request(
      basePath + 'settings',
      { ...edit, replacement: { ...edit.replacement, secret: random() } },
      memberId,
      422,
    );
    await request(basePath + 'test', edit);
    expect((await store.listEnvelopes(orgId, exact))[0]?.version).toBe(newSecret!.version);
    await request(basePath + 'settings', edit);
    const [editedSecret] = await store.listEnvelopes(orgId, exact);
    expect(editedSecret!.version).toBe(newSecret!.version + 1);
    expect(JSON.stringify(await store.findIntegrationById(orgId, exact))).not.toContain(token);
    const logged = (await overview()).items.find((i) => i.id === id)!;
    expect(logged.recentEvents?.[0]?.eventType).toBeTruthy();
    expect(logged.eventCount24h).toBeGreaterThan(0);
    await request(basePath + 'disable', {});
    expect((await overview()).items.find((i) => i.id === exact)?.healthStatus).toBe('disabled');
    await request(basePath + 'rotate', rotation, memberId, 404);
    await request(basePath + 'enable', {});
    expect((await overview()).items.find((i) => i.id === exact)).toMatchObject({
      healthStatus: 'healthy',
      keyFingerprint: editedSecret!.keyFingerprint,
      policies: settings.policies,
    });
    await request(basePath + 'enable', {}, memberId, 409);
    await request(basePath + 'disable', {});
    // This onboarding scenario can emit more than the first 1,000 rows before the final connector checks.
    const auditRows = await createPostgresAuditService(pool).list!(orgId, Number.MAX_SAFE_INTEGER);
    expect(auditRows.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'connect.plugin_secret.upserted',
        'connect.plugin_secret.deleted',
        'governance.plugin.tested',
      ]),
    );
    expect(auditRows.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'connect.integration_rotated',
        'connect.integration_enabled',
        'connect.integration_settings_updated',
        'connect.integration_disabled',
        'connect.integration_mappings_updated',
      ]),
    );
    expect(JSON.stringify([newSecret, auditRows, updated])).not.toContain(replacement);
    const beforeCollaboration = await store.listIntegrations(orgId);
    const jira = {
      name: 'Product',
      policies: settings.policies,
      mappings,
      siteUrl: 'https://example.atlassian.net/',
      accountEmail: 'example@example.test',
      projectKey: 'app',
      token,
      webhookSecret,
    };
    const feishu = {
      name: 'Ops',
      appId: 'cli_example',
      scope: 'oc_team',
      appSecret: token,
      verificationToken: webhookSecret,
      encryptKey: appToken,
    };
    await request(
      integrations + 'jira',
      { ...jira, siteUrl: 'https://example.atlassian.net.example.test' },
      memberId,
      422,
    );
    await request(integrations + 'jira', { ...jira, projectKey: 'DENIED' }, memberId, 422);
    await request(integrations + 'feishu', { ...feishu, verificationToken: '' }, memberId, 422);
    await request(integrations + 'feishu', { ...feishu, orgId: other }, memberId, 422);
    await request(integrations + 'feishu', { ...feishu, appSecret: 'unavailable' }, memberId, 422);
    for (const [provider, fields] of [
      ['jira', jira],
      ['feishu', feishu],
      ['github', { token, repo: 'fasrun/app-a' }],
      ['gitlab', { ...credentials, repo: 'gitlab.com/group/sample' }],
    ] as const) {
      expect(await request(integrations + provider, { ...fields, testOnly: true })).toEqual({ verified: true });
    }
    await request(
      integrations + 'jira',
      {
        ...jira,
        mappings: { ...mappings, teamStatusMapping: [{ teamId: other, workStatus: 'done', ticketStatus: 'Closed' }] },
      },
      memberId,
      422,
    );
    expect(await store.listIntegrations(orgId)).toHaveLength(beforeCollaboration.length);
    for (const [provider, fields, scope, count] of [
      ['jira', jira, 'APP', 2],
      ['feishu', feishu, 'oc_team', 3],
    ] as const) {
      await request(integrations + provider, fields, platform, 403);
      const item = await request<{ id: string }>(integrations + provider, fields, memberId, 201);
      const saved = await store.findIntegrationById(orgId, item.id);
      expect(saved).toMatchObject({ provider, scope: [scope], healthStatus: 'healthy' });
      if (provider === 'feishu')
        expect(await request('connect/v1/plugin-secrets')).toMatchObject({
          items: [{ secretRef: 'feishu:' + item.id, kind: 'feishu_integration' }],
        });
      if (provider === 'feishu') {
        const list = await request<{ items: { id: string; pluginName: string }[] }>('governance/v1/plugins');
        const table = 'governance/v1/plugins/' + list.items.find((i) => i.pluginName.endsWith('feishu-bitable'))!.id;
        await request(table + '/config', {
          scopeType: 'organization',
          scopeRefId: orgId,
          values: { appToken: 'bitable1', tableId: 'table1', credentialRef: 'feishu:' + item.id },
        });
        tableAuth = false;
        expect(await request(table + '/test', {})).toMatchObject({ ok: true, fieldNames: ['workKey', 'title'] });
        expect(tableAuth).toBe(true);
        const foreign = await connect.server.inject({
          method: 'POST',
          url: '/internal/connect/v1/plugins/feishu-bitable/test',
          headers: { 'x-fasrun-internal-token': internal },
          payload: { orgId: other, appToken: 'bitable1', tableId: 'table1', credentialRef: 'feishu:' + item.id },
        });
        expect(foreign.statusCode).toBe(422);
      }
      if (provider === 'jira') expect(saved!.config).toMatchObject({ ...mappings, policies: settings.policies });
      expect(await store.findIntegrationById(other, item.id)).toBeUndefined();
      const encrypted = await store.listEnvelopes(orgId, item.id);
      expect(encrypted).toHaveLength(count);
      for (const secret of [token, webhookSecret, appToken])
        expect(JSON.stringify([saved, encrypted])).not.toContain(secret);
      await request(integrations + item.id + '/disable', {});
      collaborationAvailable = false;
      await request(integrations + item.id + '/enable', {}, memberId, 422);
      expect((await store.findIntegrationById(orgId, item.id))!.disabledAt).toBeTruthy();
      collaborationAvailable = true;
      await request(integrations + item.id + '/enable', {});
      collaborationAvailable = false;
      await request(integrations + item.id + '/verify', {}, memberId, 422);
      expect((await store.findIntegrationById(orgId, item.id))?.healthStatus).toBe('degraded');
      collaborationAvailable = true;
      await request(integrations + item.id + '/verify', {});
      expect((await store.findIntegrationById(orgId, item.id))?.healthStatus).toBe('healthy');
    }
  } finally {
    await connect?.stop();
    await core?.stop();
    server.close();
    await pool.end();
    await db.drop();
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
    rmSync(storage, { recursive: true, force: true });
  }
}, 180_000);

it('backfills keys per organization in creation order and preserves them when migrations run again', async () => {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.ownerUrl });
  const plugins = discoverPluginMigrations(root);
  const previous = plugins.map((plugin) => {
    const limits: Record<string, string> = {
      orchestration: '0012',
      environment: '0003',
      entry: '0008',
      connect: '0016',
      spec: '0008',
      knowledge: '0004',
      governance: '0006',
    };
    const limit = limits[plugin.schema];
    if (!limit) return plugin;
    const dir = plugin.migrationsDir!;
    const journal = JSON.parse(readFileSync(join(dir, 'meta/_journal.json'), 'utf8')) as { entries: { tag: string }[] };
    return {
      ...plugin,
      migrations: journal.entries
        .filter(({ tag }) => tag < limit)
        .map(({ tag }) => ({ filename: tag + '.sql', sql: readFileSync(join(dir, tag + '.sql'), 'utf8') })),
    };
  });
  try {
    await runMigrations({ connectionString: db.ownerUrl, plugins: previous });
    const org = newId('org'),
      other = newId('org'),
      first = newId('wrk'),
      second = newId('wrk'),
      foreign = newId('wrk');
    for (const [id, tenant, time] of [
      [second, org, '2025-02-01'],
      [first, org, '2025-01-01'],
      [foreign, other, '2025-01-01'],
    ]) {
      await pool.query(
        `insert into orchestration.work(id,org_id,project_id,source_event_key,title,trigger_member_id,authorization_record_id,created_by,created_at) values($1,$2,'demo',$1,'demo','test',$3,'test',$4)`,
        [id, tenant, newId('auth'), time],
      );
    }
    for (const [work, attempt, time] of [
      [first, 1, '2025-01-01'],
      [first, 2, '2025-01-02'],
      [foreign, 1, '2025-01-03'],
    ]) {
      await pool.query(
        `insert into environment.execution_run(id,org_id,work_id,step_run_id,attempt_number,executor_key,branch_name,created_by,created_at) values($1,$2,$3,$4,$5,'codex','demo','test',$6)`,
        [newId('run'), org, work, newId('stp'), attempt, time],
      );
    }
    await linkJira(pool, org, first);
    await pool.query(
      `insert into entry.todo_item(id,org_id,work_id,gate_id,team_id,kind,title,decision_card,created_by) values($1,$2,$3,'spec','team','spec_review','review','{}','test')`,
      [newId('tod'), org, first],
    );
    await pool.query(
      `insert into environment.execution_node(id,org_id,owner_member_id,name,node_version,cert_fingerprint,created_by)values($1,$2,$3,'node','1.0.0','0123456789abcdef','test')`,
      [newId('nod'), org, newId('mem')],
    );
    await pool.query(
      `insert into environment.execution_env_template(id,org_id,name,created_by)values($1,$2,'template','test')`,
      [newId('env'), org],
    );
    await pool.query(
      `insert into spec.drift_finding(id,org_id,repo,capability,source_kind,title,summary,created_by)values($1,$2,'owner/app','test','missing_test_trace','drift','summary','test')`,
      [newId('drf'), org],
    );
    await pool.query(
      `insert into orchestration.proactive_observation(id,org_id,team_id,rule_id,rule_name,source_system,external_event_id,repo,title,created_by)values($1,$2,'team',$3,'test','jira','123','owner/app','demo','test')`,
      [newId('pro'), org, newId('prr')],
    );
    await pool.query(
      `insert into governance.plugin_review_request(id,org_id,plugin_name,target_version,publisher,artifact_ref,requested_by,created_by)values($1,$2,'plugin','1.0.0','author','artifact','tester','test')`,
      [newId('plr'), org],
    );
    await pool.query(
      `insert into governance.security_policy_proposal(id,org_id,category,scope_ref_id,name,proposed_by,created_by)values($1,$2,'network_egress',$2,'demo','tester','test')`,
      [newId('prp'), org],
    );
    await pool.query(
      `insert into knowledge.change_proposal(id,org_id,target_kind,target_ref,title,rationale,created_by)values($1,$2,'fasfile','file','demo','reason','test')`,
      [newId('kcp'), org],
    );
    for (let pass = 0; pass < 2; pass++) {
      await runMigrations({ connectionString: db.ownerUrl, plugins });
      expect(
        (await pool.query('select id,work_key,work_seq from orchestration.work order by work_seq,id')).rows,
      ).toEqual(
        expect.arrayContaining([
          { id: first, work_key: 'WRK-1001', work_seq: 1001 },
          { id: second, work_key: 'WRK-1002', work_seq: 1002 },
          { id: foreign, work_key: 'WRK-1001', work_seq: 1001 },
        ]),
      );
      expect(
        (await pool.query('select execution_code from environment.execution_run order by created_at')).rows,
      ).toEqual([{ execution_code: 'EXE-1001-1' }, { execution_code: 'EXE-1001-2' }, { execution_code: 'EXE-0-3' }]);
      const codes = await pool.query<{ code: string }>('select code from entry.search_document where org_id=$1', [org]);
      expect(codes.rows.map((row) => row.code)).toEqual(
        expect.arrayContaining([
          'WRK-1001',
          'EXE-1001-1',
          'TDO-1001-1',
          'CON-001',
          'ENV-001',
          'DRF-1001',
          'OBS-1001',
          'PRP-1001',
          'PRP-1002',
          'REV-1001',
          'NOD-001',
        ]),
      );
    }
    const appPool = new pg.Pool({ connectionString: db.appUrl });
    try {
      const repo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
      const search = createEntrySearchRepository(createDatabaseService(appPool, 'entry'));
      for (const query of ['PAY-456', 'WRK-1001', 'EXE-1001-1', 'run-1001-1', 'NOD-001']) {
        const found = await search.searchDocuments({ orgId: org, query, limit: 5 });
        expect(found, query).toHaveLength(1);
        if (query === 'PAY-456') expect(found[0]).toMatchObject({ code: 'WRK-1001', entityId: first });
        const scoped = await search.searchDocuments({ orgId: other, query, limit: 5 });
        expect(scoped.map((item) => item.entityId)).toEqual(query === 'WRK-1001' ? [foreign] : []);
      }
      await pool.query("update connect.work_item set external_id='PAY-457' where org_id=$1 and external_id='PAY-456'", [
        org,
      ]);
      expect(await search.searchDocuments({ orgId: org, query: 'PAY-457', limit: 5 })).toHaveLength(1);
      await pool.query("update orchestration.work_discussion_link set role='context' where org_id=$1 and work_id=$2", [
        org,
        first,
      ]);
      expect(await search.searchDocuments({ orgId: org, query: 'PAY-457', limit: 5 })).toHaveLength(0);
      const concurrent = newId('org');
      const created = await Promise.all(
        Array.from({ length: 6 }, () =>
          repo.insertWork({
            orgId: concurrent,
            projectId: 'demo',
            sourceEventKey: newId('itm'),
            title: 'demo',
            phase: 'front',
            status: 'pending',
            triggerMemberId: 'test',
            authorizationRecordId: newId('auth'),
            createdBy: 'test',
          }),
        ),
      );
      expect(created.map((row) => row.workKey).sort()).toEqual([
        'WRK-1001',
        'WRK-1002',
        'WRK-1003',
        'WRK-1004',
        'WRK-1005',
        'WRK-1006',
      ]);
    } finally {
      await appPool.end();
    }
  } finally {
    await pool.end();
    await db.drop();
  }
});

async function linkJira(pool: pg.Pool, org: string, first: string, connectorId?: string) {
  const integration = connectorId ?? newId('int'),
    ticket = newId('itm'),
    discussion = newId('dsc');
  if (!connectorId)
    await pool.query(
      `insert into connect.external_integration(id,org_id,provider,name,created_by) values($1,$2,'jira','Jira','test')`,
      [integration, org],
    );
  await pool.query(
    `insert into connect.work_item(id,org_id,integration_id,provider,repo,external_id,external_number,kind,title,body_data_ref,author_external_id,created_by) values($1,$2,$3,'jira','PAY','PAY-456',456,'issue','fixture','ref://test','user','test')`,
    [ticket, org, integration],
  );
  await pool.query(
    `insert into connect.discussion(id,org_id,integration_id,work_item_id,external_thread_id,topic,created_by) values($1,$2,$3,$4,'PAY-456','fixture','test')`,
    [discussion, org, integration, ticket],
  );
  await pool.query(
    `insert into orchestration.work_discussion_link(id,org_id,work_id,discussion_id,created_by)values($1,$2,$3,$4,'test')`,
    [newId('wdl'), org, first, discussion],
  );
}
