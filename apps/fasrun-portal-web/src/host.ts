import { executionRedirect } from './execution-redirect.js';
// FASRUN-PORTAL-WEB host (SF-1 D-5, SF-7 T001 & T009): serves Rsbuild output with strict plugin-derived CSP and proxies /api/* (including SSE streams) to FASRUN_PORTAL_CORE_URL.
import { constants } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { buildPortalCspHeader } from '@fasrun/frontend-app/csp';
import type { FrontendPluginManifest } from '@fasrun/frontend-plugin-api';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { pino, type Logger } from 'pino';
import { signedCallbacks, loginLocale, localRealmReady, registerOidc, type PortalOidcOptions } from './auth.js';
import { registerHostRoutes } from './http.js';

/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7013;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const FORWARDED_REQUEST_HEADERS = [
  'if-none-match',
  'accept',
  'authorization',
  'content-type',
  'cookie',
  'idempotency-key',
  'last-event-id',
  'x-fasrun-org-id',
  'x-fasrun-team-id',
  'x-fasrun-locale',
  'x-fasrun-time-zone',
  'x-request-id',
] as const;

export interface PortalHostOptions {
  oidc?: PortalOidcOptions;
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  /** Directory with the built page; defaults to dist/web next to the built server. */
  webRoot?: string;
  /** Registered frontend plugins whose declared externalOrigins are allowlisted in CSP. */
  plugins?: readonly FrontendPluginManifest[];
  /** Override upstream FASRUN-CORE-SVC base URL (falls back to env.FASRUN_PORTAL_CORE_URL). */
  coreUrl?: string;
}

export interface PortalHost {
  readonly server: FastifyInstance;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_PORTAL_HOST. */
  readonly hostname: string;
  /** Content-Security-Policy header enforced on portal page responses. */
  readonly cspHeader: string;
  /** Upstream FASRUN-CORE-SVC URL used by /api/* reverse proxy (if configured). */
  readonly coreUrl: string | null;
  stop(): Promise<void>;
}

