import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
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
export const assistantEmployee = entrySchema.table(
  'assistant_employee',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    readOnlyOnly: boolean('read_only_only').notNull().default(false),
    model: jsonb('model_json'),
    allowedToolNames: jsonb('allowed_tool_names_json').notNull().default([]),
    skillPolicies: jsonb('skill_policies_json').notNull().default({}),
    recommendedPages: jsonb('recommended_pages_json').notNull().default([]),
    shortcutTasks: jsonb('shortcut_tasks_json').notNull().default([]),
    visibleTeamIds: jsonb('visible_team_ids_json').notNull().default([]),
    instructions: text('instructions').notNull().default(''),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    idCheck(t.id, 'aem'),
    idCheck(t.orgId, 'org'),
    primaryKey({ name: 'pk_assistant_employee', columns: [t.id] }),
    check('ck_assistant_employee_model_json', sql`model_json IS NULL OR jsonb_typeof(model_json) = 'object'`),
    check('ck_assistant_employee_allowed_tool_names_json', sql`jsonb_typeof(allowed_tool_names_json) = 'array'`),
    check('ck_assistant_employee_skill_policies_json', sql`jsonb_typeof(skill_policies_json) = 'object'`),
    check('ck_assistant_employee_recommended_pages_json', sql`jsonb_typeof(recommended_pages_json) = 'array'`),
    check('ck_assistant_employee_shortcut_tasks_json', sql`jsonb_typeof(shortcut_tasks_json) = 'array'`),
    check('ck_assistant_employee_visible_team_ids_json', sql`jsonb_typeof(visible_team_ids_json) = 'array'`),
    check('ck_assistant_employee_version', sql`version >= 1`),
    uniqueIndex('uq_employee_slug').on(t.orgId, t.slug),
  ],
);
