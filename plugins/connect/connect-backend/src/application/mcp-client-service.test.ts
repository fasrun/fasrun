// Unit tests for C9 integration health overview, MCP pre-registered client registry, and HTTP routes (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { ExternalIntegration, McpClientRegistration, ReconciliationCursor } from '@fasrun/plugin-connect-common';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { McpClientRepository } from '../infrastructure/mcp-client-repository.js';
import { registerConnectAdminRoutes } from './connect-admin-routes.js';
import { createMcpClientRegistryService } from './mcp-client-service.js';

function createMemoryAudit(): { audit: AuditService; actions: string[] } {
  const actions: string[] = [];
  const audit: AuditService = {
    record: (_ctx, action): Promise<void> => {
      actions.push(action);
      return Promise.resolve();
    },
  };
  return { audit, actions };
}

function createMemoryMcpRepo(): { repo: McpClientRepository; clients: Map<string, McpClientRegistration> } {
  const clients = new Map<string, McpClientRegistration>();
  const now = () => new Date().toISOString();

  const repo: McpClientRepository = {
    insertClient: (input) => {
      const rec: McpClientRegistration = {
        id: newId('mcr'),
        orgId: input.orgId,
        clientId: input.clientId,
        name: input.name,
        description: input.description,
        allowedScopes: [...input.allowedScopes],
        allowedGroups: [...input.allowedGroups],
        redirectUris: [...input.redirectUris],
        enabled: true,
        disabledAt: null,
        disabledBy: null,
        lastUsedAt: null,
        createdAt: now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: 1,
      };
      clients.set(rec.id, rec);
      return Promise.resolve(rec);
    },
    listClients: (orgId, opts) =>
      Promise.resolve(
        [...clients.values()].filter((c) => c.orgId === orgId && (opts?.includeDisabled !== false || c.enabled)),
      ),
    getClientById: (orgId, id) => {
      const c = clients.get(id);
      return Promise.resolve(c && c.orgId === orgId ? c : undefined);
    },
    getClientByClientId: (orgId, clientId) =>
      Promise.resolve([...clients.values()].find((c) => c.orgId === orgId && c.clientId === clientId)),
    updateClient: (input) => {
      const existing = clients.get(input.id);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: McpClientRegistration = {
        ...existing,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.allowedScopes !== undefined ? { allowedScopes: [...input.allowedScopes] } : {}),
        ...(input.allowedGroups !== undefined ? { allowedGroups: [...input.allowedGroups] } : {}),
        ...(input.redirectUris !== undefined ? { redirectUris: [...input.redirectUris] } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.disabledAt !== undefined
          ? { disabledAt: input.disabledAt ? input.disabledAt.toISOString() : null }
          : {}),
        ...(input.disabledBy !== undefined ? { disabledBy: input.disabledBy } : {}),
        updatedAt: now(),
        version: existing.version + 1,
      };
      clients.set(updated.id, updated);
      return Promise.resolve(updated);
    },
    touchLastUsed: (orgId, id, usedAt) => {
      const existing = clients.get(id);
      if (existing && existing.orgId === orgId) {
        clients.set(id, { ...existing, lastUsedAt: usedAt.toISOString() });
      }
      return Promise.resolve();
    },
  };
  return { repo, clients };
}

