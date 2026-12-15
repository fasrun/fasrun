// Outbound idempotent writeback receipt and reconciliation cursor tables (SF-5 T009, D-9, R-connect-003, R-connect-004).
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

export const writebackReceipt = connectSchema.table(
  'writeback_receipt',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    integrationId: text('integration_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    actionKind: text('action_kind').notNull(),
    repo: text('repo').notNull(),
    externalObjectId: text('external_object_id').notNull(),
    externalNumber: integer('external_number'),
    responseSummary: jsonb('response_summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_writeback_receipt', columns: [t.id] }),
    idCheck(t.id, 'wbk'),
    idCheck(t.orgId, 'org'),
    idCheck(t.integrationId, 'int'),
    foreignKey({
      name: 'fk_writeback_receipt_integration',
      columns: [t.integrationId],
      foreignColumns: [externalIntegration.id],
    }),
    check(
      'ck_writeback_receipt_idempotency_key_length',
      sql`char_length(${t.idempotencyKey}) >= 1 and char_length(${t.idempotencyKey}) <= 256`,
    ),
    check(
      'ck_writeback_receipt_action_kind',
      sql`${t.actionKind} in ('issue_comment', 'issue_transition', 'pull_request_create', 'pull_request_reviewers', 'code_pull_request_create', 'pull_request_enqueue_merge_queue', 'pull_request_serial_rebase_merge')`,
    ),
    check('ck_writeback_receipt_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_writeback_receipt_external_object_length',
      sql`char_length(${t.externalObjectId}) >= 1 and char_length(${t.externalObjectId}) <= 256`,
    ),
    check('ck_writeback_receipt_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_writeback_receipt_org_idempotency_key').on(t.orgId, t.idempotencyKey),
    index('ix_writeback_receipt_org_integration').on(t.orgId, t.integrationId),
  ],
);

export const reconciliationCursor = connectSchema.table(
  'reconciliation_cursor',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    integrationId: text('integration_id').notNull(),
    repo: text('repo').notNull(),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }).notNull(),
    lastRunStatus: text('last_run_status').notNull().default('idle'),
    lastRunEventsEmitted: integer('last_run_events_emitted').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_reconciliation_cursor', columns: [t.id] }),
    idCheck(t.id, 'rec'),
    idCheck(t.orgId, 'org'),
    idCheck(t.integrationId, 'int'),
    foreignKey({
      name: 'fk_reconciliation_cursor_integration',
      columns: [t.integrationId],
      foreignColumns: [externalIntegration.id],
    }),
    check('ck_reconciliation_cursor_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check('ck_reconciliation_cursor_status', sql`${t.lastRunStatus} in ('idle', 'ok', 'failed')`),
    check('ck_reconciliation_cursor_events_nonneg', sql`${t.lastRunEventsEmitted} >= 0`),
    check('ck_reconciliation_cursor_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_reconciliation_cursor_org_integration_repo').on(t.orgId, t.integrationId, t.repo),
  ],
);
