import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';
export const assistantPersonaSetting = entrySchema.table(
  'assistant_persona_setting',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    scopeRef: text('scope_ref').notNull(),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_assistant_persona_setting', columns: [t.id] }),
    idCheck(t.id, 'aps'),
    idCheck(t.orgId, 'org'),
    check('ck_assistant_persona_setting_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_assistant_persona_setting_org_scope').on(t.orgId, t.scopeRef),
  ],
);
