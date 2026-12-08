// Edge gateway service for fasrun-connect-svc: ZERO database access, local AES-256-GCM envelope crypto (SF-5 T007, D-7, R-connect-001).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  INTEGRATION_SECRET_KINDS,
  type EncryptedSecretEnvelope,
  type EncryptedSecretEnvelopePayload,
  type ExternalIntegration,
  type IntegrationProvider,
  type IntegrationSecretKind,
  type InternalCreateIntegrationRequest,
  type RegisterExternalIntegrationInput,
} from '@fasrun/plugin-connect-common';
import type { ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import type { FastifyInstance } from 'fastify';
import { decryptSecretEnvelope, encryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER } from './internal-auth.js';

/** Transport interface used by connectPlugin to persist opaque ciphertext envelopes in fasrun-core-svc. */
export interface ConnectStoreClient {
  createIntegration(input: InternalCreateIntegrationRequest): Promise<ExternalIntegration>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  getIntegration(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  disableIntegration(orgId: string, integrationId: string, actorId: string): Promise<ExternalIntegration>;
  listEnvelopes(orgId: string, integrationId: string): Promise<readonly EncryptedSecretEnvelope[]>;
}

/** HTTP client calling fasrun-core-svc `/internal/connect/v1/*` with `X-Fasrun-Internal-Token`. */
export function createHttpConnectStoreClient(options: {
  readonly coreUrl: string;
  readonly internalToken: string;
  readonly fetchFn?: typeof fetch;
}): ConnectStoreClient {
  const baseUrl = options.coreUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;

  async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (response.status === 404) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, 'Connect store resource not found', {
        problemCode: 'connect.integration_not_found',
      });
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new FasrunError(
        response.status === 401 ? ErrorCodes.UNAUTHORIZED : ErrorCodes.VALIDATION_FAILED,
        `Connect core store returned HTTP ${String(response.status)}: ${text}`,
        { problemCode: 'connect.store_request_failed', status: response.status },
      );
    }
    return (await response.json()) as T;
  }

  return {
    createIntegration(input) {
      return requestJson<ExternalIntegration>('/internal/connect/v1/integrations', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },

    async listIntegrations(orgId) {
      const res = await requestJson<{ items: ExternalIntegration[] }>(
        `/internal/connect/v1/integrations?orgId=${encodeURIComponent(orgId)}`,
      );
      return res.items;
    },

    async getIntegration(orgId, integrationId) {
      try {
        return await requestJson<ExternalIntegration>(
          `/internal/connect/v1/integrations/${encodeURIComponent(integrationId)}?orgId=${encodeURIComponent(orgId)}`,
        );
      } catch (err) {
        if (err instanceof FasrunError && err.code === ErrorCodes.NOT_FOUND) return undefined;
        throw err;
      }
    },

    disableIntegration(orgId, integrationId, actorId) {
      return requestJson<ExternalIntegration>(
        `/internal/connect/v1/integrations/${encodeURIComponent(integrationId)}/disable`,
        {
          method: 'POST',
          body: JSON.stringify({ orgId, actorId }),
        },
      );
    },

    async listEnvelopes(orgId, integrationId) {
      const res = await requestJson<{ envelopes: EncryptedSecretEnvelope[] }>(
        `/internal/connect/v1/integrations/${encodeURIComponent(integrationId)}/envelopes?orgId=${encodeURIComponent(orgId)}`,
      );
      return res.envelopes;
    },
  };
}

