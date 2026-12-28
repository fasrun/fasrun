// FASRUN-CONNECT-SVC host (SF-1 T007, D-5).
// TC-PLATFORM-014 — R-platform-004.S5: readiness depends on fasrun-core-svc; no database is configured.
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { encryptSecretEnvelope, parseMasterKeyring } from '@fasrun/plugin-connect-backend';
import { FEISHU_INTERNAL_TOKEN_HEADER } from '@fasrun/plugin-connect-backend-module-feishu';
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
      sentCards.push(req.body);
      return reply.send({ code: 0, msg: 'ok', data: { message_id: 'om_reply_card_01' } });
    });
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
        scope: ['org'],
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
      expect(feishuRequests.some((url) => url.startsWith('/open-apis/contact/'))).toBe(false);
    } finally {
      await mockCore.close();
      await mockFeishu.close();
    }
  });
});
