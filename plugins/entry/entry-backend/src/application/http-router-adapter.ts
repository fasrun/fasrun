// Unified resourceful HTTP route mounter with mandatory permission check, cross-org isolation, RFC 9457 errors, Idempotency-Key, ETag/If-Match, and cursor pagination (SF-5 T016, D-15, R-entry-001, TC-ENTRY-001, TC-ENTRY-002, TC-SEC-003).
import {
  assertIfMatch,
  assertRoutesDeclarePermissions,
  computeEtag,
  installIdempotencyHook,
  installProblemErrorHandler,
  installRouteAuthGuard,
  type RecordedRouteMetadata,
} from '@fasrun/backend-defaults';
import type { AuthenticatedPrincipal, AuthService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { HttpContractDefinition } from '@fasrun/plugin-entry-common';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export interface UnifiedRouteHandlerContext {
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
  readonly principal: AuthenticatedPrincipal | undefined;
  readonly params: Readonly<Record<string, string>>;
  readonly query: unknown;
  readonly body: unknown;
  readonly assertIfMatch: (currentEtag: string) => void;
  readonly setEtag: (versionOrResource: number | string | Record<string, unknown>) => string;
}

export type UnifiedRouteHandler = (ctx: UnifiedRouteHandlerContext) => unknown;

export interface MountUnifiedRoutesOptions {
  readonly contracts: readonly HttpContractDefinition[];
  readonly handlers: Readonly<Record<string, UnifiedRouteHandler>>;
  readonly auth: AuthService;
  /** Optional extra routes that are intentionally unguarded (e.g. /healthz, /readyz). */
  readonly allowUndeclaredPaths?: ReadonlySet<string>;
}

/**
 * Slices a deterministic sorted array by opaque base64 cursor & limit (R-entry-001 cursor pagination).
 */
export function paginateByCursor<T extends { readonly id: string }>(
  items: readonly T[],
  options: { readonly cursor?: string; readonly limit?: number },
): { readonly items: readonly T[]; readonly nextCursor: string | null; readonly hasMore: boolean } {
  const limit = Math.max(1, Math.min(100, options.limit ?? 20));
  let startIndex = 0;
  if (options.cursor) {
    const decoded = Buffer.from(options.cursor, 'base64url').toString('utf8');
    const idx = items.findIndex((item) => item.id === decoded);
    if (idx >= 0) startIndex = idx + 1;
  }
  const slice = items.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < items.length;
  const last = slice.at(-1);
  const nextCursor = hasMore && last ? Buffer.from(last.id, 'utf8').toString('base64url') : null;
  return { items: slice, nextCursor, hasMore };
}

/**
 * Mounts all declared `HttpContractDefinition` endpoints onto `server` with:
 * - RFC 9457 `application/problem+json` error formatting
 * - `Idempotency-Key` replay / 409 conflict protection
 * - Mandatory `config.fasrunAuth` startup verification (`FASRUN_ROUTE_PERMISSION_MISSING` on omission)
 * - 401 unauthenticated, 403 unauthorized, and 403 cross-organization isolation checks
 * - Zod request/query validation and `ETag`/`If-Match` 412 helpers.
 */
export function mountUnifiedResourceRoutes(
  server: FastifyInstance,
  options: MountUnifiedRoutesOptions,
): readonly RecordedRouteMetadata[] {
  const recordedRoutes: RecordedRouteMetadata[] = [];

  server.addHook('onRoute', (routeOptions) => {
    const methods = Array.isArray(routeOptions.method) ? routeOptions.method : [routeOptions.method];
    for (const m of methods) {
      recordedRoutes.push({
        method: m,
        url: routeOptions.url,
        ...(routeOptions.config?.fasrunAuth ? { auth: routeOptions.config.fasrunAuth } : {}),
      });
    }
  });

  installProblemErrorHandler(server);
  // Step 1: Authenticate Bearer token via shared route guard (sets request.fasrunPrincipal; returns 401 on missing/invalid token).
  installRouteAuthGuard(server, {
    authenticate: (token) => options.auth.authenticate(token),
  });

  // Step 2: Enforce strict cross-organization boundary BEFORE RBAC evaluation so cross-tenant probes always fail closed with 403 entry.cross_org_forbidden (TC-SEC-003).
  server.addHook('preHandler', (request, _reply, done) => {
    const principal = request.fasrunPrincipal;
    if (!principal) {
      done();
      return;
    }

    const headerOrgRaw = request.headers['x-fasrun-org-id'];
    const headerOrg = typeof headerOrgRaw === 'string' && headerOrgRaw.length > 0 ? headerOrgRaw : undefined;
    const bodyObj = request.body && typeof request.body === 'object' ? (request.body as Record<string, unknown>) : null;
    const bodyOrg =
      typeof bodyObj?.['orgId'] === 'string' && bodyObj['orgId'].length > 0 ? bodyObj['orgId'] : undefined;
    const queryObj =
      request.query && typeof request.query === 'object' ? (request.query as Record<string, unknown>) : null;
    const queryOrg =
      typeof queryObj?.['orgId'] === 'string' && queryObj['orgId'].length > 0 ? queryObj['orgId'] : undefined;

    const targetOrg = headerOrg ?? bodyOrg ?? queryOrg;
    if (targetOrg && targetOrg !== principal.orgId) {
      done(
        new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Cross-organization access denied: principal belongs to "${principal.orgId}", target org is "${targetOrg}"`,
          { problemCode: 'entry.cross_org_forbidden', targetOrg },
        ),
      );
      return;
    }
    done();
  });

  // Step 3: Authorize the route's declared permission within the authenticated principal's organization.
  if (options.auth.authorize) {
    const authorize = options.auth.authorize.bind(options.auth);
    server.addHook('preHandler', async (request) => {
      const decl = request.routeOptions.config?.fasrunAuth;
      const principal = request.fasrunPrincipal;
      if (!decl || decl.permission === 'public' || !principal) return;

      const decision = await authorize({
        principal,
        permission: decl.permission,
        scopeType: 'organization',
        scopeId: principal.orgId,
      });
      if (!decision.allowed) {
        const pluginMatch = /^\/api\/([a-z0-9-]+)\//i.exec(request.url);
        const pluginName = pluginMatch?.[1] ?? 'entry';
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          decision.reason ?? `Missing required permission "${decl.permission}"`,
          {
            permission: decl.permission,
            ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
            problemCode: `${pluginName}.forbidden`,
          },
        );
      }
    });
  }

  installIdempotencyHook(server);

  for (const contract of options.contracts) {
    const handler = options.handlers[contract.id];
    if (!handler) {
      throw new FasrunError(
        ErrorCodes.CONFIG_INVALID,
        `No route handler registered for HTTP contract "${contract.id}" (${contract.method} ${contract.path})`,
      );
    }

    server.route({
      method: contract.method,
      url: contract.path,
      config: {
        fasrunAuth: {
          permission: contract.permission,
          risk: contract.risk,
        },
      },
      async handler(request, reply) {
        let parsedQuery: unknown = request.query;
        if (contract.querySchema) {
          const res = contract.querySchema.safeParse(request.query ?? {});
          if (!res.success) {
            throw new FasrunError(
              ErrorCodes.VALIDATION_FAILED,
              res.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; '),
              { problemCode: `${contract.plugin}.invalid_query` },
            );
          }
          parsedQuery = res.data;
        }

        let parsedBody: unknown = request.body;
        if (contract.requestSchema) {
          const res = contract.requestSchema.safeParse(request.body ?? {});
          if (!res.success) {
            throw new FasrunError(
              ErrorCodes.VALIDATION_FAILED,
              res.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
              { problemCode: `${contract.plugin}.invalid_body` },
            );
          }
          parsedBody = res.data;
        }

        const result = await handler({
          request,
          reply,
          principal: request.fasrunPrincipal,
          params: (request.params ?? {}) as Record<string, string>,
          query: parsedQuery,
          body: parsedBody,
          assertIfMatch: (currentEtag) => assertIfMatch(request, currentEtag),
          setEtag: (versionOrResource) => {
            const tag = computeEtag(versionOrResource);
            reply.header('etag', tag);
            return tag;
          },
        });

        const status = contract.successStatus ?? (contract.method === 'POST' ? 201 : 200);
        return reply.status(status).send(result);
      },
    });
  }

  // Startup permission-declaration check: fails fast if ANY /api/<plugin>/v1/* route omitted fasrunAuth (TC-ENTRY-001, TC-SEC-003).
  assertRoutesDeclarePermissions(recordedRoutes, {
    ...(options.allowUndeclaredPaths ? { allowUndeclaredPaths: options.allowUndeclaredPaths } : {}),
  });

  return recordedRoutes;
}
