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

it('uses the Linear watermark, filters old Bitable rows and blocks writes when Linear has changed', async () => {
  const server = Fastify();
  const since = '2026-01-01T00:00:00.000Z';
  const remote = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: { organization: { urlKey: 'acme' } } }))
    .mockResolvedValueOnce(Response.json({ data: { issues: { nodes: [] } } }))
    .mockResolvedValueOnce(
      Response.json({
        code: 0,
        data: {
          items: [
            { record_id: 'older', fields: { title: '旧记录' }, last_modified_time: Date.parse(since) - 1 },
            { record_id: 'boundary', fields: { title: '边界记录' }, last_modified_time: Date.parse(since) },
          ],
        },
      }),
    )
    .mockResolvedValueOnce(Response.json({ data: { issue: { updatedAt: '2026-02-01T00:00:00Z' } } }));
  registerPluginSync(
    server,
    { linearFetch: remote, feishuBitableFetch: remote },
    vi.fn(),
    () =>
      Promise.resolve({
        token: 'test-only-token',
        allowedDomains: ['open.feishu.cn', 'api.linear.app'],
        integrationId: 'i',
      }),
    pluginTransport,
  );
  const call = (path: string, payload: object) =>
    server.inject({
      method: 'POST',
      url: '/internal/connect/v1/plugins/' + path,
      payload: { orgId: 'org', ...payload },
    });
  try {
    expect((await call('linear/sync', { workspaceKey: 'acme', apiKeyRef: 'key', since })).json()).toMatchObject({
      ok: true,
    });
    const body = remote.mock.calls[1]?.[1]?.body;
    expect(typeof body === 'string' && JSON.parse(body)).toMatchObject({
      query: expect.stringContaining('updatedAt:{gte:$since}') as unknown,
      variables: { since },
    });
    expect(
      (await call('feishu-bitable/pull', { appToken: 'test1', tableId: 'table1', credentialRef: 'key', since })).json(),
    ).toMatchObject({ ok: true, items: [{ recordId: 'boundary' }] });
    expect(
      (
        await call('linear/writeback', {
          apiKeyRef: 'key',
          issueId: 'issue',
          idempotencyKey: 'once',
          commentBody: 'hello',
          expectedExternalUpdatedAt: since,
          conflictPolicy: 'manual_review',
        })
      ).json(),
    ).toMatchObject({ ok: false, conflict: true, reason: 'external_modified_since_sync' });
    expect(remote).toHaveBeenCalledTimes(4);
  } finally {
    await server.close();
  }
});

