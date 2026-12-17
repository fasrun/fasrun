// Archived design.md capability-domain index table (SF-9 T006, D-6, R-spec-010, TC-KNW-003).
import { idCheck } from '@fasrun/backend-defaults';
import type { ArchivedDesignDecisionItem } from '@fasrun/plugin-spec-common';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { specSchema } from './schema.js';

export const archivedDesignIndex = specSchema.table(
  'archived_design_index',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    repo: text('repo').notNull().default('default'),
    changeId: text('change_id').notNull(),
    changeName: text('change_name').notNull(),
    archivedDate: text('archived_date').notNull(),
    archivePath: text('archive_path').notNull(),
    designPath: text('design_path').notNull(),
    capabilities: jsonb('capabilities')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    designItems: jsonb('design_items')
      .$type<ArchivedDesignDecisionItem[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    summary: text('summary').notNull(),
    dataRef: text('data_ref').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_archived_design_index', columns: [t.id] }),
    idCheck(t.id, 'adi'),
    idCheck(t.orgId, 'org'),
    check('ck_archived_design_index_repo_length', sql`char_length(${t.repo}) >= 1 and char_length(${t.repo}) <= 256`),
    check(
      'ck_archived_design_index_change_id_length',
      sql`char_length(${t.changeId}) >= 1 and char_length(${t.changeId}) <= 128`,
    ),
    check('ck_archived_design_index_archived_date_format', sql`${t.archivedDate} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'`),
    check('ck_archived_design_index_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_archived_design_index_org_repo_archive_path').on(t.orgId, t.repo, t.archivePath),
    index('ix_archived_design_index_org_repo_date').on(t.orgId, t.repo, t.archivedDate),
  ],
);
