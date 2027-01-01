import type { FieldRedactionPolicy } from '@fasrun/backend-plugin-api';
import { applyFieldRedaction } from './field-redaction.js';
// Common HTTP protection helpers: RFC 9457 errors, Idempotency-Key, ETag/If-Match, and route auth enforcement (SF-5 D-1, R-entry-001).
import { createHash } from 'node:crypto';
import type { AuthenticatedPrincipal, AuthService, RouteAuthDeclaration } from '@fasrun/backend-plugin-api';
import {
  PLATFORM_ORG_ID,
  canonicalJson,
  ErrorCodes,
  FasrunError,
  PROBLEM_JSON_CONTENT_TYPE,
  toProblemDetails,
} from '@fasrun/contracts-core';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

declare module 'fastify' {
  interface FastifyContextConfig {
    fasrunAuth?: RouteAuthDeclaration;
  }
  interface FastifyRequest {
    /** Server-only override after resource authorization, never populated from headers. */
    fasrunRedactionScope?: { teamId?: string | null; skipPolicies?: readonly FieldRedactionPolicy[] };
    fasrunPrincipal?: AuthenticatedPrincipal;
  }
}

export interface RecordedRouteMetadata {
  readonly method: string;
  readonly url: string;
  readonly auth?: RouteAuthDeclaration;
}

const API_PLUGIN_RE = /^\/api\/([a-z][a-z0-9_-]*)\/v\d+\//;

function pluginFromUrl(url: string): string {
  const match = API_PLUGIN_RE.exec(url);
  return match?.[1] ?? 'platform';
}

/** Installs an RFC 9457 Problem Details error handler (`application/problem+json`) on `server`. */
export function installProblemErrorHandler(server: FastifyInstance): void {
  server.setErrorHandler((error, request, reply) => {
    const reqId = String(request.id);
    const problem = toProblemDetails(error, {
      reqId,
      plugin: pluginFromUrl(request.url),
      instance: request.url,
    });
    return reply.status(problem.status).header('content-type', PROBLEM_JSON_CONTENT_TYPE).send(problem);
  });
}

/** Computes a deterministic weak ETag from a numeric version or structured resource body. */
export function computeEtag(versionOrResource: number | string | Record<string, unknown>): string {
  if (typeof versionOrResource === 'number') {
    return `W/"v${versionOrResource}"`;
  }
  const serialized = typeof versionOrResource === 'string' ? versionOrResource : canonicalJson(versionOrResource);
  const digest = createHash('sha256').update(serialized).digest('hex').slice(0, 16);
  return `W/"${digest}"`;
}

