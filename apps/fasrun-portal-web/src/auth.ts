import { FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS } from '@fasrun/ui';
import { workflowStreamHeaders, proxyScope, permissionTeams } from './config-scope.js';
import { createHash, randomBytes } from 'node:crypto';
import {
  BUILT_IN_PERMISSION_MATRIX,
  BUILT_IN_ROLE_CODES,
  isAdminConsoleRole,
  personName,
  type AccessibleScopesResponse,
  type BuiltInRoleCode,
  type MemberPermissionsResponse,
  type PlatformOrganizationSummary,
  type ScopeOrganizationEntry,
} from '@fasrun/plugin-identity-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, jwtVerify, EncryptJWT, jwtDecrypt, type JWTPayload } from 'jose';

export const signedCallbacks = [
  {
    kind: 'feishu',
    path: '/webhooks/feishu/:orgId/:integrationId',
    headers: ['x-lark-request-timestamp', 'x-lark-request-nonce', 'x-lark-signature'],
  },
  {
    kind: 'alert',
    path: '/webhooks/alert/:orgId/:integrationId',
    headers: ['x-hub-signature-256', 'sentry-hook-signature'],
  },
  { kind: 'github', path: '/webhooks/github', headers: ['x-hub-signature-256', 'x-github-delivery', 'x-github-event'] },
  {
    kind: 'jira',
    path: '/webhooks/jira/:integrationId',
    headers: ['x-hub-signature-256', 'x-atlassian-webhook-identifier', 'x-jira-delivery', 'x-jira-event'],
  },
] as const;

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
  controlPlane?: string;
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
class ScopeResponseError extends Error {
  constructor(readonly status: number) {
    super('Core rejected scope');
  }
}
const identity = '/api/identity/v1';
function resolveSessionUserName(memberName: string | undefined, jwtName: string, fallback: string) {
  return personName(memberName) ?? personName(jwtName) ?? (memberName || fallback);
}
async function snapshot(
  payload: JWTPayload,
  token: string,
  core: string | null,
  initial = false,
): Promise<PortalAuthSession> {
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
    const get = async (path: string, selectedTeam = teamId) => {
      const res = await fetch(core + identity + path, {
        headers: headers(token, orgId, selectedTeam),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        await res.body?.cancel();
        throw new ScopeResponseError(res.status);
      }
      return res.json() as Promise<unknown>;
    };
    const [accessible, access] = await Promise.all([
      get('/me/scopes'),
      get('/me/permissions' + (teamId ? '?teamId=' + encodeURIComponent(teamId) : '')),
    ]).catch(async (error: unknown) => {
      if (!initial || !(error instanceof ScopeResponseError)) throw error;
      const result = await fetch(core + identity + '/me/scopes', {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (!result.ok) throw error;
      const available = (await result.json()) as AccessibleScopesResponse;
      const usable = available.workbenchScopes.filter((o) => o.orgRoles.length || o.teams.length);
      const home = usable.find((o) => o.orgId === orgId);
      const target =
        home && teamId !== null && !home.teams.some((t) => t.teamId === teamId)
          ? home
          : (usable.find((o) => o.orgId !== orgId) ?? usable[0]);
      if (!target) throw error;
      return [
        available,
        await snapshot(
          {
            ...payload,
            org_id: target.orgId,
            member_id: target.memberId,
            team_id: target.orgRoles.length === 0 ? (target.teams[0]?.teamId ?? null) : null,
          },
          token,
          core,
        ),
      ];
    });
    if (access && typeof access === 'object' && 'authMode' in access) return access as PortalAuthSession;
    scopes = accessible as AccessibleScopesResponse;
    if (initial && !teamId) {
      try {
        const { preferences } = (await get('/me/preferences')) as { preferences?: { defaultTeamId?: string } };
        const preferred = preferences?.defaultTeamId;
        if (
          preferred &&
          scopes.workbenchScopes.some(
            (o) => o.orgId === orgId && o.memberId === memberId && o.teams.some((t) => t.teamId === preferred),
          )
        ) {
          return await snapshot({ ...payload, team_id: preferred }, token, core);
        }
      } catch {
        // Preferences may disappear or become inaccessible between the two snapshots.
      }
    }
    const effective = access as MemberPermissionsResponse;
    const checked = (response: MemberPermissionsResponse) => {
      if (response.orgId !== orgId || response.memberId !== memberId) throw new Error('Unexpected principal');
      return response.effective;
    };
    const current = checked(effective);
    const org = scopes.workbenchScopes.find((o) => o.orgId === orgId && o.memberId === memberId);
    // Combine navigation capabilities only. Core still authorizes each operation in its target scope.
    const representatives = teamId === null ? permissionTeams(org) : [];
    const teams = representatives.length
      ? await Promise.all(
          representatives.map(async ({ teamId: id }) =>
            checked((await get('/me/permissions?teamId=' + encodeURIComponent(id), id)) as MemberPermissionsResponse),
          ),
        )
      : [];
    const grants = [current, ...teams];
    roles = rolesFrom(
      grants.flatMap((g, i) => g.roles ?? (i === 0 ? org?.orgRoles : representatives[i - 1]?.roles) ?? []),
    );
    permissions = [
      ...new Set(
        grants.flatMap((g) => g.permissions.filter((p) => p.allowed === true).map((p) => claim(p.permission))),
      ),
    ];
    if (roles.includes('platform_admin') && permissions.includes('org.provision')) {
      const registry = (await get('/platform/organizations')) as { items: PlatformOrganizationSummary[] };
      organizations = registry.items;
    }
  } else {
    const org: ScopeOrganizationEntry = {
      orgId,
      memberId,
      memberName: user.name,
      name: claim(payload.org_name ?? '灵控智能'),
      slug: typeof payload.org_slug === 'string' ? payload.org_slug : 'lingkong-ai',
      timezone: 'Asia/Shanghai',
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
    throw new ScopeResponseError(403);
  return {
    authMode: 'oidc',
    apiBacked: Boolean(core),
    provider:
      payload.identity_provider === 'slack'
        ? 'slack'
        : payload.identity_provider === 'feishu'
          ? 'feishu'
          : 'local_admin',
    user: { ...user, name: resolveSessionUserName(org.memberName, user.name, user.name) },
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

interface LoginTransaction {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  expires: number;
}

export function loginLocale(req: FastifyRequest) {
  const pref =
    /(?:^|;\s*)(?:fasrun[-_.](?:locale|lang|language)|locale|lang|KEYCLOAK_LOCALE)=([^;]+)/i.exec(
      req.headers.cookie ?? '',
    )?.[1] ??
    req.headers['accept-language'] ??
    '';
  return /^en/i.test(pref) ? 'en' : /^zh[-_](TW|HK|Hant)/i.test(pref) ? 'zh-TW' : 'zh-CN';
}
function loginRecovery(returnTo: string, req: FastifyRequest) {
  const lang = loginLocale(req);
  const [heading, description, action] =
    lang === 'en'
      ? [
          'Sign-in was not completed',
          'The link may have expired or already been used. Sign in again or return to your signed-in tab.',
          'Sign in again',
        ]
      : lang === 'zh-TW'
        ? ['本次登入未完成', '登入連結可能已過期或已使用。請重新登入，或返回已登入的分頁。', '重新登入']
        : ['本次登录未完成', '登录链接可能已过期或已使用。请重新登录，或返回已登录的标签页继续操作。', '重新登录'];
  const login = '/auth/login?returnTo=' + encodeURIComponent(safeReturn(returnTo));
  const colors = (tokens: typeof FASRUN_LIGHT_TOKENS) =>
    [
      'bg-canvas',
      'bg-surface',
      'border-default',
      'color-text-primary',
      'color-text-secondary',
      'color-primary',
      'color-primary-text',
      'color-accent-contrast',
    ]
      .map((key) => '--fasrun-' + key + ':' + tokens['--fasrun-' + key])
      .join(';');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${action} · Fasrun</title>
<style>
:root{color-scheme:light;${colors(FASRUN_LIGHT_TOKENS)}}
@media(prefers-color-scheme: dark){:root{color-scheme:dark;${colors(FASRUN_DARK_TOKENS)}}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--fasrun-bg-canvas);color:var(--fasrun-color-text-primary);font:15px/1.6 system-ui,sans-serif}
main{max-width:24rem;margin:20px;padding:32px;border:1px solid var(--fasrun-border-default);border-radius:14px;background:var(--fasrun-bg-surface)}
strong{color:var(--fasrun-color-primary-text)}h1{font-size:22px;margin:12px 0 8px}p{margin:0 0 24px;color:var(--fasrun-color-text-secondary)}
a{display:inline-block;border-radius:8px;background:var(--fasrun-color-primary);color:var(--fasrun-color-accent-contrast);text-decoration:none;padding:8px 16px}
</style></head><body><main><strong>Fasrun</strong><h1>${heading}</h1>
<p>${description}</p>
<a href="${login}">${action}</a></main></body></html>`;
}

interface Session {
  started: number;
  lastActivity: number;
  refreshToken?: string;
  refreshing?: Promise<boolean>;
  refreshAfter?: number;
  refreshUntil: number;
  deadline: number;
  token: string;
  idToken: string;
  jwtName: string;
  expires: number;
  view: PortalAuthSession;
}
// Docker can accept connections before Keycloak has imported the local realm.
export async function localRealmReady(issuer: string) {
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
  ready: (login: boolean) => Promise<boolean>,
  maintenance: (request: FastifyRequest) => Promise<string>,
  csp: string,
) {
  const issuer = endpoint(options.issuer);
  const portal = endpoint(options.portalUrl ?? env.FASRUN_PORTAL_BASE_URL ?? 'http://127.0.0.1:7013');
  if (new URL(portal).origin !== portal) throw new Error('Expected portal origin');
  const clientId = options.clientId ?? env.FASRUN_OIDC_CLIENT_ID ?? 'fasrun-web';
  const clientSecret = options.clientSecret ?? env.FASRUN_OIDC_CLIENT_SECRET;
  const maxMinutes = Number(env.FASRUN_PORTAL_SESSION_MAX_MINUTES ?? 480);
  if (!Number.isInteger(maxMinutes) || maxMinutes < 1 || maxMinutes > 1440)
    throw new Error('FASRUN_PORTAL_SESSION_MAX_MINUTES must be an integer between 1 and 1440');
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
  // Each tab gets an independent, opaque browser handle. Keep PKCE and the return path on the server.
  const transactions = new Map<string, LoginTransaction>();
  function prune() {
    const now = Date.now();
    for (const [id, s] of sessions) if (s.expires <= now && s.refreshUntil <= now) sessions.delete(id);
    for (const [handle, ticket] of transactions) if (ticket.expires <= now) transactions.delete(handle);
  }
  const timer = setInterval(prune, 60000);
  timer.unref();
  server.addHook('onClose', (_server, done) => {
    clearInterval(timer);
    sessions.clear();
    transactions.clear();
    done();
  });
  const cookie = (name: string, value: string, age: number, path = '/') =>
    name +
    '=' +
    value +
    '; HttpOnly; SameSite=Lax; Path=' +
    path +
    '; Max-Age=' +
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
  const txnPrefix = 'fasrun_transaction_';
  const maxPendingLogins = 12;
  const loginLifetimeSeconds = 300;
  function loginCookies(req: FastifyRequest) {
    return (req.headers.cookie ?? '').split(/;\s*/).flatMap((part) => {
      const [name, handle] = part.split('=');
      return name?.startsWith(txnPrefix) && handle && /^[A-Za-z0-9_-]{43}$/.test(name.slice(txnPrefix.length))
        ? [{ name, handle }]
        : [];
    });
  }
  // Keycloak rotates the refresh token and its idle window. Only the Portal cap is fixed at login.
  function refreshDeadline(seconds: unknown, deadline: number) {
    const ttl = Number(seconds);
    return ttl > 0 ? Math.min(deadline, Date.now() + ttl * 1000) : deadline;
  }
  async function renew(session: Session, force = false): Promise<boolean> {
    if (session.refreshing) return session.refreshing;
    const refresh = session.refreshToken;
    if (!refresh || session.refreshUntil <= Date.now()) return false;
    if (!force && session.refreshAfter && session.refreshAfter > Date.now()) return false;
    const exchange = async () => {
      const body = new URLSearchParams({ client_id: clientId, grant_type: 'refresh_token', refresh_token: refresh });
      if (clientSecret) body.set('client_secret', clientSecret);
      const res = await fetch(base + 'token', {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!res.ok) {
        await res.body?.cancel();
        return false;
      }
      const tokens = (await res.json()) as Record<string, unknown>;
      const token = claim(tokens.access_token);
      const expires = Math.min(session.deadline, Date.now() + Math.min(3600, Number(tokens.expires_in ?? 300)) * 1000);
      if (!(expires > Date.now())) return false;
      if (tokens.id_token) {
        const id = claim(tokens.id_token);
        const { payload } = await jwtVerify(id, jwks, {
          issuer,
          audience: clientId,
          algorithms: ['RS256'],
          requiredClaims: ['sub', 'exp', 'iat'],
        });
        if (payload.sub !== session.view.user.sub || (payload.azp && payload.azp !== clientId)) return false;
        session.idToken = id;
        const name = payload.name ?? payload.preferred_username;
        if (typeof name === 'string') session.jwtName = name;
      }
      if (typeof tokens.refresh_token === 'string' && tokens.refresh_token) {
        session.refreshToken = tokens.refresh_token;
        session.refreshUntil = refreshDeadline(tokens.refresh_expires_in, session.deadline);
      }
      session.token = token;
      session.expires = expires;
      return true;
    };
    session.refreshAfter = Date.now() + 10000;
    session.refreshing = exchange()
      .catch(() => false)
      .finally(() => {
        delete session.refreshing;
      });
    return session.refreshing;
  }
  async function current(req: FastifyRequest) {
    const id = (await read(req, sid))?.jti;
    const session = id ? sessions.get(id) : undefined;
    if (!session || !id) return;
    const now = Date.now();
    const targetIds = [session.view.orgId, req.headers['x-fasrun-expected-org-id'], req.headers['x-fasrun-org-id']];
    if (
      [...session.view.scopes.workbenchScopes, ...session.view.scopes.adminScopes].some((row) => {
        const settings = row.memberSecurity;
        return (
          targetIds.includes(row.orgId) &&
          ((settings?.idleMinutes && now - session.lastActivity >= settings.idleMinutes * 60000) ||
            (settings?.durationHours && now - session.started >= settings.durationHours * 3600000))
        );
      })
    ) {
      sessions.delete(id);
      return;
    }
    if (session.deadline > now && session.expires - now <= 120000) {
      const explicit = req.routeOptions.url === '/auth/refresh';
      const refreshed = await renew(session, explicit || session.expires <= now);
      if (explicit && !refreshed && session.expires > Date.now()) return;
    }
    if (session.expires <= Date.now() || session.deadline <= Date.now()) {
      sessions.delete(id);
      return;
    }
    return sessions.has(id) ? session : undefined;
  }
  const sameOrigin = (req: FastifyRequest) =>
    (!req.headers.origin || req.headers.origin === portal) && req.headers['sec-fetch-site'] !== 'cross-site';
  server.addHook('onRequest', async (req, reply) => {
    // Stateless SCIM clients authenticate at Core, independently of the browser session.
    if (
      (req.method === 'POST' && signedCallbacks.some((callback) => req.routeOptions.url === callback.path)) ||
      req.routeOptions.url === '/scim/v2' ||
      req.routeOptions.url === '/scim/v2/*'
    )
      return;
    if (req.method === 'POST' && req.routeOptions.url === '/api/entry/v1/mail/unsubscribe') return;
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
    if (!(await ready(true))) {
      return reply
        .code(503)
        .header('retry-after', '3')
        .header('content-security-policy', csp)
        .type('text/html; charset=utf-8')
        .send(await maintenance(req));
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
    // Limit outstanding cookies even when a user repeatedly abandons the login screen.
    for (const { name, handle } of loginCookies(req).slice(0, 1 - maxPendingLogins)) {
      transactions.delete(handle);
      reply.header('set-cookie', cookie(name, '', 0, '/auth'));
    }
    const handle = random();
    transactions.set(handle, {
      state,
      nonce,
      verifier,
      returnTo: safeReturn(query.returnTo),
      expires: Date.now() + loginLifetimeSeconds * 1000,
    });
    return reply
      .header('set-cookie', cookie(txnPrefix + state, handle, loginLifetimeSeconds, '/auth'))
      .redirect(base + 'auth?' + params.toString());
  });
  server.get('/auth/callback', async (req, reply) => {
    const { state, code } = req.query as Record<string, unknown>;
    const failure = (status: 400 | 401, returnTo = '/') => {
      if (req.headers.accept?.includes('text/html'))
        return reply
          .code(status)
          .header('content-security-policy', csp)
          .type('text/html; charset=utf-8')
          .send(loginRecovery(returnTo, req));
      return reply.code(status).send({ error: '登录验证失败，请重新登录。' });
    };
    if (typeof state !== 'string') return failure(400);
    const binding = loginCookies(req).find(({ name }) => name === txnPrefix + state);
    if (!binding) return failure(400);
    const ticket = transactions.get(binding.handle);
    if (!ticket || ticket.state !== state) return failure(400);
    transactions.delete(binding.handle);
    reply.header('set-cookie', cookie(binding.name, '', 0, '/auth'));
    if (ticket.expires <= Date.now() || typeof code !== 'string' || !code) return failure(400, ticket.returnTo);
    try {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        redirect_uri: redirect,
        code,
        code_verifier: ticket.verifier,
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
      let view = await snapshot(payload, token, core, true);
      const invited = new URL(ticket.returnTo, portal).searchParams.get('welcome');
      const destination = view.scopes.workbenchScopes.find((o) => o.orgId === invited);
      if (destination && destination.orgId !== view.orgId)
        view = await snapshot(
          {
            ...payload,
            org_id: destination.orgId,
            member_id: destination.memberId,
            team_id: destination.teams[0]?.teamId ?? null,
          },
          token,
          core,
        );

      const age = Math.floor(Math.min(3600, payload.exp! - Date.now() / 1000, Number(tokens.expires_in ?? 300)));
      if (!(age > 0)) throw new Error('Expired token');
      if (sessions.size >= 4096) return reply.code(503).send();
      const id = random();
      const refreshToken = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : undefined;
      const lifetime = refreshToken ? maxMinutes * 60 : Math.min(age, maxMinutes * 60);
      const deadline = Date.now() + lifetime * 1000;
      const encrypted = await seal(sid, { jti: id }, lifetime);
      const old = await read(req, sid);
      if (old?.jti) sessions.delete(old.jti);
      sessions.set(id, {
        started: Date.now(),
        lastActivity: Date.now(),
        token,
        idToken,
        jwtName: claim(payload.name ?? payload.preferred_username),
        view,
        ...(refreshToken ? { refreshToken } : {}),
        deadline,
        refreshUntil: refreshToken ? refreshDeadline(tokens.refresh_expires_in, deadline) : 0,
        expires: Math.min(deadline, Date.now() + age * 1000),
      });
      return reply.header('set-cookie', cookie(sid, encrypted, lifetime)).redirect(safeReturn(ticket.returnTo));
    } catch {
      if (!(await ready(true)))
        return reply.redirect('/auth/login?returnTo=' + encodeURIComponent(safeReturn(ticket.returnTo)));
      return failure(401, ticket.returnTo);
    }
  });
  // Publish the actual upstream base only to authenticated clients. Exclude credentials, query and fragment.
  const upstream = core && URL.canParse(core) ? new URL(core) : null;
  const controlPlane =
    upstream && ['http:', 'https:'].includes(upstream.protocol)
      ? upstream.origin + upstream.pathname.replace(/\/+$/, '')
      : undefined;
  server.post('/auth/activity', async (req, reply) => {
    const session = await current(req);
    if (!session) return reply.code(401).send();
    session.lastActivity = Date.now();
    return reply.code(204).send();
  });
  server.post('/auth/refresh', async (req, reply) => {
    const session = await current(req);
    if (!session) return reply.code(401).send();
    return reply
      .header('x-fasrun-session-ttl-ms', Math.max(1, session.expires - Date.now()))
      .header('x-fasrun-session-renewable', String(session.refreshUntil > session.expires))
      .send({ expiresInMs: session.expires - Date.now() });
  });
  server.get('/auth/session', async (req, reply) => {
    const session = await current(req);
    return session
      ? reply
          .header('x-fasrun-session-ttl-ms', Math.max(1, session.expires - Date.now()))
          .header('cache-control', 'no-store')
          .send({ ...session.view, controlPlane })
      : reply.code(401).send();
  });
  server.post('/auth/scopes/refresh', async (req, reply) => {
    const session = await current(req);
    if (!session || !core) return reply.code(401).send();
    const previous = session.view;
    const expected = req.body as { orgId?: string; teamId?: string | null } | undefined;
    const selected = proxyScope(previous, req.headers);
    if (!selected) return reply.code(403).send();
    if (expected?.orgId !== selected.orgId || expected.teamId !== selected.teamId) return reply.code(409).send();
    try {
      const result = await fetch(core + identity + '/me/scopes', {
        headers: headers(session.token, selected.orgId, null),
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!result.ok) return reply.code(502).send();
      const scopes = (await result.json()) as AccessibleScopesResponse;
      const currentOrg = [...scopes.workbenchScopes, ...scopes.adminScopes].find(
        (o) => o.orgId === previous.orgId && o.memberId === previous.user.memberId,
      );
      const orgName = currentOrg?.name ?? previous.orgName;
      const user = {
        ...previous.user,
        name: resolveSessionUserName(currentOrg?.memberName, session.jwtName, previous.user.name),
      };
      if (req.headers['x-fasrun-surface'] && req.headers['x-fasrun-surface'] !== 'workbench') {
        if (session.view !== previous) return reply.code(409).send();
        session.view = {
          ...previous,
          user,
          orgName,
          teamName: previous.teamId
            ? ([...scopes.workbenchScopes, ...scopes.adminScopes]
                .filter((o) => o.orgId === previous.orgId)
                .flatMap((o) => o.teams)
                .find((t) => t.teamId === previous.teamId)?.name ?? previous.teamName)
            : null,
          scopes: { ...scopes, currentOrgId: previous.orgId, currentTeamId: previous.teamId },
        };
        return reply.send({ scopes: session.view.scopes, reload: !proxyScope(session.view, req.headers) });
      }
      const org = scopes.workbenchScopes.find(
        (o) => o.orgId === previous.orgId && o.memberId === previous.user.memberId,
      );
      if (!org || (!org.orgRoles.length && !org.teams.length)) return reply.code(403).send();
      const team = org.teams.find((t) => t.teamId === previous.teamId);
      const removed = previous.teamId === null ? !org.allTeamsOption : !team;
      const next = removed
        ? await snapshot(
            {
              sub: previous.user.sub,
              name: session.jwtName,
              email: previous.user.email,
              member_id: org.memberId,
              org_id: org.orgId,
              team_id: org.orgRoles.length ? null : (org.teams[0]?.teamId ?? null),
              identity_provider: previous.provider,
            },
            session.token,
            core,
          )
        : {
            ...previous,
            user,
            orgName,
            teamName: team?.name ?? null,
            scopes: { ...scopes, currentTeamId: previous.teamId },
          };
      if (session.view !== previous) return reply.code(409).send();
      session.view = next;
      return reply.send({ scopes: next.scopes, reload: removed });
    } catch {
      return reply.code(502).send();
    }
  });
  server.post('/auth/scope', async (req, reply) => {
    const session = await current(req);
    if (!session) return reply.code(401).send();
    const target = req.body as { orgId?: string; teamId?: string | null; surface?: 'admin' | 'workbench' } | undefined;
    const org = session.view.scopes.workbenchScopes.find((o) => o.orgId === target?.orgId);
    const teamId = target?.teamId ?? null;
    if (!org || (teamId === null ? !org.allTeamsOption : !org.teams.some((t) => t.teamId === teamId)))
      return reply.code(403).send();
    const respond = (view: PortalAuthSession) =>
      target?.surface === 'admin' || target?.surface === 'workbench'
        ? reply.code(200).send({
            orgId: view.orgId,
            teamId: view.teamId,
            roles: view.roles,
            permissions: view.permissions,
            hasAdminAccess: view.roles.some(isAdminConsoleRole),
          })
        : reply.code(204).send();
    if (!core && org.orgId === session.view.orgId && teamId === session.view.teamId) return respond(session.view);
    if (!core) return reply.code(403).send();
    const previous = session.view;
    const { user, provider } = previous;
    try {
      const next = await snapshot(
        {
          sub: user.sub,
          name: session.jwtName,
          email: user.email,
          org_id: org.orgId,
          member_id: org.memberId,
          team_id: teamId,
          identity_provider: provider,
        },
        session.token,
        core,
      );
      if (session.view !== previous) return reply.code(409).send();
      const allowed = next.scopes.workbenchScopes.find(
        (o) => o.orgId === next.orgId && o.memberId === next.user.memberId,
      );
      if (teamId === null && !allowed?.allTeamsOption) return reply.code(403).send();
      session.view = next;
      return respond(next);
    } catch (error) {
      if (error instanceof ScopeResponseError && [401, 403].includes(error.status))
        return reply.code(error.status).send();
      return reply.code(502).send();
    }
  });
  server.post('/auth/logout', async (req, reply) => {
    for (const { name, handle } of loginCookies(req)) {
      transactions.delete(handle);
      reply.header('set-cookie', cookie(name, '', 0, '/auth'));
    }
    const id = (await read(req, sid))?.jti;
    const session = id ? sessions.get(id) : undefined;
    if (id) sessions.delete(id);
    reply.header('set-cookie', cookie(sid, '', 0));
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
      if (!session) return undefined;
      // Image requests cannot attach the configuration window's custom scope headers.
      const url = new URL(req.url, 'http://portal.invalid');
      const stream = req.method === 'GET' ? workflowStreamHeaders(url) : undefined;
      const logo =
        req.method === 'GET' && /^\/api\/identity\/v1\/(?:organization|teams\/([^/]+))\/logo$/.exec(url.pathname);
      const expectedOrg = url.searchParams.get('_expectedOrg') ?? session.view.orgId;
      const scope =
        logo && (expectedOrg !== session.view.orgId || (logo[1] && logo[1] !== session.view.teamId))
          ? proxyScope(session.view, {
              'x-fasrun-surface': logo[1] ? 'team-admin' : 'org-admin',
              'x-fasrun-expected-org-id': expectedOrg,
              'x-fasrun-admin-team-id': logo[1],
            })
          : proxyScope(session.view, stream ?? req.headers);
      if (!scope) return null;
      const trusted = headers(session.token, scope.orgId, scope.teamId);
      const surface = stream?.['x-fasrun-surface'] ?? req.headers['x-fasrun-surface'] ?? 'workbench';
      if (typeof surface === 'string' && /^\/api\/(?:workflow\/v1\/|orchestration\/v1\/)/.test(url.pathname)) {
        trusted['x-fasrun-surface'] = surface;
        if (surface === 'workbench') trusted['x-fasrun-workbench-team'] = scope.teamId ?? 'all';
      }
      return trusted;
    },
  };
}
