// Unit tests for Feishu DM and group @Fasrun read-only Q&A handler (SF-8 T009, D-9, R-entry-008.S2, TC-AST-002).
import { createFeishuSimulator } from '@fasrun/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFeishuConnectAdapter, serializeFeishuOpenPlatformCard } from './feishu-client.js';
import { buildFeishuQaReplyCard, createFeishuQaHandler, extractFeishuMentionQuestion } from './feishu-qa.js';

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(closers.splice(0).map((fn) => fn()));
});

describe('Feishu read-only Q&A module (SF-8 T009, TC-AST-002)', () => {
  it('parses DM and group @Fasrun mentions cleanly and builds read-only reply cards with zero write buttons', () => {
    expect(extractFeishuMentionQuestion({ chatType: 'p2p', text: '查看退款工单进展' })).toEqual({
      addressed: true,
      question: '查看退款工单进展',
    });
    expect(extractFeishuMentionQuestion({ chatType: 'group', text: '大家中午吃什么' })).toEqual({
      addressed: false,
      question: '大家中午吃什么',
    });
    expect(extractFeishuMentionQuestion({ chatType: 'group', text: '@Fasrun 查看当前规格与使用洞察' })).toEqual({
      addressed: true,
      question: '查看当前规格与使用洞察',
    });

    const card = buildFeishuQaReplyCard({
      answer: '只读查询结果',
      sources: [{ label: 'SF-1051', url: 'https://workbench.xinghe.local/workbench/works/wrk_1' }],
      writeOperationRefused: false,
      filteredByGroupIntersection: true,
      participantCount: 2,
      redactedItemCount: 1,
    });
    expect(card.header.template).toBe('blue');
    expect(card.body.actions).toEqual([]);
    expect(card.body.summary).toContain('群聊权限交集过滤');
    const wire = serializeFeishuOpenPlatformCard(card);
    expect(wire).toMatchObject({
      schema: '2.0',
      header: { subtitle: { content: 'Fasrun 助手' }, text_tag_list: [{ text: { content: '只读检索' } }] },
    });
    expect(JSON.stringify(wire)).toContain('[SF-1051](https://workbench.xinghe.local/workbench/works/wrk_1)');
    expect(wire.body.elements).toContainEqual(
      expect.objectContaining({ type: 'primary_filled', text: { tag: 'plain_text', content: '在工作台查看' } }),
    );
    expect(wire.body.elements.at(-1)).toMatchObject({ text_size: 'notation' });
    const unsafe = serializeFeishuOpenPlatformCard({
      ...card,
      body: {
        ...card.body,
        sources: [
          { label: 'bad', url: 'javascript:alert(1)' },
          { label: '[test]<at>', url: 'https://portal.test/a)b' },
        ],
      },
    });
    expect(JSON.stringify(unsafe)).not.toMatch(/javascript:|<at>/);
    expect(JSON.stringify(unsafe)).toContain('/a%29b');

    const refusedCard = buildFeishuQaReplyCard({
      answer: '请前往工作台执行',
      sources: [{ label: '工作台', url: 'https://workbench.xinghe.local/workbench/works/wrk_1' }],
      writeOperationRefused: true,
      workbenchUrl: 'https://workbench.xinghe.local/workbench/works/wrk_1',
      filteredByGroupIntersection: false,
      participantCount: 1,
      redactedItemCount: 0,
    });
    expect(refusedCard.header.template).toBe('orange');
    expect(refusedCard.body.actions).toEqual([]);
    expect(refusedCard.body.workbenchUrl).toBe('https://workbench.xinghe.local/workbench/works/wrk_1');
  });

  it('shows each authorized result once with a linked title, grey summary and read-only overflow guidance', () => {
    const qa = {
      answer: '订单1 · 已完成',
      sources: Array.from({ length: 7 }, (_, i) => ({
        label: '订单' + String(i + 1),
        url: 'https://portal.test/works/' + String(i + 1),
        summary: '已完成 · 执行阶段',
      })),
      visibleItemIds: Array.from({ length: 7 }, (_, i) => String(i)),
      workbenchUrl: 'https://portal.test/',
      writeOperationRefused: false,
      filteredByGroupIntersection: false,
      participantCount: 1,
      redactedItemCount: 0,
    };
    const wire = serializeFeishuOpenPlatformCard(buildFeishuQaReplyCard(qa));
    const json = JSON.stringify(wire);
    expect(json.match(/订单1/g)).toHaveLength(1);
    expect(json.match(/已完成 · 执行阶段/g)).toHaveLength(5);
    expect(wire.body.elements).toContainEqual({
      tag: 'markdown',
      content: "[订单1](https://portal.test/works/1)\n<font color='grey'>已完成 · 执行阶段</font>",
    });
    expect(json).toContain('其余 2 条请前往工作台查看');
    expect(json).toContain('在工作台查看');
    expect(json).not.toMatch(/参考来源|订单6|订单7|callback/);
    const empty = JSON.stringify(
      serializeFeishuOpenPlatformCard(
        buildFeishuQaReplyCard({
          ...qa,
          answer: '未找到匹配内容',
          visibleItemIds: [],
          sources: [{ label: '工作台首页', url: qa.workbenchUrl }],
        }),
      ),
    );
    expect(empty).toContain('未找到匹配内容');
    expect(empty).toContain('在工作台查看');
    expect(empty).not.toMatch(/工作台首页|callback/);
  });

  it('delivers DM and group @Fasrun read-only replies to FeishuSimulator, deduplicates events, and never calls contact APIs', async () => {
    const sim = await createFeishuSimulator({ expectedAppId: 'cli_app_qa', expectedAppSecret: 'sec_qa' });
    closers.push(() => sim.close());
    const adapter = createFeishuConnectAdapter({
      apiBaseUrl: sim.baseUrl,
      appId: 'cli_app_qa',
      appSecret: 'sec_qa',
    });

    const memberMap = new Map<string, { memberId: string; displayName: string }>([
      ['ou_admin', { memberId: 'mem_admin', displayName: '周明' }],
      ['ou_member', { memberId: 'mem_regular', displayName: '林舟' }],
    ]);

    const askSpy = vi.fn((input: { participantMemberIds: readonly string[]; chatType: string }) =>
      Promise.resolve({
        answer: input.chatType === 'group' ? '群聊交集过滤结果' : '私聊只读结果',
        sources: [{ label: 'SF-1051', url: 'https://workbench.xinghe.local/workbench/works/wrk_1' }],
        writeOperationRefused: false,
        filteredByGroupIntersection: input.chatType === 'group',
        participantCount: input.participantMemberIds.length,
        redactedItemCount: input.chatType === 'group' ? 1 : 0,
      }),
    );

    const handler = createFeishuQaHandler({
      resolveAdapter: () => Promise.resolve(adapter),
      resolveMemberByOpenId: (_orgId, openId) => Promise.resolve(memberMap.get(openId)),
      askCoreAssistant: askSpy,
    });

    // Ignored group message without @Fasrun
    const ignored = await handler.handleMentionQuestion({
      eventId: 'fev_1',
      occurredAt: new Date().toISOString(),
      orgId: 'org_a',
      integrationId: 'int_1',
      chatType: 'group',
      chatId: 'oc_grp_1',
      senderOpenId: 'ou_admin',
      text: '普通群聊讨论',
      participantOpenIds: ['ou_admin', 'ou_member'],
    });
    expect(ignored.status).toBe('ignored_not_mentioned');

    const reply = vi.spyOn(adapter, 'replyInThread').mockResolvedValue({ replyId: 'reply_1' });
    // Unlinked sender rejected
    const unlinked = await handler.handleMentionQuestion({
      eventId: 'fev_2',
      messageId: 'om_sender',
      occurredAt: new Date().toISOString(),
      orgId: 'org_a',
      integrationId: 'int_1',
      chatType: 'p2p',
      chatId: 'oc_dm_unknown',
      senderOpenId: 'ou_unknown',
      text: '查进度',
    });
    expect(unlinked.status).toBe('unlinked_sender');

    expect(reply.mock.calls[0]?.[0].messageId).toBe('om_sender');
    expect(reply.mock.calls[0]?.[0].text).toContain('尚未关联 Fasrun');
    const denied = await handler.handleMentionQuestion({
      eventId: 'fev_denied',
      messageId: 'om_group',
      occurredAt: new Date().toISOString(),
      orgId: 'org_a',
      integrationId: 'int_1',
      chatType: 'group',
      chatId: 'oc_grp_1',
      senderOpenId: 'ou_admin',
      text: '@Fasrun 查进度',
      participantOpenIds: ['ou_admin', 'ou_unknown'],
    });
    expect(denied.status).toBe('unverified_group');
    expect(reply.mock.calls[1]?.[0].messageId).toBe('om_group');
    expect(reply.mock.calls[1]?.[0].text).toContain('请私聊机器人');
    expect(askSpy).not.toHaveBeenCalled();
    reply.mockClear();
    const groupQuestion = {
      eventId: 'fev_3',
      messageId: 'om_question',
      occurredAt: new Date().toISOString(),
      orgId: 'org_a',
      integrationId: 'int_1',
      chatType: 'group',
      chatId: 'oc_grp_1',
      senderOpenId: 'ou_admin',
      text: '@Fasrun 汇总工作进展和洞察',
      participantOpenIds: ['ou_admin', 'ou_member'],
    } as const;
    const [groupRes, concurrent] = await Promise.all([
      handler.handleMentionQuestion(groupQuestion),
      handler.handleMentionQuestion(groupQuestion),
    ]);
    expect(concurrent.status).toBe('duplicate');
    expect(groupRes.accepted).toBe(true);
    expect(groupRes.status).toBe('answered');
    expect(groupRes.messageId).toBeTruthy();
    expect(askSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chatType: 'group',
        senderMemberId: 'mem_admin',
        participantMemberIds: ['mem_admin', 'mem_regular'],
      }),
    );

    // Duplicate eventId ignored idempotently
    const dup = await handler.handleMentionQuestion({
      eventId: 'fev_3',
      occurredAt: new Date().toISOString(),
      orgId: 'org_a',
      integrationId: 'int_1',
      chatType: 'group',
      chatId: 'oc_grp_1',
      senderOpenId: 'ou_admin',
      text: '@Fasrun 汇总工作进展和洞察',
      participantOpenIds: ['ou_admin', 'ou_member'],
    });
    expect(dup.status).toBe('duplicate');

    // Verify FeishuSimulator received the reply card and ZERO contact API calls
    expect(sim.listMessages()).toHaveLength(1);
    expect(reply).not.toHaveBeenCalled();
    expect(sim.listRecordedRequests().some((r) => r.path.startsWith('/open-apis/contact/'))).toBe(false);
  });
});
