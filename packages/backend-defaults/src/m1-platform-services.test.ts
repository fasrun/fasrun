// M1 default platform services & HTTP protection tests (SF-5 T001, D-1).
// TC-ENTRY-002 — R-entry-001.S2: Idempotency-Key replay/conflict, ETag/If-Match 412, RFC 9457 problem+json, route permission enforcement.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  coreServices,
  createBackendPlugin,
  type AuditService,
  type DataRefService,
  type EventsService,
  type FileStorageService,
} from '@fasrun/backend-plugin-api';
import {
  ErrorCodes,
  isFasrunError,
  newId,
  PROBLEM_JSON_CONTENT_TYPE,
  REDACTED_PLACEHOLDER,
} from '@fasrun/contracts-core';
import { afterEach, describe, expect, it } from 'vitest';
import { assertIfMatch, authProviderRegistryRef, computeEtag, createBackend, type Backend } from './index.js';

const backends: Backend[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(backends.splice(0).map((b) => b.stop().catch(() => undefined)));
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeStorageDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'fasrun-t001-'));
  tempDirs.push(dir);
  return dir;
}

describe('M1 default platform services (SF-5 D-1)', () => {
  it('provides fileStorage, events (idempotent dedup), audit (redacted chain) and dataRef (scope & cross-org checks)', async () => {
    const storageDir = makeStorageDir();
    let services:
      | {
          fileStorage: FileStorageService;
          events: EventsService;
          audit: AuditService;
          dataRef: DataRefService;
        }
      | undefined;

    const backend = createBackend({
      component: 'core',
      env: { FASRUN_CORE_STORAGE_DIR: storageDir },
    });
    backends.push(backend);
    backend.add(
      createBackendPlugin({
        pluginId: 'orchestration',
        register(env) {
          env.registerInit({
            deps: {
              fileStorage: coreServices.fileStorage,
              events: coreServices.events,
              audit: coreServices.audit,
              dataRef: coreServices.dataRef,
            },
            init(deps) {
              services = deps;
            },
          });
        },
      }),
    );
    await backend.start();
    expect(services).toBeDefined();
    if (!services) return;

    // FileStorage: immutable write + path traversal rejection
    const stored = await services.fileStorage.putImmutable?.(new TextEncoder().encode('hello world'));
    expect(stored?.sha256).toHaveLength(64);
    const bytes = stored ? await services.fileStorage.get(stored.key) : undefined;
    expect(new TextDecoder().decode(bytes)).toBe('hello world');
    await expect(services.fileStorage.get('../escape')).rejects.toThrow(/escapes root/);

    // Events: deduplicates duplicate eventId
    const received: unknown[] = [];
    services.events.subscribe('connect.work_item.received', (payload) => {
      received.push(payload);
      return Promise.resolve();
    });
    await services.events.publish('connect.work_item.received', { id: 1 }, { eventId: 'evt_dup_1' });
    await services.events.publish('connect.work_item.received', { id: 1 }, { eventId: 'evt_dup_1' });
    await services.events.publish('connect.work_item.received', { id: 2 }, { eventId: 'evt_dup_2' });
    expect(received).toEqual([{ id: 1 }, { id: 2 }]);

    // DataRef: writes immutable ref, enforces org & readScope, writes audit records
    const orgA = newId('org');
    const orgB = newId('org');
    const written = await services.dataRef.write?.({
      orgId: orgA,
      plugin: 'connect',
      kind: 'issue',
      content: 'Issue body with details',
      labels: { source: 'github:issue', trust: 'untrusted', readScope: ['repo:alpha'] },
      createdBy: 'mem_01J00000000000000000000000',
    });
    expect(written?.ref).toMatch(/^ref:\/\/connect\/issue\/dat_/);
    if (!written) return;

    const readOk = await services.dataRef.readWithLabels?.(written.ref, {
      orgId: orgA,
      actorId: 'mem_1',
      requestId: 'req-1',
      requiredScope: 'repo:alpha',
    });
    expect(new TextDecoder().decode(readOk?.content)).toBe('Issue body with details');
    expect(readOk?.labels.trust).toBe('untrusted');

    // Cross-org read rejected
    await expect(
      services.dataRef.readWithLabels?.(written.ref, {
        orgId: orgB,
        actorId: 'mem_2',
        requestId: 'req-2',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Out-of-scope read rejected
    await expect(
      services.dataRef.readWithLabels?.(written.ref, {
        orgId: orgA,
        actorId: 'mem_1',
        requestId: 'req-3',
        requiredScope: 'repo:beta',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Audit redaction + chain verification
    await services.audit.record(
      { orgId: orgA, actorId: 'mem_1', requestId: 'req-4', clientName: 'claude-desktop' },
      'secret.updated',
      { webhookSecret: 'plain-secret', safe: 'ok' },
    );
    const records = (await services.audit.list?.(orgA)) ?? [];
    expect(records.length).toBe(3);
    expect(records[2]?.actorDisplay).toBe('mem_1 经 claude-desktop');
    expect(records[2]?.details).toEqual({ webhookSecret: REDACTED_PLACEHOLDER, safe: 'ok' });
    expect(await services.audit.verifyChain?.(orgA)).toEqual({ ok: true, checkedCount: 3 });
  });
});

describe('HTTP protection, Idempotency-Key, ETag/If-Match & route permissions (R-entry-001)', () => {
  it('TC-ENTRY-002 enforces Idempotency-Key replay/409, ETag/If-Match 412, RFC 9457 errors and route auth', async () => {
    const orgId = newId('org');
    let createCalls = 0;
    let resourceVersion = 1;

    const backend = createBackend({
      component: 'core',
      env: { FASRUN_CORE_STORAGE_DIR: makeStorageDir() },
      enforceRoutePermissions: true,
    });
    backends.push(backend);

    backend.add(
      createBackendPlugin({
        pluginId: 'identity',
        register(env) {
          env.registerInit({
            deps: { registry: authProviderRegistryRef },
            init({ registry }) {
              registry.setProvider({
                authenticate(token) {
                  if (token === 'valid-member') {
                    return Promise.resolve({ principalId: 'mem_1', orgId, kind: 'member' });
                  }
                  if (token === 'readonly-member') {
                    return Promise.resolve({ principalId: 'mem_2', orgId, kind: 'member' });
                  }
                  return Promise.reject(new Error('invalid token'));
                },
                authorize({ principal, permission }) {
                  if (principal.principalId === 'mem_2' && permission === 'work.create') {
                    return Promise.resolve({ allowed: false, matchedRule: 'prm_deny_create' });
                  }
                  return Promise.resolve({ allowed: true });
                },
              });
            },
          });
        },
      }),
    );

    backend.add(
      createBackendPlugin({
        pluginId: 'orchestration',
        register(env) {
          env.registerInit({
            deps: { router: coreServices.httpRouter },
            init({ router }) {
              router.use((app) => {
                app.post(
                  '/works',
                  {
                    config: {
                      fasrunAuth: {
                        permission: 'work.create',
                        risk: { readOnly: false, destructive: false, idempotent: true },
                      },
                    },
                  },
                  (request, reply) => {
                    createCalls += 1;
                    const body = request.body as { title?: string };
                    return reply.status(201).send({ id: `wrk_${createCalls}`, title: body?.title ?? '' });
                  },
                );

                app.patch(
                  '/works/:id',
                  {
                    config: {
                      fasrunAuth: {
                        permission: 'work.update',
                        risk: { readOnly: false, destructive: false, idempotent: true },
                      },
                    },
                  },
                  (request, reply) => {
                    const currentEtag = computeEtag(resourceVersion);
                    assertIfMatch(request, currentEtag);
                    resourceVersion += 1;
                    return reply.header('etag', computeEtag(resourceVersion)).send({ version: resourceVersion });
                  },
                );
                return Promise.resolve();
              });
            },
          });
        },
      }),
    );

    await backend.start();

    // Missing token -> 401 RFC 9457
    const unauth = await backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      payload: { title: 'A' },
    });
    expect(unauth.statusCode).toBe(401);
    expect(unauth.headers['content-type']).toBe(PROBLEM_JSON_CONTENT_TYPE);
    expect(unauth.json()).toMatchObject({ status: 401, code: 'identity.missing_token' });

    // Lacking permission -> 403 RFC 9457
    const forbidden = await backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer readonly-member' },
      payload: { title: 'A' },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.headers['content-type']).toBe(PROBLEM_JSON_CONTENT_TYPE);
    expect(forbidden.json()).toMatchObject({ status: 403, code: 'orchestration.forbidden' });

    // Idempotency-Key: first call executes, second replays without incrementing counter
    const first = await backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer valid-member', 'idempotency-key': 'idem-key-1' },
      payload: { title: 'Feature A' },
    });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toEqual({ id: 'wrk_1', title: 'Feature A' });

    const replay = await backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer valid-member', 'idempotency-key': 'idem-key-1' },
      payload: { title: 'Feature A' },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.json()).toEqual({ id: 'wrk_1', title: 'Feature A' });
    expect(createCalls).toBe(1);

    // Same Idempotency-Key with different body -> 409 Conflict RFC 9457
    const conflict = await backend.server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { authorization: 'Bearer valid-member', 'idempotency-key': 'idem-key-1' },
      payload: { title: 'Different Payload' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.headers['content-type']).toBe(PROBLEM_JSON_CONTENT_TYPE);
    expect(conflict.json()).toMatchObject({ status: 409, code: 'orchestration.idempotency_conflict' });

    // ETag / If-Match: wrong ETag -> 412 Precondition Failed; right ETag -> 200 & updated ETag
    const stale = await backend.server.inject({
      method: 'PATCH',
      url: '/api/orchestration/v1/works/wrk_1',
      headers: { authorization: 'Bearer valid-member', 'if-match': 'W/"v999"' },
      payload: {},
    });
    expect(stale.statusCode).toBe(412);
    expect(stale.headers['content-type']).toBe(PROBLEM_JSON_CONTENT_TYPE);
    expect(stale.json()).toMatchObject({ status: 412, code: 'orchestration.etag_mismatch' });

    const updated = await backend.server.inject({
      method: 'PATCH',
      url: '/api/orchestration/v1/works/wrk_1',
      headers: { authorization: 'Bearer valid-member', 'if-match': computeEtag(1) },
      payload: {},
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.headers.etag).toBe(computeEtag(2));
    expect(updated.json()).toEqual({ version: 2 });
  });

  it('rejects startup when enforceRoutePermissions is enabled and a business route omits fasrunAuth', async () => {
    const backend = createBackend({
      component: 'core',
      env: { FASRUN_CORE_STORAGE_DIR: makeStorageDir() },
      enforceRoutePermissions: true,
    });
    backends.push(backend);
    backend.add(
      createBackendPlugin({
        pluginId: 'entry',
        register(env) {
          env.registerInit({
            deps: { router: coreServices.httpRouter },
            init({ router }) {
              router.use((app) => {
                app.get('/undeclared', (_req, reply) => reply.send({ ok: true }));
                return Promise.resolve();
              });
            },
          });
        },
      }),
    );

    const error: unknown = await backend.start().catch((e: unknown) => e);
    expect(isFasrunError(error, ErrorCodes.ROUTE_PERMISSION_MISSING)).toBe(true);
  });
});