export function createPortalHost(options: PortalHostOptions = {}): PortalHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-portal-web' } });
  const webRoot = resolve(options.webRoot ?? fileURLToPath(new URL('../web/', import.meta.url)));
  const index = join(webRoot, 'index.html');
  const rawCoreUrl = (options.coreUrl ?? env.FASRUN_PORTAL_CORE_URL ?? '').trim();
  const coreUrl = rawCoreUrl ? rawCoreUrl.replace(/\/+$/, '') : null;

  const extraOrigins = (env.FASRUN_PORTAL_CSP_EXTRA_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const cspHeader = buildPortalCspHeader(options.plugins ?? [], extraOrigins.length > 0 ? { extraOrigins } : undefined);
  const server = Fastify({ logger: false });
  const oidc = options.oidc ?? (env.FASRUN_OIDC_ISSUER ? { issuer: env.FASRUN_OIDC_ISSUER } : undefined);
  // Separate from the container readiness probe. Avoid redirecting to an unavailable login service.
  const ready = async (login: boolean) => {
    try {
      await access(index, constants.R_OK);
      if (coreUrl) {
        const response = await fetch(coreUrl + '/readyz', { redirect: 'error', signal: AbortSignal.timeout(2000) });
        await response.text();
        if (!response.ok) return false;
      }
      return (
        !login ||
        !oidc ||
        new URL(oidc.issuer).hostname !== '127.0.0.1' ||
        (await localRealmReady(oidc.issuer.replace(/\/+$/, '')))
      );
    } catch {
      return false;
    }
  };
  const maintenance = async (req: FastifyRequest) => {
    const lang = loginLocale(req);
    const notice =
      lang === 'en'
        ? 'Maintenance in progress. This page will refresh automatically.'
        : lang === 'zh-TW'
          ? '正在維護或更新，服務恢復後將自動重新整理。'
          : '正在维护或更新，服务恢复后将自动刷新。';
    const html = await readFile(index, 'utf8').catch(() => '');
    // Reuse only the boot frame. No application entry points, session or tenant data.
    const style = html.match(/<style>[\s\S]*?<\/style>/)?.[0] ?? '';
    const frame =
      html.match(/<section class="boot"[\s\S]*?<\/section>/)?.[0] ??
      '<section class="boot" role="status"><strong>Fasrun</strong><progress></progress><span>正在准备工作空间</span></section>';
    return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><title>Fasrun 帆驭</title>${style}<script defer src="/maintenance.js"></script></head><body data-maintenance>${frame.replace('正在准备工作空间', notice)}</body></html>`;
  };
  server.get('/portal-ready', async (request, reply) => {
    const login = (request.query as { login?: string }).login === '1';
    return reply
      .header('cache-control', 'no-store')
      .code((await ready(login)) ? 204 : 503)
      .send();
  });
  server.get('/maintenance.html', async (request, reply) =>
    reply
      .header('content-security-policy', cspHeader)
      .header('referrer-policy', 'no-referrer')
      .header('cache-control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(await maintenance(request)),
  );
  const auth = oidc ? registerOidc(server, oidc, env, coreUrl, ready, maintenance, cspHeader) : undefined;
  if (coreUrl && !auth && env.NODE_ENV === 'production')
    throw new Error('Production Core proxy requires Portal authentication');
  registerHostRoutes(server, logger, { ready: () => access(index, constants.R_OK) });

  if (coreUrl) {
    const discovery = '/.well-known/oauth-authorization-server';
    server.get(discovery, async (_request, reply) => {
      try {
        const response = await fetch(coreUrl + discovery, { redirect: 'error', signal: AbortSignal.timeout(5000) });
        return reply
          .code(response.status)
          .type('application/json')
          .send(await response.text());
      } catch {
        return reply.code(502).send({ error: 'OAuth discovery unavailable' });
      }
    });
  }

  // Forward signed callback data, preserving the bytes covered by the signature.
  server.register((callbacks, _opts, done) => {
    callbacks.removeAllContentTypeParsers();
    callbacks.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, next) => next(null, body));
    for (const callback of signedCallbacks) {
      callbacks.post(callback.path, async (request, reply) => {
        const gateway = env.FASRUN_PORTAL_CONNECT_URL || env.FASRUN_CORE_CONNECT_URL;
        if (!gateway) return reply.code(503).send();
        const { orgId, integrationId } = (callback.kind === 'github' ? request.query : request.params) as Record<
          string,
          unknown
        >;
        if (
          typeof integrationId !== 'string' ||
          !/^int_[A-Za-z0-9]{1,128}$/.test(integrationId) ||
          !Buffer.isBuffer(request.body)
        )
          return reply.code(400).send();
        let path: string;
        if (callback.kind === 'jira') path = '/webhooks/jira/' + integrationId;
        else {
          if (typeof orgId !== 'string' || !/^org_[A-Za-z0-9]{1,128}$/.test(orgId)) return reply.code(400).send();
          path =
            callback.kind === 'github'
              ? '/webhooks/github?' + new URLSearchParams({ orgId, integrationId }).toString()
              : '/webhooks/' + callback.kind + '/' + orgId + '/' + integrationId;
        }
        const headers = new Headers({ 'content-type': 'application/json' });
        for (const key of callback.headers) {
          const value = request.headers[key];
          if (typeof value === 'string') headers.set(key, value);
        }
        try {
          const result = await fetch(new URL(path, gateway), {
            method: 'POST',
            headers,
            body: new Uint8Array(request.body),
            redirect: 'error',
            signal: AbortSignal.timeout(12000),
          });
          return reply
            .code(result.status)
            .type('application/json')
            .send(Buffer.from(await result.arrayBuffer()));
        } catch {
          return reply.code(502).send();
        }
      });
    }
    done();
  });

  // Isolate the raw body parser from the browser API and never derive credentials from a Portal session.
  server.register((scim, _options, done) => {
    scim.removeAllContentTypeParsers();
    scim.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    async function proxy(request: FastifyRequest, reply: FastifyReply) {
      const fail = (status: number, detail: string) =>
        reply
          .code(status)
          .type('application/scim+json')
          .send({
            schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
            status: String(status),
            detail,
          });
      if (!coreUrl) return fail(503, 'SCIM upstream is not configured');
      const target = new URL(request.url, 'http://portal.invalid');
      if (target.pathname !== '/scim/v2' && !target.pathname.startsWith('/scim/v2/'))
        return fail(400, 'Invalid SCIM path');
      const headers = new Headers();
      for (const key of ['authorization', 'content-type', 'accept', 'user-agent', 'x-request-id']) {
        const value = request.headers[key];
        if (typeof value === 'string') headers.set(key, value);
      }
      try {
        const response = await fetch(coreUrl + target.pathname + target.search, {
          method: request.method,
          headers,
          redirect: 'manual',
          ...(Buffer.isBuffer(request.body) ? { body: new Uint8Array(request.body) } : {}),
          signal: AbortSignal.timeout(60000),
        });
        const body = Buffer.from(await response.arrayBuffer());
        for (const key of ['content-type', 'location', 'www-authenticate', 'cache-control']) {
          const value = response.headers.get(key);
          if (value !== null) reply.header(key, value);
        }
        return reply.code(response.status).send(response.body === null ? undefined : body);
      } catch {
        return fail(502, 'SCIM upstream is unavailable');
      }
    }
    scim.all('/scim/v2', proxy);
    scim.all('/scim/v2/*', proxy);
    done();
  });

  // Reverse proxy /api/* to FASRUN-CORE-SVC (including SSE streaming passthrough per SF-7 D-8)
  // These two endpoints carry signed capabilities only. Never forward cookies or identity headers.
  server.get('/api/entry/v1/mail/open', async (req, reply) => {
    if (!coreUrl) return reply.code(503).send();
    try {
      const response = await fetch(
        coreUrl +
          '/api/entry/v1/mail/open?token=' +
          encodeURIComponent(String((req.query as { token?: string }).token ?? '')),
        { redirect: 'error', signal: AbortSignal.timeout(8000) },
      );
      if (!response.ok) {
        await response.body?.cancel();
        return reply.code(response.status).send();
      }
      const { path } = (await response.json()) as { path: string };
      const destination =
        /^\/(?:admin\/(?:mail|platform\/settings|(?:team\/)?budgets)|todos(?:\?todo=tod_[a-zA-Z0-9_-]+)?|machines(?:\?node=NOD-\d+)?|\?profile=(?:pat|notifications|roles)|\?welcome=org_[A-Za-z0-9_-]+)?$/;
      if (!destination.test(path)) return reply.code(400).send();
      return reply.header('referrer-policy', 'no-referrer').redirect(path);
    } catch {
      return reply.code(502).send();
    }
  });
  server.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_, body, done) =>
    done(null, String(body)),
  );
  server.post('/api/entry/v1/mail/unsubscribe', async (req, reply) => {
    if (!coreUrl) return reply.code(503).send();
    if (
      typeof req.body !== 'string' ||
      new URLSearchParams(req.body.trim()).get('List-Unsubscribe')?.trim() !== 'One-Click'
    )
      return reply.code(400).send();
    try {
      const response = await fetch(coreUrl + '/api/entry/v1/mail/unsubscribe', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: String((req.query as { token?: string }).token ?? '') }),
      });
      await response.body?.cancel();
      return reply.code(response.status).send();
    } catch {
      return reply.code(502).send();
    }
  });
  server.all('/api/*', async (request: FastifyRequest, reply: FastifyReply) => {
    const preview = request.method === 'GET' && request.url.split('?')[0] === '/api/identity/v1/invitations/preview';
    const trusted = preview ? undefined : await auth?.proxyHeaders(request);
    if (trusted === null)
      return reply.code(403).send({ status: 403, code: 'portal.scope_forbidden', detail: '无权访问该配置范围' });
    const invitation = preview || (request.method === 'POST' && request.url === '/api/identity/v1/invitations/accept');
    if (invitation) reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
    if (auth && !trusted && !invitation) return reply.code(401).send();
    const target = new URL('http://portal.invalid' + request.url);
    const githubCallback = target.pathname === '/api/connect/v1/me/github-oauth/callback';
    if (githubCallback) reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
    const query = target.searchParams;
    const expectedOrg = request.headers['x-fasrun-expected-org-id'];
    const expectedTeam = request.headers['x-fasrun-expected-team-id'];
    if (
      trusted &&
      (query.getAll('_expectedOrg').some((id) => id !== trusted['x-fasrun-org-id']) ||
        query.getAll('_expectedTeam').some((id) => id !== (trusted['x-fasrun-team-id'] ?? '')) ||
        (expectedOrg !== undefined && expectedOrg !== trusted['x-fasrun-org-id']) ||
        (expectedTeam !== undefined && expectedTeam !== (trusted['x-fasrun-team-id'] ?? '')))
    ) {
      return reply.code(409).type('application/problem+json').send({
        status: 409,
        code: 'portal.scope_changed',
        problemCode: 'portal.scope_changed',
        detail: '工作空间已在其他标签页切换，请刷新当前页',
      });
    }
    if (!coreUrl) {
      return reply.code(503).type('application/problem+json').send({
        type: 'https://fasrun.dev/problems/portal.upstream_unconfigured',
        title: 'Control plane upstream is not configured',
        status: 503,
        detail: 'Set FASRUN_PORTAL_CORE_URL to enable /api/* reverse proxying.',
      });
    }

    const hasExpected = query.has('_expectedOrg') || query.has('_expectedTeam');
    query.delete('_expectedOrg');
    query.delete('_expectedTeam');
    const upstreamUrl = coreUrl + (hasExpected ? target.pathname + target.search : request.url);
    const headers: Record<string, string> = {};
    for (const key of FORWARDED_REQUEST_HEADERS) {
      const value = request.headers[key];
      if (typeof value === 'string' && value.length > 0) {
        headers[key] = value;
      }
    }

    delete headers['x-fasrun-expected-org-id'];
    delete headers['x-fasrun-expected-team-id'];
    if (invitation) {
      delete headers.authorization;
      delete headers.cookie;
      delete headers['x-fasrun-org-id'];
      delete headers['x-fasrun-team-id'];
    }
    if (trusted) {
      delete headers.cookie;
      delete headers['x-fasrun-team-id'];
      Object.assign(headers, trusted);
    }
    const method = request.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    let bodyPayload: string | undefined;
    if (hasBody && request.body !== undefined) {
      bodyPayload = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);
      if (!headers['content-type']) {
        headers['content-type'] = 'application/json';
      }
    }

    const abortController = new AbortController();
    reply.raw.once('close', () => {
      if (!reply.raw.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const upstream = await fetch(upstreamUrl, {
        method,
        headers,
        ...(bodyPayload !== undefined ? { body: bodyPayload } : {}),
        ...(auth ? { redirect: 'error' as const } : {}),
        signal: abortController.signal,
      });

      if (githubCallback && upstream.ok) {
        await upstream.body?.cancel();
        return reply.redirect('/settings?githubOAuth=connected');
      }
      const contentType = upstream.headers.get('content-type') ?? 'application/octet-stream';
      const isSse = contentType.toLowerCase().includes('text/event-stream');

      if (isSse && upstream.body) {
        reply.hijack();
        reply.raw.writeHead(upstream.status, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
        reply.raw.once('close', () => {
          nodeStream.destroy();
        });
        nodeStream.on('error', () => {
          if (!reply.raw.writableEnded) reply.raw.end();
        });
        nodeStream.pipe(reply.raw);
        return reply;
      }

      reply.code(upstream.status);
      reply.header('content-type', contentType);
      const cacheControl = upstream.headers.get('cache-control');
      if (cacheControl) reply.header('cache-control', cacheControl);
      for (const key of ['etag', 'x-content-type-options']) {
        const value = upstream.headers.get(key);
        if (value) reply.header(key, value);
      }
      if (target.pathname.endsWith('/logo')) reply.header('vary', 'Cookie');
      const buf = Buffer.from(await upstream.arrayBuffer());
      return reply.send(buf);
    } catch (error) {
      if (abortController.signal.aborted && (reply.raw.closed || reply.raw.destroyed)) {
        return reply;
      }
      if (githubCallback) logger.warn('GitHub OAuth callback unavailable');
      else logger.warn({ err: error, upstreamUrl }, 'portal /api/* upstream proxy request failed');
      return reply.code(502).type('application/problem+json').send({
        type: 'https://fasrun.dev/problems/portal.upstream_unavailable',
        title: 'Control plane upstream request failed',
        status: 502,
      });
    }
  });

  const serve = async (request: FastifyRequest, reply: FastifyReply) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://portal.invalid').pathname);
    } catch {
      return reply.code(400).send();
    }
    const redirect = executionRedirect(request.url);
    if (redirect) return reply.redirect(redirect);
    const file = resolve(webRoot, `.${path}`);
    if (file !== webRoot && !file.startsWith(webRoot + sep)) return reply.code(404).send();
    const isFile = await stat(file).then(
      (s) => s.isFile(),
      () => false,
    );
    // Missing subresources (especially Chrome's automatic favicon request) must not start a login.
    if (!isFile && path === '/favicon.ico') return reply.code(204).send();
    const destination = request.headers['sec-fetch-dest'];
    if (
      !isFile &&
      typeof destination === 'string' &&
      ['image', 'script', 'style', 'font', 'manifest'].includes(destination)
    )
      return reply.code(404).send();
    // Unknown page paths fall back to the application router.
    const target = isFile ? file : index;
    const body = await readFile(target).catch(() => undefined);
    if (!body) return reply.code(404).send();
    const contentType = CONTENT_TYPES[extname(target)] ?? 'application/octet-stream';
    if (contentType.startsWith('text/html')) {
      reply.header('content-security-policy', cspHeader);
      reply.header('x-content-type-options', 'nosniff');
      if (path === '/invite/accept')
        return reply
          .header('cache-control', 'no-store')
          .header('referrer-policy', 'no-referrer')
          .type(contentType)
          .send(body);
      if (coreUrl && !auth)
        return reply
          .header('cache-control', 'no-store')
          .type(contentType)
          .send(
            '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><title>Fasrun 帆驭</title><main><h1>Fasrun 帆驭</h1><p>请配置门户身份认证后访问工作台。</p></main></html>',
          );
      if (auth) {
        reply.header('cache-control', 'no-store');
        if (!(await ready(false)))
          return reply
            .code(503)
            .type(contentType)
            .send(await maintenance(request));
        if (!(await auth.current(request))) {
          if (path.startsWith('/auth/') || path.startsWith('/static/')) return reply.code(404).send();
          return reply.redirect('/auth/login?returnTo=' + encodeURIComponent(request.url));
        }
        return reply
          .type(contentType)
          .send(body.toString('utf8').replace('<head>', '<head><meta name="fasrun-auth" content="oidc">'));
      }
    }
    return reply.type(contentType).send(body);
  };
  server.get('/', serve);
  server.get('/*', serve);

  return {
    server,
    logger,
    port: Number(env.FASRUN_PORTAL_PORT ?? DEFAULT_PORT),
    hostname: env.FASRUN_PORTAL_HOST ?? DEFAULT_HOST,
    cspHeader,
    coreUrl,
    stop: () => server.close(),
  };
}