function normalizeEtag(tag: string): string {
  return tag.trim().replace(/^W\//i, '');
}

/** Checks the request's `If-Match` header against `currentEtag`, throwing 412 Precondition Failed on mismatch. */
export function assertIfMatch(request: FastifyRequest, currentEtag: string): void {
  const header = request.headers['if-match'];
  if (header === undefined) return;
  const raw = Array.isArray(header) ? header.join(',') : header;
  if (raw.trim() === '*') return;
  const candidates = raw.split(',').map(normalizeEtag);
  if (!candidates.includes(normalizeEtag(currentEtag))) {
    throw new FasrunError(ErrorCodes.PRECONDITION_FAILED, 'Resource ETag does not match If-Match precondition', {
      expected: currentEtag,
      received: raw,
      problemCode: `${pluginFromUrl(request.url)}.etag_mismatch`,
    });
  }
}

interface CachedIdempotentResponse {
  readonly payloadHash: string;
  readonly statusCode: number;
  readonly contentType: string;
  readonly body: unknown;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Registers an Idempotency-Key cache hook on mutating routes (replays on match, returns 409 on payload conflict). */
export function installIdempotencyHook(server: FastifyInstance): void {
  const cache = new Map<string, CachedIdempotentResponse>();

  const requestKey = (request: FastifyRequest, key: string): string => {
    const orgId = request.fasrunPrincipal?.orgId ?? 'anon';
    return `${orgId}:${request.method}:${request.url}:${key}`;
  };

  const hashBody = (body: unknown): string => {
    const text = body === undefined ? '' : typeof body === 'string' ? body : canonicalJson(body);
    return createHash('sha256').update(text).digest('hex');
  };

  server.addHook('preHandler', async (request, reply) => {
    if (!MUTATING_METHODS.has(request.method)) return;
    const rawKey = request.headers['idempotency-key'];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    if (!key) return;

    const fullKey = requestKey(request, key);
    const existing = cache.get(fullKey);
    if (!existing) return;

    const incomingHash = hashBody(request.body);
    if (incomingHash !== existing.payloadHash) {
      throw new FasrunError(
        ErrorCodes.CONFLICT,
        `Idempotency-Key "${key}" was already used with a different request payload`,
        { key, problemCode: `${pluginFromUrl(request.url)}.idempotency_conflict` },
      );
    }

    reply.header('idempotency-replayed', 'true');
    reply.header('content-type', existing.contentType);
    return reply.status(existing.statusCode).send(existing.body);
  });

  server.addHook('onSend', (request, reply, payload, done) => {
    if (!MUTATING_METHODS.has(request.method)) {
      done(null, payload);
      return;
    }
    const rawKey = request.headers['idempotency-key'];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    if (!key || reply.getHeader('idempotency-replayed') === 'true' || reply.statusCode >= 500) {
      done(null, payload);
      return;
    }
    const fullKey = requestKey(request, key);
    if (!cache.has(fullKey)) {
      const contentType = String(reply.getHeader('content-type') ?? 'application/json; charset=utf-8');
      cache.set(fullKey, {
        payloadHash: hashBody(request.body),
        statusCode: reply.statusCode,
        contentType,
        body: payload,
      });
    }
    done(null, payload);
  });
}

function extractBearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim();
}

export async function requirePlatformScope(request: FastifyRequest, reply: FastifyReply) {
  if (!request.fasrunPrincipal) return reply.code(401).send({ code: 'identity.unauthorized' });
  if (request.fasrunPrincipal.orgId !== PLATFORM_ORG_ID)
    return reply.code(403).send({ code: 'identity.platform_scope_required' });
}

/** Installs route-level authentication and permission checks driven by Fastify route `config.fasrunAuth`. */
export function installRouteAuthGuard(server: FastifyInstance, auth: AuthService): void {
  server.addHook('preSerialization', async (request, _reply, payload) => {
    const decl = request.routeOptions.config?.fasrunAuth;
    const policies = decl?.redactPolicies;
    if (!policies?.length) return payload;
    const principal = request.fasrunPrincipal;
    const scope = (
      request as FastifyRequest & { fasrunScope?: { orgId: string; memberId: string; teamId?: string | null } }
    ).fasrunScope;
    const active: FieldRedactionPolicy[] = [];
    for (const rule of policies) {
      if (typeof rule === 'string') {
        active.push(rule);
        continue;
      }
      if (
        rule.skipIfPermission &&
        auth.authorize &&
        principal &&
        (!scope ||
          (scope.orgId === principal.orgId && scope.memberId === (principal.memberId ?? principal.principalId)))
      ) {
        try {
          const target = request.fasrunRedactionScope;
          if (!decl?.scopeMode && target?.skipPolicies?.includes(rule.policy)) continue;
          const teamId =
            decl?.scopeMode && decl.scopeMode !== 'team'
              ? undefined
              : target && Object.hasOwn(target, 'teamId')
                ? target.teamId
                : scope?.teamId;
          if (decl?.scopeMode === 'team' && !teamId) {
            active.push(rule.policy);
            continue;
          }
          const decision = await auth.authorize({
            principal,
            permission: rule.skipIfPermission,
            scopeType: decl?.scopeMode === 'platform' ? 'platform' : teamId ? 'team' : 'organization',
            scopeId: teamId ?? principal.orgId,
          });
          if (decision.allowed === true) continue;
        } catch {
          /* A failed permission lookup never grants a redaction exemption. */
        }
      }
      active.push(rule.policy);
    }
    return applyFieldRedaction(payload, active);
  });
  server.addHook('preHandler', async (request: FastifyRequest) => {
    const decl = request.routeOptions.config?.fasrunAuth;
    if (!decl || decl.permission === 'public') return;

    const token = extractBearerToken(request);
    if (!token) {
      throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing Bearer authentication token', {
        problemCode: 'identity.missing_token',
      });
    }

    const principal = await auth.authenticate(token);
    request.fasrunPrincipal = principal;

    {
      // Only use the authenticated scope resolved by the host's preceding guard, never client headers.
      const scope = (
        request as FastifyRequest & { fasrunScope?: { orgId: string; memberId: string; teamId?: string | null } }
      ).fasrunScope;
      const teamId =
        scope && scope.orgId === principal.orgId && scope.memberId === (principal.memberId ?? principal.principalId)
          ? scope.teamId
          : undefined;
      const mode = decl.scopeMode;
      if (
        (mode === 'team' && !teamId) ||
        (mode === 'self' && (!principal.memberId || principal.serviceScope)) ||
        (mode === 'platform' && principal.orgId !== PLATFORM_ORG_ID) ||
        (mode === 'organization' &&
          (principal.orgId === PLATFORM_ORG_ID || principal.serviceScope?.scopeType === 'team'))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid route scope');
      if (!auth.authorize) return;
      const scopedTeam = mode && mode !== 'team' ? undefined : teamId;
      const decision = await auth.authorize({
        principal,
        permission: decl.permission,
        scopeType: mode === 'platform' ? 'platform' : scopedTeam ? 'team' : 'organization',
        scopeId: scopedTeam ?? principal.orgId,
      });
      if (!decision.allowed) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          decision.reason ?? `Missing required permission "${decl.permission}"`,
          {
            permission: decl.permission,
            ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
            problemCode: `${pluginFromUrl(request.url)}.forbidden`,
          },
        );
      }
    }
  });
}

const DEFAULT_PUBLIC_PATHS = new Set(['/healthz', '/readyz', '/.well-known/oauth-authorization-server']);

/**
 * Verifies that every registered `/api/<plugin>/v1/*` route (outside optional allowlist) declares `config.fasrunAuth`.
 * Throws `FASRUN_ROUTE_PERMISSION_MISSING` at startup when any business route omits permission/risk metadata.
 */
export function assertRoutesDeclarePermissions(
  routes: readonly RecordedRouteMetadata[],
  options: { allowUndeclaredPaths?: ReadonlySet<string> } = {},
): void {
  for (const route of routes) {
    if (route.method === 'HEAD' || route.method === 'OPTIONS') continue;
    if (DEFAULT_PUBLIC_PATHS.has(route.url)) continue;
    if (options.allowUndeclaredPaths?.has(route.url)) continue;
    if (!API_PLUGIN_RE.test(route.url)) continue;
    if (!route.auth || !route.auth.permission || !route.auth.risk) {
      throw new FasrunError(
        ErrorCodes.ROUTE_PERMISSION_MISSING,
        `Business route ${route.method} ${route.url} must declare config.fasrunAuth with permission and risk attributes`,
        { method: route.method, url: route.url },
      );
    }
  }
}
