import { platformMember } from './platform-fixture.js';
// Dual-host integration tests for external system integration, AES-256-GCM envelope crypto, and RBAC (SF-5 T007, D-7).
// TC-CONNECT-001 — R-connect-001.S1: org_admin registers GitHub App via fasrun-connect-svc (no DB); credentials stored as AES-256-GCM envelopes in fasrun-core-svc; zero plaintext in DB/API/audit/logs.
// TC-CONNECT-002 — R-connect-001.S2: ordinary member and platform_admin are rejected with 403 (missing integration.manage) and written to audit.
import { createHmac, generateKeyPairSync, randomBytes } from 'node:crypto';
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
import { isId, newId, redactSecrets } from '@fasrun/contracts-core';
import connectPlugin, {
  createConnectGatewayService,
  createHttpConnectStoreClient,
  parseMasterKeyring,
} from '@fasrun/plugin-connect-backend';
import connectGithubModule, { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import type { ExternalIntegration } from '@fasrun/plugin-connect-common';
import {
  createAuthzService,
  createDirectoryService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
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

afterEach(async () => {
  await Promise.all(connectBackends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupDualHost() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
  pools.push(appPool, ownerPool);

  const internalToken = randomBytes(24).toString('hex');
  const masterKeyB64 = randomBytes(32).toString('base64');

  // 1) Boot real fasrun-core-svc with PostgreSQL (connectStorePlugin + /internal/connect/v1/*) and NO master key.
  const coreEnv = {
    FASRUN_CORE_DATABASE_URL: db.appUrl,
    FASRUN_CORE_INTERNAL_TOKEN: internalToken,
  };
  expect(Object.keys(coreEnv).some((k) => k.includes('MASTER_KEY'))).toBe(false);
  const coreHost = createCoreHost({ env: coreEnv, logger: silent });
  coreHosts.push(coreHost);
  await coreHost.backend.start();
  await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
  const corePort = (coreHost.backend.server.server.address() as AddressInfo).port;
  const coreUrl = `http://127.0.0.1:${String(corePort)}`;

  // 2) Set up real identity AuthzService backed by the same PostgreSQL database.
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

  const orgId = newId('org');
  const platformAdmin = await platformMember(identityDb);
  const orgAdmin = await directory.createMember({
    orgId,
    name: 'Org Admin',
    email: 'oadmin@example.com',
    actorId: 'sys',
  });
  const regularMember = await directory.createMember({
    orgId,
    name: 'Regular Member',
    email: 'member@example.com',
    actorId: 'sys',
  });
  await authz.assignRole({
    orgId,
    memberId: orgAdmin.id,
    roleCode: 'org_admin',
    scopeType: 'organization',
    scopeRefId: orgId,
    actorId: 'sys',
    requestId: 'req-assign-oadmin',
  });
  await authz.assignRole({
    orgId,
    memberId: regularMember.id,
    roleCode: 'member',
    scopeType: 'organization',
    scopeRefId: orgId,
    actorId: 'sys',
    requestId: 'req-assign-member',
  });

  // 3) Boot real fasrun-connect-svc backend with ZERO database env var, local master key, and connectGithubModule.
  const connectEnv = {
    FASRUN_CONNECT_CORE_URL: coreUrl,
    FASRUN_CONNECT_INTERNAL_TOKEN: internalToken,
    FASRUN_CONNECT_MASTER_KEY: `v1:${masterKeyB64}`,
  };
  expect(Object.keys(connectEnv).some((k) => k.includes('DATABASE'))).toBe(false);

  const authProvider = createIdentityAuthProvider({ authzService: authz });
  const connectBackend = createBackend({ component: 'connect', env: connectEnv, logger: silent });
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
              authenticate: (cred) =>
                Promise.resolve({
                  principalId: cred,
                  orgId: cred === platformAdmin.id ? platformAdmin.orgId : orgId,
                  kind: 'member',
                }),
              authorize: (input) => authProvider.authorize!(input),
            });
          },
        });
      },
    }),
  );
  await connectBackend.start();

  return {
    orgId,
    platformAdmin,
    orgAdmin,
    regularMember,
    connectBackend,
    coreUrl,
    internalToken,
    masterKeyB64,
    ownerPool,
    audit,
  };
}

