import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { primaryKey, check, integer, jsonb, text, timestamp, index } from 'drizzle-orm/pg-core';
import { governanceSchema } from './schema.js';
export const asyncTask = governanceSchema.table(
  'async_task',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull().default(''),
    ownerMemberId: text('owner_member_id').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    status: text('status').notNull(),
    progress: integer('progress').notNull().default(0),
    summary: text('summary').notNull().default(''),
    errorCode: text('error_code'),
    resultMetaJson: jsonb('result_meta_json').notNull().default({}),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'pk_async_task', columns: [t.id] }),
    idCheck(t.id, 'atk'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_async_task_kind',
      sql`kind in ('audit_export','connector_reconcile','config_bundle_apply','config_bundle_rollback','notification_retry')`,
    ),
    check('ck_async_task_title', sql`char_length(trim(title)) BETWEEN 1 AND 160`),
    check('ck_async_task_status', sql`status in ('queued','running','succeeded','failed','cancelled')`),
    check('ck_async_task_progress', sql`progress BETWEEN 0 AND 100`),
    check('ck_async_task_result_meta_json', sql`jsonb_typeof(result_meta_json) = 'object'`),
    check('ck_async_task_version_positive', sql`version >= 1`),
    index('ix_async_task_owner').on(t.orgId, t.ownerMemberId, t.createdAt.desc()),
    index('ix_async_task_status').on(t.orgId, t.status, t.updatedAt.desc()),
  ],
);
export const configBundleSnapshot = governanceSchema.table(
  'config_bundle_snapshot',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    label: text('label').notNull(),
    bundleJson: jsonb('bundle_json').notNull(),
    diffSummaryJson: jsonb('diff_summary_json').notNull().default({}),
    appliedBy: text('applied_by').notNull(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'pk_config_bundle_snapshot', columns: [t.id] }),
    idCheck(t.id, 'cbs'),
    idCheck(t.orgId, 'org'),
    check('ck_config_bundle_snapshot_label', sql`char_length(trim(label)) BETWEEN 1 AND 160`),
    check('ck_config_bundle_snapshot_bundle_json', sql`jsonb_typeof(bundle_json) = 'object'`),
    check('ck_config_bundle_snapshot_diff_summary_json', sql`jsonb_typeof(diff_summary_json) = 'object'`),
    check('ck_config_bundle_snapshot_version_positive', sql`version >= 1`),
    index('ix_config_bundle_snapshot_org').on(t.orgId, t.createdAt.desc()),
  ],
);
