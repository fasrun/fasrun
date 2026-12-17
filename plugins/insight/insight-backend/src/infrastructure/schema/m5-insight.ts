// Drizzle schema for M5 daily multi-dimensional attribution (usage_attribution_daily) and lightweight work feedback (work_feedback) (SF-9 T007, D-7, R-insight-005).
// Strictly separated from OpenTelemetry operational observability tables (telemetry.ts).
import { idCheck } from '@fasrun/backend-defaults';
import type { UsageActivityEntry } from '@fasrun/plugin-insight-common';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, numeric, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { insightSchema } from './schema.js';

export const usageAttributionDaily = insightSchema.table(
  'usage_attribution_daily',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    projectId: text('project_id').notNull(),
    repo: text('repo').notNull(),
    triggerMemberId: text('trigger_member_id').notNull(),
    triggerRoleCode: text('trigger_role_code').notNull(),
    ticketKey: text('ticket_key').notNull().default(''),
    ticketRef: text('ticket_ref'),
    metricDate: text('metric_date').notNull(),
    receivedWorkCount: integer('received_work_count').notNull().default(0),
    specConfirmedWorkCount: integer('spec_confirmed_work_count').notNull().default(0),
    executionCompletedWorkCount: integer('execution_completed_work_count').notNull().default(0),
    acceptedWorkCount: integer('accepted_work_count').notNull().default(0),
    completedWorkCount: integer('completed_work_count').notNull().default(0),
    systemCompletedWorkCount: integer('system_completed_work_count').notNull().default(0),
    mergedPrCount: integer('merged_pr_count').notNull().default(0),
    estimatedSavedHours: numeric('estimated_saved_hours').notNull().default('0'),
    teamApiCostUsd: numeric('team_api_cost_usd', { precision: 18, scale: 6 }).notNull().default('0'),
    personalSubscriptionCalls: integer('personal_subscription_calls').notNull().default(0),
    entryChannelCounts: jsonb('entry_channel_counts')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    workTypeCounts: jsonb('work_type_counts')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    activeMemberIds: jsonb('active_member_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    activityEntries: jsonb('activity_entries')
      .$type<UsageActivityEntry[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_usage_attribution_daily', columns: [t.id] }),
    idCheck(t.id, 'uad'),
    idCheck(t.orgId, 'org'),
    idCheck(t.teamId, 'tem'),
    check(
      'ck_usage_attribution_daily_project_id_length',
      sql`char_length(${t.projectId}) >= 1 and char_length(${t.projectId}) <= 128`,
    ),
    check('ck_usage_attribution_daily_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 200`),
    check(
      'ck_usage_attribution_daily_trigger_member_length',
      sql`char_length(${t.triggerMemberId}) >= 1 and char_length(${t.triggerMemberId}) <= 64`,
    ),
    check(
      'ck_usage_attribution_daily_trigger_role_length',
      sql`char_length(${t.triggerRoleCode}) >= 1 and char_length(${t.triggerRoleCode}) <= 64`,
    ),
    check('ck_usage_attribution_daily_ticket_key_length', sql`char_length(${t.ticketKey}) <= 128`),
    check(
      'ck_usage_attribution_daily_ticket_ref_length',
      sql`${t.ticketRef} is null or char_length(${t.ticketRef}) <= 128`,
    ),
    check('ck_usage_attribution_daily_metric_date', sql`${t.metricDate} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`),
    check(
      'ck_usage_attribution_daily_counts_non_negative',
      sql`${t.receivedWorkCount} >= 0 and ${t.specConfirmedWorkCount} >= 0 and ${t.executionCompletedWorkCount} >= 0 and ${t.acceptedWorkCount} >= 0 and ${t.completedWorkCount} >= 0 and ${t.systemCompletedWorkCount} >= 0 and ${t.mergedPrCount} >= 0 and ${t.personalSubscriptionCalls} >= 0`,
    ),
    check('ck_usage_attribution_daily_hours_non_negative', sql`${t.estimatedSavedHours} >= 0`),
    check('ck_usage_attribution_daily_cost_non_negative', sql`${t.teamApiCostUsd} >= 0`),
    check('ck_usage_attribution_daily_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_usage_attribution_daily_key').on(
      t.orgId,
      t.teamId,
      t.projectId,
      t.repo,
      t.triggerMemberId,
      t.ticketKey,
      t.metricDate,
    ),
    index('ix_usage_attribution_daily_org_date').on(t.orgId, t.metricDate),
    index('ix_usage_attribution_daily_org_team_date').on(t.orgId, t.teamId, t.metricDate),
  ],
);

export const workFeedback = insightSchema.table(
  'work_feedback',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    workId: text('work_id').notNull(),
    memberId: text('member_id').notNull(),
    rating: text('rating').notNull(),
    comment: text('comment'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_work_feedback', columns: [t.id] }),
    idCheck(t.id, 'wfb'),
    idCheck(t.orgId, 'org'),
    idCheck(t.teamId, 'tem'),
    idCheck(t.workId, 'wrk'),
    check(
      'ck_work_feedback_member_id_length',
      sql`char_length(${t.memberId}) >= 1 and char_length(${t.memberId}) <= 64`,
    ),
    check('ck_work_feedback_rating', sql`${t.rating} in ('satisfied', 'unsatisfied')`),
    check('ck_work_feedback_comment_length', sql`${t.comment} is null or char_length(${t.comment}) <= 500`),
    check('ck_work_feedback_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_work_feedback_org_work_member').on(t.orgId, t.workId, t.memberId),
    index('ix_work_feedback_org_team_created').on(t.orgId, t.teamId, t.createdAt),
    index('ix_work_feedback_org_work').on(t.orgId, t.workId),
  ],
);
