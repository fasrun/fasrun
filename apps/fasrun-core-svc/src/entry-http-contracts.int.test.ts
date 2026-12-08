// Automated route-enumeration security, cross-org isolation, Idempotency-Key, ETag/If-Match, cursor pagination, and OpenAPI 3.1 integration tests (SF-5 T016, D-15, R-entry-001).
// TC-ENTRY-001 & TC-SEC-003 — R-entry-001.S1: enumerate ALL M1 business HTTP routes, assert permission declarations, verify 401 unauthenticated, 403 forbidden, and 403 cross-org isolation with RFC 9457 Problem Details.
// TC-ENTRY-002 — R-entry-001.S2: Idempotency-Key replay & 409 conflict, ETag/If-Match 412 precondition failed, cursor pagination, and OpenAPI 3.1.0 JSON endpoint.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthenticatedPrincipal, AuthService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId, PROBLEM_JSON_CONTENT_TYPE } from '@fasrun/contracts-core';
import {
  generateOpenApi31Document,
  M1_RESOURCE_HTTP_CONTRACTS,
  mountUnifiedResourceRoutes,
  paginateByCursor,
  type UnifiedRouteHandler,
} from '@fasrun/plugin-entry-backend';
import {
  createAuthorizationRepository,
  createAuthzService,
  createDirectoryService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import { createSpecRepository } from '@fasrun/plugin-spec-backend';
import { parseAndValidateFasfile } from '@fasrun/plugin-spec-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const servers: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupUnifiedApiServer() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);

  const audit = createPostgresAuditService(appPool);
  const identityDb = createDatabaseService(appPool, 'identity');
  const directoryRepo = createIdentityDirectoryRepository(identityDb);
  const directory = createDirectoryService({
    repository: directoryRepo,
    audit,
  });
  const authz = createAuthzService({
    repository: createRbacRepository(identityDb),
    authorizationRepository: createAuthorizationRepository(identityDb),
    audit,
  });
  const orchRepo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const specRepo = createSpecRepository(createDatabaseService(appPool, 'spec'));

  const orgA = newId('org');
  const orgB = newId('org');

  const adminA = await directory.createMember({
    orgId: orgA,
    name: 'OrgA Admin',
    email: 'admin@orga.test',
    actorId: 'system:test',
  });
  const unauthMemberA = await directory.createMember({
    orgId: orgA,
    name: 'OrgA NoRole',
    email: 'norole@orga.test',
    actorId: 'system:test',
  });
  const adminB = await directory.createMember({
    orgId: orgB,
    name: 'OrgB Admin',
    email: 'admin@orgb.test',
    actorId: 'system:test',
  });

  // Grant adminA full org_admin + platform_admin so they can exercise every positive path; unauthMemberA has NO roles at all!
  await authz.assignRole({
    orgId: orgA,
    memberId: adminA.id,
    roleCode: 'platform_admin',
    scopeType: 'organization',
    scopeRefId: orgA,
    actorId: 'system:test',
    requestId: newId('req'),
  });
  await authz.assignRole({
    orgId: orgA,
    memberId: adminA.id,
    roleCode: 'org_admin',
    scopeType: 'organization',
    scopeRefId: orgA,
    actorId: 'system:test',
    requestId: newId('req'),
  });
  await authz.assignRole({
    orgId: orgB,
    memberId: adminB.id,
    roleCode: 'platform_admin',
    scopeType: 'organization',
    scopeRefId: orgB,
    actorId: 'system:test',
    requestId: newId('req'),
  });
  await authz.assignRole({
    orgId: orgB,
    memberId: adminB.id,
    roleCode: 'org_admin',
    scopeType: 'organization',
    scopeRefId: orgB,
    actorId: 'system:test',
    requestId: newId('req'),
  });

  const tokenMap = new Map<string, AuthenticatedPrincipal>([
    ['tok-admin-a', { principalId: adminA.id, orgId: orgA, kind: 'member', memberId: adminA.id }],
    ['tok-norole-a', { principalId: unauthMemberA.id, orgId: orgA, kind: 'member', memberId: unauthMemberA.id }],
    ['tok-admin-b', { principalId: adminB.id, orgId: orgB, kind: 'member', memberId: adminB.id }],
  ]);

  const authService: AuthService = {
    authenticate(token) {
      const principal = tokenMap.get(token);
      if (!principal) {
        return Promise.reject(
          new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid bearer token', { problemCode: 'identity.invalid_token' }),
        );
      }
      return Promise.resolve(principal);
    },
    async authorize(input) {
      const decision = await authz.check({
        orgId: input.principal.orgId,
        principalId: input.principal.principalId,
        permission: input.permission,
        scope: { orgId: input.principal.orgId },
        requestId: newId('req'),
      });
      return {
        allowed: decision.allowed,
        ...(decision.reason ? { reason: decision.reason } : {}),
        ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
      };
    },
  };

  const server = Fastify({ logger: false });
  servers.push(server);

  const handlers: Record<string, UnifiedRouteHandler> = {
    'identity.list_members': async (ctx) => {
      const q = ctx.query as { cursor?: string; limit?: number };
      const members = await directoryRepo.listMembers(ctx.principal!.orgId);
      return paginateByCursor(members, q);
    },
    'identity.create_member': async (ctx) => {
      const body = ctx.body as { name: string; email: string };
      return directory.createMember({
        orgId: ctx.principal!.orgId,
        name: body.name,
        email: body.email,
        actorId: ctx.principal!.principalId,
      });
    },
    'identity.revoke_authorization': (ctx) => ({
      id: newId('arv'),
      authorizationRecordId: ctx.params['id'] ?? '',
      revokedAt: new Date().toISOString(),
    }),
    'connect.list_integrations': () => ({ items: [], nextCursor: null, hasMore: false }),
    'connect.reconcile_integration': () => ({ ingested: 0, deduplicated: 0 }),
    'orchestration.list_works': async (ctx) => {
      const q = ctx.query as { cursor?: string; limit?: number };
      const works = await orchRepo.listWorks(ctx.principal!.orgId);
      return paginateByCursor(works, q);
    },
    'orchestration.create_work': async (ctx) => {
      const body = ctx.body as { projectId: string; title: string; sourceEventKey?: string };
      const created = await orchRepo.insertWork({
        orgId: ctx.principal!.orgId,
        projectId: body.projectId,
        sourceEventKey: body.sourceEventKey ?? `api:${newId('msg')}`,
        title: body.title,
        status: 'pending',
        phase: 'front',
        triggerMemberId: ctx.principal!.principalId,
        authorizationRecordId: newId('auth'),
        createdBy: ctx.principal!.principalId,
      });
      ctx.setEtag(created.version);
      return created;
    },
    'orchestration.get_work': async (ctx) => {
      const found = await orchRepo.findWorkById(ctx.principal!.orgId, ctx.params['id'] ?? '');
      if (!found) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Work not found', { problemCode: 'orchestration.work_not_found' });
      }
      ctx.setEtag(found.version);
      return found;
    },
    'orchestration.update_work': async (ctx) => {
      const workId = ctx.params['id'] ?? '';
      const existing = await orchRepo.findWorkById(ctx.principal!.orgId, workId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Work not found', { problemCode: 'orchestration.work_not_found' });
      }
      ctx.assertIfMatch(`W/"v${String(existing.version)}"`);
      const body = ctx.body as { status?: typeof existing.status };
      const updated =
        (await orchRepo.updateWork({
          orgId: ctx.principal!.orgId,
          workId,
          ...(body.status ? { status: body.status } : {}),
        })) ?? existing;
      ctx.setEtag(updated.version);
      return updated;
    },
    'spec.list_spec_layers': async (ctx) => {
      const q = ctx.query as { workId: string };
      const items = await specRepo.listSpecLayersByWork(ctx.principal!.orgId, q.workId);
      return { items };
    },
    'spec.validate_fasfile': (ctx) => {
      const body = ctx.body as { yaml: string };
      const res = parseAndValidateFasfile(body.yaml);
      return { ok: res.ok, issues: res.issues };
    },
    'entry.get_openapi': () => generateOpenApi31Document(M1_RESOURCE_HTTP_CONTRACTS),
  };

  const routes = mountUnifiedResourceRoutes(server, {
    contracts: M1_RESOURCE_HTTP_CONTRACTS,
    handlers,
    auth: authService,
  });
  await server.ready();

  return { server, routes, orgA, orgB, orchRepo };
}

