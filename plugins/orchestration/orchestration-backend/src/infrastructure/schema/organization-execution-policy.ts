import type { TeamExecutionPolicy as Policy } from '@fasrun/plugin-orchestration-common';
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, integer, jsonb, text, timestamp } from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const organizationExecutionPolicy = orchestrationSchema.table(
  'organization_execution_policy',
  {
    autopilot: jsonb('autopilot').$type<NonNullable<Policy['autopilot']>>().notNull().default({}),
    id: text('id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    createdBy: text('created_by').notNull(),
    orgId: text('org_id').primaryKey(),
    orgMaxConcurrency: integer('org_max_concurrency').notNull().default(16),
    defaultTeamMaxConcurrency: integer('default_team_max_concurrency').notNull().default(4),
    budgetDowngradeThresholdPct: integer('budget_downgrade_threshold_pct').notNull().default(95),
    allowP1BudgetExempt: boolean('allow_p1_budget_exempt').notNull().default(true),
    defaultL1EscalationMinutes: integer('default_l1_escalation_minutes').notNull().default(30),
    maxL1EscalationMinutes: integer('max_l1_escalation_minutes').notNull().default(240),
    defaultL2EscalationMinutes: integer('default_l2_escalation_minutes').notNull().default(60),
    maxL2EscalationMinutes: integer('max_l2_escalation_minutes').notNull().default(1440),
    maxPendingDecisionsCap: integer('max_pending_decisions_cap'),
    minNodeVersion: text('min_node_version'),
    recommendedNodeVersion: text('recommended_node_version'),
    maxNodeVersion: text('max_node_version'),
    traceRetentionDays: integer('trace_retention_days').notNull().default(30),
    version: integer('version').notNull().default(1),
    updatedByMemberId: text('updated_by_member_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check('ck_organization_execution_autopilot', sql`jsonb_typeof(autopilot) = 'object'`),
    idCheck(t.id, 'oep'),
    check('ck_org_execution_org_max_concurrency', sql`${t.orgMaxConcurrency} BETWEEN 1 AND 500`),
    check(
      'ck_org_execution_default_team_max_concurrency',
      sql`${t.defaultTeamMaxConcurrency} BETWEEN 1 AND ${t.orgMaxConcurrency}`,
    ),
    check('ck_org_execution_budget_downgrade_threshold_pct', sql`${t.budgetDowngradeThresholdPct} BETWEEN 50 AND 100`),
    check('ck_org_execution_default_l1_escalation_minutes', sql`${t.defaultL1EscalationMinutes} BETWEEN 5 AND 1440`),
    check(
      'ck_org_execution_max_l1_escalation_minutes',
      sql`${t.maxL1EscalationMinutes} BETWEEN ${t.defaultL1EscalationMinutes} AND 1440`,
    ),
    check(
      'ck_org_execution_default_l2_escalation_minutes',
      sql`${t.defaultL2EscalationMinutes} BETWEEN 5 AND 2880 AND ${t.defaultL2EscalationMinutes} > ${t.defaultL1EscalationMinutes}`,
    ),
    check(
      'ck_org_execution_max_l2_escalation_minutes',
      sql`${t.maxL2EscalationMinutes} BETWEEN ${t.defaultL2EscalationMinutes} AND 2880 AND ${t.maxL2EscalationMinutes} > ${t.maxL1EscalationMinutes}`,
    ),
    check(
      'ck_org_execution_max_pending_decisions_cap',
      sql`${t.maxPendingDecisionsCap} IS NULL OR ${t.maxPendingDecisionsCap} >= 1`,
    ),
    check(
      'ck_org_execution_min_node_version',
      sql`${t.minNodeVersion} IS NULL OR ${t.minNodeVersion} ~ '^v?[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?([+][0-9A-Za-z.-]+)?$'`,
    ),
    check(
      'ck_org_execution_recommended_node_version',
      sql`${t.recommendedNodeVersion} IS NULL OR ${t.recommendedNodeVersion} ~ '^v?[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?([+][0-9A-Za-z.-]+)?$'`,
    ),
    check(
      'ck_org_execution_max_node_version',
      sql`${t.maxNodeVersion} IS NULL OR ${t.maxNodeVersion} ~ '^v?[0-9]+[.][0-9]+[.][0-9]+(-[0-9A-Za-z.-]+)?([+][0-9A-Za-z.-]+)?$'`,
    ),
    check('ck_org_execution_trace_retention_days', sql`${t.traceRetentionDays} BETWEEN 7 AND 365`),
    check('ck_org_execution_version', sql`${t.version} >= 1`),
  ],
);
