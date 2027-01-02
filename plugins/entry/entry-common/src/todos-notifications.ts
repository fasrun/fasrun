import { z } from 'zod';
// Separated todo (actionable human gates) and notification (bell) contracts, 3-way sync, escalation, coalescing, and team pending limits (SF-7 T004, D-4, R-entry-004).

// PostgreSQL char_length counts Unicode code points, not UTF-16 code units.
export function entryTitle(title: string): string {
  if (title.length <= 300) return title || '…';
  const points = Array.from(title);
  return points.length <= 300 ? title : points.slice(0, 299).join('') + '…';
}

export const TODO_KINDS = [
  'spec_review',
  'code_review',
  'acceptance',
  'merge_approval',
  'waiting_input',
  'needs_human',
  'release_approval',
  'ci_release',
  'plugin_review',
  'policy_confirm',
  'work_transfer',
] as const;

export type TodoKind = (typeof TODO_KINDS)[number];

export const TODO_STATUSES = ['pending', 'completed', 'invalidated'] as const;
export type TodoStatus = (typeof TODO_STATUSES)[number];

export const TODO_CHANNELS = ['workbench', 'feishu', 'github', 'cli', 'mcp'] as const;
export type TodoResolutionChannel = (typeof TODO_CHANNELS)[number];

export const TODO_CHANNEL_LABELS: Readonly<Record<TodoResolutionChannel, string>> = {
  workbench: '工作台',
  feishu: '飞书',
  github: '工单/PR',
  cli: '命令行',
  mcp: 'MCP 客户端',
};

