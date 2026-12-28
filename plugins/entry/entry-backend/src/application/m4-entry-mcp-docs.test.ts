// Unit tests for SF-8 T008: MCP risk normalization, strict 403 readonly mode, grouped endpoints, admin independent authz, client verification, M4 MCP tools, and versioned docs / llms.txt (R-entry-007, D-8, TC-MCP-002, TC-MCP-003).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import type { AuthenticatedPrincipal, AuthService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DEFAULT_RISK_ATTRIBUTES,
  MCP_PROTOCOL_VERSION_TARGET,
  normalizeRiskAttributes,
} from '@fasrun/plugin-entry-common';
import type { TodoNotificationService } from '@fasrun/plugin-entry-node';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createMcpToolRegistry } from './contract-registry.js';
import { createDocsService, DEFAULT_DOCS_VERSION } from './docs-service.js';
import { registerEntryDocsRoutes } from './entry-routes.js';
import { createM1McpTools, type McpWorkSummary } from './m1-mcp-tools.js';
import { createM3EntryMcpTools } from './m3-mcp-tools.js';
import { createM4McpTools } from './m4-mcp-tools.js';
import { mountStatelessMcpRoutes, type McpTimelineEvent } from './mcp-server.js';

function createM4McpTestHarness(canResolveTodo?: Parameters<typeof createM4McpTools>[0]['canResolveTodo']) {
  const registry = createMcpToolRegistry();
  const audit = createInMemoryAuditService();
  const timeline: McpTimelineEvent[] = [];
  const works = new Map<string, McpWorkSummary>();
  let seq = 0;

  const todoSvc = {
    getTodo: vi.fn(() =>
      Promise.resolve({ teamId: 'team_a', assigneeMemberIds: ['mem_dev'], escalatedToMemberIds: [] }),
    ),
    listTodos: vi.fn(() =>
      Promise.resolve([
        {
          id: 'tod_1',
          orgId: 'org_a',
          workId: 'wrk_1',
          gateId: 'gat_1',
          teamId: 'tem_a',
          kind: 'waiting_input',
          title: '澄清退款回调重试策略',
          status: 'pending',
          assigneeMemberIds: ['mem_dev'],
          decisionCard: { blockingReason: 'need choice', options: [], allowFreeTextAnswer: true },
          changeSummarySinceLastView: [],
          escalationLevel: 0,
          deadlineAt: null,
          externalCardRefs: [],
          resolvedBy: null,
          resolvedByName: null,
          resolvedChannel: null,
          resolvedAt: null,
          createdAt: '2026-12-16T00:00:00.000Z',
          updatedAt: '2026-12-16T00:00:00.000Z',
          createdBy: 'system',
          version: 1,
        },
      ]),
    ),
    listNotifications: vi.fn(() => Promise.resolve([])),
    resolveTodo: vi.fn((input: { todoId?: string; actorName: string; channel: string }) => {
      if (input.todoId === 'tod_missing') {
        return Promise.resolve({ resolvedTodos: [], syncResults: [] });
      }
      return Promise.resolve({
        resolvedTodos: [
          {
            id: input.todoId ?? 'tod_1',
            orgId: 'org_a',
            workId: 'wrk_1',
            gateId: 'gat_1',
            teamId: 'tem_a',
            kind: 'waiting_input',
            title: '澄清退款回调重试策略',
            status: 'completed',
            assigneeMemberIds: ['mem_dev'],
            decisionCard: { blockingReason: 'need choice', options: [], allowFreeTextAnswer: true },
            changeSummarySinceLastView: [],
            escalationLevel: 0,
            deadlineAt: null,
            externalCardRefs: [],
            resolvedBy: 'mem_dev',
            resolvedByName: input.actorName,
            resolvedChannel: input.channel,
            resolvedAt: '2026-12-16T01:00:00.000Z',
            createdAt: '2026-12-16T00:00:00.000Z',
            updatedAt: '2026-12-16T01:00:00.000Z',
            createdBy: 'system',
            version: 2,
          },
        ],
        syncResults: [
          { channel: 'feishu' as const, synced: true },
          { channel: 'github' as const, synced: false, error: 'rate_limited' },
        ],
      });
    }),
  } as unknown as TodoNotificationService;

  const docsService = createDocsService({ version: DEFAULT_DOCS_VERSION });

  for (const tool of createM1McpTools({
    workbenchBaseUrl: 'https://workbench.example.test',
    startWork: (input, ctx) => {
      seq += 1;
      const now = '2026-12-16T00:00:00.000Z';
      const work: McpWorkSummary = {
        id: `wrk_m4_${seq}`,
        orgId: ctx.orgId,
        projectId: input.projectId,
        teamId: input.teamId ?? 'tem_core',
        repo: input.repo ?? 'xinghe/payments',
        title: input.title,
        workType: input.workType ?? 'feature',
        status: 'front_running',
        phase: 'front',
        createdAt: now,
        updatedAt: now,
      };
      works.set(work.id, work);
      return Promise.resolve(work);
    },
    getWork: (id) => Promise.resolve(works.get(id) ?? null),
    listWorks: () => Promise.resolve({ items: [...works.values()], nextCursor: null, hasMore: false }),
    answerQuestion: (input, ctx) =>
      Promise.resolve({
        workId: input.workId,
        questionId: input.questionId,
        recorded: true,
        actorDisplay: ctx.actorDisplay,
      }),
    getSpecLayer: () => Promise.resolve(null),
    readDataRef: () => Promise.resolve(null),
    revokeAuthorization: (input, ctx) =>
      Promise.resolve({
        authorizationRecordId: input.authorizationRecordId,
        revoked: true,
        actorDisplay: ctx.actorDisplay,
      }),
  })) {
    registry.registerMcpTool(tool);
  }

  for (const tool of createM3EntryMcpTools({ todoNotificationService: todoSvc })) {
    registry.registerMcpTool(tool);
  }

  for (const tool of createM4McpTools({
    ...(canResolveTodo ? { canResolveTodo } : {}),
    todoNotificationService: todoSvc,
    docsService,
    listGuidelines: () =>
      Promise.resolve([{ id: 'ogl_1', title: '先规格后代码纪律', category: 'engineering', status: 'active' }]),
    listSpecDrifts: () =>
      Promise.resolve([
        { id: 'drf_1', source: 'missing_test_trace', capability: 'entry', title: '缺少用例追溯', status: 'open' },
      ]),
  })) {
    registry.registerMcpTool(tool);
  }

  // Register a tool WITHOUT explicit risk declaration to verify conservative default (non-readOnly, non-idempotent).
  registry.registerMcpTool({
    name: 'orchestration.implicit_risk_action',
    group: 'work',
    description: 'Tool omitting risk attributes to test conservative defaults',
    permission: 'work.create',
    inputSchema: z.object({ note: z.string() }).strict(),
    outputSchema: z.object({ ok: z.boolean() }),
    execute: () => Promise.resolve({ ok: true }),
  });

  const principals = new Map<string, AuthenticatedPrincipal>([
    [
      'tok-member',
      {
        principalId: 'mem_dev',
        memberId: 'mem_dev',
        orgId: 'org_a',
        kind: 'member',
        actorDisplay: '林舟',
        clientName: 'cursor-ide-mcp',
      },
    ],
    [
      'tok-admin',
      {
        principalId: 'mem_admin',
        memberId: 'mem_admin',
        orgId: 'org_a',
        kind: 'member',
        actorDisplay: '周明',
        clientName: 'cursor-ide-mcp',
      },
    ],
    [
      'tok-unregistered',
      {
        principalId: 'mem_dev',
        memberId: 'mem_dev',
        orgId: 'org_a',
        kind: 'member',
        actorDisplay: '林舟',
        clientName: 'rogue-client',
      },
    ],
  ]);

  const auth: AuthService = {
    authenticate(token) {
      const p = principals.get(token);
      if (!p) throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid token');
      return Promise.resolve(p);
    },
    authorize(input) {
      if (input.permission === 'member.manage') {
        return Promise.resolve({
          allowed: input.principal.principalId === 'mem_admin',
          reason: 'Only org_admin can access admin MCP endpoints',
        });
      }
      return Promise.resolve({ allowed: true });
    },
  };

  const server = Fastify({ logger: false });
  mountStatelessMcpRoutes(server, {
    toolRegistry: registry,
    auth,
    audit,
    onTimelineEvent: (evt) => {
      timeline.push(evt);
    },
    verifyMcpClientAccess: ({ clientId, group }) => {
      if (clientId === 'cursor-ide-mcp') {
        return Promise.resolve({
          allowed: true,
          clientName: 'Cursor IDE (星河)',
          allowedGroups: ['work', 'spec', 'todo', 'knowledge', 'data', 'admin'],
        });
      }
      return Promise.resolve({
        allowed: false,
        reason: `Client "${clientId}" is not registered (group: ${group ?? 'default'})`,
      });
    },
    workbenchBaseUrl: 'https://workbench.example.test',
  });
  registerEntryDocsRoutes(server, { prefix: '/api/entry/v1', docsService });

  return { server, registry, audit, timeline, docsService, todoSvc, works };
}

