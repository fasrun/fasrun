// Drizzle schema for orchestration.schedule_rule (SF-8 T004, D-4, R-orchestration-010.S1).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const scheduleRule = orchestrationSchema.table(
  'schedule_rule',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    projectId: text('project_id').notNull(),
    repo: text('repo').notNull(),
    name: text('name').notNull(),
    cronExpr: text('cron_expr').notNull(),
    timezone: text('timezone').notNull().default('Asia/Shanghai'),
    processTemplateId: text('process_template_id'),
    serviceAccountId: text('service_account_id').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    preAuthorizedBy: text('pre_authorized_by').notNull(),
    preAuthorizationRecordId: text('pre_authorization_record_id').notNull(),
    lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
    lastWorkId: text('last_work_id'),
    lastSkipReason: text('last_skip_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_schedule_rule', columns: [t.id] }),
    idCheck(t.id, 'scr'),
    idCheck(t.orgId, 'org'),
    idCheck(t.teamId, 'tem'),
    idCheck(t.serviceAccountId, 'sac'),
    idCheck(t.preAuthorizationRecordId, 'auth'),
    check(
      'ck_schedule_rule_project_id_length',
      sql`char_length(${t.projectId}) >= 1 and char_length(${t.projectId}) <= 128`,
    ),
    check('ck_schedule_rule_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check('ck_schedule_rule_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check(
      'ck_schedule_rule_cron_expr_length',
      sql`char_length(${t.cronExpr}) >= 5 and char_length(${t.cronExpr}) <= 100`,
    ),
    check(
      'ck_schedule_rule_timezone_length',
      sql`char_length(${t.timezone}) >= 1 and char_length(${t.timezone}) <= 80`,
    ),
    check(
      'ck_schedule_rule_pre_authorized_by_length',
      sql`char_length(${t.preAuthorizedBy}) >= 1 and char_length(${t.preAuthorizedBy}) <= 128`,
    ),
    check('ck_schedule_rule_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_schedule_rule_org_team_name').on(t.orgId, t.teamId, t.name),
    index('ix_schedule_rule_org_enabled').on(t.orgId, t.enabled),
  ],
);
