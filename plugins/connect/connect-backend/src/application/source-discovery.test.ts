import { randomBytes } from 'node:crypto';
import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import type { ExternalIntegration } from '@fasrun/plugin-connect-common';
import { isTransientProbeFailure } from './probe-failure.js';
import { rotationSchema } from '@fasrun/plugin-connect-common';
import { createPluginSecretResolver } from './plugin-gateway.js';
import { registerGitlabWebhook } from './gitlab-webhook.js';
import { gitlabClient, gitlabAdapter } from './gitlab-client.js';
import { parseMasterKeyring, encryptSecretEnvelope } from './envelope-crypto.js';
import { pluginTransport } from './plugin-gateway.js';
import { discoverIntegration, remoteFields } from './source-discovery.js';
import { withSyncCursor, writeConflict } from './plugin-sync.js';

const orgId = 'org_' + '1'.repeat(26),
  id = 'int_' + '2'.repeat(26);
const item = {
  orgId,
  id,
  provider: 'jira',
  config: { siteUrl: 'https://dev.atlassian.net', accountEmail: 'bot@example.org' },
} as unknown as ExternalIntegration;
it('discovers Jira fields from a pinned tenant and falls back on network failures', async () => {
  const fields = await remoteFields(item, 'mock-api-token', { orgId, id }, pluginTransport, '', (url) =>
    Promise.resolve(
      Response.json(typeof url === 'string' && url.endsWith('status') ? [{ name: 'Review' }] : [{ name: 'Priority' }]),
    ),
  );
  expect(fields).toEqual([
    expect.objectContaining({ enumValues: ['Review'] }),
    expect.objectContaining({ name: 'Priority' }),
  ]);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(fields))
      .mockResolvedValueOnce(new Response(null, { status: 503 })),
  );
  try {
    const opts = { url: 'https://gateway.internal', internalToken: 'test' };
    expect(await discoverIntegration(opts, item)).toMatchObject({ fallback: false, fields });
    expect(await discoverIntegration(opts, item)).toMatchObject({
      fallback: true,
      transient: true,
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
it.each(['linear', 'bitable'])(
  'advances %s only after processing and retains the last successful cursor on errors',
  async (key) => {
    const previous = '2025-01-01T00:00:00.000Z';
    const save = vi.fn();
    const store = {
      getReconciliationCursor: () => Promise.resolve({ lastSyncedAt: previous }),
      upsertReconciliationCursor: save,
    } as never;
    await withSyncCursor(store, orgId, id, [key], (since) => {
      expect(since).toBe(previous);
      return Promise.resolve({ ok: true, syncedCount: 3 });
    });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ lastRunStatus: 'ok', lastRunEventsEmitted: 3 }));
    await expect(withSyncCursor(store, orgId, id, [key], () => Promise.reject(Error('failed')))).rejects.toThrow();
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ lastRunStatus: 'failed', lastSyncedAt: new Date(previous) }),
    );
  },
);
it('never overwrites a newer remote version without an explicit policy', () => {
  const expectedExternalUpdatedAt = '2026-01-01T00:00:00Z',
    current = '2026-02-01T00:00:00Z';
  expect(writeConflict({ expectedExternalUpdatedAt }, current)).toMatchObject({
    ok: false,
    conflict: true,
    reason: 'external_modified_since_sync',
  });
  expect(writeConflict({ expectedExternalUpdatedAt, conflictPolicy: 'external_wins' }, current)).toMatchObject({
    skipped: true,
  });
  expect(writeConflict({ expectedExternalUpdatedAt, conflictPolicy: 'fasrun_wins' }, current)).toBeUndefined();
});
it('checks the encrypted GitLab hook token and supplies a stable scoped inbox id on repeat delivery', async () => {
  const app = Fastify(),
    keyring = parseMasterKeyring(randomBytes(32).toString('base64')),
    token = 'gitlab-test-token';
  const secret = { ...encryptSecretEnvelope(keyring, 'webhook_secret', token), orgId, integrationId: id };
  const seen = new Set<string>();
  const submitInbox = vi.fn(({ deliveryId }: { deliveryId: string }) => seen.add(deliveryId));
  registerGitlabWebhook(
    app,
    {
      listIntegrations: () => Promise.resolve([{ ...item, provider: 'gitlab', scope: ['gitlab.com/abc/repo'] }]),
      listEnvelopes: () => Promise.resolve([secret]),
      submitInbox,
    } as never,
    keyring,
  );
  const send = (value: string, repo = 'https://gitlab.com/abc/repo///') =>
    app.inject({
      url: '/webhooks/gitlab/' + orgId,
      method: 'POST',
      headers: { 'x-gitlab-token': value, 'x-gitlab-event-uuid': 'event' },
      payload: {
        object_kind: 'issue',
        project: { web_url: repo },
        object_attributes: { iid: 10, action: 'open' },
      },
    });
  try {
    expect((await send('bad')).statusCode).toBe(401);
    expect((await send(token, 'https://gitlab.com/abc/foreign')).statusCode).toBe(401);
    const url = '/webhooks/gitlab/' + orgId;
    for (const supplied of ['', 'wrong']) {
      expect(
        (
          await app.inject({
            url,
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-gitlab-token': supplied },
            payload: '{',
          })
        ).statusCode,
      ).toBe(401);
    }
    for (const object_kind of ['push', 'note', 'pipeline']) {
      const ignored = await app.inject({
        url,
        method: 'POST',
        headers: { 'x-gitlab-token': token },
        payload: { object_kind },
      });
      expect(ignored.statusCode).toBe(200);
      expect(ignored.json()).toEqual({ ignored: true });
    }
    expect(submitInbox).not.toHaveBeenCalled();
    for (let n = 0; n < 2; n++) expect((await send(token)).statusCode).toBe(200);
    expect(seen.size).toBe(1);
    expect(submitInbox).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(submitInbox.mock.calls)).not.toContain(token);
  } finally {
    await app.close();
  }
});
it('pulls issues and merge requests after the persisted GitLab watermark', async () => {
  const sinceIso = '2026-01-01T00:00:00.000Z';
  const remote = vi
    .fn<typeof fetch>()
    .mockImplementation(() =>
      Promise.resolve(Response.json([{ iid: 1, title: 'test', state: 'opened', updated_at: sinceIso }])),
    );
  const results = await gitlabAdapter('').fetchReconciliationItems!({
    repo: 'gitlab.com/group/repo',
    config: {},
    credential: 'test-gitlab-token',
    sinceIso,
    fetchFn: remote,
  });
  expect(results.map((r) => r.workItem?.kind)).toEqual(['issue', 'pull_request']);
  for (const [url] of remote.mock.calls)
    expect(
      new URL(typeof url === 'string' || url instanceof URL ? url : url.url).searchParams.get('updated_after'),
    ).toBe(sinceIso);
});
it('rejects private GitLab hosts and skips comments already carrying the receipt', async () => {
  expect(() => gitlabClient('127.0.0.1/group/repo', 'secret', '127.0.0.1')).toThrow();
  const mock = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json([{ body: '<!-- fasrun-wb:once -->' }]));
  await gitlabClient('gitlab.com/group/repo', 'secret', '', mock).writeBack('issues', 1, 'once', 'note');
  expect(mock).toHaveBeenCalledTimes(1);
});

