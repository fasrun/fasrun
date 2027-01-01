import type { IntegrationHealthOverview } from '@fasrun/plugin-connect-common';
import { registerConnectAdminRoutes } from '../application/connect-admin-routes.js';
import { createMcpClientRegistryService } from '../application/mcp-client-service.js';
import { createMcpClientRepository } from './mcp-client-repository.js';
import { createAccountIntegrations } from '../application/account-integrations.js';
import { GithubUnavailable } from '../application/github-transport.js';
import { connectorProbes } from '../application/connector-probes.js';
// PostgreSQL integration tests for connect store migrations, RLS isolation, and internal token auth (SF-5 T007, D-7).
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, isId, newId } from '@fasrun/contracts-core';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import Fastify from 'fastify';
import pg from 'pg';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { registerConnectStoreInternalRoutes } from '../application/connect-store-service.js';
import { encryptSecretEnvelope, parseMasterKeyring } from '../application/envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from '../application/internal-auth.js';
import { createConnectStoreRepository } from './connect-store-repository.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Connect store PostgreSQL repository & internal API (D-7, R-connect-001)', () => {
  it('exposes only enabled team routes in the Feishu account summary and preserves them in read-only mode', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
    const pool = new pg.Pool({ connectionString: db.appUrl });
    pools.push(pool);
    const database = createDatabaseService(pool, 'connect');
    const masterKey = randomBytes(32).toString('base64');
    const orgId = newId('org'),
      actorId = newId('mem');
    const route = { chatId: 'oc_engineering', chatName: '研发群', teamId: 'team_a', repo: 'org/repo' };
    await createConnectStoreRepository(database).createIntegrationWithEnvelopes({
      orgId,
      provider: 'feishu',
      name: '组织应用',
      scope: [],
      healthStatus: 'healthy',
      createdBy: actorId,
      config: {
        appId: 'cli_test',
        connectionMode: 'websocket',
        proactiveGroups: [
          { ...route, enabled: true, privateData: 'hidden' },
          { ...route, chatId: 'oc_disabled', enabled: false },
        ],
      },
      envelopes: [encryptSecretEnvelope(parseMasterKeyring(masterKey), 'app_secret', 'test-secret')],
    });
    const accounts = createAccountIntegrations({
      database,
      masterKey,
      audit: { record: vi.fn() },
      verify: vi.fn(),
      lockSettings: () => Promise.resolve({ providers: { feishu: true }, update: vi.fn(), prefill: vi.fn() }),
    });
    const profile = await accounts.list(orgId);
    expect(profile.feishu).toHaveProperty('proactiveGroups', [route]);
    const result = await accounts.save({ orgId, actorId, requestId: 'save' }, 'feishu', {
      appId: 'cli_test',
      readOnly: true,
    });
    expect(result).toMatchObject({ proactiveGroups: [route], readOnly: true });
    expect(await accounts.list(orgId)).toMatchObject({ feishu: { readOnly: true, proactiveGroups: [route] } });
  });
  it('enforces RLS isolation across organizations and stores only opaque AES-256-GCM envelopes', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
    pools.push(appPool);

    const repo = createConnectStoreRepository(createDatabaseService(appPool, 'connect'));
    const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
    const plaintextSecret = `whsec-${randomBytes(16).toString('hex')}`;
    const envelope = encryptSecretEnvelope(keyring, 'webhook_secret', plaintextSecret);

    const orgA = newId('org');
    const orgB = newId('org');

    const created = await repo.createIntegrationWithEnvelopes({
      orgId: orgA,
      provider: 'github',
      name: 'acme-github',
      scope: ['acme/web'],
      config: { appId: '12345', installationId: '67890' },
      healthStatus: 'healthy',
      envelopes: [envelope],
      createdBy: newId('mem'),
    });

    expect(isId('int', created.id)).toBe(true);
    expect(created.secretConfigured).toBe(true);
    expect(created.keyFingerprint).toBe(envelope.keyFingerprint);
    expect(JSON.stringify(created)).not.toContain(plaintextSecret);

    // Cross-org RLS isolation: orgB cannot see orgA's integration or secret envelopes.
    expect(await repo.findIntegrationById(orgB, created.id)).toBeUndefined();
    expect(await repo.listIntegrations(orgB)).toEqual([]);
    expect(await repo.listEnvelopes(orgB, created.id)).toEqual([]);

    expect(await repo.probeTargets(orgB)).toEqual([]);
    let calls = 0;
    const worker = () =>
      connectorProbes({
        repository: repo,
        organizations: () => Promise.resolve([orgA, orgB]),
        verify: () => {
          calls++;
          return Promise.reject(Error('Unavailable'));
        },
        report: () => {
          throw Error('Probe scheduling failed');
        },
      });
    const a = worker(),
      b = worker();
    await Promise.all([a.tick(), a.tick(), b.tick()]);
    await a.tick();
    expect(calls).toBe(1);
    expect(await repo.findIntegrationById(orgA, created.id)).toMatchObject({
      healthStatus: 'degraded',
      config: { checks: [{ status: 'degraded', source: 'scheduled' }] },
    });
    await repo.recordIntegrationHealth(orgA, created.id, 'healthy');
    await repo.recordIntegrationHealth(orgA, created.id, 'degraded', {
      version: created.version,
      lease: 'expired',
      durationMs: 10,
    });
    expect((await repo.findIntegrationById(orgA, created.id))?.healthStatus).toBe('healthy');
    await a.stop();
    await b.stop();

    // Each poll can be handled by a different replica. A recovered check resets the streak.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600000);
    const verify = vi.fn().mockRejectedValue(new GithubUnavailable('GitHub connection interrupted'));
    const poll = async () => {
      const monitor = connectorProbes({
        repository: repo,
        organizations: () => Promise.resolve([orgA]),
        verify,
        report: () => {
          throw Error('probe failed');
        },
      });
      await monitor.tick();
      await monitor.stop();
      return repo.findIntegrationById(orgA, created.id);
    };
    try {
      expect(await poll()).toMatchObject({ healthStatus: 'healthy' });
      verify.mockResolvedValueOnce(undefined);
      expect(await poll()).toMatchObject({ healthStatus: 'healthy' });
      const first = await poll();
      expect(first?.healthStatus).toBe('healthy');
      expect(first?.config).toHaveProperty(
        'checks.0',
        expect.objectContaining({ status: 'degraded', source: 'scheduled' }),
      );
      expect(await poll()).toMatchObject({ healthStatus: 'degraded' });
      verify.mockResolvedValueOnce(undefined);
      expect(await poll()).toMatchObject({ healthStatus: 'healthy' });
      verify.mockRejectedValueOnce(Error('invalid credentials'));
      expect(await poll()).toMatchObject({ healthStatus: 'degraded' });
      expect(verify).toHaveBeenCalledTimes(6);
    } finally {
      clock.mockRestore();
    }

    // Exercise the real manual route, JSONB history and the public projection used by the detail drawer.
    const admin = Fastify();
    const audit = createPostgresAuditService(appPool);
    admin.addHook('preHandler', (req, _reply, done) => {
      req.fasrunPrincipal = { principalId: 'admin', memberId: 'admin', orgId: orgA, kind: 'member' };
      done();
    });
    registerConnectAdminRoutes(admin, {
      management: {
        repository: repo,
        audit,
        teamIds: () => Promise.resolve([]),
        url: undefined,
        internalToken: undefined,
      },
      github: vi
        .fn()
        .mockRejectedValueOnce(new GithubUnavailable('GitHub gateway unavailable'))
        .mockRejectedValueOnce(new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Permission denied')),
      mcpClientRegistryService: createMcpClientRegistryService({
        storeRepository: repo,
        audit,
        mcpClientRepository: createMcpClientRepository(createDatabaseService(appPool, 'connect')),
      }),
    });
    try {
      for (const status of [503, 422]) {
        const response = await admin.inject({ method: 'POST', url: '/integrations/' + created.id + '/verify' });
        expect(response.statusCode).toBe(status);
        const stored = await repo.findIntegrationById(orgA, created.id);
        const list = await admin.inject({ method: 'GET', url: '/integrations' });
        expect(list.statusCode).toBe(200);
        const checks = list.json<IntegrationHealthOverview>().items[0]!.checks!;
        expect(checks).toEqual(stored?.config.checks);
        expect(checks[0]).toMatchObject({ source: 'manual', status: 'degraded' });
        if (status === 503) expect(checks[0]).toHaveProperty('transient', true);
        else {
          expect(checks[0]).not.toHaveProperty('transient');
          expect(checks[1]).toHaveProperty('transient', true);
        }
      }
    } finally {
      await admin.close();
    }

    // Internal token verification rejects missing/wrong tokens and accepts exact token.
    const internalToken = randomBytes(24).toString('hex');
    expect(() => verifyInternalToken(internalToken, undefined)).toThrowError(
      expect.objectContaining({ code: ErrorCodes.UNAUTHORIZED }),
    );
    expect(() => verifyInternalToken(internalToken, 'wrong-token')).toThrowError(
      expect.objectContaining({ code: ErrorCodes.UNAUTHORIZED }),
    );
    expect(() => verifyInternalToken(internalToken, internalToken)).not.toThrow();

    // Internal HTTP routes enforce X-Fasrun-Internal-Token.
    const server = Fastify({ logger: false });
    registerConnectStoreInternalRoutes(server, {
      repository: repo,
      audit: createPostgresAuditService(appPool),
      internalToken,
    });
    try {
      const unauth = await server.inject({
        method: 'GET',
        url: `/internal/connect/v1/integrations?orgId=${orgA}`,
      });
      expect(unauth.statusCode).toBe(500); // unhandled FasrunError without backend error handler still rejects

      const ok = await server.inject({
        method: 'GET',
        url: `/internal/connect/v1/integrations?orgId=${orgA}`,
        headers: { [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json<{ items: unknown[] }>().items).toHaveLength(1);
    } finally {
      await server.close();
    }
  });
});

it('isolates runtime variable envelopes, overrides, rotations and restoration across tenants', async () => {
  const { registerRuntimeVariables } = await import('../application/runtime-variables.js');
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });
  const pool = new pg.Pool({ connectionString: db.appUrl });
  pools.push(pool);
  const database = createDatabaseService(pool, 'connect'),
    server = Fastify(),
    record = vi.fn();
  let orgId = newId('org');
  const principalId = newId('mem');
  server.addHook('preHandler', (req, _reply, next) => {
    req.fasrunPrincipal = { orgId, principalId, kind: 'member' };
    next();
  });
  registerRuntimeVariables(
    server,
    database,
    { record },
    {
      masterKey: randomBytes(32).toString('base64'),
      references: () => Promise.resolve([]),
      access: (_req, team) => Promise.resolve(!team || team === 'team_a'),
    },
  );
  const url = '/api/connect/v1/runtime-variables',
    teamUrl = url + '?teamId=team_a';
  const payload = { key: 'MY_SECRET', kind: 'secret', value: 'sensitive-value' };
  try {
    expect((await server.inject({ url, method: 'PUT', payload })).statusCode).toBe(200);
    expect((await server.inject({ url: teamUrl, method: 'PUT', payload })).statusCode).toBe(403);
    expect(
      (await server.inject({ url, method: 'PUT', payload: { ...payload, allowTeamOverride: true } })).statusCode,
    ).toBe(200);
    expect(
      (await server.inject({ url: teamUrl, method: 'PUT', payload: { ...payload, value: 'team-value' } })).statusCode,
    ).toBe(200);
    const view = await server.inject(teamUrl);
    expect(view.body).not.toMatch(/sensitive-value|team-value|envelope|ciphertext/);
    expect(view.json()).toMatchObject({ items: [{ source: 'team_override' }] });
    expect(view.json<{ items: { effective: string }[] }>().items[0]?.effective).toMatch(/^sha256:/);
    expect((await server.inject({ url: teamUrl + '&key=MY_SECRET', method: 'DELETE' })).statusCode).toBe(200);
    expect((await server.inject(teamUrl)).json()).toMatchObject({
      items: [{ source: 'organization', teamOverride: null }],
    });
    expect(JSON.stringify(record.mock.calls)).not.toContain('sensitive-value');
    orgId = newId('org');
    expect((await server.inject(url)).json()).toEqual({ items: [] });
  } finally {
    await server.close();
  }
});
