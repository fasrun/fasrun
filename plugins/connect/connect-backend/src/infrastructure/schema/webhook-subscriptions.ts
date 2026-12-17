// CloudEvents 1.0 external webhook subscriptions (envelope-encrypted signing secret) and durable delivery tracking tables (SF-9 T005, D-5, R-connect-009.S2).
import { idCheck } from '@fasrun/backend-defaults';
import type { CloudEventEnvelope } from '@fasrun/plugin-connect-common';
import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { connectSchema } from './schema.js';

export const webhookSubscription = connectSchema.table(
  'webhook_subscription',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    targetUrl: text('target_url').notNull(),
    eventTypes: jsonb('event_types')
      .$type<string[]>()
      .notNull()
      .default(sql`'["dev.fasrun.work.status.changed"]'::jsonb`),
    enabled: boolean('enabled').notNull().default(true),
    secretMasterKeyId: text('secret_master_key_id').notNull(),
    secretEncryptedDek: text('secret_encrypted_dek').notNull(),
    secretDekIv: text('secret_dek_iv').notNull(),
    secretDekAuthTag: text('secret_dek_auth_tag').notNull(),
    secretCiphertext: text('secret_ciphertext').notNull(),
    secretIv: text('secret_iv').notNull(),
    secretAuthTag: text('secret_auth_tag').notNull(),
    secretFingerprint: text('secret_fingerprint').notNull(),
    maxAttempts: integer('max_attempts').notNull().default(5),
    initialBackoffMs: integer('initial_backoff_ms').notNull().default(1000),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_webhook_subscription', columns: [t.id] }),
    idCheck(t.id, 'whs'),
    idCheck(t.orgId, 'org'),
    check('ck_webhook_subscription_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check(
      'ck_webhook_subscription_target_url_length',
      sql`char_length(${t.targetUrl}) >= 8 and char_length(${t.targetUrl}) <= 2048`,
    ),
    check(
      'ck_webhook_subscription_master_key_id_length',
      sql`char_length(${t.secretMasterKeyId}) >= 1 and char_length(${t.secretMasterKeyId}) <= 64`,
    ),
    check('ck_webhook_subscription_encrypted_dek_nonempty', sql`char_length(${t.secretEncryptedDek}) >= 1`),
    check('ck_webhook_subscription_dek_iv_nonempty', sql`char_length(${t.secretDekIv}) >= 1`),
    check('ck_webhook_subscription_dek_auth_tag_nonempty', sql`char_length(${t.secretDekAuthTag}) >= 1`),
    check('ck_webhook_subscription_ciphertext_nonempty', sql`char_length(${t.secretCiphertext}) >= 1`),
    check('ck_webhook_subscription_iv_nonempty', sql`char_length(${t.secretIv}) >= 1`),
    check('ck_webhook_subscription_auth_tag_nonempty', sql`char_length(${t.secretAuthTag}) >= 1`),
    check(
      'ck_webhook_subscription_fingerprint_length',
      sql`char_length(${t.secretFingerprint}) >= 1 and char_length(${t.secretFingerprint}) <= 128`,
    ),
    check('ck_webhook_subscription_max_attempts_range', sql`${t.maxAttempts} >= 1 and ${t.maxAttempts} <= 20`),
    check(
      'ck_webhook_subscription_initial_backoff_range',
      sql`${t.initialBackoffMs} >= 10 and ${t.initialBackoffMs} <= 60000`,
    ),
    check('ck_webhook_subscription_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_webhook_subscription_org_name').on(t.orgId, t.name),
    index('ix_webhook_subscription_org_enabled').on(t.orgId, t.enabled),
  ],
);

export const webhookDelivery = connectSchema.table(
  'webhook_delivery',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    subscriptionId: text('subscription_id').notNull(),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    workId: text('work_id'),
    cloudEventPayload: jsonb('cloudevent_payload').$type<CloudEventEnvelope<Record<string, unknown>>>().notNull(),
    status: text('status').notNull().default('pending'),
    attemptCount: integer('attempt_count').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    lastStatusCode: integer('last_status_code'),
    lastError: text('last_error'),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    workflowId: text('workflow_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_webhook_delivery', columns: [t.id] }),
    idCheck(t.id, 'whd'),
    idCheck(t.orgId, 'org'),
    idCheck(t.subscriptionId, 'whs'),
    foreignKey({
      name: 'fk_webhook_delivery_subscription',
      columns: [t.subscriptionId],
      foreignColumns: [webhookSubscription.id],
    }),
    check(
      'ck_webhook_delivery_event_id_length',
      sql`char_length(${t.eventId}) >= 1 and char_length(${t.eventId}) <= 128`,
    ),
    check(
      'ck_webhook_delivery_event_type_length',
      sql`char_length(${t.eventType}) >= 1 and char_length(${t.eventType}) <= 128`,
    ),
    check('ck_webhook_delivery_status', sql`${t.status} in ('pending', 'retrying', 'delivered', 'failed')`),
    check('ck_webhook_delivery_attempt_count_nonneg', sql`${t.attemptCount} >= 0`),
    check('ck_webhook_delivery_max_attempts_range', sql`${t.maxAttempts} >= 1 and ${t.maxAttempts} <= 20`),
    check('ck_webhook_delivery_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_webhook_delivery_org_sub_event').on(t.orgId, t.subscriptionId, t.eventId),
    index('ix_webhook_delivery_org_status').on(t.orgId, t.status),
  ],
);
