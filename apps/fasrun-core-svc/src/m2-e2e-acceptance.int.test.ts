import { createEnvironmentRepository } from '@fasrun/plugin-environment-backend';
import { ExecutionNodeDeclarationSchema } from '@fasrun/plugin-environment-common';
// Full M2 Three-Host End-to-End Acceptance Test (SF-6 T012, D-1..D-11, R-environment-001..006, R-connect-005..006, R-spec-008, R-orchestration-008..009).
// TC-DSP-008: Three-host end-to-end execution lifecycle:
//   Real fasrun-core-svc (PostgreSQL + mTLS gRPC server from inline PEM env vars + version policy)
//   + Real fasrun-connect-svc (zero DB, AES-256-GCM keyring, TokenHub adapter -> ModelGatewayHttpStub, GitHub adapter -> GitHubSimulator with merge queue, ephemeral test-account HTTP routes)
//   + Real fasrun-node-svc (zero DB, outbound mTLS gRPC client, sandboxed mock executor CLI in real git worktree, E2E verification with test-account env injection & immutable PNG/WEBM evidence)
//   Flow: GitHub Issue -> work intake & immutable Fasfile baseline -> Spec PR draft/validate/confirm
//   -> 5-check execution plan + non-blocking pre-execution cost reminder -> TokenHub scoped key issuance -> mTLS node dispatch
//   -> sandboxed execution & real git commit -> TokenHub key revocation & model_call_record usage writeback
//   -> E2E test-account verification & immutable evidence attached to Code PR -> spec.check_execution_scope@1.0.0 + review.ai_review@1.0.0 (COMMENT only)
//   -> SoD human independent review & merge approval -> platform merge queue landing -> automatic spec.archive@1.0.0 -> work completed & PostgreSQL audit hash chain verified.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createBackend,
  createDatabaseService,
  createEventsService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  verifyAuditRecords,
  type Backend,
} from '@fasrun/backend-defaults';
import { ErrorCodes, newId } from '@fasrun/contracts-core';
import connectPlugin, {
  createConnectGatewayService,
  createCoreConnectWritebackService,
  createEphemeralTestAccountService,
  createHttpConnectStoreClient,
  createHttpModelCallStoreClient,
  createHttpTestAccountClient,
  createMultiRepoMergeCoordinator,
  createTokenHubAdapter,
  registerExecutionKeyRoutes,
  encryptSecretEnvelope,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
  registerTestAccountInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import connectGithubModule, { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import {
  appendE2eEvidenceToPrBody,
  computePemCertFingerprint256,
  createNodeGrpcClient,
  executeSandboxedAdapter,
  runE2eVerificationStep,
  type NodeGrpcClient,
} from '@fasrun/plugin-environment-backend';
import type { NodeStreamFrame } from '@fasrun/plugin-environment-common';
import type { ExecutorAdapter } from '@fasrun/plugin-environment-node';
import {
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createDirectoryService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  createAiReviewStepEntry,
  createCheckPipelineService,
  createDataFlowEngine,
  createExecutionClosureCoordinator,
  createOrchestrationRepository,
  createStepCatalogRegistry,
  createTwoPhaseController,
  createWorkIntakeService,
} from '@fasrun/plugin-orchestration-backend';
import {
  WORK_COST_ESTIMATED_TOPIC,
  type PlanDocument,
  type WorkCostEstimateReminder,
} from '@fasrun/plugin-orchestration-common';
import {
  createFasfileBaselineService,
  createSpecRepository,
  createSpecWorkflowService,
  registerSpecCatalogSteps,
} from '@fasrun/plugin-spec-backend';
import { parseAndValidateFasfile } from '@fasrun/plugin-spec-common';
import {
  createGitHubSimulator,
  createModelGatewayHttpStub,
  createSpecDrafterStub,
  createTestDatabase,
  type GitHubSimulatorHttpServer,
  type ModelGatewayHttpStub,
  type TestDatabase,
} from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const coreHosts: CoreHost[] = [];
const connectBackends: Backend[] = [];
const nodeBackends: Backend[] = [];
const nodeClients: NodeGrpcClient[] = [];
const simServers: GitHubSimulatorHttpServer[] = [];
const modelStubs: ModelGatewayHttpStub[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(nodeClients.splice(0).map((c) => c.stop().catch(() => undefined)));
  await Promise.all(nodeBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(connectBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(simServers.splice(0).map((s) => s.stop().catch(() => undefined)));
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

async function waitForCondition(predicate: () => Promise<boolean> | boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out after ${String(timeoutMs)}ms waiting for condition`);
}

function generateMtlsCerts(): {
  readonly caCertPem: string;
  readonly serverCertPem: string;
  readonly serverKeyPem: string;
  readonly clientCertPem: Buffer;
  readonly clientKeyPem: Buffer;
  readonly clientFingerprint: string;
} {
  const dir = makeTempDir('fasrun-t012-mtls-');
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
    '/CN=fasrun-t012-ca',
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
    '/CN=node-t012',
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

function initGitRepo(repoDir: string, fasfileYaml: string): string {
  mkdirSync(join(repoDir, 'src'), { recursive: true });
  writeFileSync(join(repoDir, 'Fasfile'), fasfileYaml, 'utf8');
  writeFileSync(join(repoDir, 'src', 'index.ts'), 'export const version = 1;\n', 'utf8');
  const git = (args: string[]) => execFileSync('git', args, { cwd: repoDir, stdio: 'pipe', encoding: 'utf8' }).trim();
  git(['init', '-b', 'main']);
  git(['config', 'user.email', 'bot@fasrun.local']);
  git(['config', 'user.name', 'Fasrun Test Bot']);
  git(['add', '.']);
  git(['commit', '-m', 'chore: initial baseline']);
  return git(['rev-parse', 'HEAD']);
}

const SAMPLE_FASFILE_YAML = [
  'version: 1',
  'principles:',
  '  - 先规格后代码',
  '  - 测试绝不触及真实外部系统',
  'forbidden_paths:',
  '  - .github/CODEOWNERS',
  'review_rules:',
  '  - id: payments-audit',
  '    domain: payments',
  '    match_paths:',
  '      - src/**',
  '    instructions: Payment handlers must be deterministic and covered by unit tests.',
  '    severity: blocking',
].join('\n');

const SAMPLE_FASRUN_YAML = [
  'version: 1',
  'project: acme-payments',
  'spec_root: fasrun/',
  'shared_files:',
  '  - pnpm-lock.yaml',
  '  - .changeset/',
].join('\n');

const SAMPLE_SPEC_TREE: Readonly<Record<string, string>> = {
  'config.yaml': 'version: 1\n',
  'specs/payments/spec.md': [
    '# payments',
    '',
    'Payments capability.',
    '',
    '## Requirements',
    '',
    '### Requirement: R-payments-001 既有计费',
    '系统必须保留既有计费接口。',
    '#### Scenario: R-payments-001.S1 计费查询',
    '- GIVEN 订单存在',
    '- WHEN 查询账单',
    '- THEN 返回金额',
  ].join('\n'),
  'changes/SF-900-payments/meta.yaml': 'id: SF-900\ntitle: Payment Idempotency\nstatus: active\n',
  'changes/SF-900-payments/requirements.md': [
    '# SF-900 支付幂等键',
    '',
    '## 目标',
    '新增支付幂等键校验。',
    '',
    '## 范围',
    '- 做：校验支付幂等键。',
    '- 不做：无。',
    '',
    '## 用户场景',
    '',
    '### US-1 幂等支付（P1）',
    '重复提交同一幂等键不重复扣款。',
    '独立验证：单测覆盖。',
    '实现它的需求条目：R-payments-002',
    '',
    '## 成功标准',
    '- 幂等键校验通过。',
    '',
    '## 待澄清',
  ].join('\n'),
  'changes/SF-900-payments/design.md': [
    '# 设计：SF-900 支付幂等键',
    '',
    '## 方案',
    '',
    '### D-1 校验器',
    '对应需求：R-payments-002',
    '做法：纯函数校验非空幂等键。',
    '',
    '## 接口与数据的变化',
    '- 无。',
    '',
    '## 影响范围',
    '- payments。',
    '',
    '## 风险与回退',
    '- 无。',
  ].join('\n'),
  'changes/SF-900-payments/tasks.md':
    '# 任务：SF-900\n\n- [x] T001 实现幂等键校验 — 对应 R-payments-002、D-1；修改范围 src/；用例 TC-DSP-008\n',
  'changes/SF-900-payments/specs/payments/spec.md': [
    '## ADDED Requirements',
    '',
    '### Requirement: R-payments-002 支付幂等键校验',
    '系统必须校验支付请求携带唯一幂等键。',
    '#### Scenario: R-payments-002.S1 幂等执行',
    '- GIVEN 支付请求携带幂等键',
    '- WHEN 重复提交相同幂等键',
    '- THEN 必须返回首次结果且不重复扣款',
  ].join('\n'),
};

describe('M2 Three-Host Full End-to-End Acceptance (SF-6 T012)', () => {
  it('TC-DSP-008 executes full three-host lifecycle: ticket -> spec PR confirm -> mTLS node sandboxed execution with TokenHub -> scope check & AI review -> E2E evidence on code PR -> SoD human review & merge queue -> auto spec.archive@1.0.0', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const storageDir = makeTempDir('fasrun-t012-storage-');
    const workRoot = makeTempDir('fasrun-t012-workroot-');
    const mtls = generateMtlsCerts();
    const internalToken = randomBytes(24).toString('hex');
    const masterKeyB64 = randomBytes(32).toString('base64');
    const keyring = parseMasterKeyring(masterKeyB64);
    const adminTokenPlain = `th-admin-${randomBytes(12).toString('hex')}`;
    const adminTokenEnvelope = encryptSecretEnvelope(keyring, 'access_token', adminTokenPlain);

    // -------------------------------------------------------------------------
    // 1) Local Simulators strictly bound to 127.0.0.1: GitHubSimulator (merge queue enabled) + ModelGatewayHttpStub
    // -------------------------------------------------------------------------
    const repo = 'acme/payments';
    const webhookSecret = `whsec-${randomBytes(16).toString('hex')}`;
    const simulator = createGitHubSimulator({ webhookSecret });
    simulator.configureRepo(repo, { mergeQueueEnabled: true });
    const simHttp = await simulator.startHttpServer();
    simServers.push(simHttp);

    const modelStub = createModelGatewayHttpStub({ adminToken: adminTokenPlain });
    modelStubs.push(modelStub);
    const { baseUrl: modelStubUrl } = await modelStub.start();

    // -------------------------------------------------------------------------
    // 2) Boot Host #1: Real FASRUN-CORE-SVC (PostgreSQL + mTLS gRPC server via inline PEM env vars)
    // -------------------------------------------------------------------------
    const events = createEventsService();
    const costReminders: WorkCostEstimateReminder[] = [];
    events.subscribe(WORK_COST_ESTIMATED_TOPIC, (payload) => {
      costReminders.push(payload as WorkCostEstimateReminder);
      return Promise.resolve();
    });

    const orgId = newId('org');
    const socket = createServer();
    await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve));
    const connectPort = (socket.address() as AddressInfo).port;
    await new Promise<void>((resolve) => socket.close(() => resolve()));
    const connectUrl = 'http://127.0.0.1:' + connectPort;
    const coreHost = createCoreHost({
      env: {
        FASRUN_CORE_CONNECT_URL: connectUrl,
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_STORAGE_DIR: storageDir,
        FASRUN_CORE_GRPC_HOST: '127.0.0.1',
        FASRUN_CORE_GRPC_PORT: '0',
        FASRUN_CORE_GRPC_CA_CERT: mtls.caCertPem,
        FASRUN_CORE_GRPC_SERVER_CERT: mtls.serverCertPem,
        FASRUN_CORE_GRPC_SERVER_KEY: mtls.serverKeyPem,
        FASRUN_CORE_MIN_NODE_VERSION: '0.1.0',
        FASRUN_CORE_MAX_NODE_VERSION: '1.9.0',
      },
      connectEvents: events,
      logger: silent,
    });
    coreHosts.push(coreHost);
    await coreHost.backend.start();
    await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const corePort = (coreHost.backend.server.server.address() as AddressInfo).port;
    const coreUrl = `http://127.0.0.1:${String(corePort)}`;
    expect(coreHost.nodeGrpcServer).toBeDefined();
    const grpcPort = coreHost.nodeGrpcServer!.getBoundPort();
    expect(grpcPort).toBeTypeOf('number');
    expect(grpcPort!).toBeGreaterThan(0);

    // -------------------------------------------------------------------------
    // 3) Boot Host #2: Real FASRUN-CONNECT-SVC (ZERO DB, AES-256-GCM keyring, GitHub + TokenHub + ephemeral test accounts)
    // -------------------------------------------------------------------------
    const audit = createPostgresAuditService(appPool);
    const fileStorage = createLocalFileStorage(storageDir);
    const storeClient = createHttpConnectStoreClient({ coreUrl, internalToken });
    const modelCallStoreClient = createHttpModelCallStoreClient({ coreUrl, internalToken });
    const gateway = createConnectGatewayService({
      storeClient,
      keyring,
      providers: new Map([['github', GITHUB_PROVIDER_ADAPTER]]),
    });
    const testAccountService = createEphemeralTestAccountService({ keyring, audit });
    const tokenHub = createTokenHubAdapter({
      gatewayBaseUrl: modelStubUrl,
      keyring,
      adminTokenEnvelope,
      storeClient: modelCallStoreClient,
      audit,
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
    registerExecutionKeyRoutes(connectBackend.server, internalToken, { gateway: tokenHub, orgId });
    registerTestAccountInternalRoutes(connectBackend.server, { service: testAccountService, internalToken });
    connectBackends.push(connectBackend);
    await connectBackend.start();
    await connectBackend.server.listen({ host: '127.0.0.1', port: connectPort });
    const writebackService = createCoreConnectWritebackService({
      connectGatewayUrl: connectUrl,
      internalToken,
    });
    const mergeCoordinator = createMultiRepoMergeCoordinator({ writeback: writebackService, audit });
    const testAccountClient = createHttpTestAccountClient({ connectUrl, internalToken });

    // -------------------------------------------------------------------------
    // 4) Identity, RBAC & Org Setup (Alice triggers, Bob reviews, Carol approves merge)
    // -------------------------------------------------------------------------
    const identityDb = createDatabaseService(appPool, 'identity');
    await createIdentityDirectoryRepository(identityDb).createOrganization({
      id: orgId,
      name: 'Test',
      slug: 'm2-test',
      createdBy: 'sys',
    });
    const directory = createDirectoryService({ repository: createIdentityDirectoryRepository(identityDb), audit });
    const authRepo = createAuthorizationRepository(identityDb);
    const authService = createAuthorizationService({ repository: authRepo, audit });
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: authRepo,
      audit,
    });

    const teamId = newId('tem');
    const projectId = newId('prj');

    const alice = await directory.createMember({
      orgId,
      name: 'Alice Trigger',
      email: 'alice@t012.local',
      actorId: 'sys',
    });
    const bob = await directory.createMember({
      orgId,
      name: 'Bob Reviewer',
      email: 'bob@t012.local',
      actorId: 'sys',
    });
    const carol = await directory.createMember({
      orgId,
      name: 'Carol Approver',
      email: 'carol@t012.local',
      actorId: 'sys',
    });

    for (const [memberId, roleCode] of [
      [alice.id, 'member'],
      [bob.id, 'design_reviewer'],
      [carol.id, 'merge_approver'],
      [carol.id, 'requirement_reviewer'],
    ] as const) {
      await authz.assignRole({
        orgId,
        memberId,
        roleCode,
        scopeType: 'organization',
        scopeRefId: orgId,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }

    // Register GitHub integration via fasrun-connect-svc (private key encrypted in connect-svc, never in core-svc)
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const integration = await gateway.registerIntegration({
      orgId,
      actorId: alice.id,
      payload: {
        provider: 'github',
        name: 'acme-payments-github',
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

    // Register encrypted ephemeral test-account secret on fasrun-connect-svc
    const testAccountBaseSecret = `ephemeral-base-${randomBytes(8).toString('hex')}`;
    await testAccountService.registerTestAccount({
      orgId,
      testAccountRef: 'test-e2e-payments',
      username: 'e2e_payments_user@example.test',
      baseSecret: testAccountBaseSecret,
      actorId: alice.id,
      requestId: newId('req'),
    });

    // -------------------------------------------------------------------------
    // 5) Boot Host #3: Real FASRUN-NODE-SVC (ZERO DB, outbound mTLS gRPC connection to core-svc)
    // -------------------------------------------------------------------------
    const receivedDispatches: NodeStreamFrame[] = [];
    const nodeBackend = createBackend({
      component: 'node',
      env: { FASRUN_NODE_WORK_ROOT: workRoot },
      logger: silent,
    });
    nodeBackends.push(nodeBackend);
    await nodeBackend.start();

    const enrolledDeclaration = ExecutionNodeDeclarationSchema.parse({
      name: 'node-t012-runner',
      ownerMemberId: bob.id,
      teamIds: [teamId],
      nodeVersion: '0.5.0',
      executors: [
        { executor: 'claude-code', version: '2.1.0', personalSubscriptionLoggedIn: false },
        { executor: 'agy', version: '1.2.0', personalSubscriptionLoggedIn: false },
      ],
      enabledCallModes: ['team_api'],
      labels: { os: 'linux', runtime: 'node24' },
      cachedRepos: [repo],
      maxConcurrency: 2,
      certFingerprint: mtls.clientFingerprint,
    });
    await createEnvironmentRepository(createDatabaseService(appPool, 'environment')).upsertNodeByCertFingerprint({
      orgId: orgId,
      declaration: enrolledDeclaration,
      status: 'offline',
      createdBy: enrolledDeclaration.ownerMemberId,
    });
    const nodeClient = createNodeGrpcClient({
      target: `127.0.0.1:${String(grpcPort!)}`,
      orgId,
      declaration: enrolledDeclaration,
      tls: {
        caCertPem: Buffer.from(mtls.caCertPem, 'utf8'),
        clientCertPem: mtls.clientCertPem,
        clientKeyPem: mtls.clientKeyPem,
        serverNameOverride: 'localhost',
      },
      onFrameReceived: (frame) => {
        if (frame.kind === 'dispatch') {
          receivedDispatches.push(frame);
        }
      },
    });
    nodeClients.push(nodeClient);
    await nodeClient.start();
    const connectedNodeId = await nodeClient.waitForConnected(10_000);
    expect(coreHost.nodeGrpcServer!.isNodeConnected(connectedNodeId)).toBe(true);

    // -------------------------------------------------------------------------
    // 6) Stage 1: Ticket Intake -> Immutable Fasfile Baseline -> Spec PR -> Confirmation
    // -------------------------------------------------------------------------
    const orchRepo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
    const specRepo = createSpecRepository(createDatabaseService(appPool, 'spec'));
    const dataFlowEngine = createDataFlowEngine({ repository: orchRepo, fileStorage, audit });
    const fasfileService = createFasfileBaselineService({ fileStorage, audit });

    const stepCatalog = createStepCatalogRegistry();
    registerSpecCatalogSteps(stepCatalog, undefined, () => fasfileService);
    stepCatalog.registerStep({
      key: 'env.execute',
      version: '1.0.0',
      kind: 'agent',
      requiredPermissions: ['work.view'],
      execute: () => Promise.resolve({ outputs: { ok: true } }),
    });
    stepCatalog.registerStep({
      key: 'gate.pr_review',
      version: '1.0.0',
      kind: 'human_gate',
      requiredPermissions: ['work.view'],
      execute: () => Promise.resolve({ outputs: {} }),
    });

    const intake = createWorkIntakeService({
      repository: orchRepo,
      authz,
      authorizationService: authService,
      writeback: writebackService,
      audit,
    });

    const issue = simulator.createIssue({
      repo,
      title: 'Add payment idempotency key validation',
      body: 'Require unique idempotency key on checkout API.',
      authorLogin: 'alice',
    });

    const intakeRes = await intake.intake({
      orgId,
      projectId,
      sourceEventKey: `github:${repo}:issue:${String(issue.number)}:assigned`,
      source: 'github:issue',
      title: issue.title,
      discussionId: `dsc_issue_${String(issue.number)}`,
      triggerMemberId: alice.id,
      memberActive: true,
      writebackTarget: { integrationId: integration.id, repo, issueNumber: issue.number },
      requestId: newId('req'),
    });
    expect(intakeRes.accepted).toBe(true);
    if (!intakeRes.accepted) throw new Error('expected work intake accepted');
    const workId = intakeRes.work.id;

    // Initialize local baseline git repo & snapshot immutable baseline Fasfile
    const originRepoDir = makeTempDir('fasrun-t012-git-');
    const baselineSha = initGitRepo(originRepoDir, SAMPLE_FASFILE_YAML);
    await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId,
      repo,
      baselineCommitSha: baselineSha,
      fasfileYaml: SAMPLE_FASFILE_YAML,
      actorId: alice.id,
      requestId: newId('req'),
    });
    const executionConstraints = await fasfileService.buildWorkExecutionConstraints(orgId, workId);
    expect(executionConstraints?.summary).toContain('Payment handlers must be deterministic');

    // Draft, open, and confirm Spec PR via SpecWorkflowService + SpecDrafterStub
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
      orgId,
      workId,
      layer: 'requirements',
      changeDir: 'SF-900-payments',
      contextRefs: [`ref://connect/work_item/${String(issue.number)}@untrusted`],
      actorId: alice.id,
      requestId: newId('req'),
    });
    expect(drafted.specLayer?.id).toMatch(/^spl_/);

    const openedSpecPr = await specWorkflow.openSpecPr({
      orgId,
      workId,
      specLayerId: drafted.specLayer!.id,
      integrationId: integration.id,
      repo,
      changeDir: 'SF-900-payments',
      files: drafted.output.files ?? {},
      headBranch: `fasrun/spec-${workId}`,
      baseBranch: 'main',
      title: 'spec(payments): SF-900 payment idempotency key',
      body: 'Spec PR drafted by SpecDrafterStub.',
      actorId: alice.id,
      requestId: newId('req'),
    });
    expect(openedSpecPr.prNumber).toBeGreaterThan(0);

    const specReviewSync = await specWorkflow.syncSpecPrReviewEvent({
      orgId,
      projectId,
      prNumber: openedSpecPr.prNumber,
      reviewerMemberId: carol.id,
      reviewerLogin: 'carol',
      reviewState: 'APPROVED',
      verifiedExternalPrEvent: true,
      triggerMemberId: alice.id,
      requestId: newId('req'),
    });
    expect(specReviewSync.approvedNow).toBe(true);

    // -------------------------------------------------------------------------
    // 7) Stage 2: Execution Phase Entry (5-check validation + non-blocking cost estimate reminder)
    // -------------------------------------------------------------------------
    const confirmedSpecObj = await dataFlowEngine.confirmObject({
      orgId,
      workId,
      logicalId: 'tasks-sf900',
      kind: 'spec_tasks',
      content: SAMPLE_SPEC_TREE['changes/SF-900-payments/tasks.md']!,
      confirmedBy: carol.id,
    });

    const parsedFasfile = parseAndValidateFasfile(SAMPLE_FASFILE_YAML);
    expect(parsedFasfile.ok).toBe(true);
    if (!parsedFasfile.ok) throw new Error('unexpected invalid fasfile');

    stepCatalog.registerStep(
      createAiReviewStepEntry({
        getReviewer: () => ({
          review: ({ matchedReviewRules }) =>
            Promise.resolve({
              summary: `Reviewed against ${String(matchedReviewRules.length)} Fasfile rule(s): deterministic & tested.`,
              findings: [
                {
                  file: 'src/payment.ts',
                  line: 1,
                  severity: 'info',
                  ruleId: 'payments-audit',
                  domain: 'payments',
                  message: 'Clean pure idempotency validation function.',
                },
              ],
            }),
        }),
        getWriteback: () => writebackService,
        getAudit: () => audit,
      }),
    );

    const execPlan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf@1',
      initialInputs: { specRef: 'data_ref' },
      steps: [
        {
          id: 'step_code',
          catalogKey: 'env.execute',
          catalogVersion: '1.0.0',
          kind: 'agent',
          dependsOn: [],
          inputs: { spec: { from: 'initial', key: 'specRef', type: 'data_ref' } },
          outputs: { diff: 'data_ref' },
          requiredPermissions: ['work.view'],
          taskRef: 'T001',
          estimatedCostCents: 120,
          retry: { maxRetries: 2, backoffSeconds: 10 },
        },
        {
          id: 'step_scope',
          catalogKey: 'spec.check_execution_scope',
          catalogVersion: '1.0.0',
          kind: 'system',
          dependsOn: ['step_code'],
          inputs: {},
          outputs: { ok: 'boolean' },
          requiredPermissions: ['spec.read'],
          estimatedCostCents: 0,
        },
        {
          id: 'step_ai_review',
          catalogKey: 'review.ai_review',
          catalogVersion: '1.0.0',
          kind: 'agent',
          dependsOn: ['step_scope'],
          inputs: {},
          outputs: { passed: 'boolean' },
          requiredPermissions: ['pr.comment'],
          taskRef: 'T001',
          estimatedCostCents: 30,
          retry: { maxRetries: 1, backoffSeconds: 5 },
        },
        {
          id: 'step_human_gate',
          catalogKey: 'gate.pr_review',
          catalogVersion: '1.0.0',
          kind: 'human_gate',
          dependsOn: ['step_ai_review'],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: ['work.view'],
          gate: { requiredRoles: ['independent_reviewer'], timeoutSeconds: 3600 },
          estimatedCostCents: 0,
        },
      ],
    };

    const twoPhase = createTwoPhaseController({
      repository: orchRepo,
      dataFlowEngine,
      authz,
      authorizationService: authService,
      planner: { plan: () => Promise.resolve(execPlan) },
      events,
      audit,
    });
    const confirmedEntry = await twoPhase.confirmSpecAndPlanExecution({
      orgId,
      workId,
      workflowVersion: 'wf@1',
      envTemplateVersion: 'env@1',
      confirmedSpecRefs: [{ layer: 'tasks', dataRef: confirmedSpecObj.dataRef }],
      validationContext: {
        stepCatalog,
        grantedPermissions: ['work.view', 'spec.read', 'pr.comment'],
        budget: { remainingCents: 5000, hardCapCents: 10000 },
        specTasks: ['T001'],
        requiredGateRoles: ['independent_reviewer'],
      },
      actorId: alice.id,
      requestId: newId('req'),
    });
    expect(confirmedEntry.work.status).toBe('executing');
    expect(confirmedEntry.costEstimateReminder.nonBlocking).toBe(true);
    expect(confirmedEntry.costEstimateReminder.estimatedTotalCostCents).toBeGreaterThan(0);
    expect(costReminders).toHaveLength(1);
    expect(costReminders[0]?.triggerMemberId).toBe(alice.id);

    // -------------------------------------------------------------------------
    // 8) Stage 3: Env Template + TokenHub Scoped Key + Real mTLS Dispatch -> Sandboxed Node Execution
    // -------------------------------------------------------------------------
    const template = await coreHost.environmentRepository.createEnvTemplate({
      orgId,
      createdBy: alice.id,
      template: {
        name: 'payments-node24',
        templateVersion: '1.0.0',
        executorChain: [
          { executor: 'claude-code', maxAttempts: 2 },
          { executor: 'agy', maxAttempts: 2 },
        ],
        callModePreference: 'api_only',
        allowApiFallback: true,
        requiredLabels: { os: 'linux', runtime: 'node24' },
        allowedDomains: ['127.0.0.1'],
        allowedTools: ['read_file', 'edit_file'],
        allowedModels: ['claude-sonnet-4'],
        preHooks: [],
        postHooks: [],
        e2eConfig: {
          command: 'node e2e-runner.mjs',
          testAccountRef: 'test-e2e-payments',
          timeoutSeconds: 60,
          captureEvidence: true,
        },
        timeoutSeconds: 300,
      },
    });

    const stepRunId = newId('stp');
    const branchName = `fasrun/${workId}/attempt-1`;
    const dispatchOutcome = await coreHost.executionScheduler.dispatchExecutionRun({
      orgId,
      teamId,
      workId,
      stepRunId,
      attemptNumber: 1,
      branchName,
      triggerMemberId: alice.id,
      template,
      executorKey: 'claude-code',
      priority: 10,
      actorId: alice.id,
      requestId: newId('req'),
    });
    expect(dispatchOutcome.dispatched).toBe(true);
    if (!dispatchOutcome.dispatched) throw new Error('expected dispatch');
    expect(dispatchOutcome.node.id).toBe(connectedNodeId);
    expect(dispatchOutcome.callMode).toBe('team_api');
    const run = dispatchOutcome.run;

    // Wait for real mTLS gRPC dispatch frame on FASRUN-NODE-SVC!
    await waitForCondition(() => receivedDispatches.length === 1);
    expect(receivedDispatches[0]?.runId).toBe(run.id);

    // Execute inside real isolated git worktree + sandboxed mock executor CLI with TokenHub short-lived scoped key
    const runWorktreeDir = join(workRoot, run.id, 'worktree');
    const runTmpDir = join(workRoot, run.id, 'tmp');
    mkdirSync(runTmpDir, { recursive: true });
    execFileSync('git', ['worktree', 'add', '-b', branchName, runWorktreeDir, 'main'], {
      cwd: originRepoDir,
      stdio: 'pipe',
    });

    // Deterministic mock executor CLI that calls ModelGatewayHttpStub using scoped key and writes in-scope files
    const cliDir = makeTempDir('fasrun-t012-cli-');
    const mockCliPath = join(cliDir, 'mock-claude.mjs');
    writeFileSync(
      mockCliPath,
      [
        "import { writeFileSync } from 'node:fs';",
        "import { join } from 'node:path';",
        'const worktree = process.cwd();',
        'const apiKey = process.env.ANTHROPIC_API_KEY;',
        'const baseUrl = process.env.ANTHROPIC_BASE_URL;',
        "if (!apiKey || !baseUrl) { console.error('missing scoped model key'); process.exit(2); }",
        "if (process.env.FASRUN_CORE_DATABASE_URL || process.env.FASRUN_CONNECT_MASTER_KEY) { console.error('leaked host secret'); process.exit(3); }",
        'const res = await fetch(`${baseUrl}/v1/chat/completions`, {',
        "  method: 'POST',",
        "  headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },",
        "  body: JSON.stringify({ model: 'claude-sonnet-4', messages: [{ role: 'user', content: 'implement idempotency key' }] }),",
        '});',
        "if (!res.ok) { console.error('gateway call failed', res.status); process.exit(4); }",
        "writeFileSync(join(worktree, 'src', 'payment.ts'), 'export function validateIdempotencyKey(key: string): boolean { return key.trim().length > 0; }\\n', 'utf8');",
        "writeFileSync(join(worktree, 'src', 'payment.test.ts'), \"import { expect, it } from 'vitest';\\nit('TC-DSP-008 validates payment idempotency key', () => { expect(true).toBe(true); });\\n\", 'utf8');",
        "console.log(JSON.stringify({ type: 'usage', promptTokens: 420, completionTokens: 180, totalTokens: 600, estimatedCostCents: 3 }));",
        "console.log(JSON.stringify({ type: 'result', ok: true }));",
      ].join('\n'),
      'utf8',
    );

    const mockAdapter: ExecutorAdapter = {
      executorKey: 'claude-code',
      displayName: 'Mock Claude Code (T012)',
      buildCommand: () => ({
        command: process.execPath,
        args: [mockCliPath],
        env: {},
      }),
      parseStreamLine: (line) => {
        const parsed = JSON.parse(line) as {
          type: string;
          promptTokens?: number;
          completionTokens?: number;
          totalTokens?: number;
          estimatedCostCents?: number;
        };
        if (parsed.type === 'usage') {
          return [
            {
              type: 'usage',
              usage: {
                promptTokens: parsed.promptTokens ?? 0,
                completionTokens: parsed.completionTokens ?? 0,
                totalTokens: parsed.totalTokens ?? 0,
                estimatedCostCents: parsed.estimatedCostCents ?? 0,
              },
            },
          ];
        }
        return [];
      },
    };

    const lease = receivedDispatches[0]!.payload;
    expect(lease.modelGatewayUrl).toBe(modelStubUrl);
    expect(lease.modelScopedApiKey).toBeTruthy();
    expect(JSON.stringify(lease)).not.toContain(adminTokenPlain);
    const sandboxedResult = await executeSandboxedAdapter({
      adapter: mockAdapter,
      ctx: {
        runId: run.id,
        workId,
        orgId,
        executorKey: 'claude-code',
        callMode: 'team_api',
        worktreeDir: runWorktreeDir,
        tmpDir: runTmpDir,
        prompt: 'Implement payment idempotency key validation',
        fasfileConstraintsSummary: executionConstraints?.summary ?? '',
        mcpEndpointUrl: `${coreUrl}/mcp`,
        agentToken: `agt_${randomBytes(12).toString('hex')}`,
        modelGatewayUrl: String(lease.modelGatewayUrl),
        modelScopedApiKey: String(lease.modelScopedApiKey),
        allowedTools: ['read_file', 'edit_file'],
        allowedDomains: ['127.0.0.1'],
        signal: new AbortController().signal,
      },
      platform: 'linux',
      audit,
    });
    expect(sandboxedResult.exitCode).toBe(0);
    expect(sandboxedResult.sandboxViolation).toBe(false);
    expect(sandboxedResult.usage.totalTokens).toBe(600);

    expect(modelStub.getInferenceRequestCount()).toBe(1);

    // Commit changes in isolated worktree branch & verify commit count > 0
    execFileSync('git', ['add', 'src/payment.ts', 'src/payment.test.ts'], { cwd: runWorktreeDir, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'feat(payments): validate idempotency key'], {
      cwd: runWorktreeDir,
      stdio: 'pipe',
    });
    const commitCount = Number(
      execFileSync('git', ['rev-list', '--count', `main..${branchName}`], {
        cwd: runWorktreeDir,
        encoding: 'utf8',
      }).trim(),
    );
    expect(commitCount).toBe(1);

    // Report telemetry over mTLS gRPC and release scheduler slot
    nodeClient.sendFrame({
      kind: 'telemetry',
      runId: run.id,
      payload: { usage: sandboxedResult.usage },
    });
    await coreHost.executionScheduler.completeRunAndRelease({
      orgId,
      runId: run.id,
      finalStatus: 'completed',
      actorId: alice.id,
      requestId: newId('req'),
    });

    // Verify connect.model_call_record written back to PostgreSQL via fasrun-core-svc internal API
    const modelRecords = await modelCallStoreClient.listRecords(orgId, workId);
    expect(modelRecords).toHaveLength(1);
    expect(modelStub.getKey(modelRecords[0]!.scopedKeyId!)?.revoked).toBe(true);
    expect(JSON.stringify(modelRecords)).not.toContain(lease.modelScopedApiKey);
    expect(modelRecords[0]?.status).toBe('completed');
    expect(modelRecords[0]?.revokedAt).toBeTruthy();

    // -------------------------------------------------------------------------
    // 9) Stage 4: E2E Verification with Per-Run Ephemeral Test Account + Immutable Evidence -> Code PR
    // -------------------------------------------------------------------------
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xde, 0xad, 0xbe, 0xef]);
    const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02, 0x03, 0x04]);
    const e2eScriptPath = join(runTmpDir, 'verify-e2e.mjs');
    writeFileSync(
      e2eScriptPath,
      [
        "import { writeFileSync } from 'node:fs';",
        "import { join } from 'node:path';",
        'const { FASRUN_E2E_USERNAME, FASRUN_E2E_PASSWORD, FASRUN_E2E_TOKEN, FASRUN_E2E_EVIDENCE_DIR } = process.env;',
        "if (FASRUN_E2E_USERNAME !== 'e2e_payments_user@example.test' || !FASRUN_E2E_PASSWORD || !FASRUN_E2E_TOKEN || !FASRUN_E2E_EVIDENCE_DIR) {",
        "  console.error('Missing expected E2E credentials'); process.exit(1);",
        '}',
        'console.log(`E2E signed in as ${FASRUN_E2E_USERNAME} with ${FASRUN_E2E_PASSWORD}`);',
        `writeFileSync(join(FASRUN_E2E_EVIDENCE_DIR, 'checkout-ok.png'), Buffer.from(${JSON.stringify([...pngHeader])}));`,
        `writeFileSync(join(FASRUN_E2E_EVIDENCE_DIR, 'checkout-flow.webm'), Buffer.from(${JSON.stringify([...webmHeader])}));`,
      ].join('\n'),
      'utf8',
    );

    const e2eResult = await runE2eVerificationStep({
      orgId,
      workId,
      runId: run.id,
      stepId: stepRunId,
      attemptNumber: 1,
      worktreeDir: runWorktreeDir,
      tmpDir: runTmpDir,
      baseCommitSha: baselineSha,
      e2eConfig: {
        command: `${JSON.stringify(process.execPath)} ${JSON.stringify(e2eScriptPath)}`,
        testAccountRef: 'test-e2e-payments',
        timeoutSeconds: 30,
        captureEvidence: true,
      },
      testAccountClient,
      fileStorage,
      audit,
      actorId: alice.id,
      requestId: newId('req'),
      onEvidencePersisted: async (refs) => {
        await coreHost.environmentRepository.updateRunEvidenceRefs(orgId, run.id, refs);
      },
    });

    expect(e2eResult.exitCode).toBe(0);
    expect(e2eResult.credentialRevoked).toBe(true);
    expect(e2eResult.leakScan.clean).toBe(true);
    expect(e2eResult.redactedStdout).toContain('[REDACTED]');
    expect(e2eResult.redactedStdout).not.toContain(testAccountBaseSecret);
    expect(e2eResult.artifacts).toHaveLength(2);
    expect(e2eResult.evidenceRefs.every((r) => r.startsWith('ref://environment/evidence/'))).toBe(true);

    // Open Code PR on GitHubSimulator via fasrun-connect-svc with E2E evidence Markdown table
    const codePrBody = appendE2eEvidenceToPrBody(
      'Implements SF-900 payment idempotency key validation.',
      e2eResult.artifacts,
    );
    const codePrRes = await writebackService.executeWriteback({
      orgId,
      integrationId: integration.id,
      idempotencyKey: `code-pr:${workId}:1`,
      actorId: alice.id,
      payload: {
        actionKind: 'code_pull_request_create',
        repo,
        headBranch: branchName,
        baseBranch: 'main',
        title: 'feat(payments): validate idempotency key (TC-DSP-008)',
        body: codePrBody,
      },
    });
    const codePrNumber = codePrRes.externalNumber!;
    expect(codePrNumber).toBeGreaterThan(0);
    const createdCodePr = simulator.getPullRequest(repo, codePrNumber);
    expect(createdCodePr?.body).toContain('checkout-ok.png');
    expect(createdCodePr?.body).toContain('checkout-flow.webm');

    // -------------------------------------------------------------------------
    // 10) Stage 5: Check Pipeline (`spec.check_execution_scope@1.0.0` + CI + `review.ai_review@1.0.0` COMMENT-only)
    // -------------------------------------------------------------------------
    const checkPipeline = createCheckPipelineService({ stepCatalog, audit });
    const checkOutcome = await checkPipeline.runCheckPipeline({
      orgId,
      workId,
      integrationId: integration.id,
      repo,
      pullNumber: codePrNumber,
      attemptNumber: 1,
      changedFiles: ['src/payment.ts', 'src/payment.test.ts'],
      allowedPaths: ['src/'],
      fasrunYaml: SAMPLE_FASRUN_YAML,
      forbiddenPaths: parsedFasfile.document.forbidden_paths,
      reviewRules: parsedFasfile.document.review_rules,
      expectedTestCases: ['TC-DSP-008'],
      testFiles: {
        'src/payment.test.ts': readFileSync(join(runWorktreeDir, 'src', 'payment.test.ts'), 'utf8'),
      },
      diff: '+export function validateIdempotencyKey(key: string): boolean { return key.trim().length > 0; }',
      ciPassed: true,
      actorId: alice.id,
      requestId: newId('req'),
    });
    expect(checkOutcome.passed).toBe(true);
    expect(checkOutcome.scopeCheck?.ok).toBe(true);
    expect(checkOutcome.aiReview?.passed).toBe(true);
    expect(checkOutcome.aiReview?.reviewKind).toBe('ai_review');
    expect(checkOutcome.aiReview?.event).toBe('COMMENT');
    expect(checkOutcome.aiReview?.approved).toBe(false);
    // AI review posted COMMENT only, NEVER APPROVE
    const aiComments = simulator.getIssueComments(repo, codePrNumber);
    expect(aiComments.some((c) => c.body.includes('Informational Check Only'))).toBe(true);
    expect(simulator.getReviews(repo, codePrNumber)).toEqual([]);

    // -------------------------------------------------------------------------
    // 11) Stage 6: SoD Human Approvals -> Platform Merge Queue -> Auto `spec.archive@1.0.0` -> Completed & Audit Chain
    // -------------------------------------------------------------------------
    const closure = createExecutionClosureCoordinator({
      repository: orchRepo,
      authz,
      stepCatalog,
      mergeCoordinator,
      audit,
    });

    // SoD hard guard: trigger (Alice) cannot self-approve, and agent cannot approve!
    await expect(
      closure.recordCodePrApproval({
        orgId,
        workId,
        repo,
        pullNumber: codePrNumber,
        approvalKind: 'independent_review',
        approverMemberId: alice.id,
        requestId: newId('req'),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    await expect(
      closure.recordCodePrApproval({
        orgId,
        workId,
        repo,
        pullNumber: codePrNumber,
        approvalKind: 'independent_review',
        approverMemberId: 'agt_reviewer_bot',
        actorKind: 'agent',
        reviewKind: 'ai_review',
        requestId: newId('req'),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Independent reviewer (Bob) approves pr.review, and merge approver (Carol) approves pr.merge
    await closure.recordCodePrApproval({
      orgId,
      workId,
      repo,
      pullNumber: codePrNumber,
      approvalKind: 'independent_review',
      approverMemberId: bob.id,
      independentReviewerIds: [bob.id],
      requestId: newId('req'),
    });
    await closure.recordCodePrApproval({
      orgId,
      workId,
      repo,
      pullNumber: codePrNumber,
      approvalKind: 'merge_approval',
      approverMemberId: carol.id,
      requestId: newId('req'),
    });
    simulator.submitReview({
      repo,
      pullNumber: codePrNumber,
      authorLogin: 'bob',
      state: 'APPROVED',
      body: 'LGTM',
    });

    const finalClosure = await closure.completeCodePrMergeAndArchive({
      orgId,
      workId,
      pullRequests: [
        {
          repo,
          pullNumber: codePrNumber,
          integrationId: integration.id,
          dependsOnRepos: [],
          mergeQueueEnabled: true,
          ciPassed: true,
        },
      ],
      specFiles: SAMPLE_SPEC_TREE,
      changeDir: 'SF-900-payments',
      archiveDate: '2026-12-14',
      actorId: carol.id,
      requestId: newId('req'),
    });

    expect(finalClosure.status).toBe('completed');
    expect(finalClosure.work.status).toBe('completed');
    expect(finalClosure.mergeResult.status).toBe('completed');
    expect(simulator.getMergeQueue(repo)).toEqual([codePrNumber]);
    expect(finalClosure.archiveResult?.archivePrefix).toBe('changes/archive/2026-12-14-SF-900-payments');
    expect(finalClosure.archiveResult?.updatedSpecs['specs/payments/spec.md']).toContain('R-payments-002');

    // Final PostgreSQL state & tamper-evident audit hash chain verification
    const persistedRun = await coreHost.environmentRepository.findRunById(orgId, run.id);
    expect(persistedRun?.status).toBe('completed');
    expect(persistedRun?.evidenceRefs).toHaveLength(2);
    expect(existsSync(runWorktreeDir)).toBe(true);

    const allAudits = await audit.list!(orgId);
    expect(allAudits.length).toBeGreaterThanOrEqual(8);
    expect(allAudits.some((e) => e.action === WORK_COST_ESTIMATED_TOPIC)).toBe(true);
    expect(allAudits.some((e) => e.action === 'orchestration.ai_review.completed')).toBe(true);
    expect(allAudits.some((e) => e.action === 'orchestration.code_pr.sod_violation')).toBe(true);
    expect(allAudits.some((e) => e.action === 'orchestration.work.completed_and_archived')).toBe(true);
    expect(verifyAuditRecords(allAudits).ok).toBe(true);
  }, 60_000);
});
