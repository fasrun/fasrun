// Dual-host integration tests for idempotent outbound writeback (query-before-write fallback) & reconciliation (SF-5 T009, D-9).
// TC-CONNECT-005 — R-connect-003.S1: repeated writeback with identical idempotencyKey creates only 1 GitHub comment and returns same ID.
// TC-CONNECT-006 — R-connect-003.S2: mid-crash after GitHub PR creation before local receipt is recovered via branch query-before-write fallback.
// TC-CONNECT-007 — R-connect-004.S1: reconciliation backfills dropped webhook issue & PR APPROVED review via inbox dedup pipeline.
// TC-CONNECT-008 — R-connect-004.S2: re-running reconciliation (even from epoch) emits 0 duplicate events and creates 0 duplicate items.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  authProviderRegistryRef,
  createBackend,
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  type Backend,
} from '@fasrun/backend-defaults';
import { createBackendPlugin } from '@fasrun/backend-plugin-api';
import { isId } from '@fasrun/contracts-core';
import connectPlugin, {
  createConnectGatewayService,
  createCoreConnectWritebackService,
  createHttpConnectStoreClient,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import connectGithubModule, { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import {
  CONNECT_EVENT_TOPICS,
  type ExternalIntegration,
  type NormalizedConnectDomainEvent,
  type ReconcileRepositoryResult,
} from '@fasrun/plugin-connect-common';
import {
  createAuthzService,
  createDirectoryService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  createGitHubSimulator,
  createTestDatabase,
  type GitHubSimulatorHttpServer,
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
const simServers: GitHubSimulatorHttpServer[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(simServers.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(connectBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setupWritebackDualHost() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
  pools.push(appPool, ownerPool);

  const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t009-'));
  tempDirs.push(storageDir);

  const internalToken = randomBytes(24).toString('hex');
  const masterKeyB64 = randomBytes(32).toString('base64');

  // 1) Local GitHub simulator HTTP server strictly on 127.0.0.1
  const simulator = createGitHubSimulator({ webhookSecret: `whsec-${randomBytes(16).toString('hex')}` });
  const simHttp = await simulator.startHttpServer();
  simServers.push(simHttp);

  // 2) Real fasrun-core-svc backed by PostgreSQL
  const coreHost = createCoreHost({
    env: {
      FASRUN_METRICS_TOKEN: 'local-metrics-collector',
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

  // 3) Real identity AuthzService
  const identityDb = createDatabaseService(appPool, 'identity');
  const audit = createPostgresAuditService(appPool);
  const directory = createDirectoryService({
    repository: createIdentityDirectoryRepository(identityDb),
    audit,
  });
  const authz = createAuthzService({
    repository: createRbacRepository(identityDb),
    audit,
  });

  const { id: orgId } = await createIdentityDirectoryRepository(identityDb).createOrganization({
    name: '对账测试',
    slug: 'reconcile-test',
    createdBy: 'sys',
  });
  const admin = await directory.createMember({
    orgId,
    name: 'Organization Admin',
    email: 'admin-wb@example.com',
    actorId: 'sys',
  });
  await authz.assignRole({
    orgId,
    memberId: admin.id,
    roleCode: 'org_admin',
    scopeType: 'organization',
    scopeRefId: orgId,
    actorId: 'sys',
    requestId: 'req-wb-admin',
  });

  // 4) Real fasrun-connect-svc backend (ZERO DATABASE_URL) listening on 127.0.0.1
  const authProvider = createIdentityAuthProvider({ authzService: authz });
  const connectBackend = createBackend({
    component: 'connect',
    env: {
      FASRUN_CONNECT_CORE_URL: coreUrl,
      FASRUN_CONNECT_INTERNAL_TOKEN: internalToken,
      FASRUN_CONNECT_MASTER_KEY: `v1:${masterKeyB64}`,
    },
    logger: silent,
  });
  connectBackends.push(connectBackend);
  connectBackend.add(connectPlugin);
  connectBackend.add(connectGithubModule);
  connectBackend.add(
    createBackendPlugin({
      pluginId: 'test-auth-wire',
      register(env) {
        env.registerInit({
          deps: { registry: authProviderRegistryRef },
          init({ registry }) {
            registry.setProvider({
              authenticate: (cred) => Promise.resolve({ principalId: cred, orgId, kind: 'member' }),
              authorize: (input) => authProvider.authorize!(input),
            });
          },
        });
      },
    }),
  );

  // Register internal gateway endpoints on fasrun-connect-svc for control-plane writeback & reconcile calls
  const gatewayService = createConnectGatewayService({
    keyring: parseMasterKeyring(`v1:${masterKeyB64}`),
    storeClient: createHttpConnectStoreClient({ coreUrl, internalToken }),
    providers: new Map([['github', GITHUB_PROVIDER_ADAPTER]]),
  });
  registerConnectGatewayInternalRoutes(connectBackend.server, {
    resolveGateway: () => gatewayService,
    internalToken,
  });

  await connectBackend.start();
  await connectBackend.server.listen({ host: '127.0.0.1', port: 0 });
  const connectPort = (connectBackend.server.server.address() as AddressInfo).port;
  const connectUrl = `http://127.0.0.1:${String(connectPort)}`;

  // Register GitHub App pointing at simulator HTTP baseUrl
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const regRes = await connectBackend.server.inject({
    method: 'POST',
    url: '/api/connect/v1/integrations',
    headers: { authorization: `Bearer ${admin.id}` },
    payload: {
      provider: 'github',
      name: 'sim-writeback-github',
      scope: ['acme/app'],
      config: { appId: '77', installationId: '88', apiBaseUrl: simHttp.baseUrl },
      secrets: {
        private_key: privateKey,
        webhook_secret: simulator.webhookSecret,
      },
    },
  });
  expect(regRes.statusCode).toBe(201);
  const integration = regRes.json<ExternalIntegration>();

  // Control-plane ConnectWritebackService client (what orchestration & spec invoke on fasrun-core-svc)
  const writebackService = createCoreConnectWritebackService({
    connectGatewayUrl: connectUrl,
    internalToken,
  });

  return { orgId, admin, integration, simulator, coreHost, connectBackend, writebackService, ownerPool };
}

describe('Idempotent outbound writebacks & periodic reconciliation (R-connect-003, R-connect-004, D-9)', () => {
  it('TC-CONNECT-005 executes issue comment writeback once for repeated calls with the same idempotencyKey', async () => {
    const { orgId, admin, integration, simulator, writebackService } = await setupWritebackDualHost();

    const issue = simulator.createIssue({
      repo: 'acme/app',
      title: 'Fix payment retry',
      body: 'Details',
      authorLogin: 'alice',
    });

    const idempotencyKey = `wrk_01:front:ack:hash1`;
    const first = await writebackService.executeWriteback({
      orgId,
      integrationId: integration.id,
      idempotencyKey,
      actorId: admin.id,
      payload: {
        actionKind: 'issue_comment',
        repo: 'acme/app',
        issueNumber: issue.number,
        body: 'Work accepted by Fasrun.',
      },
    });
    expect(isId('wbk', first.receiptId)).toBe(true);
    expect(first.deduplicated).toBe(false);
    expect(first.recoveredViaFallbackQuery).toBe(false);

    // Repeat with exact same idempotencyKey -> returns recorded receipt with ZERO extra GitHub POSTs
    const second = await writebackService.executeWriteback({
      orgId,
      integrationId: integration.id,
      idempotencyKey,
      actorId: admin.id,
      payload: {
        actionKind: 'issue_comment',
        repo: 'acme/app',
        issueNumber: issue.number,
        body: 'Work accepted by Fasrun.',
      },
    });
    expect(second.deduplicated).toBe(true);
    expect(second.externalObjectId).toBe(first.externalObjectId);
    expect(second.receiptId).toBe(first.receiptId);

    // GitHub simulator strictly received ONLY 1 comment creation
    expect(simulator.getIssueComments('acme/app', issue.number)).toHaveLength(1);
    const postCommentCalls = simulator.requests.filter(
      (r) => r.method === 'POST' && r.path === `/repos/acme/app/issues/${String(issue.number)}/comments`,
    );
    expect(postCommentCalls).toHaveLength(1);
  });

  it('TC-CONNECT-006 recovers via query-before-write fallback when PR creation succeeded externally before local receipt was saved', async () => {
    const { orgId, admin, integration, simulator, writebackService } = await setupWritebackDualHost();

    // Inject mid-crash fault: GitHub commits the PR, then throws HTTP 500 BEFORE connect receives response or stores receipt.
    simulator.failNextWriteAfterCommit('simulated crash after external PR commit');

    const idempotencyKey = `wrk_02:front:spec_open_pr:hash9`;
    await expect(
      writebackService.executeWriteback({
        orgId,
        integrationId: integration.id,
        idempotencyKey,
        actorId: admin.id,
        payload: {
          actionKind: 'pull_request_create',
          repo: 'acme/app',
          title: 'Spec PR: SF-5 payment retry',
          body: 'Proposed spec delta',
          headBranch: 'spec/sf-5-work-02',
          baseBranch: 'main',
          requestedReviewers: ['req-reviewer'],
        },
      }),
    ).rejects.toThrow();

    // PR #1 exists on GitHub, yet NO local writeback_receipt exists yet.
    expect(simulator.getPullRequests('acme/app')).toHaveLength(1);

    // Retry with exact same idempotencyKey -> adapter queries by headBranch first, reuses existing PR #1 without creating a 2nd PR!
    const recovered = await writebackService.executeWriteback({
      orgId,
      integrationId: integration.id,
      idempotencyKey,
      actorId: admin.id,
      payload: {
        actionKind: 'pull_request_create',
        repo: 'acme/app',
        title: 'Spec PR: SF-5 payment retry',
        body: 'Proposed spec delta',
        headBranch: 'spec/sf-5-work-02',
        baseBranch: 'main',
        requestedReviewers: ['req-reviewer'],
      },
    });
    expect(recovered.recoveredViaFallbackQuery).toBe(true);
    expect(recovered.deduplicated).toBe(false);
    expect(recovered.externalNumber).toBe(simulator.getPullRequests('acme/app')[0]!.number);
    expect(simulator.getPullRequests('acme/app')).toHaveLength(1);

    // Subsequent retry hits the persisted local receipt directly
    const third = await writebackService.executeWriteback({
      orgId,
      integrationId: integration.id,
      idempotencyKey,
      actorId: admin.id,
      payload: {
        actionKind: 'pull_request_create',
        repo: 'acme/app',
        title: 'Spec PR: SF-5 payment retry',
        body: 'Proposed spec delta',
        headBranch: 'spec/sf-5-work-02',
        baseBranch: 'main',
      },
    });
    expect(third.deduplicated).toBe(true);
    expect(third.externalObjectId).toBe(recovered.externalObjectId);
  });

  it('TC-CONNECT-007 and TC-CONNECT-008 backfill dropped webhooks via reconciliation and emit 0 duplicates on repeat runs', async () => {
    const { admin, integration, simulator, coreHost, connectBackend, ownerPool } = await setupWritebackDualHost();

    const workItemEvents: NormalizedConnectDomainEvent[] = [];
    const reviewEvents: NormalizedConnectDomainEvent[] = [];
    coreHost.connectEvents!.subscribe(CONNECT_EVENT_TOPICS.WORK_ITEM_UPSERTED, (payload) => {
      workItemEvents.push(payload as NormalizedConnectDomainEvent);
      return Promise.resolve();
    });
    coreHost.connectEvents!.subscribe(CONNECT_EVENT_TOPICS.PR_REVIEW_SUBMITTED, (payload) => {
      reviewEvents.push(payload as NormalizedConnectDomainEvent);
      return Promise.resolve();
    });

    // Create an issue assigned to Fasrun AND a spec PR with an APPROVED review — drop BOTH webhooks so inbox is empty!
    const missedIssue = simulator.createIssue({
      repo: 'acme/app',
      title: 'Dropped webhook issue',
      body: 'Never delivered via webhook',
      authorLogin: 'alice',
      assignees: ['fasrun-bot'],
      updatedAt: '2026-12-08T05:00:00.000Z',
    });
    simulator.dropWebhook(simulator.createWebhookDelivery('issues', { issue: missedIssue }));

    const specPr = simulator.createPullRequest({
      repo: 'acme/app',
      title: 'Spec PR: dropped review',
      body: 'Spec delta',
      headBranch: 'spec/sf-5-dropped',
      baseBranch: 'main',
      authorLogin: 'fasrun-bot',
      updatedAt: '2026-12-08T05:01:00.000Z',
    });
    const missedReview = simulator.submitReview({
      repo: 'acme/app',
      pullNumber: specPr.number,
      authorLogin: 'design-reviewer',
      state: 'APPROVED',
      body: 'LGTM',
      submittedAt: '2026-12-08T05:02:00.000Z',
    });
    simulator.dropWebhook(simulator.createWebhookDelivery('pull_request_review', { review: missedReview }));
    expect(simulator.droppedDeliveries).toHaveLength(2);

    // TC-CONNECT-007: trigger reconciliation via HTTP API on fasrun-connect-svc
    const run1Res = await connectBackend.server.inject({
      method: 'POST',
      url: `/api/connect/v1/integrations/${integration.id}/reconcile`,
      headers: { authorization: `Bearer ${admin.id}` },
      payload: { repo: 'acme/app' },
    });
    expect(run1Res.statusCode, run1Res.body).toBe(200);
    expect((await coreHost.backend.server.inject('/metrics')).statusCode).toBe(401);
    const scrape = await coreHost.backend.server.inject({
      url: '/metrics',
      headers: { authorization: 'Bearer local-metrics-collector' },
    });
    expect(scrape.statusCode).toBe(200);
    expect(scrape.body).toContain('fasrun_domain_event_outbox_pending');
    expect(scrape.body).not.toContain('org_');
    const tracked = await ownerPool.query(
      "SELECT status,progress FROM governance.async_task WHERE owner_member_id=$1 AND kind='connector_reconcile'",
      [admin.id],
    );
    expect(tracked.rows).toContainEqual({ status: 'succeeded', progress: 100 });
    const run1 = run1Res.json<ReconcileRepositoryResult>();
    expect(run1.inspectedCount).toBe(3); // issue + PR + review
    expect(run1.emittedCount).toBe(3);
    expect(run1.deduplicatedCount).toBe(0);

    // Both missed issue and missed APPROVED review were backfilled into unified domain events!
    expect(workItemEvents.some((e) => e.externalNumber === missedIssue.number && e.kind === 'issue')).toBe(true);
    expect(
      reviewEvents.some(
        (e) =>
          e.externalNumber === specPr.number &&
          e.reviewState === 'APPROVED' &&
          e.authorExternalId === 'design-reviewer',
      ),
    ).toBe(true);

    // Cursor was persisted in PostgreSQL
    const cursorRows = await ownerPool.query<{ last_run_status: string; last_run_events_emitted: number }>(
      'SELECT last_run_status, last_run_events_emitted FROM connect.reconciliation_cursor WHERE integration_id = $1 AND repo = $2',
      [integration.id, 'acme/app'],
    );
    expect(cursorRows.rows).toHaveLength(1);
    expect(cursorRows.rows[0]).toMatchObject({ last_run_status: 'ok', last_run_events_emitted: 3 });

    const countBeforeRun2 = { workItems: workItemEvents.length, reviews: reviewEvents.length };

    // TC-CONNECT-008: immediately re-run reconciliation (forcing sinceIso back to epoch!) -> ZERO duplicate events!
    const run2Res = await connectBackend.server.inject({
      method: 'POST',
      url: `/api/connect/v1/integrations/${integration.id}/reconcile`,
      headers: { authorization: `Bearer ${admin.id}` },
      payload: { repo: 'acme/app', sinceIso: new Date(0).toISOString() },
    });
    expect(run2Res.statusCode).toBe(200);
    const run2 = run2Res.json<ReconcileRepositoryResult>();
    expect(run2.inspectedCount).toBe(3);
    expect(run2.emittedCount).toBe(0);
    expect(run2.deduplicatedCount).toBe(3);

    expect(workItemEvents).toHaveLength(countBeforeRun2.workItems);
    expect(reviewEvents).toHaveLength(countBeforeRun2.reviews);
  });
});
