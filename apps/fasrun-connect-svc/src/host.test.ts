// FASRUN-CONNECT-SVC host (SF-1 T007, D-5).
// TC-PLATFORM-014 — R-platform-004.S5: readiness depends on fasrun-core-svc; no database is configured.
import { createHmac, createCipheriv, createHash, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { encryptSecretEnvelope, parseMasterKeyring } from '@fasrun/plugin-connect-backend';
import { FEISHU_INTERNAL_TOKEN_HEADER, type FeishuSocketFactory } from '@fasrun/plugin-connect-backend-module-feishu';
import Fastify from 'fastify';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConnectHost, type ConnectHost } from './host.js';

const silent = pino({ level: 'silent' });
const hosts: ConnectHost[] = [];
afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop()));
});

describe('fasrun-connect-svc (R-platform-004)', () => {
  it('TC-PLATFORM-014 /readyz follows fasrun-core-svc while /healthz stays up', async () => {
    const core = Fastify();
    core.get('/healthz', (_request, reply) => reply.send({ status: 'ok' }));
    await core.listen({ port: 0, host: '127.0.0.1' });
    const { port } = core.server.address() as AddressInfo;

    const env = { FASRUN_CONNECT_CORE_URL: `http://127.0.0.1:${port}` };
    expect(Object.keys(env).some((key) => key.includes('DATABASE'))).toBe(false);
    const host = createConnectHost({ env, logger: silent });
    hosts.push(host);
    await host.backend.start();
    const server = host.backend.server;

    expect((await server.inject({ method: 'GET', url: '/readyz' })).statusCode).toBe(200);
    await core.close();
    const ready = await server.inject({ method: 'GET', url: '/readyz' });
    expect(ready.statusCode).toBe(503);
    expect(ready.json()).toMatchObject({ status: 'not_ready' });
    expect((await server.inject({ method: 'GET', url: '/healthz' })).statusCode).toBe(200);
  });

  it('listens on 127.0.0.1 unless FASRUN_CONNECT_HOST is set', async () => {
    const local = createConnectHost({ env: { FASRUN_CONNECT_CORE_URL: 'http://127.0.0.1:1' }, logger: silent });
    const open = createConnectHost({
      env: { ...{ FASRUN_CONNECT_CORE_URL: 'http://127.0.0.1:1' }, FASRUN_CONNECT_HOST: '0.0.0.0' },
      logger: silent,
    });
    expect([local.hostname, open.hostname]).toEqual(['127.0.0.1', '0.0.0.0']);
    await Promise.all([local.stop(), open.stop()]);
  });

  it('warns when missing secrets disable connector routes', () => {
    const logger = pino({ level: 'silent' });
    const warn = vi.spyOn(logger, 'warn');
    hosts.push(createConnectHost({ env: { FASRUN_CONNECT_CORE_URL: 'http://127.0.0.1:7010' }, logger }));
    expect(warn).toHaveBeenCalledWith(
      { missing: ['FASRUN_CONNECT_INTERNAL_TOKEN', 'FASRUN_CONNECT_MASTER_KEY'] },
      expect.any(String),
    );
  });
  it('logs the GitHub failure with the host request ID and no credentials or upstream body', async () => {
    const logger = pino({ level: 'silent' });
    const warn = vi.spyOn(logger, 'warn');
    const host = createConnectHost({
      env: {
        FASRUN_CONNECT_CORE_URL: 'http://127.0.0.1:1',
        FASRUN_CONNECT_INTERNAL_TOKEN: 'internal-test-only',
        FASRUN_CONNECT_MASTER_KEY: 'v1:' + randomBytes(32).toString('base64'),
      },
      logger,
      githubFetch: vi.fn<typeof fetch>().mockResolvedValue(new Response('private upstream body', { status: 500 })),
    });
    hosts.push(host);
    await host.backend.start();
    const response = await host.backend.server.inject({
      method: 'POST',
      url: '/internal/connect/v1/github',
      headers: { 'x-fasrun-internal-token': 'internal-test-only', 'x-request-id': 'github-probe-17' },
      payload: {
        orgId: 'org',
        actorId: 'actor',
        action: 'register',
        payload: { repo: 'acme/app', token: 'ghp_private', testOnly: true },
      },
    });
    expect(response.statusCode).toBe(503);
    expect(warn).toHaveBeenCalledWith(
      { reqId: 'github-probe-17', action: 'register', repo: 'acme/app', message: 'GitHub HTTP 500' },
      'GitHub gateway request failed',
    );
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(
      /ghp_|internal-test-only|private upstream|https?:|Authorization/i,
    );
  });

  it('requires FASRUN_CONNECT_CORE_URL', () => {
    expect(() => createConnectHost({ env: {}, logger: silent })).toThrow(/FASRUN_CONNECT_CORE_URL/);
  });

  it('reads optional FASRUN_CONNECT_MODEL_GATEWAY_URL without requiring DB config', async () => {
    const host = createConnectHost({
      env: {
        FASRUN_CONNECT_CORE_URL: 'http://127.0.0.1:7010',
        FASRUN_CONNECT_MODEL_GATEWAY_URL: 'http://127.0.0.1:8080',
      },
      logger: silent,
    });
    expect(host.modelGatewayUrl).toBe('http://127.0.0.1:8080');
    await host.stop();
  });

  it('TC-AST-002 wires /internal/connect/v1/feishu/qa-event on connect-svc with zero DB and forwards Q&A to core-svc', async () => {
    const internalToken = `itok_${randomBytes(8).toString('hex')}`;
    const rawMasterKey = `v1:${randomBytes(32).toString('base64')}`;
    const keyring = parseMasterKeyring(rawMasterKey);
    const appSecretEnvelope = encryptSecretEnvelope(keyring, 'app_secret', 'sec_test_feishu');

    // Mock local Feishu Open API server (loopback only)
    const feishuRequests: string[] = [];
    const sentCards: unknown[] = [];
    const mockFeishu = Fastify();
    mockFeishu.post('/open-apis/auth/v3/tenant_access_token/internal', (_req, reply) =>
      reply.send({ code: 0, msg: 'ok', tenant_access_token: 't-mock-token', expire: 7200 }),
    );
    mockFeishu.post('/open-apis/im/v1/messages', (req, reply) => {
      feishuRequests.push(req.url);
      if ((req.body as { receive_id: string }).receive_id === 'ou_error')
        return reply.code(400).send({ code: 230001, msg: 'sensitive upstream text' });
      sentCards.push(req.body);
      return reply.send({ code: 0, msg: 'ok', data: { message_id: 'om_reply_card_01' } });
    });
    mockFeishu.get('/open-apis/im/v1/chats/oc_group_1/members', () => ({
      code: 0,
      data: { items: [{ member_id: 'ou_admin' }, { member_id: 'ou_member' }], has_more: false },
    }));
    await mockFeishu.listen({ port: 0, host: '127.0.0.1' });
    const feishuPort = (mockFeishu.server.address() as AddressInfo).port;
    const feishuBaseUrl = `http://127.0.0.1:${String(feishuPort)}`;

    // Mock core-svc internal endpoints (no DB on connect-svc!)
    const coreQaCalls: unknown[] = [];
    const mockCore = Fastify();
    mockCore.get('/healthz', (_req, reply) => reply.send({ status: 'ok' }));
    mockCore.get('/internal/connect/v1/integrations/int_feishu_1', (_req, reply) =>
      reply.send({
        id: 'int_feishu_1',
        orgId: 'org_test_1',
        provider: 'feishu',
        name: 'Feishu QA',
        scope: ['oc_group_1'],
        config: { appId: 'cli_test_app', apiBaseUrl: feishuBaseUrl },
        disabledAt: null,
        healthStatus: 'healthy',
        keyFingerprint: 'fp',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: 'usr_1',
        version: 1,
      }),
    );
    mockCore.get('/internal/connect/v1/integrations/int_feishu_1/envelopes', (_req, reply) =>
      reply.send({
        envelopes: [
          ...(['verification_token', 'encrypt_key'] as const).map((kind) => ({
            id: kind,
            orgId: 'org_test_1',
            integrationId: 'int_feishu_1',
            ...encryptSecretEnvelope(keyring, kind, kind === 'encrypt_key' ? 'test-key' : 'verify'),
          })),
          {
            id: 'sec_1',
            orgId: 'org_test_1',
            integrationId: 'int_feishu_1',
            ...appSecretEnvelope,
          },
        ],
      }),
    );
    mockCore.get('/internal/entry/v1/assistant/feishu-member', (req, reply) => {
      const q = req.query as { openId?: string };
      if (q.openId === 'ou_admin') return reply.send({ memberId: 'mem_admin', displayName: '王管理' });
      if (q.openId === 'ou_member') return reply.send({ memberId: 'mem_regular', displayName: '张普通' });
      return reply.status(404).send({ error: 'not linked' });
    });
    mockCore.post('/internal/entry/v1/assistant/feishu-qa', (req, reply) => {
      coreQaCalls.push(req.body);
      return reply.send({
        chatType: 'group',
        chatId: 'oc_group_1',
        answer: '仅展示群内成员交集可见工作：订单重构',
        sources: [{ label: '订单重构', url: 'https://workbench.fasrun.local/workbench/works/wrk_1' }],
        writeOperationRefused: false,
        filteredByGroupIntersection: true,
        participantCount: 2,
        redactedItemCount: 1,
        visibleItemIds: ['wrk_1'],
      });
    });
    const seen = new Set<string>();
    const actions: unknown[] = [];
    mockCore.get('/internal/connect/v1/integrations/disabled', (_req, reply) =>
      reply.code(403).send({ error: '组织已停用' }),
    );
    mockCore.post('/internal/connect/v1/inbox/release-feishu', (req) => {
      expect(req.headers[FEISHU_INTERNAL_TOKEN_HEADER]).toBe(internalToken);
      seen.delete((req.body as { inboxId: string }).inboxId);
      return { ok: true };
    });
    mockCore.post('/internal/connect/v1/inbox', (req) => {
      const id = (req.body as { deliveryId: string }).deliveryId;
      const duplicate = seen.has(id);
      seen.add(id);
      return { duplicate, inserted: !duplicate, inboxId: id };
    });
    let unavailable = false;
    mockCore.post('/internal/entry/v1/feishu/card-action', (req, reply) => {
      if (unavailable) return reply.code(503).send({});
      expect(req.headers[FEISHU_INTERNAL_TOKEN_HEADER]).toBe(internalToken);
      actions.push(req.body);
      return { toast: { type: 'success', content: '已处理' } };
    });
    await mockCore.listen({ port: 0, host: '127.0.0.1' });
    const corePort = (mockCore.server.address() as AddressInfo).port;

    try {
      const host = createConnectHost({
        env: {
          FASRUN_CONNECT_CORE_URL: `http://127.0.0.1:${String(corePort)}`,
          FASRUN_CONNECT_INTERNAL_TOKEN: internalToken,
          FASRUN_CONNECT_MASTER_KEY: rawMasterKey,
        },
        logger: silent,
      });
      hosts.push(host);
      await host.backend.start();

      // Unauthorized token rejected
      const unauth = await host.backend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/feishu/qa-event',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: 'wrong' },
        payload: {},
      });
      expect(unauth.statusCode).toBe(401);

      expect(
        (
          await host.backend.server.inject({
            method: 'POST',
            url: '/internal/connect/v1/feishu/qa-event',
            headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
            payload: { chatType: 'group', chatId: 'ou_admin' },
          })
        ).statusCode,
      ).toBe(400);

      // Valid group @Fasrun Q&A event succeeds and posts strictly read-only card
      const res = await host.backend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/feishu/qa-event',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
        payload: {
          eventId: 'ev_qa_1',
          orgId: 'org_test_1',
          integrationId: 'int_feishu_1',
          chatType: 'group',
          chatId: 'oc_group_1',
          senderOpenId: 'ou_admin',
          participantOpenIds: ['ou_admin', 'ou_member'],
          text: '@Fasrun 查看工作进度',
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        accepted: true,
        status: 'answered',
        messageId: 'om_reply_card_01',
      });
      expect(coreQaCalls).toHaveLength(1);
      expect(coreQaCalls[0]).toMatchObject({
        orgId: 'org_test_1',
        chatType: 'group',
        senderMemberId: 'mem_admin',
        participantMemberIds: ['mem_admin', 'mem_regular'],
        question: '查看工作进度',
      });
      expect(sentCards).toHaveLength(1);
      const webhook = (data: object, tamper: boolean | 'unsigned' | 'expired' = false) => {
        const key = 'test-key';
        const iv = randomBytes(16);
        const cipher = createCipheriv('aes-256-cbc', createHash('sha256').update(key).digest(), iv);
        const encrypt = Buffer.concat([iv, cipher.update(JSON.stringify(data)), cipher.final()]).toString('base64');
        const payload = JSON.stringify({ encrypt }, null, 2);
        const timestamp = String(Math.floor(Date.now() / 1000) - (tamper === 'expired' ? 301 : 0));
        const signature = createHash('sha256')
          .update(timestamp + 'nonce' + key + payload)
          .digest('hex');
        return host.backend.server.inject({
          method: 'POST',
          url: '/webhooks/feishu/org_test_1/int_feishu_1',
          payload,
          headers: {
            'content-type': 'application/json',
            ...(tamper === 'unsigned'
              ? {}
              : {
                  'x-lark-request-timestamp': timestamp,
                  'x-lark-request-nonce': 'nonce',
                  'x-lark-signature': tamper === true ? 'bad' : signature,
                }),
          },
        });
      };
      const challenge = { type: 'url_verification', challenge: 'value', token: 'verify' };
      expect((await webhook(challenge, 'unsigned')).json()).toEqual({ challenge: 'value' });
      expect((await webhook({ ...challenge, token: '' }, 'unsigned')).statusCode).toBe(401);
      expect(
        (
          await host.backend.server.inject({
            method: 'POST',
            url: '/webhooks/feishu/org_test_1/disabled',
            payload: challenge,
          })
        ).statusCode,
      ).toBe(401);
      expect((await webhook(challenge, true)).statusCode).toBe(401);
      expect((await webhook({ ...challenge, token: 'wrong' })).statusCode).toBe(401);
      expect((await webhook(challenge)).json()).toEqual({ challenge: 'value' });
      const event = {
        header: { app_id: 'cli_test_app', event_type: 'card.action.trigger', event_id: 'event1', token: 'verify' },
        event: {
          operator: { open_id: 'ou_admin' },
          context: { open_message_id: 'om_1' },
          action: { value: { todoId: 'todo_1' } },
        },
      };
      expect((await webhook(event, 'expired')).statusCode).toBe(401);
      expect((await webhook(event, 'unsigned')).statusCode).toBe(401);
      expect(
        (await webhook({ ...event, header: { ...event.header, event_type: 'im.message.receive_v1' } }, 'unsigned'))
          .statusCode,
      ).toBe(401);
      for (const app_id of [undefined, 'other'])
        expect((await webhook({ ...event, header: { ...event.header, app_id } })).statusCode).toBe(401);
      unavailable = true;
      expect((await webhook(event)).statusCode).toBe(503);
      expect(seen.has('event1')).toBe(false);
      unavailable = false;
      expect((await webhook(event)).json()).toMatchObject({ toast: { type: 'success' } });
      await webhook(event);
      expect(actions).toEqual([
        expect.objectContaining({ openId: 'ou_admin', messageId: 'om_1', value: { todoId: 'todo_1' } }),
      ]);
      await webhook({
        header: { app_id: 'cli_test_app', event_type: 'im.message.receive_v1', event_id: 'event2', token: 'verify' },
        event: {
          sender: { sender_id: { open_id: 'ou_admin' } },
          message: {
            message_type: 'text',
            content: JSON.stringify({ text: '@Fasrun 工作情况' }),
            chat_type: 'group',
            chat_id: 'oc_group_1',
          },
        },
      });
      expect(coreQaCalls[1]).toMatchObject({ participantMemberIds: ['mem_admin', 'mem_regular'] });
      const sendCard = (receiveId: string) =>
        host.backend.server.inject({
          method: 'POST',
          url: '/internal/connect/v1/feishu/send-card',
          headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
          payload: {
            orgId: 'org_test_1',
            integrationId: 'int_feishu_1',
            receiveIdType: 'open_id',
            receiveId,
            card: {
              header: { title: '通知', template: 'blue' },
              body: { summary: '消息', actions: [] },
              metadata: { resolved: false },
            },
          },
        });
      expect((await sendCard('ou_admin')).statusCode).toBe(200);
      const failed = await sendCard('ou_error');
      expect(failed.statusCode).toBe(502);
      expect(failed.json()).toEqual({ upstreamStatus: 400, feishuCode: 230001 });

      expect(feishuRequests.some((url) => url.startsWith('/open-apis/contact/'))).toBe(false);
    } finally {
      await mockCore.close();
      await mockFeishu.close();
    }
  });
});

