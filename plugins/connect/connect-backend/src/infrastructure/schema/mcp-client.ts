// Pre-registered MCP OAuth client table for C9 external access governance (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { connectSchema } from './schema.js';

export const mcpClientRegistration = connectSchema.table(
  'mcp_client_registration',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    clientId: text('client_id').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    allowedScopes: jsonb('allowed_scopes')
      .$type<string[]>()
      .notNull()
      .default(sql`'["work.view"]'::jsonb`),
    allowedGroups: jsonb('allowed_groups')
      .$type<string[]>()
      .notNull()
      .default(sql`'["work","spec","todo","knowledge","data"]'::jsonb`),
    redirectUris: jsonb('redirect_uris')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    enabled: boolean('enabled').notNull().default(true),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    disabledBy: text('disabled_by'),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_mcp_client_registration', columns: [t.id] }),
    idCheck(t.id, 'mcr'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_mcp_client_registration_client_id_length',
      sql`char_length(${t.clientId}) >= 2 and char_length(${t.clientId}) <= 120`,
    ),
    check('ck_mcp_client_registration_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check('ck_mcp_client_registration_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_mcp_client_registration_org_client_id').on(t.orgId, t.clientId),
    index('ix_mcp_client_registration_org_enabled').on(t.orgId, t.enabled),
  ],
);
