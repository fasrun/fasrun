// Spec plugin core tables: spec_layer (spl_), change_proposal (chg_), current_spec_index (csi_) (SF-5 T014, D-14, R-spec-005).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { specSchema } from './schema.js';

export const specLayer = specSchema.table(
  'spec_layer',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    layer: text('layer').notNull(),
    layerVersion: integer('layer_version').notNull().default(1),
    contentDataRef: text('content_data_ref').notNull(),
    prNumber: integer('pr_number'),
    prUrl: text('pr_url'),
    status: text('status').notNull().default('draft'),
    requiredApprovers: jsonb('required_approvers')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    approvedBy: jsonb('approved_by')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_spec_layer', columns: [t.id] }),
    idCheck(t.id, 'spl'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    check('ck_spec_layer_layer', sql`${t.layer} in ('requirements', 'design', 'tasks')`),
    check('ck_spec_layer_layer_version_positive', sql`${t.layerVersion} >= 1`),
    check('ck_spec_layer_content_ref_prefix', sql`${t.contentDataRef} like 'ref://%'`),
    check('ck_spec_layer_status', sql`${t.status} in ('draft', 'in_review', 'changes_requested', 'approved')`),
    check('ck_spec_layer_pr_number_positive', sql`${t.prNumber} is null or ${t.prNumber} > 0`),
    check('ck_spec_layer_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_spec_layer_org_work_layer_ver').on(t.orgId, t.workId, t.layer, t.layerVersion),
    index('ix_spec_layer_org_work').on(t.orgId, t.workId),
  ],
);

export const changeProposal = specSchema.table(
  'change_proposal',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    changeDir: text('change_dir').notNull(),
    deltaDataRef: text('delta_data_ref').notNull(),
    requestedDelta: jsonb('requested_delta'),
    status: text('status').notNull().default('draft'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_change_proposal', columns: [t.id] }),
    idCheck(t.id, 'chg'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    check(
      'ck_change_proposal_change_dir_length',
      sql`char_length(${t.changeDir}) >= 1 and char_length(${t.changeDir}) <= 256`,
    ),
    check('ck_change_proposal_delta_ref_prefix', sql`${t.deltaDataRef} like 'ref://%'`),
    check('ck_change_proposal_status', sql`${t.status} in ('draft', 'in_review', 'approved', 'archived', 'rejected')`),
    check('ck_change_proposal_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_change_proposal_org_work_dir').on(t.orgId, t.workId, t.changeDir),
    index('ix_change_proposal_org_work').on(t.orgId, t.workId),
  ],
);

export const currentSpecIndex = specSchema.table(
  'current_spec_index',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    repo: text('repo').notNull(),
    capability: text('capability').notNull(),
    specPath: text('spec_path').notNull(),
    specVersion: text('spec_version').notNull(),
    contentHash: text('content_hash').notNull(),
    requirementCount: integer('requirement_count'),
    scenarioCount: integer('scenario_count'),
    coveredScenarioCount: integer('covered_scenario_count'),
    searchEntries: jsonb('search_entries').$type<{ id: string; title: string; content: string }[]>(),
    testReport: jsonb('test_report'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_current_spec_index', columns: [t.id] }),
    idCheck(t.id, 'csi'),
    idCheck(t.orgId, 'org'),
    check('ck_current_spec_index_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 200`),
    check(
      'ck_current_spec_index_capability_length',
      sql`char_length(${t.capability}) >= 1 and char_length(${t.capability}) <= 120`,
    ),
    check(
      'ck_current_spec_index_path_length',
      sql`char_length(${t.specPath}) >= 1 and char_length(${t.specPath}) <= 256`,
    ),
    check(
      'ck_current_spec_index_spec_version_length',
      sql`char_length(${t.specVersion}) >= 1 and char_length(${t.specVersion}) <= 64`,
    ),
    check(
      'ck_current_spec_index_content_hash_length',
      sql`char_length(${t.contentHash}) >= 1 and char_length(${t.contentHash}) <= 128`,
    ),
    check('ck_current_spec_index_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_current_spec_index_org_repo_cap').on(t.orgId, t.repo, t.capability),
    index('ix_current_spec_index_org_repo').on(t.orgId, t.repo),
  ],
);
