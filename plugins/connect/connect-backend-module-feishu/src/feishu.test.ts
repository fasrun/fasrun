// Unit tests for Feishu provider adapter, interactive cards, signature verification, and resumable long-connection reconnect (SF-7 T003, D-3, R-connect-007, TC-NTF-001, TC-REL-003).
import Fastify from 'fastify';
import { registerFeishuInternalRoutes, FEISHU_INTERNAL_TOKEN_HEADER } from './internal-routes.js';
import { serializeFeishuOpenPlatformCard } from './feishu-client.js';
import { createHash } from 'node:crypto';
import type { FeishuCardActionEvent } from '@fasrun/plugin-connect-common';
import { createFeishuSimulator, type FeishuSimulator } from '@fasrun/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildFeishuDecisionCard,
  buildFeishuNotificationCard,
  buildResolvedFeishuCard,
  createFeishuConnectAdapter,
  createFeishuLongConnectionClient,
  FEISHU_PROVIDER_ADAPTER,
  verifyFeishuCallbackSignature,
} from './index.js';

const simulators: FeishuSimulator[] = [];

afterEach(async () => {
  await Promise.all(simulators.splice(0).map((s) => s.close().catch(() => undefined)));
});

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`Condition not met within ${String(timeoutMs)} ms`);
}

