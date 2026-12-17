// Drizzle schema for orchestration.merge_auto_rule (mar_) and orchestration.merge_risk_assessment (mra_)
// (SF-9 T004, D-4, R-orchestration-012).
import { idCheck } from '@fasrun/backend-defaults';
import type { DeterministicRiskSignals } from '@fasrun/plugin-orchestration-common';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const mergeAutoRule = orchestrationSchema.table(
  'merge_auto_rule',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    name: text('name').notNull(),
    ruleVersion: text('rule_version').notNull().default('1.0.0'),
    mode: text('mode').notNull().default('observe'),
    maxRiskScore: integer('max_risk_score').notNull().default(25),
    extraHighRiskPaths: jsonb('extra_high_risk_paths')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    orgMaxThreshold: integer('org_max_threshold'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_merge_auto_rule', columns: [t.id] }),
    idCheck(t.id, 'mar'),
    idCheck(t.orgId, 'org'),
    check('ck_merge_auto_rule_scope_type', sql`${t.scopeType} in ('organization', 'team')`),
    check(
      'ck_merge_auto_rule_scope_ref_id_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 128`,
    ),
    check('ck_merge_auto_rule_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check(
      'ck_merge_auto_rule_rule_version_length',
      sql`char_length(${t.ruleVersion}) >= 1 and char_length(${t.ruleVersion}) <= 32`,
    ),
    check('ck_merge_auto_rule_mode', sql`${t.mode} in ('observe', 'auto', 'disabled')`),
    check('ck_merge_auto_rule_max_risk_score', sql`${t.maxRiskScore} >= 0 and ${t.maxRiskScore} <= 100`),
    check(
      'ck_merge_auto_rule_org_max_threshold',
      sql`${t.orgMaxThreshold} is null or (${t.orgMaxThreshold} >= 0 and ${t.orgMaxThreshold} <= 100)`,
    ),
    check('ck_merge_auto_rule_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_merge_auto_rule_org_scope').on(t.orgId, t.scopeType, t.scopeRefId),
  ],
);

export const mergeRiskAssessment = orchestrationSchema.table(
  'merge_risk_assessment',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    teamId: text('team_id').notNull(),
    ruleId: text('rule_id'),
    ruleName: text('rule_name').notNull(),
    ruleVersion: text('rule_version').notNull().default('1.0.0'),
    repo: text('repo').notNull(),
    pullNumber: integer('pull_number').notNull(),
    prKind: text('pr_kind').notNull().default('code'),
    deterministicFloor: integer('deterministic_floor').notNull(),
    aiDelta: integer('ai_delta').notNull().default(0),
    aiBlockingIssues: integer('ai_blocking_issues').notNull().default(0),
    countsAsHumanApproval: boolean('counts_as_human_approval').notNull().default(false),
    finalScore: integer('final_score').notNull(),
    matchedHighRiskPaths: jsonb('matched_high_risk_paths')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    matchedReviewRuleIds: jsonb('matched_review_rule_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    signals: jsonb('signals').$type<DeterministicRiskSignals>().notNull(),
    decision: text('decision').notNull(),
    mandatoryManualReasons: jsonb('mandatory_manual_reasons')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    approvalComment: text('approval_comment'),
    enqueuedMergeQueue: boolean('enqueued_merge_queue').notNull().default(false),
    reverted: boolean('reverted').notNull().default(false),
    linkedDefectId: text('linked_defect_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_merge_risk_assessment', columns: [t.id] }),
    idCheck(t.id, 'mra'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_merge_risk_assessment_work_id_length',
      sql`char_length(${t.workId}) >= 1 and char_length(${t.workId}) <= 128`,
    ),
    check(
      'ck_merge_risk_assessment_team_id_length',
      sql`char_length(${t.teamId}) >= 1 and char_length(${t.teamId}) <= 128`,
    ),
    check('ck_merge_risk_assessment_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check('ck_merge_risk_assessment_pull_number_positive', sql`${t.pullNumber} >= 1`),
    check('ck_merge_risk_assessment_pr_kind', sql`${t.prKind} in ('code', 'spec')`),
    check(
      'ck_merge_risk_assessment_deterministic_floor',
      sql`${t.deterministicFloor} >= 0 and ${t.deterministicFloor} <= 100`,
    ),
    check('ck_merge_risk_assessment_ai_delta_nonneg', sql`${t.aiDelta} >= 0`),
    check('ck_merge_risk_assessment_ai_blocking_nonneg', sql`${t.aiBlockingIssues} >= 0`),
    check('ck_merge_risk_assessment_counts_human_false', sql`${t.countsAsHumanApproval} = false`),
    check(
      'ck_merge_risk_assessment_final_score_bounds',
      sql`${t.finalScore} >= ${t.deterministicFloor} and ${t.finalScore} <= 100`,
    ),
    check(
      'ck_merge_risk_assessment_decision',
      sql`${t.decision} in ('observed_candidate', 'auto_approved', 'manual_required', 'blocked_by_ai')`,
    ),
    check('ck_merge_risk_assessment_version_positive', sql`${t.version} >= 1`),
    index('ix_merge_risk_assessment_org_team').on(t.orgId, t.teamId, t.decision),
    index('ix_merge_risk_assessment_org_work').on(t.orgId, t.workId),
  ],
);
