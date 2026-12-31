import Fastify from 'fastify';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createServer, type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  createPostgresAuditService,
  createDatabaseService,
  discoverPluginMigrations,
  runMigrations,
  type Backend,
} from '@fasrun/backend-defaults';
import {
  createConnectStoreRepository,
  createConnectInboxRepository,
  encryptSecretEnvelope,
  parseMasterKeyring,
} from '@fasrun/plugin-connect-backend';
import {
  createAuthorizationRepository,
  createAuthzService,
  createRbacRepository,
  createIdentityDirectoryRepository,
} from '@fasrun/plugin-identity-backend';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import { createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import type { ProactiveSources } from '@fasrun/plugin-orchestration-common';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { expect, inject, it } from 'vitest';
import { createCoreHost } from './host.js';

it.each(['feishu', 'github-jira-alert'])('receives only verified team-bound events from %s', async (source) => {
  const feishu = Fastify();
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  let core: Backend | undefined, gateway: Backend | undefined;
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../..', import.meta.url))),
    });
    const directory = createIdentityDirectoryRepository(createDatabaseService(pool, 'identity'));
    const { id: orgId } = await directory.createOrganization({ name: '演示', slug: 'sources', createdBy: 'sys' });
    const { id: teamId } = await directory.createTeam({ orgId, name: '研发', slug: 'dev', createdBy: 'sys' });
    const { id: memberId } = await directory.createMember({
      orgId,
      name: '管理员',
      email: 'admin@sources.test',
      source: 'local',
      createdBy: 'sys',
    });
    await directory.addMemberToTeam({ orgId, teamId, memberId, createdBy: 'sys' });
    const identity = createDatabaseService(pool, 'identity');
    const authz = createAuthzService({
      repository: createRbacRepository(identity),
      authorizationRepository: createAuthorizationRepository(identity),
      audit: createPostgresAuditService(pool),
    });
    await authz.assignRole({
      orgId,
      memberId,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      actorId: 'sys',
      requestId: 'req_org',
    });
    const logger = pino({ level: 'silent' }),
      internal = randomBytes(32).toString('hex'),
      master = 'v1:' + randomBytes(32).toString('base64');
    const socket = createServer();
    await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve));
    const port = (socket.address() as AddressInfo).port;
    await new Promise<void>((resolve) => socket.close(() => resolve()));
    const host = createCoreHost({
      logger,
      listCandidateOrgIds: () => [orgId],
      env: {
        FASRUN_CORE_INTERNAL_TOKEN: internal,
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_CONNECT_URL: 'http://127.0.0.1:' + port,
      },
      auth: {
        authenticate: () =>
          Promise.resolve({ principalId: memberId, memberId, orgId, kind: 'member', roles: ['org_admin'] }),
        authorize: () => Promise.resolve({ allowed: true }),
      },
    });
    core = host.backend;
    await core.start();
    const url = await core.server.listen({ host: '127.0.0.1', port: 0 });
    const moduleUrl = new URL('../../fasrun-connect-svc/src/host.ts', import.meta.url);
    const { createConnectHost } = (await import(moduleUrl.href)) as {
      createConnectHost: (opts: { env: Record<string, string>; logger: typeof logger }) => { backend: Backend };
    };
    const connect = createConnectHost({
      logger,
      env: {
        FASRUN_CONNECT_INTERNAL_TOKEN: internal,
        FASRUN_CONNECT_MASTER_KEY: master,
        FASRUN_CONNECT_CORE_URL: url,
        FASRUN_RECONCILIATION_ENABLED: 'false',
      },
    }).backend;
    gateway = connect;
    await connect.start();
    await connect.server.listen({ host: '127.0.0.1', port });
    const headers = { authorization: 'Bearer admin' };
    const sources = async () => {
      const res = await host.backend.server.inject({
        url: '/api/orchestration/v1/proactive/sources?teamId=' + teamId,
        headers,
      });
      expect(res.statusCode, res.body).toBe(200);
      return res.json<ProactiveSources>();
    };
    expect(await sources()).toMatchObject({
      github: false,
      alert: false,
      jira: false,
      feishu: false,
      details: { jira: { reason: '未配置健康 Jira 连接器' } },
    });
    const repo = 'acme/api',
      secret = randomBytes(24).toString('hex');
    const store = createConnectStoreRepository(createDatabaseService(pool, 'connect'));
    const create = (name: string, provider: 'github' | 'jira', signed: boolean) =>
      store.createIntegrationWithEnvelopes({
        name,
        orgId,
        provider,
        scope: [provider === 'jira' ? 'APP' : repo],
        createdBy: memberId,
        healthStatus: 'healthy',
        config: provider === 'jira' ? { projectKey: 'APP', teamId } : {},
        envelopes: [
          encryptSecretEnvelope(parseMasterKeyring(master), 'access_token', 'test-token'),
          ...(signed ? [encryptSecretEnvelope(parseMasterKeyring(master), 'webhook_secret', secret)] : []),
        ],
      });
    if (source === 'feishu') {
      const root = '/api/orchestration/v1/proactive/';
      const server = core.server;
      const chatId = 'oc_engineering',
        openId = 'ou_dev',
        appId = 'cli_org';
      let members = [{ member_id: openId, tenant_key: 'acme' }];
      feishu.post('/open-apis/auth/v3/tenant_access_token/internal', () => ({
        code: 0,
        tenant_access_token: 'test',
        expire: 3600,
      }));
      feishu.get('/open-apis/im/v1/chats/' + chatId + '/members', () => ({
        code: 0,
        data: { items: members, has_more: false },
      }));
      const apiBaseUrl = await feishu.listen({ host: '127.0.0.1', port: 0 });
      const put = (payload: object) =>
        server.inject({ method: 'PUT', url: root + 'feishu-groups?teamId=' + teamId, headers, payload });
      const mapping = { chatId, chatName: '研发群', teamId, repo, enabled: true };
      expect((await sources()).details?.feishu?.appConnected).toBe(false);
      expect((await put(mapping)).statusCode).toBe(422);
      const app = await store.createIntegrationWithEnvelopes({
        name: '组织飞书',
        orgId,
        provider: 'feishu',
        scope: ['oc_questions'],
        createdBy: memberId,
        healthStatus: 'healthy',
        config: { appId, apiBaseUrl, connectionMode: 'webhook' },
        envelopes: [
          encryptSecretEnvelope(parseMasterKeyring(master), 'app_secret', secret),
          encryptSecretEnvelope(parseMasterKeyring(master), 'encrypt_key', secret),
        ],
      });
      expect(await sources()).toMatchObject({ feishu: false, details: { feishu: { appConnected: true, groups: [] } } });
      const other = await directory.createTeam({ orgId, name: '另一个团队', slug: 'other', createdBy: memberId });
      const otherRepo = 'acme/other';
      for (const [team, repository] of [
        [teamId, repo],
        [other.id, otherRepo],
      ] as const)
        await host.knowledgeService.upsertRepoSetting({
          orgId,
          actorId: memberId,
          requestId: 'repo',
          payload: { repo: repository, teamId: team, autonomyLevel: 'L1' },
        });
      expect((await put({ ...mapping, chatId: 'invalid' })).statusCode).toBe(422);
      expect((await put({ ...mapping, teamId: other.id })).statusCode).toBe(403);
      expect((await put({ ...mapping, repo: otherRepo })).statusCode).toBe(422);
      expect((await put(mapping)).statusCode).toBe(422);
      await directory.upsertExternalAccountLink({
        orgId,
        provider: 'feishu',
        externalUserId: openId,
        memberId,
        status: 'linked',
        createdBy: memberId,
      });
      const save = await put(mapping);
      expect(save.statusCode, save.body).toBe(200);
      expect((await put(mapping)).statusCode).toBe(200);
      expect(await sources()).toMatchObject({ feishu: true, details: { feishu: { groups: [mapping] } } });
      const second = await server.inject({
        method: 'PUT',
        url: root + 'feishu-groups',
        headers,
        payload: { ...mapping, teamId: other.id, repo: otherRepo },
      });
      expect(second.statusCode, second.body).toBe(200);
      const draft = {
        teamId,
        projectId: '*',
        name: '飞书群规则',
        sourceSystem: 'feishu_group',
        matchFields: { eventType: 'feishu_group_message' },
      };
      for (const scopeRefId of [orgId, teamId, other.id]) {
        const policy = await server.inject({
          method: 'PUT',
          url: root + 'policy',
          headers,
          payload: {
            scopeRefId,
            scopeType: scopeRefId === orgId ? 'organization' : 'team',
            mode: 'auto',
            orgAdminConfirmed: true,
            confirmReason: '测试自动接收',
            ...(scopeRefId !== orgId ? { highConfidenceOnly: true } : {}),
          },
        });
        expect(policy.statusCode, policy.body).toBe(200);
        if (scopeRefId !== orgId) {
          const rule = await server.inject({
            method: 'POST',
            url: root + 'rules',
            headers,
            payload: { ...draft, teamId: scopeRefId },
          });
          expect(rule.statusCode, rule.body).toBe(201);
        }
      }
      const send = (id: string, chat = chatId, sender = 'user') => {
        const payload = JSON.stringify({
          header: { app_id: appId, event_id: id, event_type: 'im.message.receive_v1' },
          event: {
            sender: { sender_type: sender, sender_id: { open_id: openId } },
            message: {
              chat_id: chat,
              chat_type: 'group',
              message_type: 'text',
              message_id: 'om_' + id,
              content: JSON.stringify({ text: '主干构建失败\n错误日志' }),
            },
          },
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        return connect.server.inject({
          method: 'POST',
          url: '/webhooks/feishu/' + orgId + '/' + app.id,
          payload,
          headers: {
            'content-type': 'application/json',
            'x-lark-request-timestamp': timestamp,
            'x-lark-request-nonce': 'nonce',
            'x-lark-signature': createHash('sha256')
              .update(timestamp + 'nonce' + secret + payload)
              .digest('hex'),
          },
        });
      };
      const list = async (team = teamId) =>
        (await server.inject({ url: root + 'observations?teamId=' + team, headers })).json<{
          items: { id: string }[];
        }>().items;
      expect(
        (await server.inject({ method: 'POST', url: '/internal/entry/v1/feishu/group-signal', payload: {} }))
          .statusCode,
      ).not.toBe(200);
      expect((await send('unknown', 'oc_other')).statusCode).toBe(200);
      expect((await send('bot', chatId, 'app')).statusCode).toBe(200);
      members.push({ member_id: 'ou_external', tenant_key: 'other' });
      expect((await send('external')).statusCode).toBe(200);
      expect(await list()).toEqual([]);
      members = members.slice(0, 1);
      const received = await send('human');
      expect(received.statusCode, received.body).toBe(200);
      expect((await send('human')).statusCode).toBe(200);
      const rows = await list();
      expect(rows).toMatchObject([
        {
          teamId,
          status: 'pending',
          sourceSystem: 'feishu_group',
          title: '主干构建失败',
          externalEventId: app.id + ':feishu_group:om_human',
          degradedReason: 'feishu_observe_only',
          convertedWorkId: null,
          payload: { fields: { eventType: 'feishu_group_message', chatId, chatName: '研发群', senderOpenId: openId } },
        },
      ]);
      expect(await list(other.id)).toMatchObject([{ teamId: other.id, status: 'pending', repo: otherRepo }]);
      for (const team of [teamId, other.id]) {
        const dry = await server.inject({
          method: 'POST',
          url: root + 'rules/dry-run',
          headers,
          payload: { ...draft, teamId: team },
        });
        expect(dry.json()).toMatchObject({ autoCount: 0, observationCount: 1, matchCount: 1 });
      }
      const works = createOrchestrationRepository(createDatabaseService(pool, 'orchestration'));
      expect(await works.listWorks(orgId)).toHaveLength(0);
      const samples = createConnectInboxRepository(createDatabaseService(pool, 'connect'));
      expect(await samples.proactiveSamples!(orgId, other.id, new Date(0))).toMatchObject([
        { event: { teamId: other.id, repo: otherRepo, sourceSystem: 'feishu_group' } },
      ]);
      const convert = await server.inject({
        method: 'POST',
        url: root + 'observations/' + rows[0]!.id + '/convert',
        headers,
        payload: { workType: 'bug' },
      });
      expect(convert.statusCode, convert.body).toBe(200);
      expect(convert.json()).toMatchObject({ observation: { status: 'converted' }, work: { teamId, repo } });
      expect((await put({ ...mapping, enabled: false })).statusCode).toBe(200);
      expect((await sources()).feishu).toBe(false);
      expect((await put({ teamId, chatId, remove: true })).statusCode).toBe(200);
      expect((await sources()).details?.feishu?.groups).toEqual([]);
      expect((await send('removed')).statusCode).toBe(200);
      expect(await list()).toHaveLength(1);
      expect(await list(other.id)).toHaveLength(2);
      return;
    }
    const unsigned = await create('unsigned', 'github', false);
    const signed = await create('signed', 'github', true);
    await create('jira-token', 'jira', false);
    expect((await sources()).details?.jira?.reason).toBe('未关联当前团队或未绑定团队仓库');
    await host.knowledgeService.upsertRepoSetting({
      orgId,
      actorId: memberId,
      requestId: 'test',
      payload: { repo, teamId, autonomyLevel: 'L1' },
    });
    const knowledge = createKnowledgeRepository(createDatabaseService(pool, 'knowledge'));
    const bind = (integrationId: string) =>
      knowledge.upsertFasfileCache({
        orgId,
        repo,
        branch: 'main',
        commitSha: 'a'.repeat(40),
        rawContent: '',
        parsedSummary: { integrationId },
        sourceUrl: 'https://example.org',
        prReviewUrl: null,
        syncedAt: new Date(),
        createdBy: memberId,
      });
    await bind(unsigned.id);
    expect(await sources()).toMatchObject({
      github: false,
      details: {
        github: {
          hasWebhookSecret: false,
          reason: '已连接仓库，但尚未配置 Webhook 签名密钥，无法接收 GitHub 主动推送事件',
        },
        jira: { reason: '未配置 Webhook 密钥' },
      },
    });
    await bind(signed.id);
    expect(await sources()).toMatchObject({
      github: true,
      details: {
        github: {
          hasWebhookSecret: true,
          webhookUrls: [
            { name: 'signed', repo, url: '/webhooks/github?orgId=' + orgId + '&integrationId=' + signed.id },
          ],
        },
      },
    });
    const jira = await create('jira-signed', 'jira', true);
    const jiraPath = '/webhooks/jira/' + jira.id;
    expect((await sources()).details?.jira).toMatchObject({
      ready: true,
      webhookUrls: [{ name: 'jira-signed', url: jiraPath }],
    });
    const post = (path: string, body: object) => {
      const payload = JSON.stringify(body);
      return connect.server.inject({
        url: path,
        method: 'POST',
        payload,
        headers: {
          'content-type': 'application/json',
          'x-atlassian-webhook-identifier': 'delivery-test',
          'x-hub-signature-256': 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex'),
        },
      });
    };
    const received = await post(jiraPath, {
      webhookEvent: 'jira:issue_created',
      issue: { key: 'APP-1', fields: { project: { key: 'APP' }, summary: 'test' } },
    });
    expect(received.statusCode, received.body).toBe(200);
    const registered = await core.server.inject({
      url: '/api/connect/v1/integrations/alert',
      method: 'POST',
      headers,
      payload: { name: '监控', teamId, repo, project: 'prod', webhookSecret: secret },
    });
    expect(registered.statusCode, registered.body).toBe(201);
    const id = registered.json<{ id: string }>().id,
      path = '/webhooks/alert/' + orgId + '/' + id;
    const ready = await sources();
    expect(ready).toMatchObject({
      alert: true,
      details: { alert: { webhookUrls: [{ name: '监控', repo, url: path }] } },
    });
    expect(JSON.stringify(ready)).not.toContain(secret);
    expect((await post(path, { title: '故障', project: 'other' })).statusCode).toBe(403);
    const accepted = await post(path, { title: '故障', project: 'prod', severity: 'critical' });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const catalog = await core.server.inject({ url: '/api/connect/v1/integrations', headers });
    expect(catalog.json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ id, config: { provider: 'alert', teamId } }),
    );
  } finally {
    await feishu.close();
    await gateway?.stop();
    await core?.stop();
    await pool.end();
    await db.drop();
  }
});
