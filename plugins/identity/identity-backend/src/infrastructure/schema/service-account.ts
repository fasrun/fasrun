// Drizzle schema for identity.service_account, identity.service_account_token, and identity.directory_sync_run (SF-8 T002, D-2, R-identity-007).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { identitySchema } from './schema.js';

export const serviceAccount = identitySchema.table(
  'service_account',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_service_account', columns: [t.id] }),
    idCheck(t.id, 'sac'),
    idCheck(t.orgId, 'org'),
    check('ck_service_account_scope_type', sql`${t.scopeType} in ('organization', 'team')`),
    check(
      'ck_service_account_scope_ref_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 128`,
    ),
    check('ck_service_account_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_service_account_description_length', sql`char_length(${t.description}) <= 1000`),
    check('ck_service_account_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_service_account_org_scope_name').on(t.orgId, t.scopeType, t.scopeRefId, t.name),
    index('ix_service_account_org_scope').on(t.orgId, t.scopeType, t.scopeRefId),
  ],
);

export const serviceAccountToken = identitySchema.table(
  'service_account_token',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    serviceAccountId: text('service_account_id').notNull(),
    tokenPrefix: text('token_prefix').notNull(),
    tokenHash: text('token_hash').notNull(),
    scopes: jsonb('scopes')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_service_account_token', columns: [t.id] }),
    idCheck(t.id, 'sat'),
    idCheck(t.orgId, 'org'),
    idCheck(t.serviceAccountId, 'sac'),
    foreignKey({
      name: 'fk_service_account_token_account',
      columns: [t.serviceAccountId],
      foreignColumns: [serviceAccount.id],
    }),
    check(
      'ck_service_account_token_prefix_length',
      sql`char_length(${t.tokenPrefix}) >= 1 and char_length(${t.tokenPrefix}) <= 48`,
    ),
    check('ck_service_account_token_hash_length', sql`char_length(${t.tokenHash}) = 64`),
    check('ck_service_account_token_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_service_account_token_org_hash').on(t.orgId, t.tokenHash),
    index('ix_service_account_token_org_account').on(t.orgId, t.serviceAccountId),
  ],
);

export const directorySyncRun = identitySchema.table(
  'directory_sync_run',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    provider: text('provider').notNull(),
    addedCount: integer('added_count').notNull().default(0),
    deactivatedCount: integer('deactivated_count').notNull().default(0),
    pendingLinkCount: integer('pending_link_count').notNull().default(0),
    status: text('status').notNull().default('completed'),
    summary: jsonb('summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_directory_sync_run', columns: [t.id] }),
    idCheck(t.id, 'dsr'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_directory_sync_run_provider_length',
      sql`char_length(${t.provider}) >= 1 and char_length(${t.provider}) <= 64`,
    ),
    check('ck_directory_sync_run_added_nonneg', sql`${t.addedCount} >= 0`),
    check('ck_directory_sync_run_deactivated_nonneg', sql`${t.deactivatedCount} >= 0`),
    check('ck_directory_sync_run_pending_nonneg', sql`${t.pendingLinkCount} >= 0`),
    check('ck_directory_sync_run_status', sql`${t.status} in ('completed', 'partial', 'failed')`),
    check('ck_directory_sync_run_version_positive', sql`${t.version} >= 1`),
    index('ix_directory_sync_run_org_created').on(t.orgId, t.createdAt, t.id),
  ],
);