it('refreshes write versions and marks only actual forced overwrites', async () => {
  const server = Fastify();
  const stamp = (n: number) => new Date(1700000000000 + n * 1000).toISOString();
  const linearIssue = (v: number) =>
    Response.json({
      data: {
        issue: {
          updatedAt: stamp(v),
          state: { type: 'started' },
          team: { states: { nodes: [{ id: 'done', type: 'completed' }] } },
          comments: { nodes: [] },
        },
      },
    });
  const comment = (v: number) =>
    Response.json({ data: { commentCreate: { success: true, comment: { issue: { updatedAt: stamp(v) } } } } });
  const linear = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(linearIssue(0))
    .mockResolvedValueOnce(comment(1))
    .mockResolvedValueOnce(linearIssue(1))
    .mockResolvedValueOnce(comment(2))
    .mockResolvedValueOnce(Response.json({ data: { issueUpdate: { success: true, issue: { updatedAt: stamp(3) } } } }))
    .mockResolvedValueOnce(linearIssue(4))
    .mockResolvedValueOnce(comment(5));
  const table = (data: object) => Response.json({ code: 0, data });
  const record = (n: number) => ({ record_id: 'rec1', last_modified_time: Date.parse(stamp(n)) });
  const feishu = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(table({ items: [] }))
    .mockResolvedValueOnce(table({ record: { record_id: 'rec1' } }))
    .mockResolvedValueOnce(table({ record: record(1) }))
    .mockResolvedValueOnce(table({ items: [record(1)] }))
    .mockResolvedValueOnce(table({ record: record(2) }))
    .mockResolvedValueOnce(table({ items: [record(3)] }))
    .mockResolvedValueOnce(table({ record: record(4) }));
  registerPluginSync(
    server,
    { linearFetch: linear, feishuBitableFetch: feishu },
    vi.fn(),
    () =>
      Promise.resolve({
        token: 'fake-token',
        allowedDomains: ['api.linear.app', 'open.feishu.cn'],
        integrationId: 'i',
      }),
    pluginTransport,
  );
  const send = async (path: string, payload: object) =>
    (
      await server.inject({
        method: 'POST',
        url: '/internal/connect/v1/plugins/' + path,
        payload: { orgId: 'org', ...payload },
      })
    ).json<{ externalUpdatedAt: string; forced: boolean }>();
  try {
    const write = (expectedExternalUpdatedAt: string, closeIssue = false) =>
      send('linear/writeback', {
        expectedExternalUpdatedAt,
        conflictPolicy: 'fasrun_wins',
        issueId: 'i1',
        apiKeyRef: 'key',
        commentBody: 'test',
        closeIssue,
        idempotencyKey: 'one',
      });
    const first = await write(stamp(0));
    expect(first).toMatchObject({ forced: false, externalUpdatedAt: stamp(1) });
    const second = await write(first.externalUpdatedAt, true);
    expect(second).toMatchObject({ forced: false, externalUpdatedAt: stamp(3) });
    expect(await write(second.externalUpdatedAt)).toMatchObject({ forced: true, externalUpdatedAt: stamp(5) });
    const save = (expectedExternalUpdatedAt: string) =>
      send('feishu-bitable/sync-record', {
        appToken: 'table1',
        tableId: 'table2',
        credentialRef: 'key',
        expectedExternalUpdatedAt,
        conflictPolicy: 'fasrun_wins',
        record: { workId: 'w1', workKey: 'W1', title: 'work', teamName: 'team', status: 'active', updatedAt: stamp(1) },
      });
    const created = await save(stamp(0));
    expect(created).toMatchObject({ forced: false, externalUpdatedAt: stamp(1) });
    expect(feishu.mock.calls[2]?.[0]).toContain('/records/rec1?automatic_fields=true');
    const next = await save(created.externalUpdatedAt);
    expect(next).toMatchObject({ forced: false, externalUpdatedAt: stamp(2) });
    expect(await save(next.externalUpdatedAt)).toMatchObject({ forced: true, externalUpdatedAt: stamp(4) });
  } finally {
    await server.close();
  }
});
it('scans past 2000 stale rows without a sort column and stops sorted scans at the watermark', async () => {
  const server = Fastify();
  const since = '2026-01-01T00:00:00.000Z';
  const old = { record_id: 'old', fields: { title: 'old' }, last_modified_time: Date.parse(since) - 1 };
  const recent = { record_id: 'recent', fields: { title: 'recent' }, last_modified_time: Date.parse(since) };
  let page = 0;
  const remote = vi.fn<typeof fetch>().mockImplementation(() => {
    page++;
    const items = page === 42 ? [recent] : page === 43 ? [recent, old] : Array.from({ length: 50 }, () => old);
    return Promise.resolve(Response.json({ code: 0, data: { items, has_more: page !== 42, page_token: 'p' + page } }));
  });
  const resolve = vi.fn(() =>
    Promise.resolve({ token: 'fake-token', allowedDomains: ['open.feishu.cn'], integrationId: 'i' }),
  );
  registerPluginSync(server, { feishuBitableFetch: remote }, vi.fn(), resolve, pluginTransport);
  try {
    for (const timeField of [undefined, '最后更新时间']) {
      const response = await server.inject({
        method: 'POST',
        url: '/internal/connect/v1/plugins/feishu-bitable/pull',
        payload: {
          since,
          orgId: 'org',
          appToken: 'test1',
          tableId: 'table1',
          credentialRef: 'key',
          limit: 50,
          timeField,
        },
      });
      expect(response.json()).toMatchObject({ ok: true, items: [{ recordId: 'recent' }] });
    }
    expect(resolve).toHaveBeenCalledWith('org', 'key', true);
    expect(remote).toHaveBeenCalledTimes(43);
    expect(remote.mock.calls.at(-1)?.[1]?.body).toContain('"desc":true');
  } finally {
    await server.close();
  }
});
