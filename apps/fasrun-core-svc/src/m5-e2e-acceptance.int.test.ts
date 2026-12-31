import { platformMember } from './platform-fixture.js';
// M5 Full-Chain End-to-End Acceptance Test covering ALL 8 P3 Use Cases
// (UC-10, UC-17, UC-23, UC-28, UC-29, UC-30, UC-31, UC-33) across Core + Connect Gateway + Portal Web +
// Local Simulators + Real PostgreSQL RLS (SF-9 T010, D-1..D-8, TC-TEAM-004).
// ZERO external network calls; every server & simulator binds strictly to 127.0.0.1 ephemeral ports.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import {
  PLUGIN_PLATFORM_SERVICE_NAMES,
  type AuthService,
  type CapabilityInvocationContext,
  type PluginManifest,
} from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  createHttpExternalCheckAdapter,
  createHttpWebhookGatewayClient,
  parseMasterKeyring,
  registerExternalCheckInternalRoutes,
  registerWebhookGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import {
  CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
  type WebhookDeliveryRecord,
  type WebhookSubscriptionRecord,
} from '@fasrun/plugin-connect-common';
import { MCP_PROTOCOL_VERSION_TARGET } from '@fasrun/plugin-entry-common';
import type { PluginInstallationRecord, PluginReviewRequestRecord } from '@fasrun/plugin-governance-common';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import type {
  PersonalActivityResponse,
  PersonalAnalyticsResponse,
  PersonalCostsResponse,
  UsageInsightReport,
} from '@fasrun/plugin-insight-common';
import {
  MISSING_TEST_LABEL,
  type CodeMapQueryResult,
  type ContextSourceRecord,
  type KnowledgeChangeProposalRecord,
  type LegacyRepoOnboardingResult,
  type RetrospectiveRecord,
  type WeeklyRetrospectiveReport,
} from '@fasrun/plugin-knowledge-common';
import {
  createAiReviewStepEntry,
  createCheckPipelineService,
  createStepCatalogRegistry,
  filterPlanningContextRefs,
  type AutoApproveAndEnqueueInput,
} from '@fasrun/plugin-orchestration-backend';
import type { MergeRiskEvaluationResult } from '@fasrun/plugin-orchestration-common';
import {
  computeContentSha256,
  createCapabilityRegistry,
  createInProcessPluginRunner,
  createPluginLifecycleManager,
  signPluginDigest,
  type InstalledPluginBundle,
} from '@fasrun/plugin-runtime';
import {
  createExternalCheckSimulator,
  createExternalContextSimulator,
  createPluginTestHost,
  createTestDatabase,
  createWebhookReceiverStub,
  XINGHE_M5_EXPECTED_INSIGHT_METRICS,
  XINGHE_M5_USAGE_DATES,
  XINGHE_M5_USAGE_SOURCE_RECORDS,
  XINGHE_MEMBER_IDS,
  XINGHE_TEAM_IDS,
  type TestDatabase,
} from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const PORTAL_SERVER = fileURLToPath(new URL('../../fasrun-portal-web/dist/server/index.mjs', import.meta.url));
const DEV_CLI_BIN = fileURLToPath(new URL('../../fasrun-dev-cli/bin/run.js', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const coreHosts: CoreHost[] = [];
const fastifyServers: FastifyInstance[] = [];
const childProcs: ChildProcess[] = [];
const closers: Array<() => Promise<void>> = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    childProcs.splice(0).map(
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
  await Promise.all(fastifyServers.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(closers.splice(0).map((fn) => fn().catch(() => undefined)));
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

async function runNodeCli(
  scriptPath: string,
  args: readonly string[],
  cwd: string,
): Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, [scriptPath, ...args], {
      cwd,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    proc.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
    });
    proc.once('exit', (code) => {
      resolve({ exitCode: code ?? 1, stdout, stderr });
    });
  });
}