describe('Feishu connect adapter and resumable long connection (R-connect-007)', () => {
  it('TC-NTF-001 validates config, blocks untrusted raw body fields, sends/updates cards in-place without contact APIs', async () => {
    expect(
      FEISHU_PROVIDER_ADAPTER.validateConfig({
        scope: ['tenant_xinghe'],
        config: { appId: 'cli_xinghe_001', apiBaseUrl: 'http://127.0.0.1:9999' },
        providedSecretKinds: ['app_secret', 'verification_token'],
      }),
    ).toEqual({ valid: true });

    const invalid = FEISHU_PROVIDER_ADAPTER.validateConfig({
      scope: [],
      config: {},
      providedSecretKinds: [],
    });
    expect(invalid.valid).toBe(false);

    // Must reject attempts to embed untrusted ticket body or source code in decision cards.
    expect(() =>
      buildFeishuDecisionCard({
        todoId: 'tod_01',
        workId: 'wrk_01',
        gateId: 'gat_01',
        title: '审批规格 PR',
        blockingReason: '等待需求负责人审批',
        options: [{ id: 'approve', label: '批准', value: 'approve', recommended: true }],
        ...({ ticketBody: 'UNTRUSTED INJECTION PAYLOAD' } as Record<string, unknown>),
      }),
    ).toThrow(/untrusted raw field/i);

    const card = buildFeishuDecisionCard({
      todoId: 'tod_01',
      workId: 'wrk_01',
      gateId: 'gat_01',
      title: '支付对账规格评审',
      blockingReason: '需要确认幂等键冲突时的重试策略',
      recommendation: '推荐方案 A：保留原幂等键并返回 409',
      options: [
        { id: 'opt_a', label: '方案 A（返回 409）', value: 'conflict_409', recommended: true },
        { id: 'opt_b', label: '方案 B（覆盖写入）', value: 'overwrite' },
      ],
      allowFreeTextAnswer: true,
    });
    expect(card.body.actions).toHaveLength(3);
    expect(card.metadata.resolved).toBe(false);

    const notifCard = buildFeishuNotificationCard({
      heading: '工作台变化摘要（合并 2 条）',
      items: [
        { title: 'SF-7 T001', summary: '规格 PR 已创建', severity: 'info' },
        { title: 'SF-7 T002', summary: 'CI 检查失败需关注', severity: 'warning' },
      ],
    });
    expect(notifCard.header.template).toBe('orange');

    // Signature verification
    const rawBody = JSON.stringify({ challenge: 'abc' });
    const encryptKey = 'feishu-encrypt-key-test';
    const sig = createHash('sha256').update(`1700000000nonce123${encryptKey}${rawBody}`).digest('hex');
    expect(
      verifyFeishuCallbackSignature({
        rawBody,
        timestamp: '1700000000',
        nonce: 'nonce123',
        encryptKey,
        signatureHeader: sig,
      }),
    ).toBe(true);
    expect(
      verifyFeishuCallbackSignature({
        rawBody,
        verificationToken: 'vtok_123',
        payloadToken: 'vtok_123',
      }),
    ).toBe(true);
    expect(
      verifyFeishuCallbackSignature({
        rawBody,
        verificationToken: 'vtok_123',
        payloadToken: 'wrong',
      }),
    ).toBe(false);

    // Send, idempotent replay, reply, and in-place update against FeishuSimulator
    const sim = await createFeishuSimulator({
      expectedAppId: 'cli_xinghe_001',
      expectedAppSecret: 'sec_feishu_test_001',
    });
    simulators.push(sim);

    const adapter = createFeishuConnectAdapter({
      apiBaseUrl: sim.baseUrl,
      appId: 'cli_xinghe_001',
      appSecret: 'sec_feishu_test_001',
    });

    const firstSend = await adapter.sendCard({
      receiveIdType: 'open_id',
      receiveId: 'ou_alice_001',
      idempotencyKey: 'idem-card-001',
      card,
    });
    expect(firstSend.deduplicated).toBe(false);
    const serialized = JSON.stringify(sim.getMessage(firstSend.messageId)?.card);
    expect(serialized).toContain('"optionValue":"conflict_409"');
    expect(serialized).toContain('"form_action_type":"submit"');
    expect(serialized).not.toContain('"metadata"');
    const legacy = await fetch(sim.baseUrl + '/open-apis/im/v1/messages?receive_id_type=open_id', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + (await adapter.getTenantAccessToken()),
      },
      body: JSON.stringify({ receive_id: 'ou_test', msg_type: 'interactive', content: JSON.stringify(card) }),
    });
    expect(legacy.status).toBe(400);

    const dupSend = await adapter.sendCard({
      receiveIdType: 'open_id',
      receiveId: 'ou_alice_001',
      idempotencyKey: 'idem-card-001',
      card,
    });
    expect(dupSend.deduplicated).toBe(true);
    expect(dupSend.messageId).toBe(firstSend.messageId);

    const reply = await adapter.replyInThread({ messageId: firstSend.messageId, text: '已记录你的提问' });
    expect(reply.replyId).toMatch(/^om_rep_/);

    const outbound: string[] = [];
    const outcome = await FEISHU_PROVIDER_ADAPTER.executeWriteback!({
      config: { appId: 'cli_xinghe_001' },
      credential: 'sec_feishu_test_001',
      payload: {
        actionKind: 'issue_comment',
        repo: 'team/repo',
        issueNumber: 0,
        issueKey: firstSend.messageId,
        body: 'WRK-1 · 已受理',
      },
      idempotencyKey: 'work:1:created',
      fetchFn: (url, init) => {
        const target = url instanceof Request ? url.url : String(url);
        if (target.endsWith('/reply') && typeof init?.body === 'string') outbound.push(init.body);
        return fetch(target.replace('https://open.feishu.cn', sim.baseUrl), init);
      },
    });
    expect(outcome.externalObjectId).toMatch(/^om_rep_/);
    expect(outbound[0]).toContain('WRK-1');
    expect(outbound[0]).toContain(createHash('sha256').update('work:1:created').digest('hex').slice(0, 32));
    const updated = await adapter.updateCardInPlace({
      messageId: firstSend.messageId,
      actorName: '林晓',
      channel: 'workbench',
      existingCard: card,
    });
    expect(updated.resolvedBanner).toBe('已由 林晓 在 工作台 处理');

    const stored = sim.getMessage(firstSend.messageId);
    expect(stored?.card).toMatchObject({
      schema: '2.0',
      config: { update_multi: true, width_mode: 'fill' },
      header: { template: 'green', title: { tag: 'plain_text' } },
    });
    expect(JSON.stringify(stored?.card)).toContain('已由 林晓 在 工作台 处理');
    expect(JSON.stringify(stored?.card)).not.toContain('"callback"');
    expect(sim.listRecordedRequests().some((r) => r.path.startsWith('/open-apis/contact/'))).toBe(false);
    const builtResolved = buildResolvedFeishuCard(card, { actorName: '周明', channel: 'feishu' });
    expect(builtResolved.resolvedBanner).toBe('已由 周明 在 飞书 处理');
  });

  it('TC-REL-003 automatically reconnects after stream disconnect to recover missed events and blocks duplicate/expired callbacks', async () => {
    const sim = await createFeishuSimulator({
      expectedAppId: 'cli_xinghe_002',
      expectedAppSecret: 'sec_feishu_test_002',
    });
    simulators.push(sim);

    const adapter = createFeishuConnectAdapter({
      apiBaseUrl: sim.baseUrl,
      appId: 'cli_xinghe_002',
      appSecret: 'sec_feishu_test_002',
    });

    const received: FeishuCardActionEvent[] = [];
    const rejected: Array<{ eventId: string; reason: string }> = [];

    const client = createFeishuLongConnectionClient({
      adapter,
      baseReconnectDelayMs: 25,
      maxReconnectDelayMs: 100,
      onCardAction(event) {
        received.push(event);
        return Promise.resolve({ accepted: true, status: 'accepted' });
      },
      onEventRejected(event, reason) {
        rejected.push({ eventId: event.eventId, reason });
      },
    });

    await client.start();
    try {
      await waitFor(() => sim.getActiveStreamCount() === 1);

      // 1. Live event delivered over initial long connection
      sim.emitCardAction({
        eventId: 'fev_live_1',
        messageId: 'om_sim_000001',
        openId: 'ou_alice_001',
        actionType: 'approve',
        todoId: 'tod_1',
        workId: 'wrk_1',
        gateId: 'gat_1',
      });
      await waitFor(() => received.length === 1);

      // 2. Force disconnect long connection, then emit event while offline -> client must reconnect & replay via cursor
      expect(sim.disconnectAllStreams()).toBe(1);
      sim.emitCardAction({
        eventId: 'fev_missed_2',
        messageId: 'om_sim_000002',
        openId: 'ou_alice_001',
        actionType: 'answer',
        todoId: 'tod_2',
        workId: 'wrk_2',
        gateId: 'gat_2',
        answerText: '按方案 A 执行',
      });

      await waitFor(() => received.length === 2);
      expect(received.map((e) => e.eventId)).toEqual(['fev_live_1', 'fev_missed_2']);
      expect(client.getState().reconnectCount).toBeGreaterThanOrEqual(1);
      expect(sim.getConnectionCount()).toBeGreaterThanOrEqual(2);

      // 3. Duplicate eventId is intercepted safely
      const dupOutcome = await client.handleIncomingEvent({
        seq: 3,
        eventId: 'fev_missed_2',
        occurredAt: new Date().toISOString(),
        messageId: 'om_sim_000002',
        openId: 'ou_alice_001',
        actionType: 'answer',
        todoId: 'tod_2',
        workId: 'wrk_2',
        gateId: 'gat_2',
        answerText: '按方案 A 执行',
      });
      expect(dupOutcome).toMatchObject({ accepted: false, status: 'duplicate' });

      // 4. Expired callback outside allowed time window is rejected
      const expiredOutcome = await client.handleIncomingEvent({
        seq: 4,
        eventId: 'fev_expired_4',
        occurredAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
        messageId: 'om_sim_000003',
        openId: 'ou_alice_001',
        actionType: 'approve',
        todoId: 'tod_3',
        workId: 'wrk_3',
        gateId: 'gat_3',
      });
      expect(expiredOutcome).toMatchObject({ accepted: false, status: 'expired' });
      expect(received).toHaveLength(2);
      expect(rejected).toEqual([
        { eventId: 'fev_missed_2', reason: 'duplicate' },
        { eventId: 'fev_expired_4', reason: 'expired' },
      ]);
    } finally {
      await client.stop();
    }
  });
});