it('accepts nullable Bitable properties but not error responses', async () => {
  const fetchFn = vi.fn<typeof fetch>();
  const data = {
    items: [
      { field_name: 'title', property: null },
      { field_name: 'state', property: { options: null } },
    ],
  };
  const discover = () =>
    remoteFields(
      { ...item, provider: 'feishu' },
      'tenant-access',
      { orgId, id, tableId: 'table1', appToken: 'bitable1' },
      pluginTransport,
      '',
      fetchFn,
    );
  fetchFn
    .mockResolvedValueOnce(Response.json({ code: 0, data }))
    .mockResolvedValueOnce(Response.json({ code: 999, data }));
  expect((await discover()).map((f) => f.name)).toEqual(['title', 'state']);
  await expect(discover()).rejects.toThrow();
});
it('classifies abort errors, nested timeouts and rate limiting as transient', () => {
  for (const error of [
    { code: 'ABORT_ERR' },
    new Error('aborted', { cause: new DOMException('timeout', 'TimeoutError') }),
    { status: 429 },
  ])
    expect(isTransientProbeFailure(error)).toBe(true);
  expect(isTransientProbeFailure({ status: 401 })).toBe(false);
});
it.each(['42', '#42', 'issue:42'])('reopens a GitLab issue with key %s', async (issueKey) => {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}));
  const transition = (key: string) =>
    gitlabAdapter('').executeWriteback!({
      config: {},
      credential: 'gitlab-test-token',
      fetchFn,
      idempotencyKey: 'reopen',
      payload: {
        actionKind: 'issue_transition',
        repo: 'gitlab.com/group/project',
        issueKey: key,
        targetStatus: 'open',
      },
    });
  await transition(issueKey);
  expect(fetchFn).toHaveBeenCalledWith(
    expect.stringMatching(/issues\/42$/),
    expect.objectContaining({ method: 'PUT', body: '{"state_event":"reopen"}' }),
  );
  await expect(transition('issue:0')).rejects.toThrow();
  await expect(transition('other42')).rejects.toThrow();
  expect(fetchFn).toHaveBeenCalledTimes(1);
});
it('requires 16 characters when rotating a webhook secret', () => {
  expect(rotationSchema.safeParse({ secretKind: 'webhook_secret', secret: 'a'.repeat(15) }).success).toBe(false);
  expect(rotationSchema.safeParse({ secretKind: 'webhook_secret', secret: 'a'.repeat(16) }).success).toBe(true);
});
it('authorizes read-only Feishu only for read operations', async () => {
  const resolveFeishuAdapter = vi.fn(() =>
    Promise.resolve({ getTenantAccessToken: () => Promise.resolve('tenant-token') }),
  );
  const resolve = createPluginSecretResolver({
    store: {
      getIntegration: () =>
        Promise.resolve({
          ...item,
          provider: 'feishu',
          healthStatus: 'healthy',
          credentials: [{ secretKind: 'app_secret' }],
          config: { appId: 'app', policies: { readOnly: true } },
        }),
    },
    resolveFeishuAdapter,
  } as never);
  expect(await resolve(orgId, 'feishu:' + id)).toBeUndefined();
  expect(await resolve(orgId, 'feishu:' + id, true)).toMatchObject({ token: 'tenant-token' });
  expect(resolveFeishuAdapter).toHaveBeenCalledTimes(1);
});
