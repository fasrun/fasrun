// Real HTTP + PostgreSQL RLS integration tests for ModelGatewayHttpStub, TokenHub short-lived scoped key lifecycle, usage writeback, and compliance blocking (SF-6 T006, D-7, R-connect-005).
// TC-CONNECT-010 — R-connect-005.S1: team_api issues model-scoped short-lived key, revokes on completion/cancellation, writes usage to connect.model_call_record, enforces RLS, zero plaintext key persistence.
// TC-CONNECT-011 — R-connect-005.S2: non-compliant model provider and content-excluded data are rejected before reaching gateway with audit events.
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, isId, newId } from '@fasrun/contracts-core';
import {
  createModelGatewayHttpStub,
  createTestDatabase,
  type ModelGatewayHttpStub,
  type TestDatabase,
} from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { registerConnectStoreInternalRoutes } from '../application/connect-store-service.js';
import { encryptSecretEnvelope, parseMasterKeyring } from '../application/envelope-crypto.js';
import { createHttpModelCallStoreClient, createTokenHubAdapter } from '../application/tokenhub-adapter.js';
import { createConnectStoreRepository } from './connect-store-repository.js';
import { createModelCallRepository } from './model-call-repository.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const stubs: ModelGatewayHttpStub[] = [];
const servers: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(stubs.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupDualHostEnv() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);

  const connectDb = createDatabaseService(appPool, 'connect');
  const storeRepo = createConnectStoreRepository(connectDb);
  const modelCallRepo = createModelCallRepository(connectDb);
  const audit = createPostgresAuditService(appPool);
  const internalToken = randomBytes(24).toString('hex');

  // Start core-side internal store HTTP server (simulating fasrun-core-svc)
  const coreServer = Fastify({ logger: false });
  registerConnectStoreInternalRoutes(coreServer, {
    repository: storeRepo,
    modelCallRepository: modelCallRepo,
    audit,
    internalToken,
  });
  await coreServer.listen({ host: '127.0.0.1', port: 0 });
  servers.push(coreServer);
  const corePort = (coreServer.server.address() as AddressInfo).port;
  const coreUrl = `http://127.0.0.1:${corePort}`;

  // Start TokenHub-compatible HTTP model gateway stub on 127.0.0.1:0
  const stub = createModelGatewayHttpStub();
  stubs.push(stub);
  const { baseUrl: gatewayBaseUrl } = await stub.start();

  // Encrypt TokenHub admin token locally with gateway master key (envelope crypto)
  const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
  const adminTokenEnvelope = encryptSecretEnvelope(keyring, 'access_token', stub.adminToken);

  // Gateway-side TokenHub adapter (ZERO database access; talks to core via internal HTTP!)
  const storeClient = createHttpModelCallStoreClient({ coreUrl, internalToken });
  const adapter = createTokenHubAdapter({
    gatewayBaseUrl,
    keyring,
    adminTokenEnvelope,
    storeClient,
    audit,
  });

  return { adapter, stub, modelCallRepo, audit, gatewayBaseUrl };
}

