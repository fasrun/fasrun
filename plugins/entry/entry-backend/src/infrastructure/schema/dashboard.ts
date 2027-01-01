import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';
export const teamDashboardLayout = entrySchema.table(
  'team_dashboard_layout',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    layout: jsonb('layout').$type<{ id: string; wide: boolean }[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_dashboard_layout', columns: [t.id] }),
    idCheck(t.id, 'tdl'),
    idCheck(t.orgId, 'org'),
    check('ck_team_dashboard_layout_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_team_dashboard_layout_org_team').on(t.orgId, t.teamId),
  ],
);
