// Unit tests covering M3 entry-backend application branches: EventStreamHub, UnifiedSearchService, and M3 MCP tools (SF-7 T011, D-4, D-5, R-entry-004, R-entry-005).
import type { SearchResultItem, UserSearchHistoryItem } from '@fasrun/plugin-entry-common';
import type { TodoNotificationService } from '@fasrun/plugin-entry-node';
import Fastify from 'fastify';
import { registerEntryTodoNotificationRoutes } from './entry-routes.js';
import { describe, expect, it, vi } from 'vitest';
import type { EntrySearchRepository } from '../infrastructure/search-repository.js';
import { createEntryEventStreamHub } from './event-stream-hub.js';
import { createM3EntryMcpTools, createM3SearchMcpTool } from './m3-mcp-tools.js';
import { createSearchProviderRegistry, createUnifiedSearchService } from './search-service.js';

describe('M3 entry-backend application unit coverage (EventStreamHub, SearchService, M3 MCP Tools)', () => {
  it('routes org-scoped SSE events cleanly and tracks subscriber counts', () => {
    const hub = createEntryEventStreamHub();
    const orgAEvents: unknown[] = [];
    const orgBEvents: unknown[] = [];

    expect(hub.getSubscriberCount()).toBe(0);
    expect(hub.getSubscriberCount('org_a')).toBe(0);

    // Publishing with no subscribers still increments sequence safely
    const first = hub.publish('org_a', 'todo.updated', { todoId: 'tod_0' });
    expect(first.seq).toBe(1);

    const unsubA1 = hub.subscribe('org_a', (e) => orgAEvents.push(e));
    const unsubA2 = hub.subscribe('org_a', (e) => orgAEvents.push(e));
    const unsubB = hub.subscribe('org_b', (e) => orgBEvents.push(e));

    expect(hub.getSubscriberCount('org_a')).toBe(2);
    expect(hub.getSubscriberCount()).toBe(3);

    hub.publish('org_a', 'todo.count_changed', { todoId: 'tod_1' });
    expect(orgAEvents).toHaveLength(2);
    expect(orgBEvents).toHaveLength(0);

    unsubA1();
    expect(hub.getSubscriberCount('org_a')).toBe(1);
    unsubA2();
    expect(hub.getSubscriberCount('org_a')).toBe(0);
    unsubB();
    expect(hub.getSubscriberCount()).toBe(0);
  });

  it('executes parallel cross-domain search with deduplication, content-exclusion, authz filtering, and per-user history', async () => {
    const registry = createSearchProviderRegistry();
    const history: UserSearchHistoryItem[] = [];
    const storedDocs: SearchResultItem[] = [
      {
        entityType: 'work',
        entityId: 'wrk_1',
        code: 'SF-1051',
        title: '订单退款回调超时重试',
        status: 'waiting_input',
        teamId: 'tem_a',
        requiredPermission: 'work.view',
        score: 0.7,
        providerId: 'entry.pg_trgm',
      },
      {
        entityType: 'work',
        entityId: 'wrk_excluded',
        code: 'SF-9999',
        title: '内容排除项',
        status: 'executing',
        teamId: 'tem_a',
        requiredPermission: 'work.view',
        score: 0.99,
        providerId: 'entry.pg_trgm',
        contentExcluded: true,
      },
      {
        entityType: 'work',
        entityId: 'wrk_denied',
        code: 'SF-1052',
        title: '无权限工作',
        status: 'executing',
        teamId: 'tem_secret',
        requiredPermission: 'secret.view',
        score: 0.85,
        providerId: 'entry.pg_trgm',
      },
    ];

    const repo = {
      upsertDocument: vi.fn(() => Promise.resolve()),
      deleteDocument: vi.fn(() => Promise.resolve()),
      searchDocuments: vi.fn(() => Promise.resolve(storedDocs)),
      recordHistory: vi.fn(
        (input: {
          orgId: string;
          memberId: string;
          kind: 'query' | 'visit';
          queryText?: string;
          entityType?: SearchResultItem['entityType'];
          entityId?: string;
          entityTitle?: string;
        }) => {
          history.push({
            id: `ush_${String(history.length + 1)}`,
            orgId: input.orgId,
            memberId: input.memberId,
            kind: input.kind,
            queryText: input.queryText ?? null,
            entityType: input.entityType ?? null,
            entityId: input.entityId ?? null,
            entityTitle: input.entityTitle ?? null,
            createdAt: '2026-12-15T00:00:00.000Z',
          });
          return Promise.resolve();
        },
      ),
      listHistory: vi.fn(() => Promise.resolve(history)),
    } as unknown as EntrySearchRepository;

    const specProvider = {
      id: 'spec.provider',
      entityTypes: ['spec' as const, 'work' as const],
      search: () =>
        Promise.resolve<SearchResultItem[]>([
          // Higher score duplicate for wrk_1 -> wins deduplication
          {
            entityType: 'work',
            entityId: 'wrk_1',
            code: 'SF-1051',
            title: '订单退款回调超时重试',
            status: 'waiting_input',
            teamId: 'tem_a',
            requiredPermission: 'work.view',
            score: 0.95,
            providerId: 'spec.provider',
          },
          // Tie-score work to exercise code tie-break sort
          {
            entityType: 'work',
            entityId: 'wrk_0',
            code: 'SF-1048',
            title: '结算接口幂等键校验',
            status: 'completed',
            teamId: 'tem_a',
            requiredPermission: 'work.view',
            score: 0.95,
            providerId: 'spec.provider',
          },
          {
            entityType: 'spec',
            entityId: 'spc_1',
            code: 'R-entry-005',
            title: '统一搜索元数据索引',
            status: 'active',
            teamId: null,
            requiredPermission: 'work.view',
            score: 0.9,
            providerId: 'spec.provider',
          },
        ]),
    };
    registry.registerSearchProvider(specProvider);
    expect(registry.listSearchProviders()).toHaveLength(1);

    const searchService = createUnifiedSearchService({
      repository: repo,
      providers: registry.listSearchProviders(),
      authzCheck: ({ permission }) => permission === 'work.view',
    });

    searchService.registerProvider({
      id: 'repo.provider',
      entityTypes: ['repo'],
      search: () => Promise.resolve([]),
    });

    await searchService.indexDocument({
      orgId: 'org_a',
      entityType: 'work',
      entityId: 'wrk_1',
      code: 'SF-1051',
      title: '订单退款回调超时重试',
      status: 'waiting_input',
      teamId: 'tem_a',
      requiredPermission: 'work.view',
      actorId: 'usr_1',
    });
    await searchService.removeDocument('org_a', 'work', 'wrk_1');

    // Empty query returns empty immediately
    expect((await searchService.search({ orgId: 'org_a', principalId: 'usr_1', query: '   ' })).totalCount).toBe(0);

    // Full search filters contentExcluded & unauthorized items, deduplicates, sorts, and records query history
    const res = await searchService.search({
      orgId: 'org_a',
      principalId: 'usr_1',
      query: 'SF-',
      teamId: 'tem_a',
    });
    expect(res.totalCount).toBe(3);
    const workGroup = res.groups.find((g) => g.entityType === 'work');
    expect(workGroup?.items.map((i) => i.code)).toEqual(['SF-1048', 'SF-1051']);

    // Filtered by entityTypes + recordHistory: false
    const specOnly = await searchService.search({
      orgId: 'org_a',
      principalId: 'usr_1',
      query: '搜索',
      entityTypes: ['spec'],
      recordHistory: false,
      limit: 5,
    });
    expect(specOnly.groups.map((g) => g.entityType)).toEqual(['spec']);

    // Record visit and retrieve recent
    await searchService.recordVisit({
      orgId: 'org_a',
      memberId: 'usr_1',
      entityType: 'work',
      entityId: 'wrk_1',
      entityTitle: 'SF-1051',
    });
    const recent = await searchService.getRecent('org_a', 'usr_1');
    expect(recent.recentQueries).toHaveLength(1);
    expect(recent.recentVisits).toHaveLength(1);

    // Cover M3 MCP tools (entry.list_todos, entry.list_notifications, entry.search)
    const todoSvc = {
      listTodos: vi.fn(() =>
        Promise.resolve([
          {
            id: 'tod_1',
            workId: 'wrk_1',
            gateId: 'gat_1',
            teamId: 'tem_a',
            kind: 'waiting_input',
            title: 'Clarify SF-1051',
            status: 'pending',
            escalationLevel: 0,
            deadlineAt: null,
          },
        ]),
      ),
      listNotifications: vi.fn(() =>
        Promise.resolve([
          {
            id: 'ntf_1',
            topic: 'work.merged',
            severity: 'info',
            title: 'Merged',
            summary: 'Done',
            workId: 'wrk_1',
            readAt: null,
            savedAt: null,
            channelDeliveryStatus: { workbench: 'delivered' },
          },
        ]),
      ),
    } as unknown as TodoNotificationService;

    const mcpCtx = {
      orgId: 'org_a',
      principalId: 'usr_1',
      actorDisplay: 'usr_1',
      permissions: ['work.view'],
      readOnlyMode: false,
      requestId: 'req_1',
    };
    const [listTodosTool, listNotifsTool] = createM3EntryMcpTools({ todoNotificationService: todoSvc });
    const searchTool = createM3SearchMcpTool({ searchService });

    const todosOut = (await listTodosTool!.execute(
      { status: 'pending', teamId: 'tem_a', workId: 'wrk_1' },
      mcpCtx,
    )) as {
      pendingCount: number;
    };
    expect(todosOut.pendingCount).toBe(1);

    const notifsOut = (await listNotifsTool!.execute({ unreadOnly: true, savedOnly: false }, mcpCtx)) as {
      unreadCount: number;
    };
    expect(notifsOut.unreadCount).toBe(1);

    const searchOut = (await searchTool.execute(
      { query: 'SF-1051', entityTypes: ['work'], teamId: 'tem_a', limit: 10 },
      mcpCtx,
    )) as { totalCount: number };
    expect(searchOut.totalCount).toBe(2);
  });
});

