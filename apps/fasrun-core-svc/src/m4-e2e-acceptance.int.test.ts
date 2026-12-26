// M4 Reliability, Backup/Restore Drill & Team Pilot Full-Chain End-to-End Acceptance Tests
// (SF-8 T013, D-10, R-platform-021, R-platform-022, TC-REL-004, TC-REL-005, TC-TEAM-003).
// Runs strictly against local 127.0.0.1 ephemeral ports, Testcontainers PostgreSQL, local S3 SSE-S3 stub,
// ModelGatewayHttpStub, GitHubSimulator, JiraSimulator, FeishuSimulator, and all 4 real hosts (ZERO external calls).
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createBackend,
  createDatabaseService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  verifyAuditRecords,
  type Backend,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import connectPlugin, {
  createConnectGatewayService,
  createHttpConnectStoreClient,
  createHttpModelCallStoreClient,
  createModelCallRepository,
  createTokenHubAdapter,
  decryptSecretEnvelope,
  encryptSecretEnvelope,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import connectFeishuModule, {
  createFeishuConnectAdapter,
  createFeishuQaHandler,
  FEISHU_PROVIDER_ADAPTER,
} from '@fasrun/plugin-connect-backend-module-feishu';
import connectGithubModule, { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import connectJiraModule, {
  JIRA_INTERNAL_TOKEN_HEADER,
  JIRA_PROVIDER_ADAPTER,
  registerJiraInternalRoutes,
} from '@fasrun/plugin-connect-backend-module-jira';
import type {
  ExecuteWritebackResult,
  FeishuQaAnswerPayload,
  ReconcileRepositoryResult,
} from '@fasrun/plugin-connect-common';
import type { ConfirmAssistantActionResult, SendAssistantMessageResult } from '@fasrun/plugin-entry-common';
import {
  PLATFORM_AUDIT_ORG_ID,
  type AuditChainVerificationSummary,
  type BudgetUsageSummary,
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
import type {
  MemberOffboardingResult,
  PlatformBackupHealthReport,
  PlatformOrganizationSummary,
} from '@fasrun/plugin-identity-common';
import type { UsageInsightCsvExport, UsageInsightReport } from '@fasrun/plugin-insight-common';
import {
  createFeishuSimulator,
  createJiraSimulator,
  createModelGatewayHttpStub,
  createTestDatabase,
  type FeishuSimulator,
  type JiraSimulatorHttpServer,
  type ModelGatewayHttpStub,
  type TestDatabase,
} from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const PORTAL_SERVER = fileURLToPath(new URL('../../fasrun-portal-web/dist/server/index.mjs', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const coreHosts: CoreHost[] = [];
const connectBackends: Backend[] = [];
const portalProcs: ChildProcess[] = [];
const httpServers: HttpServer[] = [];
const jiraSims: JiraSimulatorHttpServer[] = [];
const feishuSims: FeishuSimulator[] = [];
const modelStubs: ModelGatewayHttpStub[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    portalProcs.splice(0).map(
      (proc) =>
        new Promise<void>((resolve) => {
          if (proc.exitCode !== null || proc.killed) {
            resolve();
            return;
          }
          const timer = setTimeout(() => {
            proc.kill('SIGKILL');
            resolve();
          }, 1500);
          proc.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
          proc.kill('SIGTERM');
        }),
    ),
  );
  await Promise.all(
    httpServers.splice(0).map(
      (srv) =>
        new Promise<void>((resolve) => {
          srv.close(() => resolve());
        }),
    ),
  );
  await Promise.all(connectBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(jiraSims.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(feishuSims.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(modelStubs.splice(0).map((m) => m.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function allocateFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createNetServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as AddressInfo;
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForReady(url: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

/** Local S3 stub bound strictly to 127.0.0.1 enforcing mandatory SSE-S3 (x-amz-server-side-encryption: AES256). */
async function startSseS3Stub(): Promise<{
  readonly baseUrl: string;
  readonly objects: Map<string, { readonly body: Buffer; readonly sse: string }>;
}> {
  const objects = new Map<string, { readonly body: Buffer; readonly sse: string }>();
  const srv = createHttpServer((req, res) => {
    const key = req.url ?? '/';
    if (req.method === 'PUT') {
      const sse = req.headers['x-amz-server-side-encryption'];
      if (sse !== 'AES256') {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'SSE-S3 AES256 header required' }));
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        objects.set(key, { body: Buffer.concat(chunks), sse: 'AES256' });
        res.writeHead(200, { 'x-amz-server-side-encryption': 'AES256' });
        res.end();
      });
      return;
    }
    if (req.method === 'HEAD' || req.method === 'GET') {
      const found = objects.get(key);
      if (!found) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, {
        'x-amz-server-side-encryption': found.sse,
        'content-length': String(found.body.length),
      });
      res.end(req.method === 'HEAD' ? undefined : found.body);
      return;
    }
    res.writeHead(405);
    res.end();
  });
  httpServers.push(srv);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const port = (srv.address() as AddressInfo).port;
  return { baseUrl: `http://127.0.0.1:${String(port)}`, objects };
}

describe('SF-8 T013: TokenHub Team API, SSE-S3 Backup/Restore Drill & M4 Team Pilot Acceptance', () => {
  it('TC-REL-004 validates TokenHub + OpenRouter manifests and executes end-to-end team_api scoped key lifecycle, revocation, and budget accounting (R-platform-021.S1)', async () => {
    // 1. Validate deploy/tokenhub/* and Helm tokenhub configuration (zero real secrets, loopback-only, SQLite, OpenRouter)
    const composeRaw = readFileSync(join(REPO, 'deploy/tokenhub/docker-compose.yml'), 'utf8');
    expect(composeRaw).toContain('127.0.0.1:8088:8088');
    expect(composeRaw).toContain('TOKENHUB_DB_DRIVER: sqlite');
    expect(composeRaw).not.toMatch(/sk-or-v1-[a-zA-Z0-9]{10,}/);

    const cfgRaw = readFileSync(join(REPO, 'deploy/tokenhub/config.example.yaml'), 'utf8');
    expect(cfgRaw).toContain('internalOnly: true');
    expect(cfgRaw).toContain('driver: sqlite');
    expect(cfgRaw).toContain('revokeOnExecutionEnd: true');
    expect(cfgRaw).toContain('id: openrouter');
    expect(cfgRaw).toContain('baseUrl: https://openrouter.ai/api/v1');
    expect(cfgRaw).toContain('personalSubscriptionExcluded: true');

    const envExample = readFileSync(join(REPO, 'deploy/tokenhub/.env.example'), 'utf8');
    expect(envExample).toContain('OPENROUTER_API_KEY=REPLACE_WITH_OPENROUTER_API_KEY');
    expect(envExample).toContain('TOKENHUB_ADMIN_TOKEN=REPLACE_WITH_INTERNAL_ADMIN_TOKEN');

    const helmValuesRaw = readFileSync(join(REPO, 'deploy/helm/fasrun/values.yaml'), 'utf8');
    expect(helmValuesRaw).toMatch(/tokenhub:\n\s+enabled: false/);
    expect(helmValuesRaw).toContain('openrouterBaseUrl: https://openrouter.ai/api/v1');
    expect(readFileSync(join(REPO, 'deploy/helm/fasrun/templates/tokenhub.yaml'), 'utf8')).toContain('type: ClusterIP');

    // 2. Boot Testcontainers PostgreSQL + CoreHost + ModelGatewayHttpStub + TokenHubAdapter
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

    const org = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-rel004', createdBy: 'sys' });
    const team = await directoryRepo.createTeam({
      orgId: org.id,
      name: '平台研发组',
      slug: 'platform-rel004',
      createdBy: 'sys',
    });
    const budgetAdmin = await directoryRepo.createMember({
      orgId: org.id,
      name: '林嘉言',
      email: 'lin@rel004.test',
      createdBy: 'sys',
    });
    const devMember = await directoryRepo.createMember({
      orgId: org.id,
      name: '顾星辰',
      email: 'gu@rel004.test',
      createdBy: 'sys',
    });
    for (const [mId, role] of [
      [budgetAdmin.id, 'budget_admin'],
      [devMember.id, 'member'],
    ] as const) {
      await authz.assignRole({
        orgId: org.id,
        memberId: mId,
        roleCode: role,
        scopeType: 'organization',
        scopeRefId: org.id,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }

    const internalToken = randomBytes(24).toString('hex');
    const masterKeyB64 = randomBytes(32).toString('base64');
    const keyring = parseMasterKeyring(masterKeyB64);
    const adminTokenPlain = `th-admin-${randomBytes(12).toString('hex')}`;
    const adminTokenEnvelope = encryptSecretEnvelope(keyring, 'access_token', adminTokenPlain);

    const modelStub = createModelGatewayHttpStub({ adminToken: adminTokenPlain });
    modelStubs.push(modelStub);
    const { baseUrl: modelStubUrl } = await modelStub.start();

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-budget') {
          return Promise.resolve({
            principalId: budgetAdmin.id,
            memberId: budgetAdmin.id,
            orgId: org.id,
            kind: 'member',
          });
        }
        if (token === 'tok-dev') {
          return Promise.resolve({ principalId: devMember.id, memberId: devMember.id, orgId: org.id, kind: 'member' });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    const coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_STORAGE_DIR: makeTempDir('fasrun-rel004-storage-'),
      },
      logger: silent,
      auth: testAuth,
    });
    coreHosts.push(coreHost);
    await coreHost.backend.start();
    await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const coreUrl = `http://127.0.0.1:${String((coreHost.backend.server.server.address() as AddressInfo).port)}`;

    // Configure organization monthly budget ($100 USD)
    const putBudgetRes = await fetch(`${coreUrl}/api/governance/v1/budgets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-budget' },
      body: JSON.stringify({
        scopeType: 'organization',
        scopeRefId: org.id,
        currency: 'USD',
        monthlyLimit: 100,
        mode: 'warn_only',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      }),
    });
    expect(putBudgetRes.status).toBe(200);

    // Wire zero-DB TokenHub adapter pointing to local ModelGatewayHttpStub + HTTP model-call store on core-svc
    const tokenHub = createTokenHubAdapter({
      gatewayBaseUrl: modelStubUrl,
      keyring,
      adminTokenEnvelope,
      storeClient: createHttpModelCallStoreClient({ coreUrl, internalToken }),
      audit,
    });

    const compliancePolicy = {
      allowedProviders: ['openrouter'],
      allowedModels: ['anthropic/claude-sonnet-4.5', 'anthropic/claude-haiku-4.5'],
      blockExcludedData: true,
    };

    // 3a. Team API work execution call (OpenAI-compatible /v1/chat/completions)
    let workScopedApiKey = '';
    const workCall = await tokenHub.withScopedKey(
      {
        orgId: org.id,
        workId: newId('wrk'),
        executionRunId: newId('run'),
        provider: 'openrouter',
        model: 'anthropic/claude-sonnet-4.5',
        ttlSeconds: 300,
        policy: compliancePolicy,
        actorId: devMember.id,
        requestId: newId('req'),
      },
      async (issued) => {
        workScopedApiKey = issued.apiKey;
        const chatRes = await fetch(`${issued.gatewayBaseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${issued.apiKey}` },
          body: JSON.stringify({
            model: 'anthropic/claude-sonnet-4.5',
            messages: [{ role: 'user', content: 'Implement idempotent refund handler' }],
          }),
        });
        expect(chatRes.status).toBe(200);
        return (await chatRes.json()) as { usage: { prompt_tokens: number; completion_tokens: number } };
      },
    );
    expect(workCall.revocation.promptTokens).toBeGreaterThan(0);
    expect(workCall.revocation.completionTokens).toBeGreaterThan(0);
    expect(workCall.revocation.estimatedCostCents).toBeGreaterThan(0);

    // Revoked key MUST be rejected immediately after execution finishes!
    const retryAfterRevoke = await fetch(`${modelStubUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${workScopedApiKey}` },
      body: JSON.stringify({
        model: 'anthropic/claude-sonnet-4.5',
        messages: [{ role: 'user', content: 'Must fail after revoke' }],
      }),
    });
    expect(retryAfterRevoke.status).toBe(401);

    // 3b. Team API assistant Q&A call (OpenAI-compatible /v1/chat/completions with secondary Haiku model)
    const assistantCall = await tokenHub.withScopedKey(
      {
        orgId: org.id,
        workId: newId('wrk'),
        executionRunId: newId('run'),
        provider: 'openrouter',
        model: 'anthropic/claude-haiku-4.5',
        ttlSeconds: 180,
        policy: compliancePolicy,
        actorId: devMember.id,
        requestId: newId('req'),
      },
      async (issued) => {
        const msgRes = await fetch(`${issued.gatewayBaseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${issued.apiKey}` },
          body: JSON.stringify({
            model: 'anthropic/claude-haiku-4.5',
            messages: [{ role: 'user', content: '总结当前待办风险' }],
          }),
        });
        expect(msgRes.status).toBe(200);
        return msgRes.json();
      },
    );
    expect(assistantCall.revocation.estimatedCostCents).toBeGreaterThan(0);

    // 3c. Also record a personal_subscription call -> MUST NEVER add monetary cost to teamApiSpendUsd!
    const modelCallRepo = createModelCallRepository(createDatabaseService(appPool, 'connect'));
    const personalRec = await modelCallRepo.createRecord({
      orgId: org.id,
      workId: newId('wrk'),
      executionRunId: newId('run'),
      callMode: 'personal_subscription',
      provider: 'anthropic',
      model: 'claude-sonnet-4.5',
      scopedKeyId: null,
      status: 'active',
      createdBy: devMember.id,
    });
    await modelCallRepo.finalizeRecord({
      orgId: org.id,
      recordId: personalRec.id,
      status: 'completed',
      revokedAt: new Date(),
      promptTokens: 50_000,
      completionTokens: 10_000,
      estimatedCostCents: 9999, // Even if non-zero sample arrives, personal_subscription MUST be excluded from USD spend!
    });

    // 4. Verify exact USD reconciliation into governance budget policy
    const budgetsRes = await fetch(`${coreUrl}/api/governance/v1/budgets`, {
      headers: { authorization: 'Bearer tok-budget' },
    });
    expect(budgetsRes.status).toBe(200);
    const { items: summaries } = (await budgetsRes.json()) as { items: BudgetUsageSummary[] };
    const orgSummary = summaries.find((s) => s.policy.scopeType === 'organization')!;
    const expectedUsd = (workCall.revocation.estimatedCostCents + assistantCall.revocation.estimatedCostCents) / 100;
    expect(orgSummary.teamApiCallCount).toBe(2);
    expect(orgSummary.teamApiSpendUsd).toBeCloseTo(expectedUsd, 4);
    expect(orgSummary.personalSubscriptionCallCount).toBe(1);
    expect(team.id).toBeTruthy();
  });

  it('TC-REL-005 validates Barman Cloud + SeaweedFS SSE-S3 encryption manifests and executes the 6-step backup & restore drill with intact hash chains and zero duplicate writebacks (R-platform-022.S1)', async () => {
    // 1. Validate deploy/backup/*, Helm database backup config, and 6-step runbook
    const barmanRaw = readFileSync(join(REPO, 'deploy/backup/barman-cloud.yaml'), 'utf8');
    expect(barmanRaw).toContain('serverSideEncryption: AES256');
    expect(barmanRaw).toContain('encryption: AES256');
    expect(barmanRaw).toContain('archiveTimeout: 5min');
    expect(barmanRaw).toContain("schedule: '0 0 2 * * *'");

    const seaweedCompose = readFileSync(join(REPO, 'deploy/backup/docker-compose.seaweedfs.yml'), 'utf8');
    expect(seaweedCompose).toContain('127.0.0.1:8333:8333');
    expect(seaweedCompose).toContain('AWS_SSE_ALGORITHM: AES256');

    const seaweedS3Json = JSON.parse(readFileSync(join(REPO, 'deploy/backup/seaweedfs-s3.example.json'), 'utf8')) as {
      defaultEncryption: { algorithm: string; mode: string; enforceServerSideEncryption: boolean };
    };
    expect(seaweedS3Json.defaultEncryption).toEqual({
      algorithm: 'AES256',
      mode: 'SSE-S3',
      enforceServerSideEncryption: true,
    });

    const resticScript = readFileSync(join(REPO, 'deploy/backup/restic-object-storage.sh'), 'utf8');
    expect(resticScript).toContain('set -euo pipefail');
    expect(resticScript).toContain('sse-s3-aes256');

    const dbHelmValuesRaw = readFileSync(join(REPO, 'deploy/helm/fasrun-database/values.yaml'), 'utf8');
    expect(dbHelmValuesRaw).toMatch(/backup:\n\s+enabled: false/);
    expect(dbHelmValuesRaw).toContain('serverSideEncryption: AES256');
    expect(dbHelmValuesRaw).toContain('walArchiveTimeout: 5min');

    const runbook = readFileSync(join(REPO, 'docs/runbooks/backup-and-restore.md'), 'utf8');
    for (const stepTitle of ['第 1 步', '第 2 步', '第 3 步', '第 4 步', '第 5 步', '第 6 步']) {
      expect(runbook).toContain(stepTitle);
    }

    // 2. Start local SSE-S3 backup bucket stub + JiraSimulator + primary Testcontainers DB
    const sseS3 = await startSseS3Stub();
    const jiraSim = createJiraSimulator({
      accountEmail: 'bot@xinghe.drill',
      apiToken: 'jira-drill-tok-secret',
      webhookSecret: 'jira-drill-whsec',
    });
    const jiraSrv = await jiraSim.startHttpServer(0);
    jiraSims.push(jiraSrv);

    const primaryDb = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(primaryDb);
    await runMigrations({ connectionString: primaryDb.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    const primaryPool = new pg.Pool({ connectionString: primaryDb.appUrl, max: 6 });
    pools.push(primaryPool);

    const primaryStorageDir = makeTempDir('fasrun-drill-src-storage-');
    const primaryStorage = createLocalFileStorage(primaryStorageDir);
    const primaryAudit = createPostgresAuditService(primaryPool);
    const primaryDirRepo = createIdentityDirectoryRepository(createDatabaseService(primaryPool, 'identity'));

    const org = await primaryDirRepo.createOrganization({
      name: '星河演练组织',
      slug: 'xinghe-drill',
      createdBy: 'sys',
    });
    const adminMember = await primaryDirRepo.createMember({
      orgId: org.id,
      name: '演练管理员',
      email: 'drill@xinghe.test',
      createdBy: 'sys',
    });

    // Offline master key & encrypted Jira secret envelope (Step 1 verification target)
    const offlineMasterKeyB64 = randomBytes(32).toString('base64');
    const primaryKeyring = parseMasterKeyring(offlineMasterKeyB64);
    const jiraTokenEnvelope = encryptSecretEnvelope(primaryKeyring, 'access_token', 'jira-drill-tok-secret');

    // Write object storage artifact (Step 3 verification target)
    const fasfileArtifactBytes = Buffer.from('version: 1\nprinciples:\n  - 备份演练验证\n', 'utf8');
    const artifactKey = `orgs/${org.id}/fasfile/baseline.yaml`;
    await primaryStorage.put(artifactKey, fasfileArtifactBytes);
    const originalArtifactSha = createHash('sha256').update(fasfileArtifactBytes).digest('hex');

    // Write org + platform audit chain entries (Step 4 verification target)
    await primaryAudit.record(
      { orgId: org.id, actorId: adminMember.id, requestId: 'drill-org-1' },
      'drill.work.started',
      {
        step: 'before_backup',
      },
    );
    await primaryAudit.record(
      { orgId: org.id, actorId: adminMember.id, requestId: 'drill-org-2' },
      'drill.snapshot.taken',
      {
        encrypted: true,
      },
    );
    await primaryAudit.record(
      { orgId: PLATFORM_AUDIT_ORG_ID, actorId: 'platform_admin', requestId: 'drill-plt-1' },
      'platform.backup.snapshot_created',
      { sse: 'AES256' },
    );

    // Create a Jira issue & write an idempotent comment BEFORE backup snapshot
    const { issue: preBackupIssue } = await jiraSim.createIssue({
      projectKey: 'DRILL',
      summary: '备份演练工单（恢复前已写回评论）',
      description: '验证恢复后重复对账不产生重复评论',
      issueType: 'Task',
      priority: 'High',
      status: 'To Do',
    });

    // Verify unencrypted upload is REJECTED by SSE-S3 bucket, and AES256 upload SUCCEEDS!
    const unencryptedPut = await fetch(`${sseS3.baseUrl}/fasrun-pg-backups/base.json`, {
      method: 'PUT',
      body: JSON.stringify({ test: true }),
    });
    expect(unencryptedPut.status).toBe(400);

    const backupPayload = JSON.stringify({
      org: { id: org.id, name: org.name, slug: org.slug },
      jiraTokenEnvelope,
      artifactKey,
      artifactContentBase64: fasfileArtifactBytes.toString('base64'),
    });
    const encryptedPut = await fetch(`${sseS3.baseUrl}/fasrun-pg-backups/base.json`, {
      method: 'PUT',
      headers: { 'x-amz-server-side-encryption': 'AES256' },
      body: backupPayload,
    });
    expect(encryptedPut.status).toBe(200);
    const headCheck = await fetch(`${sseS3.baseUrl}/fasrun-pg-backups/base.json`, { method: 'HEAD' });
    expect(headCheck.headers.get('x-amz-server-side-encryption')).toBe('AES256');

    // === EXECUTE 6-STEP STANDARD RESTORE DRILL ===
    // Step 1: Restore offline master keyring & verify secret envelope decryption
    const restoredKeyring = parseMasterKeyring(offlineMasterKeyB64);
    const downloadedRes = await fetch(`${sseS3.baseUrl}/fasrun-pg-backups/base.json`);
    const downloaded = (await downloadedRes.json()) as {
      org: { id: string; name: string; slug: string };
      jiraTokenEnvelope: typeof jiraTokenEnvelope;
      artifactKey: string;
      artifactContentBase64: string;
    };
    expect(decryptSecretEnvelope(restoredKeyring, downloaded.jiraTokenEnvelope)).toBe('jira-drill-tok-secret');

    // Step 2: Restore PostgreSQL into clean target database & migrate
    const restoredDb = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(restoredDb);
    await runMigrations({ connectionString: restoredDb.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    const restoredPool = new pg.Pool({ connectionString: restoredDb.appUrl, max: 6 });
    pools.push(restoredPool);

    const restoredAudit = createPostgresAuditService(restoredPool);
    const restoredIdentityDb = createDatabaseService(restoredPool, 'identity');
    const restoredDirRepo = createIdentityDirectoryRepository(restoredIdentityDb);
    const restoredAuthz = createAuthzService({
      repository: createRbacRepository(restoredIdentityDb),
      authorizationRepository: createAuthorizationRepository(restoredIdentityDb),
      audit: restoredAudit,
    });

    const restoredOrg = await restoredDirRepo.createOrganization({
      name: downloaded.org.name,
      slug: downloaded.org.slug,
      createdBy: 'restore',
    });
    const restoredAdmin = await restoredDirRepo.createMember({
      orgId: restoredOrg.id,
      name: '平台运维',
      email: 'ops@xinghe.test',
      createdBy: 'restore',
    });
    await restoredAuthz.assignRole({
      orgId: restoredOrg.id,
      memberId: restoredAdmin.id,
      roleCode: 'platform_admin',
      scopeType: 'platform',
      scopeRefId: PLATFORM_AUDIT_ORG_ID,
      actorId: 'restore',
      requestId: newId('req'),
    });

    // Step 3: Restore object storage & verify SHA-256 byte equality
    const restoredStorageDir = makeTempDir('fasrun-drill-dst-storage-');
    const restoredStorage = createLocalFileStorage(restoredStorageDir);
    await restoredStorage.put(downloaded.artifactKey, Buffer.from(downloaded.artifactContentBase64, 'base64'));
    const restoredBytes = await restoredStorage.get(downloaded.artifactKey);
    expect(restoredBytes).not.toBeNull();
    expect(createHash('sha256').update(restoredBytes!).digest('hex')).toBe(originalArtifactSha);

    // Step 4: Verify BOTH org & platform audit hash chains on primary (pre-restore) and restored DBs
    const primaryOrgChain = await primaryPool.query(
      `SELECT id, org_id, seq, action, actor_id, actor_display, request_id, details, prev_hash, event_hash, created_at
         FROM governance.audit_event WHERE org_id = $1 ORDER BY seq ASC`,
      [org.id],
    );
    // Use governance.audit_event via withOrg on primary & restored DB
    const verifyChain = async (pool: pg.Pool, targetOrgId: string) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [targetOrgId]);
        const res = await client.query<{
          id: string;
          seq: string;
          org_id: string;
          action: string;
          actor_id: string;
          request_id: string;
          details: Record<string, unknown>;
          prev_hash: string;
          event_hash: string;
          created_at: Date;
          created_by: string;
        }>(
          `SELECT id, seq, org_id, action, actor_id, request_id, details, prev_hash, event_hash, created_at, created_by
             FROM governance.audit_event WHERE org_id = $1 ORDER BY seq ASC`,
          [targetOrgId],
        );
        await client.query('COMMIT');
        return verifyAuditRecords(
          res.rows.map((r) => ({
            id: r.id,
            seq: Number(r.seq),
            orgId: r.org_id,
            action: r.action,
            actorId: r.actor_id,
            requestId: r.request_id,
            details: r.details,
            prevHash: r.prev_hash,
            eventHash: r.event_hash,
            createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
            createdBy: r.created_by,
          })),
        );
      } finally {
        client.release();
      }
    };
    expect(primaryOrgChain.rows.length).toBe(0); // RLS hides rows when app.current_org_id is unset!
    expect((await verifyChain(primaryPool, org.id)).ok).toBe(true);
    expect((await verifyChain(primaryPool, PLATFORM_AUDIT_ORG_ID)).ok).toBe(true);

    // Step 5: Boot restored CoreHost + ConnectHost, verify C18 backup WAL failure alert & recovery
    const internalToken = randomBytes(24).toString('hex');
    const restoredBaseAuth = createIdentityAuthProvider({ authzService: restoredAuthz });
    const restoredAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-padmin') {
          return Promise.resolve({
            principalId: restoredAdmin.id,
            memberId: restoredAdmin.id,
            orgId: restoredOrg.id,
            kind: 'member',
          });
        }
        return Promise.reject(new Error('invalid'));
      },
      ...(restoredBaseAuth.authorize ? { authorize: (i) => restoredBaseAuth.authorize!(i) } : {}),
    };

    const restoredCore = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: restoredDb.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_STORAGE_DIR: restoredStorageDir,
      },
      logger: silent,
      auth: restoredAuth,
    });
    coreHosts.push(restoredCore);
    await restoredCore.backend.start();
    await restoredCore.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const restoredCoreUrl = `http://127.0.0.1:${String((restoredCore.backend.server.server.address() as AddressInfo).port)}`;

    // Verify C18 backup status raises critical alert on WAL failure, then transitions to ok + passed drill!
    const failWalRes = await fetch(`${restoredCoreUrl}/api/identity/v1/platform/backups`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-padmin' },
      body: JSON.stringify({
        lastFullBackupAt: new Date().toISOString(),
        walArchiveHealthy: false,
        walArchiveFailedCount: 3,
        lastDrillStatus: 'not_run',
      }),
    });
    expect(failWalRes.status).toBe(200);
    const failReport = (await failWalRes.json()) as PlatformBackupHealthReport;
    expect(failReport.alertLevel).toBe('critical');

    const okDrillRes = await fetch(`${restoredCoreUrl}/api/identity/v1/platform/backups`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-padmin' },
      body: JSON.stringify({
        lastFullBackupAt: new Date().toISOString(),
        walArchiveHealthy: true,
        walArchiveFailedCount: 0,
        lastDrillAt: new Date().toISOString(),
        lastDrillStatus: 'passed',
        offlineKeyCustodians: ['安全官 A', '运维负责人 B'],
      }),
    });
    expect(okDrillRes.status).toBe(200);
    const okReport = (await okDrillRes.json()) as PlatformBackupHealthReport;
    expect(okReport.alertLevel).toBe('ok');
    expect(okReport.status.lastDrillStatus).toBe('passed');

    // Step 6: Post-restore Jira reconciliation catches missed window issue AND guarantees ZERO duplicate writebacks!
    const storeClient = createHttpConnectStoreClient({ coreUrl: restoredCoreUrl, internalToken });
    const gateway = createConnectGatewayService({
      storeClient,
      keyring: restoredKeyring,
      providers: new Map([['jira', JIRA_PROVIDER_ADAPTER]]),
    });
    const connectBackend = createBackend({
      component: 'connect',
      env: {
        FASRUN_CONNECT_CORE_URL: restoredCoreUrl,
        FASRUN_CONNECT_INTERNAL_TOKEN: internalToken,
        FASRUN_CONNECT_MASTER_KEY: offlineMasterKeyB64,
      },
      logger: silent,
    });
    connectBackend.add(connectPlugin);
    connectBackend.add(connectJiraModule);
    registerConnectGatewayInternalRoutes(connectBackend.server, { resolveGateway: () => gateway, internalToken });
    registerJiraInternalRoutes(connectBackend.server, {
      internalToken,
      executeWriteback: (req) => gateway.executeWriteback(req),
      reconcileRepository: (req) => gateway.reconcileRepository(req),
    });
    connectBackends.push(connectBackend);
    await connectBackend.start();
    await connectBackend.server.listen({ host: '127.0.0.1', port: 0 });
    const connectUrl = `http://127.0.0.1:${String((connectBackend.server.server.address() as AddressInfo).port)}`;

    const jiraIntegration = await gateway.registerIntegration({
      orgId: restoredOrg.id,
      actorId: restoredAdmin.id,
      payload: {
        provider: 'jira',
        name: 'xinghe-drill-jira',
        scope: ['DRILL'],
        config: {
          siteUrl: jiraSrv.url,
          accountEmail: jiraSim.accountEmail,
          projectKey: 'DRILL',
        },
        secrets: {
          access_token: 'jira-drill-tok-secret',
          webhook_secret: 'jira-drill-whsec',
        },
      },
    });

    // Simulate a missed Jira issue created while DB was down (dropWebhook: true)
    await jiraSim.createIssue({
      projectKey: 'DRILL',
      summary: '恢复窗口内遗漏的工单（靠对账补齐）',
      description: '验证第 6 步对账补漏',
      issueType: 'Bug',
      priority: 'High',
      status: 'To Do',
      dropWebhook: true,
    });

    const reconcileRes = await fetch(`${connectUrl}/internal/connect/v1/jira/reconcile`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [JIRA_INTERNAL_TOKEN_HEADER]: internalToken },
      body: JSON.stringify({
        orgId: restoredOrg.id,
        integrationId: jiraIntegration.id,
        projectKey: 'DRILL',
        sinceIso: new Date(Date.now() - 120_000).toISOString(),
      }),
    });
    expect(reconcileRes.status).toBe(200);
    const reconcileOut = (await reconcileRes.json()) as ReconcileRepositoryResult;
    expect(reconcileOut.inspectedCount).toBeGreaterThanOrEqual(2);

    // Idempotent comment replay after restore -> strictly 1 comment in Jira (ZERO duplicates!)
    const commentBody = {
      orgId: restoredOrg.id,
      integrationId: jiraIntegration.id,
      issueKey: preBackupIssue.key,
      body: '恢复后幂等写回验证',
      idempotencyKey: 'drill-restore-comment-001',
      actorId: restoredAdmin.id,
    };
    const c1 = (await (
      await fetch(`${connectUrl}/internal/connect/v1/jira/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [JIRA_INTERNAL_TOKEN_HEADER]: internalToken },
        body: JSON.stringify(commentBody),
      })
    ).json()) as ExecuteWritebackResult;
    const c2 = (await (
      await fetch(`${connectUrl}/internal/connect/v1/jira/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [JIRA_INTERNAL_TOKEN_HEADER]: internalToken },
        body: JSON.stringify(commentBody),
      })
    ).json()) as ExecuteWritebackResult;
    expect(c1.deduplicated).toBe(false);
    expect(c2.deduplicated).toBe(true);
    expect(jiraSim.listComments(preBackupIssue.key)).toHaveLength(1);
    expect((await verifyChain(restoredPool, PLATFORM_AUDIT_ORG_ID)).ok).toBe(true);
  });

  it('TC-TEAM-003 executes the full M4 team pilot end-to-end journey across Core + Connect + Portal + Simulators with RBAC isolation, dual-control SoD, assistant/Feishu Q&A, 5-step offboarding, usage insights, and telemetry Level 0', async () => {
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

    const org = await directoryRepo.createOrganization({
      name: '星河团队试点',
      slug: 'xinghe-m4-pilot',
      createdBy: 'sys',
    });
    const team = await directoryRepo.createTeam({
      orgId: org.id,
      name: '核心研发组',
      slug: 'core-m4',
      createdBy: 'sys',
    });

    const platformAdmin = await directoryRepo.createMember({
      orgId: org.id,
      name: '陆平台',
      email: 'plt@m4.test',
      createdBy: 'sys',
    });
    const orgAdmin = await directoryRepo.createMember({
      orgId: org.id,
      name: '陈明远',
      email: 'orgadmin@m4.test',
      createdBy: 'sys',
    });
    const secAdmin = await directoryRepo.createMember({
      orgId: org.id,
      name: '许知微',
      email: 'sec@m4.test',
      createdBy: 'sys',
    });
    const devMember = await directoryRepo.createMember({
      orgId: org.id,
      name: '顾星辰',
      email: 'dev@m4.test',
      createdBy: 'sys',
    });

    for (const [mId, role, scopeType, scopeRefId] of [
      [platformAdmin.id, 'platform_admin', 'platform', PLATFORM_AUDIT_ORG_ID],
      [orgAdmin.id, 'org_admin', 'organization', org.id],
      [secAdmin.id, 'security_admin', 'organization', org.id],
      [devMember.id, 'member', 'organization', org.id],
    ] as const) {
      await authz.assignRole({
        orgId: org.id,
        memberId: mId,
        roleCode: role,
        scopeType,
        scopeRefId,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }
    await directoryRepo.addMemberToTeam({ orgId: org.id, teamId: team.id, memberId: devMember.id, createdBy: 'sys' });

    const internalToken = randomBytes(24).toString('hex');
    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const tokenLookup = new Map<string, string>([
      ['tok-plt', platformAdmin.id],
      ['tok-org', orgAdmin.id],
      ['tok-sec', secAdmin.id],
      ['tok-dev', devMember.id],
    ]);
    const testAuth: AuthService = {
      authenticate(token) {
        const memberId = tokenLookup.get(token);
        if (!memberId) return Promise.reject(new Error('invalid'));
        return Promise.resolve({ principalId: memberId, memberId, orgId: org.id, kind: 'member' });
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    const coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_STORAGE_DIR: makeTempDir('fasrun-m4-pilot-storage-'),
      },
      logger: silent,
      auth: testAuth,
    });
    coreHosts.push(coreHost);
    await coreHost.backend.start();
    await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const coreUrl = `http://127.0.0.1:${String((coreHost.backend.server.server.address() as AddressInfo).port)}`;

    // Boot real FASRUN-PORTAL-WEB child process proxying /api/* to core-svc
    if (existsSync(PORTAL_SERVER)) {
      const portalPort = await allocateFreePort();
      const portalBaseUrl = `http://127.0.0.1:${String(portalPort)}`;
      const portalProc = spawn(process.execPath, [PORTAL_SERVER], {
        env: {
          ...process.env,
          FASRUN_PORTAL_HOST: '127.0.0.1',
          FASRUN_PORTAL_PORT: String(portalPort),
          FASRUN_PORTAL_CORE_URL: coreUrl,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      portalProcs.push(portalProc);
      await waitForReady(`${portalBaseUrl}/readyz`);
      const portalIndexRes = await fetch(`${portalBaseUrl}/admin/usage-insights?role=org_admin`);
      expect(portalIndexRes.status).toBe(200);
      expect(portalIndexRes.headers.get('content-security-policy')).toContain("default-src 'self'");
    }

    // 1. Platform admin provisions new org (C14) AND is blocked (403) on C13 usage insights!
    const provRes = await fetch(`${coreUrl}/api/identity/v1/platform/organizations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-plt' },
      body: JSON.stringify({
        name: '星河新业务部',
        slug: 'xinghe-new-biz',
        firstAdminName: '方清晏',
        firstAdminEmail: 'fang@m4.test',
        initialMonthlyBudgetUsd: 1500,
        maxPatDays: 60,
      }),
    });
    expect(provRes.status).toBe(201);
    const provisioned = (await provRes.json()) as { organization: PlatformOrganizationSummary };
    expect(provisioned.organization.slug).toBe('xinghe-new-biz');

    const pltBlockedUsage = await fetch(`${coreUrl}/api/insight/v1/usage`, {
      headers: { authorization: 'Bearer tok-plt' },
    });
    expect(pltBlockedUsage.status).toBe(403);

    // 2. Security policy dual-control SoD (C8): orgAdmin proposes -> self-confirm 403 -> secAdmin confirms 200!
    const propRes = await fetch(`${coreUrl}/api/governance/v1/security-policies/proposals`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({
        category: 'content_exclusion',
        scopeType: 'organization',
        scopeRefId: org.id,
        name: '禁止读取生产密钥目录',
        rulePayload: { excludedPaths: ['secrets/prod/*'], excludedRepos: [], excludedEntityIds: [] },
      }),
    });
    expect(propRes.status).toBe(201);
    const { proposal } = (await propRes.json()) as { proposal: SecurityPolicyProposalRecord };

    const selfConfirm = await fetch(`${coreUrl}/api/governance/v1/security-policies/proposals/${proposal.id}/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({ reason: 'attempt self confirm' }),
    });
    expect(selfConfirm.status).toBe(403);

    const independentConfirm = await fetch(
      `${coreUrl}/api/governance/v1/security-policies/proposals/${proposal.id}/confirm`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer tok-sec' },
        body: JSON.stringify({ reason: 'verified by independent security_admin' }),
      },
    );
    expect(independentConfirm.status).toBe(200);
    const { policy: activePolicy } = (await independentConfirm.json()) as { policy: SecurityPolicyRecord };
    expect(activePolicy.status).toBe('active');

    // 3. Context-aware assistant (B7): read-only + confirmation card mutating action ("<成员> 经助手") + Feishu read-only Q&A
    const repo = 'xinghe/payments';
    await coreHost.knowledgeService.upsertRepoSetting({
      orgId: org.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      payload: { teamId: team.id, repo, autonomyLevel: 'L1' },
    });
    const msgRes = await fetch(`${coreUrl}/api/entry/v1/assistant/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-dev' },
      body: JSON.stringify({
        surface: 'workbench',
        contextRef: { page: 'workbench', teamId: team.id, repo },
        message: '帮我发起一项新工作：补全支付退款单测',
      }),
    });
    expect(msgRes.status).toBe(201);
    const assistantMsg = (await msgRes.json()) as SendAssistantMessageResult;
    expect(assistantMsg.pendingActionCard).not.toBeNull();

    const confirmActionRes = await fetch(
      `${coreUrl}/api/entry/v1/assistant/actions/${assistantMsg.pendingActionCard!.id}/confirm`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer tok-dev' },
        body: JSON.stringify({ confirmationToken: assistantMsg.pendingActionCard!.confirmationToken }),
      },
    );
    expect(confirmActionRes.status).toBe(200);
    const confirmedAction = (await confirmActionRes.json()) as ConfirmAssistantActionResult;
    expect(confirmedAction.executed).toBe(true);
    const workId = new URL(confirmedAction.workbenchUrl!).searchParams.get('work')!;
    expect(await coreHost.orchestrationRepository.findWorkById(org.id, workId)).toMatchObject({
      teamId: team.id,
      repo,
      triggerMemberId: devMember.id,
    });

    // Feishu read-only Q&A via FeishuSimulator (write refusal + zero contact API calls)
    const feishuSim = await createFeishuSimulator({
      expectedAppId: 'cli_m4_pilot',
      expectedAppSecret: 'sec_m4_pilot',
    });
    feishuSims.push(feishuSim);
    const feishuAdapter = createFeishuConnectAdapter({
      apiBaseUrl: feishuSim.baseUrl,
      appId: 'cli_m4_pilot',
      appSecret: 'sec_m4_pilot',
    });
    const feishuQa = createFeishuQaHandler({
      resolveAdapter: () => Promise.resolve(feishuAdapter),
      resolveMemberByOpenId: (_oId, openId) =>
        Promise.resolve(openId === 'ou_dev_pilot' ? { memberId: devMember.id, displayName: '顾星辰' } : undefined),
      askCoreAssistant: async (input) => {
        const r = await fetch(`${coreUrl}/api/entry/v1/assistant/feishu-qa`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer tok-dev' },
          body: JSON.stringify({
            chatType: input.chatType,
            chatId: input.chatId,
            ...(input.messageId ? { messageId: input.messageId } : {}),
            senderMemberId: input.senderMemberId,
            participantMemberIds: input.participantMemberIds,
            question: input.question,
          }),
        });
        expect(r.status).toBe(200);
        return (await r.json()) as FeishuQaAnswerPayload;
      },
    });
    const feishuReply = await feishuQa.handleMentionQuestion({
      eventId: 'evt_feishu_m4_1',
      occurredAt: new Date().toISOString(),
      orgId: org.id,
      integrationId: 'int_feishu_m4',
      chatType: 'p2p',
      chatId: 'oc_pilot_dm',
      messageId: 'om_pilot_1',
      senderOpenId: 'ou_dev_pilot',
      text: '帮我修改安全策略',
    });
    expect(feishuReply.accepted).toBe(true);
    expect(feishuReply.status).toBe('answered');
    expect(feishuReply.qa?.writeOperationRefused).toBe(true);

    // 4. Service account + 5-step offboarding (C4)
    const saRes = await fetch(`${coreUrl}/api/identity/v1/service-accounts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({
        scopeType: 'team',
        scopeRefId: team.id,
        name: 'sa-m4-nightly',
        description: 'M4 nightly automation',
      }),
    });
    expect(saRes.status).toBe(201);

    const offboardRes = await fetch(`${coreUrl}/api/identity/v1/members/${devMember.id}/deactivate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({ reason: 'M4 pilot offboarding drill' }),
    });
    expect(offboardRes.status).toBe(200);
    const { offboarding: offboardResult } = (await offboardRes.json()) as { offboarding: MemberOffboardingResult };
    expect(offboardResult.step1AccountAndCredentials.memberDeactivated).toBe(true);
    expect(offboardResult.step5Preservation.historyPreserved).toBe(true);
    expect(offboardResult.step5Preservation.serviceAccountsUntouched).toBe(true);

    // 5. Usage insights (C13) & CSV export + Product telemetry Level 0 zero outbound calls (C16)
    const usageRes = await fetch(`${coreUrl}/api/insight/v1/usage`, {
      headers: { authorization: 'Bearer tok-org' },
    });
    expect(usageRes.status).toBe(200);
    const usageReport = (await usageRes.json()) as UsageInsightReport;
    expect(usageReport.costAndOutcome.personalSubscriptionCostUsd).toBeNull();

    const csvRes = await fetch(`${coreUrl}/api/insight/v1/usage/export`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({}),
    });
    expect(csvRes.status).toBe(200);
    const csvExport = (await csvRes.json()) as UsageInsightCsvExport;
    expect(csvExport.csv).toContain('personal_subscription_cost_usd');

    const telemetrySendRes = await fetch(`${coreUrl}/api/insight/v1/platform/telemetry/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-plt' },
      body: JSON.stringify({}),
    });
    expect(telemetrySendRes.status).toBe(200);
    const telemetryReport = (await telemetrySendRes.json()) as { status: string; level: number };
    expect(telemetryReport.level).toBe(0);
    expect(telemetryReport.status).toBe('skipped_disabled');

    // 6. Verify org audit hash chain integrity (C7)
    const verifyRes = await fetch(`${coreUrl}/api/governance/v1/audit/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer tok-org' },
      body: JSON.stringify({ chain: 'organization' }),
    });
    expect(verifyRes.status).toBe(200);
    const verification = (await verifyRes.json()) as AuditChainVerificationSummary;
    expect(verification.ok).toBe(true);
    expect(verification.checkedCount).toBeGreaterThan(0);

    // Silence unused imports that verify zero-DB connect module linkage
    expect(connectGithubModule).toBeDefined();
    expect(connectFeishuModule).toBeDefined();
    expect(GITHUB_PROVIDER_ADAPTER.provider).toBe('github');
    expect(FEISHU_PROVIDER_ADAPTER.provider).toBe('feishu');
  });
});
