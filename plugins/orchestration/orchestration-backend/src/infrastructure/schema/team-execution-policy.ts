import type { TeamExecutionPolicy as Policy } from '@fasrun/plugin-orchestration-common';
import type { TeamExecutionPolicy } from '@fasrun/plugin-orchestration-common';
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, integer, jsonb, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const teamExecutionPolicy = orchestrationSchema.table(
  'team_execution_policy',
  {
    autopilot: jsonb('autopilot').$type<NonNullable<Policy['autopilot']>>().notNull().default({}),
    id: text('id').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    teamMaxConcurrency: integer('team_max_concurrency'),
    defaultEnvTemplateId: text('default_env_template_id'),
    defaultPriority: text('default_priority').$type<TeamExecutionPolicy['defaultPriority']>().notNull().default('P2'),
    budgetDowngradeExemptP1: boolean('budget_downgrade_exempt_p1').notNull().default(true),
    l1EscalationMinutes: integer('l1_escalation_minutes').notNull().default(30),
    l2EscalationMinutes: integer('l2_escalation_minutes').notNull().default(60),
    preferredNodeLabels: jsonb('preferred_node_labels').$type<string[]>().notNull().default([]),
    updatedByMemberId: text('updated_by_member_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('ck_team_execution_autopilot', sql`jsonb_typeof(autopilot) = 'object'`),
    primaryKey({ name: 'pk_team_execution_policy', columns: [t.orgId, t.teamId] }),
    idCheck(t.id, 'tep'),
    check('ck_team_execution_policy_concurrency', sql`${t.teamMaxConcurrency} IS NULL OR ${t.teamMaxConcurrency} >= 1`),
    check(
      'ck_team_execution_policy_env_template',
      sql`${t.defaultEnvTemplateId} IS NULL OR ${t.defaultEnvTemplateId} ~ '^env_[0-9A-HJKMNP-TV-Z]{26}$'`,
    ),
    check('ck_team_execution_policy_priority', sql`${t.defaultPriority} IN ('P1','P2','P3')`),
    check('ck_team_execution_policy_l1', sql`${t.l1EscalationMinutes} BETWEEN 5 AND 1440`),
    check('ck_team_execution_policy_l2', sql`${t.l2EscalationMinutes} BETWEEN 5 AND 2880`),
    check('ck_team_execution_policy_labels', sql`jsonb_typeof(${t.preferredNodeLabels})='array'`),
  ],
);