it('verifies Slack workspace and Lark credentials via Connect without echoing secrets', async () => {
  const rawMasterKey = 'v1:' + randomBytes(32).toString('base64');
  const keyring = parseMasterKeyring(rawMasterKey);
  const internalToken = 'itok_' + randomBytes(24).toString('hex');
  const core = Fastify();
  const orgId = 'org_test';
  const root = '/internal/connect/v1/integrations/:id';
  core.get(root, (req) => {
    const { id } = req.params as { id: string };
    return {
      id,
      orgId,
      provider: id === 'int_jira' ? 'jira' : id === 'int_lark' ? 'feishu' : 'custom',
      config:
        id === 'int_jira'
          ? { siteUrl: 'https://example.atlassian.net', projectKey: 'OPS', accountEmail: 'test@example.com' }
          : id === 'int_lark'
            ? { appId: 'cli_lark', apiBaseUrl: 'https://open.larksuite.com' }
            : { provider: 'slack', workspaceId: 'T123' },
      scope: id === 'int_jira' ? ['OPS'] : [],
      disabledAt: null,
    };
  });
  core.get(root + '/envelopes', (req) => {
    const { id } = req.params as { id: string };
    return {
      envelopes: [
        {
          orgId,
          integrationId: id,
          id: 'sec_1',
          ...encryptSecretEnvelope(keyring, id === 'int_lark' ? 'app_secret' : 'access_token', 'private-test'),
        },
      ],
    };
  });
  const coreUrl = await core.listen({ port: 0, host: '127.0.0.1' });
  const upstream = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ ok: true, team_id: 'T123' }))
    .mockResolvedValueOnce(Response.json({ ok: true, team_id: 'T999' }))
    .mockResolvedValueOnce(Response.json({ code: 0, tenant_access_token: 'test', expire: 7200 }))
    .mockResolvedValueOnce(new Response('private-test', { status: 503 }))
    .mockResolvedValueOnce(new Response('private-test', { status: 503 }))
    .mockResolvedValueOnce(new Response('private-test', { status: 403 }));
  try {
    const host = createConnectHost({
      logger: silent,
      env: {
        FASRUN_CONNECT_CORE_URL: coreUrl,
        FASRUN_CONNECT_INTERNAL_TOKEN: internalToken,
        FASRUN_CONNECT_MASTER_KEY: rawMasterKey,
      },
      collaborationFetch: upstream,
    });
    hosts.push(host);
    await host.backend.start();
    for (const [id, status] of [
      ['int_slack', 200],
      ['int_slack', 422],
      ['int_lark', 200],
      ['int_lark', 503],
      ['int_jira', 503],
      ['int_jira', 422],
    ] as const) {
      const res = await host.backend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/collaboration',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: internalToken },
        payload: { orgId, actorId: 'admin', operation: { action: 'verify', id } },
      });
      expect(res.statusCode, res.body).toBe(status);
      expect(res.body).not.toContain('private-test');
    }
    expect(upstream.mock.calls[0]?.[0]).toBe('https://slack.com/api/auth.test');
    expect(new Headers(upstream.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer private-test');
    expect(upstream.mock.calls[2]?.[0]).toEqual(expect.stringContaining('https://open.larksuite.com/open-apis/auth/'));
  } finally {
    await core.close();
  }
});

