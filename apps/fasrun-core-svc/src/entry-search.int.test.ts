// Real PostgreSQL pg_trgm + RLS + CoreHost + RBAC + MCP integration tests for cross-domain unified metadata search (SF-7 T005, D-5, R-entry-005, TC-SRC-001, TC-SRC-002).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { createConnectStoreRepository } from '@fasrun/plugin-connect-backend';
import {
  ALL_RESOURCE_HTTP_CONTRACTS,
  createM3SearchMcpTool,
  generateOpenApi31Document,
} from '@fasrun/plugin-entry-backend';
import {
  assertMetadataOnlySearchPayload,
  type RecentSearchSummary,
  type UnifiedSearchResponse,
} from '@fasrun/plugin-entry-common';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createOrchestrationSearchProvider } from '@fasrun/plugin-orchestration-backend';
import { createSpecSearchProvider } from '@fasrun/plugin-spec-backend';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Cross-domain unified metadata search with pg_trgm, RBAC, content exclusion, and RLS (R-entry-005)', () => {
  it('TC-SRC-001 executes parallel cross-domain prefix & fuzzy pg_trgm search across HTTP and MCP without exposing ticket body or source code', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
    pools.push(ownerPool);
    const extRes = await ownerPool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`,
    );
    expect(extRes.rows).toHaveLength(1);

    // Verify search_document table schema contains metadata columns only (zero ticket body / source code columns).
    const colsRes = await ownerPool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'entry' AND table_name = 'search_document'`,
    );
    const colNames = colsRes.rows.map((r) => r.column_name);
    expect(colNames).not.toContain('ticket_body');
    expect(colNames).not.toContain('source_code');
    expect(colNames).not.toContain('raw_prompt');

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-src-001', createdBy: 'sys' });
    const teamPay = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '支付核心团队',
      slug: 'pay-core',
      createdBy: 'sys',
    });
    const alice = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林晓',
      email: 'linxiao@xinghe.tech',
      createdBy: 'sys',
    });
    const zhou = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周明',
      email: 'zhouming@xinghe.tech',
      createdBy: 'sys',
    });
    await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamPay.id, memberId: alice.id, createdBy: 'sys' });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: alice.id,
      roleCode: 'team_lead',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });

    // Seed real connect repository integration in PostgreSQL.
    const connectDb = createDatabaseService(appPool, 'connect');
    const connectRepo = createConnectStoreRepository(connectDb);
    await connectRepo.createIntegrationWithEnvelopes({
      orgId: orgA.id,
      provider: 'github',
      name: '星河 GitHub',
      scope: ['xinghe/payment-reconcile', 'xinghe/portal-web'],
      config: { appId: '99100' },
      healthStatus: 'healthy',
      envelopes: [],
      createdBy: alice.id,
    });

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-alice') {
          return Promise.resolve({ principalId: alice.id, memberId: alice.id, orgId: orgA.id, kind: 'member' });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (input) => baseAuth.authorize!(input) } : {}),
    };

    const workId = newId('wrk');
    const execId = newId('run');
    const specId = newId('spc');

    const orchestrationProvider = createOrchestrationSearchProvider({
      listWorks: (orgId) =>
        orgId === orgA.id
          ? [
              {
                id: workId,
                code: 'SF-7',
                title: '支付对账超时补偿工作项',
                status: 'in_progress',
                teamId: teamPay.id,
              },
            ]
          : [],
      listExecutions: (orgId) =>
        orgId === orgA.id
          ? [
              {
                id: execId,
                code: 'RUN-701',
                title: 'SF-7 支付对账流水校验执行',
                status: 'running',
                teamId: teamPay.id,
              },
            ]
          : [],
    });

    const specProvider = createSpecSearchProvider({
      listSpecs: (orgId) =>
        orgId === orgA.id
          ? [
              {
                id: specId,
                code: 'R-entry-005',
                title: 'SF-7 跨领域统一搜索规格',
                status: 'active',
                teamId: teamPay.id,
              },
            ]
          : [],
    });

    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      auth: testAuth,
      searchProviders: [orchestrationProvider, specProvider],
    });
    hosts.push(host);
    await host.backend.start();

    // Index pg_trgm documents for fuzzy title & page navigation matching.
    await host.unifiedSearchService.indexDocument({
      orgId: orgA.id,
      entityType: 'work',
      entityId: newId('wrk'),
      code: 'SF-702',
      title: '跨境支付对账异常工作流',
      status: 'open',
      teamId: teamPay.id,
      requiredPermission: 'work.view',
      actorId: alice.id,
    });
    await host.unifiedSearchService.indexDocument({
      orgId: orgA.id,
      entityType: 'page',
      entityId: 'page_todos',
      code: '/todos',
      title: '待办中心与审批工作台',
      status: 'active',
      requiredPermission: 'work.view',
      actorId: alice.id,
    });

    // Guard against forbidden body/code payloads at runtime.
    expect(() =>
      assertMetadataOnlySearchPayload({
        code: 'SF-7',
        title: 'metadata',
        ticketBody: 'sensitive full ticket body',
      }),
    ).toThrow(/forbids storing raw untrusted content field/i);
    expect(() =>
      assertMetadataOnlySearchPayload({
        code: 'SF-7',
        title: 'metadata',
        sourceCode: 'const secret = 1;',
      }),
    ).toThrow(/forbids storing raw untrusted content field/i);

    // 1. Code prefix search hits work, execution, and spec providers in parallel and groups by entityType.
    const prefixRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/entry/v1/search?q=SF-7',
      headers: { authorization: 'Bearer tok-alice' },
    });
    expect(prefixRes.statusCode).toBe(200);
    const prefixBody = prefixRes.json<UnifiedSearchResponse>();
    expect(prefixBody.groups.map((g) => g.entityType)).toEqual(['work', 'execution', 'spec']);
    expect(prefixBody.totalCount).toBeGreaterThanOrEqual(4);
    expect(prefixBody.groups.find((g) => g.entityType === 'work')?.items.some((i) => i.code === 'SF-7')).toBe(true);
    expect(prefixBody.groups.find((g) => g.entityType === 'execution')?.items[0]?.code).toBe('RUN-701');
    expect(prefixBody.groups.find((g) => g.entityType === 'spec')?.items[0]?.code).toBe('R-entry-005');

    // Verify zero body/code keys leaked in any returned item.
    for (const group of prefixBody.groups) {
      for (const item of group.items) {
        expect(item).not.toHaveProperty('ticketBody');
        expect(item).not.toHaveProperty('sourceCode');
        expect(item).not.toHaveProperty('rawPrompt');
      }
    }

    // 2. Chinese title fuzzy search hits pg_trgm indexed work & orchestration provider.
    const zhRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/entry/v1/search?q=${encodeURIComponent('支付对账')}`,
      headers: { authorization: 'Bearer tok-alice' },
    });
    expect(zhRes.statusCode).toBe(200);
    const zhBody = zhRes.json<UnifiedSearchResponse>();
    const zhWorkCodes = zhBody.groups.find((g) => g.entityType === 'work')?.items.map((i) => i.code) ?? [];
    expect(zhWorkCodes).toContain('SF-7');
    expect(zhWorkCodes).toContain('SF-702');

    // 3. Repo provider (connect) & member provider (identity) hits.
    const repoRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/entry/v1/search?q=xinghe/payment',
      headers: { authorization: 'Bearer tok-alice' },
    });
    expect(repoRes.statusCode).toBe(200);
    const repoBody = repoRes.json<UnifiedSearchResponse>();
    expect(repoBody.groups.find((g) => g.entityType === 'repo')?.items[0]?.code).toBe('xinghe/payment-reconcile');

    const memberRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/entry/v1/search?q=${encodeURIComponent(zhou.name)}`,
      headers: { authorization: 'Bearer tok-alice' },
    });
    expect(memberRes.statusCode).toBe(200);
    const memberBody = memberRes.json<UnifiedSearchResponse>();
    expect(memberBody.groups.find((g) => g.entityType === 'member')?.items[0]?.entityId).toBe(zhou.id);

    // 4. MCP tool `entry.search` returns identical grouped results to HTTP `GET /api/entry/v1/search`.
    const searchTool = createM3SearchMcpTool({ searchService: host.unifiedSearchService });
    const mcpResult = (await searchTool.execute(
      { query: 'SF-7' },
      {
        orgId: orgA.id,
        principalId: alice.id,
        actorDisplay: alice.name,
        permissions: ['work.view'],
        readOnlyMode: true,
        requestId: newId('req'),
      },
    )) as UnifiedSearchResponse;
    expect(mcpResult).toEqual(prefixBody);

    // 5. OpenAPI 3.1 contract exposes search and recent endpoints.
    const openapi = generateOpenApi31Document(ALL_RESOURCE_HTTP_CONTRACTS);
    expect(openapi.paths['/api/entry/v1/search']).toBeDefined();
    expect(openapi.paths['/api/entry/v1/search/recent']).toBeDefined();
  });

  it('TC-SRC-002 enforces RBAC permission filtering, content exclusion, cross-org RLS isolation, and per-member recent search history isolation', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技 A', slug: 'xinghe-src-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '星河科技 B', slug: 'xinghe-src-b', createdBy: 'sys' });

    const aliceMember = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '普通成员小李',
      email: 'li@org-a.test',
      createdBy: 'sys',
    });
    const bobAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '管理员老王',
      email: 'wang@org-a.test',
      createdBy: 'sys',
    });
    const carolOrgB = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '外组织成员小陈',
      email: 'chen@org-b.test',
      createdBy: 'sys',
    });

    // Alice holds `member` (has `work.view`, lacks `member.manage`); Bob holds `org_admin` (has both).
    await authz.assignRole({
      orgId: orgA.id,
      memberId: aliceMember.id,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: bobAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: carolOrgB.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: newId('req'),
    });

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-alice') {
          return Promise.resolve({
            principalId: aliceMember.id,
            memberId: aliceMember.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        if (token === 'tok-bob') {
          return Promise.resolve({
            principalId: bobAdmin.id,
            memberId: bobAdmin.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (input) => baseAuth.authorize!(input) } : {}),
    };

    const excludedFromProviderId = newId('wrk');
    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      auth: testAuth,
      // Simulate a misbehaving provider that emits a contentExcluded=true item to verify service-level defense in depth.
      searchProviders: [
        {
          id: 'test.leaky_excluded_provider',
          entityTypes: ['work'],
          search: () =>
            Promise.resolve([
              {
                entityType: 'work',
                entityId: excludedFromProviderId,
                code: 'SF-EXCL-PROV',
                title: '清算密钥核心配置',
                status: 'open',
                teamId: null,
                requiredPermission: 'work.view',
                contentExcluded: true,
                score: 0.99,
                providerId: 'test.leaky_excluded_provider',
              },
            ]),
        },
      ],
    });
    hosts.push(host);
    await host.backend.start();

    const viewableId = newId('wrk');
    const adminOnlyId = newId('wrk');
    const excludedDbId = newId('wrk');
    const orgBDocId = newId('wrk');

    // Seed Org A documents: (1) viewable, (2) admin-only, (3) content-excluded.
    await host.unifiedSearchService.indexDocument({
      orgId: orgA.id,
      entityType: 'work',
      entityId: viewableId,
      code: 'SF-PUB-1',
      title: '清算密钥公开说明文档',
      status: 'open',
      requiredPermission: 'work.view',
      contentExcluded: false,
      actorId: bobAdmin.id,
    });
    await host.unifiedSearchService.indexDocument({
      orgId: orgA.id,
      entityType: 'work',
      entityId: adminOnlyId,
      code: 'SF-ADM-2',
      title: '清算密钥管理员审批单',
      status: 'open',
      requiredPermission: 'member.manage',
      contentExcluded: false,
      actorId: bobAdmin.id,
    });
    await host.unifiedSearchService.indexDocument({
      orgId: orgA.id,
      entityType: 'work',
      entityId: excludedDbId,
      code: 'SF-EXCL-DB',
      title: '清算密钥内容排除绝密项',
      status: 'open',
      requiredPermission: 'work.view',
      contentExcluded: true,
      actorId: bobAdmin.id,
    });

    // Seed Org B document with identical search keyword.
    await host.unifiedSearchService.indexDocument({
      orgId: orgB.id,
      entityType: 'work',
      entityId: orgBDocId,
      code: 'SF-ORGB-9',
      title: '清算密钥跨组织机密项',
      status: 'open',
      requiredPermission: 'work.view',
      contentExcluded: false,
      actorId: carolOrgB.id,
    });

    // 1. Ordinary member Alice queries: sees ONLY viewableId; admin-only, content-excluded (DB & provider), and Org B are filtered out.
    const aliceRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/entry/v1/search?q=${encodeURIComponent('清算密钥')}`,
      headers: { authorization: 'Bearer tok-alice' },
    });
    expect(aliceRes.statusCode).toBe(200);
    const aliceBody = aliceRes.json<UnifiedSearchResponse>();
    const aliceIds = aliceBody.groups.flatMap((g) => g.items.map((i) => i.entityId));
    expect(aliceIds).toEqual([viewableId]);
    expect(aliceIds).not.toContain(adminOnlyId);
    expect(aliceIds).not.toContain(excludedDbId);
    expect(aliceIds).not.toContain(excludedFromProviderId);
    expect(aliceIds).not.toContain(orgBDocId);

    // 2. Org admin Bob queries: sees viewableId + adminOnlyId, STILL never sees content-excluded or Org B.
    const bobRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/entry/v1/search?q=${encodeURIComponent('清算密钥')}`,
      headers: { authorization: 'Bearer tok-bob' },
    });
    expect(bobRes.statusCode).toBe(200);
    const bobBody = bobRes.json<UnifiedSearchResponse>();
    const bobIds = bobBody.groups.flatMap((g) => g.items.map((i) => i.entityId));
    expect(bobIds).toContain(viewableId);
    expect(bobIds).toContain(adminOnlyId);
    expect(bobIds).not.toContain(excludedDbId);
    expect(bobIds).not.toContain(excludedFromProviderId);
    expect(bobIds).not.toContain(orgBDocId);

    // 3. Per-member isolation for recent queries & recent visits (`GET/POST /api/entry/v1/search/recent`).
    await host.backend.server.inject({
      method: 'GET',
      url: `/api/entry/v1/search?q=${encodeURIComponent('小李专属查询')}`,
      headers: { authorization: 'Bearer tok-alice' },
    });
    const aliceVisitRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/search/recent',
      headers: { authorization: 'Bearer tok-alice' },
      payload: { entityType: 'work', entityId: viewableId, entityTitle: '小李最近访问工作项' },
    });
    expect(aliceVisitRes.statusCode).toBe(201);

    await host.backend.server.inject({
      method: 'GET',
      url: `/api/entry/v1/search?q=${encodeURIComponent('管理员专属查询')}`,
      headers: { authorization: 'Bearer tok-bob' },
    });
    const bobVisitRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/search/recent',
      headers: { authorization: 'Bearer tok-bob' },
      payload: { entityType: 'work', entityId: adminOnlyId, entityTitle: '管理员最近访问审批单' },
    });
    expect(bobVisitRes.statusCode).toBe(201);

    const aliceRecentRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/entry/v1/search/recent',
      headers: { authorization: 'Bearer tok-alice' },
    });
    expect(aliceRecentRes.statusCode).toBe(200);
    const aliceRecent = aliceRecentRes.json<RecentSearchSummary>();
    expect(aliceRecent.recentQueries.map((q) => q.queryText)).toContain('小李专属查询');
    expect(aliceRecent.recentQueries.map((q) => q.queryText)).not.toContain('管理员专属查询');
    expect(aliceRecent.recentVisits.map((v) => v.entityId)).toEqual([viewableId]);

    const bobRecentRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/entry/v1/search/recent',
      headers: { authorization: 'Bearer tok-bob' },
    });
    expect(bobRecentRes.statusCode).toBe(200);
    const bobRecent = bobRecentRes.json<RecentSearchSummary>();
    expect(bobRecent.recentQueries.map((q) => q.queryText)).toContain('管理员专属查询');
    expect(bobRecent.recentQueries.map((q) => q.queryText)).not.toContain('小李专属查询');
    expect(bobRecent.recentVisits.map((v) => v.entityId)).toEqual([adminOnlyId]);
  });
});
