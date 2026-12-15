// Dual-host + real PostgreSQL RLS integration tests for Feishu connect module (SF-7 T003, D-3, R-connect-007, TC-NTF-001, TC-REL-003).
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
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
import { newId } from '@fasrun/contracts-core';
import connectPlugin, {
  createConnectGatewayService,
  createHttpConnectStoreClient,
  decryptSecretEnvelope,
  parseMasterKeyring,
} from '@fasrun/plugin-connect-backend';
import connectFeishuModule, {
  buildFeishuDecisionCard,
  createFeishuConnectAdapter,
  createFeishuLongConnectionClient,
  FEISHU_INTERNAL_TOKEN_HEADER,
  FEISHU_PROVIDER_ADAPTER,
  registerFeishuInternalRoutes,
} from '@fasrun/plugin-connect-backend-module-feishu';
import type {
  FeishuCardActionEvent,
  FeishuCardActionOutcome,
  FeishuInteractiveCard,
  FeishuSendCardResult,
  FeishuUpdateCardResult,
} from '@fasrun/plugin-connect-common';
import {
  createAuthzService,
  createDirectoryService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createFeishuSimulator, createTestDatabase, type FeishuSimulator, type TestDatabase } from '@fasrun/test-utils';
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
const simulators: FeishuSimulator[] = [];

