import { createIdentityDirectoryRepository } from '@fasrun/plugin-identity-backend';
import { createDatabaseService } from '@fasrun/backend-defaults';
// End-to-end PostgreSQL + RLS + Core + Connect Gateway + Simulator integration tests for SF-9 T005 (R-connect-009, TC-EXT-001, TC-EXT-002).
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { createLocalFileStorage, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { MCP_PROTOCOL_VERSION_TARGET } from '@fasrun/plugin-entry-common';
import {
  CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
  type InternalInboxSubmitResult,
  type WebhookDeliveryRecord,
  type WebhookSubscriptionRecord,
} from '@fasrun/plugin-connect-common';
import {
  CONNECT_INTERNAL_TOKEN_HEADER,
  createHttpExternalCheckAdapter,
  createHttpWebhookGatewayClient,
  parseMasterKeyring,
  registerExternalCheckInternalRoutes,
  registerWebhookGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import {
  createAiReviewStepEntry,
  createCheckPipelineService,
  createDataFlowEngine,
  createStepCatalogRegistry,
  createTwoPhaseController,
  filterPlanningContextRefs,
} from '@fasrun/plugin-orchestration-backend';
import {
  createExternalCheckSimulator,
  createTestDatabase,
  createWebhookReceiverStub,
  type TestDatabase,
} from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

describe('SF-9 T005 connect extensibility E2E (PostgreSQL + RLS + Gateway + Simulators)', () => {
  let db: TestDatabase;
  let coreHost: CoreHost;
  let gatewayServer: FastifyInstance;
  let externalCheckSim: Awaited<ReturnType<typeof createExternalCheckSimulator>>;
  let webhookReceiver: Awaited<ReturnType<typeof createWebhookReceiverStub>>;
  let storageDir: string;

  const orgId = newId('org');
  const otherOrgId = newId('org');
  const otherMemberId = newId('mem');
  const adminMemberId = newId('mem');
  let teamId: string;
  const internalToken = `int-token-${randomBytes(12).toString('hex')}`;
  const webhookSigningSecret = `test-wh-key-${randomBytes(16).toString('hex')}`;
  const adminBearer = 'admin-e2e-token-t005';
  const otherOrgAdminBearer = 'other-org-admin-token-t005';
  const retryDelaysMs: number[] = [];

  beforeAll(async () => {
    db = await createTestDatabase(inject('fasrunPostgres'));
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    const tenantPool = new pg.Pool({ connectionString: db.appUrl });
    try {
      const directory = createIdentityDirectoryRepository(createDatabaseService(tenantPool, 'identity'));
      for (const id of [orgId, otherOrgId])
        await directory.createOrganization({
          id,
          name: id,
          slug: id.toLowerCase().replace('_', '-'),
          createdBy: 'sys',
        });
      await directory.createMember({
        orgId: otherOrgId,
        id: otherMemberId,
        name: 'Other',
        email: 'other@example.test',
        createdBy: 'sys',
      });
      teamId = (await directory.createTeam({ orgId, name: 'Billing', slug: 'billing', createdBy: 'sys' })).id;
      await directory.createMember({
        orgId,
        id: adminMemberId,
        name: 'Billing maintainer',
        email: 'billing@example.net',
        createdBy: 'sys',
      });
      await directory.addMemberToTeam({ orgId, teamId, memberId: adminMemberId, createdBy: 'sys' });
    } finally {
      await tenantPool.end();
    }
    storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t005-storage-'));

    externalCheckSim = await createExternalCheckSimulator({
      initialVerdict: {
        status: 'fail',
        checkName: 'xinghe-portal-scorecard',
        summary: 'Scorecard score 58/100 below minimum 80',
        reason: 'MISSING_OWNERSHIP_METADATA',
      },
    });
    webhookReceiver = await createWebhookReceiverStub({
      signingSecret: webhookSigningSecret,
      failFirstCount: 1,
      failureStatusCode: 503,
    });

    // Edge connect-gateway process holding MASTER_KEY locally (zero DB access)
    const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
    gatewayServer = Fastify();
    registerWebhookGatewayInternalRoutes(gatewayServer, { internalToken, keyring });
    const scorecardAdapter = createHttpExternalCheckAdapter({
      key: 'xinghe-scorecard',
      displayName: 'Xinghe Developer Portal Scorecard',
      endpointUrl: externalCheckSim.evaluateUrl,
    });
    registerExternalCheckInternalRoutes(gatewayServer, {
      internalToken,
      externalCheckService: {
        registerAdapter: () => {},
        listAdapters: () => [{ key: scorecardAdapter.key, displayName: scorecardAdapter.displayName }],
        evaluateChecks: async (input) => {
          const result = await scorecardAdapter.evaluate({
            orgId: input.orgId,
            workId: input.workId,
            repo: input.repo,
            ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
          });
          return {
            passed: result.status !== 'fail',
            results: [result],
            blockingFailures: result.status === 'fail' ? [result] : [],
            summaryMarkdown: `${result.checkName}: ${result.status}`,
          };
        },
      },
    });
    const gatewayUrl = await gatewayServer.listen({ host: '127.0.0.1', port: 0 });

    const auth: AuthService = {
      authenticate(credential) {
        if (credential === adminBearer) {
          return Promise.resolve({
            principalId: adminMemberId,
            memberId: adminMemberId,
            orgId,
            kind: 'member',
            actorDisplay: 'Org Admin',
          });
        }
        if (credential === otherOrgAdminBearer) {
          return Promise.resolve({
            principalId: otherMemberId,
            memberId: otherMemberId,
            orgId: otherOrgId,
            kind: 'member',
            actorDisplay: 'Other Org Admin',
          });
        }
        return Promise.reject(new Error('invalid token'));
      },
      authorize: () => Promise.resolve({ allowed: true }),
    };

    coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_STORAGE_DIR: storageDir,
      },
      logger: pino({ level: 'silent' }),
      auth,
      externalCheckAdapters: [scorecardAdapter],
      webhookGatewayClient: createHttpWebhookGatewayClient({
        connectGatewayUrl: gatewayUrl,
        internalToken,
      }),
      webhookRetrySleepFn: (delayMs) => {
        retryDelaysMs.push(delayMs);
        return Promise.resolve();
      },
    });
    await coreHost.backend.start();
  });

  afterAll(async () => {
    await coreHost?.stop().catch(() => undefined);
    await gatewayServer?.close().catch(() => undefined);
    await externalCheckSim?.close().catch(() => undefined);
    await webhookReceiver?.close().catch(() => undefined);
    await db?.drop().catch(() => undefined);
    if (storageDir) rmSync(storageDir, { recursive: true, force: true });
  });

  it('TC-EXT-001 blocks PR merge on external check fail with external link, passes after fix, and isolates ticket image/video as media_attachment DataRef', async () => {
    // 1. Register an integration row in connect schema for inbox ingestion
    const integrationRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/internal/connect/v1/integrations',
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
      payload: {
        orgId,
        provider: 'jira',
        name: 'Xinghe Jira',
        scope: ['PROJ'],
        config: { siteUrl: 'https://jira.xinghe.local' },
        healthStatus: 'healthy',
        envelopes: [],
        actorId: adminMemberId,
      },
    });
    expect(integrationRes.statusCode).toBe(201);
    const integrationId = integrationRes.json<{ id: string }>().id;

    // 2. Submit ticket containing image and video links via /internal/connect/v1/inbox
    const inboxRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/internal/connect/v1/inbox',
      headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
      payload: {
        orgId,
        integrationId,
        provider: 'jira',
        deliveryId: 'jira-dlv-media-001',
        eventType: 'jira:issue_created',
        payloadSummary: { key: 'PROJ-404' },
        workItem: {
          repo: 'xinghe/billing-api',
          externalId: 'PROJ-404',
          externalNumber: 404,
          kind: 'issue',
          title: 'Checkout crashes on Safari',
          bodyText:
            'Steps to reproduce:\n![screenshot](https://files.xinghe.local/bug.png)\nVideo: https://files.xinghe.local/repro.mp4',
          authorExternalId: 'ext_alice',
          state: 'open',
          assignees: [],
          labels: ['bug'],
        },
      },
    });
    expect(inboxRes.statusCode).toBe(200);
    const inboxBody = inboxRes.json<InternalInboxSubmitResult>();
    expect(inboxBody.inserted).toBe(true);
    expect(inboxBody.mediaAttachmentRefs).toHaveLength(2);
    expect(inboxBody.mediaAttachmentRefs?.map((m) => m.mediaKind).sort()).toEqual(['image', 'video']);
    for (const ref of inboxBody.mediaAttachmentRefs ?? []) {
      expect(ref.kind).toBe('media_attachment');
      expect(ref.trust).toBe('untrusted');
      expect(ref.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(ref.dataRef).toMatch(/^ref:\/\/connect\/media_attachment\//);
    }

    // 3. Verify sanitized body stored in DataRef does NOT contain raw media URLs, and planner context filters media_attachment refs
    const storedBodyBytes = (await coreHost.connectDataRef!.read(inboxBody.bodyDataRef!)) as Uint8Array;
    const bodyText = Buffer.from(storedBodyBytes).toString('utf8');
    expect(bodyText).not.toContain('bug.png');
    expect(bodyText).not.toContain('repro.mp4');
    expect(bodyText).toContain('[media_attachment:1]');

    const filtered = filterPlanningContextRefs([
      ...(inboxBody.mediaAttachmentRefs ?? []).map((m) => ({ dataRef: m.dataRef, kind: m.kind })),
      { dataRef: 'ref://orchestration/spec_requirements/req-1@' + 'a'.repeat(64), kind: 'spec_requirements' },
    ]);
    expect(filtered.allowedRefs).toHaveLength(1);
    expect(filtered.excludedMediaRefs).toHaveLength(2);

    // Confirm TwoPhaseController physically rejects media_attachment if injected into confirmedSpecRefs
    const dataFlowEngine = createDataFlowEngine({
      repository: coreHost.orchestrationRepository,
      fileStorage: createLocalFileStorage(storageDir),
      audit: { record: () => Promise.resolve() },
    });
    const controller = createTwoPhaseController({
      repository: coreHost.orchestrationRepository,
      dataFlowEngine,
      authz: { check: () => Promise.resolve({ allowed: true }) } as never,
      authorizationService: {
        getRecord: () =>
          Promise.resolve({
            id: newId('auth'),
            orgId,
            policyVersion: 'v1',
            scopeType: 'project',
            scopeRefId: 'prj_1',
            requestStrength: 'explicit',
            matchedRule: 'builtin.work.create',
            principalId: adminMemberId,
            source: 'workbench',
            grantedPermissions: ['work.create'],
            receiveScope: ['prj_1'],
            revokedAt: null,
            revokedBy: null,
            revokeReason: null,
            createdAt: new Date().toISOString(),
            createdBy: adminMemberId,
          }),
      } as never,
      planner: { plan: () => Promise.reject(new Error('not called')) },
      audit: { record: () => Promise.resolve() },
    });
    await expect(
      controller.buildTrustedPlannerContext({
        orgId,
        work: {
          workKey: 'WRK-1001',
          workSeq: 1001,
          id: newId('wrk'),
          orgId,
          projectId: 'prj_1',
          sourceEventKey: 'k',
          title: 't',
          workType: 'bug',
          source: 'external_ticket',
          callMode: 'team_api',
          teamId: null,
          repo: 'xinghe/billing-api',
          processTemplateId: null,
          scheduleRuleId: null,
          dispatchPriority: 0,
          status: 'front_running',
          phase: 'front',
          triggerMemberId: adminMemberId,
          authorizationRecordId: newId('auth'),
          currentCfvId: null,
          replanCount: 0,
          maxReplans: 2,
          pendingHumanItems: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          createdBy: adminMemberId,
          version: 1,
        },
        workflowVersion: 'wf-1',
        envTemplateVersion: 'env-1',
        confirmedSpecRefs: [{ layer: 'requirements', dataRef: inboxBody.mediaAttachmentRefs![0]!.dataRef }],
      }),
    ).rejects.toThrow(/media attachment/i);

    // 4. Evaluate external check via HTTP API & check pipeline: fail blocks merge with detailsUrl, pass allows merge
    const { id: workId } = await coreHost.orchestrationRepository.insertWork({
      orgId,
      projectId: 'prj_billing',
      sourceEventKey: newId('evt'),
      title: 'Billing external checks',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: adminMemberId,
      authorizationRecordId: newId('auth'),
      createdBy: adminMemberId,
      teamId,
      repo: 'xinghe/billing-api',
    });
    const failEvalRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/connect/v1/external-checks/evaluate',
      headers: { authorization: `Bearer ${adminBearer}` },
      payload: { workId, repo: 'xinghe/billing-api', pullNumber: 77 },
    });
    expect(failEvalRes.statusCode).toBe(200);
    const failEvalBody = failEvalRes.json<{
      passed: boolean;
      results: Array<{ status: string; detailsUrl?: string }>;
    }>();
    expect(failEvalBody.passed).toBe(false);
    expect(failEvalBody.results[0]?.status).toBe('fail');
    expect(failEvalBody.results[0]?.detailsUrl).toContain(externalCheckSim.baseUrl);

    const stepCatalog = createStepCatalogRegistry();
    stepCatalog.registerStep(
      createAiReviewStepEntry({
        getReviewer: () => ({ review: () => Promise.resolve({ findings: [] }) }),
      }),
    );
    const pipeline = createCheckPipelineService({
      stepCatalog,
      externalCheckRunner: async (input) => {
        const res = await coreHost.externalCheckService.evaluateChecks({
          orgId: input.orgId,
          workId: input.workId,
          repo: input.repo,
          ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
          actorId: input.actorId,
          requestId: input.requestId,
        });
        return res.results;
      },
    });

    const blockedOutcome = await pipeline.runCheckPipeline({
      orgId,
      workId,
      repo: 'xinghe/billing-api',
      pullNumber: 77,
      attemptNumber: 1,
      actorId: adminMemberId,
      requestId: newId('req'),
      ciPassed: true,
      changedFiles: ['src/checkout.ts'],
      diff: '+ fix',
    });
    expect(blockedOutcome.passed).toBe(false);
    expect(blockedOutcome.stage).toBe('external_checks');
    expect(blockedOutcome.externalChecks?.ok).toBe(false);
    expect(blockedOutcome.externalChecks?.results[0]?.detailsUrl).toContain(externalCheckSim.baseUrl);

    // Fix & flip simulator to pass
    externalCheckSim.setVerdict({
      status: 'pass',
      checkName: 'xinghe-portal-scorecard',
      summary: 'Scorecard score 91/100 meets release gate',
    });
    const passedOutcome = await pipeline.runCheckPipeline({
      orgId,
      workId,
      repo: 'xinghe/billing-api',
      pullNumber: 77,
      attemptNumber: 2,
      actorId: adminMemberId,
      requestId: newId('req'),
      ciPassed: true,
      changedFiles: ['src/checkout.ts', 'catalog-info.yaml'],
      diff: '+ owner: team-billing',
    });
    expect(passedOutcome.passed).toBe(true);
    expect(passedOutcome.stage).toBe('completed');
    expect(passedOutcome.externalChecks?.ok).toBe(true);
  });

  it('TC-EXT-002 authenticates service account with Idempotency-Key across Open API & MCP and delivers HMAC CloudEvents 1.0 with 503 retry + dedup', async () => {
    // 1. Create service account and issue scoped token (work.create, work.view)
    const sa = await coreHost.serviceAccountService.createServiceAccount({
      orgId,
      payload: {
        name: 'External CI Orchestrator',
        scopeType: 'organization',
        scopeRefId: orgId,
        description: 'Triggers works from external release workflow',
      },
      actorId: adminMemberId,
      requestId: newId('req'),
    });
    const issued = await coreHost.serviceAccountService.issueToken({
      orgId,
      serviceAccountId: sa.id,
      payload: {
        scopes: ['work.create', 'work.view'],
        expiresInDays: 30,
      },
      actorId: adminMemberId,
      requestId: newId('req'),
    });
    const saToken = issued.plaintextToken;

    // 2. Call Open API POST /api/orchestration/v1/works TWICE with same Idempotency-Key
    const idemKey = 'ext-workflow-run-2026-001';
    const workPayload = {
      teamId,
      projectId: 'prj_billing',
      repo: 'xinghe/billing-api',
      title: 'Automated release prep from external workflow',
      goal: 'Prepare release notes and bump version',
      workType: 'maintenance',
      callMode: 'team_api',
    };
    await coreHost.knowledgeService.upsertRepoSetting({
      orgId: orgId,
      actorId: 'sys',
      requestId: newId('req'),
      payload: { repo: workPayload.repo, teamId: workPayload.teamId, autonomyLevel: 'L1' },
    });
    const firstCreate = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: {
        authorization: `Bearer ${saToken}`,
        'idempotency-key': idemKey,
      },
      payload: workPayload,
    });
    expect(firstCreate.statusCode).toBe(201);
    const firstWorkId = firstCreate.json<{ work: { id: string } }>().work.id;

    const secondCreate = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: {
        authorization: `Bearer ${saToken}`,
        'idempotency-key': idemKey,
      },
      payload: workPayload,
    });
    expect(secondCreate.statusCode).toBe(201);
    expect(secondCreate.headers['idempotency-replayed']).toBe('true');
    const secondWorkId = secondCreate.json<{ work: { id: string } }>().work.id;
    expect(secondWorkId).toBe(firstWorkId);

    // Durable DB-level deduplication (bypassing HTTP memory cache, e.g. after restart) also returns the exact same work
    const dbReplay = await coreHost.teamOrchestrationService.createWorkFromWorkbench({
      orgId,
      triggerMemberId: sa.id,
      principalKind: 'service',
      grantedScopes: ['work.create', 'work.view'],
      idempotencyKey: idemKey,
      requestId: newId('req'),
      payload: {
        ...workPayload,
        workType: 'maintenance',
        callMode: 'team_api',
        maxReplans: 3,
      },
    });
    expect(dbReplay.deduplicated).toBe(true);
    expect(dbReplay.work.id).toBe(firstWorkId);

    // work.view permits listing, but a service token without team membership cannot enumerate team work.
    const listWorksRes = await coreHost.backend.server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/works',
      headers: { authorization: `Bearer ${saToken}` },
    });
    expect(listWorksRes.statusCode).toBe(200);
    const worksList = listWorksRes.json<{ items: Array<{ id: string }> }>().items;
    expect(worksList.some((w) => w.id === firstWorkId)).toBe(false);
    const teamWorks = await coreHost.orchestrationRepository.listWorks(orgId, { visibleTeamIds: [workPayload.teamId] });
    expect(teamWorks.filter((w) => w.id === firstWorkId)).toHaveLength(1);

    // Service account calling MCP orchestration.start_work twice with same Idempotency-Key creates only one work
    const mcpIdemKey = 'ext-mcp-run-2026-002';
    const mcpBody = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'orchestration.start_work',
        arguments: {
          teamId: workPayload.teamId,
          projectId: 'prj_billing',
          repo: 'xinghe/billing-api',
          title: 'MCP Service Account Idempotent Work',
          goal: 'Verify MCP idempotency',
        },
      },
    };
    const mcpFirst = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/mcp',
      headers: {
        authorization: `Bearer ${saToken}`,
        'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
        'idempotency-key': mcpIdemKey,
      },
      payload: mcpBody,
    });
    expect(mcpFirst.statusCode).toBe(200);
    const mcpFirstJson = mcpFirst.json<{
      result?: { structuredContent?: { work?: { id?: string } }; content?: Array<{ text: string }> };
    }>();
    const mcpFirstWorkId =
      mcpFirstJson.result?.structuredContent?.work?.id ??
      (JSON.parse(mcpFirstJson.result?.content?.[0]?.text ?? '{}') as { work?: { id?: string } }).work?.id;
    expect(mcpFirstWorkId, `MCP response: ${mcpFirst.body}`).toMatch(/^wrk_/);

    const mcpSecond = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/mcp',
      headers: {
        authorization: `Bearer ${saToken}`,
        'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
        'idempotency-key': mcpIdemKey,
      },
      payload: mcpBody,
    });
    expect(mcpSecond.statusCode).toBe(200);
    const mcpSecondJson = mcpSecond.json<{
      result?: { structuredContent?: { work?: { id?: string } }; content?: Array<{ text: string }> };
    }>();
    const mcpSecondWorkId =
      mcpSecondJson.result?.structuredContent?.work?.id ??
      (JSON.parse(mcpSecondJson.result?.content?.[0]?.text ?? '{}') as { work?: { id?: string } }).work?.id;
    expect(mcpSecondWorkId).toBe(mcpFirstWorkId);

    // 3. Register CloudEvents 1.0 HMAC webhook subscription via HTTP API (encrypted inside connect-gateway)
    const subRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/connect/v1/webhook-subscriptions',
      headers: { authorization: `Bearer ${adminBearer}` },
      payload: {
        name: 'External Workflow Status Callback',
        targetUrl: webhookReceiver.webhookUrl,
        eventTypes: [CLOUDEVENT_WORK_STATUS_CHANGED_TYPE],
        signingSecret: webhookSigningSecret,
        maxAttempts: 4,
        initialBackoffMs: 20,
      },
    });
    expect(subRes.statusCode).toBe(201);
    const subscription = subRes.json<{ subscription: WebhookSubscriptionRecord }>().subscription;
    expect(subscription.secretFingerprint).toMatch(/^sha256:/);

    // Verify PostgreSQL stores ONLY encrypted envelope (zero plaintext secret) and enforces org RLS
    const rawPool = new pg.Pool({ connectionString: db.ownerUrl });
    try {
      const dbRow = await rawPool.query<{ secret_ciphertext: string; secret_encrypted_dek: string }>(
        'SELECT secret_ciphertext, secret_encrypted_dek FROM connect.webhook_subscription WHERE id = $1',
        [subscription.id],
      );
      expect(dbRow.rowCount).toBe(1);
      expect(String(dbRow.rows[0]?.secret_ciphertext)).not.toContain(webhookSigningSecret);
      expect(String(dbRow.rows[0]?.secret_encrypted_dek).length).toBeGreaterThan(10);
    } finally {
      await rawPool.end();
    }

    // Other org cannot see this org's webhook subscriptions (RLS isolation)
    const otherOrgList = await coreHost.backend.server.inject({
      method: 'GET',
      url: '/api/connect/v1/webhook-subscriptions',
      headers: { authorization: `Bearer ${otherOrgAdminBearer}` },
    });
    expect(otherOrgList.statusCode).toBe(200);
    expect(otherOrgList.json<{ count: number }>().count).toBe(0);

    // 4. Dispatch work status change event -> attempt 1 gets 503, retries with exponential backoff, attempt 2 succeeds with 200
    const eventId = newId('evt');
    const dispatchRes = await coreHost.backend.server.inject({
      method: 'POST',
      url: '/api/connect/v1/webhook-subscriptions/dispatch',
      headers: { authorization: `Bearer ${adminBearer}` },
      payload: {
        eventId,
        workId: firstWorkId,
        projectId: 'prj_billing',
        repo: 'xinghe/billing-api',
        previousStatus: 'front_running',
        status: 'completed',
        phase: 'execution',
      },
    });
    expect(dispatchRes.statusCode).toBe(200);
    const deliveries = dispatchRes.json<{ deliveries: WebhookDeliveryRecord[] }>().deliveries;
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]?.status).toBe('delivered');
    expect(deliveries[0]?.attemptCount).toBe(2);
    expect(deliveries[0]?.lastStatusCode).toBe(200);
    expect(deliveries[0]?.workflowId).toBe(`wh-deliver:${subscription.id}:${eventId}`);
    expect(retryDelaysMs).toEqual([20]);

    // Verify receiver saw 503 -> 200 with valid HMAC signature, CloudEvents 1.0 schema, and stable event ID for dedup
    expect(webhookReceiver.attempts).toHaveLength(2);
    expect(webhookReceiver.attempts[0]?.statusCodeReturned).toBe(503);
    expect(webhookReceiver.attempts[1]?.statusCodeReturned).toBe(200);
    expect(webhookReceiver.attempts[0]?.signatureValid).toBe(true);
    expect(webhookReceiver.attempts[1]?.signatureValid).toBe(true);
    expect(webhookReceiver.attempts[0]?.eventId).toBe(eventId);
    expect(webhookReceiver.attempts[1]?.eventId).toBe(eventId);
    expect(webhookReceiver.attempts[1]?.parsedBody['specversion']).toBe('1.0');
    expect(webhookReceiver.attempts[1]?.parsedBody['id']).toBe(eventId);
    expect(webhookReceiver.attempts[1]?.parsedBody['type']).toBe(CLOUDEVENT_WORK_STATUS_CHANGED_TYPE);
    expect(webhookReceiver.uniqueAcceptedEventIds.size).toBe(1);
    const base = '/api/connect/v1/webhook-subscriptions/' + subscription.id;
    const headers = { authorization: 'Bearer ' + adminBearer };
    const retry = () =>
      coreHost.backend.server.inject({
        method: 'POST',
        headers,
        url: base + '/deliveries/' + deliveries[0]!.id + '/retry',
        payload: {},
      });
    expect((await retry()).statusCode).toBe(409);
    const pool = new pg.Pool({ connectionString: db.ownerUrl });
    try {
      await pool.query("UPDATE connect.webhook_delivery SET status='failed',delivered_at=NULL WHERE id=$1", [
        deliveries[0]!.id,
      ]);
    } finally {
      await pool.end();
    }
    const replayed = await retry();
    expect(replayed.statusCode, replayed.body).toBe(200);
    expect(webhookReceiver.attempts.at(-1)?.signatureValid).toBe(true);
    expect(webhookReceiver.attempts.at(-1)?.eventId).toBe(eventId);
    expect((await retry()).statusCode).toBe(409);
    expect(
      (
        await coreHost.backend.server.inject({
          method: 'DELETE',
          url: base,
          headers: { authorization: 'Bearer ' + otherOrgAdminBearer },
        })
      ).statusCode,
    ).not.toBe(200);
    expect((await coreHost.backend.server.inject({ method: 'DELETE', url: base, headers })).statusCode).toBe(200);
  });
});
