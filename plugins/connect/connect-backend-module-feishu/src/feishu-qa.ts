// Feishu DM & group @Fasrun strictly read-only Q&A parser, card builder, and handler (SF-8 T009, D-9, R-entry-008.S2, TC-AST-002).
// Strictly zero database access and zero Feishu contact/directory API calls; all member identity mapping comes from Fasrun account links.
import type {
  FeishuChatType,
  FeishuInteractiveCard,
  FeishuMentionQuestionEvent,
  FeishuQaAnswerPayload,
  FeishuQaHandlingResult,
} from '@fasrun/plugin-connect-common';
import { RecentEvents } from './recent-events.js';
import { buildFeishuNotificationCard, type FeishuConnectAdapter } from './feishu-client.js';

const MENTION_PATTERN = /@(?:fasrun|帆驭)\b/gi;
const MENTION_TAG_PATTERN = /<at[^>]*>(?:fasrun|帆驭)<\/at>/gi;

/** Extracts a clean question from Feishu DM or group @Fasrun messages. */
export function extractFeishuMentionQuestion(input: {
  readonly text: string;
  readonly chatType: FeishuChatType;
  readonly mentions?: readonly string[];
}): { readonly addressed: boolean; readonly question: string } {
  const raw = input.text.trim();
  const mentionedInText = MENTION_PATTERN.test(raw) || MENTION_TAG_PATTERN.test(raw);
  MENTION_PATTERN.lastIndex = 0;
  MENTION_TAG_PATTERN.lastIndex = 0;
  const mentionedInList = (input.mentions ?? []).some((m) => /^(fasrun|帆驭)$/i.test(m.trim().replace(/^@/, '')));
  const addressed = input.chatType === 'p2p' || mentionedInText || mentionedInList;
  const cleaned = raw.replace(MENTION_TAG_PATTERN, '').replace(MENTION_PATTERN, '').replace(/\s+/g, ' ').trim();
  return { addressed, question: cleaned };
}

/** Builds a strictly read-only Feishu interactive reply card (ZERO write action buttons, always includes source/workbench links). */
export function buildFeishuQaReplyCard(qa: FeishuQaAnswerPayload): FeishuInteractiveCard {
  // The plain answer includes the same rows for conversation history.
  const total = qa.visibleItemIds?.length ?? qa.sources.length;
  const sources =
    qa.writeOperationRefused || !total
      ? []
      : qa.sources.slice(0, 5).map(({ label, url, summary }) => ({ label, url, ...(summary ? { summary } : {}) }));
  const sections = [sources.length ? '共 ' + String(total) + ' 条匹配结果' : qa.answer];
  if (qa.filteredByGroupIntersection) {
    sections.push(
      `[群聊权限交集过滤] 已按群内 ${String(qa.participantCount)} 位成员有效权限交集过滤${qa.redactedItemCount > 0 ? `（已自动屏蔽 ${String(qa.redactedItemCount)} 条受限内容）` : ''}。`,
    );
  }
  const workbenchUrl = qa.workbenchUrl ?? qa.sources[0]?.url;

  return {
    schema: '2.0',
    subtitle: 'Fasrun 助手',
    tags: [{ text: '只读检索', color: 'blue' }],
    footerNote: '回答基于当前可见的数据，最新状态请以工作台为准。',
    header: {
      title: qa.writeOperationRefused ? '请前往工作台操作' : '问答结果',
      template: qa.writeOperationRefused ? 'orange' : 'blue',
    },
    body: {
      summary: sections.join('\n\n'),
      sources,
      ...(sources.length && total > sources.length ? { remainingCount: total - sources.length } : {}),
      ...(workbenchUrl ? { workbenchUrl, actionLabel: '在工作台查看' } : {}),
      // Strictly read-only: NEVER expose mutating action buttons in Feishu Q&A cards.
      actions: [],
    },
    metadata: {
      resolved: true,
    },
  };
}

export interface FeishuQaHandlerOptions {
  readonly resolveAdapter: (orgId: string, integrationId: string) => Promise<FeishuConnectAdapter>;
  readonly resolveMemberByOpenId: (
    orgId: string,
    openId: string,
  ) => Promise<{ readonly memberId: string; readonly displayName: string } | undefined>;
  readonly askCoreAssistant: (input: {
    readonly integrationId: string;
    readonly orgId: string;
    readonly chatType: FeishuChatType;
    readonly chatId: string;
    readonly messageId?: string;
    readonly senderMemberId: string;
    readonly participantMemberIds: readonly string[];
    readonly question: string;
  }) => Promise<FeishuQaAnswerPayload>;
}

