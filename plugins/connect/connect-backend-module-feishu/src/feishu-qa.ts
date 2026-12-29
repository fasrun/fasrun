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
import type { FeishuConnectAdapter } from './feishu-client.js';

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
  const sourceLines = qa.sources.map((s) => `• ${s.label}：${s.url}`);
  const sections: string[] = [qa.answer];
  if (qa.filteredByGroupIntersection) {
    sections.push(
      `[群聊权限交集过滤] 已按群内 ${String(qa.participantCount)} 位成员有效权限交集过滤${qa.redactedItemCount > 0 ? `（已自动屏蔽 ${String(qa.redactedItemCount)} 条受限内容）` : ''}。`,
    );
  }
  if (sourceLines.length > 0) {
    sections.push(`数据来源：\n${sourceLines.join('\n')}`);
  }
  const workbenchUrl = qa.workbenchUrl ?? qa.sources[0]?.url;

  return {
    schema: '2.0',
    header: {
      title: qa.writeOperationRefused ? 'Fasrun 帆驭 助手（请前往工作台操作）' : 'Fasrun 帆驭 助手（只读问答）',
      template: qa.writeOperationRefused ? 'orange' : 'blue',
    },
    body: {
      summary: sections.join('\n\n'),
      ...(workbenchUrl ? { workbenchUrl } : {}),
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

  return {
    async handleMentionQuestion(event): Promise<FeishuQaHandlingResult> {
      const eventKey = JSON.stringify([event.orgId, event.integrationId, event.eventId]);
      if (seenEventIds.has(eventKey)) {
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

      const sender = await options.resolveMemberByOpenId(event.orgId, event.senderOpenId);
      if (!sender) {
        return {
          accepted: false,
          status: 'unlinked_sender',
          reason: `Feishu open_id "${event.senderOpenId}" is not linked to any Fasrun member`,
        };
      }

      const participantMemberIds: string[] = [sender.memberId];
      if (event.chatType === 'group') {
        const unavailable = {
          accepted: false,
          status: 'unverified_group' as const,
          reason: '无法确认全部群成员的访问权限，请改用私聊。',
        };
        let ids = event.participantOpenIds;
        if (!ids?.length) {
          try {
            ids = await (
              await options.resolveAdapter(event.orgId, event.integrationId)
            ).listChatMembers?.(event.chatId);
          } catch {
            return unavailable;
          }
        }
        if (!ids?.length || !ids.includes(event.senderOpenId)) return unavailable;
        for (const openId of new Set(ids)) {
          if (openId === event.senderOpenId) continue;
          const mapped = await options.resolveMemberByOpenId(event.orgId, openId);
          if (!mapped) return unavailable;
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
        question: parsed.question,
      });

      const adapter = await options.resolveAdapter(event.orgId, event.integrationId);
      const card = buildFeishuQaReplyCard(qa);
      const sent = await adapter.sendCard({
        receiveIdType: event.chatType === 'group' ? 'chat_id' : 'open_id',
        receiveId: event.chatType === 'group' ? event.chatId : event.senderOpenId,
        idempotencyKey: `feishu-qa:${event.eventId}`,
        card,
      });

      seenEventIds.add(eventKey);
      let replyId: string | undefined;
      if (event.messageId) {
        try {
          const reply = await adapter.replyInThread({
            messageId: event.messageId,
            text: card.body.summary,
          });
          replyId = reply.replyId;
        } catch {
          // Best-effort thread reply if parent message is not in simulator store; card delivery already succeeded.
        }
      }

      return {
        accepted: true,
        status: 'answered',
        messageId: sent.messageId,
        ...(replyId ? { replyId } : {}),
        qa,
      };
    },
  };
}
