import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { randomUUID, createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { expect, it, vi } from 'vitest';
import type { PortalAuthSession } from './auth.js';
import { createPortalHost } from './host.js';

it('TC-PRF-003 / TC-UI-011 authenticates a browser using PKCE, scopes the proxy and revokes only its session', async () => {
  const root = mkdtempSync(join(tmpdir(), 'oidc-test-'));
  copyFileSync(new URL('../public/favicon.svg', import.meta.url), join(root, 'favicon.svg'));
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
  let teamOnly = false;
  let orgTitle = 'Home',
    memberName = '远洋';
  const leadTeams = ['team-a', 'team-c', 'team-d'].map((teamId) => ({
    teamId,
    name: teamId,
    slug: teamId,
    roles: teamId === 'team-d' ? ['member'] : ['team_lead'],
  }));
  let preference: string | undefined;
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
        if (body.get('grant_type') === 'refresh_token') {
          if (body.get('refresh_token') === 'rolling') {
            return res.end(
              JSON.stringify({
                access_token: token,
                refresh_token: 'rolling',
                expires_in: 300,
                refresh_expires_in: 360,
              }),
            );
          }
          if (body.get('refresh_token') !== 'never-forward') {
            res.writeHead(400);
            return res.end();
          }
          return res.end(JSON.stringify({ access_token: token, refresh_token: 'server-rotated', expires_in: 600 }));
        }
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
          team_id: preference ? undefined : 'team-a',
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
        return res.end(
          JSON.stringify({
            access_token: token,
            id_token: signed,
            refresh_token: code === 'rolling' ? 'rolling' : 'never-forward',
            expires_in: 110,
            ...(code === 'rolling' ? { refresh_expires_in: 360 } : {}),
          }),
        );
      }
      if (req.url?.endsWith('/openid-connect/logout')) {
        logoutCalls++;
        let data = '';
        for await (const chunk of req) data += String(chunk);
        const params = new URLSearchParams(data);
        if (
          req.method !== 'POST' ||
          req.headers['x-fasrun-expected-org-id'] !== undefined ||
          req.headers['x-fasrun-expected-team-id'] !== undefined ||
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
      if (req.url?.startsWith('/api/identity/v1/invitations/')) {
        expect(req.headers.authorization).toBeUndefined();
        expect(req.headers.cookie).toBeUndefined();
        return res.end(JSON.stringify({ status: 'pending' }));
      }
      if (req.url === '/api/workflow/v1/experiments' || req.url === '/api/orchestration/v1/works') {
        return res.end(
          JSON.stringify({
            org: req.headers['x-fasrun-org-id'],
            team: req.headers['x-fasrun-team-id'],
            surface: req.headers['x-fasrun-surface'],
            selector: req.headers['x-fasrun-workbench-team'],
            authenticated: !!req.headers.authorization && !req.headers.cookie,
          }),
        );
      }
      if (req.url === '/api/surface-probe' || req.url?.startsWith('/api/identity/v1/teams/team-c/logo')) {
        return res.end(JSON.stringify({ org: req.headers['x-fasrun-org-id'], team: req.headers['x-fasrun-team-id'] }));
      }
      if (teamOnly && req.url?.startsWith('/api/identity/v1/me/')) {
        const org = req.headers['x-fasrun-org-id'],
          team = req.headers['x-fasrun-team-id'];
        const teams = org === 'org-b' ? [{ teamId: 'team-b', roles: ['member'] }] : leadTeams;
        const selected = teams.find((t) => t.teamId === team);
        if ((org && !teams.length) || (team && !selected) || org === 'empty') {
          res.writeHead(403);
          return res.end();
        }
        if (req.url.endsWith('/scopes'))
          return res.end(
            JSON.stringify({
              currentOrgId: org ?? 'org-a',
              currentTeamId: team ?? null,
              adminScopes: [
                { orgId: 'org-a', memberId: 'member-a', memberName, orgRoles: [], teams: leadTeams.slice(0, 2) },
                {
                  orgId: 'org-managed',
                  memberSecurity: { idleMinutes: 1 },
                  memberId: 'member-managed',
                  orgRoles: ['org_admin'],
                  teams: [{ teamId: 'team-wide', roles: ['org_admin'] }],
                },
                { orgId: PLATFORM_ORG_ID, memberId: 'platform-member', orgRoles: ['platform_admin'], teams: [] },
              ],
              workbenchScopes: [
                { orgId: 'empty', memberId: 'empty-member', orgRoles: [], teams: [], allTeamsOption: false },
                {
                  orgId: 'org-b',
                  memberId: 'member-b',
                  name: 'Next',
                  memberName: '目标姓名',
                  slug: 'next',
                  orgRoles: [],
                  allTeamsOption: false,
                  teams: [{ teamId: 'team-b', name: 'Dev', roles: ['member'], slug: 'dev' }],
                },
                {
                  orgId: 'org-a',
                  memberId: 'member-a',
                  name: orgTitle,
                  memberName,
                  slug: 'home',
                  orgRoles: [],
                  allTeamsOption: leadTeams.length > 1,
                  teams: leadTeams,
                },
              ],
            }),
          );
        if (req.url.includes('/me/permissions')) {
          expect(new URL(req.url, issuer).searchParams.get('teamId')).toBe(team ?? null);
          return res.end(
            JSON.stringify({
              orgId: org,
              memberId: org === 'org-b' ? 'member-b' : 'member-a',
              effective: {
                roles: selected?.roles ?? [],
                permissions: [
                  { permission: 'work.view', allowed: !!selected },
                  { permission: 'repo.settings', allowed: selected?.roles.includes('team_lead') ?? false },
                  { permission: 'work.create', allowed: team === 'team-d' },
                  { permission: 'member.manage', allowed: false },
                ],
              },
            }),
          );
        }
        return res.end('{}');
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
      if (req.url?.endsWith('/me/preferences'))
        return res.end(JSON.stringify({ preferences: { defaultTeamId: preference } }));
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
    expect(unavailable.body).toContain('href="/favicon.svg"');
    const brand = await get('/favicon.svg');
    expect(brand.statusCode).toBe(200);
    expect(brand.headers['content-type']).toContain('image/svg+xml');
    expect(brand.body).toContain('fill="#2563EB"');
    expect(brand.body).not.toMatch(/<(rect|image|circle)\b/);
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
    const favicon = await get('/favicon.ico');
    expect(favicon.statusCode).toBe(204);
    expect(favicon.headers.location).toBeUndefined();
    const image = await host.server.inject({
      method: 'GET',
      url: '/missing.png',
      headers: { 'sec-fetch-dest': 'image' },
    });
    expect(image.statusCode).toBe(404);
    expect(image.headers.location).toBeUndefined();
    const invitationPage = await get('/invite/accept?token=fixture');
    expect(invitationPage.statusCode).toBe(200);
    expect(invitationPage.headers['referrer-policy']).toBe('no-referrer');
    expect((await get('/api/identity/v1/invitations/preview?token=fixture')).json()).toEqual({ status: 'pending' });
    expect(
      (
        await host.server.inject({
          method: 'POST',
          url: '/api/identity/v1/invitations/accept',
          payload: { token: 'fixture' },
        })
      ).statusCode,
    ).toBe(200);
    expect((await get('/api/identity/v1/invitations')).statusCode).toBe(401);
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
    const openTab = async (path: string) => {
      const login = await get('/auth/login?returnTo=' + encodeURIComponent(path));
      const params = new URL(login.headers.location!).searchParams;
      const pending = login.cookies.find((c) => c.name.startsWith('fasrun_transaction_'))!;
      expect(pending).toMatchObject({ httpOnly: true, path: '/auth' });
      return { params, cookie: pending.name + '=' + pending.value, url: '/auth/callback?state=' + params.get('state') };
    };
    const browser = (url: string, cookie: string) =>
      host.server.inject({ method: 'GET', url, headers: { cookie, accept: 'text/html,application/xhtml+xml' } });
    const machines = await openTab('/machines');
    const works = await openTab('/works?tab=plan');
    const jar = machines.cookie + '; ' + works.cookie;
    const missing = await browser(machines.url + '&code=unused-secret&returnTo=//evil.example', works.cookie);
    expect(missing.statusCode).toBe(400);
    expect(missing.headers['cache-control']).toBe('no-store');
    expect(missing.headers['referrer-policy']).toBe('no-referrer');
    expect(missing.body).toContain('重新登录');
    expect(missing.body).not.toMatch(/unused-secret|evil\.example/);
    expect(requests).toBe(0);
    for (const tab of [machines, works]) {
      authorization = tab.params;
      const result = await browser(tab.url + '&code=ok', jar);
      expect(result.headers.location).toBe(tab === machines ? '/machines' : '/works?tab=plan');
      expect(result.cookies.filter((c) => c.maxAge === 0).map((c) => c.name)).toEqual([tab.cookie.split('=')[0]]);
      expect((await browser(tab.url + '&code=ok', jar)).statusCode).toBe(400);
    }
    expect(requests).toBe(2);
    const canceled = await openTab('/machines');
    const canceledPage = await browser(canceled.url + '&error=access_denied', canceled.cookie);
    expect(canceledPage.statusCode).toBe(400);
    expect(canceledPage.body).toContain('href="/auth/login?returnTo=%2Fmachines"');
    const expired = await openTab('/machines');
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301000);
    try {
      expect((await browser(expired.url + '&code=old', expired.cookie)).statusCode).toBe(400);
    } finally {
      now.mockRestore();
    }
    const pending = await openTab('/machines');
    const pending2 = await openTab('/works');
    await host.server.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: pending.cookie + '; ' + pending2.cookie },
    });
    for (const tab of [pending, pending2])
      expect((await browser(tab.url + '&code=ok', tab.cookie)).statusCode).toBe(400);
    expect(requests).toBe(2);
    for (const value of ['team-a', 'retired-team']) {
      preference = value;
      const login = await (await start('/'))('ok');
      const assigned = login.cookies.find((c) => c.name === 'fasrun_session')!;
      const cookie = assigned.name + '=' + assigned.value;
      expect((await get('/auth/session', cookie)).json()).toMatchObject({
        teamId: value === 'team-a' ? 'team-a' : null,
      });
      const changed = await host.server.inject({
        method: 'POST',
        url: '/auth/scope',
        headers: { cookie },
        payload: { orgId: 'org-a', teamId: null, surface: 'admin' },
      });
      expect(changed.statusCode).toBe(200);
      expect(changed.json()).toMatchObject({
        orgId: 'org-a',
        teamId: null,
        permissions: ['work.view'],
        hasAdminAccess: false,
      });
    }
    preference = undefined;
    teamOnly = true;
    const loginTeamUser = async () => {
      const result = await (await start('/'))('ok');
      const session = result.cookies.find((c) => c.name === 'fasrun_session')!;
      return session.name + '=' + session.value;
    };
    const leadCookie = await loginTeamUser();
    expect((await get('/auth/session', leadCookie)).json()).toMatchObject({ user: { name: '远洋' } });
    const switched = await loginTeamUser();
    expect(
      (
        await host.server.inject({
          url: '/auth/scope',
          method: 'POST',
          headers: { cookie: switched },
          payload: { orgId: 'org-b', teamId: 'team-b' },
        })
      ).statusCode,
    ).toBe(204);
    expect((await get('/auth/session', switched)).json()).toMatchObject({
      user: { memberId: 'member-b', name: '目标姓名' },
    });
    const probe = async (surface: string, orgId: string, team?: string) =>
      host.server.inject({
        method: 'GET',
        url: '/api/surface-probe',
        headers: {
          cookie: leadCookie,
          'x-fasrun-surface': surface,
          'x-fasrun-team-id': 'spoof',
          'x-fasrun-expected-org-id': orgId,
          ...(team ? { 'x-fasrun-admin-team-id': team } : {}),
        },
      });
    for (const url of ['/api/workflow/v1/experiments', '/api/orchestration/v1/works']) {
      const select = (team: string) =>
        host.server.inject({
          method: 'GET',
          url,
          headers: {
            cookie: leadCookie,
            'x-fasrun-surface': 'workbench',
            'x-fasrun-workbench-team': team,
            'x-fasrun-team-id': 'spoof',
          },
        });
      expect((await select('team-a')).json()).toEqual({
        org: 'org-a',
        team: 'team-a',
        surface: 'workbench',
        selector: 'team-a',
        authenticated: true,
      });
      expect((await select('foreign')).statusCode).toBe(403);
    }
    expect((await probe('org-admin', 'org-managed')).json()).toEqual({ org: 'org-managed' });
    expect((await probe('platform-admin', PLATFORM_ORG_ID)).json()).toEqual({ org: PLATFORM_ORG_ID });
    expect((await probe('team-admin', 'org-a', 'team-c')).json()).toEqual({ org: 'org-a', team: 'team-c' });
    expect((await probe('team-admin', 'org-managed', 'team-wide')).json()).toEqual({
      org: 'org-managed',
      team: 'team-wide',
    });
    expect((await probe('team-admin', 'org-managed', 'team-c')).statusCode).toBe(403);
    expect((await probe('team-admin', 'org-a', 'team-d')).statusCode).toBe(403);
    expect((await probe('team-admin', 'org-a')).statusCode).toBe(403);
    expect((await probe('org-admin', 'org-a')).statusCode).toBe(403);
    expect((await probe('workbench', 'org-a')).json()).toEqual({ org: 'org-a', team: 'team-a' });
    expect((await get('/api/identity/v1/teams/team-c/logo?v=3&_expectedOrg=org-a', leadCookie)).json()).toEqual({
      org: 'org-a',
      team: 'team-c',
    });
    const changeTeam = (url: string, teamId: string | null) =>
      host.server.inject({
        url,
        method: 'POST',
        headers: { cookie: leadCookie },
        payload: { orgId: 'org-a', teamId },
      });
    expect((await changeTeam('/auth/scope', null)).statusCode).toBe(204);
    const all = (await get('/auth/session', leadCookie)).json<PortalAuthSession>();
    expect(all).toMatchObject({
      orgId: 'org-a',
      teamId: null,
      roles: ['team_lead', 'member'],
      permissions: ['work.view', 'repo.settings', 'work.create'],
    });
    expect(all.scopes.workbenchScopes.find((o) => o.orgId === 'org-a')?.orgRoles).toEqual([]);
    expect((await changeTeam('/auth/scope', 'team-a')).statusCode).toBe(204);
    memberName = '团队改名';
    leadTeams[0]!.name = 'Team config rename';
    expect(
      (
        await host.server.inject({
          url: '/auth/scopes/refresh',
          payload: { orgId: 'org-a', teamId: 'team-a' },
          method: 'POST',
          headers: {
            cookie: leadCookie,
            'x-fasrun-surface': 'team-admin',
            'x-fasrun-expected-org-id': 'org-a',
            'x-fasrun-admin-team-id': 'team-a',
          },
        })
      ).statusCode,
    ).toBe(200);
    expect((await get('/auth/session', leadCookie)).json()).toMatchObject({
      teamName: 'Team config rename',
      user: { name: '团队改名' },
    });
    memberName = '工作台新姓名';
    orgTitle = 'New Home';
    leadTeams[0]!.name = 'Renamed';
    expect((await changeTeam('/auth/scopes/refresh', 'team-a')).statusCode).toBe(200);
    expect((await get('/auth/session', leadCookie)).json()).toMatchObject({
      orgName: 'New Home',
      user: { name: '工作台新姓名' },
      teamId: 'team-a',
      teamName: 'Renamed',
    });
    leadTeams.shift();
    const removed = await changeTeam('/auth/scopes/refresh', 'team-a');
    expect(removed.statusCode).toBe(200);
    expect(removed.json()).toMatchObject({ reload: true });
    expect((await get('/auth/session', leadCookie)).json()).toMatchObject({
      teamId: 'team-c',
      teamName: 'team-c',
      roles: ['team_lead'],
    });
    // A retired default team must not move a fresh login to a different organization.
    expect((await get('/auth/session', await loginTeamUser())).json()).toMatchObject({
      orgId: 'org-a',
      teamId: 'team-c',
    });
    expect((await changeTeam('/auth/scope', null)).statusCode).toBe(204);
    leadTeams.shift();
    expect((await changeTeam('/auth/scopes/refresh', null)).statusCode).toBe(200);
    expect((await get('/auth/session', leadCookie)).json()).toMatchObject({ teamId: 'team-d', roles: ['member'] });
    const idleClock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    try {
      expect((await get('/auth/session', leadCookie)).statusCode).toBe(200);
      expect(
        (
          await host.server.inject({
            url: '/auth/session',
            headers: { cookie: leadCookie, 'x-fasrun-expected-org-id': 'org-managed' },
          })
        ).statusCode,
      ).toBe(401);
    } finally {
      idleClock.mockRestore();
    }
    // When home is gone, skip organizations that have no roles or teams.
    leadTeams.length = 0;
    expect((await get('/auth/session', await loginTeamUser())).json()).toMatchObject({
      orgId: 'org-b',
      teamId: 'team-b',
    });
    teamOnly = false;
    // A 6-minute rotating refresh token must not cap an active Portal session at 6 minutes.
    const rolling = (await (await start('/'))('rolling')).cookies.find((c) => c.name === 'fasrun_session')!;
    const rollingCookie = rolling.name + '=' + rolling.value;
    expect(rolling.maxAge).toBe(480 * 60);
    const idle = (await (await start('/'))('rolling')).cookies.find((c) => c.name === 'fasrun_session')!;
    const issued = Date.now();
    const time = vi.spyOn(Date, 'now');
    try {
      for (const elapsed of [90, 300, 510]) {
        time.mockReturnValue(issued + elapsed * 1000);
        const renewed = await host.server.inject({
          method: 'POST',
          url: '/auth/refresh',
          headers: { cookie: rollingCookie },
        });
        expect(renewed.statusCode).toBe(200);
        expect(renewed.headers['x-fasrun-session-renewable']).toBe('true');
      }
      expect((await get('/auth/session', idle.name + '=' + idle.value)).statusCode).toBe(401);
      time.mockReturnValue(issued + 481 * 60000);
      expect((await get('/auth/session', rollingCookie)).statusCode).toBe(401);
    } finally {
      time.mockRestore();
    }
    const sleepyLogin = await (await start('/'))('ok');
    const sleepySession = sleepyLogin.cookies.find((c) => c.name === 'fasrun_session')!;
    const sleepyCookie = sleepySession.name + '=' + sleepySession.value;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 320000);
    try {
      const wake = await get('/auth/session', sleepyCookie);
      expect(wake.statusCode).toBe(200);
      expect(Number(wake.headers['x-fasrun-session-ttl-ms'])).toBeGreaterThan(120000);
      for (let i = 0; i < 2; i++)
        expect(
          (await host.server.inject({ method: 'POST', url: '/auth/refresh', headers: { cookie: sleepyCookie } }))
            .statusCode,
        ).toBe(200);
    } finally {
      clock.mockRestore();
    }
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
      const page = (await get('/', cookie)).body;
      expect(page).toContain('fasrun-auth');

      const result = await get('/auth/session', cookie);
      expect(Number(result.headers['x-fasrun-session-ttl-ms'])).toBeGreaterThan(0);
      expect(result.headers['cache-control']).toBe('no-store');
      expect(result.json()).toMatchObject({
        controlPlane: coreUrl,
        apiBacked: true,
        orgName: '灵控智能',
        roles: ['viewer'],
        permissions: ['work.view'],
        provider: 'feishu',
        user: { name: '陈月' },
      });
      for (const [header, value] of [
        ['org-id', 'another-org'],
        ['team-id', 'another-team'],
        ['team-id', ''],
      ] as const) {
        const stale = await host.server.inject({
          method: 'POST',
          url: '/api/stale-write',
          headers: { cookie, ['x-fasrun-expected-' + header]: value },
          payload: {},
        });
        expect(stale.statusCode).toBe(409);
        expect(stale.json()).toMatchObject({ problemCode: 'portal.scope_changed' });
      }
      const oauthCallback = '/api/connect/v1/me/github-oauth/callback?code=sample&state=example';
      expect((await get(oauthCallback)).statusCode).toBe(401);
      const resultOAuth = await get(oauthCallback, cookie);
      expect(resultOAuth.statusCode).toBe(302);
      expect(paths.at(-1)).toBe(oauthCallback);
      expect(resultOAuth.headers.location).toBe('/settings?githubOAuth=connected');
      expect(resultOAuth.headers['referrer-policy']).toBe('no-referrer');
      expect((await get('/api/identity/v1/invitations/preview?token=opaque', cookie)).statusCode).toBe(200);
      const scopeRefresh = await host.server.inject({
        method: 'POST',
        url: '/auth/scopes/refresh',
        headers: { cookie },
        payload: { orgId: 'org-a', teamId: 'team-a' },
      });
      expect(scopeRefresh.json()).toMatchObject({ scopes: { currentTeamId: 'team-a' } });
      const beforeStream = paths.length;
      for (const query of [
        '_expectedOrg=other',
        '_expectedTeam=other',
        '_expectedTeam=',
        '_expectedOrg=org-a&_expectedOrg=other',
      ]) {
        const stale = await host.server.inject({
          url: '/api/stream?' + query,
          headers: { cookie, accept: 'text/event-stream' },
        });
        expect(stale.statusCode).toBe(409);
        expect(stale.json()).toMatchObject({ problemCode: 'portal.scope_changed' });
      }
      expect(paths.slice(beforeStream).filter((url) => url.startsWith('/api/stream'))).toEqual([]);
      await host.server.inject({
        url: '/api/stream?_expectedOrg=org-a&_expectedTeam=team-a&keep=1',
        headers: { cookie, accept: 'text/event-stream' },
      });
      expect(paths.at(-1)).toBe('/api/stream?keep=1');
      expect(paths).not.toContain('/api/stale-write');
      expect(result.body).not.toContain(token);
      const refreshed = await host.server.inject({ method: 'POST', url: '/auth/refresh', headers: { cookie } });
      expect(refreshed.statusCode).toBe(200);
      expect(Number(refreshed.headers['x-fasrun-session-ttl-ms'])).toBeGreaterThan(120000);
      expect(refreshed.body + result.body).not.toContain('server-rotated');
      expect(result.body).not.toContain('never-forward');
      expect(
        (
          await host.server.inject({
            url: '/api/test',
            headers: {
              cookie,
              'x-fasrun-expected-org-id': 'org-a',
              'x-fasrun-expected-team-id': 'team-a',
              authorization: 'Bearer forged',
              'x-fasrun-team-id': 'fake',
              'x-fasrun-org-id': 'fake',
            },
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
