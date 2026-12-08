// Assembly only (tech plan 2.1): wires the services the plugin needs to its application layer.
import { authProviderRegistryRef } from '@fasrun/backend-defaults';
import {
  coreServices,
  createBackendPlugin,
  type AuthService,
  type RootConfigService,
} from '@fasrun/backend-plugin-api';
import {
  buildOAuthServerMetadata,
  type OAuthAuthorizationServerMetadata,
  type RoleScopeType,
} from '@fasrun/plugin-identity-common';
import type { AgentIdentityService, AuthorizationService, AuthzService } from '@fasrun/plugin-identity-node';
import type { FastifyInstance } from 'fastify';
import { decodeJwt } from 'jose';
import { createOidcVerifier, type OidcVerifier } from '../application/oidc-verifier.js';
import { getStatus } from '../application/status.js';

export const DEFAULT_OIDC_ISSUER = 'https://auth.fasrun.dev/realms/fasrun';
export const DEFAULT_OIDC_AUDIENCE = 'fasrun-api';

/** Builds RFC 8414 metadata from host root configuration (`FASRUN_CORE_OIDC_*`). */
export function resolveOAuthMetadata(config: RootConfigService): OAuthAuthorizationServerMetadata {
  const issuer = config.get('OIDC_ISSUER') ?? DEFAULT_OIDC_ISSUER;
  const deviceAuthorizationEndpoint = config.get('OIDC_DEVICE_ENDPOINT');
  const tokenEndpoint = config.get('OIDC_TOKEN_ENDPOINT');
  const jwksUri = config.get('OIDC_JWKS_URI');
  return buildOAuthServerMetadata({
    issuer,
    ...(deviceAuthorizationEndpoint ? { deviceAuthorizationEndpoint } : {}),
    ...(tokenEndpoint ? { tokenEndpoint } : {}),
    ...(jwksUri ? { jwksUri } : {}),
  });
}

/** Registers RFC 8414 `GET /.well-known/oauth-authorization-server` on the host Fastify server (R-identity-001.S2). */
export function registerOAuthWellKnownRoute(server: FastifyInstance, config: RootConfigService): void {
  const metadata = resolveOAuthMetadata(config);
  server.get(
    '/.well-known/oauth-authorization-server',
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'RFC 8414 OAuth 2.0 Authorization Server Metadata',
        },
      },
    },
    (_request, reply) => reply.send(metadata),
  );
}

/** Registers `GET /api/identity/v1/effective-permissions` backed by `authzService` (R-identity-003.S3). */
export function registerEffectivePermissionsRoute(server: FastifyInstance, authzService: AuthzService): void {
  server.get(
    '/effective-permissions',
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns caller effective permissions and pending object-level checks for a scope',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const query = request.query as {
        scopeType?: RoleScopeType;
        scopeRefId?: string;
        teamId?: string;
        projectId?: string;
      };
      const scopeType: RoleScopeType = query.scopeType ?? 'organization';
      const scopeRefId = query.scopeRefId ?? principal.orgId;
      const result = await authzService.getEffectivePermissions({
        orgId: principal.orgId,
        principalId: principal.principalId,
        ...(principal.kind ? { principalKind: principal.kind } : {}),
        scopeType,
        scopeRefId,
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(query.projectId ? { projectId: query.projectId } : {}),
      });
      return reply.send(result);
    },
  );
}

