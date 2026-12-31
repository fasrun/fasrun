// Hierarchical budget policies and release approval tables in governance schema (SF-8 T001, D-1, R-governance-001).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { governanceSchema } from './schema.js';

export const budgetPolicy = governanceSchema.table(
  'budget_policy',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    parentPolicyId: text('parent_policy_id'),
    currency: text('currency').notNull().default('USD'),
    monthlyLimit: numeric('monthly_limit', { precision: 18, scale: 6 }).notNull(),
    mode: text('mode').notNull().default('warn_only'),
    warnThresholdPct: integer('warn_threshold_pct').notNull().default(80),
    hardThresholdPct: integer('hard_threshold_pct').notNull().default(100),
    downgradeModelProfile: text('downgrade_model_profile'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_budget_policy', columns: [t.id] }),
    idCheck(t.id, 'bdg'),
    idCheck(t.orgId, 'org'),
    check('ck_budget_policy_scope_type', sql`${t.scopeType} in ('organization', 'team', 'project', 'member')`),
    check(
      'ck_budget_policy_scope_ref_id_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 200`,
    ),
    check(
      'ck_budget_policy_currency_length',
      sql`char_length(${t.currency}) >= 3 and char_length(${t.currency}) <= 10`,
    ),
    check('ck_budget_policy_monthly_limit_positive', sql`${t.monthlyLimit} > 0`),
    check('ck_budget_policy_mode', sql`${t.mode} in ('warn_only', 'hard_limit')`),
    check('ck_budget_policy_warn_pct', sql`${t.warnThresholdPct} >= 1 and ${t.warnThresholdPct} <= 100`),
    check('ck_budget_policy_hard_pct', sql`${t.hardThresholdPct} >= 1 and ${t.hardThresholdPct} <= 100`),
    check(
      'ck_budget_policy_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    uniqueIndex('uq_budget_policy_org_scope').on(t.orgId, t.scopeType, t.scopeRefId),
    index('ix_budget_policy_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const budgetRelease = governanceSchema.table(
  'budget_release',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    executionId: text('execution_id').notNull(),
    budgetPolicyId: text('budget_policy_id').notNull(),
    requestedBy: text('requested_by').notNull(),
    approvedBy: text('approved_by'),
    status: text('status').notNull().default('pending'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_budget_release', columns: [t.id] }),
    foreignKey({
      name: 'fk_budget_release_budget_policy_id',
      columns: [t.budgetPolicyId],
      foreignColumns: [budgetPolicy.id],
    }),
    idCheck(t.id, 'brl'),
    idCheck(t.orgId, 'org'),
    check('ck_budget_release_work_id_length', sql`char_length(${t.workId}) >= 1 and char_length(${t.workId}) <= 200`),
    check(
      'ck_budget_release_execution_id_length',
      sql`char_length(${t.executionId}) >= 1 and char_length(${t.executionId}) <= 200`,
    ),
    check(
      'ck_budget_release_requested_by_length',
      sql`char_length(${t.requestedBy}) >= 1 and char_length(${t.requestedBy}) <= 200`,
    ),
    check('ck_budget_release_status', sql`${t.status} in ('pending', 'approved', 'rejected')`),
    check(
      'ck_budget_release_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    uniqueIndex('uq_budget_release_pending_execution')
      .on(t.orgId, t.workId, t.executionId)
      .where(sql`${t.status} = 'pending' AND ${t.executionId} IS NOT NULL`),
    index('ix_budget_release_org_status').on(t.orgId, t.status),
    index('ix_budget_release_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);
