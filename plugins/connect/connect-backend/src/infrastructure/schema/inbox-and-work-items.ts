// Webhook inbox, unified work item, discussion, and discussion message tables (SF-5 T008, D-8, R-connect-002).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { externalIntegration } from './integrations.js';
import { connectSchema } from './schema.js';

export const webhookInbox = connectSchema.table(
  'webhook_inbox',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    integrationId: text('integration_id').notNull(),
    provider: text('provider').notNull(),
    deliveryId: text('delivery_id').notNull(),
    eventType: text('event_type').notNull(),
    status: text('status').notNull().default('received'),
    payloadSummary: jsonb('payload_summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_webhook_inbox', columns: [t.id] }),
    idCheck(t.id, 'ibx'),
    idCheck(t.orgId, 'org'),
    idCheck(t.integrationId, 'int'),
    foreignKey({
      name: 'fk_webhook_inbox_integration',
      columns: [t.integrationId],
      foreignColumns: [externalIntegration.id],
    }),
    check('ck_webhook_inbox_provider', sql`${t.provider} in ('github', 'gitlab', 'jira', 'feishu', 'custom')`),
    check(
      'ck_webhook_inbox_delivery_id_length',
      sql`char_length(${t.deliveryId}) >= 1 and char_length(${t.deliveryId}) <= 256`,
    ),
    check(
      'ck_webhook_inbox_event_type_length',
      sql`char_length(${t.eventType}) >= 1 and char_length(${t.eventType}) <= 120`,
    ),
    check('ck_webhook_inbox_status', sql`${t.status} in ('received', 'processed', 'failed')`),
    check('ck_webhook_inbox_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_webhook_inbox_org_integration_delivery').on(t.orgId, t.integrationId, t.deliveryId),
    index('ix_webhook_inbox_org_received').on(t.orgId, t.receivedAt),
  ],
);

export const workItem = connectSchema.table(
  'work_item',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    integrationId: text('integration_id').notNull(),
    provider: text('provider').notNull(),
    repo: text('repo').notNull(),
    externalId: text('external_id').notNull(),
    externalNumber: integer('external_number').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    bodyDataRef: text('body_data_ref').notNull(),
    authorExternalId: text('author_external_id').notNull(),
    state: text('state').notNull().default('open'),
    assignees: jsonb('assignees')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    labels: jsonb('labels')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    headBranch: text('head_branch'),
    baseBranch: text('base_branch'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_work_item', columns: [t.id] }),
    idCheck(t.id, 'itm'),
    idCheck(t.orgId, 'org'),
    idCheck(t.integrationId, 'int'),
    foreignKey({
      name: 'fk_work_item_integration',
      columns: [t.integrationId],
      foreignColumns: [externalIntegration.id],
    }),
    check('ck_work_item_provider', sql`${t.provider} in ('github', 'gitlab', 'jira', 'custom')`),
    check('ck_work_item_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_work_item_external_id_length',
      sql`char_length(${t.externalId}) >= 1 and char_length(${t.externalId}) <= 256`,
    ),
    check('ck_work_item_external_number_positive', sql`${t.externalNumber} >= 1`),
    check('ck_work_item_kind', sql`${t.kind} in ('issue', 'pull_request')`),
    check('ck_work_item_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 500`),
    check('ck_work_item_body_data_ref_prefix', sql`${t.bodyDataRef} like 'ref://%'`),
    check(
      'ck_work_item_author_length',
      sql`char_length(${t.authorExternalId}) >= 1 and char_length(${t.authorExternalId}) <= 200`,
    ),
    check('ck_work_item_state', sql`${t.state} in ('open', 'closed', 'merged')`),
    check('ck_work_item_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_work_item_org_integration_external').on(t.orgId, t.integrationId, t.repo, t.kind, t.externalId),
    index('ix_work_item_org_repo_number').on(t.orgId, t.repo, t.externalNumber),
  ],
);

export const discussion = connectSchema.table(
  'discussion',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    integrationId: text('integration_id').notNull(),
    workItemId: text('work_item_id').notNull(),
    externalThreadId: text('external_thread_id').notNull(),
    topic: text('topic').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_discussion', columns: [t.id] }),
    idCheck(t.id, 'dsc'),
    idCheck(t.orgId, 'org'),
    idCheck(t.integrationId, 'int'),
    idCheck(t.workItemId, 'itm'),
    foreignKey({
      name: 'fk_discussion_integration',
      columns: [t.integrationId],
      foreignColumns: [externalIntegration.id],
    }),
    foreignKey({
      name: 'fk_discussion_work_item',
      columns: [t.workItemId],
      foreignColumns: [workItem.id],
    }),
    check(
      'ck_discussion_external_thread_length',
      sql`char_length(${t.externalThreadId}) >= 1 and char_length(${t.externalThreadId}) <= 256`,
    ),
    check('ck_discussion_topic_length', sql`char_length(${t.topic}) >= 1 and char_length(${t.topic}) <= 500`),
    check('ck_discussion_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_discussion_org_work_item_thread').on(t.orgId, t.workItemId, t.externalThreadId),
  ],
);

export const discussionMessage = connectSchema.table(
  'discussion_message',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    discussionId: text('discussion_id').notNull(),
    externalMessageId: text('external_message_id').notNull(),
    authorExternalId: text('author_external_id').notNull(),
    messageKind: text('message_kind').notNull().default('comment'),
    reviewState: text('review_state'),
    bodyDataRef: text('body_data_ref').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_discussion_message', columns: [t.id] }),
    idCheck(t.id, 'msg'),
    idCheck(t.orgId, 'org'),
    idCheck(t.discussionId, 'dsc'),
    foreignKey({
      name: 'fk_discussion_message_discussion',
      columns: [t.discussionId],
      foreignColumns: [discussion.id],
    }),
    check(
      'ck_discussion_message_external_id_length',
      sql`char_length(${t.externalMessageId}) >= 1 and char_length(${t.externalMessageId}) <= 256`,
    ),
    check(
      'ck_discussion_message_author_length',
      sql`char_length(${t.authorExternalId}) >= 1 and char_length(${t.authorExternalId}) <= 200`,
    ),
    check('ck_discussion_message_kind', sql`${t.messageKind} in ('comment', 'review')`),
    check(
      'ck_discussion_message_review_state',
      sql`${t.reviewState} is null or ${t.reviewState} in ('APPROVED', 'CHANGES_REQUESTED', 'COMMENTED')`,
    ),
    check('ck_discussion_message_body_data_ref_prefix', sql`${t.bodyDataRef} like 'ref://%'`),
    check('ck_discussion_message_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_discussion_message_org_discussion_external').on(t.orgId, t.discussionId, t.externalMessageId),
    index('ix_discussion_message_org_discussion').on(t.orgId, t.discussionId),
  ],
);
