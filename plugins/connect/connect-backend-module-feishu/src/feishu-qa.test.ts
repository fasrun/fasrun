// Unit tests for Feishu DM and group @Fasrun read-only Q&A handler (SF-8 T009, D-9, R-entry-008.S2, TC-AST-002).
import { createFeishuSimulator } from '@fasrun/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFeishuConnectAdapter } from './feishu-client.js';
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
    expect(card.body.summary).toContain('https://workbench.xinghe.local/workbench/works/wrk_1');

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

    // Unlinked sender rejected
    const unlinked = await handler.handleMentionQuestion({
      eventId: 'fev_2',
      occurredAt: new Date().toISOString(),
      orgId: 'org_a',
      integrationId: 'int_1',
      chatType: 'p2p',
      chatId: 'oc_dm_unknown',
      senderOpenId: 'ou_unknown',
      text: '查进度',
    });
    expect(unlinked.status).toBe('unlinked_sender');

    // Group @Fasrun question passes BOTH mapped participants (and synthetic unlinked participant if any)
    const groupRes = await handler.handleMentionQuestion({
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
    expect(sim.listRecordedRequests().some((r) => r.path.startsWith('/open-apis/contact/'))).toBe(false);
  });
});