describe('SF-8 T008 M4 MCP contracts, grouped endpoints, readonly 403, and versioned docs (R-entry-007)', () => {
  it('TC-MCP-002 normalizes omitted/partial risk attributes conservatively, rejects invalid risk, and enforces strict 403 readonly mode', async () => {
    expect(normalizeRiskAttributes(undefined)).toEqual(DEFAULT_RISK_ATTRIBUTES);
    expect(normalizeRiskAttributes({ readOnly: true })).toEqual({
      readOnly: true,
      destructive: false,
      idempotent: false,
    });

    const badReg = createMcpToolRegistry();
    expect(() =>
      badReg.registerMcpTool({
        name: 'entry.bad_risk_tool',
        group: 'work',
        description: 'Invalid risk',
        permission: 'work.view',
        risk: { readOnly: 'not-a-bool' as unknown as boolean },
        inputSchema: z.object({}),
        outputSchema: z.object({}),
        execute: () => Promise.resolve({}),
      }),
    ).toThrowError(FasrunError);

    const { server, audit, works } = createM4McpTestHarness();
    try {
      // 1) Default endpoint includes work, spec, todo, knowledge, data — NEVER admin!
      const listDefault = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
      });
      expect(listDefault.statusCode).toBe(200);
      const tools = listDefault.json<{
        result: { tools: Array<{ name: string; annotations: Record<string, boolean>; _meta: { group: string } }> };
      }>().result.tools;
      const names = tools.map((t) => t.name);
      expect(names).toContain('orchestration.start_work');
      expect(names).toContain('entry.list_todos');
      expect(names).toContain('entry.answer_todo');
      expect(names).toContain('entry.search_docs');
      expect(names).toContain('knowledge.list_guidelines');
      expect(names).toContain('spec.list_drifts');
      expect(names).not.toContain('identity.revoke_authorization');

      // Omitted risk tool is exposed as non-readOnly / non-destructive / non-idempotent.
      const implicitTool = tools.find((t) => t.name === 'orchestration.implicit_risk_action');
      expect(implicitTool?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      });

      // 2) Strict D-8 readonly header blocks omitted-risk & mutating tools with HTTP 403 `entry.mcp_readonly_blocked`!
      const blockedByHeader = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/work',
        headers: {
          authorization: 'Bearer tok-member',
          'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
          'x-fasrun-mcp-readonly': 'true',
        },
        payload: {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'orchestration.implicit_risk_action', arguments: { note: 'blocked' } },
        },
      });
      expect(blockedByHeader.statusCode).toBe(403);
      expect(blockedByHeader.json()).toMatchObject({
        status: 403,
        code: 'entry.mcp_readonly_blocked',
      });
      expect(works.size).toBe(0);

      // Strict D-8 `?readonly=true` query param also returns HTTP 403 `entry.mcp_readonly_blocked` for mutating tool,
      // while ALLOWING readOnly tools (e.g. entry.search_docs)!
      const blockedByQuery = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/todo?readonly=true',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'entry.answer_todo', arguments: { todoId: 'tod_1', answerText: 'yes' } },
        },
      });
      expect(blockedByQuery.statusCode).toBe(403);
      expect(blockedByQuery.json()).toMatchObject({ status: 403, code: 'entry.mcp_readonly_blocked' });

      const allowedReadonly = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/knowledge?readonly=true',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'entry.search_docs', arguments: { query: 'readonly' } },
        },
      });
      expect(allowedReadonly.statusCode).toBe(200);
      expect(
        allowedReadonly.json<{ result: { structuredContent: { totalCount: number } } }>().result.structuredContent
          .totalCount,
      ).toBeGreaterThan(0);

      // 3) `/api/entry/v1/mcp/admin` independent authz blocks regular member even on `tools/list` (HTTP 403)!
      const memberAdminDenied = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/admin',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: { jsonrpc: '2.0', id: 5, method: 'tools/list', params: {} },
      });
      expect(memberAdminDenied.statusCode).toBe(403);
      expect(memberAdminDenied.json()).toMatchObject({ status: 403, code: 'entry.mcp_admin_forbidden' });

      // Org admin CAN list `/api/entry/v1/mcp/admin` tools.
      const adminAllowed = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/admin',
        headers: { authorization: 'Bearer tok-admin', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: { jsonrpc: '2.0', id: 6, method: 'tools/list', params: {} },
      });
      expect(adminAllowed.statusCode).toBe(200);
      expect(
        adminAllowed.json<{ result: { tools: Array<{ name: string }> } }>().result.tools.map((t) => t.name),
      ).toEqual(['identity.revoke_authorization']);

      // 4) Unregistered MCP client is rejected with HTTP 403 `entry.mcp_client_forbidden`.
      const rogueRes = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/work',
        headers: { authorization: 'Bearer tok-unregistered', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: { jsonrpc: '2.0', id: 7, method: 'tools/list', params: {} },
      });
      expect(rogueRes.statusCode).toBe(403);
      expect(rogueRes.json()).toMatchObject({ status: 403, code: 'entry.mcp_client_forbidden' });

      // 5) Delegated clientName resolved from verifyMcpClientAccess populates audit actorDisplay "<成员> 经 <客户端名>".
      const startRes = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/work',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 8,
          method: 'tools/call',
          params: {
            name: 'orchestration.start_work',
            arguments: { projectId: 'prj_1', teamId: 'tem_core', repo: 'xinghe/payments', title: 'Add refund guard' },
          },
        },
      });
      expect(startRes.statusCode).toBe(200);
      expect(
        startRes.json<{ result: { structuredContent: { actorDisplay: string; work: { repo: string } } } }>().result
          .structuredContent,
      ).toMatchObject({
        actorDisplay: '林舟 经 Cursor IDE (星河)',
        work: { repo: 'xinghe/payments' },
      });
      const events = await audit.list!('org_a', 50);
      expect(
        events.some(
          (e) => e.action === 'mcp.orchestration.start_work' && e.actorDisplay === '林舟 经 Cursor IDE (星河)',
        ),
      ).toBe(true);
      expect(events.some((e) => e.action === 'mcp.admin_endpoint_denied')).toBe(true);
      expect(events.some((e) => e.action === 'entry.mcp_client_denied')).toBe(true);
    } finally {
      await server.close();
    }
  });

  it('checks current gate access before resolving an MCP todo with an old assignment', async () => {
    const policy = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { server, todoSvc } = createM4McpTestHarness(policy);
    try {
      const resolve = vi.spyOn(todoSvc, 'resolveTodo');
      vi.spyOn(todoSvc, 'getTodo').mockResolvedValue({
        ...(await todoSvc.listTodos({ orgId: 'org_a' }))[0]!,
        kind: 'merge_approval',
        assigneeMemberIds: ['mem_previous'],
      });
      const answer = () =>
        server.inject({
          method: 'POST',
          url: '/api/entry/v1/mcp/todo',
          headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
          payload: {
            jsonrpc: '2.0',
            id: 21,
            method: 'tools/call',
            params: { name: 'entry.answer_todo', arguments: { todoId: 'tod_1', decision: 'approve' } },
          },
        });
      await answer();
      expect(resolve).not.toHaveBeenCalled();
      await answer();
      expect(policy).toHaveBeenCalledWith('org_a', expect.objectContaining({ id: 'tod_1' }), 'mem_dev');
      expect(resolve).toHaveBeenCalledTimes(1);
    } finally {
      await server.close();
    }
  });

  it('TC-MCP-003 executes entry.answer_todo, knowledge/spec tools, entry.search_docs, and serves llms.txt / llms-full.txt', async () => {
    const { server, docsService } = createM4McpTestHarness();
    try {
      // 1) entry.answer_todo via /api/entry/v1/mcp/todo
      const badAnswer = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/todo',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 20,
          method: 'tools/call',
          params: { name: 'entry.answer_todo', arguments: { todoId: 'tod_1' } },
        },
      });
      expect(badAnswer.json<{ result: { isError: boolean } }>().result.isError).toBe(true);

      const missingTodo = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/todo',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 21,
          method: 'tools/call',
          params: { name: 'entry.answer_todo', arguments: { todoId: 'tod_missing', adoptRecommended: true } },
        },
      });
      expect(missingTodo.json<{ result: { isError: boolean } }>().result.isError).toBe(true);

      const okAnswer = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/todo',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 22,
          method: 'tools/call',
          params: {
            name: 'entry.answer_todo',
            arguments: { todoId: 'tod_1', selectedOptionId: 'opt_1', answerText: '采用幂等键方案', decision: 'answer' },
          },
        },
      });
      expect(okAnswer.statusCode).toBe(200);
      expect(
        okAnswer.json<{ result: { structuredContent: Record<string, unknown> } }>().result.structuredContent,
      ).toMatchObject({
        todoId: 'tod_1',
        workId: 'wrk_1',
        gateId: 'gat_1',
        status: 'completed',
        resolvedChannel: 'mcp',
        actorDisplay: '林舟 经 Cursor IDE (星河)',
      });

      // 2) knowledge.list_guidelines & spec.list_drifts
      const guidelinesRes = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/knowledge',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 23,
          method: 'tools/call',
          params: { name: 'knowledge.list_guidelines', arguments: {} },
        },
      });
      expect(
        guidelinesRes.json<{ result: { structuredContent: { totalCount: number } } }>().result.structuredContent
          .totalCount,
      ).toBe(1);

      const driftsRes = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/spec',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 24,
          method: 'tools/call',
          params: { name: 'spec.list_drifts', arguments: {} },
        },
      });
      expect(
        driftsRes.json<{ result: { structuredContent: { totalCount: number } } }>().result.structuredContent.totalCount,
      ).toBe(1);

      // 3) entry.search_docs MCP tool with category & version filters
      const docsMcpRes = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/knowledge',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 25,
          method: 'tools/call',
          params: {
            name: 'entry.search_docs',
            arguments: { query: 'OpenAPI 3.1', category: 'openapi', version: DEFAULT_DOCS_VERSION, limit: 5 },
          },
        },
      });
      expect(docsMcpRes.statusCode).toBe(200);
      const docsPayload = docsMcpRes.json<{
        result: { structuredContent: { version: string; totalCount: number; items: Array<{ slug: string }> } };
      }>().result.structuredContent;
      expect(docsPayload.version).toBe(DEFAULT_DOCS_VERSION);
      expect(docsPayload.totalCount).toBeGreaterThanOrEqual(1);
      expect(docsPayload.items[0]?.slug).toBe('openapi');

      // Non-matching version returns 0 hits cleanly; also exercise whitespace query, slug exact match, long snippet, extraEntries, and default search options.
      expect(docsService.searchDocs({ query: 'mcp', version: '9.9.9' }).totalCount).toBe(0);
      expect(docsService.searchDocs({ query: '   ' }).totalCount).toBe(0);
      expect(docsService.searchDocs({ query: 'cli' }).items[0]?.slug).toBe('cli');
      expect(docsService.listEntries()).toHaveLength(8);
      expect(docsService.listEntries({ category: 'skills', version: DEFAULT_DOCS_VERSION })).toHaveLength(1);
      expect(docsService.listEntries({ version: '9.9.9' })).toHaveLength(0);

      const customDocs = createDocsService({
        extraEntries: [
          {
            id: 'doc-custom-long',
            slug: 'custom-long',
            title: 'Custom Long Snippet Entry',
            category: 'overview',
            version: DEFAULT_DOCS_VERSION,
            path: 'docs/custom.md',
            summary: 'Extra custom entry',
            keywords: ['customlong'],
            content: `${'A'.repeat(240)} customlong marker\nsecond line`,
          },
          {
            id: 'doc-custom-empty-lines',
            slug: 'custom-empty',
            title: 'Custom Keyword Only Entry',
            category: 'overview',
            version: DEFAULT_DOCS_VERSION,
            path: 'docs/empty.md',
            summary: 'Keyword only match without matching content line',
            keywords: ['onlykeywordmatch'],
            content: 'Unrelated first line content for fallback snippet extraction',
          },
        ],
      });
      const longHit = customDocs.searchDocs({ query: 'customlong' }).items[0];
      expect(longHit?.snippet.endsWith('...')).toBe(true);
      const fallbackHit = customDocs.searchDocs({ query: 'onlykeywordmatch' }).items[0];
      expect(fallbackHit?.snippet).toContain('Unrelated first line');

      // Exercise entry.answer_todo adoptRecommended path & entry.search_docs default optional args
      const adoptRes = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/todo',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 26,
          method: 'tools/call',
          params: { name: 'entry.answer_todo', arguments: { todoId: 'tod_1', adoptRecommended: true } },
        },
      });
      expect(adoptRes.statusCode).toBe(200);
      expect(
        adoptRes.json<{ result: { structuredContent: { status: string } } }>().result.structuredContent.status,
      ).toBe('completed');

      const docsDefaultArgs = await server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp/knowledge',
        headers: { authorization: 'Bearer tok-member', 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: {
          jsonrpc: '2.0',
          id: 27,
          method: 'tools/call',
          params: { name: 'entry.search_docs', arguments: { query: 'Fasfile' } },
        },
      });
      expect(docsDefaultArgs.statusCode).toBe(200);
      expect(
        docsDefaultArgs.json<{ result: { structuredContent: { totalCount: number } } }>().result.structuredContent
          .totalCount,
      ).toBeGreaterThan(0);

      // Minimal createM4McpTools without optional dependencies returns only entry.search_docs
      expect(createM4McpTools({ docsService }).map((t) => t.name)).toEqual(['entry.search_docs']);

      // 4) HTTP /docs/llms.txt, /docs/llms-full.txt, and /docs/search
      const llmsTxt = await server.inject({ method: 'GET', url: '/api/entry/v1/docs/llms.txt' });
      expect(llmsTxt.statusCode).toBe(200);
      expect(llmsTxt.body).toContain('帆驭 (Fasrun)');
      expect(llmsTxt.body).toContain('entry.search_docs');
      expect(llmsTxt.body).toContain('skills/fasrun-work/SKILL.md');

      const llmsFull = await server.inject({ method: 'GET', url: '/api/entry/v1/docs/llms-full.txt' });
      expect(llmsFull.statusCode).toBe(200);
      expect(llmsFull.body).toContain('OpenAPI 3.1');
      expect(llmsFull.body).toContain('entry.mcp_readonly_blocked');

      const httpSearch = await server.inject({
        method: 'GET',
        url: '/api/entry/v1/docs/search?q=fasrun+work+start&category=cli&limit=3',
      });
      expect(httpSearch.statusCode).toBe(200);
      expect(httpSearch.json<{ totalCount: number; items: Array<{ slug: string }> }>().items[0]?.slug).toBe('cli');

      const emptySearch = await server.inject({ method: 'GET', url: '/api/entry/v1/docs/search' });
      expect(emptySearch.statusCode).toBe(422);
    } finally {
      await server.close();
    }
  });
});
