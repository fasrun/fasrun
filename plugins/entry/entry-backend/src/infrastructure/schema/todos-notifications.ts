import { unique } from 'drizzle-orm/pg-core';
// Drizzle schema for entry separated todos, notifications, preferences, outbox, and team pending limits (SF-7 T004, D-4, R-entry-004).
import { idCheck } from '@fasrun/backend-defaults';
import type {
  NotificationChannelDeliveryStatus,
  TodoChangeSummaryEntry,
  TodoDecisionCard,
  TodoExternalCardRef,
} from '@fasrun/plugin-entry-common';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';

export const todoItem = entrySchema.table(
  'todo_item',
  {
    id: text('id').notNull(),
    todoCode: text('todo_code').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    gateId: text('gate_id').notNull(),
    teamId: text('team_id').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    assigneeMemberIds: jsonb('assignee_member_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    decisionCard: jsonb('decision_card').$type<TodoDecisionCard>().notNull(),
    changeSummarySinceLastView: jsonb('change_summary_since_last_view')
      .$type<TodoChangeSummaryEntry[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: text('status').notNull().default('pending'),
    resolvedBy: text('resolved_by'),
    resolvedByName: text('resolved_by_name'),
    resolvedChannel: text('resolved_channel'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolutionPayload: jsonb('resolution_payload').$type<Record<string, unknown>>(),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    escalationLevel: integer('escalation_level').notNull().default(0),
    escalatedToMemberIds: jsonb('escalated_to_member_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    externalCardRefs: jsonb('external_card_refs')
      .$type<TodoExternalCardRef[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_todo_item_org_code').on(t.orgId, t.todoCode),
    primaryKey({ name: 'pk_todo_item', columns: [t.id] }),
    idCheck(t.id, 'tod'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_todo_item_kind',
      sql`${t.kind} in ('spec_review', 'code_review', 'acceptance', 'merge_approval', 'waiting_input', 'needs_human', 'release_approval', 'plugin_review', 'policy_confirm', 'work_transfer', 'ci_release')`,
    ),
    check('ck_todo_item_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 300`),
    check('ck_todo_item_status', sql`${t.status} in ('pending', 'completed', 'invalidated')`),
    check(
      'ck_todo_item_resolved_channel',
      sql`${t.resolvedChannel} is null or ${t.resolvedChannel} in ('workbench', 'feishu', 'github', 'cli', 'mcp')`,
    ),
    check('ck_todo_item_escalation_level', sql`${t.escalationLevel} >= 0 and ${t.escalationLevel} <= 2`),
    check('ck_todo_item_version_positive', sql`${t.version} >= 1`),
    index('ix_todo_item_org_gate').on(t.orgId, t.gateId),
    index('ix_todo_item_org_team_status').on(t.orgId, t.teamId, t.status),
    index('ix_todo_item_org_status_deadline').on(t.orgId, t.status, t.deadlineAt),
  ],
);

export const notification = entrySchema.table(
  'notification',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    recipientMemberId: text('recipient_member_id').notNull(),
    topic: text('topic').notNull(),
    severity: text('severity').notNull().default('info'),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    teamId: text('team_id'),
    actionUrl: text('action_url'),
    actionLabel: text('action_label'),
    warningKey: text('warning_key'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    workId: text('work_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    savedAt: timestamp('saved_at', { withTimezone: true }),
    channelDeliveryStatus: jsonb('channel_delivery_status')
      .$type<NotificationChannelDeliveryStatus>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_notification', columns: [t.id] }),
    idCheck(t.id, 'ntf'),
    idCheck(t.orgId, 'org'),
    check('ck_notification_team_id', sql`${t.teamId} is null or ${t.teamId} ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'`),
    check(
      'ck_notification_action_url',
      sql`${t.actionUrl} is null or (left(${t.actionUrl},1)='/' and left(${t.actionUrl},2)<>'//' and char_length(${t.actionUrl})<=512)`,
    ),
    check('ck_notification_severity', sql`${t.severity} in ('info', 'warning', 'error')`),
    check('ck_notification_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 300`),
    check('ck_notification_summary_length', sql`char_length(${t.summary}) >= 1 and char_length(${t.summary}) <= 2000`),
    check('ck_notification_version_positive', sql`${t.version} >= 1`),
    index('ix_notification_org_recipient_created').on(t.orgId, t.recipientMemberId, t.createdAt),
  ],
);

export const notificationPreference = entrySchema.table(
  'notification_preference',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    eventType: text('event_type').notNull(),
    channels: jsonb('channels')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    mandatory: boolean('mandatory').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_notification_preference', columns: [t.id] }),
    idCheck(t.id, 'npr'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_notification_preference_event_type_length',
      sql`char_length(${t.eventType}) >= 1 and char_length(${t.eventType}) <= 120`,
    ),
    check('ck_notification_preference_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_notification_preference_org_member_event').on(t.orgId, t.memberId, t.eventType),
  ],
);

export const notificationOutbox = entrySchema.table(
  'notification_outbox',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    recipientMemberId: text('recipient_member_id').notNull(),
    channel: text('channel').notNull(),
    coalesceKey: text('coalesce_key'),
    urgent: boolean('urgent').notNull().default(false),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    notificationIds: jsonb('notification_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_notification_outbox', columns: [t.id] }),
    idCheck(t.id, 'nob'),
    idCheck(t.orgId, 'org'),
    check('ck_notification_outbox_status', sql`${t.status} in ('pending', 'sent', 'failed')`),
    check('ck_notification_outbox_attempts_nonneg', sql`${t.attempts} >= 0`),
    check('ck_notification_outbox_version_positive', sql`${t.version} >= 1`),
    index('ix_notification_outbox_org_status_next').on(t.orgId, t.status, t.nextAttemptAt),
    index('ix_notification_outbox_org_coalesce').on(t.orgId, t.coalesceKey),
  ],
);

export const teamPendingLimit = entrySchema.table(
  'team_pending_limit',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    memberCount: integer('member_count').notNull().default(1),
    maxPendingDecisions: integer('max_pending_decisions').notNull().default(5),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_pending_limit', columns: [t.id] }),
    idCheck(t.id, 'tpl'),
    idCheck(t.orgId, 'org'),
    check('ck_team_pending_limit_member_count_positive', sql`${t.memberCount} >= 1`),
    check('ck_team_pending_limit_max_positive', sql`${t.maxPendingDecisions} >= 1`),
    check('ck_team_pending_limit_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_team_pending_limit_org_team').on(t.orgId, t.teamId),
  ],
);