export interface FeishuQaHandler {
  handleMentionQuestion(event: FeishuMentionQuestionEvent): Promise<FeishuQaHandlingResult>;
}

/** Handles Feishu DM and group @Fasrun questions on connect-svc, forwarding read-only queries to core-svc and sending card replies back. */
export function createFeishuQaHandler(options: FeishuQaHandlerOptions): FeishuQaHandler {
  const seenEventIds = new RecentEvents();
  const pending = new Set<string>();

  return {
    async handleMentionQuestion(event): Promise<FeishuQaHandlingResult> {
      const eventKey = JSON.stringify([event.orgId, event.integrationId, event.eventId]);
      if (seenEventIds.has(eventKey) || pending.has(eventKey)) {
        return {
          accepted: false,
          status: 'duplicate',
          reason: `Duplicate Feishu Q&A event "${event.eventId}" ignored`,
        };
      }

      const parsed = extractFeishuMentionQuestion({
        text: event.text,
        chatType: event.chatType,
        ...(event.mentions ? { mentions: event.mentions } : {}),
      });
      if (!parsed.addressed || !parsed.question) {
        return {
          accepted: false,
          status: 'ignored_not_mentioned',
          reason: 'Group message did not mention @Fasrun or contained an empty question',
        };
      }

      pending.add(eventKey);
      try {
        const result = await answer(event, parsed.question);
        seenEventIds.add(eventKey);
        return result;
      } finally {
        pending.delete(eventKey);
      }
    },
  };
  async function answer(event: FeishuMentionQuestionEvent, question: string): Promise<FeishuQaHandlingResult> {
    const adapter = await options.resolveAdapter(event.orgId, event.integrationId);
    const send = (card: FeishuInteractiveCard) =>
      adapter.sendCard({
        receiveIdType: event.chatType === 'group' ? 'chat_id' : 'open_id',
        receiveId: event.chatType === 'group' ? event.chatId : event.senderOpenId,
        idempotencyKey: `feishu-qa:${event.eventId}`,
        card,
      });
    async function refuse(
      status: 'unlinked_sender' | 'unverified_group',
      reason: string,
    ): Promise<FeishuQaHandlingResult> {
      const result = event.messageId
        ? await adapter.replyInThread({
            messageId: event.messageId,
            text: reason,
            uuid: `feishu-qa:${event.eventId}`,
          })
        : await send(
            buildFeishuNotificationCard({
              heading: 'Fasrun 助手',
              items: [{ title: 'Fasrun 助手', severity: 'warning', summary: reason }],
            }),
          );
      return {
        accepted: false,
        status,
        reason,
        ...('replyId' in result ? { replyId: result.replyId } : { messageId: result.messageId }),
      };
    }
    const sender = await options.resolveMemberByOpenId(event.orgId, event.senderOpenId);
    if (!sender)
      return refuse(
        'unlinked_sender',
        '你的飞书账号尚未关联 Fasrun，请联系管理员在组织成员中同步飞书账号或使用飞书登录一次后再提问。',
      );

    const participantMemberIds: string[] = [sender.memberId];
    if (event.chatType === 'group') {
      const unavailable = () =>
        refuse(
          'unverified_group',
          '无法确认所有群成员均已关联 Fasrun。为保护组织数据安全，请私聊机器人或确保群成员均已关联账号。',
        );
      let ids = event.participantOpenIds;
      if (!ids?.length) {
        try {
          ids = await adapter.listChatMembers?.(event.chatId);
        } catch {
          return unavailable();
        }
      }
      if (!ids?.length || !ids.includes(event.senderOpenId)) return unavailable();
      for (const openId of new Set(ids)) {
        if (openId === event.senderOpenId) continue;
        const mapped = await options.resolveMemberByOpenId(event.orgId, openId);
        if (!mapped)
          return refuse(
            'unverified_group',
            '当前群聊包含未关联 Fasrun 的成员，为保护组织数据安全，请私聊机器人或确保群成员均已关联账号。',
          );
        participantMemberIds.push(mapped.memberId);
      }
    }
    const qa = await options.askCoreAssistant({
      integrationId: event.integrationId,
      orgId: event.orgId,
      chatType: event.chatType,
      chatId: event.chatId,
      ...(event.messageId ? { messageId: event.messageId } : {}),
      senderMemberId: sender.memberId,
      participantMemberIds,
      question,
    });

    const sent = await send(buildFeishuQaReplyCard(qa));
    return {
      accepted: true,
      status: 'answered',
      messageId: sent.messageId,
      qa,
    };
  }
}
