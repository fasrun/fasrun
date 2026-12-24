// Drizzle schema for entry cross-domain metadata search index and personal search history (SF-7 T005, D-5, R-entry-005).
// Strictly stores metadata only (id, entity_type, entity_id, code, title, status, team_id, required_permission, content_excluded) — NEVER ticket body or source code.
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { jsonb, boolean, check, index, integer, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';

export const searchDocument = entrySchema.table(
  'search_document',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    code: text('code').notNull(),
    links: jsonb('links')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    title: text('title').notNull(),
    status: text('status').notNull(),
    teamId: text('team_id'),
    requiredPermission: text('required_permission').notNull(),
    contentExcluded: boolean('content_excluded').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_search_document', columns: [t.id] }),
    idCheck(t.id, 'srd'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_search_document_entity_type',
      sql`${t.entityType} in ('work', 'execution', 'spec', 'repo', 'member', 'page', 'node', 'connector', 'template', 'drift', 'todo', 'observation', 'proposal', 'review')`,
    ),
    check('ck_search_document_code_length', sql`char_length(${t.code}) >= 1 and char_length(${t.code}) <= 120`),
    check('ck_search_document_title_length', sql`char_length(${t.title}) >= 1 and char_length(${t.title}) <= 300`),
    check(
      'ck_search_document_permission_length',
      sql`char_length(${t.requiredPermission}) >= 1 and char_length(${t.requiredPermission}) <= 120`,
    ),
    check('ck_search_document_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_search_document_org_entity').on(t.orgId, t.entityType, t.entityId),
    index('ix_search_document_org_type_code').on(t.orgId, t.entityType, t.code),
    index('ix_search_document_title_trgm').using('gin', t.title.op('gin_trgm_ops')),
  ],
);

export const userSearchHistory = entrySchema.table(
  'user_search_history',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    teamId: text('team_id'),
    kind: text('kind').notNull(),
    queryText: text('query_text'),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    entityTitle: text('entity_title'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_user_search_history', columns: [t.id] }),
    idCheck(t.id, 'ush'),
    idCheck(t.orgId, 'org'),
    check('ck_user_search_history_kind', sql`${t.kind} in ('query', 'visit')`),
    check(
      'ck_user_search_history_entity_type',
      sql`${t.entityType} is null or ${t.entityType} in ('work', 'execution', 'spec', 'repo', 'member', 'page', 'node', 'connector', 'template', 'drift', 'todo', 'observation', 'proposal', 'review')`,
    ),
    check('ck_user_search_history_version_positive', sql`${t.version} >= 1`),
    index('ix_user_search_history_org_member_created').on(t.orgId, t.memberId, t.createdAt),
  ],
);
