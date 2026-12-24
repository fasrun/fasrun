import { unique } from 'drizzle-orm/pg-core';
// M5 knowledge tables: repo_code_map, context_source, context_cache, retrospective, change_proposal (SF-9 T006, D-6, R-knowledge-002, R-knowledge-003).
import { idCheck } from '@fasrun/backend-defaults';
import type { RepoCodeMapDocument } from '@fasrun/plugin-knowledge-common';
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
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { knowledgeSchema } from './schema.js';

export const repoCodeMap = knowledgeSchema.table(
  'repo_code_map',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    repo: text('repo').notNull(),
    branch: text('branch').notNull().default('main'),
    commitSha: text('commit_sha').notNull(),
    baseCommitSha: text('base_commit_sha'),
    dataRef: text('data_ref').notNull(),
    mapDocument: jsonb('map_document').$type<RepoCodeMapDocument>().notNull(),
    excludedPatterns: jsonb('excluded_patterns')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    fileCount: integer('file_count').notNull().default(0),
    symbolCount: integer('symbol_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_repo_code_map', columns: [t.id] }),
    idCheck(t.id, 'rcm'),
    idCheck(t.orgId, 'org'),
    check('ck_repo_code_map_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check('ck_repo_code_map_branch_length', sql`char_length(${t.branch}) >= 1 and char_length(${t.branch}) <= 128`),
    check(
      'ck_repo_code_map_commit_sha_length',
      sql`char_length(${t.commitSha}) >= 4 and char_length(${t.commitSha}) <= 64`,
    ),
    check('ck_repo_code_map_file_count_nonneg', sql`${t.fileCount} >= 0`),
    check('ck_repo_code_map_symbol_count_nonneg', sql`${t.symbolCount} >= 0`),
    check('ck_repo_code_map_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_repo_code_map_org_repo_branch_commit').on(t.orgId, t.repo, t.branch, t.commitSha),
    index('ix_repo_code_map_org_repo_branch').on(t.orgId, t.repo, t.branch),
  ],
);

export const contextSource = knowledgeSchema.table(
  'context_source',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    sourceKind: text('source_kind').notNull(),
    adapterKey: text('adapter_key').notNull().default('http-readonly'),
    endpointUrl: text('endpoint_url').notNull(),
    integrationId: text('integration_id'),
    readOnly: boolean('read_only').notNull().default(true),
    cacheTtlSeconds: integer('cache_ttl_seconds').notNull().default(300),
    enabled: boolean('enabled').notNull().default(true),
    config: jsonb('config')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_context_source', columns: [t.id] }),
    idCheck(t.id, 'cxs'),
    idCheck(t.orgId, 'org'),
    check('ck_context_source_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check(
      'ck_context_source_kind',
      sql`${t.sourceKind} in ('service_catalog', 'diagnostic_logs', 'diagnostic_config', 'diagnostic_errors')`,
    ),
    check('ck_context_source_diagnostic_readonly', sql`${t.sourceKind} = 'service_catalog' or ${t.readOnly} = true`),
    check(
      'ck_context_source_endpoint_length',
      sql`char_length(${t.endpointUrl}) >= 8 and char_length(${t.endpointUrl}) <= 2048`,
    ),
    check('ck_context_source_ttl_range', sql`${t.cacheTtlSeconds} >= 5 and ${t.cacheTtlSeconds} <= 86400`),
    check('ck_context_source_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_context_source_org_name').on(t.orgId, t.name),
    index('ix_context_source_org_kind').on(t.orgId, t.sourceKind),
  ],
);

export const contextCache = knowledgeSchema.table(
  'context_cache',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    sourceId: text('source_id').notNull(),
    queryKey: text('query_key').notNull(),
    dataRef: text('data_ref').notNull(),
    sourceLabel: text('source_label').notNull(),
    trust: text('trust').notNull().default('untrusted'),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    payloadSummary: jsonb('payload_summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    excludedCount: integer('excluded_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_context_cache', columns: [t.id] }),
    idCheck(t.id, 'cxc'),
    idCheck(t.orgId, 'org'),
    idCheck(t.sourceId, 'cxs'),
    foreignKey({
      name: 'fk_context_cache_source',
      columns: [t.sourceId],
      foreignColumns: [contextSource.id],
    }),
    check('ck_context_cache_trust', sql`${t.trust} = 'untrusted'`),
    check('ck_context_cache_excluded_nonneg', sql`${t.excludedCount} >= 0`),
    check('ck_context_cache_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_context_cache_org_source_query').on(t.orgId, t.sourceId, t.queryKey),
    index('ix_context_cache_org_expires').on(t.orgId, t.expiresAt),
  ],
);

export const retrospective = knowledgeSchema.table(
  'retrospective',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    repo: text('repo').notNull(),
    workTitle: text('work_title').notNull(),
    repairReasons: jsonb('repair_reasons')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    clarificationQuestions: jsonb('clarification_questions')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    rejectionReasons: jsonb('rejection_reasons')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    stageDurationsMs: jsonb('stage_durations_ms')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    feedbackSummary: jsonb('feedback_summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    summaryMarkdown: text('summary_markdown').notNull(),
    evalCandidate: boolean('eval_candidate').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_retrospective', columns: [t.id] }),
    idCheck(t.id, 'rtr'),
    idCheck(t.orgId, 'org'),
    check('ck_retrospective_work_id_length', sql`char_length(${t.workId}) >= 1 and char_length(${t.workId}) <= 128`),
    check('ck_retrospective_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_retrospective_work_title_length',
      sql`char_length(${t.workTitle}) >= 1 and char_length(${t.workTitle}) <= 500`,
    ),
    check('ck_retrospective_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_retrospective_org_work').on(t.orgId, t.workId),
    index('ix_retrospective_org_created').on(t.orgId, t.createdAt),
  ],
);

export const changeProposal = knowledgeSchema.table(
  'change_proposal',
  {
    id: text('id').notNull(),
    proposalSeq: integer('proposal_seq').notNull(),
    proposalCode: text('proposal_code').notNull(),
    orgId: text('org_id').notNull(),
    retrospectiveId: text('retrospective_id'),
    workId: text('work_id'),
    targetKind: text('target_kind').notNull(),
    targetRef: text('target_ref').notNull(),
    title: text('title').notNull(),
    rationale: text('rationale').notNull(),
    proposedPayload: jsonb('proposed_payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: text('status').notNull().default('proposed'),
    trust: text('trust').notNull().default('untrusted'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    appliedResult: jsonb('applied_result').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_change_proposal_org_code').on(t.orgId, t.proposalCode),
    primaryKey({ name: 'pk_knowledge_change_proposal', columns: [t.id] }),
    idCheck(t.id, 'kcp'),
    idCheck(t.orgId, 'org'),
    foreignKey({
      name: 'fk_change_proposal_retrospective',
      columns: [t.retrospectiveId],
      foreignColumns: [retrospective.id],
    }),
    check('ck_change_proposal_target_kind', sql`${t.targetKind} in ('process_template', 'fasfile')`),
    check('ck_change_proposal_status', sql`${t.status} in ('proposed', 'approved', 'rejected')`),
    check('ck_change_proposal_trust', sql`${t.trust} = 'untrusted'`),
    check('ck_change_proposal_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 200`),
    check('ck_change_proposal_version_positive', sql`${t.version} >= 1`),
    index('ix_change_proposal_org_status').on(t.orgId, t.status),
  ],
);