it('discovers WebSocket integrations at boot, opens encrypted credentials only on connect and relays v2 card replies', async () => {
  const mockCore = Fastify();
  const token = 'i'.repeat(48);
  const master = Buffer.alloc(32, 18).toString('base64');
  const ref = { orgId: 'org_a', integrationId: 'int_a', version: 3 };
  const resolved = { toast: { type: 'success', content: '已处理' }, card: { type: 'raw', data: { schema: '2.0' } } };
  const factory = vi.fn<FeishuSocketFactory>();
  const start = vi.fn(),
    close = vi.fn(),
    action = vi.fn();
  factory.mockResolvedValue({ start, close, state: () => 'connected' });
  mockCore.get('/internal/entry/v1/feishu/connections', (req) => {
    expect(req.headers[FEISHU_INTERNAL_TOKEN_HEADER]).toBe(token);
    return { items: [ref] };
  });
  mockCore.get('/internal/connect/v1/integrations/int_a', () => ({
    ...ref,
    id: 'int_a',
    provider: 'feishu',
    disabledAt: null,
    config: { appId: 'cli_a', connectionMode: 'websocket' },
    scope: [],
  }));
  mockCore.get('/internal/connect/v1/integrations/int_a/envelopes', () => ({
    envelopes: [encryptSecretEnvelope(parseMasterKeyring(master), 'app_secret', 'test-credential')],
  }));
  mockCore.post('/internal/connect/v1/inbox', () => ({ inserted: true, inboxId: 'in_a' }));
  mockCore.post('/internal/entry/v1/feishu/card-action', (req) => {
    action(req.body);
    return resolved;
  });
  const core = await mockCore.listen({ port: 0, host: '127.0.0.1' });
  const logger = pino({ level: 'silent' });
  const info = vi.spyOn(logger, 'info');
  const host = createConnectHost({
    env: { FASRUN_CONNECT_CORE_URL: core, FASRUN_CONNECT_INTERNAL_TOKEN: token, FASRUN_CONNECT_MASTER_KEY: master },
    logger,
    feishuSocketFactory: factory,
  });
  try {
    await host.backend.start();
    await host.backend.server.ready();
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    const [credentials, dispatch] = factory.mock.calls[0]!;
    expect(credentials.appSecret).toBe('test-credential');
    const status = (value: string) =>
      host.backend.server.inject({
        method: 'POST',
        url: '/internal/connect/v1/feishu/connection-status',
        headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: value },
        payload: ref,
      });
    expect((await status('wrong')).statusCode).toBe(401);
    expect((await status(token)).json()).toEqual({ state: 'connected' });
    expect(
      await dispatch('card.action.trigger', {
        app_id: 'cli_a',
        event_id: 'evt',
        operator: { open_id: 'ou_a' },
        context: { open_message_id: 'om_a' },
        action: { value: { todoId: 'todo_a' } },
      }),
    ).toEqual(resolved);
    expect(info.mock.calls.filter(([, message]) => message === '收到飞书长连接事件')).toEqual([
      [{ eventType: 'card.action.trigger', orgId: ref.orgId, integrationId: ref.integrationId }, '收到飞书长连接事件'],
    ]);
    expect(action).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: 'org_a', integrationId: 'int_a', openId: 'ou_a', messageId: 'om_a' }),
    );
  } finally {
    await host.stop();
    await mockCore.close();
  }
  expect(close).toHaveBeenCalledOnce();
});