describe('Dual-host connect gateway & core store integration (R-connect-001, D-7)', () => {
  it('TC-CONNECT-001 lets org_admin register a GitHub App with AES-256-GCM envelope crypto and zero plaintext leakage', async () => {
    const { orgId, orgAdmin, connectBackend, coreUrl, internalToken, masterKeyB64, ownerPool, audit } =
      await setupDualHost();

    // Dynamically generate synthetic RSA PEM private key & webhook secret at runtime (no hardcoded secrets).
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const webhookSecret = `wh-${randomBytes(20).toString('hex')}`;

    const createRes = await connectBackend.server.inject({
      method: 'POST',
      url: '/api/connect/v1/integrations',
      headers: { authorization: `Bearer ${orgAdmin.id}` },
      payload: {
        provider: 'github',
        name: 'acme-github-app',
        scope: ['acme/web', 'acme/api'],
        config: { appId: '987654', installationId: '112233', apiBaseUrl: 'http://127.0.0.1:9999' },
        secrets: {
          private_key: privateKey,
          webhook_secret: webhookSecret,
        },
      },
    });

    expect(createRes.statusCode).toBe(201);
    const created = createRes.json<ExternalIntegration>();
    expect(isId('int', created.id)).toBe(true);
    expect(created.provider).toBe('github');
    expect(created.healthStatus).toBe('unknown');
    expect(created.secretConfigured).toBe(true);
    expect(created.keyFingerprint).toMatch(/^sha256:[a-f0-9]{16}$/);

    // API responses must NEVER contain plaintext private key or webhook secret.
    expect(createRes.body).not.toContain(privateKey);
    expect(createRes.body).not.toContain('BEGIN PRIVATE KEY');
    expect(createRes.body).not.toContain(webhookSecret);

    const getRes = await connectBackend.server.inject({
      method: 'GET',
      url: `/api/connect/v1/integrations/${created.id}`,
      headers: { authorization: `Bearer ${orgAdmin.id}` },
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body).not.toContain(privateKey);
    expect(getRes.body).not.toContain(webhookSecret);

    // Raw PostgreSQL rows must contain ONLY AES-256-GCM ciphertext and wrapped DEKs — never plaintext.
    const rawSecrets = await ownerPool.query(
      'SELECT secret_kind, master_key_id, encrypted_dek, dek_iv, dek_auth_tag, ciphertext, iv, auth_tag, key_fingerprint FROM connect.integration_secret WHERE integration_id = $1 ORDER BY secret_kind',
      [created.id],
    );
    expect(rawSecrets.rows).toHaveLength(2);
    const serializedRows = JSON.stringify(rawSecrets.rows);
    expect(serializedRows).not.toContain(privateKey);
    expect(serializedRows).not.toContain('BEGIN PRIVATE KEY');
    expect(serializedRows).not.toContain(webhookSecret);
    for (const row of rawSecrets.rows as Array<Record<string, string>>) {
      expect(row.master_key_id).toBe('v1');
      expect(Buffer.from(row.iv!, 'base64').byteLength).toBe(12);
      expect(Buffer.from(row.auth_tag!, 'base64').byteLength).toBe(16);
      expect(Buffer.from(row.dek_iv!, 'base64').byteLength).toBe(12);
      expect(Buffer.from(row.dek_auth_tag!, 'base64').byteLength).toBe(16);
    }

    // Gateway resolves and decrypts the persisted envelopes locally back to exact original credentials.
    const gateway = createConnectGatewayService({
      keyring: parseMasterKeyring(`v1:${masterKeyB64}`),
      storeClient: createHttpConnectStoreClient({ coreUrl, internalToken }),
      providers: new Map([['github', GITHUB_PROVIDER_ADAPTER]]),
    });
    expect(await gateway.resolveDecryptedSecret(orgId, created.id, 'private_key')).toBe(privateKey);
    expect(await gateway.resolveDecryptedSecret(orgId, created.id, 'webhook_secret')).toBe(webhookSecret);

    const receiveAlert = (repo: string) => {
      const rawBody = Buffer.from(
        JSON.stringify({ action: 'created', repository: { full_name: repo }, alert: { number: 19 } }),
      );
      return gateway.receiveGitHubWebhook({
        orgId,
        integrationId: created.id,
        eventType: 'dependabot_alert',
        deliveryId: 'mixed-case',
        rawBody,
        signatureHeader: 'sha256=' + createHmac('sha256', webhookSecret).update(rawBody).digest('hex'),
      });
    };
    await expect(receiveAlert('Acme/Web')).resolves.toMatchObject({ inserted: true });
    await expect(receiveAlert('Acme/Other')).rejects.toThrow('Invalid GitHub repository binding');

    // Disable integration works and updates healthStatus to 'disabled'.
    const disableRes = await connectBackend.server.inject({
      method: 'POST',
      url: `/api/connect/v1/integrations/${created.id}/disable`,
      headers: { authorization: `Bearer ${orgAdmin.id}` },
    });
    expect(disableRes.statusCode).toBe(200);
    expect(disableRes.json<ExternalIntegration>().healthStatus).toBe('disabled');
    expect(disableRes.json<ExternalIntegration>().disabledAt).not.toBeNull();

    // Audit trail contains registration + disable events with valid hash chain and ZERO plaintext secrets.
    const events = (await audit.list?.(orgId)) ?? [];
    expect(events.some((e) => e.action === 'connect.integration_registered')).toBe(true);
    expect(events.some((e) => e.action === 'connect.integration_disabled')).toBe(true);
    expect((await audit.verifyChain?.(orgId))?.ok).toBe(true);
    const serializedAudit = JSON.stringify(events);
    expect(serializedAudit).not.toContain(privateKey);
    expect(serializedAudit).not.toContain(webhookSecret);

    // Redaction guard also scrubs any PEM or secret fields before logging.
    const redactedLog = redactSecrets({ privateKey, webhookSecret, note: privateKey });
    expect(JSON.stringify(redactedLog)).not.toContain(webhookSecret);
    expect(JSON.stringify(redactedLog)).not.toContain('BEGIN PRIVATE KEY');
  });

  it('TC-CONNECT-002 rejects member and platform_admin with 403 integration.manage and writes audit', async () => {
    const { orgId, platformAdmin, regularMember, connectBackend, ownerPool, audit } = await setupDualHost();

    const payload = {
      provider: 'github',
      name: 'unauthorized-github',
      scope: ['acme/web'],
      config: { appId: '100', installationId: '200' },
      secrets: {
        private_key: `key-${randomBytes(16).toString('hex')}`,
        webhook_secret: `sec-${randomBytes(16).toString('hex')}`,
      },
    };

    for (const actor of [regularMember, platformAdmin]) {
      const res = await connectBackend.server.inject({
        method: 'POST',
        url: '/api/connect/v1/integrations',
        headers: { authorization: `Bearer ${actor.id}` },
        payload,
      });
      expect(res.statusCode).toBe(403);
      expect(res.headers['content-type']).toContain('application/problem+json');
    }

    // Zero integration rows were created in PostgreSQL.
    const countRes = await ownerPool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM connect.external_integration WHERE org_id = $1',
      [orgId],
    );
    expect(Number(countRes.rows[0]?.count ?? '0')).toBe(0);

    // Denial events are recorded in the organization's tamper-evident audit chain.
    const events = [...((await audit.list?.(orgId)) ?? []), ...((await audit.list?.(platformAdmin.orgId)) ?? [])];
    const deniedEvents = events.filter(
      (e) => e.action === 'authz.denied' && e.details.permission === 'integration.manage',
    );
    expect(deniedEvents).toHaveLength(2);
    expect((await audit.verifyChain?.(orgId))?.ok).toBe(true);
  });
});
