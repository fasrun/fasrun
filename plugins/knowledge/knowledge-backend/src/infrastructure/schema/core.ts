// Knowledge governance tables: process_template, spec_template, org_guideline, fasfile_cache, repo_setting (SF-8 T006, D-6, R-knowledge-001).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { knowledgeSchema } from './schema.js';

export const processTemplate = knowledgeSchema.table(
  'process_template',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    templateKey: text('template_key').notNull(),
    templateVersion: integer('template_version').notNull().default(1),
    name: text('name').notNull(),
    description: text('description'),
    applicableWorkTypes: jsonb('applicable_work_types')
      .$type<string[]>()
      .notNull()
      .default(sql`'["feature"]'::jsonb`),
    frontPhaseDefinition: jsonb('front_phase_definition')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    gateTimeoutHours: integer('gate_timeout_hours').notNull().default(24),
    maxReplans: integer('max_replans').notNull().default(2),
    isBuiltinDefault: boolean('is_builtin_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_process_template', columns: [t.id] }),
    idCheck(t.id, 'prc'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_process_template_key_length',
      sql`char_length(${t.templateKey}) >= 2 and char_length(${t.templateKey}) <= 80`,
    ),
    check('ck_process_template_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check('ck_process_template_ver_positive', sql`${t.templateVersion} >= 1`),
    check('ck_process_template_gate_timeout', sql`${t.gateTimeoutHours} >= 1 and ${t.gateTimeoutHours} <= 720`),
    check('ck_process_template_max_replans', sql`${t.maxReplans} >= 0 and ${t.maxReplans} <= 10`),
    check('ck_process_template_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_process_template_org_key_ver').on(t.orgId, t.templateKey, t.templateVersion),
    index('ix_process_template_org_key').on(t.orgId, t.templateKey),
  ],
);

export const specTemplate = knowledgeSchema.table(
  'spec_template',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    layer: text('layer').notNull(),
    templateVersion: integer('template_version').notNull().default(1),
    name: text('name').notNull(),
    sections: jsonb('sections')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    bodyMarkdown: text('body_markdown').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_spec_template', columns: [t.id] }),
    idCheck(t.id, 'spt'),
    idCheck(t.orgId, 'org'),
    check('ck_spec_template_layer', sql`${t.layer} in ('requirements', 'design', 'tasks')`),
    check('ck_spec_template_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check('ck_spec_template_ver_positive', sql`${t.templateVersion} >= 1`),
    check('ck_spec_template_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_spec_template_org_layer_ver').on(t.orgId, t.layer, t.templateVersion),
    index('ix_spec_template_org_layer').on(t.orgId, t.layer),
  ],
);

export const orgGuideline = knowledgeSchema.table(
  'org_guideline',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('engineering'),
    contentMarkdown: text('content_markdown').notNull(),
    teamId: text('team_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_org_guideline', columns: [t.id] }),
    idCheck(t.id, 'ogl'),
    idCheck(t.orgId, 'org'),
    check('ck_org_guideline_slug_length', sql`char_length(${t.slug}) >= 2 and char_length(${t.slug}) <= 80`),
    check('ck_org_guideline_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 160`),
    check('ck_org_guideline_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_org_guideline_org_slug').on(t.orgId, t.slug),
    index('ix_org_guideline_org_category').on(t.orgId, t.category),
  ],
);

export const fasfileCache = knowledgeSchema.table(
  'fasfile_cache',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    repo: text('repo').notNull(),
    branch: text('branch').notNull().default('main'),
    commitSha: text('commit_sha').notNull(),
    rawContent: text('raw_content').notNull(),
    parsedSummary: jsonb('parsed_summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    sourceUrl: text('source_url').notNull(),
    prReviewUrl: text('pr_review_url'),
    syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_fasfile_cache', columns: [t.id] }),
    idCheck(t.id, 'ffc'),
    idCheck(t.orgId, 'org'),
    check('ck_fasfile_cache_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_fasfile_cache_commit_sha_length',
      sql`char_length(${t.commitSha}) >= 7 and char_length(${t.commitSha}) <= 64`,
    ),
    check('ck_fasfile_cache_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_fasfile_cache_org_repo_sha').on(t.orgId, t.repo, t.commitSha),
    index('ix_fasfile_cache_org_repo_synced').on(t.orgId, t.repo, t.syncedAt),
  ],
);

export const repoSetting = knowledgeSchema.table(
  'repo_setting',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    repo: text('repo').notNull(),
    teamId: text('team_id'),
    defaultProcessTemplateId: text('default_process_template_id'),
    defaultEnvTemplateId: text('default_env_template_id'),
    autoMergeOnExternalApproval: boolean('auto_merge_on_external_approval').notNull().default(true),
    autonomyLevel: text('autonomy_level').notNull().default('L1'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_repo_setting', columns: [t.id] }),
    idCheck(t.id, 'rps'),
    idCheck(t.orgId, 'org'),
    check('ck_repo_setting_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check('ck_repo_setting_autonomy_level', sql`${t.autonomyLevel} in ('L1', 'L2', 'L3')`),
    check('ck_repo_setting_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_repo_setting_org_repo').on(t.orgId, t.repo),
  ],
);