it('discovers reconciliation targets on startup and accepts only signed alerts for the bound repository', async () => {
  const core = Fastify(),
    token = 'i'.repeat(48),
    master = Buffer.alloc(32, 19).toString('base64'),
    secret = 'test-alert-secret';
  const discover = vi.fn(),
    submit = vi.fn();
  core.get('/internal/entry/v1/feishu/connections', () => ({ items: [] }));
  core.get('/internal/connect/v1/reconciliation/targets', (req) => {
    discover(req.headers['x-fasrun-internal-token']);
    return { items: [] };
  });
  core.get('/internal/connect/v1/integrations/int_disabled', (_req, reply) =>
    reply.code(403).send({ detail: 'inactive' }),
  );
  core.get('/internal/connect/v1/integrations/int_a', () => ({
    id: 'int_a',
    orgId: 'org_a',
    provider: 'custom',
    scope: ['team/api'],
    config: { provider: 'alert', teamId: 'team', repo: 'team/api' },
    healthStatus: 'healthy',
  }));
  core.get('/internal/connect/v1/integrations/int_a/envelopes', () => ({
    envelopes: [encryptSecretEnvelope(parseMasterKeyring(master), 'webhook_secret', secret)],
  }));
  core.post('/internal/connect/v1/inbox', (req) => {
    submit(req.body);
    return { inserted: true, inboxId: 'ibx_a' };
  });
  const url = await core.listen({ host: '127.0.0.1', port: 0 });
  const host = createConnectHost({
    env: { FASRUN_CONNECT_CORE_URL: url, FASRUN_CONNECT_INTERNAL_TOKEN: token, FASRUN_CONNECT_MASTER_KEY: master },
    logger: silent,
  });
  try {
    await host.backend.start();
    await host.backend.server.ready();
    await vi.waitFor(() => expect(discover).toHaveBeenCalledWith(token));
    const payload = JSON.stringify({
      title: 'error',
      repo: 'other/repo',
      severity: 'high',
      project: 'api',
      culprit: 'gateway',
      fingerprint: 'f1',
    });
    const send = (key: string, id = 'int_a') =>
      host.backend.server.inject({
        url: '/webhooks/alert/org_a/' + id,
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': 'sha256=' + createHmac('sha256', key).update(payload).digest('hex'),
        },
        payload,
      });
    expect((await send(secret, 'int_disabled')).statusCode).toBe(403);
    expect((await send('wrong')).statusCode).toBe(403);
    expect((await send(secret)).statusCode).toBe(200);
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      eventType: 'alert',
      payloadSummary: { repo: 'team/api', severity: 'high', fingerprint: 'f1' },
    });
  } finally {
    await host.stop();
    await core.close();
  }
});
