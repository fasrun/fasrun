// Feishu interactive card, callback event, and channel resolution contracts (SF-7 T003, D-3, R-connect-007).

export type FeishuResolutionChannel = 'workbench' | 'feishu' | 'github' | 'cli' | 'mcp';

export const FEISHU_CHANNEL_LABELS: Readonly<Record<FeishuResolutionChannel, string>> = {
  workbench: '工作台',
  feishu: '飞书',
  github: '工单/PR',
  cli: '命令行',
  mcp: 'MCP 客户端',
};

/** Formats the authoritative in-place updated Feishu card banner (R-connect-007.S1). */
export function formatFeishuResolvedBanner(actorName: string, channel: FeishuResolutionChannel): string {
  const channelLabel = FEISHU_CHANNEL_LABELS[channel];
  return `已由 ${actorName} 在 ${channelLabel} 处理`;
}

export interface FeishuCardOption {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly recommended?: boolean;
}

export interface FeishuCardPresentation {
  readonly subtitle?: string;
  readonly tags?: readonly { readonly text: string; readonly color: 'blue' | 'orange' | 'red' | 'green' | 'neutral' }[];
  readonly meta?: readonly { readonly label: string; readonly value: string }[];
  readonly footerNote?: string;
}

export interface FeishuDecisionCardInput extends FeishuCardPresentation {
  readonly todoId: string;
  readonly workId: string;
  readonly gateId: string;
  readonly title: string;
  readonly blockingReason: string;
  readonly actionFooterNote?: string;
  readonly recommendation?: string;
  readonly options: readonly FeishuCardOption[];
  readonly allowFreeTextAnswer?: boolean;
  readonly workbenchUrl?: string;
  readonly actionLabel?: string;
}

export interface FeishuNotificationCardItem {
  readonly actionLabel?: string;
  readonly actionUrl?: string;
  readonly title: string;
  readonly summary: string;
  readonly severity: 'info' | 'warning' | 'error';
  readonly workId?: string;
}

export interface FeishuNotificationCardInput extends FeishuCardPresentation {
  readonly notificationsUrl?: string;
  readonly digestIntroduction?: string;
  readonly heading: string;
  readonly items: readonly FeishuNotificationCardItem[];
}

export interface FeishuCardButtonAction {
  readonly id: string;
  readonly label: string;
  readonly actionType: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
  readonly value: Readonly<Record<string, unknown>>;
  readonly primary?: boolean;
}

export interface FeishuInteractiveCard extends FeishuCardPresentation {
  readonly schema: '2.0';
  readonly header: {
    readonly title: string;
    readonly template: 'blue' | 'orange' | 'green' | 'grey' | 'red';
  };
  readonly body: {
    readonly summary: string;
    readonly sources?: readonly FeishuQaSourceLink[];
    readonly remainingCount?: number;
    readonly recommendation?: string;
    readonly actionFooterNote?: string;
    readonly resolvedBanner?: string;
    readonly allowFreeTextAnswer?: boolean;
    readonly workbenchUrl?: string;
    readonly actionLabel?: string;
    readonly actions: readonly FeishuCardButtonAction[];
    readonly items?: readonly FeishuNotificationCardItem[];
  };
  readonly metadata: {
    readonly todoId?: string;
    readonly workId?: string;
    readonly gateId?: string;
    readonly resolved: boolean;
  };
}

export interface FeishuSendCardRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly receiveIdType: 'open_id' | 'chat_id';
  readonly receiveId: string;
  readonly idempotencyKey: string;
  readonly card: FeishuInteractiveCard;
}

export interface FeishuSendCardResult {
  readonly messageId: string;
  readonly deduplicated: boolean;
  readonly sentAt: string;
}

export interface FeishuUpdateCardRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly messageId: string;
  readonly actorName: string;
  readonly channel: FeishuResolutionChannel;
  readonly existingCard: FeishuInteractiveCard;
  readonly resolutionNote?: string;
}

export interface FeishuUpdateCardResult {
  readonly messageId: string;
  readonly updatedAt: string;
  readonly resolvedBanner: string;
}

export interface FeishuCardActionEvent {
  readonly seq: number;
  readonly eventId: string;
  readonly occurredAt: string;
  readonly integrationId?: string;
  readonly messageId: string;
  readonly openId: string;
  readonly actionType: 'approve' | 'reject' | 'adopt_recommendation' | 'answer';
  readonly todoId: string;
  readonly workId: string;
  readonly gateId: string;
  readonly selectedOptionId?: string;
  readonly answerText?: string;
}

export interface FeishuCardActionOutcome {
  readonly accepted: boolean;
  readonly status: 'accepted' | 'duplicate' | 'expired' | 'unlinked' | 'forbidden' | 'conflict';
  readonly memberId?: string;
  readonly memberName?: string;
  readonly reason?: string;
  readonly cardUpdated?: boolean;
}

export type FeishuChatType = 'p2p' | 'group';

export interface FeishuQaSourceLink {
  readonly summary?: string;
  readonly label: string;
  readonly url: string;
}

/** Incoming Feishu DM or group @Fasrun question event delivered via FeishuSimulator / callback (SF-8 T009, R-entry-008.S2). */
export interface FeishuMentionQuestionEvent {
  readonly eventId: string;
  readonly occurredAt: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly chatType: FeishuChatType;
  readonly chatId: string;
  readonly messageId?: string;
  readonly senderOpenId: string;
  readonly text: string;
  readonly mentions?: readonly string[];
  readonly participantOpenIds?: readonly string[];
}

export interface FeishuQaAnswerPayload {
  readonly answer: string;
  readonly sources: readonly FeishuQaSourceLink[];
  readonly writeOperationRefused: boolean;
  readonly workbenchUrl?: string;
  readonly filteredByGroupIntersection: boolean;
  readonly participantCount: number;
  readonly redactedItemCount: number;
  readonly visibleItemIds?: readonly string[];
}

export interface FeishuQaHandlingResult {
  readonly accepted: boolean;
  readonly status: 'answered' | 'ignored_not_mentioned' | 'duplicate' | 'unlinked_sender' | 'unverified_group';
  readonly messageId?: string;
  readonly replyId?: string;
  readonly qa?: FeishuQaAnswerPayload;
  readonly reason?: string;
}