it('rejects invalid ids, truncated group membership and mixed tenants across pages', async () => {
  const pages: object[] = [];
  const adapter = createFeishuConnectAdapter({
    apiBaseUrl: 'https://example.test',
    appId: 'test',
    appSecret: 'secret',
    fetchFn: (url) =>
      Promise.resolve(
        (url instanceof Request ? url.url : String(url)).includes('/auth/')
          ? Response.json({ code: 0, tenant_access_token: 't' })
          : Response.json({ code: 0, data: pages.shift() }),
      ),
  });
  const first = { member_id: 'ou_1', tenant_key: 'org' };
  await expect(adapter.listChatMembers!('ou_1')).rejects.toThrow('群 ID');
  pages.push({ items: [first, first], member_total: 2, has_more: false });
  await expect(adapter.listChatMembers!('oc_1')).rejects.toThrow('不完整');
  pages.push(
    { items: [first], member_total: 2, has_more: true, page_token: 'next' },
    { items: [{ member_id: 'ou_2', tenant_key: 'other' }], has_more: false },
  );
  await expect(adapter.listChatMembers!('oc_1')).rejects.toThrow('跨租户');
  pages.push(
    { items: [first], member_total: 2, has_more: true, page_token: 'next' },
    { items: [{ ...first, member_id: 'ou_2' }], has_more: false },
  );
  expect(await adapter.listChatMembers!('oc_1')).toEqual(['ou_1', 'ou_2']);
});

