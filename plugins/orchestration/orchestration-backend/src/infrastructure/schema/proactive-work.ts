import type { QuietHours } from '@fasrun/contracts-core';
import type { ProactiveRuleRunStep } from '@fasrun/plugin-orchestration-common';
import type { ProactiveConditionGroup } from '@fasrun/plugin-orchestration-common';
import { unique } from 'drizzle-orm/pg-core';
// Drizzle schema for orchestration.proactive_policy, orchestration.proactive_rule, and orchestration.proactive_observation
// (SF-9 T003, D-3, R-orchestration-011).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const proactivePolicy = orchestrationSchema.table(
  'proactive_policy',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    mode: text('mode').notNull().default('observe'),
    quietHours: jsonb('quiet_hours').$type<QuietHours>(),
    maxAutoTriggersPerHour: integer('max_auto_triggers_per_hour'),
    highConfidenceOnly: boolean('high_confidence_only').notNull().default(false),
    orgAdminConfirmedBy: text('org_admin_confirmed_by'),
    orgAdminConfirmedAt: timestamp('org_admin_confirmed_at', { withTimezone: true }),
    auditRequestId: text('audit_request_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_proactive_policy', columns: [t.id] }),
    idCheck(t.id, 'prp'),
    idCheck(t.orgId, 'org'),
    check('ck_proactive_policy_scope_type', sql`${t.scopeType} in ('organization', 'team')`),
    check(
      'ck_proactive_policy_scope_ref_id_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 128`,
    ),
    check('ck_proactive_policy_mode', sql`${t.mode} in ('off', 'observe', 'auto')`),
    check('ck_proactive_policy_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_proactive_policy_org_scope').on(t.orgId, t.scopeType, t.scopeRefId),
  ],
);

export const proactiveRule = orchestrationSchema.table(
  'proactive_rule',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    projectId: text('project_id').notNull(),
    name: text('name').notNull(),
    sourceSystem: text('source_system').notNull(),
    repoPattern: text('repo_pattern').notNull().default('*'),
    conditionGroup: jsonb('condition_group').$type<ProactiveConditionGroup>(),
    autoMinConfidence: text('auto_min_confidence').notNull().default('high'),
    cooldownMinutes: integer('cooldown_minutes').notNull().default(1440),
    dailyLimit: integer('daily_limit').notNull().default(20),
    matchLabels: jsonb('match_labels')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    matchFields: jsonb('match_fields')
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    processTemplateId: text('process_template_id'),
    priority: integer('priority').notNull().default(100),
    enabled: boolean('enabled').notNull().default(true),
    preAuthorizedBy: text('pre_authorized_by').notNull(),
    preAuthorizationRecordId: text('pre_authorization_record_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_proactive_rule', columns: [t.id] }),
    idCheck(t.id, 'prr'),
    idCheck(t.orgId, 'org'),
    idCheck(t.preAuthorizationRecordId, 'auth'),
    check('ck_proactive_rule_team_id_length', sql`char_length(${t.teamId}) >= 1 and char_length(${t.teamId}) <= 128`),
    check(
      'ck_proactive_rule_project_id_length',
      sql`char_length(${t.projectId}) >= 1 and char_length(${t.projectId}) <= 128`,
    ),
    check('ck_proactive_rule_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check(
      'ck_proactive_rule_source_system_length',
      sql`char_length(${t.sourceSystem}) >= 1 and char_length(${t.sourceSystem}) <= 80`,
    ),
    check(
      'ck_proactive_rule_repo_pattern_length',
      sql`char_length(${t.repoPattern}) >= 1 and char_length(${t.repoPattern}) <= 256`,
    ),
    check('ck_proactive_rule_priority_range', sql`${t.priority} >= 0 and ${t.priority} <= 1000`),
    check('ck_proactive_rule_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_proactive_rule_org_team_name').on(t.orgId, t.teamId, t.name),
    check('ck_proactive_rule_confidence', sql`${t.autoMinConfidence} IN ('high', 'medium')`),
    check('ck_proactive_rule_cooldown', sql`${t.cooldownMinutes} BETWEEN 0 AND 43200`),
    check('ck_proactive_rule_limit', sql`${t.dailyLimit} BETWEEN 1 AND 500`),
    index('ix_proactive_rule_org_team_enabled').on(t.orgId, t.teamId, t.enabled),
  ],
);

