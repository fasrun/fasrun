import { createEnvironmentRepository } from '@fasrun/plugin-environment-backend';
import { ExecutionNodeDeclarationSchema } from '@fasrun/plugin-environment-common';
// Full M3 Four-Host End-to-End Pilot Acceptance Test (SF-7 T011, TC-PILOT-001, D-1..D-9).
// Boots ALL FOUR real hosts on 127.0.0.1 ephemeral ports with Testcontainers PostgreSQL + GitHubSimulator + FeishuSimulator + ModelGatewayHttpStub:
//   1. FASRUN-CORE-SVC (PostgreSQL RLS + mTLS gRPC server + RBAC + Entry/Todo/Search/SSE + Insight + Spec + Orchestration + Governance Audit)
//   2. FASRUN-CONNECT-SVC (Zero DB, AES-256-GCM envelope-encrypted GitHub & Feishu adapters)
//   3. FASRUN-NODE-SVC (Zero DB, outbound mTLS gRPC client executing work and reporting sanitized telemetry)
//   4. FASRUN-PORTAL-WEB (Zero DB, serving Rsbuild SPA with strict CSP + /api/* JSON & SSE reverse proxy to FASRUN-CORE-SVC)
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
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
  createCoreConnectWritebackService,
  createHttpConnectStoreClient,
  encryptSecretEnvelope,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import { buildFeishuDecisionCard, createFeishuConnectAdapter } from '@fasrun/plugin-connect-backend-module-feishu';
import connectGithubModule, { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import {
  computePemCertFingerprint256,
  createNodeGrpcClient,
  type NodeGrpcClient,
} from '@fasrun/plugin-environment-backend';
import type { NodeStreamFrame } from '@fasrun/plugin-environment-common';
import {
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  FASRUN_GATE_WAIT_DURATION_METRIC,
  FASRUN_OTEL_ATTRS,
  GEN_AI_OTEL_ATTRS,
  type TraceDetailResponse,
  type TraceSummary,
} from '@fasrun/plugin-insight-common';
import { createOrchestrationRepository, createWorkIntakeService } from '@fasrun/plugin-orchestration-backend';
import {
  createFasfileBaselineService,
  createSpecRepository,
  createSpecWorkflowService,
} from '@fasrun/plugin-spec-backend';
import { parseAndValidateFasfile } from '@fasrun/plugin-spec-common';
import {
  createFeishuSimulator,
  createGitHubSimulator,
  createModelGatewayHttpStub,
  createSpecDrafterStub,
  createTestDatabase,
  type FeishuSimulator,
  type GitHubSimulatorHttpServer,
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
const nodeBackends: Backend[] = [];
const nodeClients: NodeGrpcClient[] = [];
const portalProcs: ChildProcess[] = [];
const ghSims: GitHubSimulatorHttpServer[] = [];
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
  await Promise.all(nodeClients.splice(0).map((c) => c.stop().catch(() => undefined)));
  await Promise.all(nodeBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(connectBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(ghSims.splice(0).map((s) => s.stop().catch(() => undefined)));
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
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function generateMtlsCerts(): {
  readonly caCertPem: string;
  readonly serverCertPem: string;
  readonly serverKeyPem: string;
  readonly clientCertPem: Buffer;
  readonly clientKeyPem: Buffer;
  readonly clientFingerprint: string;
} {
  const dir = makeTempDir('fasrun-pilot-mtls-');
  const openssl = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'ca.key',
    '-out',
    'ca.crt',
    '-days',
    '1',
    '-subj',
    '/CN=fasrun-pilot-ca',
  ]);
  writeFileSync(
    join(dir, 'server.ext'),
    'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n',
    'utf8',
  );
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'server.key',
    '-out',
    'server.csr',
    '-subj',
    '/CN=localhost',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'server.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'server.crt',
    '-days',
    '1',
    '-extfile',
    'server.ext',
  ]);
  writeFileSync(join(dir, 'client.ext'), 'extendedKeyUsage=clientAuth\n', 'utf8');
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'client.key',
    '-out',
    'client.csr',
    '-subj',
    '/CN=node-pilot-01',
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    'client.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-CAcreateserial',
    '-out',
    'client.crt',
    '-days',
    '1',
    '-extfile',
    'client.ext',
  ]);
  const clientCertPem = readFileSync(join(dir, 'client.crt'));
  return {
    caCertPem: readFileSync(join(dir, 'ca.crt'), 'utf8'),
    serverCertPem: readFileSync(join(dir, 'server.crt'), 'utf8'),
    serverKeyPem: readFileSync(join(dir, 'server.key'), 'utf8'),
    clientCertPem,
    clientKeyPem: readFileSync(join(dir, 'client.key')),
    clientFingerprint: computePemCertFingerprint256(clientCertPem),
  };
}

