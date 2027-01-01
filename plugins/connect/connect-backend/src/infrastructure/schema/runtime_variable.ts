import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { connectSchema } from './schema.js';
export const runtimeVariable = connectSchema.table(
  'runtime_variable',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    key: text('key').notNull(),
    kind: text('kind').notNull(),
    allowTeamOverride: boolean('allow_team_override').notNull(),
    valueText: text('value_text'),
    envelope: jsonb('envelope'),
    keyFingerprint: text('key_fingerprint'),
    description: text('description').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    check('ck_runtime_variable_key', sql`"key" ~ '^[A-Z][A-Z0-9_]{1,63}$'`),
    check(
      'ck_runtime_variable_kind',
      sql`("kind"='var' AND "value_text" IS NOT NULL AND "envelope" IS NULL AND "key_fingerprint" IS NULL) OR ("kind"='secret' AND "value_text" IS NULL AND "envelope" IS NOT NULL AND "key_fingerprint" IS NOT NULL)`,
    ),
    primaryKey({ name: 'pk_runtime_variable', columns: [t.id] }),
    idCheck(t.id, 'var'),
    idCheck(t.orgId, 'org'),
    check('ck_runtime_variable_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_runtime_variable_org_scope').on(t.orgId, t.teamId, t.key),
  ],
);
