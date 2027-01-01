import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { entrySchema } from './schema.js';
export const notificationRoutingPolicy = entrySchema.table(
  'notification_routing_policy',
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
    primaryKey({ name: 'pk_notification_routing_policy', columns: [t.id] }),
    idCheck(t.id, 'nrp'),
    idCheck(t.orgId, 'org'),
    check('ck_notification_routing_policy_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_notification_routing_policy_org_scope').on(t.orgId, t.scopeRef),
  ],
);