describe('SF-9 T010: M5 Full-Chain End-to-End Acceptance across all 8 P3 Use Cases (TC-TEAM-004)', () => {
  it('TC-TEAM-004 verifies UC-10, UC-17, UC-23, UC-28, UC-29, UC-30, UC-31, and UC-33 end-to-end across Core + Connect Gateway + Portal + Local Simulators + PostgreSQL RLS', async () => {
    // ── 0. Boot Testcontainers PostgreSQL, run ALL migrations, seed Xinghe Tech + isolated Org B ──
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 12 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const idDb = createDatabaseService(appPool, 'identity');
    const dirRepo = createIdentityDirectoryRepository(idDb);
    const authz = createAuthzService({
      repository: createRbacRepository(idDb),
      authorizationRepository: createAuthorizationRepository(idDb),
      audit,
    });

    const orgA = await dirRepo.createOrganization({ name: '星河科技', slug: 'xinghe-m5-e2e', createdBy: 'sys' });
    const orgB = await dirRepo.createOrganization({ name: '天枢隔离组织', slug: 'tianshu-m5-e2e', createdBy: 'sys' });

    const teamProduct = await dirRepo.createTeam({
      orgId: orgA.id,
      name: '产品研发组',
      slug: 'product-dev',
      createdBy: 'sys',
    });
    const teamSecurity = await dirRepo.createTeam({
      orgId: orgA.id,
      name: '质量安全组',
      slug: 'quality-sec',
      createdBy: 'sys',
    });
    const teamInfra = await dirRepo.createTeam({
      orgId: orgA.id,
      name: '基础架构组',
      slug: 'infra-ops',
      createdBy: 'sys',
    });
    const teamB = await dirRepo.createTeam({
      orgId: orgB.id,
      name: '天枢研发组',
      slug: 'tianshu-dev',
      createdBy: 'sys',
    });

    const orgAdmin = await dirRepo.createMember({
      orgId: orgA.id,
      name: '陈明远',
      email: 'chen@xinghe.test',
      createdBy: 'sys',
    });
    const secAdmin = await dirRepo.createMember({
      orgId: orgA.id,
      name: '许志伟',
      email: 'xu@xinghe.test',
      createdBy: 'sys',
    });
    const teamLead = await dirRepo.createMember({
      orgId: orgA.id,
      name: '周景行',
      email: 'zhou@xinghe.test',
      createdBy: 'sys',
    });
    const memberLu = await dirRepo.createMember({
      orgId: orgA.id,
      name: '陆明川',
      email: 'lu@xinghe.test',
      createdBy: 'sys',
    });
    const purePlatformAdmin = await platformMember(idDb);
    const orgBAdmin = await dirRepo.createMember({
      orgId: orgB.id,
      name: '外组管理',
      email: 'orgb@tianshu.test',
      createdBy: 'sys',
    });

    await dirRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamProduct.id, memberId: teamLead.id, createdBy: 'sys' });
    await dirRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamProduct.id, memberId: memberLu.id, createdBy: 'sys' });
    await dirRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamSecurity.id, memberId: secAdmin.id, createdBy: 'sys' });

    for (const [orgId, memberId, roleCode, scopeType, scopeRefId] of [
      [orgA.id, orgAdmin.id, 'org_admin', 'organization', orgA.id],
      [orgA.id, secAdmin.id, 'security_admin', 'organization', orgA.id],
      [orgA.id, teamLead.id, 'team_lead', 'team', teamProduct.id],
      [orgA.id, memberLu.id, 'member', 'team', teamProduct.id],
      [orgB.id, orgBAdmin.id, 'org_admin', 'organization', orgB.id],
    ] as const) {
      await authz.assignRole({
        orgId,
        memberId,
        roleCode,
        scopeType,
        scopeRefId,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }

    // ── Start local 127.0.0.1 simulators & edge Connect Gateway (ZERO external calls, ZERO DB on gateway) ──
    const externalCheckSim = await createExternalCheckSimulator({
      initialVerdict: {
        status: 'fail',
        checkName: 'xinghe-portal-scorecard',
        summary: 'Scorecard 58/100 below release threshold 80',
        reason: 'MISSING_OWNERSHIP_METADATA',
      },
    });
    closers.push(() => externalCheckSim.close());

    const contextSim = await createExternalContextSimulator({ expectedBearerToken: 'm5-e2e-diag-token' });
    closers.push(() => contextSim.close());

    const webhookSigningSecret = `wh-e2e-${randomBytes(16).toString('hex')}`;
    const webhookReceiver = await createWebhookReceiverStub({
      signingSecret: webhookSigningSecret,
      failFirstCount: 1,
      failureStatusCode: 503,
    });
    closers.push(() => webhookReceiver.close());

    const internalToken = `int-e2e-${randomBytes(12).toString('hex')}`;
    const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
    const connectGateway = Fastify();
    fastifyServers.push(connectGateway);
    registerWebhookGatewayInternalRoutes(connectGateway, { internalToken, keyring });
    const scorecardAdapter = createHttpExternalCheckAdapter({
      key: 'xinghe-scorecard',
      displayName: 'Xinghe Scorecard',
      endpointUrl: externalCheckSim.evaluateUrl,
    });
    registerExternalCheckInternalRoutes(connectGateway, {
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
    const gatewayUrl = await connectGateway.listen({ host: '127.0.0.1', port: 0 });

    const mergeQueueEvents: AutoApproveAndEnqueueInput[] = [];
    const retryDelaysMs: number[] = [];
    const storageDir = makeTempDir('fasrun-m5-e2e-storage-');
    let serviceAccountId = '';
    let serviceAccountBearer = '';

    const memberTokens = new Map<string, { orgId: string; memberId: string; teamId?: string }>([
      ['tok-org-admin', { orgId: orgA.id, memberId: orgAdmin.id }],
      ['tok-sec-admin', { orgId: orgA.id, memberId: secAdmin.id, teamId: teamSecurity.id }],
      ['tok-team-lead', { orgId: orgA.id, memberId: teamLead.id, teamId: teamProduct.id }],
      ['tok-member-lu', { orgId: orgA.id, memberId: memberLu.id, teamId: teamProduct.id }],
      ['tok-platform-admin', { orgId: purePlatformAdmin.orgId, memberId: purePlatformAdmin.id }],
      ['tok-orgb-admin', { orgId: orgB.id, memberId: orgBAdmin.id }],
    ]);

    const auth: AuthService = {
      authenticate(credential) {
        if (serviceAccountBearer && credential === serviceAccountBearer) {
          return Promise.resolve({
            principalId: serviceAccountId,
            kind: 'service' as const,
            orgId: orgA.id,
            scopes: ['work.create', 'work.view'],
          });
        }
        const hit = memberTokens.get(credential);
        if (!hit) return Promise.reject(new Error('unauthorized'));
        return Promise.resolve({
          principalId: hit.memberId,
          kind: 'member' as const,
          memberId: hit.memberId,
          orgId: hit.orgId,
        });
      },
      async authorize(input) {
        if (input.permission === 'authenticated') return { allowed: true };
        if (input.principal.kind === 'service') {
          const allowed = (input.principal.scopes ?? []).includes(input.permission);
          return { allowed, ...(allowed ? {} : { reason: 'missing service account scope' }) };
        }
        const entry = [...memberTokens.values()].find((v) => v.memberId === input.principal.memberId);
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: {
            orgId: input.principal.orgId,
            ...(entry?.teamId ? { teamId: entry.teamId } : {}),
          },
          requestId: newId('req'),
        });
        return {
          allowed: decision.allowed,
          ...(decision.reason !== undefined ? { reason: decision.reason } : {}),
        };
      },
    };

    const coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_DATA_DIR: storageDir,
      },
      logger: silent,
      auth,
      externalCheckAdapters: [scorecardAdapter],
      webhookGatewayClient: createHttpWebhookGatewayClient({
        connectGatewayUrl: gatewayUrl,
        internalToken,
      }),
      webhookRetrySleepFn: (ms) => {
        retryDelaysMs.push(ms);
        return Promise.resolve();
      },
      onAutoApproveAndEnqueueMerge: (ev) => {
        mergeQueueEvents.push(ev);
        return Promise.resolve({ enqueued: true });
      },
      resolveContextSourceGatewayCredential: () => Promise.resolve('m5-e2e-diag-token'),
    });
    coreHosts.push(coreHost);
    await coreHost.backend.start();
    const server = coreHost.backend.server;

    // ═════════════════════════════════════════════════════════════════════════
    // UC-17 (R-platform-023): Third-party plugin governance SoD + runtime isolation & rollback
    // ═════════════════════════════════════════════════════════════════════════
    const pluginManifest = {
      name: 'xinghe-scorecard-wasm',
      version: '1.0.0',
      publisher: 'xinghe-eng',
      runtimeMode: 'wasm_sandbox' as const,
      compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
      configSchema: [
        {
          key: 'minScore',
          type: 'number' as const,
          description: 'Minimum pass score',
          defaultValue: 80,
          scopes: ['organization', 'team'] as const,
          overridable: true,
        },
      ],
      permissionPoints: [{ code: 'scorecard.run', displayName: '运行评分卡', description: 'Run scorecard check' }],
      permissions: {
        platformServices: ['config', 'outbound', 'audit'] as const,
        outboundDomains: ['scorecard.xinghe.test'],
        dataCategories: ['work'] as const,
        fileStorageQuotaBytes: 4096,
        publishEvents: [] as const,
        subscribeEvents: [] as const,
      },
      integrity: { contentSha256: 'a'.repeat(64), publisherSignature: 'sig-xinghe-v1' },
    };

    const plgReqRes = await server.inject({
      method: 'POST',
      url: '/api/governance/v1/plugins/requests',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        kind: 'install',
        source: 'npm',
        artifactRef: '@xinghe/scorecard-wasm@1.0.0',
        manifest: pluginManifest,
      },
    });
    expect(plgReqRes.statusCode).toBe(201);
    const createdPlgReq = plgReqRes.json<{ request: PluginReviewRequestRecord }>().request;
    expect(createdPlgReq.requiresSecurityReview).toBe(true);

    // Org admin cannot bypass independent security review -> 403
    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/api/governance/v1/plugins/requests/${createdPlgReq.id}/approve`,
          headers: { authorization: 'Bearer tok-org-admin' },
          payload: { decision: 'approve' },
        })
      ).statusCode,
    ).toBe(403);

    // Independent security_admin completes security review -> 200
    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/api/governance/v1/plugins/requests/${createdPlgReq.id}/security-review`,
          headers: { authorization: 'Bearer tok-sec-admin' },
          payload: { decision: 'approve', notes: 'WASM sandbox manifest & egress whitelist verified' },
        })
      ).statusCode,
    ).toBe(200);

    // Org admin approves -> installed, then enable -> start
    const plgApproveRes = await server.inject({
      method: 'POST',
      url: `/api/governance/v1/plugins/requests/${createdPlgReq.id}/approve`,
      headers: { authorization: 'Bearer tok-org-admin' },
      payload: {
        decision: 'approve',
        permissionGrants: [{ permissionCode: 'scorecard.run', roles: ['team_lead', 'member'] }],
      },
    });
    expect(plgApproveRes.statusCode).toBe(200);
    const installedPlg = plgApproveRes.json<{ installation: PluginInstallationRecord }>().installation;
    expect(installedPlg.status).toBe('installed');

    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/api/governance/v1/plugins/${installedPlg.id}/lifecycle`,
          headers: { authorization: 'Bearer tok-org-admin' },
          payload: { action: 'enable' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: `/api/governance/v1/plugins/${installedPlg.id}/lifecycle`,
          headers: { authorization: 'Bearer tok-org-admin' },
          payload: { action: 'start' },
        })
      ).statusCode,
    ).toBe(200);

    // Cross-org RLS: Org B sees only its own built-ins
    const orgBPlugins = await server.inject({
      method: 'GET',
      url: '/api/governance/v1/plugins',
      headers: { authorization: 'Bearer tok-orgb-admin' },
    });
    expect(orgBPlugins.statusCode).toBe(200);
    expect(
      orgBPlugins.json<{ items: { manifest: { builtIn?: boolean } }[] }>().items.every((p) => p.manifest.builtIn),
    ).toBe(true);

    // 11 platform services isolation (zero-plaintext secret ref, egress whitelist block) + upgrade failure auto-rollback
    const rtSha = computeContentSha256(Buffer.from('xinghe-scorecard-v1', 'utf8'));
    const rtManifestV1: PluginManifest = {
      name: 'xinghe-scorecard-rt',
      version: '1.0.0',
      publisher: 'xinghe-eng',
      packages: [{ name: '@xinghe/scorecard-rt', role: 'backend-module' }],
      compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
      runtimeMode: 'in_process',
      capabilities: [
        {
          capabilityId: 'xinghe.scorecard.check',
          extensionPoint: 'external.check',
          contractVersion: '1.0',
          methodMap: { evaluate: 'evaluate' },
        },
      ],
      configSchema: [
        {
          key: 'minScore',
          type: 'number',
          description: 'Minimum pass score',
          defaultValue: 80,
          scopes: ['organization', 'team'],
          overridable: true,
        },
      ],
      permissionPoints: [{ code: 'scorecard.run', displayName: '运行评分卡', description: 'Run scorecard' }],
      permissions: {
        platformServices: [...PLUGIN_PLATFORM_SERVICE_NAMES],
        dataCategories: ['work'],
        dataLabels: ['internal'],
        outboundDomains: ['scorecard.xinghe.test'],
        fileStorageQuotaBytes: 4096,
        publishEvents: [],
        subscribeEvents: [],
        registeredSteps: [],
        extensionPoints: ['external.check'],
      },
      lifecycleHooks: ['install', 'enable', 'start', 'stop', 'disable', 'uninstall', 'upgrade'],
      integrity: {
        contentSha256: rtSha,
        publisherSignature: signPluginDigest(rtSha, 'test-signing-key'),
        algorithm: 'hmac-sha256',
      },
    };
    const testHost = createPluginTestHost({
      manifest: rtManifestV1,
      activeOrgId: orgA.id,
      secrets: { scorecard_token: 'super-secret-value' },
    });
    const secretRef = await testHost.services.secrets.getSecretRef('scorecard_token');
    expect(secretRef).toContain('scorecard_token');
    expect(secretRef).not.toContain('super-secret-value');
    await expect(
      testHost.services.outbound.fetch({
        url: 'https://evil.unapproved.test/exfil',
        method: 'GET',
      }),
    ).rejects.toThrow(/whitelist|not allowed|blocked|domain/i);

    const capRegistry = createCapabilityRegistry();
    const runtimeManager = createPluginLifecycleManager({
      orgId: orgA.id,
      services: testHost.services,
      registry: capRegistry,
    });
    const makeRtBundle = (manifest: PluginManifest, healthy: boolean): InstalledPluginBundle => ({
      manifest,
      runner: createInProcessPluginRunner({
        manifest,
        services: testHost.services,
        builtin: true,
        methods: { evaluate: () => ({ status: 'pass', version: manifest.version }) },
      }),
      hooks: {
        healthCheck: () =>
          Promise.resolve({
            healthy,
            ...(!healthy ? { detail: 'post-upgrade health check failed' } : {}),
          }),
      },
    });
    await runtimeManager.install(makeRtBundle(rtManifestV1, true));
    await runtimeManager.enable('xinghe-scorecard-rt');
    await runtimeManager.start('xinghe-scorecard-rt');

    // Upgrade with failing healthCheck -> auto-rolls back to 1.0.0!
    const upgradeOutcome = await runtimeManager.upgrade(
      'xinghe-scorecard-rt',
      makeRtBundle({ ...rtManifestV1, version: '1.1.0' }, false),
    );
    expect(upgradeOutcome.rolledBack).toBe(true);
    expect(runtimeManager.getState('xinghe-scorecard-rt')?.version).toBe('1.0.0');

    // ═════════════════════════════════════════════════════════════════════════
    // UC-23 (R-platform-024): Apache-2.0 SDKs, CLI --attach production guard & single-major transition notice
    // ═════════════════════════════════════════════════════════════════════════
    for (const sdkDir of ['packages/plugin-sdk-wasm', 'packages/plugin-sdk-container', 'packages/create-plugin']) {
      const pkg = JSON.parse(readFileSync(join(REPO, sdkDir, 'package.json'), 'utf8')) as { license: string };
      expect(pkg.license).toBe('Apache-2.0');
      expect(existsSync(join(REPO, sdkDir, 'LICENSE'))).toBe(true);
    }

    // Single-major transition 1.0 -> 2.0 executes seamlessly and exposes deprecationEndVersion
    const transitionRegistry = createCapabilityRegistry();
    transitionRegistry.setCurrentExtensionPointVersion('connect.ticket_system', '2.0');
    transitionRegistry.registerContractTransitionAdapter({
      extensionPoint: 'connect.ticket_system',
      fromContractVersion: '1.0',
      toContractVersion: '2.0',
      deprecationEndVersion: '3.0.0',
      adaptInput: (_m, input) => ({ ticketKey: (input as { issueKey: string }).issueKey }),
      adaptOutput: (_m, output) => ({
        id: (output as { externalId: string }).externalId,
        adaptedFromMajor: 1,
      }),
    });
    transitionRegistry.registerCapability({
      pluginName: 'legacy-ticket-plugin',
      pluginVersion: '1.4.2',
      capabilityId: 'legacy.ticket',
      extensionPoint: 'connect.ticket_system',
      contractVersion: '1.0',
      invoke: (_m, input) => Promise.resolve({ externalId: (input as { ticketKey: string }).ticketKey }),
    });
    const invCtx: CapabilityInvocationContext = {
      orgId: orgA.id,
      requestId: newId('req'),
      caller: {
        orgId: orgA.id,
        principalId: orgAdmin.id,
        memberId: orgAdmin.id,
        roles: ['org_admin'],
        grantedPermissions: [],
      },
    };
    const transitionResult = await transitionRegistry.invokeCapability<{ id: string; adaptedFromMajor: number }>(
      'connect.ticket_system',
      'legacy.ticket',
      'fetchTicket',
      { issueKey: 'XH-M5-900' },
      invCtx,
    );
    expect(transitionResult).toEqual({ id: 'XH-M5-900', adaptedFromMajor: 1 });
    const depNotices = transitionRegistry.getPluginDeprecationNotices('legacy-ticket-plugin');
    expect(depNotices).toHaveLength(1);
    expect(depNotices[0]?.deprecationEndVersion).toBe('3.0.0');

    // `fasrun plugin dev --attach` MUST reject production environment with exit code 3 (run on temp copy so repo stays clean)
    const cliWorkDir = makeTempDir('fasrun-m5-cli-');
    const tempPluginDir = join(cliWorkDir, 'example-ticket-wasm');
    cpSync(join(REPO, 'packages/cli-templates/examples/example-ticket-wasm'), tempPluginDir, { recursive: true });
    const attachProdRes = await runNodeCli(
      DEV_CLI_BIN,
      ['plugin', 'dev', '--dir', tempPluginDir, '--attach', 'https://prod.fasrun.internal', '--envKind', 'production'],
      cliWorkDir,
    );
    expect(attachProdRes.exitCode).toBe(3);

    // ═════════════════════════════════════════════════════════════════════════
    // UC-10 (R-orchestration-011): Proactive work rules, 3-tier receive mode & observation triage loop
    // ═════════════════════════════════════════════════════════════════════════
    const billing = await coreHost.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
      payload: { repo: 'xinghe/billing-api', teamId: teamProduct.id, autonomyLevel: 'L1' },
    });
    const proRuleRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/rules',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        teamId: teamProduct.id,
        projectId: billing.id,
        name: 'P1 缺陷主动分诊',
        sourceSystem: 'jira',
        repoPattern: 'xinghe/*',
        matchLabels: ['bug-auto'],
        matchFields: { severity: 'P1' },
        processTemplateId: 'tpl_bugfix',
        priority: 100,
      },
    });
    expect(proRuleRes.statusCode).toBe(201);

    // Default observe mode records observation (does NOT create work)
    const obsEvRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        teamId: teamProduct.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-M5-101',
        repo: 'xinghe/billing-api',
        title: '月结账单导出精度截断',
        labels: ['bug-auto'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(obsEvRes.statusCode).toBe(200);
    expect(obsEvRes.json<{ decision: string }>().decision).toBe('observed');
    const obsId = obsEvRes.json<{ observation: { id: string } }>().observation.id;

    // Team cannot widen beyond org observe ceiling -> 422
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/orchestration/v1/proactive/policy',
          headers: { authorization: 'Bearer tok-team-lead' },
          payload: { scopeType: 'team', scopeRefId: teamProduct.id, mode: 'auto', orgAdminConfirmed: false },
        })
      ).statusCode,
    ).toBe(422);

    // Convert observation -> work with immutable human authorization record
    const convertRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/proactive/observations/${obsId}/convert`,
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: { workType: 'bug', note: '已确认生产缺陷，转为工作' },
    });
    expect(convertRes.statusCode).toBe(200);
    expect(convertRes.json<{ work: { source: string } }>().work.source).toBe('proactive');

    // Org admin confirms switching org ceiling to auto -> writes orchestration.proactive_mode.changed audit
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/orchestration/v1/proactive/policy',
          headers: { authorization: 'Bearer tok-org-admin' },
          payload: {
            scopeType: 'organization',
            scopeRefId: orgA.id,
            mode: 'auto',
            orgAdminConfirmed: true,
            confirmReason: '确认自动接收',
          },
        })
      ).statusCode,
    ).toBe(200);

    // ═════════════════════════════════════════════════════════════════════════
    // UC-29 (R-orchestration-012): Risk-graded auto-merge & ALL 5 mandatory manual guards
    // ═════════════════════════════════════════════════════════════════════════
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/orchestration/v1/merge-rules',
          headers: { authorization: 'Bearer tok-org-admin' },
          payload: {
            scopeType: 'organization',
            scopeRefId: orgA.id,
            name: '星河组织合并上限',
            ruleVersion: '1.0.0',
            mode: 'observe',
            maxRiskScore: 30,
            orgMaxThreshold: 30,
          },
        })
      ).statusCode,
    ).toBe(200);

    // 0 observations -> switching team to auto rejected with 422
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/orchestration/v1/merge-rules',
          headers: { authorization: 'Bearer tok-team-lead' },
          payload: { scopeType: 'team', scopeRefId: teamProduct.id, name: 'Team Auto', mode: 'auto', maxRiskScore: 25 },
        })
      ).statusCode,
    ).toBe(422);

    // Evaluate observation PR with negative AI delta -> clamped to 0, never lowers floor
    const obsMergeRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/merge-assessments/evaluate',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        workId: 'wrk_mrg_obs',
        teamId: teamProduct.id,
        repo: 'xinghe/billing-api',
        pullNumber: 201,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        changedFiles: ['src/copy.ts'],
        linesChanged: 12,
        testsAddedOrModified: true,
        aiReview: { findings: [], requestedScoreDelta: -15 },
      },
    });
    expect(obsMergeRes.statusCode).toBe(200);
    const obsMerge = obsMergeRes.json<MergeRiskEvaluationResult>();
    expect(obsMerge.assessment.decision).toBe('observed_candidate');
    expect(obsMerge.assessment.aiDelta).toBe(0);

    // Now team can switch to auto
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/orchestration/v1/merge-rules',
          headers: { authorization: 'Bearer tok-team-lead' },
          payload: {
            scopeType: 'team',
            scopeRefId: teamProduct.id,
            name: 'Xinghe-L3-LowRisk',
            ruleVersion: '2.1.0',
            mode: 'auto',
            maxRiskScore: 25,
            extraHighRiskPaths: ['migrations/'],
          },
        })
      ).statusCode,
    ).toBe(200);

    // Qualifying L3 low-risk code PR -> auto_approved + enqueued with rule name/version/score
    const l3AutoRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/merge-assessments/evaluate',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        workId: 'wrk_mrg_l3',
        teamId: teamProduct.id,
        repo: 'xinghe/billing-api',
        pullNumber: 202,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        changedFiles: ['src/utils/currency.ts'],
        linesChanged: 16,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: ['migrations/', 'auth/'],
      },
    });
    expect(l3AutoRes.statusCode).toBe(200);
    const l3Auto = l3AutoRes.json<MergeRiskEvaluationResult>();
    expect(l3Auto.assessment.decision).toBe('auto_approved');
    expect(l3Auto.assessment.enqueuedMergeQueue).toBe(true);
    expect(l3Auto.assessment.approvalComment).toContain('Xinghe-L3-LowRisk');
    expect(mergeQueueEvents).toHaveLength(1);

    // ALL 5 mandatory manual classes MUST be forced to manual_required (never enqueued)
    for (const guardCase of [
      { pullNumber: 203, prKind: 'spec', changedFiles: ['fasrun/specs/a/spec.md'] },
      { pullNumber: 204, prKind: 'code', changedFiles: ['.github/workflows/ci.yml'] },
      { pullNumber: 205, prKind: 'code', changedFiles: ['src/a.ts'], isUpstreamFork: true },
      { pullNumber: 206, prKind: 'code', changedFiles: ['migrations/0009_test.sql'] },
      {
        pullNumber: 207,
        prKind: 'code',
        changedFiles: ['src/a.ts'],
        multiRepoGroup: {
          groupId: 'mgrp_e2e_1',
          peers: [
            { repo: 'xinghe/billing-api', pullNumber: 207, eligibleForAutoMerge: true },
            {
              repo: 'xinghe/order-core',
              pullNumber: 208,
              eligibleForAutoMerge: false,
              reason: 'high_risk_path_touched',
            },
          ],
        },
      },
    ]) {
      const res = await server.inject({
        method: 'POST',
        url: '/api/orchestration/v1/merge-assessments/evaluate',
        headers: { authorization: 'Bearer tok-team-lead' },
        payload: {
          workId: `wrk_guard_${guardCase.pullNumber}`,
          teamId: teamProduct.id,
          repo: 'xinghe/billing-api',
          repoAutonomyLevel: 'L3',
          linesChanged: 5,
          testsAddedOrModified: true,
          ...guardCase,
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json<MergeRiskEvaluationResult>().assessment.decision).toBe('manual_required');
    }
    expect(mergeQueueEvents).toHaveLength(1); // none of the 5 guard PRs were enqueued

    // ═════════════════════════════════════════════════════════════════════════
    // UC-30 (R-connect-009): External checks, rich-media DataRef isolation, SA Idempotency-Key & CloudEvents HMAC webhook
    // ═════════════════════════════════════════════════════════════════════════
    // 1. Rich media isolation: media_attachment DataRef is strictly filtered out from planning context
    const storage = createLocalFileStorage(storageDir);
    await storage.put(`${orgA.id}/media/screenshot.png`, Buffer.from('fake-png-bytes'));
    const filteredRefs = filterPlanningContextRefs([
      {
        dataRef: `ref://${orgA.id}/media_attachment/${'a'.repeat(64)}`,
        kind: 'media_attachment',
      },
      {
        dataRef: `ref://${orgA.id}/spec/${'b'.repeat(64)}`,
        kind: 'spec',
      },
    ]);
    expect(filteredRefs.allowedRefs).toHaveLength(1);
    expect(filteredRefs.allowedRefs[0]?.kind).toBe('spec');
    expect(filteredRefs.excludedMediaRefs).toHaveLength(1);

    // 2. External check fail blocks pipeline with detailsUrl; pass unblocks
    const stepCatalog = createStepCatalogRegistry();
    stepCatalog.registerStep(
      createAiReviewStepEntry({ getReviewer: () => ({ review: () => Promise.resolve({ findings: [] }) }) }),
    );
    const checkPipeline = createCheckPipelineService({
      stepCatalog,
      externalCheckRunner: async (inp) => {
        const evaluated = await coreHost.externalCheckService.evaluateChecks({
          orgId: inp.orgId,
          workId: inp.workId,
          repo: inp.repo,
          ...(inp.pullNumber !== undefined ? { pullNumber: inp.pullNumber } : {}),
          actorId: inp.actorId,
          requestId: inp.requestId,
        });
        return evaluated.results;
      },
    });
    const extFailOutcome = await checkPipeline.runCheckPipeline({
      orgId: orgA.id,
      workId: newId('wrk'),
      repo: 'xinghe/billing-api',
      pullNumber: 301,
      attemptNumber: 1,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      ciPassed: true,
      changedFiles: ['src/a.ts'],
      diff: '+ ok',
    });
    expect(extFailOutcome.passed).toBe(false);
    expect(extFailOutcome.externalChecks?.results[0]?.detailsUrl).toContain(externalCheckSim.baseUrl);

    externalCheckSim.setVerdict({
      status: 'pass',
      checkName: 'xinghe-portal-scorecard',
      summary: 'Scorecard 92/100 passed',
    });
    const extPassOutcome = await checkPipeline.runCheckPipeline({
      orgId: orgA.id,
      workId: newId('wrk'),
      repo: 'xinghe/billing-api',
      pullNumber: 301,
      attemptNumber: 2,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      ciPassed: true,
      changedFiles: ['src/a.ts'],
      diff: '+ ok',
    });
    expect(extPassOutcome.passed).toBe(true);

    // 3. Real Service Account + Open API with Idempotency-Key creates exactly ONE work
    const sa = await coreHost.serviceAccountService.createServiceAccount({
      orgId: orgA.id,
      payload: {
        name: 'Xinghe External Workflow Orchestrator',
        scopeType: 'organization',
        scopeRefId: orgA.id,
        description: 'Triggers works from external workflow system',
      },
      actorId: orgAdmin.id,
      requestId: newId('req'),
    });
    const issuedSa = await coreHost.serviceAccountService.issueToken({
      orgId: orgA.id,
      serviceAccountId: sa.id,
      payload: { scopes: ['work.create', 'work.view'], expiresInDays: 30 },
      actorId: orgAdmin.id,
      requestId: newId('req'),
    });
    serviceAccountId = sa.id;
    serviceAccountBearer = issuedSa.plaintextToken;

    const saWorkPayload = {
      teamId: teamProduct.id,
      projectId: 'prj_billing',
      repo: 'xinghe/billing-api',
      title: '外部工作流幂等发起的工作',
      goal: 'Verify end-to-end service account idempotency',
      workType: 'feature',
      callMode: 'team_api',
    };
    await coreHost.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
      payload: { repo: saWorkPayload.repo, teamId: saWorkPayload.teamId, autonomyLevel: 'L1' },
    });
    const saWork1 = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: {
        authorization: `Bearer ${serviceAccountBearer}`,
        'idempotency-key': 'ext-workflow-run-999',
      },
      payload: saWorkPayload,
    });
    expect(saWork1.statusCode).toBe(201);
    const saWork1Body = saWork1.json<{ work: { id: string } }>();

    const saWork2 = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: {
        authorization: `Bearer ${serviceAccountBearer}`,
        'idempotency-key': 'ext-workflow-run-999',
      },
      payload: saWorkPayload,
    });
    expect(saWork2.statusCode).toBe(201);
    expect(saWork2.headers['idempotency-replayed']).toBe('true');
    const saWork2Body = saWork2.json<{ work: { id: string } }>();
    expect(saWork2Body.work.id).toBe(saWork1Body.work.id);

    // 4. CloudEvents 1.0 HMAC-SHA256 webhook subscription (integration.manage -> org_admin): 503 retry -> delivered with valid signature
    const whSubRes = await server.inject({
      method: 'POST',
      url: '/api/connect/v1/webhook-subscriptions',
      headers: { authorization: 'Bearer tok-org-admin' },
      payload: {
        name: 'Xinghe External Workflow Receiver',
        targetUrl: webhookReceiver.webhookUrl,
        signingSecret: webhookSigningSecret,
        eventTypes: [CLOUDEVENT_WORK_STATUS_CHANGED_TYPE],
        maxAttempts: 3,
        initialBackoffMs: 20,
      },
    });
    expect(whSubRes.statusCode).toBe(201);
    const whSub = whSubRes.json<{ subscription: WebhookSubscriptionRecord }>().subscription;
    expect(whSub.secretFingerprint).toMatch(/^sha256:/);

    const whEventId = newId('evt');
    const dispatchRes = await server.inject({
      method: 'POST',
      url: '/api/connect/v1/webhook-subscriptions/dispatch',
      headers: { authorization: 'Bearer tok-org-admin' },
      payload: {
        eventId: whEventId,
        workId: saWork1Body.work.id,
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
    expect(retryDelaysMs.length).toBeGreaterThanOrEqual(1);
    expect(webhookReceiver.attempts.some((r) => r.signatureValid)).toBe(true);

    // ═════════════════════════════════════════════════════════════════════════
    // UC-31 (R-knowledge-002, R-knowledge-003, R-spec-010): Code map, read-only diagnostics, onboarding, retro & archived design index
    // ═════════════════════════════════════════════════════════════════════════
    // 1. Deterministic trunk code map update (no LLM, content exclusion) + MCP query
    const updateMap = (repo: string) =>
      server.inject({
        method: 'POST' as const,
        url: '/api/knowledge/v1/code-map/update',
        headers: { authorization: 'Bearer tok-team-lead' },
        payload: {
          repo,
          branch: 'main',
          commitSha: 'm5e2e001',
          files: {
            'package.json': JSON.stringify({ scripts: { build: 'tsc', test: 'vitest run' } }),
            'src/billing/ledger.ts': 'export function settleLedger(n: number): number { return n; }',
            'src/billing/ledger.test.ts': '// TC-KNW-001 R-billing-001.S1\nimport { settleLedger } from "./ledger.js";',
          },
        },
      });

    // A bound repository accepts only a default-branch connector snapshot.
    expect((await updateMap(saWorkPayload.repo)).statusCode).toBe(403);
    // Import offline before binding the repository to the team that will query it via MCP.
    const offlineRepo = 'xinghe/billing-offline';
    const cmRes = await updateMap(offlineRepo);
    expect(cmRes.statusCode).toBe(200);
    await coreHost.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      payload: { repo: offlineRepo, teamId: teamProduct.id, autonomyLevel: 'L1' },
    });
    const mcpCmRes = await server.inject({
      method: 'POST',
      url: '/api/entry/v1/mcp',
      headers: {
        authorization: 'Bearer tok-team-lead',
        'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
      },
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'knowledge.query_code_map',
          arguments: { repo: offlineRepo, modulePath: 'src/billing' },
        },
      },
    });
    expect(mcpCmRes.statusCode).toBe(200);
    const mcpCm = mcpCmRes.json<{ result?: { structuredContent?: CodeMapQueryResult } }>().result?.structuredContent;
    expect(mcpCm?.modules[0]?.exportedSymbols[0]?.name).toBe('settleLedger');

    // 2. Read-only external diagnostic source: read OK + audited, write 403 denied
    const regDiagRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/context-sources',
      headers: { authorization: 'Bearer tok-org-admin' },
      payload: {
        name: 'Prod Error Diagnostics',
        sourceKind: 'diagnostic_errors',
        adapterKey: 'http-readonly',
        endpointUrl: contextSim.diagnosticUrl,
        integrationId: newId('int'),
        readOnly: true,
        cacheTtlSeconds: 60,
      },
    });
    expect(regDiagRes.statusCode).toBe(201);
    const diagSrc = regDiagRes.json<{ source: ContextSourceRecord }>().source;
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/knowledge/v1/context-sources/query',
          headers: { authorization: 'Bearer tok-team-lead' },
          payload: { sourceId: diagSrc.id, operation: 'read', query: 'CheckoutController', bypassCache: false },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/knowledge/v1/context-sources/query',
          headers: { authorization: 'Bearer tok-team-lead' },
          payload: { sourceId: diagSrc.id, operation: 'write', query: 'drop table', bypassCache: false },
        })
      ).statusCode,
    ).toBe(403);

    // 3. Legacy onboarding draft (72h timeout, missing-test tag) + retrospective & human-gated proposals + weekly report
    const onboardRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/onboarding/draft',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        repo: 'xinghe/legacy-erp',
        commitSha: 'legacy01',
        files: {
          'README.md': '# Legacy ERP',
          'src/leads/lead.ts': 'export function scoreLead(): number { return 1; }',
        },
      },
    });
    expect(onboardRes.statusCode).toBe(200);
    const onboarding = onboardRes.json<{ onboarding: LegacyRepoOnboardingResult }>().onboarding;
    expect(onboarding.gateTimeoutHours).toBe(72);
    expect(onboarding.capabilitySpecPrs.some((c) => c.markdown.includes(MISSING_TEST_LABEL))).toBe(true);

    const retroRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/retrospectives',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {
        workId: saWork1Body.work.id,
        repo: saWorkPayload.repo,
        workTitle: 'M5 E2E Archive Retrospective',
        repairReasons: ['Missing RLS negative test'],
        clarificationQuestions: ['Confirm rounding rule'],
        rejectionReasons: [],
        stageDurationsMs: { front: 1200, execution: 3600 },
        proposals: [
          {
            targetKind: 'fasfile',
            targetRef: 'xinghe/legacy-erp',
            title: 'Enforce RLS test rule',
            rationale: 'Prevent regression',
            proposedPayload: { fasfilePatch: 'review_rules:\n  - domain: security\n    severity: blocking' },
          },
        ],
      },
    });
    expect(retroRes.statusCode).toBe(201);
    const retroCreated = retroRes.json<{
      retrospective: RetrospectiveRecord;
      proposals: KnowledgeChangeProposalRecord[];
    }>();
    expect(retroCreated.proposals[0]?.status).toBe('proposed');
    const approveProposalRes = await server.inject({
      method: 'POST',
      url: `/api/knowledge/v1/change-proposals/${retroCreated.proposals[0]!.id}/approve`,
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: { reviewNote: 'Confirmed by lead' },
    });
    expect(approveProposalRes.statusCode).toBe(200);
    expect(
      approveProposalRes.json<{ proposal: KnowledgeChangeProposalRecord }>().proposal.appliedResult?.[
        'directlyModifiedMainBranch'
      ],
    ).toBe(false);

    const weeklyRes = await server.inject({
      method: 'POST',
      url: '/api/knowledge/v1/retrospectives/weekly-report',
      headers: { authorization: 'Bearer tok-team-lead' },
      payload: {},
    });
    expect(weeklyRes.statusCode).toBe(200);
    expect(weeklyRes.json<{ report: WeeklyRetrospectiveReport }>().report.opensCodePr).toBe(false);

    // 4. Archived design index by capability -> loaded as trusted_reference (advisory only)
    await coreHost.archivedDesignIndexService.indexArchivedDesign({
      orgId: orgA.id,
      actorId: teamLead.id,
      requestId: newId('req'),
      payload: {
        repo: 'xinghe/billing-api',
        changeName: 'SF-9-extensibility-and-insights',
        archivedDate: '2026-12-17',
        archivePath: 'fasrun/changes/archive/2026-12-17-SF-9-extensibility-and-insights',
        capabilities: ['orchestration'],
        designMarkdown: '# 设计：SF-9\n\n### D-4 风险分级自动合并\n确定性下限不可被 AI 调低。',
      },
    });
    const queryDesignRes = await server.inject({
      method: 'GET',
      url: '/api/spec/v1/archived-designs?capability=orchestration',
      headers: { authorization: 'Bearer tok-team-lead' },
    });
    expect(queryDesignRes.statusCode).toBe(200);
    const designPayload = queryDesignRes.json<{
      items: Array<{ changeId: string; trust: string; readOnly: boolean; mandatoryConstraint: boolean }>;
    }>();
    expect(designPayload.items[0]?.changeId).toBe('SF-9');
    expect(designPayload.items[0]?.trust).toBe('trusted_reference');
    expect(designPayload.items[0]?.readOnly).toBe(true);
    expect(designPayload.items[0]?.mandatoryConstraint).toBe(false);

    // ═════════════════════════════════════════════════════════════════════════
    // UC-28 & UC-33 (R-insight-005, R-entry-010): Xinghe M5 habits/attribution, feedback hygiene, B13–B15 & Portal Web live check
    // ═════════════════════════════════════════════════════════════════════════
    const teamIdMap = new Map<string, string>([
      [XINGHE_TEAM_IDS.product, teamProduct.id],
      [XINGHE_TEAM_IDS.security, teamSecurity.id],
      [XINGHE_TEAM_IDS.infra, teamInfra.id],
    ]);
    const memberIdMap = new Map<string, string>([
      [XINGHE_MEMBER_IDS.luMingchuan, memberLu.id],
      [XINGHE_MEMBER_IDS.zhouJingxing, teamLead.id],
      [XINGHE_MEMBER_IDS.xuZhiwei, secAdmin.id],
      [XINGHE_MEMBER_IDS.chenMingyuan, orgAdmin.id],
    ]);
    await coreHost.m5InsightService.runAttributionDailyRollup({
      orgId: orgA.id,
      records: XINGHE_M5_USAGE_SOURCE_RECORDS.map((r) => ({
        ...r,
        teamId: teamIdMap.get(r.teamId) ?? teamProduct.id,
        triggerMemberId: memberIdMap.get(r.triggerMemberId) ?? r.triggerMemberId,
      })),
      actorId: orgAdmin.id,
    });
    await coreHost.m5InsightService.runAttributionDailyRollup({
      orgId: orgB.id,
      records: [
        {
          metricDate: XINGHE_M5_USAGE_DATES.asOfDate,
          workId: newId('wrk'),
          workKey: 'TS-999',
          teamId: teamB.id,
          projectId: 'prj_ts',
          repository: 'tianshu/core',
          triggerMemberId: orgBAdmin.id,
          triggerRoleCode: 'org_admin',
          ticketRef: 'TS-999',
          workType: 'feature',
          workScale: 'm',
          entryChannel: 'workbench',
          outcome: 'completed',
          humanTakeover: false,
          specConfirmed: true,
          executionCompleted: true,
          accepted: true,
          prMerged: true,
          teamApiCostUsd: 88.8,
          personalSubscriptionCalls: 10,
          occurredAt: '2026-12-11T10:00:00.000Z',
        },
      ],
      actorId: orgBAdmin.id,
    });

    // Org admin C13 usage insights: exact Xinghe M5 retention, funnel, habits, 5-dim attribution (personalSubscriptionCostUsd === null)
    const c13Res = await server.inject({
      method: 'GET',
      url: `/api/insight/v1/usage?toDate=${XINGHE_M5_USAGE_DATES.asOfDate}`,
      headers: { authorization: 'Bearer tok-org-admin' },
    });
    expect(c13Res.statusCode).toBe(200);
    const c13 = c13Res.json<UsageInsightReport>();
    expect(c13.habits?.retention.day7).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.retention.day7);
    expect(c13.habits?.retention.day30).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.retention.day30);
    expect(c13.habits?.funnel).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.funnel);
    expect(c13.m5Attribution?.byTeam.some((t) => t.key === teamB.id)).toBe(false);
    expect(c13.m5Attribution?.byTeam.every((t) => t.personalSubscriptionCostUsd === null)).toBe(true);

    // Pure platform admin strictly blocked with 403
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/api/insight/v1/usage',
          headers: { authorization: 'Bearer tok-platform-admin' },
        })
      ).statusCode,
    ).toBe(403);

    // Member B13/B14/B15 strictly scoped to self + own team (no money for personal subscription)
    const b13Res = await server.inject({
      method: 'GET',
      url: `/api/insight/v1/me/analytics?toDate=${XINGHE_M5_USAGE_DATES.asOfDate}`,
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(b13Res.statusCode).toBe(200);
    expect(b13Res.json<PersonalAnalyticsResponse>().scope.mode).toBe('member');

    const b14Res = await server.inject({
      method: 'GET',
      url: `/api/insight/v1/me/costs?toDate=${XINGHE_M5_USAGE_DATES.asOfDate}`,
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(b14Res.statusCode).toBe(200);
    const b14 = b14Res.json<PersonalCostsResponse>();
    expect(b14.personal.personalSubscriptionCostUsd).toBeNull();
    expect(b14.teamSummary.personalSubscriptionCostUsd).toBeNull();

    const b15Res = await server.inject({
      method: 'GET',
      url: `/api/insight/v1/me/activity?toDate=${XINGHE_M5_USAGE_DATES.asOfDate}`,
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(b15Res.statusCode).toBe(200);
    expect(b15Res.json<PersonalActivityResponse>().items.length).toBeGreaterThan(0);

    // Completed-work lightweight feedback: comment stays out of product_event; free text in product_event rejected 422
    const completedWork = await coreHost.orchestrationRepository.insertWork({
      orgId: orgA.id,
      projectId: 'prj_billing',
      sourceEventKey: `m5-e2e-fb:${newId('evt')}`,
      title: '已完成工作反馈验收',
      status: 'completed',
      phase: 'execution',
      triggerMemberId: memberLu.id,
      authorizationRecordId: newId('auth'),
      createdBy: memberLu.id,
      teamId: teamProduct.id,
      repo: 'xinghe/billing-api',
    });
    const fbRes = await server.inject({
      method: 'POST',
      url: `/api/insight/v1/works/${completedWork.id}/feedback`,
      headers: { authorization: 'Bearer tok-member-lu' },
      payload: { rating: 'satisfied', comment: '端到端自动验证非常流畅' },
    });
    expect(fbRes.statusCode).toBe(201);

    // Direct free-text to product-events rejected with 422
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/insight/v1/product-events',
          headers: { authorization: 'Bearer tok-member-lu' },
          payload: {
            eventName: 'work.feedback_submitted',
            channel: 'workbench',
            feedbackRating: 'satisfied',
            comment: 'free text forbidden',
          },
        })
      ).statusCode,
    ).toBe(422);

    // Verify product_event row holds enum rating only and ZERO free-text comment
    const ownerPool = new pg.Pool({ connectionString: db.ownerUrl });
    pools.push(ownerPool);
    const peRows = await ownerPool.query<Record<string, unknown>>(
      `SELECT * FROM insight.product_event WHERE org_id = $1 AND work_id = $2`,
      [orgA.id, completedWork.id],
    );
    expect(peRows.rows).toHaveLength(1);
    expect(peRows.rows[0]?.['event_name']).toBe('work_feedback_submitted');
    expect(peRows.rows[0]?.['feedback_rating']).toBe('satisfied');
    expect(JSON.stringify(peRows.rows[0])).not.toContain('端到端自动验证非常流畅');

    // Real Portal Web server process serves all M5 workbench (B13-B15) & admin console (C5/C10/C12/C13) routes on 127.0.0.1
    const portalPort = await allocateFreePort();
    const portalProc = spawn(process.execPath, [PORTAL_SERVER], {
      env: {
        ...process.env,
        FASRUN_PORTAL_HOST: '127.0.0.1',
        FASRUN_PORTAL_PORT: String(portalPort),
      },
      stdio: 'ignore',
    });
    childProcs.push(portalProc);
    const portalBase = `http://127.0.0.1:${String(portalPort)}`;
    await waitForReady(`${portalBase}/healthz`);

    for (const route of [
      '/insights/analytics',
      '/insights/costs',
      '/insights/activity',
      '/admin/plugins',
      '/admin/proactive',
      '/admin/merge-rules',
      '/admin/usage-insights',
    ]) {
      const pageRes = await fetch(`${portalBase}${route}`);
      expect(pageRes.status).toBe(200);
      const html = await pageRes.text();
      expect(html).toContain('<div id="root">');
    }
  }, 90_000);
});
