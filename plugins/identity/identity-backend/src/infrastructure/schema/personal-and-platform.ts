import type { MemberOptions } from '@fasrun/plugin-identity-common';
// Drizzle schemas for personal settings (org RLS) and platform-level administration tables (platformLevel=true) (SF-8 T003, D-3, R-identity-008, R-identity-009).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { member } from './directory.js';
import { identitySchema } from './schema.js';

// --- Org-scoped RLS tables (R-identity-008) ---

export const memberPreference = identitySchema.table(
  'member_preference',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    timezone: text('timezone').notNull().default('Asia/Shanghai'),
    theme: text('theme').notNull().default('system'),
    defaultOrgId: text('default_org_id'),
    options: jsonb('options')
      .$type<MemberOptions>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    defaultTeamId: text('default_team_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_member_preference', columns: [t.id] }),
    idCheck(t.id, 'mpr'),
    idCheck(t.orgId, 'org'),
    idCheck(t.memberId, 'mem'),
    foreignKey({
      name: 'fk_member_preference_member',
      columns: [t.memberId],
      foreignColumns: [member.id],
    }),
    check(
      'ck_member_preference_timezone_length',
      sql`char_length(${t.timezone}) >= 1 and char_length(${t.timezone}) <= 80`,
    ),
    check('ck_member_preference_theme', sql`${t.theme} in ('light', 'dark', 'system')`),
    check('ck_member_preference_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_member_preference_org_member').on(t.orgId, t.memberId),
  ],
);

export const personalAccessToken = identitySchema.table(
  'personal_access_token',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    name: text('name').notNull(),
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
    primaryKey({ name: 'pk_personal_access_token', columns: [t.id] }),
    idCheck(t.id, 'pat'),
    idCheck(t.orgId, 'org'),
    idCheck(t.memberId, 'mem'),
    foreignKey({
      name: 'fk_personal_access_token_member',
      columns: [t.memberId],
      foreignColumns: [member.id],
    }),
    check('ck_personal_access_token_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check(
      'ck_personal_access_token_prefix_length',
      sql`char_length(${t.tokenPrefix}) >= 1 and char_length(${t.tokenPrefix}) <= 48`,
    ),
    check('ck_personal_access_token_hash_length', sql`char_length(${t.tokenHash}) = 64`),
    check('ck_personal_access_token_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_personal_access_token_org_hash').on(t.orgId, t.tokenHash),
    index('ix_personal_access_token_org_member').on(t.orgId, t.memberId),
  ],
);

export const authorizedClient = identitySchema.table(
  'authorized_client',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    clientId: text('client_id').notNull(),
    clientName: text('client_name').notNull(),
    scopes: jsonb('scopes')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_authorized_client', columns: [t.id] }),
    idCheck(t.id, 'acl'),
    idCheck(t.orgId, 'org'),
    idCheck(t.memberId, 'mem'),
    foreignKey({
      name: 'fk_authorized_client_member',
      columns: [t.memberId],
      foreignColumns: [member.id],
    }),
    check(
      'ck_authorized_client_client_id_length',
      sql`char_length(${t.clientId}) >= 1 and char_length(${t.clientId}) <= 128`,
    ),
    check(
      'ck_authorized_client_client_name_length',
      sql`char_length(${t.clientName}) >= 1 and char_length(${t.clientName}) <= 200`,
    ),
    check('ck_authorized_client_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_authorized_client_org_member_client').on(t.orgId, t.memberId, t.clientId),
    index('ix_authorized_client_org_member').on(t.orgId, t.memberId),
  ],
);

// --- Platform-level tables (platformLevel: true — no org_id, no tenant RLS, R-identity-009) ---

export const platformSetting = identitySchema.table(
  'platform_setting',
  {
    id: text('id').notNull(),
    settingKey: text('setting_key').notNull(),
    payload: jsonb('payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_platform_setting', columns: [t.id] }),
    idCheck(t.id, 'pls'),
    check(
      'ck_platform_setting_key_length',
      sql`char_length(${t.settingKey}) >= 1 and char_length(${t.settingKey}) <= 120`,
    ),
    check('ck_platform_setting_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_platform_setting_key').on(t.settingKey),
  ],
);

export const platformReleaseRecord = identitySchema.table(
  'platform_release_record',
  {
    id: text('id').notNull(),
    componentVersion: text('component_version').notNull(),
    releaseType: text('release_type').notNull(),
    minNodeVersion: text('min_node_version').notNull(),
    maxNodeVersion: text('max_node_version'),
    stagingAcceptanceStatus: text('staging_acceptance_status').notNull().default('not_run'),
    stagingAcceptanceRef: text('staging_acceptance_ref'),
    stagingAcceptedAt: timestamp('staging_accepted_at', { withTimezone: true }),
    approvalStatus: text('approval_status').notNull().default('draft'),
    approvedBy: text('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_platform_release_record', columns: [t.id] }),
    idCheck(t.id, 'plr'),
    check(
      'ck_platform_release_record_version_length',
      sql`char_length(${t.componentVersion}) >= 1 and char_length(${t.componentVersion}) <= 64`,
    ),
    check('ck_platform_release_record_type', sql`${t.releaseType} in ('patch', 'minor', 'major')`),
    check(
      'ck_platform_release_record_min_node_length',
      sql`char_length(${t.minNodeVersion}) >= 1 and char_length(${t.minNodeVersion}) <= 64`,
    ),
    check(
      'ck_platform_release_record_staging_status',
      sql`${t.stagingAcceptanceStatus} in ('not_run', 'failed', 'passed')`,
    ),
    check(
      'ck_platform_release_record_approval_status',
      sql`${t.approvalStatus} in ('draft', 'approved', 'rolled_out', 'rejected')`,
    ),
    check('ck_platform_release_record_notes_length', sql`char_length(${t.notes}) <= 2000`),
    check('ck_platform_release_record_version_positive', sql`${t.version} >= 1`),
    index('ix_platform_release_record_created').on(t.createdAt, t.id),
  ],
);

export const platformBackupStatus = identitySchema.table(
  'platform_backup_status',
  {
    id: text('id').notNull(),
    lastFullBackupAt: timestamp('last_full_backup_at', { withTimezone: true }),
    walArchiveHealthy: boolean('wal_archive_healthy').notNull().default(true),
    walArchiveFailedCount: integer('wal_archive_failed_count').notNull().default(0),
    objectStorageLastBackupAt: timestamp('object_storage_last_backup_at', { withTimezone: true }),
    lastDrillAt: timestamp('last_drill_at', { withTimezone: true }),
    lastDrillStatus: text('last_drill_status').notNull().default('not_run'),
    offlineKeyCustodians: jsonb('offline_key_custodians')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_platform_backup_status', columns: [t.id] }),
    idCheck(t.id, 'pbs'),
    check('ck_platform_backup_status_wal_failed_nonneg', sql`${t.walArchiveFailedCount} >= 0`),
    check('ck_platform_backup_status_drill_status', sql`${t.lastDrillStatus} in ('not_run', 'passed', 'failed')`),
    check('ck_platform_backup_status_notes_length', sql`char_length(${t.notes}) <= 2000`),
    check('ck_platform_backup_status_version_positive', sql`${t.version} >= 1`),
  ],
);
