import { unique } from 'drizzle-orm/pg-core';
// Three-source spec drift findings table (SF-8 T006, D-6, R-spec-009, TC-SPC-001).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { specSchema } from './schema.js';

export const driftFinding = specSchema.table(
  'drift_finding',
  {
    id: text('id').notNull(),
    driftSeq: integer('drift_seq').notNull(),
    driftCode: text('drift_code').notNull(),
    orgId: text('org_id').notNull(),
    repo: text('repo').notNull(),
    capability: text('capability').notNull(),
    sourceKind: text('source_kind').notNull(),
    severity: text('severity').notNull().default('medium'),
    status: text('status').notNull().default('open'),
    requirementId: text('requirement_id'),
    scenarioId: text('scenario_id'),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    evidence: jsonb('evidence')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    linkedWorkId: text('linked_work_id'),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_drift_finding_org_code').on(t.orgId, t.driftCode),
    primaryKey({ name: 'pk_drift_finding', columns: [t.id] }),
    idCheck(t.id, 'drf'),
    idCheck(t.orgId, 'org'),
    check('ck_drift_finding_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_drift_finding_capability_length',
      sql`char_length(${t.capability}) >= 1 and char_length(${t.capability}) <= 120`,
    ),
    check(
      'ck_drift_finding_source_kind',
      sql`${t.sourceKind} in ('missing_test_trace', 'untracked_spec_change', 'periodic_agent_audit')`,
    ),
    check('ck_drift_finding_severity', sql`${t.severity} in ('low', 'medium', 'high')`),
    check('ck_drift_finding_status', sql`${t.status} in ('open', 'work_created', 'dismissed', 'resolved')`),
    check('ck_drift_finding_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 240`),
    check('ck_drift_finding_version_positive', sql`${t.version} >= 1`),
    index('ix_drift_finding_org_repo_status').on(t.orgId, t.repo, t.status),
    index('ix_drift_finding_org_capability').on(t.orgId, t.capability),
  ],
);