it('checks team, assignee, choice and required confirmation before resolving an inbox decision', async () => {
  const app = Fastify();
  const resolveTodo = vi.fn(() =>
    Promise.resolve({
      resolvedTodos: [],
      syncResults: [{ channel: 'github', synced: false, error: 'private' }],
    }),
  );
  const todo = {
    teamId: 'T1',
    assigneeMemberIds: ['M1'],
    decisionCard: {
      allowFreeTextAnswer: true,
      options: [{ id: 'x', value: 'reject', requireNote: true, danger: true }],
    },
  };
  app.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunPrincipal: { orgId: 'O', memberId: 'M1' } });
    done();
  });
  registerEntryTodoNotificationRoutes(app, {
    teamScope: () => 'T1',
    eventHub: createEntryEventStreamHub(),
    todoNotificationService: {
      getTodo: () => Promise.resolve(todo),
      resolveTodo,
    } as unknown as TodoNotificationService,
  });
  const submit = (payload: Record<string, unknown>) =>
    app.inject({ url: '/todos/t1/resolve', method: 'POST', payload });
  const valid = { decision: 'reject', selectedOptionId: 'x', answerText: 'reason', confirmedRisk: true };
  try {
    todo.teamId = 'T2';
    expect((await submit(valid)).statusCode).toBe(404);
    todo.teamId = 'T1';
    todo.assigneeMemberIds = [];
    expect((await submit(valid)).statusCode).toBe(403);
    todo.assigneeMemberIds = ['M1'];
    for (const invalid of [
      { selectedOptionId: 'other' },
      { additionalContext: 'secret' },
      { targetNodeId: 'node' },
      { decision: 'route_back', targetNodeId: 1, selectedOptionId: undefined },
      { decision: 'add_context_rerun', additionalContext: {}, selectedOptionId: undefined },
      { answerText: ' ' },
      { confirmedRisk: false },
      { decision: 'approve' },
      { decision: 'adopt_recommendation' },
      { selectedOptionId: undefined },
    ])
      expect((await submit({ ...valid, ...invalid })).statusCode).toBe(400);
    expect(resolveTodo).not.toHaveBeenCalled();
    Object.assign(todo, { assigneeMemberIds: [], escalatedToMemberIds: ['M1'] });
    const res = await submit(valid);
    expect(res.statusCode).toBe(200);
    expect(res.json<{ syncResults: unknown[] }>().syncResults).toEqual([{ channel: 'github', synced: false }]);
    expect(resolveTodo).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

it('uses the scoped team capacity, independent of the member queue, and masks credentials', async () => {
  const app = Fastify();
  app.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunPrincipal: { orgId: 'O', memberId: 'M1' } });
    done();
  });
  const check = vi.fn(() => Promise.resolve({ pendingCount: 8, maxPendingDecisions: 8, allowed: false }));
  const listTodos = vi.fn(() =>
    Promise.resolve([{ status: 'pending', decisionCard: { blockingReason: 'Bearer privateKey' } }]),
  );
  registerEntryTodoNotificationRoutes(app, {
    canViewTeam: (_request, teamId) => Promise.resolve(teamId === 'T1'),
    teamScope: (req) => (req.headers['x-team'] === 'T1' ? 'T1' : undefined),
    eventHub: createEntryEventStreamHub(),
    todoNotificationService: {
      listTodos,
      checkTeamPendingDecisionCapacity: check,
    } as unknown as TodoNotificationService,
  });
  try {
    const all = await app.inject({ url: '/todos' });
    expect(all.json()).not.toHaveProperty('teamPendingCapacity');
    expect(all.body).not.toContain('privateKey');
    expect((await app.inject({ url: '/todos?teamId=T2' })).statusCode).toBe(403);
    expect(check).not.toHaveBeenCalled();
    const scoped = await app.inject({ url: '/todos', headers: { 'x-team': 'T1' } });
    expect(scoped.json()).toMatchObject({
      pendingCount: 1,
      teamPendingCapacity: { pendingCount: 8, maxPendingDecisions: 8, pausedByLimit: true },
    });
    expect(check).toHaveBeenCalledWith('O', 'T1', 'proactive');
    expect((await app.inject({ url: '/todos?teamId=T2', headers: { 'x-team': 'T1' } })).statusCode).toBe(403);
    expect(check).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

it('CH-1 replays only newer events from the requested organization in a bounded window', () => {
  const hub = createEntryEventStreamHub();
  const first = hub.publish('a', 'session.message_created', { workId: 'one' });
  hub.publish('b', 'session.message_created', { workId: 'two' });
  hub.publish('a', 'inbox.item_updated', { workId: 'one' });
  const seen: string[] = [];
  hub.subscribe('a', (e) => seen.push(e.type), first.seq)();
  expect(seen).toEqual(['inbox.item_updated']);
  for (let i = 0; i < 300; i++) hub.publish('a', 'execution.updated', {});
  let count = 0;
  hub.subscribe('a', () => count++, 0)();
  expect(count).toBe(256);
});

it('advances the local SSE sequence on remote delivery and never lowers the tenant cursor', () => {
  const hub = createEntryEventStreamHub();
  const first = hub.publish('a', 'execution.updated', {});
  hub.receive({ ...first, seq: 9876 });
  hub.receive({ ...first, seq: 123 });
  expect(hub.lastSeq?.('a')).toBe(9876);
  expect(hub.lastSeq?.('b')).toBe(0);
  expect(hub.publish('a', 'execution.updated', {}).seq).toBe(9877);
});