export interface ConnectGatewayService {
  registerIntegration(input: {
    readonly orgId: string;
    readonly actorId: string;
    readonly payload: RegisterExternalIntegrationInput;
  }): Promise<ExternalIntegration>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  getIntegration(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  disableIntegration(orgId: string, integrationId: string, actorId: string): Promise<ExternalIntegration>;
  /** Fetches opaque envelope from core store and decrypts strictly in-memory inside fasrun-connect-svc. */
  resolveDecryptedSecret(
    orgId: string,
    integrationId: string,
    secretKind: IntegrationSecretKind,
  ): Promise<string | undefined>;
}

export function createConnectGatewayService(options: {
  readonly keyring: MasterKeyring;
  readonly storeClient: ConnectStoreClient;
  readonly providers: ReadonlyMap<IntegrationProvider, ConnectProviderAdapter>;
}): ConnectGatewayService {
  return {
    async registerIntegration({ orgId, actorId, payload }) {
      const name = payload.name.trim();
      if (!name) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Integration name must be non-empty', {
          problemCode: 'connect.invalid_integration_name',
        });
      }
      const adapter = options.providers.get(payload.provider);
      if (!adapter) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Unsupported or unregistered integration provider "${payload.provider}"`,
          { problemCode: 'connect.provider_not_registered', provider: payload.provider },
        );
      }

      const providedSecretKinds: IntegrationSecretKind[] = [];
      for (const kind of INTEGRATION_SECRET_KINDS) {
        const val = payload.secrets[kind];
        if (typeof val === 'string' && val.length > 0) {
          providedSecretKinds.push(kind);
        }
      }

      const validation = adapter.validateConfig({
        scope: payload.scope,
        config: payload.config,
        providedSecretKinds,
      });
      if (!validation.valid) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid ${payload.provider} integration configuration: ${validation.errors.join('; ')}`,
          { problemCode: 'connect.invalid_provider_config', errors: validation.errors },
        );
      }

      // Encrypt every secret locally inside fasrun-connect-svc; only opaque ciphertext leaves the gateway.
      const envelopes: EncryptedSecretEnvelopePayload[] = providedSecretKinds.map((kind) =>
        encryptSecretEnvelope(options.keyring, kind, payload.secrets[kind]!),
      );

      const healthStatus = adapter.initialHealthStatus ? adapter.initialHealthStatus(payload.config) : 'unknown';

      return options.storeClient.createIntegration({
        orgId,
        provider: payload.provider,
        name,
        scope: payload.scope,
        config: payload.config,
        healthStatus,
        envelopes,
        actorId,
      });
    },

    listIntegrations(orgId) {
      return options.storeClient.listIntegrations(orgId);
    },

    getIntegration(orgId, integrationId) {
      return options.storeClient.getIntegration(orgId, integrationId);
    },

    disableIntegration(orgId, integrationId, actorId) {
      return options.storeClient.disableIntegration(orgId, integrationId, actorId);
    },

    async resolveDecryptedSecret(orgId, integrationId, secretKind) {
      const envelopes = await options.storeClient.listEnvelopes(orgId, integrationId);
      const target = envelopes.find((e) => e.secretKind === secretKind);
      if (!target) return undefined;
      return decryptSecretEnvelope(options.keyring, target);
    },
  };
}

/** Registers `/api/connect/v1/integrations*` routes on fasrun-connect-svc protected by `integration.manage` (R-connect-001.S1/S2). */
export function registerConnectGatewayRoutes(app: FastifyInstance, resolveGateway: () => ConnectGatewayService): void {
  app.post(
    '/integrations',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Registers an external integration and encrypts credentials via local AES-256-GCM envelope crypto',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const payload = request.body as RegisterExternalIntegrationInput;
      const created = await resolveGateway().registerIntegration({
        orgId: principal.orgId,
        actorId: principal.principalId,
        payload,
      });
      return reply.status(201).send(created);
    },
  );

  app.get(
    '/integrations',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists sanitized external integrations for the caller organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const items = await resolveGateway().listIntegrations(principal.orgId);
      return reply.send({ items });
    },
  );

  app.get(
    '/integrations/:id',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Retrieves sanitized details for one external integration without exposing secrets',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const params = request.params as { id: string };
      const item = await resolveGateway().getIntegration(principal.orgId, params.id);
      if (!item) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${params.id}" not found`, {
          integrationId: params.id,
          problemCode: 'connect.integration_not_found',
        });
      }
      return reply.send(item);
    },
  );

  app.post(
    '/integrations/:id/disable',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Disables an external integration',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const params = request.params as { id: string };
      const disabled = await resolveGateway().disableIntegration(principal.orgId, params.id, principal.principalId);
      return reply.send(disabled);
    },
  );
}
