// Identity directory and emergency admin tables (SF-5 T003, D-2, D-3, R-identity-001/002).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { identitySchema } from './schema.js';

export const team = identitySchema.table(
  'team',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    syncSource: text('sync_source').notNull().default('manual'),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team', columns: [t.id] }),
    idCheck(t.id, 'tem'),
    idCheck(t.orgId, 'org'),
    check('ck_team_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_team_slug_length', sql`char_length(${t.slug}) >= 1 and char_length(${t.slug}) <= 100`),
    check('ck_team_sync_source', sql`${t.syncSource} in ('manual', 'idp', 'scim')`),
    check('ck_team_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_team_org_slug').on(t.orgId, t.slug),
    index('ix_team_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const member = identitySchema.table(
  'member',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    source: text('source').notNull().default('idp'),
    externalSubject: text('external_subject'),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_member', columns: [t.id] }),
    idCheck(t.id, 'mem'),
    idCheck(t.orgId, 'org'),
    check('ck_member_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_member_email_length', sql`char_length(${t.email}) >= 3 and char_length(${t.email}) <= 320`),
    check('ck_member_source', sql`${t.source} in ('idp', 'invite', 'local')`),
    check('ck_member_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_member_org_email').on(t.orgId, t.email),
    index('ix_member_org_external_subject').on(t.orgId, t.externalSubject),
    index('ix_member_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const teamMember = identitySchema.table(
  'team_member',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    memberId: text('member_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_member', columns: [t.id] }),
    idCheck(t.id, 'tmb'),
    idCheck(t.orgId, 'org'),
    idCheck(t.teamId, 'tem'),
    idCheck(t.memberId, 'mem'),
    foreignKey({ name: 'fk_team_member_team', columns: [t.teamId], foreignColumns: [team.id] }),
    foreignKey({ name: 'fk_team_member_member', columns: [t.memberId], foreignColumns: [member.id] }),
    check('ck_team_member_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_team_member_org_team_member').on(t.orgId, t.teamId, t.memberId),
    index('ix_team_member_org_member').on(t.orgId, t.memberId),
  ],
);

export const externalAccountLink = identitySchema.table(
  'external_account_link',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id'),
    provider: text('provider').notNull(),
    externalUserId: text('external_user_id').notNull(),
    externalUsername: text('external_username'),
    issuesEnabled: boolean('issues_enabled').notNull().default(true),
    issuesRepository: text('issues_repository'),
    status: text('status').notNull().default('pending_confirmation'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_external_account_link', columns: [t.id] }),
    idCheck(t.id, 'eal'),
    idCheck(t.orgId, 'org'),
    foreignKey({ name: 'fk_external_account_link_member', columns: [t.memberId], foreignColumns: [member.id] }),
    check(
      'ck_external_account_link_provider_length',
      sql`char_length(${t.provider}) >= 1 and char_length(${t.provider}) <= 64`,
    ),
    check(
      'ck_external_account_link_ext_id_length',
      sql`char_length(${t.externalUserId}) >= 1 and char_length(${t.externalUserId}) <= 200`,
    ),
    check('ck_external_account_link_status', sql`${t.status} in ('linked', 'pending_confirmation')`),
    check('ck_external_account_link_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_external_account_link_org_provider_user').on(t.orgId, t.provider, t.externalUserId),
    index('ix_external_account_link_org_member').on(t.orgId, t.memberId),
  ],
);

export const localAdminAccount = identitySchema.table(
  'local_admin_account',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    username: text('username').notNull(),
    passwordHash: text('password_hash').notNull(),
    totpSecretEncrypted: text('totp_secret_encrypted').notNull(),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_local_admin_account', columns: [t.id] }),
    idCheck(t.id, 'lad'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_local_admin_account_username_length',
      sql`char_length(${t.username}) >= 1 and char_length(${t.username}) <= 100`,
    ),
    check('ck_local_admin_account_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_local_admin_account_org_username').on(t.orgId, t.username),
  ],
);
