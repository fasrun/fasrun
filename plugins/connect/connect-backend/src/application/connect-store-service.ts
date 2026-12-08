// Core-side persistence service and internal HTTP endpoints (/internal/connect/v1/*) (SF-5 T007, D-7).
// Mounted ONLY on fasrun-core-svc; persists opaque ciphertext envelopes and never sees plaintext or master keys.
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { InternalCreateIntegrationRequest } from '@fasrun/plugin-connect-common';
import type { ConnectIntegrationService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

export function createConnectIntegrationService(options: {
  readonly repository: ConnectStoreRepository;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}): ConnectIntegrationService {
  const clock = options.clock ?? (() => new Date());

  return {
    getIntegration(orgId, integrationId) {
      return options.repository.findIntegrationById(orgId, integrationId);
    },

    listIntegrations(orgId) {
      return options.repository.listIntegrations(orgId);
    },

    async disableIntegration(input) {
      const disabled = await options.repository.disableIntegration(input.orgId, input.integrationId, clock());
      if (!disabled) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${input.integrationId}" not found`, {
          integrationId: input.integrationId,
          problemCode: 'connect.integration_not_found',
        });
      }
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.integration_disabled',
        { integrationId: disabled.id, provider: disabled.provider, name: disabled.name },
      );
      return disabled;
    },
  };
}

function readInternalHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

const INTERNAL_ROUTE_AUTH_CONFIG = {
  fasrunAuth: {
    // Internal token verification runs explicitly inside each handler (timingSafeEqual); never exposed to public internet.
    permission: 'public',
    risk: { readOnly: false, destructive: false, idempotent: false },
    summary: 'Internal core-store connect persistence endpoint protected by X-Fasrun-Internal-Token',
  },
} as const;

/** Registers `/internal/connect/v1/*` routes on fasrun-core-svc's Fastify instance (D-7). */
export function registerConnectStoreInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly repository: ConnectStoreRepository;
    readonly audit: AuditService;
    readonly internalToken: string;
    readonly clock?: () => Date;
  },
): void {
  const clock = options.clock ?? (() => new Date());

  server.post('/internal/connect/v1/integrations', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    const body = request.body as InternalCreateIntegrationRequest;
    const created = await options.repository.createIntegrationWithEnvelopes({
      orgId: body.orgId,
      provider: body.provider,
      name: body.name,
      scope: body.scope,
      config: body.config,
      healthStatus: body.healthStatus,
      envelopes: body.envelopes,
      createdBy: body.actorId,
    });
    await options.audit.record(
      { orgId: body.orgId, actorId: body.actorId, requestId: request.id },
      'connect.integration_registered',
      {
        integrationId: created.id,
        provider: created.provider,
        name: created.name,
        scope: created.scope,
        secretKinds: body.envelopes.map((e) => e.secretKind),
        keyFingerprint: created.keyFingerprint,
      },
    );
    return reply.status(201).send(created);
  });

  server.get('/internal/connect/v1/integrations', { config: INTERNAL_ROUTE_AUTH_CONFIG }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readInternalHeader(request));
    const query = request.query as { orgId?: string };
    if (!query.orgId) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Query parameter orgId is required', {
        problemCode: 'connect.org_id_required',
      });
    }
    const items = await options.repository.listIntegrations(query.orgId);
    return reply.send({ items });
  });

  server.get(
    '/internal/connect/v1/integrations/:id',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const params = request.params as { id: string };
      const query = request.query as { orgId?: string };
      if (!query.orgId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Query parameter orgId is required', {
          problemCode: 'connect.org_id_required',
        });
      }
      const item = await options.repository.findIntegrationById(query.orgId, params.id);
      if (!item) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${params.id}" not found`, {
          integrationId: params.id,
          problemCode: 'connect.integration_not_found',
        });
      }
      return reply.send(item);
    },
  );

  server.post(
    '/internal/connect/v1/integrations/:id/disable',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const params = request.params as { id: string };
      const body = request.body as { orgId?: string; actorId?: string };
      if (!body.orgId || !body.actorId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'orgId and actorId are required', {
          problemCode: 'connect.validation_failed',
        });
      }
      const disabled = await options.repository.disableIntegration(body.orgId, params.id, clock());
      if (!disabled) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${params.id}" not found`, {
          integrationId: params.id,
          problemCode: 'connect.integration_not_found',
        });
      }
      await options.audit.record(
        { orgId: body.orgId, actorId: body.actorId, requestId: request.id },
        'connect.integration_disabled',
        { integrationId: disabled.id, provider: disabled.provider, name: disabled.name },
      );
      return reply.send(disabled);
    },
  );

  server.get(
    '/internal/connect/v1/integrations/:id/envelopes',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const params = request.params as { id: string };
      const query = request.query as { orgId?: string };
      if (!query.orgId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Query parameter orgId is required', {
          problemCode: 'connect.org_id_required',
        });
      }
      const envelopes = await options.repository.listEnvelopes(query.orgId, params.id);
      return reply.send({ envelopes });
    },
  );
}
