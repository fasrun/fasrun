// Dual-host + PostgreSQL + GitHubSimulator integration tests for SF-6 T008 (D-8, R-connect-006).
// TC-REPO-001 — R-connect-006.S1: platform merge queue idempotent enqueue; serial rebase-merge without merge queue; rebase conflict hands off cleanly to repair loop without merging and merges after repair.
// TC-REPO-002 — R-connect-006.S2: multi-repo linked code PRs (`Depends-On` + merge-order table) merge in strict topological DAG order; mid-sequence failure stops remaining repos WITHOUT rolling back merged repos and transitions to `needs_human` with audit.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  createConnectGatewayService,
  createConnectWritebackRepository,
  createCoreConnectWritebackService,
  createHttpConnectStoreClient,
  createMultiRepoMergeCoordinator,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import {
  createGitHubSimulator,
  createTestDatabase,
  type GitHubSimulatorHttpServer,
  type TestDatabase,
} from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const coreHosts: CoreHost[] = [];
const connectServers: FastifyInstance[] = [];
const simServers: GitHubSimulatorHttpServer[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(simServers.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(connectServers.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setupMergeDualHost() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);

  const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t008-'));
  tempDirs.push(storageDir);

  const internalToken = randomBytes(24).toString('hex');
  const masterKeyB64 = randomBytes(32).toString('base64');

  const simulator = createGitHubSimulator({ webhookSecret: `whsec-${randomBytes(16).toString('hex')}` });
  const simHttp = await simulator.startHttpServer();
  simServers.push(simHttp);

  const coreHost = createCoreHost({
    env: {
      FASRUN_CORE_DATABASE_URL: db.appUrl,
      FASRUN_CORE_INTERNAL_TOKEN: internalToken,
      FASRUN_CORE_STORAGE_DIR: storageDir,
    },
    logger: silent,
  });
  coreHosts.push(coreHost);
  await coreHost.backend.start();
  await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
  const corePort = (coreHost.backend.server.server.address() as AddressInfo).port;
  const coreUrl = `http://127.0.0.1:${String(corePort)}`;

  const gateway = createConnectGatewayService({
    keyring: parseMasterKeyring(masterKeyB64),
    storeClient: createHttpConnectStoreClient({ coreUrl, internalToken }),
    providers: new Map([['github', GITHUB_PROVIDER_ADAPTER]]),
  });

  const connectServer = Fastify({ logger: false });
  connectServers.push(connectServer);
  registerConnectGatewayInternalRoutes(connectServer, {
    resolveGateway: () => gateway,
    internalToken,
  });
  await connectServer.listen({ host: '127.0.0.1', port: 0 });
  const connectPort = (connectServer.server.address() as AddressInfo).port;
  const connectUrl = `http://127.0.0.1:${String(connectPort)}`;

  const writeback = createCoreConnectWritebackService({ connectGatewayUrl: connectUrl, internalToken });
  const writebackRepo = createConnectWritebackRepository(createDatabaseService(appPool, 'connect'));
  const audit = createPostgresAuditService(appPool);

  const orgId = newId('org');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const integration = await gateway.registerIntegration({
    orgId,
    actorId: 'usr_admin',
    payload: {
      provider: 'github',
      name: 'GitHub Merge App',
      scope: ['fasrun/queue-repo', 'fasrun/serial-repo', 'fasrun/repo-a', 'fasrun/repo-b', 'fasrun/repo-c'],
      config: {
        appId: '777',
        installationId: '888',
        apiBaseUrl: simHttp.baseUrl,
      },
      secrets: {
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        webhook_secret: simulator.webhookSecret,
      },
    },
  });

  return { orgId, integrationId: integration.id, simulator, writeback, writebackRepo, audit };
}

describe('TC-REPO-001 & TC-REPO-002 Code PR, merge queue, serial rebase merge, and multi-repo coordinator (R-connect-006)', () => {
  it('TC-REPO-001: enqueues PR into platform merge queue idempotently; without queue runs serial rebase-merge, hands rebase conflict to repair loop, and merges after repair', async () => {
    const { orgId, integrationId, simulator, writeback, writebackRepo, audit } = await setupMergeDualHost();
    const coordinator = createMultiRepoMergeCoordinator({
      writeback,
      audit,
      withRepoLock: (o, r, fn) => writebackRepo.withRepoSerialMergeLock(o, r, fn),
    });

    // --- Part A: Platform merge queue enabled repo ---
    simulator.configureRepo('fasrun/queue-repo', { mergeQueueEnabled: true });
    const workQueueId = newId('wrk');
    const queuePrRes = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `code-pr:${workQueueId}:fasrun/queue-repo`,
      actorId: 'usr_trigger',
      payload: {
        actionKind: 'code_pull_request_create',
        repo: 'fasrun/queue-repo',
        title: 'feat: merge-queue delivery',
        body: 'Implements feature with E2E evidence.',
        headBranch: `fasrun/${workQueueId}/attempt-1`,
        baseBranch: 'main',
        e2eEvidenceMarkdown: '## E2E Verification Evidence\n\n- `ref://environment/evidence/run_1-shot.png@sha256:aaa`',
      },
    });
    expect(queuePrRes.actionKind).toBe('code_pull_request_create');
    expect(queuePrRes.externalNumber).toBeTypeOf('number');
    const queuePrNumber = queuePrRes.externalNumber!;
    expect(simulator.getPullRequest('fasrun/queue-repo', queuePrNumber)?.body).toContain(
      '## E2E Verification Evidence',
    );

    // Enqueue twice with same idempotency key -> exactly 1 entry in platform merge queue!
    const enq1 = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `enqueue:${workQueueId}:fasrun/queue-repo#${String(queuePrNumber)}`,
      actorId: 'usr_approver',
      payload: {
        actionKind: 'pull_request_enqueue_merge_queue',
        repo: 'fasrun/queue-repo',
        pullNumber: queuePrNumber,
      },
    });
    const enq2 = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `enqueue:${workQueueId}:fasrun/queue-repo#${String(queuePrNumber)}`,
      actorId: 'usr_approver',
      payload: {
        actionKind: 'pull_request_enqueue_merge_queue',
        repo: 'fasrun/queue-repo',
        pullNumber: queuePrNumber,
      },
    });
    expect(enq1.deduplicated).toBe(false);
    expect(enq2.deduplicated).toBe(true);
    expect(simulator.getMergeQueue('fasrun/queue-repo')).toEqual([queuePrNumber]);

    // --- Part B: Repo WITHOUT platform merge queue -> serial rebase-merge + conflict repair handoff ---
    simulator.configureRepo('fasrun/serial-repo', { mergeQueueEnabled: false });
    const workSerialId = newId('wrk');
    const serialPrRes = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `code-pr:${workSerialId}:fasrun/serial-repo`,
      actorId: 'usr_trigger',
      payload: {
        actionKind: 'code_pull_request_create',
        repo: 'fasrun/serial-repo',
        title: 'feat: serial rebase delivery',
        body: 'Needs rebase onto latest main.',
        headBranch: `fasrun/${workSerialId}/attempt-1`,
        baseBranch: 'main',
      },
    });
    const serialPrNumber = serialPrRes.externalNumber!;

    // Inject rebase conflict caused by concurrent main branch advancement.
    simulator.injectRebaseConflict('fasrun/serial-repo', serialPrNumber, ['src/index.ts', 'src/router.ts']);

    const conflictResult = await coordinator.executeMultiRepoMerge({
      orgId,
      workId: workSerialId,
      actorId: 'usr_approver',
      requestId: 'req_serial_conflict',
      pullRequests: [
        {
          repo: 'fasrun/serial-repo',
          pullNumber: serialPrNumber,
          integrationId,
          dependsOnRepos: [],
          independentReviewApproved: true,
          mergeApproved: true,
          ciPassed: true,
          mergeQueueEnabled: false,
        },
      ],
    });
    expect(conflictResult.status).toBe('repair_required');
    expect(conflictResult.failedPr?.status).toBe('rebase_conflict');
    expect(conflictResult.failedPr?.conflictFiles).toEqual(['src/index.ts', 'src/router.ts']);
    expect(simulator.getPullRequest('fasrun/serial-repo', serialPrNumber)?.merged).toBe(false);

    // Repair loop resolves conflict & latest main CI passes -> serial rebase-merge now succeeds!
    simulator.clearRebaseConflict('fasrun/serial-repo', serialPrNumber);
    simulator.setPullRequestCiStatus('fasrun/serial-repo', serialPrNumber, 'success');

    const mergedResult = await coordinator.executeMultiRepoMerge({
      orgId,
      workId: workSerialId,
      actorId: 'usr_approver',
      requestId: 'req_serial_retry',
      pullRequests: [
        {
          repo: 'fasrun/serial-repo',
          pullNumber: serialPrNumber,
          integrationId,
          dependsOnRepos: [],
          independentReviewApproved: true,
          mergeApproved: true,
          ciPassed: true,
          mergeQueueEnabled: false,
        },
      ],
    });
    expect(mergedResult.status).toBe('completed');
    expect(mergedResult.mergedPrs).toHaveLength(1);
    expect(mergedResult.mergedPrs[0]!.mode).toBe('serial_rebase_merge');
    expect(simulator.getPullRequest('fasrun/serial-repo', serialPrNumber)?.merged).toBe(true);
  });

  it('TC-REPO-002: merges linked multi-repo PRs in topological DAG order; partial failure halts subsequent repos without rolling back merged repos and transitions to needs_human', async () => {
    const { orgId, integrationId, simulator, writeback, writebackRepo, audit } = await setupMergeDualHost();
    const coordinator = createMultiRepoMergeCoordinator({
      writeback,
      audit,
      withRepoLock: (o, r, fn) => writebackRepo.withRepoSerialMergeLock(o, r, fn),
    });

    const workId = newId('wrk');
    // Create linked code PRs: repo-a (base) -> repo-b (depends on repo-a) -> repo-c (depends on repo-b).
    const prA = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `code-pr:${workId}:fasrun/repo-a`,
      actorId: 'usr_trigger',
      payload: {
        actionKind: 'code_pull_request_create',
        repo: 'fasrun/repo-a',
        title: 'feat(repo-a): shared contract',
        body: 'Base schema change.',
        headBranch: `fasrun/${workId}/attempt-1`,
        baseBranch: 'main',
      },
    });
    const prANum = prA.externalNumber!;

    const prB = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `code-pr:${workId}:fasrun/repo-b`,
      actorId: 'usr_trigger',
      payload: {
        actionKind: 'code_pull_request_create',
        repo: 'fasrun/repo-b',
        title: 'feat(repo-b): service consumer',
        body: 'Consumes shared contract from repo-a.',
        headBranch: `fasrun/${workId}/attempt-1`,
        baseBranch: 'main',
        dependsOn: [{ repo: 'fasrun/repo-a', pullNumber: prANum }],
        linkedPullRequests: [
          { repo: 'fasrun/repo-a', pullNumber: prANum, order: 1 },
          { repo: 'fasrun/repo-b', order: 2, dependsOnRepos: ['fasrun/repo-a'] },
          { repo: 'fasrun/repo-c', order: 3, dependsOnRepos: ['fasrun/repo-b'] },
        ],
      },
    });
    const prBNum = prB.externalNumber!;
    expect(simulator.getPullRequest('fasrun/repo-b', prBNum)?.body).toContain(
      `Depends-On: fasrun/repo-a#${String(prANum)}`,
    );
    expect(simulator.getPullRequest('fasrun/repo-b', prBNum)?.body).toContain('## Multi-Repo Merge Order');

    const prC = await writeback.executeWriteback({
      orgId,
      integrationId,
      idempotencyKey: `code-pr:${workId}:fasrun/repo-c`,
      actorId: 'usr_trigger',
      payload: {
        actionKind: 'code_pull_request_create',
        repo: 'fasrun/repo-c',
        title: 'feat(repo-c): portal consumer',
        body: 'Consumes service API from repo-b.',
        headBranch: `fasrun/${workId}/attempt-1`,
        baseBranch: 'main',
        dependsOn: [{ repo: 'fasrun/repo-b', pullNumber: prBNum }],
      },
    });
    const prCNum = prC.externalNumber!;

    // Inject merge failure on repo-b AFTER repo-a succeeds!
    simulator.injectMergeFailure('fasrun/repo-b', prBNum, 'Branch protection check rejected merge on repo-b');

    // Pass scrambled order [repo-c, repo-b, repo-a] to prove topological DAG sorting!
    const result = await coordinator.executeMultiRepoMerge({
      orgId,
      workId,
      actorId: 'usr_approver',
      requestId: 'req_multi_merge',
      pullRequests: [
        {
          repo: 'fasrun/repo-c',
          pullNumber: prCNum,
          integrationId,
          dependsOnRepos: ['fasrun/repo-b'],
          independentReviewApproved: true,
          mergeApproved: true,
          ciPassed: true,
        },
        {
          repo: 'fasrun/repo-b',
          pullNumber: prBNum,
          integrationId,
          dependsOnRepos: ['fasrun/repo-a'],
          independentReviewApproved: true,
          mergeApproved: true,
          ciPassed: true,
        },
        {
          repo: 'fasrun/repo-a',
          pullNumber: prANum,
          integrationId,
          dependsOnRepos: [],
          independentReviewApproved: true,
          mergeApproved: true,
          ciPassed: true,
        },
      ],
    });

    // Strict topological order A -> B -> C; halts at B, never rolls back A, skips C, transitions to needs_human!
    expect(result.orderedRepos).toEqual(['fasrun/repo-a', 'fasrun/repo-b', 'fasrun/repo-c']);
    expect(result.status).toBe('needs_human');
    expect(result.rolledBack).toBe(false);
    expect(result.mergedPrs.map((m) => `${m.repo}#${String(m.pullNumber)}`)).toEqual([
      `fasrun/repo-a#${String(prANum)}`,
    ]);
    expect(result.failedPr?.repo).toBe('fasrun/repo-b');
    expect(result.failedPr?.pullNumber).toBe(prBNum);
    expect(result.pendingPrs).toEqual([{ repo: 'fasrun/repo-c', pullNumber: prCNum }]);
    expect(result.needsHumanSummary).toContain('fasrun/repo-a');
    expect(result.needsHumanSummary).toContain('fasrun/repo-b');
    expect(result.needsHumanSummary).toContain('fasrun/repo-c');

    // Verify simulator ground truth: repo-a stays MERGED (no rollback), repo-b & repo-c remain unmerged!
    expect(simulator.getPullRequest('fasrun/repo-a', prANum)?.merged).toBe(true);
    expect(simulator.getPullRequest('fasrun/repo-b', prBNum)?.merged).toBe(false);
    expect(simulator.getPullRequest('fasrun/repo-c', prCNum)?.merged).toBe(false);
    expect(simulator.getMergedOrder().map((m) => m.repo)).toEqual(['fasrun/repo-a']);

    // Verify PostgreSQL audit trail captured partial failure & needs_human transition!
    const auditRecords = (await audit.list?.(orgId)) ?? [];
    expect(auditRecords.some((r) => r.action === 'connect.merge.repo_completed')).toBe(true);
    expect(auditRecords.some((r) => r.action === 'connect.merge.partial_failure_needs_human')).toBe(true);
  });
});
