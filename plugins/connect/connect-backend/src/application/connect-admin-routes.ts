// Control-plane C9 HTTP routes for external integration health overview and MCP pre-registered client management (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { CreateMcpClientInputSchema, UpdateMcpClientInputSchema } from '@fasrun/plugin-connect-common';
import type { McpClientRegistryService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

export interface RegisterConnectAdminRoutesOptions {
  readonly prefix?: string;
  readonly mcpClientRegistryService: McpClientRegistryService;
}

function sendConnectAdminError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/connect.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'connect.validation_failed',
        detail: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
  }
  if (error instanceof FasrunError) {
    const status =
      error.code === ErrorCodes.UNAUTHORIZED
        ? 401
        : error.code === ErrorCodes.FORBIDDEN
          ? 403
          : error.code === ErrorCodes.NOT_FOUND
            ? 404
            : error.code === ErrorCodes.CONFLICT
              ? 409
              : error.code === ErrorCodes.VALIDATION_FAILED
                ? 422
                : 500;
    const problemCode = typeof error.details?.['problemCode'] === 'string' ? error.details['problemCode'] : error.code;
    return reply
      .status(status)
      .type('application/problem+json')
      .send({
        type: `https://fasrun.dev/errors/${problemCode}`,
        title: error.message,
        status,
        code: problemCode,
        detail: error.message,
      });
  }
  throw error;
}

export function registerConnectAdminRoutes(server: FastifyInstance, options: RegisterConnectAdminRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  server.get(
    `${prefix}/integrations`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists external integrations with health status and last reconciliation summary for C9',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const overview = await options.mcpClientRegistryService.getIntegrationsHealth(principal.orgId);
      return reply.status(200).send(overview);
    },
  );

  server.get(
    `${prefix}/mcp-clients`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists pre-registered MCP OAuth clients for the caller organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { includeDisabled?: string };
      const includeDisabled = query.includeDisabled !== 'false';
      const items = await options.mcpClientRegistryService.listClients(principal.orgId, { includeDisabled });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/mcp-clients`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Pre-registers a new MCP OAuth client allowed to request tokens in this organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreateMcpClientInputSchema.parse(request.body);
        const client = await options.mcpClientRegistryService.registerClient({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ client });
      } catch (error) {
        return sendConnectAdminError(reply, error);
      }
    },
  );

  server.put(
    `${prefix}/mcp-clients/:id`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Updates scopes, groups, metadata, or enabled state of a pre-registered MCP client',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = UpdateMcpClientInputSchema.parse(request.body ?? {});
        const client = await options.mcpClientRegistryService.updateClient({
          orgId: principal.orgId,
          id: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ client });
      } catch (error) {
        return sendConnectAdminError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/mcp-clients/:id/disable`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Disables a pre-registered MCP OAuth client so it can no longer obtain tokens',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const client = await options.mcpClientRegistryService.disableClient({
          orgId: principal.orgId,
          id: params.id,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ client });
      } catch (error) {
        return sendConnectAdminError(reply, error);
      }
    },
  );
}
