// Assembly only (tech plan 2.1): wires the services the plugin needs to its application layer.
import { isRestrictedCredential } from '../application/credential-policy.js';
import { authProviderRegistryRef } from '@fasrun/backend-defaults';
import {
  coreServices,
  createBackendPlugin,
  type AuthService,
  type RootConfigService,
} from '@fasrun/backend-plugin-api';
import {
  APPROVAL_PERMISSIONS,
  TEAM_SERVICE_SCOPES,
  PLATFORM_ONLY_PERMISSIONS,
  buildOAuthServerMetadata,
  type OAuthAuthorizationServerMetadata,
  type RoleScopeType,
} from '@fasrun/plugin-identity-common';
import type {
  AboutService,
  AgentIdentityService,
  AuthorizationService,
  AuthzService,
  DeviceAuthService,
  PersonalSettingsService,
  ScopeService,
  ServiceAccountService,
} from '@fasrun/plugin-identity-node';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { FastifyInstance } from 'fastify';
import { decodeJwt } from 'jose';
import { createOidcVerifier, type OidcVerifier } from '../application/oidc-verifier.js';
import { PAT_TOKEN_PREFIX } from '../application/personal-settings-service.js';
import { SERVICE_ACCOUNT_TOKEN_PREFIX } from '../application/service-account-service.js';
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
  authorize: AuthService['authorize'],
  prefix = '',
): void {
  server.post(
    prefix + '/authorizations/:id/revoke',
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
      const target = await authorizationService.getRecord(principal.orgId, params.id);
      if (!target)
        throw new FasrunError(ErrorCodes.NOT_FOUND, '授权记录不存在', {
          problemCode: 'identity.authorization_record_not_found',
        });
      const { scopeType, scopeRefId } = target;
      const team = principal.serviceScope?.scopeType === 'team' ? principal.serviceScope.scopeRefId : undefined;
      if (
        (team && (scopeType !== 'team' || team !== scopeRefId)) ||
        scopeType === 'personal' ||
        (scopeType === 'organization' && scopeRefId !== principal.orgId) ||
        !(await authorize?.({ principal, permission: 'work.intervene', scopeType, scopeId: scopeRefId }))?.allowed
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, '无权吊销该范围的授权', {
          problemCode: 'identity.scope_forbidden',
        });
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

/** Registers OAuth 2.0 device authorization routes (`/device-auth/{start,confirm,token}`) (SF-7 T002, D-2, R-identity-006.S1). */
export function registerDeviceAuthRoutes(
  server: FastifyInstance,
  deviceAuthService: DeviceAuthService,
  options: { readonly prefix?: string } = {},
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  server.post(
    `${prefix}/device-auth/start`,
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Initiates an OAuth 2.0 RFC 8628 device authorization session',
        },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        clientId?: string;
        clientName?: string;
        scopes?: string[];
        audience?: string;
      };
      const started = await deviceAuthService.start({
        clientId: body.clientId ?? '',
        ...(body.clientName ? { clientName: body.clientName } : {}),
        scopes: Array.isArray(body.scopes) ? body.scopes : [],
        ...(body.audience ? { audience: body.audience } : {}),
      });
      return reply.status(201).send(started);
    },
  );

  server.post(
    `${prefix}/device-auth/confirm`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Explicitly approves or denies a pending OAuth 2.0 device authorization request',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const body = (request.body ?? {}) as {
        userCode?: string;
        decision?: 'approve' | 'deny';
        orgId?: string;
      };
      if (body.orgId !== undefined && body.orgId !== principal.orgId)
        return reply
          .code(403)
          .send({ status: 403, code: 'identity.scope_forbidden', problemCode: 'identity.scope_forbidden' });
      const decision = body.decision === 'deny' ? 'deny' : 'approve';
      const confirmed = await deviceAuthService.confirm({
        userCode: body.userCode ?? '',
        decision,
        orgId: principal.orgId,
        actorId: principal.memberId ?? principal.principalId,
        ...(principal.kind ? { actorKind: principal.kind } : {}),
        requestId: String(request.id),
      });
      return reply.status(200).send(confirmed);
    },
  );

  server.post(
    `${prefix}/device-auth/token`,
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Polls or exchanges a device_code for a short-lived audience-restricted access token',
        },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as { deviceCode?: string; clientId?: string };
      const result = await deviceAuthService.exchangeToken({
        deviceCode: body.deviceCode ?? '',
        clientId: body.clientId ?? '',
      });
      return reply.status(result.status).send(result.payload);
    },
  );
}