afterEach(async () => {
  await Promise.all(simulators.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(connectBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Condition not met within ${String(timeoutMs)} ms`);
}

describe('Feishu dual-host integration, envelope crypto, authz, in-place update, and reconnect (R-connect-007)', () => {
  it('TC-NTF-001 & TC-REL-003 encrypts Feishu secrets with zero DB on connect-svc, authorizes card actions, updates cards in-place, and recovers after disconnect', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const directory = createDirectoryService({ repository: directoryRepo, audit });
    const authz = createAuthzService({ repository: createRbacRepository(identityDb), audit });

    const org = await directoryRepo.createOrganization({
      name: '星河科技',
      slug: 'xinghe-feishu-test',
      createdBy: 'system:test',
    });

    const platformAdmin = await directory.createMember({
      orgId: org.id,
      name: '陈平台',
      email: 'admin@xinghe.test',
      actorId: 'system:test',
    });
    const teamLead = await directory.createMember({
      orgId: org.id,
      name: '林晓',
      email: 'linxiao@xinghe.test',
      actorId: 'system:test',
    });
    const viewer = await directory.createMember({
      orgId: org.id,
      name: '张只读',
      email: 'viewer@xinghe.test',
      actorId: 'system:test',
    });

    await authz.assignRole({
      orgId: org.id,
      memberId: platformAdmin.id,
      roleCode: 'platform_admin',
      scopeType: 'organization',
      scopeRefId: org.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: org.id,
      memberId: teamLead.id,
      roleCode: 'team_lead',
      scopeType: 'organization',
      scopeRefId: org.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: org.id,
      memberId: viewer.id,
      roleCode: 'viewer',
      scopeType: 'organization',
      scopeRefId: org.id,
      actorId: 'system:test',
      requestId: newId('req'),
    });

    // Link Feishu open_ids explicitly in identity.external_account_link (no Feishu contact API ever needed).
    await directory.linkExternalAccount({
      orgId: org.id,
      provider: 'feishu',
      externalUserId: 'ou_linxiao_001',
      externalUsername: 'linxiao_feishu',
      memberId: teamLead.id,
      actorId: platformAdmin.id,
      requestId: newId('req'),
    });
    await directory.linkExternalAccount({
      orgId: org.id,
      provider: 'feishu',
      externalUserId: 'ou_viewer_002',
      externalUsername: 'viewer_feishu',
      memberId: viewer.id,
      actorId: platformAdmin.id,
      requestId: newId('req'),
    });

    // Start local FeishuSimulator strictly bound to 127.0.0.1.
    const appId = 'cli_xinghe_feishu_app';
    const appSecret = 'feishu-super-secret-never-plaintext-in-db';
    const verificationToken = 'feishu-verify-token-never-plaintext-in-db';
    const encryptKey = 'feishu-encrypt-key-never-plaintext-in-db';

    const feishuSim = await createFeishuSimulator({
      expectedAppId: appId,
      expectedAppSecret: appSecret,
      verificationToken,
    });
    simulators.push(feishuSim);

    // Start FASRUN-CORE-SVC (owns PostgreSQL) with internal connect store routes.
    const internalToken = `itok_${randomBytes(16).toString('hex')}`;
    const coreHost = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_INTERNAL_TOKEN: internalToken,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: silent,
    });
    coreHosts.push(coreHost);
    await coreHost.backend.start();
    await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const corePort = (coreHost.backend.server.server.address() as AddressInfo).port;
    const coreUrl = `http://127.0.0.1:${String(corePort)}`;

    // Start DB-less FASRUN-CONNECT-SVC with AES-256-GCM keyring + connectFeishuModule + Feishu internal routes.
    const masterKeyRaw = `v1:${randomBytes(32).toString('base64')}`;
    const keyring = parseMasterKeyring(masterKeyRaw);
    const storeClient = createHttpConnectStoreClient({ coreUrl, internalToken });
    const gateway = createConnectGatewayService({
      storeClient,
      keyring,
      providers: new Map([['feishu', FEISHU_PROVIDER_ADAPTER]]),
    });

    const connectBackend = createBackend({
      component: 'connect',
      env: { FASRUN_CONNECT_CORE_URL: coreUrl },
      logger: silent,
    });
    connectBackends.push(connectBackend);
    connectBackend.add(connectPlugin);
    connectBackend.add(connectFeishuModule);
    const authProvider = createIdentityAuthProvider({ authzService: authz });
    const wireAuth = createBackendPlugin({
      pluginId: 'test-connect-auth',
      register(env) {
        env.registerInit({
          deps: { registry: authProviderRegistryRef },
          init({ registry }) {
            registry.setProvider({
              authenticate: (cred) => {
                if (cred === 'token-platform-admin') {
                  return Promise.resolve({ principalId: platformAdmin.id, orgId: org.id, kind: 'member' });
                }
                return Promise.reject(new Error('invalid token'));
              },
              ...(authProvider.authorize ? { authorize: (i) => authProvider.authorize!(i) } : {}),
            });
          },
        });
      },
    });
    connectBackend.add(wireAuth);

    const resolveFeishuAdapter = async (targetOrgId: string, integrationId: string) => {
      const [integration, envelopes] = await Promise.all([
        storeClient.getIntegration(targetOrgId, integrationId),
        storeClient.listEnvelopes(targetOrgId, integrationId),
      ]);
      const env = envelopes.find((e) => e.secretKind === 'app_secret')!;
      const decryptedSecret = decryptSecretEnvelope(keyring, env);
      return createFeishuConnectAdapter({
        apiBaseUrl: String(integration!.config.apiBaseUrl),
        appId: String(integration!.config.appId),
        appSecret: decryptedSecret,
      });
    };

    registerFeishuInternalRoutes(connectBackend.server, {
      internalToken,
      resolveAdapter: resolveFeishuAdapter,
    });
    await connectBackend.start();

    // 1. Register Feishu integration via DB-less gateway (envelope encrypted locally in connect-svc).
    const registered = await gateway.registerIntegration({
      orgId: org.id,
      actorId: platformAdmin.id,
      payload: {
        provider: 'feishu',
        name: '星河飞书机器人',
        scope: ['tenant_xinghe'],
        config: { appId, apiBaseUrl: feishuSim.baseUrl },
        secrets: {
          app_secret: appSecret,
          verification_token: verificationToken,
          encrypt_key: encryptKey,
        },
      },
    });
    expect(registered.provider).toBe('feishu');
    expect(registered.secretConfigured).toBe(true);

    // Assert zero plaintext Feishu secrets exist anywhere in PostgreSQL.
    const rawSecretRows = await appPool.query(
      `select ciphertext, encrypted_dek, key_fingerprint from connect.integration_secret where integration_id = $1`,
      [registered.id],
    );
    const serializedDb = JSON.stringify(rawSecretRows.rows);
    expect(serializedDb).not.toContain(appSecret);
    expect(serializedDb).not.toContain(verificationToken);
    expect(serializedDb).not.toContain(encryptKey);

    // 2. Internal Feishu routes reject bad internal token with 401 and send decision cards when authenticated.
    const card1 = buildFeishuDecisionCard({
      todoId: 'tod_01',
      workId: 'wrk_01',
      gateId: 'gat_01',
      title: '澄清确认：支付超时重试间隔',
      blockingReason: 'Agent 需要确认默认重试退避策略',
      recommendation: '推荐 100ms 指数退避',
      options: [{ id: 'adopt', label: '采纳推荐', value: 'backoff_100ms', recommended: true }],
      allowFreeTextAnswer: true,
    });

    const unauthSend = await connectBackend.server.inject({
      method: 'POST',
      url: '/internal/connect/v1/feishu/send-card',
      headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: 'wrong-token' },
      payload: {
        orgId: org.id,
        integrationId: registered.id,
        receiveIdType: 'open_id',
        receiveId: 'ou_linxiao_001',
        idempotencyKey: 'idem-feishu-1',
        card: card1,
      },
    });
    expect(unauthSend.statusCode).toBe(401);

    const sendRes1 = await connectBackend.server.inject({
      method: 'POST',
      url: '/internal/connect/v1/feishu/send-card',
      headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
      payload: {
        orgId: org.id,
        integrationId: registered.id,
        receiveIdType: 'open_id',
        receiveId: 'ou_linxiao_001',
        idempotencyKey: 'idem-feishu-1',
        card: card1,
      },
    });
    expect(sendRes1.statusCode).toBe(200);
    const sent1 = sendRes1.json<FeishuSendCardResult>();

    // Control-plane card action dispatcher: maps external_account_link -> AuthzService -> advances gate -> updates Feishu card in-place!
    const cardsByMessageId = new Map<string, FeishuInteractiveCard>([[sent1.messageId, card1]]);
    const resolvedGates = new Map<string, { actorName: string; channel: 'feishu' | 'workbench'; count: number }>();
    const actionOutcomes: FeishuCardActionOutcome[] = [];

    const handleControlPlaneFeishuAction = async (event: FeishuCardActionEvent): Promise<FeishuCardActionOutcome> => {
      const resolved = await directory.resolveExternalAccount({
        orgId: org.id,
        provider: 'feishu',
        externalUserId: event.openId,
        requestId: newId('req'),
      });
      if (!resolved.resolved) {
        await audit.record(
          { orgId: org.id, actorId: `feishu:${event.openId}`, requestId: newId('req') },
          'connect.feishu_action_denied',
          { reason: 'unlinked_external_account', openId: event.openId, todoId: event.todoId },
        );
        const outcome: FeishuCardActionOutcome = {
          accepted: false,
          status: 'unlinked',
          reason: 'Feishu account is not linked to an active Fasrun member',
        };
        actionOutcomes.push(outcome);
        return outcome;
      }

      const decision = await authz.check({
        orgId: org.id,
        principalId: resolved.member.id,
        principalKind: 'member',
        permission: 'work.answer',
        scope: { orgId: org.id },
        requestId: newId('req'),
      });
      if (!decision.allowed) {
        await audit.record(
          { orgId: org.id, actorId: resolved.member.id, requestId: newId('req') },
          'connect.feishu_action_denied',
          { reason: 'missing_permission', permission: 'work.answer', todoId: event.todoId },
        );
        const outcome: FeishuCardActionOutcome = {
          accepted: false,
          status: 'forbidden',
          memberId: resolved.member.id,
          reason: decision.reason ?? 'Forbidden',
        };
        actionOutcomes.push(outcome);
        return outcome;
      }

      const existingResolution = resolvedGates.get(event.gateId);
      if (existingResolution) {
        const outcome: FeishuCardActionOutcome = {
          accepted: false,
          status: 'conflict',
          reason: `Already resolved by ${existingResolution.actorName}`,
        };
        actionOutcomes.push(outcome);
        return outcome;
      }

      resolvedGates.set(event.gateId, { actorName: resolved.member.name, channel: 'feishu', count: 1 });
      const existingCard = cardsByMessageId.get(event.messageId)!;
      const updateRes = await connectBackend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/feishu/update-card',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
        payload: {
          orgId: org.id,
          integrationId: registered.id,
          messageId: event.messageId,
          actorName: resolved.member.name,
          channel: 'feishu',
          existingCard,
        },
      });
      expect(updateRes.statusCode).toBe(200);
      const outcome: FeishuCardActionOutcome = {
        accepted: true,
        status: 'accepted',
        memberId: resolved.member.id,
        memberName: resolved.member.name,
        cardUpdated: true,
      };
      actionOutcomes.push(outcome);
      return outcome;
    };

    // Start resumable FeishuLongConnectionClient connected to FeishuSimulator using decrypted credentials from connect-svc.
    const liveAdapter = await resolveFeishuAdapter(org.id, registered.id);
    const longClient = createFeishuLongConnectionClient({
      adapter: liveAdapter,
      baseReconnectDelayMs: 25,
      maxReconnectDelayMs: 100,
      onCardAction: handleControlPlaneFeishuAction,
    });
    await longClient.start();

    try {
      await waitFor(() => feishuSim.getActiveStreamCount() === 1);

      // 3. Unlinked Feishu user and unauthorized viewer are both rejected & audited (TC-REL-003).
      feishuSim.emitCardAction({
        eventId: 'fev_unlinked_1',
        messageId: sent1.messageId,
        openId: 'ou_stranger_999',
        actionType: 'approve',
        todoId: 'tod_01',
        workId: 'wrk_01',
        gateId: 'gat_01',
      });
      feishuSim.emitCardAction({
        eventId: 'fev_viewer_2',
        messageId: sent1.messageId,
        openId: 'ou_viewer_002',
        actionType: 'approve',
        todoId: 'tod_01',
        workId: 'wrk_01',
        gateId: 'gat_01',
      });
      await waitFor(() => actionOutcomes.length === 2);
      expect(actionOutcomes[0]).toMatchObject({ accepted: false, status: 'unlinked' });
      expect(actionOutcomes[1]).toMatchObject({ accepted: false, status: 'forbidden' });
      expect(resolvedGates.has('gat_01')).toBe(false);

      // 4. Drop long connection, emit authorized team_lead action while offline -> reconnects & recovers + updates card in-place!
      expect(feishuSim.disconnectAllStreams()).toBe(1);
      feishuSim.emitCardAction({
        eventId: 'fev_linxiao_3',
        messageId: sent1.messageId,
        openId: 'ou_linxiao_001',
        actionType: 'adopt_recommendation',
        todoId: 'tod_01',
        workId: 'wrk_01',
        gateId: 'gat_01',
      });
      await waitFor(() => actionOutcomes.length === 3);
      expect(actionOutcomes[2]).toMatchObject({
        accepted: true,
        status: 'accepted',
        memberId: teamLead.id,
        memberName: '林晓',
        cardUpdated: true,
      });
      expect(longClient.getState().reconnectCount).toBeGreaterThanOrEqual(1);

      // Verify in-place updated card on FeishuSimulator shows "已由 林晓 在 飞书 处理" and disabled buttons.
      const card1InSim = feishuSim.getMessage(sent1.messageId)?.card as FeishuInteractiveCard;
      expect(card1InSim.metadata.resolved).toBe(true);
      expect(card1InSim.body.actions).toEqual([]);
      expect(card1InSim.body.resolvedBanner).toBe('已由 林晓 在 飞书 处理');

      // 5. Duplicate callback with same eventId is deduplicated and never double-advances the gate.
      const dupResult = await longClient.handleIncomingEvent({
        seq: 99,
        eventId: 'fev_linxiao_3',
        occurredAt: new Date().toISOString(),
        messageId: sent1.messageId,
        openId: 'ou_linxiao_001',
        actionType: 'adopt_recommendation',
        todoId: 'tod_01',
        workId: 'wrk_01',
        gateId: 'gat_01',
      });
      expect(dupResult).toMatchObject({ accepted: false, status: 'duplicate' });
      expect(resolvedGates.get('gat_01')?.count).toBe(1);

      // 6. Second card resolved from workbench -> Feishu card updated in-place to "已由 林晓 在 工作台 处理" (TC-NTF-001).
      const card2 = buildFeishuDecisionCard({
        todoId: 'tod_02',
        workId: 'wrk_02',
        gateId: 'gat_02',
        title: '合并审批：PR #42',
        blockingReason: '等待合并审批人放行',
        options: [{ id: 'merge', label: '批准合并', value: 'merge', recommended: true }],
      });
      const sendRes2 = await connectBackend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/feishu/send-card',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
        payload: {
          orgId: org.id,
          integrationId: registered.id,
          receiveIdType: 'open_id',
          receiveId: 'ou_linxiao_001',
          idempotencyKey: 'idem-feishu-2',
          card: card2,
        },
      });
      expect(sendRes2.statusCode).toBe(200);
      const sent2 = sendRes2.json<FeishuSendCardResult>();

      const wbUpdateRes = await connectBackend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/feishu/update-card',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
        payload: {
          orgId: org.id,
          integrationId: registered.id,
          messageId: sent2.messageId,
          actorName: teamLead.name,
          channel: 'workbench',
          existingCard: card2,
        },
      });
      expect(wbUpdateRes.statusCode).toBe(200);
      expect(wbUpdateRes.json<FeishuUpdateCardResult>().resolvedBanner).toBe('已由 林晓 在 工作台 处理');
      const card2InSim = feishuSim.getMessage(sent2.messageId)?.card as FeishuInteractiveCard;
      expect(card2InSim.body.resolvedBanner).toBe('已由 林晓 在 工作台 处理');
      expect(card2InSim.body.actions).toEqual([]);

      // Zero Feishu contact directory API calls were made across the entire flow.
      expect(feishuSim.listRecordedRequests().some((r) => r.path.startsWith('/open-apis/contact/'))).toBe(false);

      // Verify denied actions were persisted to the tamper-evident PostgreSQL audit chain.
      const auditRecords = (await audit.list?.(org.id, 50)) ?? [];
      expect(auditRecords.filter((r) => r.action === 'connect.feishu_action_denied').length).toBeGreaterThanOrEqual(2);
    } finally {
      await longClient.stop();
    }
  });
});