function materializeSampleRequest(path: string, method: string): { url: string; payload?: Record<string, unknown> } {
  const url = path.replace(':id', newId('wrk')).concat(path.endsWith('/spec-layers') ? `?workId=${newId('wrk')}` : '');
  if (method === 'POST' && path.endsWith('/members')) {
    return { url, payload: { name: 'Test User', email: 'test@orga.test' } };
  }
  if (method === 'POST' && path.endsWith('/revoke')) {
    return { url, payload: { reason: 'revoked' } };
  }
  if (method === 'POST' && path.endsWith('/reconcile')) {
    return { url, payload: { repo: 'fasrun/demo' } };
  }
  if (method === 'POST' && path.endsWith('/works')) {
    return { url, payload: { projectId: 'proj-1', title: 'Sample work' } };
  }
  if (method === 'PATCH' && path.includes('/works/')) {
    return { url, payload: { status: 'executing' } };
  }
  if (method === 'POST' && path.endsWith('/fasfile/validate')) {
    return { url, payload: { yaml: 'version: 1\n' } };
  }
  return { url };
}

describe('Unified resourceful HTTP API, route permission enumeration, Idempotency-Key, ETag, and OpenAPI 3.1 (SF-5 T016)', () => {
  it('TC-ENTRY-001 TC-SEC-003 enumerates EVERY business HTTP route verifying permission declaration, 401 unauthenticated, 403 forbidden, and 403 cross-org isolation with RFC 9457', async () => {
    const { server, routes, orgA } = await setupUnifiedApiServer();

    const businessRoutes = routes.filter(
      (r) =>
        r.method !== 'HEAD' && r.method !== 'OPTIONS' && r.url.startsWith('/api/') && r.auth?.permission !== 'public',
    );
    expect(businessRoutes.length).toBeGreaterThanOrEqual(11);

    for (const route of businessRoutes) {
      // 1) Every business route MUST declare permission and risk metadata.
      expect(route.auth?.permission).toBeTruthy();
      expect(route.auth?.risk).toBeDefined();

      const sample = materializeSampleRequest(route.url, route.method);

      // 2) Unauthenticated request -> 401 RFC 9457 Problem Details.
      const unauthRes = await server.inject({
        method: route.method as 'GET' | 'POST' | 'PATCH',
        url: sample.url,
        ...(sample.payload ? { payload: sample.payload } : {}),
      });
      expect(unauthRes.statusCode, `Expected 401 for unauthenticated ${route.method} ${route.url}`).toBe(401);
      expect(String(unauthRes.headers['content-type'])).toContain(PROBLEM_JSON_CONTENT_TYPE);
      expect(unauthRes.json()).toMatchObject({ status: 401, code: 'identity.missing_token' });

      // 3) Authenticated principal WITHOUT required permission -> 403 RFC 9457 Problem Details.
      const forbiddenRes = await server.inject({
        method: route.method as 'GET' | 'POST' | 'PATCH',
        url: sample.url,
        headers: { authorization: 'Bearer tok-norole-a' },
        ...(sample.payload ? { payload: sample.payload } : {}),
      });
      expect(forbiddenRes.statusCode, `Expected 403 for unauthorized ${route.method} ${route.url}`).toBe(403);
      expect(String(forbiddenRes.headers['content-type'])).toContain(PROBLEM_JSON_CONTENT_TYPE);
      expect(forbiddenRes.json()).toMatchObject({ status: 403 });
      expect(String(forbiddenRes.json<{ code: string }>().code)).toMatch(/^[a-z]+\.forbidden$/);

      // 4) Authenticated admin from Organization B targeting Organization A -> 403 cross-org isolation RFC 9457!
      const crossOrgRes = await server.inject({
        method: route.method as 'GET' | 'POST' | 'PATCH',
        url: sample.url,
        headers: {
          authorization: 'Bearer tok-admin-b',
          'x-fasrun-org-id': orgA,
        },
        ...(sample.payload ? { payload: sample.payload } : {}),
      });
      expect(crossOrgRes.statusCode, `Expected 403 cross-org for ${route.method} ${route.url}`).toBe(403);
      expect(String(crossOrgRes.headers['content-type'])).toContain(PROBLEM_JSON_CONTENT_TYPE);
      expect(crossOrgRes.json()).toMatchObject({ status: 403, code: 'entry.cross_org_forbidden' });
    }
  });

  it('TC-ENTRY-002 enforces Idempotency-Key replay & 409 conflict, ETag/If-Match 412 precondition failed, cursor pagination, and OpenAPI 3.1.0', async () => {
    const { server, orgA, orchRepo } = await setupUnifiedApiServer();
    const authHeaders = { authorization: 'Bearer tok-admin-a' };

    // 1) Idempotency-Key replay: repeating the exact POST returns the first created work with 0 duplicates!
    const createPayload = { projectId: 'proj-entry', title: 'Idempotent Work 1' };
    const firstCreate = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { ...authHeaders, 'idempotency-key': 'idem-work-create-1' },
      payload: createPayload,
    });
    expect(firstCreate.statusCode).toBe(201);
    const work1 = firstCreate.json<{ id: string; version: number }>();
    expect(work1.id).toMatch(/^wrk_/);

    const replayCreate = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { ...authHeaders, 'idempotency-key': 'idem-work-create-1' },
      payload: createPayload,
    });
    expect(replayCreate.statusCode).toBe(201);
    expect(replayCreate.headers['idempotency-replayed']).toBe('true');
    expect(replayCreate.json<{ id: string }>().id).toBe(work1.id);
    expect(await orchRepo.listWorks(orgA)).toHaveLength(1);

    // Same Idempotency-Key with DIFFERENT payload -> 409 Conflict (RFC 9457)!
    const conflictCreate = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: { ...authHeaders, 'idempotency-key': 'idem-work-create-1' },
      payload: { projectId: 'proj-entry', title: 'Different Payload' },
    });
    expect(conflictCreate.statusCode).toBe(409);
    expect(String(conflictCreate.headers['content-type'])).toContain(PROBLEM_JSON_CONTENT_TYPE);

    // 2) ETag / If-Match optimistic concurrency control -> stale ETag returns 412 Precondition Failed!
    const getRes = await server.inject({
      method: 'GET',
      url: `/api/orchestration/v1/works/${work1.id}`,
      headers: authHeaders,
    });
    expect(getRes.statusCode).toBe(200);
    const etagV1 = String(getRes.headers['etag']);
    expect(etagV1).toBe('W/"v1"');

    const patchOk = await server.inject({
      method: 'PATCH',
      url: `/api/orchestration/v1/works/${work1.id}`,
      headers: { ...authHeaders, 'if-match': etagV1 },
      payload: { status: 'executing' },
    });
    expect(patchOk.statusCode).toBe(200);
    expect(patchOk.headers['etag']).toBe('W/"v2"');

    const patchStale = await server.inject({
      method: 'PATCH',
      url: `/api/orchestration/v1/works/${work1.id}`,
      headers: { ...authHeaders, 'if-match': etagV1 },
      payload: { status: 'completed' },
    });
    expect(patchStale.statusCode).toBe(412);
    expect(String(patchStale.headers['content-type'])).toContain(PROBLEM_JSON_CONTENT_TYPE);
    expect(patchStale.json()).toMatchObject({ status: 412, code: 'orchestration.etag_mismatch' });

    // 3) Cursor pagination across 2 works.
    await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/works',
      headers: authHeaders,
      payload: { projectId: 'proj-entry', title: 'Work 2' },
    });
    const page1 = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/works?limit=1',
      headers: authHeaders,
    });
    expect(page1.statusCode).toBe(200);
    const p1 = page1.json<{ items: Array<{ id: string }>; nextCursor: string | null; hasMore: boolean }>();
    expect(p1.items).toHaveLength(1);
    expect(p1.hasMore).toBe(true);
    expect(p1.nextCursor).toBeTruthy();

    const page2 = await server.inject({
      method: 'GET',
      url: `/api/orchestration/v1/works?limit=1&cursor=${encodeURIComponent(p1.nextCursor!)}`,
      headers: authHeaders,
    });
    expect(page2.statusCode).toBe(200);
    const p2 = page2.json<{ items: Array<{ id: string }>; nextCursor: string | null; hasMore: boolean }>();
    expect(p2.items).toHaveLength(1);
    expect(p2.items[0]?.id).not.toBe(p1.items[0]?.id);
    expect(p2.hasMore).toBe(false);

    // 4) OpenAPI 3.1.0 endpoint returns valid JSON covering all M1 plugins.
    const openapiRes = await server.inject({ method: 'GET', url: '/api/entry/v1/openapi.json' });
    expect(openapiRes.statusCode).toBe(200);
    const doc = openapiRes.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.paths['/api/orchestration/v1/works']).toBeDefined();
    expect(doc.paths['/api/identity/v1/members']).toBeDefined();
    expect(doc.paths['/api/connect/v1/integrations']).toBeDefined();
    expect(doc.paths['/api/spec/v1/spec-layers']).toBeDefined();
  });
});
