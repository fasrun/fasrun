// Assembly only (tech plan 2.1): wires the services the plugin needs to its application layer.
import { authProviderRegistryRef } from '@fasrun/backend-defaults';
import { coreServices, createBackendPlugin, type RootConfigService } from '@fasrun/backend-plugin-api';
import { buildOAuthServerMetadata, type OAuthAuthorizationServerMetadata } from '@fasrun/plugin-identity-common';
import type { FastifyInstance } from 'fastify';
import { createOidcVerifier } from '../application/oidc-verifier.js';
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
