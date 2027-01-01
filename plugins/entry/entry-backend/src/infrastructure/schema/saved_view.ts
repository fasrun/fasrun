import type { SafeFilterAST } from '@fasrun/contracts-core';
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { primaryKey, check, integer, jsonb, text, timestamp, index, uniqueIndex, boolean } from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';
export const savedView = entrySchema.table(
  'saved_view',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull().default(''),
    ownerMemberId: text('owner_member_id').notNull(),
    scope: text('scope').notNull(),
    target: text('target').notNull(),
    name: text('name').notNull(),
    filterAstJson: jsonb('filter_ast_json').$type<SafeFilterAST>().notNull(),
    sortJson: jsonb('sort_json').$type<Record<string, 'asc' | 'desc'>>().notNull().default({}),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_saved_view', columns: [t.id] }),
    idCheck(t.id, 'svw'),
    idCheck(t.orgId, 'org'),
    check('ck_saved_view_scope', sql`scope in ('personal','team') and (scope <> 'team' or team_id <> '')`),
    check('ck_saved_view_target', sql`target in ('works','audit')`),
    check('ck_saved_view_name', sql`char_length(trim(name)) between 1 and 80`),
    check('ck_saved_view_version_positive', sql`version >= 1`),
    uniqueIndex('uq_saved_view_default_personal')
      .on(t.orgId, t.target, t.ownerMemberId)
      .where(sql`scope = 'personal' AND is_default = true`),
    uniqueIndex('uq_saved_view_default_team')
      .on(t.orgId, t.target, t.teamId)
      .where(sql`scope = 'team' AND is_default = true`),
    index('ix_saved_view_org').on(t.orgId, t.target, t.scope, t.teamId),
  ],
);