/** Registers `GET /scopes` returning accessible workbench and admin scopes (SF-7 T002, D-2, R-identity-006.S2). */
export function registerScopesRoute(
  server: FastifyInstance,
  scopeService: ScopeService,
  options: { readonly prefix?: string } = {},
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  for (const path of ['/scopes', '/me/scopes'])
    server.get(
      prefix + path,
      {
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists organizations and teams the authenticated member can access in workbench and admin scopes',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) {
          return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
        }
        const scopes = await scopeService.listAccessibleScopes({
          principalId: principal.memberId ?? principal.principalId,
          currentOrgId: principal.orgId,
          currentTeamId: request.fasrunScope?.teamId ?? null,
        });
        return reply.status(200).send(scopes);
      },
    );
}

/** Registers read-only `GET /about` (B20) visible to any authenticated role (SF-7 T002, D-2, R-identity-006.S2). */
export function registerAboutRoute(
  server: FastifyInstance,
  aboutService: AboutService,
  options: { readonly prefix?: string } = {},
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  server.get(
    `${prefix}/about`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns Fasrun product version, AGPL-3.0 source link, node compatibility, and third-party licenses',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const about = await aboutService.getAbout({
        orgId: principal.orgId,
        memberId: principal.memberId ?? principal.principalId,
      });
      return reply.status(200).send(about);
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
  readonly serviceAccountService?: ServiceAccountService;
  readonly personalSettingsService?: PersonalSettingsService;
  readonly authzService?: AuthzService;
}): AuthService {
  return {
    async authenticate(credential, authOptions) {
      if (credential.startsWith(PAT_TOKEN_PREFIX) && options.personalSettingsService) {
        const verified = await options.personalSettingsService.verifyPat(credential);
        return {
          principalId: verified.memberId,
          memberId: verified.memberId,
          credentialKind: 'pat',
          orgId: verified.orgId,
          kind: 'member',
          scopes: verified.scopes,
        };
      }

      if (credential.startsWith(SERVICE_ACCOUNT_TOKEN_PREFIX) && options.serviceAccountService) {
        const verified = await options.serviceAccountService.verifyToken(credential);
        return {
          principalId: verified.serviceAccount.id,
          orgId: verified.serviceAccount.orgId,
          kind: 'service',
          credentialKind: 'service',
          serviceScope: {
            scopeType: verified.serviceAccount.scopeType,
            scopeRefId: verified.serviceAccount.scopeRefId,
          },
          scopes: verified.scopes,
        };
      }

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
        const principal = await options.oidcVerifier.verifyToken(credential, {
          discoverMembership: !!authOptions?.discoverMembership,
          ...(authOptions?.audience ? { expectedAudience: authOptions.audience } : {}),
        });
        if (
          await options.personalSettingsService?.isSessionRevoked(
            principal.orgId,
            principal.memberId ?? principal.principalId,
            credential,
          )
        )
          throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Session revoked', {
            problemCode: 'identity.session_revoked',
          });
        return principal;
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
      if (input.principal.kind === 'service') {
        if (input.permission === 'authenticated') {
          return { allowed: true, matchedRule: 'identity.service_account_authenticated' };
        }
        const service = input.principal.serviceScope;
        if (
          service?.scopeType === 'team' &&
          (!TEAM_SERVICE_SCOPES.has(input.permission) ||
            input.scopeType !== 'team' ||
            input.scopeId !== service.scopeRefId)
        )
          return { allowed: false, matchedRule: 'identity.scope_forbidden' };
        if (APPROVAL_PERMISSIONS.has(input.permission) || PLATFORM_ONLY_PERMISSIONS.has(input.permission)) {
          return {
            allowed: false,
            matchedRule: 'sod.service_account_cannot_approve',
            reason: `Service accounts are forbidden from holding human approval permission "${input.permission}"`,
          };
        }
        const scopes = input.principal.scopes ?? [];
        if (scopes.includes(input.permission)) {
          return { allowed: true, matchedRule: 'identity.service_account_scope' };
        }
        return {
          allowed: false,
          matchedRule: 'identity.service_account_scope_denied',
          reason: `Service account token lacks required scope "${input.permission}"`,
        };
      }

      if (input.permission === 'authenticated') {
        return { allowed: true, matchedRule: 'identity.authenticated' };
      }
      const { scopes } = input.principal;
      const restricted = isRestrictedCredential(input.principal);
      if (input.principal.kind === 'member' && restricted && !scopes?.includes(input.permission)) {
        return {
          allowed: false,
          matchedRule: 'identity.pat_scope_denied',
          reason: `Personal access token lacks required scope "${input.permission}"`,
        };
      }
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
        scope: {
          orgId: input.principal.orgId,
          ...(input.scopeType === 'team' && input.scopeId ? { teamId: input.scopeId } : {}),
        },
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
