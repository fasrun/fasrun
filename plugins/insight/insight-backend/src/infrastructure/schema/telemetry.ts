// Drizzle schema for insight persisted telemetry summaries & indexes: trace_span (spn_), telemetry_log (tlg_), metric_sample (mtr_) (SF-7 T007, D-7, R-insight-002).
// Strictly stores sanitized telemetry metadata and summaries — NEVER raw ticket bodies, source code, or model prompts/completions.
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  numeric,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { insightSchema } from './schema.js';

export const traceSpan = insightSchema.table(
  'trace_span',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    traceId: text('trace_id').notNull(),
    spanId: text('span_id').notNull(),
    parentSpanId: text('parent_span_id'),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('ok'),
    workId: text('work_id'),
    executionId: text('execution_id'),
    controlFlowVersion: text('control_flow_version'),
    stepId: text('step_id'),
    teamId: text('team_id'),
    startTimeMs: bigint('start_time_ms', { mode: 'number' }).notNull(),
    endTimeMs: bigint('end_time_ms', { mode: 'number' }).notNull(),
    durationMs: bigint('duration_ms', { mode: 'number' }).notNull(),
    attributes: jsonb('attributes')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    events: jsonb('events')
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_trace_span', columns: [t.id] }),
    idCheck(t.id, 'spn'),
    idCheck(t.orgId, 'org'),
    check('ck_trace_span_kind', sql`${t.kind} in ('step_run', 'gate_wait', 'model_call', 'workflow', 'internal')`),
    check('ck_trace_span_status', sql`${t.status} in ('ok', 'error', 'unset')`),
    check('ck_trace_span_duration_non_negative', sql`${t.durationMs} >= 0`),
    check('ck_trace_span_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_trace_span_org_trace_span').on(t.orgId, t.traceId, t.spanId),
    index('ix_trace_span_org_work_start').on(t.orgId, t.workId, t.startTimeMs),
    index('ix_trace_span_org_team_start').on(t.orgId, t.teamId, t.startTimeMs),
  ],
);

export const telemetryLog = insightSchema.table(
  'telemetry_log',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    loggedAt: timestamp('logged_at', { withTimezone: true }).notNull(),
    level: text('level').notNull(),
    component: text('component').notNull(),
    plugin: text('plugin').notNull(),
    traceId: text('trace_id').notNull(),
    spanId: text('span_id').notNull(),
    workId: text('work_id'),
    executionId: text('execution_id'),
    stepId: text('step_id'),
    teamId: text('team_id'),
    message: text('message').notNull(),
    attributes: jsonb('attributes')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_telemetry_log', columns: [t.id] }),
    idCheck(t.id, 'tlg'),
    idCheck(t.orgId, 'org'),
    check('ck_telemetry_log_level', sql`${t.level} in ('debug', 'info', 'warn', 'error', 'fatal')`),
    check('ck_telemetry_log_version_positive', sql`${t.version} >= 1`),
    index('ix_telemetry_log_org_trace_logged').on(t.orgId, t.traceId, t.loggedAt),
    index('ix_telemetry_log_org_work_logged').on(t.orgId, t.workId, t.loggedAt),
  ],
);

export const metricSample = insightSchema.table(
  'metric_sample',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    value: numeric('value').notNull(),
    unit: text('unit').notNull().default('ms'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    workId: text('work_id'),
    executionId: text('execution_id'),
    teamId: text('team_id'),
    attributes: jsonb('attributes')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_metric_sample', columns: [t.id] }),
    idCheck(t.id, 'mtr'),
    idCheck(t.orgId, 'org'),
    check('ck_metric_sample_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check('ck_metric_sample_version_positive', sql`${t.version} >= 1`),
    index('ix_metric_sample_org_name_recorded').on(t.orgId, t.name, t.recordedAt),
  ],
);