export const proactiveObservation = orchestrationSchema.table(
  'proactive_observation',
  {
    id: text('id').notNull(),
    observationSeq: integer('observation_seq').notNull(),
    observationCode: text('observation_code').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    ruleId: text('rule_id').notNull(),
    ruleName: text('rule_name').notNull(),
    sourceSystem: text('source_system').notNull(),
    externalEventId: text('external_event_id').notNull(),
    repo: text('repo').notNull(),
    title: text('title').notNull(),
    predictedProcessTemplateId: text('predicted_process_template_id'),
    fingerprint: text('fingerprint'),
    degradedReason: text('degraded_reason'),
    confidence: text('confidence').notNull().default('medium'),
    status: text('status').notNull().default('pending'),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
    convertedWorkId: text('converted_work_id'),
    payload: jsonb('payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_proactive_observation_org_code').on(t.orgId, t.observationCode),
    primaryKey({ name: 'pk_proactive_observation', columns: [t.id] }),
    idCheck(t.id, 'pro'),
    idCheck(t.orgId, 'org'),
    idCheck(t.ruleId, 'prr'),
    check(
      'ck_proactive_observation_team_id_length',
      sql`char_length(${t.teamId}) >= 1 and char_length(${t.teamId}) <= 128`,
    ),
    check(
      'ck_proactive_observation_rule_name_length',
      sql`char_length(${t.ruleName}) >= 1 and char_length(${t.ruleName}) <= 200`,
    ),
    check(
      'ck_proactive_observation_source_system_length',
      sql`char_length(${t.sourceSystem}) >= 1 and char_length(${t.sourceSystem}) <= 80`,
    ),
    check(
      'ck_proactive_observation_external_event_id_length',
      sql`char_length(${t.externalEventId}) >= 1 and char_length(${t.externalEventId}) <= 200`,
    ),
    check('ck_proactive_observation_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_proactive_observation_title_length',
      sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 500`,
    ),
    check('ck_proactive_observation_confidence', sql`${t.confidence} in ('high', 'medium', 'low')`),
    check('ck_proactive_observation_status', sql`${t.status} in ('pending', 'converted', 'ignored')`),
    check('ck_proactive_observation_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_proactive_observation_org_event').on(t.orgId, t.sourceSystem, t.externalEventId),
    index('ix_proactive_observation_daily').on(t.orgId, t.ruleId, t.decidedAt),
    index('ix_proactive_observation_fingerprint').on(t.orgId, t.ruleId, t.fingerprint, t.createdAt),
    index('ix_proactive_observation_org_team_status').on(t.orgId, t.teamId, t.status),
  ],
);

export const proactiveRuleRun = orchestrationSchema.table(
  'proactive_rule_run',
  {
    createdBy: text('created_by').notNull().default('system:proactive'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    ruleId: text('rule_id'),
    ruleName: text('rule_name'),
    observationId: text('observation_id'),
    workId: text('work_id'),
    sourceSystem: text('source_system').notNull(),
    externalEventId: text('external_event_id').notNull(),
    repo: text('repo').notNull(),
    title: text('title').notNull(),
    effectiveMode: text('effective_mode').notNull(),
    decision: text('decision').notNull(),
    degradedReason: text('degraded_reason'),
    steps: jsonb('steps').$type<ProactiveRuleRunStep[]>().notNull(),
    durationMs: integer('duration_ms').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_proactive_rule_run', columns: [t.id] }),
    idCheck(t.id, 'prr'),
    index('ix_proactive_run_team').on(t.orgId, t.teamId, t.createdAt.desc()),
    index('ix_proactive_run_rule').on(t.orgId, t.ruleId, t.createdAt.desc()),
  ],
);
