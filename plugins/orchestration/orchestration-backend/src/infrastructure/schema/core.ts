// Orchestration core tables: work, work_discussion_link, control_flow_version (append-only), step_run, data_object (append-only) (SF-5 T011, D-12).
import { idCheck } from '@fasrun/backend-defaults';
import type { PendingHumanItem, PlanDocument } from '@fasrun/plugin-orchestration-common';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const work = orchestrationSchema.table(
  'work',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workSeq: integer('work_seq').notNull(),
    workKey: text('work_key').notNull(),
    projectId: text('project_id').notNull(),
    sourceEventKey: text('source_event_key').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    workType: text('work_type').notNull().default('feature'),
    source: text('source').notNull().default('external_ticket'),
    callMode: text('call_mode').notNull().default('team_api'),
    teamId: text('team_id'),
    repo: text('repo'),
    processTemplateId: text('process_template_id'),
    scheduleRuleId: text('schedule_rule_id'),
    dispatchPriority: integer('dispatch_priority').notNull().default(0),
    triageConfidence: text('triage_confidence'),
    triageConfidenceReason: text('triage_confidence_reason'),
    status: text('status').notNull().default('pending'),
    phase: text('phase').notNull().default('front'),
    triggerMemberId: text('trigger_member_id').notNull(),
    authorizationRecordId: text('authorization_record_id').notNull(),
    currentCfvId: text('current_cfv_id'),
    replanCount: integer('replan_count').notNull().default(0),
    maxReplans: integer('max_replans').notNull().default(3),
    pendingHumanItems: jsonb('pending_human_items')
      .$type<PendingHumanItem[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_work', columns: [t.id] }),
    idCheck(t.id, 'wrk'),
    unique('uq_work_org_work_key').on(t.orgId, t.workKey),
    unique('uq_work_org_work_seq').on(t.orgId, t.workSeq),
    check('ck_work_key', sql`${t.workSeq} >= 1001 AND ${t.workKey} = 'WRK-' || ${t.workSeq}`),
    idCheck(t.orgId, 'org'),
    idCheck(t.authorizationRecordId, 'auth'),
    check('ck_work_project_id_length', sql`char_length(${t.projectId}) >= 1 and char_length(${t.projectId}) <= 128`),
    check(
      'ck_work_source_event_key_length',
      sql`char_length(${t.sourceEventKey}) >= 1 and char_length(${t.sourceEventKey}) <= 256`,
    ),
    check('ck_work_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 500`),
    check('ck_work_work_type', sql`${t.workType} in ('feature', 'bug', 'maintenance', 'exploration')`),
    check(
      'ck_work_source',
      sql`${t.source} in ('external_ticket', 'workbench', 'scheduled', 'drift_remediation', 'proactive')`,
    ),
    check('ck_work_call_mode', sql`${t.callMode} in ('personal_subscription', 'team_api')`),
    check(
      'ck_work_status',
      sql`${t.status} in ('pending', 'front_running', 'waiting_human_gate', 'executing', 'needs_human', 'completed', 'failed', 'cancelled')`,
    ),
    check('ck_work_phase', sql`${t.phase} in ('front', 'execution')`),
    check(
      'ck_work_trigger_member_id_length',
      sql`char_length(${t.triggerMemberId}) >= 1 and char_length(${t.triggerMemberId}) <= 128`,
    ),
    check('ck_work_replan_count_nonneg', sql`${t.replanCount} >= 0`),
    check('ck_work_max_replans_nonneg', sql`${t.maxReplans} >= 0`),
    check(
      'ck_work_triage_confidence',
      sql`${t.triageConfidence} is null or ${t.triageConfidence} in ('high', 'medium', 'low')`,
    ),
    check(
      'ck_work_triage_confidence_reason_length',
      sql`${t.triageConfidenceReason} is null or char_length(${t.triageConfidenceReason}) <= 1000`,
    ),
    check('ck_work_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_work_org_source_event_key').on(t.orgId, t.sourceEventKey),
    index('ix_work_org_status').on(t.orgId, t.status),
  ],
);

export const workDiscussionLink = orchestrationSchema.table(
  'work_discussion_link',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    discussionId: text('discussion_id').notNull(),
    role: text('role').notNull().default('primary'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_work_discussion_link', columns: [t.id] }),
    idCheck(t.id, 'wdl'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    foreignKey({ name: 'fk_work_discussion_link_work', columns: [t.workId], foreignColumns: [work.id] }),
    check(
      'ck_work_discussion_link_discussion_id_length',
      sql`char_length(${t.discussionId}) >= 1 and char_length(${t.discussionId}) <= 256`,
    ),
    check('ck_work_discussion_link_role', sql`${t.role} in ('primary', 'context')`),
    check('ck_work_discussion_link_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_work_discussion_link_org_work_disc').on(t.orgId, t.workId, t.discussionId),
    index('ix_work_discussion_link_org_work').on(t.orgId, t.workId),
  ],
);

export const controlFlowVersion = orchestrationSchema.table(
  'control_flow_version',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    phase: text('phase').notNull(),
    versionNumber: integer('version_number').notNull(),
    source: text('source').notNull(),
    planDocument: jsonb('plan_document').$type<PlanDocument>().notNull(),
    validationOk: boolean('validation_ok').notNull().default(true),
    validationIssues: jsonb('validation_issues')
      .$type<Record<string, unknown>[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    structureSignature: text('structure_signature').notNull(),
    changeReason: text('change_reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_control_flow_version', columns: [t.id] }),
    idCheck(t.id, 'cfv'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    foreignKey({ name: 'fk_control_flow_version_work', columns: [t.workId], foreignColumns: [work.id] }),
    check('ck_control_flow_version_phase', sql`${t.phase} in ('front', 'execution')`),
    check('ck_control_flow_version_number_positive', sql`${t.versionNumber} >= 1`),
    check('ck_control_flow_version_source', sql`${t.source} in ('workflow', 'planner', 'cache')`),
    check(
      'ck_control_flow_version_signature_length',
      sql`char_length(${t.structureSignature}) >= 1 and char_length(${t.structureSignature}) <= 128`,
    ),
    check(
      'ck_control_flow_version_reason_length',
      sql`char_length(${t.changeReason}) >= 1 and char_length(${t.changeReason}) <= 500`,
    ),
    uniqueIndex('uq_control_flow_version_org_work_ver').on(t.orgId, t.workId, t.versionNumber),
    index('ix_control_flow_version_org_work').on(t.orgId, t.workId),
  ],
);

export const stepRun = orchestrationSchema.table(
  'step_run',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    cfvId: text('cfv_id').notNull(),
    stepId: text('step_id').notNull(),
    stepKind: text('step_kind').notNull(),
    catalogKey: text('catalog_key').notNull(),
    catalogVersion: text('catalog_version').notNull(),
    definitionHash: text('definition_hash').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    status: text('status').notNull().default('pending'),
    inputRefs: jsonb('input_refs')
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    outputRefs: jsonb('output_refs')
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    metadata: jsonb('metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
    escalatedAt: timestamp('escalated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_step_run', columns: [t.id] }),
    idCheck(t.id, 'stp'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    idCheck(t.cfvId, 'cfv'),
    foreignKey({ name: 'fk_step_run_work', columns: [t.workId], foreignColumns: [work.id] }),
    foreignKey({ name: 'fk_step_run_cfv', columns: [t.cfvId], foreignColumns: [controlFlowVersion.id] }),
    check('ck_step_run_step_id_length', sql`char_length(${t.stepId}) >= 1 and char_length(${t.stepId}) <= 80`),
    check('ck_step_run_step_kind', sql`${t.stepKind} in ('system', 'agent', 'human_gate')`),
    check(
      'ck_step_run_catalog_key_length',
      sql`char_length(${t.catalogKey}) >= 1 and char_length(${t.catalogKey}) <= 120`,
    ),
    check(
      'ck_step_run_catalog_version_length',
      sql`char_length(${t.catalogVersion}) >= 1 and char_length(${t.catalogVersion}) <= 32`,
    ),
    check(
      'ck_step_run_definition_hash_length',
      sql`char_length(${t.definitionHash}) >= 1 and char_length(${t.definitionHash}) <= 128`,
    ),
    check(
      'ck_step_run_idempotency_key_length',
      sql`char_length(${t.idempotencyKey}) >= 1 and char_length(${t.idempotencyKey}) <= 256`,
    ),
    check(
      'ck_step_run_status',
      sql`${t.status} in ('pending', 'running', 'waiting_gate', 'completed', 'failed', 'blocked', 'skipped')`,
    ),
    check('ck_step_run_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_step_run_org_cfv_step').on(t.orgId, t.cfvId, t.stepId),
    index('ix_step_run_org_work').on(t.orgId, t.workId),
  ],
);

export const dataObject = orchestrationSchema.table(
  'data_object',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id'),
    dataRef: text('data_ref').notNull(),
    storageKey: text('storage_key').notNull(),
    sourceLabel: text('source_label').notNull(),
    trust: text('trust').notNull(),
    isExcluded: boolean('is_excluded').notNull().default(false),
    readScope: jsonb('read_scope')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    sizeBytes: integer('size_bytes').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_data_object', columns: [t.id] }),
    idCheck(t.id, 'dat'),
    idCheck(t.orgId, 'org'),
    foreignKey({ name: 'fk_data_object_work', columns: [t.workId], foreignColumns: [work.id] }),
    check('ck_data_object_work_id_format', sql`${t.workId} is null or ${t.workId} ~ '^wrk_[0-9A-HJKMNP-TV-Z]{26}$'`),
    check('ck_data_object_data_ref_prefix', sql`${t.dataRef} like 'ref://%'`),
    check(
      'ck_data_object_storage_key_length',
      sql`char_length(${t.storageKey}) >= 1 and char_length(${t.storageKey}) <= 256`,
    ),
    check(
      'ck_data_object_source_label_length',
      sql`char_length(${t.sourceLabel}) >= 1 and char_length(${t.sourceLabel}) <= 200`,
    ),
    check('ck_data_object_trust', sql`${t.trust} in ('untrusted', 'confirmed')`),
    check('ck_data_object_size_nonneg', sql`${t.sizeBytes} >= 0`),
    uniqueIndex('uq_data_object_org_data_ref').on(t.orgId, t.dataRef),
    index('ix_data_object_org_work').on(t.orgId, t.workId),
  ],
);
