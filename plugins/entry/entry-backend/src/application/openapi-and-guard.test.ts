// Unit tests for mandatory permission/risk enforcement at startup and OpenAPI 3.1.0 aggregation (SF-5 T016, D-15, R-entry-001, TC-ENTRY-001, TC-ENTRY-002).
import { assertRoutesDeclarePermissions } from '@fasrun/backend-defaults';
import { ErrorCodes } from '@fasrun/contracts-core';
import { startTestBackend } from '@fasrun/test-utils';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createHttpContractRegistry, createMcpToolRegistry } from './contract-registry.js';
import { M1_RESOURCE_HTTP_CONTRACTS } from './m1-contracts.js';
import { generateOpenApi31Document } from './openapi-generator.js';
import { entryPlugin } from '../starter/plugin.js';

describe('Entry contract registry, mandatory permission check & OpenAPI 3.1.0 (SF-5 T016)', () => {
  it('TC-ENTRY-001 rejects business HTTP contracts, MCP tools, and Fastify routes that omit permission or risk metadata', () => {
    const httpReg = createHttpContractRegistry();
    expect(() =>
      httpReg.registerHttpContract({
        id: 'orchestration.missing_perm',
        plugin: 'orchestration',
        method: 'GET',
        path: '/api/orchestration/v1/unprotected',
        summary: 'Missing permission',
        permission: '',
        risk: { readOnly: true, destructive: false, idempotent: true },
        responseSchema: z.object({ ok: z.boolean() }),
      }),
    ).toThrowError(expect.objectContaining({ code: ErrorCodes.ROUTE_PERMISSION_MISSING }));

    const mcpReg = createMcpToolRegistry();
    expect(() =>
      mcpReg.registerMcpTool({
        name: 'orchestration.unsafe_tool',
        group: 'work',
        description: 'Missing permission',
        permission: 'public',
        risk: { readOnly: true, destructive: false, idempotent: true },
        inputSchema: z.object({}),
        outputSchema: z.object({}),
        execute: () => Promise.resolve({}),
      }),
    ).toThrowError(expect.objectContaining({ code: ErrorCodes.ROUTE_PERMISSION_MISSING }));

    // Startup guard on raw Fastify routes must ALSO fail if any /api/<plugin>/v1/* route lacks fasrunAuth!
    expect(() =>
      assertRoutesDeclarePermissions([
        { method: 'GET', url: '/healthz' },
        { method: 'GET', url: '/api/orchestration/v1/secret-leak' },
      ]),
    ).toThrowError(expect.objectContaining({ code: ErrorCodes.ROUTE_PERMISSION_MISSING }));
  });

  it('TC-ENTRY-002 aggregates valid OpenAPI 3.1.0 JSON covering all M1 plugins and serves /api/entry/v1/openapi.json', async () => {
    const doc = generateOpenApi31Document(M1_RESOURCE_HTTP_CONTRACTS);
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        '/api/identity/v1/members',
        '/api/identity/v1/authorizations/{id}/revoke',
        '/api/connect/v1/integrations',
        '/api/orchestration/v1/works',
        '/api/orchestration/v1/works/{id}',
        '/api/spec/v1/spec-layers',
        '/api/spec/v1/fasfile/validate',
        '/api/entry/v1/openapi.json',
      ]),
    );

    const createWorkOp = doc.paths['/api/orchestration/v1/works']?.['post'] as Record<string, unknown>;
    expect(createWorkOp['x-fasrun-permission']).toBe('work.create');
    expect(createWorkOp['x-fasrun-risk']).toEqual({ readOnly: false, destructive: false, idempotent: false });

    const backend = await startTestBackend({ features: [entryPlugin] });
    try {
      const res = await backend.server.inject({ method: 'GET', url: '/api/entry/v1/openapi.json' });
      expect(res.statusCode).toBe(200);
      const payload = res.json<{ openapi: string; paths: Record<string, unknown> }>();
      expect(payload.openapi).toBe('3.1.0');
      expect(Object.keys(payload.paths).length).toBeGreaterThanOrEqual(8);
    } finally {
      await backend.stop();
    }
  });
});
