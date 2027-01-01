import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, unique, check, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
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
export const notificationTemplateOverride = entrySchema.table(
  'notification_template_override',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    channel: text('channel').notNull(),
    scenario: text('scenario').notNull(),
    locale: text('locale').notNull(),
    subjectTemplate: text('subject_template').notNull(),
    bodyTemplate: text('body_template').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_notification_template_override', columns: [t.id] }),
    idCheck(t.id, 'nto'),
    idCheck(t.orgId, 'org'),
    check('ck_notification_template_override_version_positive', sql`${t.version} >= 1`),
    unique('uq_notification_template_override').on(t.orgId, t.channel, t.scenario, t.locale),
    check('ck_nto_channel', sql`${t.channel} in ('email','feishu')`),
    check('ck_nto_locale', sql`${t.locale} in ('zh-CN','zh-TW','en')`),
    check('ck_nto_scenario', sql`char_length(${t.scenario}) between 1 and 80`),
    check('ck_nto_subject', sql`char_length(${t.subjectTemplate}) between 1 and 240`),
    check('ck_nto_body', sql`char_length(${t.bodyTemplate}) between 1 and 4000`),
  ],
);