describe('McpClientRegistryService & C9 admin routes (TC-MCP-001)', () => {
  const orgId = 'org_c9_test';

  it('TC-MCP-001 aggregates integration health summaries and manages MCP client registration/disable/verify lifecycle', async () => {
    const { repo } = createMemoryMcpRepo();
    const { audit, actions } = createMemoryAudit();

    const integrations: ExternalIntegration[] = [
      {
        id: 'int_jira_1',
        orgId,
        provider: 'jira',
        name: '星河 Jira Cloud',
        scope: ['XINGHE'],
        config: { siteUrl: 'http://127.0.0.1:18080', projectKey: 'XINGHE' },
        healthStatus: 'healthy',
        disabledAt: null,
        secretConfigured: true,
        keyFingerprint: 'fp_1',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        createdBy: 'mbr_admin',
        version: 1,
      },
      {
        id: 'int_gh_1',
        orgId,
        provider: 'github',
        name: '星河 GitHub',
        scope: ['xinghe/app'],
        config: {},
        healthStatus: 'healthy',
        disabledAt: null,
        secretConfigured: true,
        keyFingerprint: 'fp_2',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
        createdBy: 'mbr_admin',
        version: 1,
      },
      {
        id: 'int_old_1',
        orgId,
        provider: 'feishu',
        name: '已停用飞书',
        scope: ['chat_1'],
        config: {},
        healthStatus: 'disabled',
        disabledAt: '2026-06-02T00:00:00.000Z',
        secretConfigured: false,
        keyFingerprint: null,
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-02T00:00:00.000Z',
        createdBy: 'mbr_admin',
        version: 2,
      },
    ];

    const cursors: ReconciliationCursor[] = [
      {
        id: 'rec_1',
        orgId,
        integrationId: 'int_jira_1',
        repo: 'XINGHE',
        lastSyncedAt: '2026-06-03T10:00:00.000Z',
        lastRunStatus: 'ok',
        lastRunEventsEmitted: 3,
        createdAt: '2026-06-03T10:00:00.000Z',
        updatedAt: '2026-06-03T10:00:00.000Z',
        createdBy: 'sys',
        version: 1,
      },
      {
        id: 'rec_2',
        orgId,
        integrationId: 'int_gh_1',
        repo: 'xinghe/app',
        lastSyncedAt: '2026-06-03T09:00:00.000Z',
        lastRunStatus: 'failed',
        lastRunEventsEmitted: 0,
        createdAt: '2026-06-03T09:00:00.000Z',
        updatedAt: '2026-06-03T09:00:00.000Z',
        createdBy: 'sys',
        version: 1,
      },
    ];

    const svc = createMcpClientRegistryService({
      mcpClientRepository: repo,
      storeRepository: { listIntegrations: () => Promise.resolve(integrations) },
      listReconciliationCursors: () => Promise.resolve(cursors),
      audit,
    });

    const health = await svc.getIntegrationsHealth(orgId);
    expect(health.totalCount).toBe(3);
    expect(health.healthyCount).toBe(0);
    expect(health.items.find((i) => i.id === 'int_jira_1')?.healthStatus).toBe('unknown');
    expect(health.degradedCount).toBe(1);
    expect(health.disabledCount).toBe(1);
    expect(health.items.find((i) => i.id === 'int_jira_1')?.lastSyncStatus).toBe('ok');
    expect(health.items.find((i) => i.id === 'int_gh_1')?.healthStatus).toBe('degraded');

    const at = '2026-12-23T00:00:00.000Z';
    let now = Date.parse(at);
    const monitored = createMcpClientRegistryService({
      mcpClientRepository: repo,
      storeRepository: {
        listIntegrations: () =>
          Promise.resolve([
            { ...integrations[0]!, config: { checks: [{ at, status: 'healthy', source: 'scheduled' }] } },
          ]),
      },
      clock: () => new Date(now),
      audit,
    });
    expect((await monitored.getIntegrationsHealth(orgId)).healthyCount).toBe(1);
    now += 13 * 60000;
    const expired = await monitored.getIntegrationsHealth(orgId);
    expect(expired.healthyCount).toBe(0);
    expect(expired.items[0]?.healthStatus).toBe('unknown');

    // Unregistered client rejected
    const unreg = await svc.verifyActiveClient(orgId, 'unknown-mcp');
    expect(unreg.allowed).toBe(false);
    if (!unreg.allowed) expect(unreg.disabled).toBe(false);

    // Register MCP client
    const reg = await svc.registerClient({
      orgId,
      actorId: 'mbr_admin',
      requestId: 'req_1',
      payload: {
        clientId: 'cursor-mcp',
        name: 'Cursor IDE MCP',
        description: '研发团队标准 IDE 客户端',
        allowedScopes: ['work.view', 'work.create'],
        allowedGroups: ['work', 'spec', 'todo'],
        redirectUris: ['http://127.0.0.1:4321/callback'],
      },
    });
    expect(reg.enabled).toBe(true);
    expect(await svc.getClient(orgId, reg.id)).toEqual(reg);
    expect(await svc.getClientByClientId(orgId, 'cursor-mcp')).toEqual(reg);

    // Duplicate clientId -> 409
    await expect(
      svc.registerClient({
        orgId,
        actorId: 'mbr_admin',
        requestId: 'req_dup',
        payload: {
          clientId: 'cursor-mcp',
          name: 'Dup',
          allowedScopes: ['work.view'],
          allowedGroups: ['work'],
          redirectUris: [],
        },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });

    // Active client passes verify and updates lastUsedAt
    const activeCheck = await svc.verifyActiveClient(orgId, 'cursor-mcp');
    expect(activeCheck.allowed).toBe(true);

    // Disable via disableClient -> verify fails with disabled: true
    const disabled = await svc.disableClient({
      orgId,
      id: reg.id,
      actorId: 'mbr_admin',
      requestId: 'req_dis',
    });
    expect(disabled.enabled).toBe(false);
    expect(disabled.disabledAt).not.toBeNull();

    const disCheck = await svc.verifyActiveClient(orgId, 'cursor-mcp');
    expect(disCheck.allowed).toBe(false);
    if (!disCheck.allowed) expect(disCheck.disabled).toBe(true);

    // Re-enable via updateClient
    const reenabled = await svc.updateClient({
      orgId,
      id: reg.id,
      actorId: 'mbr_admin',
      requestId: 'req_reenable',
      payload: { enabled: true, name: 'Cursor IDE MCP v2' },
    });
    expect(reenabled.enabled).toBe(true);
    expect(reenabled.disabledAt).toBeNull();
    expect(actions).toEqual(
      expect.arrayContaining([
        'connect.mcp_client_registered',
        'connect.mcp_client_disabled',
        'connect.mcp_client_updated',
      ]),
    );

    // Not found checks
    await expect(
      svc.updateClient({ orgId, id: 'mcr_missing', actorId: 'mbr_admin', requestId: 'r1', payload: { name: 'x' } }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      svc.disableClient({ orgId, id: 'mcr_missing', actorId: 'mbr_admin', requestId: 'r2' }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
  });

  it('mounts C9 admin routes with problem+json error handling and auth guards', async () => {
    const { repo } = createMemoryMcpRepo();
    const { audit } = createMemoryAudit();
    const svc = createMcpClientRegistryService({
      mcpClientRepository: repo,
      storeRepository: { listIntegrations: () => Promise.resolve([]) },
      audit,
    });

    const server = Fastify();
    let authed = false;
    server.addHook('preHandler', (req, _reply, done) => {
      if (authed) {
        req.fasrunPrincipal = { principalId: 'mbr_admin', memberId: 'mbr_admin', orgId, kind: 'member' };
      }
      done();
    });
    registerConnectAdminRoutes(server, { prefix: '/api/connect/v1', mcpClientRegistryService: svc });

    // Unauthenticated -> 401
    for (const [method, url] of [
      ['GET', '/api/connect/v1/integrations'],
      ['GET', '/api/connect/v1/mcp-clients'],
      ['POST', '/api/connect/v1/mcp-clients'],
      ['PUT', '/api/connect/v1/mcp-clients/mcr_1'],
      ['POST', '/api/connect/v1/mcp-clients/mcr_1/disable'],
    ] as const) {
      expect((await server.inject({ method, url })).statusCode).toBe(401);
    }

    authed = true;
    expect((await server.inject({ method: 'GET', url: '/api/connect/v1/integrations' })).statusCode).toBe(200);
    expect((await server.inject({ method: 'POST', url: '/api/connect/v1/mcp-clients', payload: {} })).statusCode).toBe(
      422,
    );

    const createdRes = await server.inject({
      method: 'POST',
      url: '/api/connect/v1/mcp-clients',
      payload: { clientId: 'claude-desktop', name: 'Claude Desktop' },
    });
    expect(createdRes.statusCode).toBe(201);
    const id = createdRes.json<{ client: McpClientRegistration }>().client.id;

    expect(
      (await server.inject({ method: 'GET', url: '/api/connect/v1/mcp-clients?includeDisabled=false' })).statusCode,
    ).toBe(200);
    expect(
      (await server.inject({ method: 'PUT', url: `/api/connect/v1/mcp-clients/${id}`, payload: { name: 'Claude v2' } }))
        .statusCode,
    ).toBe(200);
    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      200,
    );
    expect(
      (await server.inject({ method: 'POST', url: '/api/connect/v1/mcp-clients/mcr_none/disable' })).statusCode,
    ).toBe(404);

    // Exercise remaining FasrunError status mappings
    vi.spyOn(svc, 'disableClient')
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.UNAUTHORIZED, 'u'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.FORBIDDEN, 'f'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFLICT, 'c'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.VALIDATION_FAILED, 'v'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFIG_INVALID, 'i'))
      .mockRejectedValueOnce(new Error('boom'));

    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      401,
    );
    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      403,
    );
    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      409,
    );
    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      422,
    );
    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      500,
    );
    expect((await server.inject({ method: 'POST', url: `/api/connect/v1/mcp-clients/${id}/disable` })).statusCode).toBe(
      500,
    );

    await server.close();
  });
});
