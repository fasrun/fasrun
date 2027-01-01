// FASRUN-PORTAL-WEB static host (SF-1 T007, D-5). The page and `fasrun --version` are covered in T008 (TC-PLATFORM-013).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPortalHost } from './host.js';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const webRoot = (withIndex: boolean) => {
  const dir = mkdtempSync(join(tmpdir(), 'portal-'));
  dirs.push(dir);
  if (withIndex) writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Fasrun 帆驭</title>');
  writeFileSync(join(dir, 'app.js'), 'console.log(1)');
  return dir;
};
const silent = pino({ level: 'silent' });

describe('fasrun-portal-web', () => {
  it('proxies raw SCIM requests under OIDC without cookies, CSRF checks or trusted headers', async () => {
    const host = createPortalHost({
      webRoot: webRoot(true),
      logger: silent,
      coreUrl: 'https://core.test',
      oidc: {
        issuer: 'https://id.test/realms/fasrun',
        portalUrl: 'https://portal.test',
        sessionSecret: 's'.repeat(48),
      },
    });
    const body = '{ "userName" : "a@example.test" }\n';
    const fetcher = vi.spyOn(globalThis, 'fetch');
    try {
      for (const [method, status, content] of [
        ['POST', 201, 'application/scim+json'],
        ['PATCH', 200, 'application/json'],
        ['PUT', 401, 'application/scim+json'],
        ['DELETE', 204, 'application/scim+json'],
      ] as const) {
        const path = '/scim/v2/Users' + (method === 'POST' ? '' : '/m_1') + '?attributes=userName%2Cactive';
        const headers = {
          'content-type': content,
          accept: 'application/scim+json',
          'user-agent': 'IdP',
          'x-request-id': 'r1',
          ...(status === 401 ? {} : { authorization: 'Bearer fas_sat_test' }),
        };
        const responseHeaders = {
          'content-type': 'application/scim+json',
          'cache-control': 'no-store',
          location: '/scim/v2/Users/m_1',
          'www-authenticate': 'Bearer',
        };
        fetcher.mockResolvedValueOnce(
          new Response(status === 204 ? null : body, {
            status,
            headers: { ...responseHeaders, 'set-cookie': 'private=yes', 'x-fasrun-org-id': 'private' },
          }),
        );
        const res = await host.server.inject({
          method,
          url: path,
          headers: {
            ...headers,
            ...(method === 'POST'
              ? {}
              : { origin: 'https://idp.test', 'sec-fetch-site': 'cross-site', cookie: 'session=test' }),
            'x-fasrun-internal-token': 'fake',
            'x-fasrun-team-id': 'fake',
          },
          ...(method === 'DELETE' ? {} : { payload: body }),
        });
        expect(res.statusCode, res.body).toBe(status);
        const [url, init] = fetcher.mock.calls.at(-1)!;
        expect(url).toBe('https://core.test' + path);
        expect(init?.method).toBe(method);
        expect(Object.fromEntries(new Headers(init?.headers))).toEqual(headers);
        if (method !== 'DELETE') expect(new TextDecoder().decode(init?.body as Uint8Array)).toBe(body);
        expect(res.body).toBe(status === 204 ? '' : body);
        if (status !== 204) expect(res.headers).toMatchObject(responseHeaders);
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers['x-fasrun-org-id']).toBeUndefined();
      }
    } finally {
      fetcher.mockRestore();
      await host.stop();
    }
  });
  it('returns a SCIM error when no Core URL is configured', async () => {
    const host = createPortalHost({ env: {}, logger: silent, webRoot: webRoot(true) });
    try {
      const res = await host.server.inject({ url: '/scim/v2/Users' });
      expect(res.statusCode).toBe(503);
      expect(res.headers['content-type']).toContain('application/scim+json');
      expect(res.json()).toMatchObject({ schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'], status: '503' });
    } finally {
      await host.stop();
    }
  });

  it('serves the page, its assets and the health endpoints', async () => {
    const host = createPortalHost({ webRoot: webRoot(true), logger: silent });
    const page = await host.server.inject({ method: 'GET', url: '/' });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
    expect(page.headers['content-security-policy']).toContain("connect-src 'self'");
    expect(page.body).toContain('Fasrun 帆驭');
    expect((await host.server.inject({ method: 'GET', url: '/app.js' })).headers['content-type']).toContain(
      'javascript',
    );
    expect((await host.server.inject({ method: 'GET', url: '/work/SF-1051' })).body).toContain('Fasrun 帆驭');
    for (const prefix of ['/admin/', '/admin/team/']) {
      for (const [page, destination] of [
        ['dispatch?team=T1', '/works?tab=queue&team=T1'],
        ['traces?team=T1&work=W1&trace=TR1', '/works?tab=traces&team=T1&work=W1&trace=TR1'],
        ['nodes?team=T1', '/machines?team=T1'],
      ] as const) {
        const response = await host.server.inject({ url: prefix + page });
        expect(response.statusCode).toBe(302);
        expect(response.headers.location).toBe(destination);
        expect((await host.server.inject({ url: destination })).statusCode).toBe(200);
      }
    }
    expect((await host.server.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
    expect((await host.server.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(200);
    await host.stop();
  });

  it('listens on 127.0.0.1 unless FASRUN_PORTAL_HOST is set', async () => {
    const local = createPortalHost({ env: {}, webRoot: webRoot(true), logger: silent });
    const open = createPortalHost({ env: { FASRUN_PORTAL_HOST: '0.0.0.0' }, webRoot: webRoot(true), logger: silent });
    expect([local.hostname, open.hostname]).toEqual(['127.0.0.1', '0.0.0.0']);
    await Promise.all([local.stop(), open.stop()]);
  });

  it('is not ready without a page and never serves files outside its directory', async () => {
    const host = createPortalHost({ webRoot: webRoot(false), logger: silent });
    expect((await host.server.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(503);
    expect((await host.server.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
    expect((await host.server.inject({ method: 'GET', url: '/%2e%2e/%2e%2e/etc/passwd' })).statusCode).toBe(404);
    await host.stop();
  });

  it('TC-PLG-008 emits CSP allowlisting only declared frontend plugin origins and blocking undeclared origins', async () => {
    const host = createPortalHost({
      webRoot: webRoot(true),
      logger: silent,
      plugins: [
        {
          id: 'third-party.metrics',
          displayName: 'Metrics Panel',
          version: '1.0.0',
          externalOrigins: ['https://metrics.partner.example'],
          extensions: [],
        },
      ],
    });
    const res = await host.server.inject({ method: 'GET', url: '/specimen' });
    expect(res.statusCode).toBe(200);
    const csp = String(res.headers['content-security-policy'] ?? '');
    expect(csp).toContain('https://metrics.partner.example');
    expect(csp).not.toContain('https://undeclared.evil.example');
    await host.stop();
  });

  it('decodes one-click unsubscribe forms and handles gateway outages', async () => {
    const host = createPortalHost({
      env: {},
      webRoot: webRoot(true),
      logger: silent,
      coreUrl: 'http://127.0.0.1:8080',
    });
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockRejectedValueOnce(new Error('unavailable'));
    const send = (payload: string) =>
      host.server.inject({
        method: 'POST',
        url: '/api/entry/v1/mail/unsubscribe?token=signature',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload,
      });
    try {
      expect((await send('List-Unsubscribe=none')).statusCode).toBe(400);
      expect((await send('List-Unsubscribe=One%2DClick\r\n')).statusCode).toBe(200);
      expect((await send('List-Unsubscribe=One-Click')).statusCode).toBe(502);
    } finally {
      fetch.mockRestore();
      await host.stop();
    }
  });
  it('redirects verified mail links only to allowed Portal destinations', async () => {
    const host = createPortalHost({
      env: {},
      webRoot: webRoot(true),
      logger: silent,
      coreUrl: 'http://127.0.0.1:8080',
    });
    const verify = vi.spyOn(globalThis, 'fetch');
    try {
      for (const [path, status] of [
        ['/admin/mail', 302],
        ['/admin/budgets', 302],
        ['/admin/team/budgets', 302],
        ['/admin/platform/settings', 302],
        ['/todos?todo=tod_01JABC', 302],
        ['/machines?node=NOD-001', 302],
        ['/?profile=notifications', 302],
        ['/?profile=roles', 302],
        ['/?welcome=org_012abc', 302],
        ['/?welcome=org_012abc&redirect=//other.example', 400],
        ['//other.example', 400],
        ['/todos?todo=wrong', 400],
        ['/admin/mail?redirect=//other.example', 400],
        ['/admin/mail/other', 400],
      ] as const) {
        verify.mockResolvedValueOnce(Response.json({ path }));
        const res = await host.server.inject({ method: 'GET', url: '/api/entry/v1/mail/open?token=signed' });
        expect(res.statusCode, path).toBe(status);
        expect(res.headers.location).toBe(status === 302 ? path : undefined);
        if (status === 302) expect(res.headers['referrer-policy']).toBe('no-referrer');
      }
    } finally {
      verify.mockRestore();
      await host.stop();
    }
  });
  it('refuses an unauthenticated production Core proxy', () => {
    expect(() => createPortalHost({ coreUrl: 'http://127.0.0.1:8080', env: { NODE_ENV: 'production' } })).toThrow(
      /requires Portal authentication/,
    );
  });
  it('returns 503 Problem Details on /api/* when FASRUN_PORTAL_CORE_URL is not configured', async () => {
    const host = createPortalHost({ env: {}, webRoot: webRoot(true), logger: silent });
    const res = await host.server.inject({ method: 'GET', url: '/api/entry/v1/todos' });
    expect(res.statusCode).toBe(503);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({ status: 503 });
    await host.stop();
  });

  it('proxies /api/* JSON and SSE event streams to FASRUN_PORTAL_CORE_URL without buffering', async () => {
    const { createServer } = await import('node:http');
    const upstream = createServer((req, res) => {
      if (req.url === '/api/entry/v1/events/stream') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
        });
        res.write('event: execution.log\ndata: {"executionId":"exe_1","message":"stream ok"}\n\n');
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          path: req.url,
          orgHeader: req.headers['x-fasrun-org-id'] ?? null,
        }),
      );
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const addr = upstream.address();
    const upstreamPort = typeof addr === 'object' && addr ? addr.port : 0;

    const host = createPortalHost({
      env: { FASRUN_PORTAL_CORE_URL: `http://127.0.0.1:${upstreamPort}` },
      webRoot: webRoot(true),
      logger: silent,
    });
    const portalAddress = await host.server.listen({ host: '127.0.0.1', port: 0 });
    try {
      const page = await host.server.inject({ method: 'GET', url: '/' });
      expect(page.statusCode).toBe(200);
      expect(page.body).toContain('请配置门户身份认证');
      expect(page.body).not.toContain('<script');
      const jsonRes = await fetch(`${portalAddress}/api/entry/v1/todos?status=pending`, {
        headers: { 'x-fasrun-org-id': 'org_01J0XINGHE0000000000000001' },
      });
      expect(jsonRes.status).toBe(200);
      expect(await jsonRes.json()).toEqual({
        path: '/api/entry/v1/todos?status=pending',
        orgHeader: 'org_01J0XINGHE0000000000000001',
      });

      for (const path of [
        '/api/governance/v1/teams/t/audit/events',
        '/api/governance/v1/domain-events/dead-letters',
        '/api/entry/v1/saved-views?target=works',
        '/api/connect/v1/webhook-inbox/dead-letters',
      ]) {
        const response = await fetch(portalAddress + path);
        expect(await response.json()).toMatchObject({ path });
      }
      const sseRes = await fetch(`${portalAddress}/api/entry/v1/events/stream`);
      expect(sseRes.status).toBe(200);
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
      const sseText = await sseRes.text();
      expect(sseText).toContain('event: execution.log');
      expect(sseText).toContain('stream ok');
    } finally {
      await host.stop();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
  });
});

it('proxies public OAuth discovery without forwarding credentials or query parameters', async () => {
  const host = createPortalHost({ webRoot: webRoot(true), logger: silent, coreUrl: 'http://core/' });
  const data = { device_authorization_endpoint: 'https://auth/device', token_endpoint: 'https://auth/token' };
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(data));
  try {
    const path = '/.well-known/oauth-authorization-server';
    const res = await host.server.inject({
      url: path + '?ignore=1',
      headers: { authorization: 'Bearer ignored', cookie: 'ignored' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(data);
    expect(fetchMock).toHaveBeenCalledWith('http://core' + path, {
      redirect: 'error',
      signal: expect.any(AbortSignal) as unknown,
    });
  } finally {
    fetchMock.mockRestore();
    await host.stop();
  }
});

it('forwards only raw Feishu callbacks and their signature headers through Portal with OIDC', async () => {
  const host = createPortalHost({
    webRoot: webRoot(true),
    logger: silent,
    env: { FASRUN_PORTAL_CONNECT_URL: 'https://connect.test' },
    oidc: { issuer: 'https://id.test/realms/fasrun', portalUrl: 'https://portal.test', sessionSecret: 's'.repeat(48) },
  });
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ challenge: 'ok' }));
  try {
    const url = '/webhooks/feishu/org_123/int_456',
      payload = '{ "encrypt": "test" }\n';
    const headers = {
      'content-type': 'application/json',
      'x-lark-request-nonce': 'n',
      'x-lark-request-timestamp': '123',
      'x-lark-signature': 'sig',
    };
    const res = await host.server.inject({
      method: 'POST',
      url,
      payload,
      headers: { ...headers, cookie: 'session=test', 'x-fasrun-internal-token': 'fake', authorization: 'Bearer fake' },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ challenge: 'ok' });
    const [target, init] = fetcher.mock.calls[0]!;
    expect(target).toEqual(new URL(url, 'https://connect.test'));
    expect(new TextDecoder().decode(init?.body as Uint8Array)).toBe(payload);
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual(headers);
  } finally {
    fetcher.mockRestore();
    await host.server.close();
  }
});

it.each(['x-hub-signature-256', 'sentry-hook-signature'])(
  'forwards raw alert bytes and %s without portal credentials',
  async (header) => {
    const host = createPortalHost({
      webRoot: webRoot(true),
      logger: silent,
      env: { FASRUN_PORTAL_CONNECT_URL: 'https://connect.test' },
      oidc: {
        issuer: 'https://id.test/realms/fasrun',
        portalUrl: 'https://portal.test',
        sessionSecret: 's'.repeat(48),
      },
    });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ ok: false }, { status: 403 }));
    try {
      const url = '/webhooks/alert/org_123/int_456',
        payload = '{ "title": "告警" }\n';
      const headers = { 'content-type': 'application/json', [header]: 'signature' };
      const result = await host.server.inject({
        method: 'POST',
        url,
        payload,
        headers: {
          ...headers,
          cookie: 'session=test',
          authorization: 'Bearer fake',
          'x-fasrun-internal-token': 'fake',
          'x-lark-signature': 'other',
        },
      });
      expect(result.statusCode).toBe(403);
      expect(result.json()).toEqual({ ok: false });
      const [target, init] = fetcher.mock.calls[0]!;
      expect(target).toEqual(new URL(url, 'https://connect.test'));
      expect(init?.method).toBe('POST');
      expect(new TextDecoder().decode(init?.body as Uint8Array)).toBe(payload);
      expect(Object.fromEntries(new Headers(init?.headers))).toEqual(headers);
    } finally {
      fetcher.mockRestore();
      await host.server.close();
    }
  },
);

it.each([
  {
    url: '/webhooks/github?orgId=org_123&integrationId=int_456',
    signed: { 'x-hub-signature-256': 'sha256=sig', 'x-github-event': 'issues', 'x-github-delivery': 'gh' },
  },
  {
    url: '/webhooks/jira/int_456',
    signed: {
      'x-hub-signature-256': 'sha256=sig',
      'x-atlassian-webhook-identifier': 'at',
      'x-jira-event': 'jira:issue_created',
      'x-jira-delivery': 'delivery',
    },
  },
])('preserves signed bytes and only provider headers for $url', async ({ url, signed }) => {
  const host = createPortalHost({
    webRoot: webRoot(true),
    logger: silent,
    env: { FASRUN_PORTAL_CONNECT_URL: 'https://connect.test' },
    oidc: { issuer: 'https://id.test/realms/fasrun', portalUrl: 'https://portal.test', sessionSecret: 's'.repeat(48) },
  });
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ ok: false }, { status: 403 }));
  try {
    const payload = Buffer.from('{ "delivery": "原始字节", "id": 1234567890123456789 }\r\n');
    const res = await host.server.inject({
      method: 'POST',
      url,
      payload,
      headers: {
        ...signed,
        'content-type': 'application/json',
        'sec-fetch-site': 'cross-site',
        origin: 'https://external.test',
        cookie: 'secret',
        'x-fasrun-internal-token': 'secret',
        authorization: 'Bearer secret',
        'x-fasrun-org-id': 'org_fake',
        'sentry-hook-signature': 'invalid',
      },
    });
    expect(res.statusCode).toBe(403);
    const [target, init] = fetcher.mock.calls[0]!;
    expect(target).toEqual(new URL(url, 'https://connect.test'));
    expect(Buffer.from(init?.body as Uint8Array)).toEqual(payload);
    expect(Object.fromEntries(new Headers(init?.headers))).toEqual({ 'content-type': 'application/json', ...signed });
    expect(init?.redirect).toBe('error');
  } finally {
    fetcher.mockRestore();
    await host.server.close();
  }
});

it('rejects ambiguous and malformed callback identities before proxying', async () => {
  const host = createPortalHost({
    webRoot: webRoot(true),
    logger: silent,
    env: { FASRUN_PORTAL_CONNECT_URL: 'https://connect.test' },
  });
  const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));
  try {
    for (const url of [
      '/webhooks/github?orgId=org_a',
      '/webhooks/github?orgId=org_a&orgId=org_b&integrationId=int_123',
      '/webhooks/github?orgId=wrong&integrationId=int_123',
      '/webhooks/jira/int_a%2Fb',
      '/webhooks/alert/org_a/bad',
    ]) {
      const res = await host.server.inject({ method: 'POST', url, payload: {} });
      expect(res.statusCode, url).toBe(400);
    }
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    fetcher.mockRestore();
    await host.server.close();
  }
});