export const NOTIFICATION_SEVERITIES = ['info', 'warning', 'error'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export type NotificationDeliveryState = 'skipped' | 'delivered' | 'pending' | 'failed';
export type NotificationChannelDeliveryStatus = Readonly<Record<string, NotificationDeliveryState>>;

export type OutboxSummary = { total: number; failed: number; pending: number; sent: number };
export type OutboxDeliveryStatus = 'pending' | 'sent' | 'failed';

export type WorkTriggerSource = 'human' | 'proactive' | 'scheduled';

export interface TodoDecisionOption {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly recommended?: boolean;
  readonly requireNote?: boolean;
  readonly danger?: boolean;
  readonly defaultNote?: string;
  readonly description?: string;
}

export interface TodoDecisionCard {
  readonly supportsContextRerun?: boolean;
  readonly reworkTargets?: readonly { id: string; stepId: string; label: string; phase?: string }[];
  readonly approvalFormSchema?: readonly {
    key: string;
    label: string;
    type: 'string' | 'number' | 'boolean' | 'select';
    required: boolean;
    options?: readonly string[] | undefined;
  }[];
  readonly blockingReason: string;
  readonly options: readonly TodoDecisionOption[];
  readonly recommendedOptionId?: string;
  readonly recommendationReason?: string;
  readonly allowFreeTextAnswer?: boolean;
}

export interface TodoChangeSummaryEntry {
  readonly timestamp: string;
  readonly summary: string;
  readonly actor?: string;
}

export interface TodoExternalCardRef {
  readonly originalCard?: unknown;
  readonly channel: 'feishu' | 'github';
  readonly integrationId?: string;
  readonly messageId?: string;
  readonly repo?: string;
  readonly issueNumber?: number;
  readonly externalObjectId?: string;
}

export interface TodoItem {
  readonly assigneeNames?: readonly string[];
  readonly escalatedToNames?: readonly string[];
  readonly triggerMemberId?: string;
  readonly repository?: string | null;
  readonly externalUrl?: string | null;
  readonly workKey?: string;
  readonly executionCode?: string | null;
  readonly nodeCode?: string | null;
  readonly externalTicketKey?: string | null;
  readonly externalTicketLabel?: string | null;
  readonly externalTicketProvider?: string | null;
  readonly todoCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly gateId: string;
  readonly teamId: string;
  readonly kind: TodoKind;
  readonly title: string;
  readonly assigneeMemberIds: readonly string[];
  readonly decisionCard: TodoDecisionCard;
  readonly changeSummarySinceLastView: readonly TodoChangeSummaryEntry[];
  readonly status: TodoStatus;
  readonly resolvedBy: string | null;
  readonly resolvedByName: string | null;
  readonly resolvedChannel: TodoResolutionChannel | null;
  readonly resolvedAt: string | null;
  readonly resolutionPayload: Readonly<Record<string, unknown>> | null;
  readonly deadlineAt: string | null;
  readonly remindedAt: string | null;
  readonly escalationLevel: 0 | 1 | 2;
  readonly escalatedToMemberIds: readonly string[];
  readonly externalCardRefs: readonly TodoExternalCardRef[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const NotificationActionUrlSchema = z
  .string()
  .max(512)
  .refine(
    (value) => value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !/[\r\n\t]/.test(value),
  );
export const NotificationItemSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  recipientMemberId: z.string(),
  topic: z.string(),
  severity: z.enum(NOTIFICATION_SEVERITIES),
  title: z.string(),
  summary: z.string(),
  workId: z.string().nullable(),
  teamId: z.string().nullish(),
  teamName: z.string().optional(),
  actionUrl: NotificationActionUrlSchema.nullish(),
  actionLabel: z.string().nullish(),
  archivedAt: z.iso.datetime().nullish(),
  readAt: z.string().nullable(),
  savedAt: z.string().nullable(),
  channelDeliveryStatus: z.record(z.string(), z.enum(['skipped', 'delivered', 'pending', 'failed'])),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdBy: z.string(),
  version: z.number(),
});
export interface NotificationItem {
  readonly actionLabel?: string | null;
  readonly actionUrl?: string | null;
  readonly archivedAt?: string | null;
  readonly teamId?: string | null;
  readonly teamName?: string | undefined;
  readonly id: string;
  readonly orgId: string;
  readonly recipientMemberId: string;
  readonly topic: string;
  readonly severity: NotificationSeverity;
  readonly title: string;
  readonly summary: string;
  readonly workId: string | null;
  readonly readAt: string | null;
  readonly savedAt: string | null;
  readonly channelDeliveryStatus: NotificationChannelDeliveryStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface NotificationPreference {
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly eventType: string;
  readonly channels: readonly string[];
  readonly mandatory: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface NotificationOutboxEntry {
  readonly id: string;
  readonly orgId: string;
  readonly recipientMemberId: string;
  readonly channel: string;
  readonly coalesceKey: string | null;
  readonly urgent: boolean;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly notificationIds: readonly string[];
  readonly status: OutboxDeliveryStatus;
  readonly attempts: number;
  readonly nextAttemptAt: string;
  readonly lastError: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface TeamPendingLimit {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly memberCount: number;
  readonly maxPendingDecisions: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export type TeamPendingCapacityResult =
  | {
      readonly allowed: true;
      readonly teamId: string;
      readonly pendingCount: number;
      readonly maxPendingDecisions: number;
      readonly triggerSource: WorkTriggerSource;
    }
  | {
      readonly allowed: false;
      readonly status: 'paused_by_pending_limit';
      readonly teamId: string;
      readonly pendingCount: number;
      readonly maxPendingDecisions: number;
      readonly triggerSource: WorkTriggerSource;
      readonly reason: string;
    };

export type EntrySseEventType =
  | 'todo.updated'
  | 'todo.count_changed'
  | 'notification.created'
  | 'notification.updated'
  | 'execution.log'
  | 'execution.status'
  | 'session.message_created'
  | 'session.action_updated'
  | 'session.participant_updated'
  | 'inbox.item_updated'
  | 'work.gate_created'
  | 'execution.updated';

export interface EntrySseEvent {
  readonly seq: number;
  readonly type: EntrySseEventType;
  readonly orgId: string;
  readonly occurredAt: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export const DEFAULT_PENDING_DECISIONS_PER_MEMBER = 5;
export const DEFAULT_NOTIFICATION_COALESCE_WINDOW_MS = 5 * 60 * 1000;