/** Registers `POST /authorizations/:id/revoke` for instant authorization revocation (R-identity-004.S2). */
export function registerAuthorizationRevocationRoute(
  server: FastifyInstance,
  authorizationService: AuthorizationService,
): void {
  server.post(
    '/authorizations/:id/revoke',
    {
      config: {
        fasrunAuth: {
          permission: 'work.intervene',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Appends an immutable revocation entry for an authorization record',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as { reason?: string };
      const revocation = await authorizationService.revokeRecord({
        orgId: principal.orgId,
        authorizationRecordId: params.id,
        reason: body.reason ?? '',
        actorId: principal.principalId,
        requestId: request.id,
      });
      return reply.status(200).send(revocation);
    },
  );
}

/**
 * Builds an AuthService provider combining OIDC member verification, short-lived agent JWT verification,
 * and unified AuthzService enforcement for HTTP route protection (D-2, D-4, D-5, D-6).
 */
export function createIdentityAuthProvider(options: {
  readonly oidcVerifier?: OidcVerifier;
  readonly agentIdentityService?: AgentIdentityService;
  readonly authzService?: AuthzService;
}): AuthService {
  return {
    async authenticate(credential, authOptions) {
      let decodedKind: unknown;
      try {
        decodedKind = decodeJwt(credential).kind;
      } catch {
        decodedKind = undefined;
      }

      if (decodedKind === 'agent' && options.agentIdentityService) {
        const verified = await options.agentIdentityService.verifyToken(credential);
        return {
          principalId: verified.agentId,
          orgId: verified.orgId,
          kind: 'agent',
          agentIdentityId: verified.agentId,
          authorizationRecordId: verified.authorizationRecordId,
          scopes: verified.grantedPermissions,
        };
      }

      if (options.oidcVerifier) {
        return options.oidcVerifier.verifyToken(credential, {
          ...(authOptions?.audience ? { expectedAudience: authOptions.audience } : {}),
        });
      }

      if (options.agentIdentityService) {
        const verified = await options.agentIdentityService.verifyToken(credential);
        return {
          principalId: verified.agentId,
          orgId: verified.orgId,
          kind: 'agent',
          agentIdentityId: verified.agentId,
          authorizationRecordId: verified.authorizationRecordId,
          scopes: verified.grantedPermissions,
        };
      }

      throw new Error('No authenticator configured');
    },

    async authorize(input) {
      if (!options.authzService) {
        return { allowed: false, reason: 'Authorization service is not configured' };
      }
      const decision = await options.authzService.check({
        orgId: input.principal.orgId,
        principalId: input.principal.principalId,
        ...(input.principal.kind ? { principalKind: input.principal.kind } : {}),
        ...(input.principal.authorizationRecordId
          ? { authorizationRecordId: input.principal.authorizationRecordId }
          : {}),
        permission: input.permission,
        scope: { orgId: input.principal.orgId },
        ...(input.resource ? { resource: input.resource } : {}),
        requestId: 'http-authz',
      });
      return {
        allowed: decision.allowed,
        ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
        ...(decision.reason ? { reason: decision.reason } : {}),
      };
    },
  };
}

export const identityPlugin = createBackendPlugin({
  pluginId: 'identity',
  register(env) {
    env.registerInit({
      deps: {
        logger: coreServices.logger,
        router: coreServices.httpRouter,
        config: coreServices.rootConfig,
      },
      init({ logger, router, config }) {
        router.use((app) => {
          app.get('/status', (_request, reply) => reply.send(getStatus()));
          app.get('/oauth-metadata', (_request, reply) => reply.send(resolveOAuthMetadata(config)));
          return Promise.resolve();
        });
        logger.info('identity plugin initialised');
      },
    });
  },
});

/** Wires the OIDC verifier into `coreServices.auth` when `OIDC_ISSUER` is configured on the host. */
export const identityOidcAuthPlugin = createBackendPlugin({
  pluginId: 'identity-oidc-auth',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        audit: coreServices.audit,
        registry: authProviderRegistryRef,
        logger: coreServices.logger,
      },
      init({ config, audit, registry, logger }) {
        const issuer = config.get('OIDC_ISSUER');
        if (!issuer) return;
        const audience = config.get('OIDC_AUDIENCE') ?? DEFAULT_OIDC_AUDIENCE;
        const mcpAudience = config.get('MCP_AUDIENCE');
        const jwksUri = config.get('OIDC_JWKS_URI');
        const verifier = createOidcVerifier({
          issuer,
          audience,
          ...(mcpAudience ? { mcpAudience } : {}),
          ...(jwksUri ? { jwksUri } : {}),
          audit,
        });
        registry.setProvider({
          authenticate: (credential, opts) =>
            verifier.verifyToken(credential, {
              ...(opts?.audience ? { expectedAudience: opts.audience } : {}),
            }),
        });
        logger.info('identity OIDC authenticator registered', { issuer, audience });
      },
    });
  },
});