describe('TokenHub Model Gateway adapter & connect.model_call_record (R-connect-005)', () => {
  it('TC-CONNECT-010 issues model-scoped short-lived key, revokes on finish or failure/cancel, persists usage with RLS, and stores zero plaintext keys', async () => {
    const { adapter, stub, modelCallRepo, audit, gatewayBaseUrl } = await setupDualHostEnv();
    const orgA = newId('org');
    const orgB = newId('org');
    const workId = newId('wrk');
    const run1Id = newId('run');
    const actorId = newId('mem');

    const policy = {
      allowedProviders: ['anthropic', 'openai', 'google'],
      allowedModels: ['claude-sonnet-4-6', 'gpt-5-codex', 'gemini-2.5-pro'],
      blockExcludedData: true,
    };

    let leakedApiKeyCheck = '';

    // 1. Happy path via withScopedKey: issue -> call allowed model -> block disallowed model -> auto-revoke & writeback usage
    const { result, revocation } = await adapter.withScopedKey(
      {
        orgId: orgA,
        workId,
        executionRunId: run1Id,
        provider: 'anthropic',
        model: 'claude-sonnet-4-6',
        policy,
        actorId,
        requestId: 'req-th-1',
      },
      async (issued) => {
        leakedApiKeyCheck = issued.apiKey;
        expect(isId('mcr', issued.record.id)).toBe(true);
        expect(issued.allowedModels).toEqual(['claude-sonnet-4-6']);

        // Allowed model succeeds
        const okRes = await fetch(`${gatewayBaseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${issued.apiKey}` },
          body: JSON.stringify({
            model: 'claude-sonnet-4-6',
            messages: [{ role: 'user', content: 'Implement feature X cleanly' }],
          }),
        });
        expect(okRes.status).toBe(200);

        // Disallowed model rejected with 403 even with valid scoped key
        const badModelRes = await fetch(`${gatewayBaseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${issued.apiKey}` },
          body: JSON.stringify({
            model: 'gpt-5-codex',
            messages: [{ role: 'user', content: 'Try another model' }],
          }),
        });
        expect(badModelRes.status).toBe(403);

        return 'done';
      },
    );

    expect(result).toBe('done');
    expect(revocation.record.status).toBe('completed');
    expect(revocation.record.revokedAt).not.toBeNull();
    expect(revocation.promptTokens).toBeGreaterThan(0);
    expect(revocation.completionTokens).toBe(32);
    expect(revocation.estimatedCostCents).toBeGreaterThan(0);

    // Calling gateway AFTER revocation MUST return 401 key_revoked
    const afterRevokeRes = await fetch(`${gatewayBaseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${leakedApiKeyCheck}` },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        messages: [{ role: 'user', content: 'After revoke' }],
      }),
    });
    expect(afterRevokeRes.status).toBe(401);

    // 2. Error/cancellation path: key MUST still be revoked in finally!
    const run2Id = newId('run');
    let failedKeyId = '';
    await expect(
      adapter.withScopedKey(
        {
          orgId: orgA,
          workId,
          executionRunId: run2Id,
          provider: 'google',
          model: 'gemini-2.5-pro',
          policy,
          actorId,
          requestId: 'req-th-cancel',
        },
        (issued) => {
          failedKeyId = issued.scopedKeyId;
          return Promise.reject(new Error('Execution cancelled mid-flight'));
        },
      ),
    ).rejects.toThrow('Execution cancelled mid-flight');

    expect(stub.getKey(failedKeyId)?.revoked).toBe(true);

    // 3. Cross-org RLS isolation + ZERO plaintext API key or admin token in DB or audit logs!
    const orgARecords = await adapter.listModelCallRecords(orgA, workId);
    expect(orgARecords).toHaveLength(2);
    expect(orgARecords[1]?.status).toBe('revoked');
    expect(await modelCallRepo.listRecords(orgB)).toEqual([]);

    const serializedDb = JSON.stringify(orgARecords);
    expect(serializedDb).not.toContain(leakedApiKeyCheck);
    expect(serializedDb).not.toContain(stub.adminToken);

    const audits = (await audit.list?.(orgA)) ?? [];
    const serializedAudit = JSON.stringify(audits);
    expect(serializedAudit).not.toContain(leakedApiKeyCheck);
    expect(serializedAudit).not.toContain(stub.adminToken);
    expect(audits.filter((a) => a.action === 'connect.model_gateway.key_issued')).toHaveLength(2);
    expect(audits.filter((a) => a.action === 'connect.model_gateway.key_revoked')).toHaveLength(2);
  });

  it('TC-CONNECT-011 rejects non-compliant model providers and content-excluded data before calling gateway and records audit events', async () => {
    const { adapter, stub, audit } = await setupDualHostEnv();
    const orgId = newId('org');
    const workId = newId('wrk');
    const actorId = newId('mem');

    const policy = {
      allowedProviders: ['anthropic', 'openai', 'google'],
      allowedModels: ['claude-sonnet-4-6', 'gpt-5-codex', 'gemini-2.5-pro'],
      blockExcludedData: true,
    };

    // 1. Non-compliant provider rejected with FORBIDDEN; zero keys issued
    await expect(
      adapter.issueScopedKey({
        orgId,
        workId,
        executionRunId: newId('run'),
        provider: 'unapproved-offshore-llm',
        model: 'shadow-model-1',
        policy,
        actorId,
        requestId: 'req-bad-provider',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      details: { problemCode: 'connect.model_provider_not_allowed' },
    });

    // 2. Content-excluded data rejected with FORBIDDEN even for an approved provider/model; zero keys issued
    await expect(
      adapter.issueScopedKey({
        orgId,
        workId,
        executionRunId: newId('run'),
        provider: 'anthropic',
        model: 'claude-sonnet-4-6',
        inputLabels: [{ source: 'customer_pii', trust: 'trusted', excluded: true }],
        policy,
        actorId,
        requestId: 'req-excluded-data',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      details: { problemCode: 'connect.model_content_excluded' },
    });

    // Gateway stub MUST have received ZERO keys and ZERO inference requests!
    expect(stub.listKeys()).toHaveLength(0);
    expect(stub.getInferenceRequestCount()).toBe(0);

    // Rejected calls recorded in connect.model_call_record and audited in PostgreSQL
    const records = await adapter.listModelCallRecords(orgId, workId);
    expect(records).toHaveLength(2);
    expect(records.every((r) => r.status === 'rejected' && r.scopedKeyId === null)).toBe(true);

    const audits = (await audit.list?.(orgId)) ?? [];
    expect(audits.some((a) => a.action === 'connect.model_gateway.provider_rejected')).toBe(true);
    expect(audits.some((a) => a.action === 'connect.model_gateway.excluded_data_blocked')).toBe(true);
  });
});