const item = {
  title: '权限变更',
  summary: '管理员已授予角色',
  severity: 'info' as const,
  actionUrl: 'https://portal.test/?profile=roles',
  actionLabel: '查看我的权限',
};
const presentation = {
  subtitle: '灵控智能',
  meta: [
    { label: '工作编号', value: 'WRK-123' },
    { label: '截止时间', value: '2026-12-31 18:00' },
  ],
  footerNote: '灵控智能 · 2026-12-30 15:40',
};
function expectCardV2(card: ReturnType<typeof serializeFeishuOpenPlatformCard>) {
  expect(card).toMatchObject({ schema: '2.0', config: { update_multi: true, width_mode: 'fill' } });
  expect(JSON.stringify(card)).not.toMatch(/"tag":"(action|div)"|"wide_screen_mode"|"url":|"metadata":/);
}
it('renders single notifications with severity, metadata, a single meaningful link and a small footer', () => {
  const single = serializeFeishuOpenPlatformCard(
    buildFeishuNotificationCard({
      ...presentation,
      heading: '你的角色权限已变更',
      items: [item],
    }),
  );
  expectCardV2(single);
  expect(single.header).toMatchObject({
    title: { content: '你的角色权限已变更' },
    subtitle: { tag: 'plain_text', content: '灵控智能' },
    text_tag_list: [{ tag: 'text_tag', color: 'blue', text: { tag: 'plain_text', content: '通知' } }],
  });
  expect(single.body.elements).toMatchObject([
    { tag: 'markdown', content: item.summary },
    {
      tag: 'column_set',
      columns: [
        {
          tag: 'column',
          width: 'weighted',
          weight: 1,
          elements: [{ content: "<font color='grey'>工作编号</font>\nWRK-123" }],
        },
        {
          tag: 'column',
          width: 'weighted',
          weight: 1,
          elements: [{ content: "<font color='grey'>截止时间</font>\n2026-12-31 18:00" }],
        },
      ],
    },
    { tag: 'hr' },
    {
      tag: 'button',
      text: { content: '查看我的权限' },
      type: 'primary_filled',
      behaviors: [{ type: 'open_url', default_url: item.actionUrl }],
    },
    { tag: 'markdown', text_size: 'notation', content: `<font color='grey'>${presentation.footerNote}</font>` },
  ]);
  for (const actionUrl of [
    '/',
    '',
    'https://portal.test/',
    'javascript:void(0)',
    'https://user:pass@portal.test/secret',
  ]) {
    const noTarget = serializeFeishuOpenPlatformCard(
      buildFeishuNotificationCard({
        heading: '故障',
        items: [{ ...item, actionUrl, severity: 'error' }],
      }),
    );
    expect(noTarget.header.text_tag_list).toMatchObject([{ color: 'red', text: { content: '严重告警' } }]);
    expect(noTarget.body.elements).toEqual([{ tag: 'markdown', content: item.summary }]);
  }
});
it('uses the override heading and shows the digest introduction exactly once', () => {
  const card = serializeFeishuOpenPlatformCard(
    buildFeishuNotificationCard({
      heading: '自定义汇总',
      digestIntroduction: '汇总导语',
      items: [item, { ...item, title: '另一条' }],
    }),
  );
  expect(card.header.title.content).toBe('自定义汇总');
  expect(JSON.stringify(card.body.elements).match(/汇总导语/g)).toHaveLength(1);
});
it('keeps mixed digest links beside each item and omits columns without a destination', () => {
  const card = serializeFeishuOpenPlatformCard(
    buildFeishuNotificationCard({
      heading: '聚合',
      items: [{ ...item, title: '节点离线', severity: 'warning' }, { ...item, actionUrl: '/' }, item],
    }),
  );
  expectCardV2(card);
  expect(card.header).toMatchObject({
    title: { content: 'Fasrun 通知汇总' },
    text_tag_list: [{ text: { content: '3 条' }, color: 'orange' }],
  });
  const row = (title: string) => ({
    tag: 'column_set',
    columns: [
      {
        tag: 'column',
        width: 'weighted',
        weight: 4,
        elements: [{ tag: 'markdown', content: `**${title}**\n<font color='grey'>${item.summary}</font>` }],
      },
      {
        tag: 'column',
        width: 'auto',
        vertical_align: 'center',
        elements: [
          {
            tag: 'button',
            size: 'small',
            type: 'default',
            text: { content: '查看' },
            behaviors: [{ type: 'open_url', default_url: item.actionUrl }],
          },
        ],
      },
    ],
  });
  expect(card.body.elements).toMatchObject([
    row('节点离线'),
    { tag: 'hr' },
    { tag: 'column_set', columns: [{ width: 'weighted' }] },
    { tag: 'hr' },
    row(item.title),
  ]);
});
it('groups a common title once, caps the digest and offers one overflow link', () => {
  const card = serializeFeishuOpenPlatformCard(
    buildFeishuNotificationCard({
      heading: '聚合',
      subtitle: '星河',
      notificationsUrl: 'https://portal.test/notifications',
      items: Array.from({ length: 7 }, (_, i) => ({
        ...item,
        title: '节点离线提醒',
        summary: '节点 ' + i + ' 离线',
        severity: 'warning' as const,
      })),
    }),
  );
  expectCardV2(card);
  expect(card.header).toMatchObject({
    title: { content: '节点离线提醒' },
    subtitle: { content: '星河' },
    text_tag_list: [{ text: { content: '7 条' }, color: 'orange' }],
  });
  expect(card.body.elements.filter((e) => e['tag'] === 'column_set')).toHaveLength(5);
  const body = JSON.stringify(card.body);
  expect(body).toContain('**节点 4 离线**');
  expect(body).not.toMatch(/节点离线提醒|节点 5 离线/);
  expect(body).toContain('其余 2 条请前往工作台查看');
  expect(card.body.elements.filter((e) => e['tag'] === 'button')).toMatchObject([
    { type: 'primary_filled', behaviors: [{ type: 'open_url', default_url: 'https://portal.test/notifications' }] },
  ]);
});
it('keeps decision actions side by side and removes the form and callbacks after resolution', () => {
  const pending = buildFeishuDecisionCard({
    ...presentation,
    todoId: 'tod_a',
    workId: 'wrk_a',
    gateId: 'gate',
    title: '待确认',
    blockingReason: '请确认需求',
    recommendation: '方案 A',
    allowFreeTextAnswer: true,
    workbenchUrl: 'https://portal.test/todos',
    options: [
      { id: 'a', label: 'A', value: 'a', recommended: true },
      { id: 'b', label: 'B', value: 'b' },
    ],
  });
  const card = serializeFeishuOpenPlatformCard(pending);
  expectCardV2(card);
  expect(card.header).toMatchObject({
    subtitle: { content: '灵控智能' },
    text_tag_list: [{ text: { content: '待你决策' }, color: 'orange' }],
  });
  expect(JSON.stringify(card.body)).toContain('**推荐说明**');
  expect(card.body.elements.find((e) => e['tag'] === 'form')).toMatchObject({
    elements: [
      { tag: 'input', name: 'answer', required: true },
      { tag: 'button', form_action_type: 'submit', behaviors: [{ type: 'callback', value: { todoId: 'tod_a' } }] },
    ],
  });
  expect(card.body.elements.at(-2)).toMatchObject({
    tag: 'column_set',
    columns: [
      { elements: [{ type: 'primary_filled', behaviors: [{ type: 'callback', value: { optionId: 'a' } }] }] },
      { elements: [{ type: 'default', behaviors: [{ type: 'callback', value: { optionId: 'b' } }] }] },
      { elements: [{ type: 'default', behaviors: [{ type: 'open_url', default_url: 'https://portal.test/todos' }] }] },
    ],
  });
  const resolved = serializeFeishuOpenPlatformCard(
    buildResolvedFeishuCard(pending, { actorName: '林晓', channel: 'feishu' }).card,
  );
  expectCardV2(resolved);
  expect(resolved.header).toMatchObject({
    template: 'green',
    subtitle: { content: '灵控智能' },
    text_tag_list: [{ text: { content: '已处理' }, color: 'green' }],
  });
  expect(JSON.stringify(resolved.body)).not.toMatch(/callback|clarification/);
  expect(JSON.stringify(resolved.body)).toContain('已由 林晓 在 飞书 处理');
});
it('rejects forbidden nested fields and escapes Markdown from untrusted values', () => {
  const input = { heading: '通知', items: [{ ...item, summary: '<at id=all></at> [跳转](https://bad.invalid)' }] };
  const meta = [{ label: '编号', value: '123', rawPrompt: 'private' }];
  expect(() => buildFeishuNotificationCard({ ...input, meta })).toThrow(/untrusted raw field/);
  const result = serializeFeishuOpenPlatformCard(buildFeishuNotificationCard(input));
  expect(JSON.stringify(result.body)).not.toMatch(/<at |\[跳转\]/);
});

it.each([
  ['Feishu HTTP 403 code 230001', 403, 230001],
  ['Feishu HTTP 200 code 230011', 200, 230011],
  ['connection reset at private-host', 502, null],
] as const)('sanitizes update-card failure %s', async (message, upstreamStatus, feishuCode) => {
  const server = Fastify();
  const adapter = createFeishuConnectAdapter({
    appId: 'cli_test',
    appSecret: 'test',
    apiBaseUrl: 'https://feishu.test',
  });
  registerFeishuInternalRoutes(server, {
    internalToken: 'internal',
    resolveAdapter: () =>
      Promise.resolve({
        ...adapter,
        updateCardInPlace: () => Promise.reject(new Error(message)),
      }),
  });
  try {
    const res = await server.inject({
      method: 'POST',
      url: '/internal/connect/v1/feishu/update-card',
      headers: { [FEISHU_INTERNAL_TOKEN_HEADER]: 'internal' },
      payload: { orgId: 'org_test', integrationId: 'int_1', messageId: 'om_1' },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ ok: false, error: 'connect.feishu_upstream_failed', upstreamStatus, feishuCode });
  } finally {
    await server.close();
  }
});
