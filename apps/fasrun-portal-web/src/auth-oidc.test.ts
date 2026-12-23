import { randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { expect, it } from 'vitest';
import { createPortalHost } from './host.js';

it('TC-PRF-003 / TC-UI-011 authenticates a browser using PKCE, scopes the proxy and revokes only its session', async () => {
  const root = mkdtempSync(join(tmpdir(), 'oidc-test-'));
  writeFileSync(join(root, 'index.html'), '<html><head></head></html>');
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const invalid = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  const token = randomUUID();
  let authorization: URLSearchParams;
  let issuer = '';
  let ready = false;
  let coreReady = false;
  let requests = 0;
  let idToken = '';
  let logoutCalls = 0;
  let confirmLogout = true;
  const paths: string[] = [];
  const stub = createServer((req, res) => {
    void (async () => {
      res.setHeader('content-type', 'application/json');
      if (req.url?.endsWith('/.well-known/openid-configuration')) {
        if (!ready) return res.destroy();
        return res.end(JSON.stringify({ issuer }));
      }
      if (req.url?.endsWith('/certs')) return res.end(JSON.stringify({ keys: [{ ...jwk, kid: '1' }] }));
      if (req.url?.endsWith('/token')) {
        requests++;
        let data = '';
        for await (const chunk of req) data += String(chunk);
        const body = new URLSearchParams(data);
        const code = body.get('code');
        if (
          createHash('sha256')
            .update(body.get('code_verifier') ?? '')
            .digest('base64url') !== authorization.get('code_challenge') ||
          body.get('redirect_uri') !== authorization.get('redirect_uri')
        ) {
          res.writeHead(400);
          return res.end();
        }
        const signed = await new SignJWT({
          nonce: code === 'nonce' ? 'other' : authorization.get('nonce'),
          org_id: 'org-a',
          member_id: 'member-a',
          team_id: 'team-a',
          identity_provider: 'feishu',
          name: '陈月',
          email: 'chen@example.org',
          roles: ['org_admin'],
        })
          .setIssuedAt()
          .setExpirationTime('5m')
          .setProtectedHeader({ alg: 'RS256', kid: '1' })
          .setIssuer(code === 'issuer' ? issuer + '/other' : issuer)
          .setAudience(code === 'aud' ? 'other' : 'fasrun-web')
          .setSubject('ou_test')
          .sign(code === 'bad' ? invalid.privateKey : privateKey);
        idToken = signed;
        return res.end(JSON.stringify({ access_token: token, id_token: signed, refresh_token: 'never-forward' }));
      }
      if (req.url?.endsWith('/openid-connect/logout')) {
        logoutCalls++;
        let data = '';
        for await (const chunk of req) data += String(chunk);
        const params = new URLSearchParams(data);
        if (
          req.method !== 'POST' ||
          req.headers.cookie ||
          params.get('client_id') !== 'fasrun-web' ||
          !idToken ||
          params.get('id_token_hint') !== idToken
        ) {
          res.writeHead(400);
          return res.end();
        }
        res.writeHead(303, {
          location: confirmLogout ? params.get('post_logout_redirect_uri')! : 'https://evil.example',
        });
        return res.end();
      }
      if (req.url === '/readyz') {
        expect(req.headers.authorization).toBeUndefined();
        expect(req.headers.cookie).toBeUndefined();
        res.statusCode = coreReady ? 200 : 503;
        return res.end(JSON.stringify({ status: coreReady ? 'ready' : 'not_ready' }));
      }
      paths.push(req.url!);
      if (
        req.headers.authorization !== 'Bearer ' + token ||
        req.headers.cookie ||
        req.headers['x-fasrun-org-id'] !== 'org-a' ||
        (req.headers['x-fasrun-team-id'] !== 'team-a' && req.headers['x-fasrun-team-id'] !== undefined)
      ) {
        res.writeHead(403);
        return res.end();
      }
      if (req.url?.endsWith('/scopes'))
        return res.end(
          JSON.stringify({
            currentOrgId: 'org-a',
            currentTeamId: req.headers['x-fasrun-team-id'] ?? null,
            workbenchScopes: [
              {
                orgId: 'org-a',
                memberId: 'member-a',
                name: '灵控智能',
                slug: 'lingkong-ai',
                teams: [{ teamId: 'team-a', name: '核心研发组', roles: ['viewer'], slug: 'core-engineering' }],
                orgRoles: ['viewer'],
                allTeamsOption: true,
              },
            ],
            adminScopes: [],
          }),
        );
      if (req.url?.includes('/me/permissions'))
        return res.end(
          JSON.stringify({
            orgId: 'org-a',
            memberId: 'member-a',
            effective: {
              roles: ['viewer'],
              permissions: [
                { permission: 'work.view', allowed: true },
                { permission: 'member.manage', allowed: false },
              ],
            },
          }),
        );
      return res.end('{}');
    })().catch(() => res.destroy());
  });
  await new Promise<void>((ok) => stub.listen(0, '127.0.0.1', ok));
  const addr = stub.address();
  if (!addr || typeof addr === 'string') throw new Error();
  const coreUrl = 'http://127.0.0.1:' + String(addr.port);
  issuer = coreUrl + '/realms/fasrun';
  const host = createPortalHost({
    webRoot: root,
    coreUrl,
    env: { FASRUN_OIDC_ISSUER: issuer, FASRUN_PORTAL_SESSION_SECRET: randomUUID() },
  });
  const get = (url: string, cookie = '') => host.server.inject({ method: 'GET', url, headers: { cookie } });
  try {
    const unavailable = await get('/repos?team=a');
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.body).toContain('data-maintenance');
    expect(unavailable.headers['cache-control']).toBe('no-store');
    expect((await get('/portal-ready')).statusCode).toBe(503);
    const fallback = await get('/maintenance.html');
    expect(fallback.statusCode).toBe(200);
    expect(fallback.body).not.toContain('fasrun-auth');
    expect(fallback.headers['set-cookie']).toBeUndefined();
    coreReady = true;
    expect((await get('/portal-ready')).statusCode).toBe(204);
    const waiting = await get('/auth/login?idp_hint=feishu&returnTo=%2Fwork');
    expect(waiting.statusCode).toBe(503);
    expect(waiting.body).toContain('data-maintenance');
    expect(waiting.body).toContain('/maintenance.js');
    expect((await get('/portal-ready?login=1')).statusCode).toBe(503);
    expect(waiting.headers['set-cookie']).toBeUndefined();
    const timedOut = await get('/auth/login?retry=30&returnTo=//example.org');
    expect(timedOut.headers.refresh).toBeUndefined();
    expect(timedOut.body).not.toContain('example.org');
    ready = true;
    expect((await get('/portal-ready?login=1')).statusCode).toBe(204);
    expect((await get('/')).headers.location).toBe('/auth/login?returnTo=%2F');
    expect((await get('/auth/session')).statusCode).toBe(401);
    expect((await get('/api/private')).statusCode).toBe(401);
    async function start(path: string) {
      const login = await get('/auth/login?idp_hint=feishu&returnTo=' + encodeURIComponent(path));
      authorization = new URL(login.headers.location!).searchParams;
      expect(authorization.get('kc_idp_hint')).toBe('feishu');
      expect(authorization.get('code_challenge_method')).toBe('S256');
      expect(login.headers['set-cookie']).toMatch(/HttpOnly; SameSite=Lax/);
      const cookie = login.headers['set-cookie']!.toString().split(';')[0]!;
      return (code: string, state = authorization.get('state')) =>
        get('/auth/callback?code=' + code + '&state=' + String(state), cookie);
    }
    const attempt = await start('/work');
    expect((await attempt('ok', 'fake')).statusCode).toBe(400);
    expect(requests).toBe(0);
    for (const invalidCode of ['bad', 'nonce', 'aud', 'issuer'])
      expect((await (await start('/'))(invalidCode)).statusCode).toBe(401);
    for (const path of ['//evil.example', '/a/..//example.org', '/\\outside', '/%2Foutside', '/works?q=1']) {
      const callback = await start(path);
      const login = await callback('ok');
      expect(login.headers.location).toBe(path.startsWith('/works') ? path : '/');
      expect((await callback('ok')).statusCode).toBe(400);
      const session = login.cookies.find((c) => c.name === 'fasrun_session')!;
      const cookie = session.name + '=' + session.value;
      expect(session.httpOnly).toBe(true);
      expect((await get('/', cookie)).body).toContain('fasrun-auth');
      const result = await get('/auth/session', cookie);
      expect(Number(result.headers['x-fasrun-session-ttl-ms'])).toBeGreaterThan(0);
      expect(result.json()).toMatchObject({
        apiBacked: true,
        orgName: '灵控智能',
        roles: ['viewer'],
        permissions: ['work.view'],
        provider: 'feishu',
        user: { name: '陈月' },
      });
      expect(result.body).not.toContain(token);
      expect(result.body).not.toContain('never-forward');
      expect(
        (
          await host.server.inject({
            url: '/api/test',
            headers: { cookie, authorization: 'Bearer forged', 'x-fasrun-team-id': 'fake', 'x-fasrun-org-id': 'fake' },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await host.server.inject({
            url: '/auth/logout',
            method: 'POST',
            headers: { cookie, origin: 'https://evil.example' },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await host.server.inject({
            url: '/auth/scope',
            method: 'POST',
            headers: { cookie },
            payload: { orgId: 'org-a', teamId: 'team-forbidden' },
          })
        ).statusCode,
      ).toBe(403);
      const switchTo = (teamId: string | null) =>
        host.server.inject({
          url: '/auth/scope',
          method: 'POST',
          headers: { cookie },
          payload: { orgId: 'org-a', teamId },
        });
      expect((await switchTo(null)).statusCode).toBe(204);
      expect((await get('/auth/session', cookie)).json()).toMatchObject({
        teamId: null,
        teamName: null,
        scopes: { currentTeamId: null },
      });
      expect(paths).toContain('/api/identity/v1/me/permissions');
      expect((await switchTo('team-a')).statusCode).toBe(204);
      expect((await get('/auth/session', cookie)).json()).toMatchObject({ teamId: 'team-a', teamName: '核心研发组' });
      const prior = logoutCalls;
      confirmLogout = path !== '/works?q=1';
      const logout = await host.server.inject({ url: '/auth/logout', method: 'POST', headers: { cookie } });
      expect(logoutCalls).toBe(prior + 1);
      expect(logout.body).not.toContain(idToken);
      expect(logout.body).not.toContain('evil.example');
      const url = logout.json<{ logoutUrl: string }>().logoutUrl;
      if (confirmLogout) expect(url).toBe('http://127.0.0.1:7013/auth/login');
      else expect(url).toContain('/logout?client_id=fasrun-web&post_logout_redirect_uri=');
      expect((await get('/auth/session', cookie)).statusCode).toBe(401);
      expect(paths.at(-1)).toBe('/api/identity/v1/me/logout');
    }
    expect(paths.some((p) => /tokens|clients/.test(p))).toBe(false);
  } finally {
    await host.stop();
    stub.close();
    rmSync(root, { recursive: true, force: true });
  }
});
