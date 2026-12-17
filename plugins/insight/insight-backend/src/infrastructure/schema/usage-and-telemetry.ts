// Drizzle schema for customer-side usage insights and 3-level product telemetry (SF-8 T007, D-7, R-insight-003, R-insight-004).
// Strictly separated from OpenTelemetry operational observability tables (telemetry.ts).
import { idCheck } from '@fasrun/backend-defaults';
import type { GateResponseSample, TelemetryReportPayload, UsageAttributionEntry } from '@fasrun/plugin-insight-common';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, numeric, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { insightSchema } from './schema.js';

export const usageDailyRollup = insightSchema.table(
  'usage_daily_rollup',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    projectId: text('project_id').notNull(),
    metricDate: text('metric_date').notNull(),
    completedWorkCount: integer('completed_work_count').notNull().default(0),
    systemCompletedCount: integer('system_completed_count').notNull().default(0),
    totalClosedWorkCount: integer('total_closed_work_count').notNull().default(0),
    needsHumanCount: integer('needs_human_count').notNull().default(0),
    humanTakeoverCount: integer('human_takeover_count').notNull().default(0),
    mergedPrCount: integer('merged_pr_count').notNull().default(0),
    specConfirmedCount: integer('spec_confirmed_count').notNull().default(0),
    specModifiedAfterConfirmCount: integer('spec_modified_after_confirm_count').notNull().default(0),
    estimatedSavedHours: numeric('estimated_saved_hours').notNull().default('0'),
    teamApiCostUsd: numeric('team_api_cost_usd').notNull().default('0'),
    personalSubscriptionCalls: integer('personal_subscription_calls').notNull().default(0),
    activeMemberCount: integer('active_member_count').notNull().default(0),
    activeMemberIds: jsonb('active_member_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    entryChannelCounts: jsonb('entry_channel_counts')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    workTypeCounts: jsonb('work_type_counts')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    gateResponseSamples: jsonb('gate_response_samples')
      .$type<GateResponseSample[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    attributionEntries: jsonb('attribution_entries')
      .$type<UsageAttributionEntry[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_usage_daily_rollup', columns: [t.id] }),
    idCheck(t.id, 'udr'),
    idCheck(t.orgId, 'org'),
    idCheck(t.teamId, 'tem'),
    check(
      'ck_usage_daily_rollup_project_id_length',
      sql`char_length(${t.projectId}) >= 1 and char_length(${t.projectId}) <= 128`,
    ),
    check('ck_usage_daily_rollup_metric_date', sql`${t.metricDate} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`),
    check(
      'ck_usage_daily_rollup_counts_non_negative',
      sql`${t.completedWorkCount} >= 0 and ${t.systemCompletedCount} >= 0 and ${t.totalClosedWorkCount} >= 0 and ${t.needsHumanCount} >= 0 and ${t.humanTakeoverCount} >= 0 and ${t.mergedPrCount} >= 0 and ${t.specConfirmedCount} >= 0 and ${t.specModifiedAfterConfirmCount} >= 0 and ${t.personalSubscriptionCalls} >= 0 and ${t.activeMemberCount} >= 0`,
    ),
    check('ck_usage_daily_rollup_hours_non_negative', sql`${t.estimatedSavedHours} >= 0`),
    check('ck_usage_daily_rollup_cost_non_negative', sql`${t.teamApiCostUsd} >= 0`),
    check('ck_usage_daily_rollup_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_usage_daily_rollup_org_team_proj_date').on(t.orgId, t.teamId, t.projectId, t.metricDate),
    index('ix_usage_daily_rollup_org_date').on(t.orgId, t.metricDate),
  ],
);

export const hoursBaseline = insightSchema.table(
  'hours_baseline',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workType: text('work_type').notNull(),
    workScale: text('work_scale').notNull(),
    baselineHours: numeric('baseline_hours').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_hours_baseline', columns: [t.id] }),
    idCheck(t.id, 'hbl'),
    idCheck(t.orgId, 'org'),
    check('ck_hours_baseline_work_type', sql`${t.workType} in ('feature', 'bug', 'maintenance', 'exploration')`),
    check('ck_hours_baseline_work_scale', sql`${t.workScale} in ('xs', 's', 'm', 'l', 'xl')`),
    check('ck_hours_baseline_hours_positive', sql`${t.baselineHours} > 0 and ${t.baselineHours} <= 200`),
    check('ck_hours_baseline_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_hours_baseline_org_type_scale').on(t.orgId, t.workType, t.workScale),
  ],
);

// Append-only product analytics table (no free-text columns; UPDATE/DELETE forbidden via trigger; 90-day retention).
export const productEvent = insightSchema.table(
  'product_event',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    eventName: text('event_name').notNull(),
    actorId: text('actor_id'),
    teamId: text('team_id'),
    workId: text('work_id'),
    channel: text('channel').notNull(),
    workType: text('work_type'),
    workScale: text('work_scale'),
    roleCode: text('role_code'),
    resultCode: text('result_code').notNull().default('ok'),
    feedbackRating: text('feedback_rating'),
    durationMs: integer('duration_ms'),
    tokenCount: integer('token_count'),
    numericValue: numeric('numeric_value'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_product_event', columns: [t.id] }),
    idCheck(t.id, 'pev'),
    idCheck(t.orgId, 'org'),
    check('ck_product_event_name_length', sql`char_length(${t.eventName}) >= 1 and char_length(${t.eventName}) <= 64`),
    check('ck_product_event_actor_id_length', sql`${t.actorId} is null or char_length(${t.actorId}) <= 64`),
    check('ck_product_event_team_id_length', sql`${t.teamId} is null or char_length(${t.teamId}) <= 64`),
    check('ck_product_event_work_id_length', sql`${t.workId} is null or char_length(${t.workId}) <= 64`),
    check(
      'ck_product_event_channel',
      sql`${t.channel} in ('workbench', 'jira', 'github', 'feishu', 'cli', 'mcp', 'schedule', 'api')`,
    ),
    check(
      'ck_product_event_work_type',
      sql`${t.workType} is null or ${t.workType} in ('feature', 'bug', 'maintenance', 'exploration')`,
    ),
    check('ck_product_event_work_scale', sql`${t.workScale} is null or ${t.workScale} in ('xs', 's', 'm', 'l', 'xl')`),
    check(
      'ck_product_event_role_code',
      sql`${t.roleCode} is null or ${t.roleCode} in ('org_admin', 'team_lead', 'member', 'viewer', 'platform_admin', 'platform_auditor', 'operator', 'service_account')`,
    ),
    check(
      'ck_product_event_result_code',
      sql`${t.resultCode} in ('ok', 'needs_human', 'rejected', 'failed', 'cancelled')`,
    ),
    check(
      'ck_product_event_feedback_rating',
      sql`${t.feedbackRating} is null or ${t.feedbackRating} in ('satisfied', 'unsatisfied')`,
    ),
    check('ck_product_event_duration_non_negative', sql`${t.durationMs} is null or ${t.durationMs} >= 0`),
    check('ck_product_event_token_non_negative', sql`${t.tokenCount} is null or ${t.tokenCount} >= 0`),
    check('ck_product_event_numeric_non_negative', sql`${t.numericValue} is null or ${t.numericValue} >= 0`),
    index('ix_product_event_org_occurred').on(t.orgId, t.occurredAt),
    index('ix_product_event_org_name_occurred').on(t.orgId, t.eventName, t.occurredAt),
  ],
);

// --- Platform-level telemetry tables (platformLevel: true — no org_id, no tenant RLS, R-insight-004) ---

export const telemetryConfig = insightSchema.table(
  'telemetry_config',
  {
    id: text('id').notNull(),
    configKey: text('config_key').notNull(),
    level: integer('level').notNull().default(0),
    endpoint: text('endpoint').notNull().default('https://telemetry.fasrun.dev'),
    dataAgreementRef: text('data_agreement_ref'),
    dataAgreementSignedAt: timestamp('data_agreement_signed_at', { withTimezone: true }),
    hmacKeyRef: text('hmac_key_ref').notNull(),
    deploymentMode: text('deployment_mode').notNull().default('self_hosted'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_telemetry_config', columns: [t.id] }),
    idCheck(t.id, 'tlc'),
    check(
      'ck_telemetry_config_key_length',
      sql`char_length(${t.configKey}) >= 1 and char_length(${t.configKey}) <= 64`,
    ),
    check('ck_telemetry_config_level', sql`${t.level} in (0, 1, 2)`),
    check('ck_telemetry_config_endpoint', sql`${t.endpoint} = 'https://telemetry.fasrun.dev'`),
    check(
      'ck_telemetry_config_agreement_length',
      sql`${t.dataAgreementRef} is null or char_length(${t.dataAgreementRef}) <= 128`,
    ),
    check(
      'ck_telemetry_config_hmac_key_ref_length',
      sql`char_length(${t.hmacKeyRef}) >= 1 and char_length(${t.hmacKeyRef}) <= 128`,
    ),
    check('ck_telemetry_config_deployment_mode', sql`${t.deploymentMode} in ('self_hosted', 'fasrun_team')`),
    check('ck_telemetry_config_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_telemetry_config_key').on(t.configKey),
  ],
);

export const telemetryReport = insightSchema.table(
  'telemetry_report',
  {
    id: text('id').notNull(),
    level: integer('level').notNull(),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    status: text('status').notNull(),
    endpoint: text('endpoint').notNull().default('https://telemetry.fasrun.dev'),
    payload: jsonb('payload').$type<TelemetryReportPayload>(),
    suppressedGroupCount: integer('suppressed_group_count').notNull().default(0),
    eventCount: integer('event_count').notNull().default(0),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    errorCode: text('error_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_telemetry_report', columns: [t.id] }),
    idCheck(t.id, 'tlr'),
    check('ck_telemetry_report_level', sql`${t.level} in (0, 1, 2)`),
    check(
      'ck_telemetry_report_status',
      sql`${t.status} in ('preview', 'sent', 'dropped_unreachable', 'skipped_disabled')`,
    ),
    check('ck_telemetry_report_endpoint', sql`${t.endpoint} = 'https://telemetry.fasrun.dev'`),
    check('ck_telemetry_report_suppressed_non_negative', sql`${t.suppressedGroupCount} >= 0`),
    check('ck_telemetry_report_event_count_non_negative', sql`${t.eventCount} >= 0`),
    check('ck_telemetry_report_error_code_length', sql`${t.errorCode} is null or char_length(${t.errorCode}) <= 128`),
    check('ck_telemetry_report_version_positive', sql`${t.version} >= 1`),
    index('ix_telemetry_report_created').on(t.createdAt),
  ],
);
