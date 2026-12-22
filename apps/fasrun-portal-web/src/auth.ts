import { createHash, randomBytes } from 'node:crypto';
import {
  BUILT_IN_PERMISSION_MATRIX,
  BUILT_IN_ROLE_CODES,
  isAdminConsoleRole,
  type AccessibleScopesResponse,
  type BuiltInRoleCode,
  type MemberPermissionsResponse,
  type PlatformOrganizationSummary,
  type ScopeOrganizationEntry,
} from '@fasrun/plugin-identity-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, jwtVerify, EncryptJWT, jwtDecrypt, type JWTPayload } from 'jose';

export interface PortalOidcOptions {
  issuer: string;
  clientId?: string;
  clientSecret?: string;
  portalUrl?: string;
  sessionSecret?: string;
}
export interface PortalAuthSession {
  authMode: 'oidc';
  apiBacked?: boolean;
  provider: 'feishu' | 'slack' | 'local_admin';
  user: { sub: string; memberId: string; name: string; email: string };
  orgId: string;
  orgName: string;
  teamId: string | null;
  teamName: string | null;
  roles: readonly BuiltInRoleCode[];
  permissions: readonly string[];
  scopes: AccessibleScopesResponse;
  organizations?: readonly PlatformOrganizationSummary[];
}