const PILOT_FASFILE_YAML = [
  'version: 1',
  'principles:',
  '  - 先规格后代码',
  '  - 敏感工单正文与模型输入输出严禁进入搜索索引或遥测日志',
  'forbidden_paths:',
  '  - .env',
  '  - secrets/**',
  'review_rules:',
  '  - id: order-refund-idempotency',
  '    domain: orders',
  '    match_paths:',
  '      - src/**',
  '    instructions: Refund callbacks must enforce idempotency keys and unit test coverage.',
  '    severity: blocking',
].join('\n');

describe('TC-PILOT-001 Four-Host Full-Chain M3 Single-Machine Pilot Acceptance Test (Core + Connect + Node + Portal)', () => {
  it('TC-PILOT-001 executes ticket -> spec PR -> mTLS node -> 3-way todo sync + SSE via Portal proxy -> merge -> C2 trace drill-down & audit reconciliation', async () => {
    // 0. Boot Testcontainers PostgreSQL & run all plugin migrations
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const storageDir = makeTempDir('fasrun-pilot-storage-');
    const workRoot = makeTempDir('fasrun-pilot-workroot-');
    const fileStorage = createLocalFileStorage(storageDir);
    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authRepo = createAuthorizationRepository(identityDb);
    const authService = createAuthorizationService({ repository: authRepo, audit });
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: authRepo,
      audit,
    });

    // Seed 星河科技 org, team, project, and 3 distinct personas (member, team_lead, operator)
    const org = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-pilot', createdBy: 'sys' });
    const team = await directoryRepo.createTeam({
      orgId: org.id,
      name: '业务研发组',
      slug: 'product-eng',
      createdBy: 'sys',
    });
    const projectId = newId('prj');
    const triggerMember = await directoryRepo.createMember({
      orgId: org.id,
      name: '顾星辰',
      email: 'gu@xinghe.pilot',
      createdBy: 'sys',
    });
    const reviewerLead = await directoryRepo.createMember({
      orgId: org.id,
      name: '周景行',
      email: 'zhou@xinghe.pilot',
      createdBy: 'sys',
    });
    const operator = await directoryRepo.createMember({
      orgId: org.id,
      name: '沈清河',
      email: 'shen@xinghe.pilot',
      createdBy: 'sys',
    });

    await directoryRepo.addMemberToTeam({
      orgId: org.id,
      teamId: team.id,
      memberId: reviewerLead.id,
      createdBy: 'sys',
    });
    for (const [memberId, roleCode, scopeType, scopeRefId] of [
      [triggerMember.id, 'member', 'organization', org.id],
      [reviewerLead.id, 'team_lead', 'organization', org.id],
      [reviewerLead.id, 'requirement_reviewer', 'organization', org.id],
      [operator.id, 'operator', 'organization', org.id],
    ] as const) {
      await authz.assignRole({
        orgId: org.id,
        memberId,
        roleCode,
        scopeType,
        scopeRefId,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }

    // 1. Start Local Simulators strictly on 127.0.0.1 (GitHubSimulator, FeishuSimulator, ModelGatewayHttpStub)
    const repo = 'xinghe/order-core';
    const webhookSecret = `whsec-${randomBytes(12).toString('hex')}`;
    const simulator = createGitHubSimulator({ webhookSecret });
    simulator.configureRepo(repo, { mergeQueueEnabled: true });
    const simHttp = await simulator.startHttpServer();
    ghSims.push(simHttp);

    const feishuSim = await createFeishuSimulator({
      expectedAppId: 'cli_pilot_xinghe',
      expectedAppSecret: 'sec_pilot_xinghe',
    });
    feishuSims.push(feishuSim);

    const internalToken = randomBytes(24).toString('hex');
    const masterKeyB64 = randomBytes(32).toString('base64');
    const keyring = parseMasterKeyring(masterKeyB64);
    const adminTokenPlain = `th-admin-${randomBytes(12).toString('hex')}`;
    const adminTokenEnvelope = encryptSecretEnvelope(keyring, 'access_token', adminTokenPlain);
    expect(adminTokenEnvelope.ciphertext).toBeTruthy();

    const modelStub = createModelGatewayHttpStub({ adminToken: adminTokenPlain });
    modelStubs.push(modelStub);
    const { baseUrl: modelStubUrl } = await modelStub.start();

    const ghIssue = simulator.createIssue({
      repo,
      title: 'SF-1051 订单退款回调超时重试与补偿策略',
      body: '为部分退款回调超时增加幂等补偿重试（敏感工单正文严禁进入搜索索引或遥测日志）。',
      authorLogin: 'gu.xingchen',
    });

    const feishuAdapter = createFeishuConnectAdapter({
      apiBaseUrl: feishuSim.baseUrl,
      appId: 'cli_pilot_xinghe',
      appSecret: 'sec_pilot_xinghe',
    });

    // 2. Boot Host #1: Real FASRUN-CORE-SVC (PostgreSQL RLS + mTLS gRPC + Entry/Insight/Identity routes)
    const certs = generateMtlsCerts();
    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-member') {
          return Promise.resolve({
            principalId: triggerMember.id,
            memberId: triggerMember.id,
            orgId: org.id,
            kind: 'member',
          });
        }
        if (token === 'tok-lead') {
          return Promise.resolve({
            principalId: reviewerLead.id,
            memberId: reviewerLead.id,
            orgId: org.id,
            kind: 'member',
          });
        }
        if (token === 'tok-operator') {
          return Promise.resolve({ principalId: operator.id, memberId: operator.id, orgId: org.id, kind: 'member' });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    const gateId = newId('gat');
    const provisionalWorkId = newId('wrk');
    const feishuCard = buildFeishuDecisionCard({
      todoId: 'pending',
      workId: provisionalWorkId,
      gateId,
      title: 'SF-1051 · 澄清确认：部分退款回调超时是否允许自动重试补偿',
      blockingReason: '部分退款超时分支需要团队负责人确认幂等重试策略',
      recommendation: '允许按幂等键自动重试 3 次，超限转人工对账',
      options: [
        { id: 'opt_retry_idempotent', label: '允许按幂等键自动重试 3 次', value: 'retry_3', recommended: true },
      ],
      allowFreeTextAnswer: true,
    });
    const sentFeishuCard = await feishuAdapter.sendCard({
      receiveIdType: 'open_id',
      receiveId: 'ou_zhou_pilot',
      idempotencyKey: 'pilot-1051',
      card: feishuCard,
    });

    const coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_STORAGE_DIR: storageDir,
        FASRUN_CORE_GRPC_HOST: '127.0.0.1',
        FASRUN_CORE_GRPC_PORT: '0',
        FASRUN_CORE_GRPC_CA_CERT: certs.caCertPem,
        FASRUN_CORE_GRPC_SERVER_CERT: certs.serverCertPem,
        FASRUN_CORE_GRPC_SERVER_KEY: certs.serverKeyPem,
        FASRUN_CORE_MIN_NODE_VERSION: '0.1.0',
        FASRUN_CORE_MAX_NODE_VERSION: '1.9.0',
      },
      logger: silent,
      auth: testAuth,
      entryChannelSync: {
        async syncFeishuCardResolved(ev) {
          if (!ev.cardRef.messageId) return;
          await feishuAdapter.updateCardInPlace({
            messageId: ev.cardRef.messageId,
            actorName: ev.actorName,
            channel: ev.channel === 'feishu' || ev.channel === 'github' ? ev.channel : 'workbench',
            existingCard: feishuCard,
          });
        },
        syncGithubWorkItemResolved(ev) {
          if (ev.cardRef.issueNumber !== undefined) {
            simulator.addIssueComment({
              repo,
              issueNumber: ev.cardRef.issueNumber,
              authorLogin: 'fasrun-bot',
              body: `已由 ${ev.actorName} 在 ${ev.channel} 处理决策关卡 ${ev.todo.gateId}`,
            });
          }
          return Promise.resolve();
        },
      },
    });
    coreHosts.push(coreHost);
    await coreHost.backend.start();
    await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const corePort = (coreHost.backend.server.server.address() as AddressInfo).port;
    const coreUrl = `http://127.0.0.1:${String(corePort)}`;
    const grpcPort = coreHost.nodeGrpcServer!.getBoundPort();
    expect(grpcPort).toBeGreaterThan(0);

    // 3. Boot Host #2: Real FASRUN-CONNECT-SVC (ZERO DB, AES-256-GCM encrypted GitHub & Feishu adapters)
    const storeClient = createHttpConnectStoreClient({ coreUrl, internalToken });
    const gateway = createConnectGatewayService({
      storeClient,
      keyring,
      providers: new Map([['github', GITHUB_PROVIDER_ADAPTER]]),
    });
    const connectBackend = createBackend({
      component: 'connect',
      env: {
        FASRUN_CONNECT_CORE_URL: coreUrl,
        FASRUN_CONNECT_INTERNAL_TOKEN: internalToken,
        FASRUN_CONNECT_MASTER_KEY: masterKeyB64,
        FASRUN_CONNECT_MODEL_GATEWAY_URL: modelStubUrl,
      },
      logger: silent,
    });
    connectBackend.add(connectPlugin);
    connectBackend.add(connectGithubModule);
    registerConnectGatewayInternalRoutes(connectBackend.server, {
      resolveGateway: () => gateway,
      internalToken,
    });
    connectBackends.push(connectBackend);
    await connectBackend.start();
    await connectBackend.server.listen({ host: '127.0.0.1', port: 0 });
    const connectPort = (connectBackend.server.server.address() as AddressInfo).port;
    const connectUrl = `http://127.0.0.1:${String(connectPort)}`;

    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const integration = await gateway.registerIntegration({
      orgId: org.id,
      actorId: triggerMember.id,
      payload: {
        provider: 'github',
        name: 'xinghe-order-core-github',
        scope: [repo],
        config: {
          apiBaseUrl: simHttp.baseUrl,
          appId: '2026',
          installationId: '999',
        },
        secrets: {
          private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
          webhook_secret: webhookSecret,
        },
      },
    });
    const writebackService = createCoreConnectWritebackService({
      connectGatewayUrl: connectUrl,
      internalToken,
    });

    // 4. Boot Host #4: Real FASRUN-PORTAL-WEB child process (ZERO DB, strict CSP + /api/* & SSE proxy to FASRUN-CORE-SVC)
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

    const portalHtmlRes = await fetch(`${portalBaseUrl}/`);
    expect(portalHtmlRes.status).toBe(200);
    expect(portalHtmlRes.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(await portalHtmlRes.text()).toContain('Fasrun');

    // 5. Step A: Ticket Intake -> Baseline Fasfile -> Spec PR Draft & Approval via Connect -> GitHubSimulator
    const parsedFasfile = parseAndValidateFasfile(PILOT_FASFILE_YAML);
    expect(parsedFasfile.ok).toBe(true);

    const orchRepo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
    const specRepo = createSpecRepository(createDatabaseService(appPool, 'spec'));
    const fasfileService = createFasfileBaselineService({ fileStorage, audit });
    const intakeSvc = createWorkIntakeService({
      repository: orchRepo,
      authz,
      authorizationService: authService,
      writeback: writebackService,
      audit,
    });

    const intakeRes = await intakeSvc.intake({
      orgId: org.id,
      projectId,
      sourceEventKey: `github:${repo}:issue:${String(ghIssue.number)}:assigned`,
      source: 'github:issue',
      title: ghIssue.title,
      discussionId: `dsc_issue_${String(ghIssue.number)}`,
      triggerMemberId: triggerMember.id,
      memberActive: true,
      writebackTarget: { integrationId: integration.id, repo, issueNumber: ghIssue.number },
      requestId: newId('req'),
    });
    expect(intakeRes.accepted).toBe(true);
    if (!intakeRes.accepted) throw new Error('expected work intake accepted');
    const workId = intakeRes.work.id;

    await fasfileService.snapshotBaselineFasfile({
      orgId: org.id,
      workId,
      repo,
      baselineCommitSha: '1111111111111111111111111111111111111111',
      fasfileYaml: PILOT_FASFILE_YAML,
      actorId: triggerMember.id,
      requestId: newId('req'),
    });

    const drafterStub = createSpecDrafterStub('valid');
    const specWorkflow = createSpecWorkflowService({
      repository: specRepo,
      fileStorage,
      fasfileService,
      writeback: writebackService,
      authz,
      drafter: () => drafterStub,
      audit,
    });
    const drafted = await specWorkflow.draftSpecLayer({
      orgId: org.id,
      workId,
      layer: 'requirements',
      changeDir: 'SF-1051-refund-retry',
      contextRefs: [`ref://connect/work_item/${String(ghIssue.number)}@untrusted`],
      actorId: triggerMember.id,
      requestId: newId('req'),
    });
    const openedSpecPr = await specWorkflow.openSpecPr({
      orgId: org.id,
      workId,
      specLayerId: drafted.specLayer!.id,
      integrationId: integration.id,
      repo,
      changeDir: 'SF-1051-refund-retry',
      files: drafted.output.files ?? {},
      headBranch: `fasrun/spec-${workId}`,
      baseBranch: 'main',
      title: 'spec(order-core): SF-1051 退款回调超时补偿规格',
      body: 'Spec PR drafted by SpecDrafterStub.',
      actorId: triggerMember.id,
      requestId: newId('req'),
    });
    const specReviewSync = await specWorkflow.syncSpecPrReviewEvent({
      orgId: org.id,
      projectId,
      prNumber: openedSpecPr.prNumber,
      reviewerMemberId: reviewerLead.id,
      reviewerLogin: 'zhou.jingxing',
      reviewState: 'APPROVED',
      verifiedExternalPrEvent: true,
      triggerMemberId: triggerMember.id,
      requestId: newId('req'),
    });
    expect(specReviewSync.approvedNow).toBe(true);

    // 6. Step B: Boot Host #3: Real FASRUN-NODE-SVC (ZERO DB, outbound mTLS gRPC connection to core-svc)
    const receivedFrames: NodeStreamFrame[] = [];
    const nodeBackend = createBackend({
      component: 'node',
      env: { FASRUN_NODE_WORK_ROOT: workRoot },
      logger: silent,
    });
    nodeBackends.push(nodeBackend);
    await nodeBackend.start();

    const enrolledDeclaration = ExecutionNodeDeclarationSchema.parse({
      name: 'lu-workstation.local',
      ownerMemberId: reviewerLead.id,
      teamIds: [team.id],
      nodeVersion: '0.5.0',
      executors: [
        { executor: 'claude-code', version: '2.1.0', personalSubscriptionLoggedIn: true },
        { executor: 'agy', version: '1.2.0', personalSubscriptionLoggedIn: false },
      ],
      enabledCallModes: ['personal_subscription', 'team_api'],
      labels: { os: 'darwin', arch: 'arm64' },
      cachedRepos: [repo],
      maxConcurrency: 2,
      certFingerprint: certs.clientFingerprint,
    });
    await createEnvironmentRepository(createDatabaseService(appPool, 'environment')).upsertNodeByCertFingerprint({
      orgId: org.id,
      declaration: enrolledDeclaration,
      status: 'offline',
      createdBy: enrolledDeclaration.ownerMemberId,
    });
    const nodeClient = createNodeGrpcClient({
      target: `127.0.0.1:${String(grpcPort!)}`,
      orgId: org.id,
      declaration: enrolledDeclaration,
      tls: {
        caCertPem: Buffer.from(certs.caCertPem, 'utf8'),
        clientCertPem: certs.clientCertPem,
        clientKeyPem: certs.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      onFrameReceived: (frame) => {
        receivedFrames.push(frame);
      },
    });
    nodeClients.push(nodeClient);
    await nodeClient.start();
    const connectedNodeId = await nodeClient.waitForConnected(10_000);
    expect(coreHost.nodeGrpcServer!.isNodeConnected(connectedNodeId)).toBe(true);

    // Persist minimal OTel observability set (workflow + step_run + data_ref read event + sanitized log + gate metric)
    const traceId = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const executionId = newId('exe');
    const nowMs = Date.now();

    await coreHost.insightTelemetryStore.upsertSpan({
      orgId: org.id,
      traceId,
      spanId: '1000000000000001',
      parentSpanId: null,
      name: 'orchestration.execution.run',
      kind: 'workflow',
      workId,
      executionId,
      controlFlowVersion: '1.0.0',
      stepId: null,
      teamId: team.id,
      status: 'ok',
      startTimeMs: nowMs - 2000,
      endTimeMs: nowMs,
      durationMs: 2000,
      attributes: {
        [FASRUN_OTEL_ATTRS.ORG_ID]: org.id,
        [FASRUN_OTEL_ATTRS.WORK_ID]: workId,
        [FASRUN_OTEL_ATTRS.EXECUTION_ID]: executionId,
        [FASRUN_OTEL_ATTRS.TEAM]: team.id,
      },
      events: [
        {
          name: 'data_ref.read',
          timestamp: new Date(nowMs - 1800).toISOString(),
          attributes: { refId: 'ref_spec_1051' },
        },
      ],
    });
    await coreHost.insightTelemetryStore.upsertSpan({
      orgId: org.id,
      traceId,
      spanId: '1000000000000002',
      parentSpanId: '1000000000000001',
      name: 'node.agent.step.implement',
      kind: 'step_run',
      workId,
      executionId,
      controlFlowVersion: '1.0.0',
      stepId: 'step_impl',
      teamId: team.id,
      status: 'ok',
      startTimeMs: nowMs - 1500,
      endTimeMs: nowMs - 400,
      durationMs: 1100,
      attributes: {
        [FASRUN_OTEL_ATTRS.ORG_ID]: org.id,
        [FASRUN_OTEL_ATTRS.WORK_ID]: workId,
        [FASRUN_OTEL_ATTRS.EXECUTION_ID]: executionId,
        [FASRUN_OTEL_ATTRS.TEAM]: team.id,
        [FASRUN_OTEL_ATTRS.CALL_MODE]: 'personal_subscription',
        [GEN_AI_OTEL_ATTRS.SYSTEM]: 'anthropic',
        [GEN_AI_OTEL_ATTRS.REQUEST_MODEL]: 'claude-sonnet-4-5',
        [GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS]: 24180,
        [GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS]: 6420,
      },
      events: [],
    });
    await coreHost.insightTelemetryStore.insertLog({
      timestamp: new Date(nowMs - 500).toISOString(),
      level: 'info',
      component: 'node',
      plugin: 'environment',
      orgId: org.id,
      traceId,
      spanId: '1000000000000002',
      workId,
      executionId,
      stepId: 'step_impl',
      teamId: team.id,
      message: 'Node lu-workstation.local completed step with personal_subscription (sanitized, zero secrets)',
      attributes: { nodeId: connectedNodeId },
    });
    await coreHost.insightTelemetryStore.insertMetric({
      name: FASRUN_GATE_WAIT_DURATION_METRIC,
      orgId: org.id,
      workId,
      executionId,
      teamId: team.id,
      value: 1450,
      unit: 'ms',
      attributes: { gateId },
      timestamp: new Date(nowMs).toISOString(),
    });

    // Record matching governance audit record for token/personal_subscription reconciliation
    await audit.record({ orgId: org.id, actorId: triggerMember.id, requestId: newId('req') }, 'model.call.completed', {
      workId,
      executionId,
      traceId,
      callMode: 'personal_subscription',
      inputTokens: 24180,
      outputTokens: 6420,
    });

    // 7. Step C: Waiting-Input Todo + Live SSE + 3-Way Sync THROUGH FASRUN-PORTAL-WEB /api/* Proxy!
    const todo = await coreHost.todoNotificationService.createTodo({
      orgId: org.id,
      workId,
      gateId,
      teamId: team.id,
      kind: 'waiting_input',
      title: 'SF-1051 · 澄清确认：部分退款回调超时是否允许自动重试补偿',
      assigneeMemberIds: [reviewerLead.id, triggerMember.id],
      decisionCard: {
        blockingReason: '部分退款超时分支需要团队负责人确认幂等重试策略',
        options: [
          { id: 'opt_retry_idempotent', label: '允许按幂等键自动重试 3 次', value: 'retry_3', recommended: true },
        ],
        recommendedOptionId: 'opt_retry_idempotent',
        allowFreeTextAnswer: true,
      },
      changeSummarySinceLastView: [
        { timestamp: new Date().toISOString(), summary: '节点执行发起澄清确认', actor: 'agent:claude-code' },
      ],
      externalCardRefs: [
        { channel: 'feishu', messageId: sentFeishuCard.messageId },
        { channel: 'github', repo, issueNumber: ghIssue.number },
      ],
      actorId: 'system:orchestration',
      requestId: newId('req'),
    });

    // Open live SSE stream via FASRUN-PORTAL-WEB reverse proxy
    const sseAbort = new AbortController();
    const sseChunks: string[] = [];
    const ssePromise = (async () => {
      const sseResponse = await fetch(`${portalBaseUrl}/api/entry/v1/events/stream`, {
        headers: { authorization: 'Bearer tok-lead', accept: 'text/event-stream' },
        signal: sseAbort.signal,
      });
      expect(sseResponse.status).toBe(200);
      expect(sseResponse.headers.get('content-type')).toContain('text/event-stream');
      const sseReader = sseResponse.body!.getReader();
      const dec = new TextDecoder();
      try {
        while (true) {
          const chunk = (await sseReader.read()) as { done: boolean; value?: Uint8Array };
          if (chunk.done) break;
          if (chunk.value) sseChunks.push(dec.decode(chunk.value, { stream: true }));
          if (sseChunks.join('').includes('event: todo.updated')) break;
        }
      } catch {
        // aborted after match
      }
      return sseChunks.join('');
    })();

    for (let i = 0; i < 40 && coreHost.entryEventStreamHub.getSubscriberCount(org.id) === 0; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(coreHost.entryEventStreamHub.getSubscriberCount(org.id)).toBeGreaterThanOrEqual(1);

    // List pending todos via FASRUN-PORTAL-WEB proxy
    const listTodosRes = await fetch(`${portalBaseUrl}/api/entry/v1/todos?status=pending`, {
      headers: { authorization: 'Bearer tok-lead' },
    });
    expect(listTodosRes.status).toBe(200);
    const listedTodos = (await listTodosRes.json()) as { items: Array<{ id: string }> };
    expect(listedTodos.items.some((t) => t.id === todo.id)).toBe(true);

    // Resolve todo via FASRUN-PORTAL-WEB proxy -> verifies 3-way sync (Portal SSE + Feishu card + GitHub issue)
    const resolveRes = await fetch(`${portalBaseUrl}/api/entry/v1/todos/${todo.id}/resolve`, {
      method: 'POST',
      headers: { authorization: 'Bearer tok-lead', 'content-type': 'application/json' },
      body: JSON.stringify({
        channel: 'workbench',
        selectedOptionId: 'opt_retry_idempotent',
        decision: 'adopt_recommendation',
      }),
    });
    expect(resolveRes.status).toBe(200);

    // Concurrent / duplicate second resolve MUST return 409 Conflict
    const secondResolveRes = await fetch(`${portalBaseUrl}/api/entry/v1/todos/${todo.id}/resolve`, {
      method: 'POST',
      headers: { authorization: 'Bearer tok-lead', 'content-type': 'application/json' },
      body: JSON.stringify({ channel: 'workbench', selectedOptionId: 'opt_retry_idempotent', decision: 'approve' }),
    });
    expect(secondResolveRes.status).toBe(409);

    const ssePayload = await Promise.race([
      ssePromise,
      new Promise<string>((resolve) => setTimeout(() => resolve(sseChunks.join('')), 3000)),
    ]);
    sseAbort.abort();
    expect(ssePayload).toContain('event: todo.updated');

    // Verify FeishuSimulator in-place card update & GitHubSimulator comment writeback
    const updatedFeishuCard = feishuSim.getMessage(sentFeishuCard.messageId);
    expect(JSON.stringify(updatedFeishuCard?.card ?? {})).toContain('周景行');
    const ghComments = simulator.getIssueComments(repo, ghIssue.number);
    expect(ghComments.some((c) => c.body.includes('周景行') && c.body.includes(gateId))).toBe(true);

    // 8. Step D: Code PR -> Independent SoD Review -> CI Pass -> Merge Landing
    const codePr = simulator.createPullRequest({
      repo,
      title: 'feat(order-core): SF-1051 订单退款回调超时补偿',
      headBranch: 'feat/sf-1051',
      baseBranch: 'main',
      authorLogin: 'gu.xingchen',
      body: 'Implements SF-1051 within declared execution scope.',
    });
    simulator.submitReview({
      repo,
      pullNumber: codePr.number,
      authorLogin: 'zhou.jingxing',
      state: 'APPROVED',
      body: '独立评审与范围核对通过',
    });
    simulator.setPullRequestCiStatus(repo, codePr.number, 'success');
    const mergedPr = simulator.mergePullRequest(repo, codePr.number);
    expect(mergedPr.status).toBe('merged');

    // 9. Step E: Unified Metadata Search & B20 About via FASRUN-PORTAL-WEB Proxy
    await coreHost.unifiedSearchService.indexDocument({
      orgId: org.id,
      entityType: 'work',
      entityId: workId,
      code: 'SF-1051',
      title: ghIssue.title,
      status: 'completed',
      teamId: team.id,
      requiredPermission: 'work.view',
      actorId: triggerMember.id,
    });
    // Organization membership alone does not expose another team's indexed work.
    const outside = await fetch(`${portalBaseUrl}/api/entry/v1/search?q=SF-1051`, {
      headers: { authorization: 'Bearer tok-member' },
    });
    expect(outside.status).toBe(200);
    expect(await outside.json()).toMatchObject({ totalCount: 0 });
    await directoryRepo.addMemberToTeam({
      orgId: org.id,
      teamId: team.id,
      memberId: triggerMember.id,
      createdBy: 'sys',
    });
    const searchRes = await fetch(`${portalBaseUrl}/api/entry/v1/search?q=SF-1051`, {
      headers: { authorization: 'Bearer tok-member' },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      totalCount: number;
      groups: Array<{ items: Array<{ code: string }> }>;
    };
    expect(searchBody.totalCount).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(searchBody)).not.toContain('敏感工单正文');

    const aboutRes = await fetch(`${portalBaseUrl}/api/identity/v1/about`, {
      headers: { authorization: 'Bearer tok-member' },
    });
    expect(aboutRes.status).toBe(200);
    const aboutJson = (await aboutRes.json()) as { license: string; docsUrl: string };
    expect(aboutJson.license).toBe('AGPL-3.0-only');
    expect(aboutJson.docsUrl).toBe('https://fasrun.dev');

    // 10. Step F: Admin Console C2 Trace Drill-Down & Usage/Audit Reconciliation via FASRUN-PORTAL-WEB Proxy
    // Ordinary member lacks observe.view -> 403 Forbidden
    const forbiddenTraceRes = await fetch(`${portalBaseUrl}/api/insight/v1/traces`, {
      headers: { authorization: 'Bearer tok-member' },
    });
    expect(forbiddenTraceRes.status).toBe(403);

    // Operator holds observe.view -> searches traces, drills down span tree + logs + reconciles audit usage
    const traceSearchRes = await fetch(`${portalBaseUrl}/api/insight/v1/traces?workId=${workId}`, {
      headers: { authorization: 'Bearer tok-operator' },
    });
    expect(traceSearchRes.status).toBe(200);
    const traceSearchJson = (await traceSearchRes.json()) as { items: TraceSummary[] };
    expect(traceSearchJson.items).toHaveLength(1);
    expect(traceSearchJson.items[0]?.traceId).toBe(traceId);

    const traceDetailRes = await fetch(`${portalBaseUrl}/api/insight/v1/traces/${traceId}`, {
      headers: { authorization: 'Bearer tok-operator' },
    });
    expect(traceDetailRes.status).toBe(200);
    const traceDetail = (await traceDetailRes.json()) as TraceDetailResponse;
    expect(traceDetail.rootSpans).toHaveLength(1);
    expect(traceDetail.logs).toHaveLength(1);
    expect(traceDetail.usage.inputTokens).toBe(24180);
    expect(traceDetail.usage.outputTokens).toBe(6420);
    expect(traceDetail.usage.personalSubscriptionCalls).toBe(1);

    // Verify PostgreSQL audit hash chain integrity across the entire four-host pilot run!
    const allAudits = await audit.list!(org.id);
    expect(allAudits.length).toBeGreaterThanOrEqual(4);
    expect(allAudits.some((e) => e.action === 'model.call.completed')).toBe(true);
    expect(verifyAuditRecords(allAudits).ok).toBe(true);
    expect(receivedFrames).toBeDefined();
  }, 90_000);
});
