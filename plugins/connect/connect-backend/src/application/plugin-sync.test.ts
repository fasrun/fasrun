import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { pluginTransport } from './plugin-gateway.js';
import { registerPluginSync } from './plugin-sync.js';

it('rejects foreign origins, embedded credentials, redirects and oversized plugin responses', async () => {
  const target = 'https://api.linear.app/graphql';
  const fetchFn = vi.fn<typeof fetch>();
  const send = pluginTransport('api.linear.app', fetchFn);
  for (const url of [
    'https://api.linear.app.example/graphql',
    'http://api.linear.app/graphql',
    'https://user:pass@api.linear.app/graphql',
    'https://127.0.0.1/',
  ]) {
    await expect(send(url)).rejects.toThrow();
  }
  expect(fetchFn).not.toHaveBeenCalled();
  fetchFn
    .mockResolvedValueOnce(Response.redirect('https://example.invalid'))
    .mockResolvedValueOnce(new Response(new Uint8Array(1048577)));
  await expect(send(target)).rejects.toThrow();
  await expect(send(target)).rejects.toThrow();
  expect(fetchFn).toHaveBeenCalledWith(target, expect.objectContaining({ redirect: 'error' }));
});

it('rejects an incompatible secret before calling a provider and keeps Linear content bounded and redacted', async () => {
  const server = Fastify();
  const token = 'gateway-token-for-test';
  const fetchFn = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: { organization: { urlKey: 'ACME' }, teams: { nodes: [] } } }))
    .mockResolvedValueOnce(
      Response.json({
        data: {
          issues: {
            nodes: [
              {
                id: 'i1',
                identifier: 'ENG-2',
                title: '<b>' + token + '</b>',
                description: 'x'.repeat(7000),
                state: { type: 'started' },
              },
              { id: 'i2', identifier: 'ENG-1', title: 'closed', state: { type: 'canceled' } },
            ],
          },
        },
      }),
    );
  const verify = vi.fn();
  registerPluginSync(
    server,
    { linearFetch: fetchFn },
    verify,
    (_org, ref) =>
      Promise.resolve({
        token,
        allowedDomains: [ref === 'allowed' ? 'api.linear.app' : 'open.feishu.cn'],
        integrationId: 'i',
      }),
    pluginTransport,
  );
  const sync = (apiKeyRef: string, limit = 20) =>
    server.inject({
      method: 'POST',
      url: '/internal/connect/v1/plugins/linear/sync',
      payload: { orgId: 'org', apiKeyRef, workspaceKey: 'acme', limit },
    });
  try {
    expect((await sync('feishu:app')).statusCode).toBe(422);
    expect((await sync('restricted')).statusCode).toBe(422);
    expect((await sync('allowed', 51)).statusCode).toBe(422);
    expect(fetchFn).not.toHaveBeenCalled();
    const result = await sync('allowed');
    expect(verify).toHaveBeenCalledTimes(4);
    expect(result.body).not.toContain(token);
    expect(result.body).not.toContain('<b>');
    expect(result.json()).toMatchObject({ ok: true, items: [{ identifier: 'ENG-2', description: 'x'.repeat(4000) }] });
  } finally {
    await server.close();
  }
});