const random = () => randomBytes(32).toString('base64url');
function safeReturn(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\s\p{Cc}]/u.test(value) ||
    value.length > 1500
  )
    return '/';
  const path = new URL(value, 'http://127.0.0.1');
  if (path.origin !== 'http://127.0.0.1' || /^\/(?:\/|%2f|%5c|auth(?:\/|$))/i.test(path.pathname)) return '/';
  return path.pathname + path.search;
}
function endpoint(value: string) {
  const url = new URL(value);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error('OIDC requires HTTPS or 127.0.0.1');
  return url.href.replace(/\/+$/, '');
}
function claim(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing identity claim');
  return value;
}
function rolesFrom(value: unknown) {
  const roles = Array.isArray(value) ? value : [value];
  return BUILT_IN_ROLE_CODES.filter((role) => roles.includes(role));
}
function headers(token: string, orgId: string, teamId: string | null): Record<string, string> {
  return {
    authorization: 'Bearer ' + token,
    'x-fasrun-org-id': orgId,
    ...(teamId ? { 'x-fasrun-team-id': teamId } : {}),
  };
}
const identity = '/api/identity/v1';
async function snapshot(payload: JWTPayload, token: string, core: string | null): Promise<PortalAuthSession> {
  const orgId = claim(payload.org_id);
  const memberId = claim(payload.member_id);
  const teamId = typeof payload.team_id === 'string' ? payload.team_id : null;
  const user = {
    sub: claim(payload.sub),
    memberId,
    name: claim(payload.name ?? payload.preferred_username),
    email: typeof payload.email === 'string' ? payload.email : '',
  };
  let roles: readonly BuiltInRoleCode[] = rolesFrom(payload.roles);
  let scopes: AccessibleScopesResponse;
  let permissions: string[];
  let organizations: readonly PlatformOrganizationSummary[] | undefined;
  if (core) {
    const get = async (path: string) => {
      const res = await fetch(core + identity + path, {
        headers: headers(token, orgId, teamId),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error('Core rejected session');
      return res.json() as Promise<unknown>;
    };
    const [accessible, access] = await Promise.all([
      get('/me/scopes'),
      get('/me/permissions' + (teamId ? '?teamId=' + encodeURIComponent(teamId) : '')),
    ]);
    scopes = accessible as AccessibleScopesResponse;
    const effective = access as MemberPermissionsResponse;
    if (effective.orgId !== orgId || effective.memberId !== memberId) throw new Error('Unexpected principal');
    roles = rolesFrom(effective.effective.roles);
    permissions = effective.effective.permissions.filter((p) => p.allowed === true).map((p) => claim(p.permission));
    if (roles.includes('platform_admin') && permissions.includes('org.provision')) {
      const registry = (await get('/platform/organizations')) as { items: PlatformOrganizationSummary[] };
      organizations = registry.items;
    }
  } else {
    const org: ScopeOrganizationEntry = {
      orgId,
      memberId,
      name: claim(payload.org_name ?? '灵控智能'),
      slug: typeof payload.org_slug === 'string' ? payload.org_slug : 'lingkong-ai',
      orgRoles: roles,
      allTeamsOption: !teamId,
      teams: teamId
        ? [{ teamId, roles, name: claim(payload.team_name ?? '核心研发组'), slug: 'core-engineering' }]
        : [],
    };
    scopes = {
      currentOrgId: orgId,
      currentTeamId: teamId,
      workbenchScopes: [org],
      adminScopes: roles.some(isAdminConsoleRole) ? [org] : [],
    };
    permissions = BUILT_IN_PERMISSION_MATRIX.filter(
      (r) => r.grantedRoles.some((role) => roles.includes(role)) && !r.additionalCheck,
    ).map((r) => r.permission);
  }
  const org = scopes.workbenchScopes.find((o) => o.orgId === orgId && o.memberId === memberId);
  const team = org?.teams.find((t) => t.teamId === teamId);
  if (
    !org ||
    (teamId && !team) ||
    !roles.length ||
    (roles.includes('platform_admin') && roles.includes('platform_auditor'))
  )
    throw new Error('No eligible scope');
  return {
    authMode: 'oidc',
    apiBacked: Boolean(core),
    provider:
      payload.identity_provider === 'slack'
        ? 'slack'
        : payload.identity_provider === 'feishu'
          ? 'feishu'
          : 'local_admin',
    user,
    orgId,
    orgName: org.name,
    teamId,
    teamName: team?.name ?? null,
    roles,
    permissions,
    scopes,
    ...(organizations ? { organizations } : {}),
  };
}

interface Session {
  token: string;
  idToken: string;
  expires: number;
  view: PortalAuthSession;
}
// Docker can accept connections before Keycloak has imported the local realm.
async function localRealmReady(issuer: string) {
  try {
    const response = await fetch(issuer + '/.well-known/openid-configuration', {
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return false;
    }
    const metadata = (await response.json()) as { issuer?: string };
    return metadata.issuer === issuer;
  } catch {
    return false;
  }
}

export function registerOidc(
  server: FastifyInstance,
  options: PortalOidcOptions,
  env: Readonly<Record<string, string | undefined>>,
  core: string | null,
) {
  const issuer = endpoint(options.issuer);
  const portal = endpoint(options.portalUrl ?? env.FASRUN_PORTAL_BASE_URL ?? 'http://127.0.0.1:7013');
  if (new URL(portal).origin !== portal) throw new Error('Expected portal origin');
  const clientId = options.clientId ?? env.FASRUN_OIDC_CLIENT_ID ?? 'fasrun-web';
  const clientSecret = options.clientSecret ?? env.FASRUN_OIDC_CLIENT_SECRET;
  const secret = options.sessionSecret ?? env.FASRUN_PORTAL_SESSION_SECRET;
  if (secret !== undefined && secret.length < 32) throw new Error('Session secret must be at least 32 characters');
  const key = createHash('sha256')
    .update(secret ?? random())
    .digest();
  const base = issuer + '/protocol/openid-connect/';
  const jwks = createRemoteJWKSet(new URL(base + 'certs'));
  const redirect = portal + '/auth/callback';
  // Tokens stay server-side. Revocation removes the handle even for a copied cookie.
  const sessions = new Map<string, Session>();
  const transactions = new Map<string, number>();
  function prune() {
    const now = Date.now();
    for (const [id, s] of sessions) if (s.expires <= now) sessions.delete(id);
    for (const [state, expires] of transactions) if (expires <= now) transactions.delete(state);
  }
  const timer = setInterval(prune, 60000);
  timer.unref();
  server.addHook('onClose', (_server, done) => {
    clearInterval(timer);
    sessions.clear();
    transactions.clear();
    done();
  });
  const cookie = (name: string, value: string, age: number) =>
    name +
    '=' +
    value +
    '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    String(age) +
    (portal.startsWith('https:') ? '; Secure' : '');
  const seal = (type: string, payload: JWTPayload, age: number) =>
    new EncryptJWT(payload)
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .setIssuer(portal)
      .setAudience(type)
      .setExpirationTime(Math.floor(Date.now() / 1000) + age)
      .encrypt(key);
  async function read(req: FastifyRequest, type: string) {
    const value = req.headers.cookie
      ?.split(/;\s*/)
      .find((v) => v.startsWith(type + '='))
      ?.slice(type.length + 1);
    if (!value) return;
    try {
      return (
        await jwtDecrypt(value, key, {
          issuer: portal,
          audience: type,
          keyManagementAlgorithms: ['dir'],
          contentEncryptionAlgorithms: ['A256GCM'],
        })
      ).payload;
    } catch {
      return;
    }
  }
  const sid = 'fasrun_session';
  const txn = 'fasrun_transaction';
  async function current(req: FastifyRequest) {
    const id = (await read(req, sid))?.jti;
    const session = id ? sessions.get(id) : undefined;
    return session && session.expires > Date.now() ? session : undefined;
  }
  const sameOrigin = (req: FastifyRequest) =>
    (!req.headers.origin || req.headers.origin === portal) && req.headers['sec-fetch-site'] !== 'cross-site';
  server.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/auth/'))
      reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
    if (
      (req.url.startsWith('/api/') || req.url.startsWith('/auth/')) &&
      !['GET', 'HEAD'].includes(req.method) &&
      !sameOrigin(req)
    )
      return reply.code(403).send();
  });
  server.get('/auth/login', async (req, reply) => {
    if (transactions.size >= 2048) return reply.code(429).send();
    const query = req.query as Record<string, unknown>;
    if (new URL(issuer).hostname === '127.0.0.1' && !(await localRealmReady(issuer))) {
      const attempt = typeof query.retry === 'string' && /^\d{1,2}$/.test(query.retry) ? Number(query.retry) : 0;
      const params = new URLSearchParams({ returnTo: safeReturn(query.returnTo) });
      if (query.idp_hint === 'feishu' || query.idp_hint === 'slack') params.set('idp_hint', query.idp_hint);
      const retry = '/auth/login?' + params.toString().replaceAll('&', '&amp;');
      const waiting = attempt < 30;
      if (waiting) {
        params.set('retry', String(attempt + 1));
        reply.header('refresh', '2; url=/auth/login?' + params.toString()).header('retry-after', '2');
      }
      const title = waiting ? '正在准备登录服务' : '登录服务暂时不可用';
      return reply
        .code(503)
        .header(
          'content-security-policy',
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        )
        .type('text/html; charset=utf-8')
        .send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Fasrun</title>
        <style>body{display:grid;place-items:center;min-height:100dvh;margin:0;background:#f5f8ff;color:#0f172a;font:14px/1.6 system-ui}main{padding:24px;text-align:center}h1{font-size:21px}p{color:#475569}strong,a{color:#1b56c6}</style></head>
        <body><main><strong>Fasrun 帆驭</strong><h1>${title}</h1><p>${waiting ? '正在等待本机 Keycloak 就绪。页面将自动重试，无需重新初始化。' : '请检查本机 Keycloak 服务和身份域配置后重试。'}</p><a href="${retry}">重新尝试</a></main></body></html>`);
    }
    const state = random(),
      nonce = random(),
      verifier = random();
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    if (query.idp_hint === 'feishu' || query.idp_hint === 'slack') params.set('kc_idp_hint', query.idp_hint);
    transactions.set(state, Date.now() + 300000);
    const ticket = await seal(txn, { state, nonce, verifier, returnTo: safeReturn(query.returnTo) }, 300);
    return reply.header('set-cookie', cookie(txn, ticket, 300)).redirect(base + 'auth?' + params.toString());
  });
  server.get('/auth/callback', async (req, reply) => {
    const query = req.query as Record<string, unknown>;
    const ticket = await read(req, txn);
    const { state, code } = query;
    if (!ticket || typeof state !== 'string' || ticket.state !== state || !transactions.delete(state))
      return reply.code(400).send();
    reply.header('set-cookie', cookie(txn, '', 0));
    if (typeof code !== 'string' || !code) return reply.code(400).send();
    try {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        redirect_uri: redirect,
        code,
        code_verifier: claim(ticket.verifier),
      });
      if (clientSecret) body.set('client_secret', clientSecret);
      const response = await fetch(base + 'token', {
        method: 'POST',
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Code exchange failed');
      const tokens = (await response.json()) as Record<string, unknown>;
      const idToken = claim(tokens.id_token);
      const { payload } = await jwtVerify(idToken, jwks, {
        issuer,
        audience: clientId,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
      });
      if (
        payload.nonce !== ticket.nonce ||
        (payload.azp !== undefined && payload.azp !== clientId) ||
        (Array.isArray(payload.aud) && payload.aud.length > 1 && !payload.azp)
      )
        throw new Error('Invalid token binding');
      const token = claim(tokens.access_token);
      const view = await snapshot(payload, token, core);
      const age = Math.floor(Math.min(3600, payload.exp! - Date.now() / 1000, Number(tokens.expires_in ?? 300)));
      if (!(age > 0)) throw new Error('Expired token');
      if (sessions.size >= 4096) return reply.code(503).send();
      const id = random();
      const encrypted = await seal(sid, { jti: id }, age);
      const old = await read(req, sid);
      if (old?.jti) sessions.delete(old.jti);
      sessions.set(id, { token, idToken, view, expires: Date.now() + age * 1000 });
      return reply.header('set-cookie', cookie(sid, encrypted, age)).redirect(safeReturn(ticket.returnTo));
    } catch {
      return reply.code(401).send({ error: '登录验证失败，请重新登录。' });
    }
  });
  server.get('/auth/session', async (req, reply) => {
    const session = await current(req);
    return session ? reply.send(session.view) : reply.code(401).send();
  });
  server.post('/auth/scope', async (req, reply) => {
    const session = await current(req);
    if (!session) return reply.code(401).send();
    const target = req.body as { orgId?: string; teamId?: string | null } | undefined;
    const org = session.view.scopes.workbenchScopes.find((o) => o.orgId === target?.orgId);
    const teamId = target?.teamId ?? null;
    if (!org || (teamId === null ? !org.allTeamsOption : !org.teams.some((t) => t.teamId === teamId)))
      return reply.code(403).send();
    if (org.orgId === session.view.orgId && teamId === session.view.teamId) return reply.code(204).send();
    if (!core) return reply.code(403).send();
    const { user, provider } = session.view;
    try {
      session.view = await snapshot(
        {
          sub: user.sub,
          name: user.name,
          email: user.email,
          org_id: org.orgId,
          member_id: org.memberId,
          team_id: teamId,
          identity_provider: provider,
        },
        session.token,
        core,
      );
      return reply.code(204).send();
    } catch {
      return reply.code(403).send();
    }
  });
  server.post('/auth/logout', async (req, reply) => {
    const ticket = await read(req, txn);
    if (typeof ticket?.state === 'string') transactions.delete(ticket.state);
    const id = (await read(req, sid))?.jti;
    const session = id ? sessions.get(id) : undefined;
    if (id) sessions.delete(id);
    reply.header('set-cookie', cookie(sid, '', 0)).header('set-cookie', cookie(txn, '', 0));
    if (core && session) {
      await fetch(core + identity + '/me/logout', {
        method: 'POST',
        headers: headers(session.token, session.view.orgId, session.view.teamId),
        signal: AbortSignal.timeout(3000),
        redirect: 'error',
      }).catch(() => undefined);
    }
    const loginUrl = portal + '/auth/login';
    const params = { client_id: clientId, post_logout_redirect_uri: loginUrl };
    if (session) {
      // Bind logout to the verified SSO session. Keep the hint out of browser URLs and logs.
      const result = await fetch(base + 'logout', {
        method: 'POST',
        body: new URLSearchParams({ ...params, id_token_hint: session.idToken }),
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      }).catch(() => undefined);
      await result?.body?.cancel();
      if (result && [302, 303].includes(result.status) && result.headers.get('location') === loginUrl)
        return reply.send({ logoutUrl: loginUrl });
    }
    // When the session expired or the issuer did not confirm logout, let Keycloak finish it.
    return reply.send({ logoutUrl: base + 'logout?' + new URLSearchParams(params).toString() });
  });
  return {
    current,
    async proxyHeaders(req: FastifyRequest) {
      const session = await current(req);
      return session ? headers(session.token, session.view.orgId, session.view.teamId) : undefined;
    },
  };
}
