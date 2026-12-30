// Identity directory and emergency admin tables (SF-5 T003, D-2, D-3, R-identity-001/002).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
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
    logoPng: text('logo_png'),
    leadMemberId: text('lead_member_id'),
    externalGroupId: text('external_group_id'),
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
    foreignKey({ name: 'fk_team_lead', columns: [t.orgId, t.leadMemberId], foreignColumns: [member.orgId, member.id] }),
    idCheck(t.orgId, 'org'),
    check('ck_team_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_team_logo_png_size', sql`octet_length(${t.logoPng}) <= 174764`),
    check('ck_team_slug_length', sql`char_length(${t.slug}) >= 1 and char_length(${t.slug}) <= 100`),
    check('ck_team_sync_source', sql`${t.syncSource} in ('manual', 'idp', 'scim')`),
    check('ck_team_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_team_org_id').on(t.orgId, t.id),
    check(
      'ck_team_external_group_id',
      sql`${t.externalGroupId} is null or char_length(${t.externalGroupId}) between 1 and 256`,
    ),
    uniqueIndex('uq_team_org_external_group')
      .on(t.orgId, t.externalGroupId)
      .where(sql`${t.externalGroupId} is not null`),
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
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }),
    title: text('title'),
    sessionHashes: jsonb('session_hashes')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    suspended: boolean('suspended').notNull().default(false),
    sessionsRevokedAt: timestamp('sessions_revoked_at', { withTimezone: true }),
    managerMemberId: text('supervisor_member_id'),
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
    check('ck_member_suspended', sql`NOT ${t.suspended} OR ${t.deactivatedAt} IS NOT NULL`),
    foreignKey({ name: 'fk_member_manager', columns: [t.managerMemberId], foreignColumns: [t.id] }).onDelete(
      'restrict',
    ),
    check('ck_member_manager', sql`${t.managerMemberId} <> ${t.id}`),
    idCheck(t.orgId, 'org'),
    check('ck_member_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_member_email_length', sql`char_length(${t.email}) >= 3 and char_length(${t.email}) <= 320`),
    check('ck_member_source', sql`${t.source} in ('idp', 'invite', 'local')`),
    check('ck_member_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_member_org_id').on(t.orgId, t.id),
    check('ck_member_title', sql`char_length(${t.title}) between 1 and 120`),
    uniqueIndex('uq_member_org_email').on(t.orgId, t.email),
    index('ix_member_org_external_subject').on(t.orgId, t.externalSubject),
    index('ix_member_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const teamDepartment = identitySchema.table(
  'team_department',
  {
    parentId: text('parent_id'),
    leadMemberId: text('lead_member_id'),
    sortOrder: integer('sort_order').notNull().default(0),
    syncSource: text('sync_source').notNull().default('manual'),
    externalDeptId: text('external_dept_id'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    name: text('name').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_department', columns: [t.id] }),
    idCheck(t.id, 'dep'),
    idCheck(t.orgId, 'org'),
    idCheck(t.teamId, 'tem'),
    check('ck_team_department_version_positive', sql`${t.version} >= 1`),
    check('ck_team_department_name', sql`char_length(trim(${t.name})) between 1 and 255`),
    foreignKey({ name: 'fk_department_team', columns: [t.orgId, t.teamId], foreignColumns: [team.orgId, team.id] }),
    uniqueIndex('uq_department_org_team_id').on(t.orgId, t.teamId, t.id),
    check('ck_department_parent', sql`${t.parentId}<>${t.id}`),
    check('ck_department_source', sql`${t.syncSource} in ('manual','feishu','slack','wecom','dingtalk','scim')`),
    foreignKey({
      name: 'fk_department_parent',
      columns: [t.orgId, t.teamId, t.parentId],
      foreignColumns: [t.orgId, t.teamId, t.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_department_lead',
      columns: [t.orgId, t.leadMemberId],
      foreignColumns: [member.orgId, member.id],
    }),
    // 0016 also sets NULLS NOT DISTINCT for root siblings. Drizzle only
    // exposes nullsNotDistinct() on constraints, which cannot be partial.
    uniqueIndex('uq_active_department_sibling')
      .on(t.orgId, t.teamId, t.parentId, t.name)
      .where(sql`${t.archivedAt} is null`),
  ],
);

export const teamMember = identitySchema.table(
  'team_member',
  {
    companyName: text('company_name'),
    employeeNumber: text('employee_number'),
    departmentId: text('department_id'),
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
    foreignKey({
      name: 'fk_team_member_department',
      columns: [t.orgId, t.teamId, t.departmentId],
      foreignColumns: [teamDepartment.orgId, teamDepartment.teamId, teamDepartment.id],
    }),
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
    uniqueIndex('uq_external_member_provider')
      .on(t.orgId, t.provider, t.memberId)
      .where(sql`${t.status}='linked' AND ${t.memberId} IS NOT NULL`),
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

export const invitation = identitySchema.table(
  'invitation',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    source: text('source').notNull(),
    email: text('email'),
    inviteeName: text('invitee_name'),
    externalProvider: text('external_provider'),
    externalUserId: text('external_user_id'),
    teamIds: jsonb('team_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    departmentId: text('department_id'),
    roleCodes: jsonb('role_codes').$type<string[]>().notNull().default([]),
    roleCode: text('role_code').notNull().default('member'),
    tokenHash: text('token_hash').notNull(),
    status: text('status').notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true })
      .notNull()
      .default(sql`(now() + '7 days'::interval)`),
    maxUses: integer('max_uses').notNull().default(1),
    usedCount: integer('used_count').notNull().default(0),
    allowedDomains: jsonb('allowed_domains')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    parentId: text('parent_id'),
    invitedBy: text('invited_by').notNull(),
    acceptedMemberId: text('accepted_member_id'),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_invitation', columns: [t.id] }),
    check('ck_invitation_role_codes', sql`jsonb_typeof(${t.roleCodes})='array'`),
    idCheck(t.id, 'inv'),
    idCheck(t.orgId, 'org'),
    check('ck_invitation_source', sql`source in ('email','directory','link')`),
    check(
      'ck_invitation_email',
      sql`(source = 'link' and email is null) or (source <> 'link' and email is not null and email = lower(trim(email)))`,
    ),
    check('ck_invitation_status', sql`status in ('pending','accepted','revoked','expired')`),
    check('ck_invitation_uses', sql`max_uses >= 1 and used_count >= 0 and used_count <= max_uses`),
    check('ck_invitation_version_positive', sql`version >= 1`),
    uniqueIndex('uq_invitation_org_token').on(t.orgId, t.tokenHash),
  ],
);

export const teamMemberDepartment = identitySchema.table(
  'team_member_department',
  {
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    memberId: text('member_id').notNull(),
    departmentId: text('department_id').notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_team_member_department', columns: [t.id] }),
    idCheck(t.id, 'tmd'),
    idCheck(t.orgId, 'org'),
    foreignKey({
      name: 'fk_tmd_membership',
      columns: [t.orgId, t.teamId, t.memberId],
      foreignColumns: [teamMember.orgId, teamMember.teamId, teamMember.memberId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_tmd_department',
      columns: [t.orgId, t.teamId, t.departmentId],
      foreignColumns: [teamDepartment.orgId, teamDepartment.teamId, teamDepartment.id],
    }),
    uniqueIndex('uq_tmd_link').on(t.orgId, t.teamId, t.memberId, t.departmentId),
    uniqueIndex('uq_tmd_primary')
      .on(t.orgId, t.teamId, t.memberId)
      .where(sql`${t.isPrimary}`),
  ],
);

export const teamUserGroup = identitySchema.table(
  'team_user_group',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    name: text('name').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_user_group', columns: [t.id] }),
    idCheck(t.id, 'tug'),
    idCheck(t.orgId, 'org'),
    check('ck_team_user_group_name', sql`char_length(${t.name}) BETWEEN 1 AND 64`),
    foreignKey({ name: 'fk_tug_team', columns: [t.orgId, t.teamId], foreignColumns: [team.orgId, team.id] }).onDelete(
      'cascade',
    ),
    uniqueIndex('uq_tug_team_id').on(t.orgId, t.teamId, t.id),
    uniqueIndex('uq_tug_name').on(t.orgId, t.teamId, t.name),
  ],
);

export const teamUserGroupMember = identitySchema.table(
  'team_user_group_member',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    groupId: text('group_id').notNull(),
    memberId: text('member_id').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_user_group_member', columns: [t.id] }),
    idCheck(t.id, 'tgm'),
    idCheck(t.orgId, 'org'),
    foreignKey({
      name: 'fk_tgm_group',
      columns: [t.orgId, t.teamId, t.groupId],
      foreignColumns: [teamUserGroup.orgId, teamUserGroup.teamId, teamUserGroup.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_tgm_member',
      columns: [t.orgId, t.teamId, t.memberId],
      foreignColumns: [teamMember.orgId, teamMember.teamId, teamMember.memberId],
    }).onDelete('cascade'),
    uniqueIndex('uq_tgm_link').on(t.orgId, t.teamId, t.groupId, t.memberId),
  ],
);

export const revokedSession = identitySchema.table(
  'revoked_session',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_revoked_session', columns: [t.id] }),
    idCheck(t.id, 'rvs'),
    idCheck(t.orgId, 'org'),
    check('ck_revoked_session_hash', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    uniqueIndex('uq_revoked_session_token').on(t.orgId, t.tokenHash),
    index('ix_revoked_session_expiry').on(t.orgId, t.expiresAt),
  ],
);

export const teamUserGroupRole = identitySchema.table(
  'team_user_group_role',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    teamId: text('team_id').notNull(),
    groupId: text('group_id').notNull(),
    roleCode: text('role_code').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_team_user_group_role', columns: [t.id] }),
    idCheck(t.id, 'tgr'),
    idCheck(t.orgId, 'org'),
    foreignKey({
      name: 'fk_tgr_group',
      columns: [t.orgId, t.teamId, t.groupId],
      foreignColumns: [teamUserGroup.orgId, teamUserGroup.teamId, teamUserGroup.id],
    }).onDelete('cascade'),
    check(
      'ck_tgr_role',
      sql`${t.roleCode} IN ('team_lead', 'member', 'viewer', 'requirement_reviewer', 'design_reviewer', 'merge_approver')`,
    ),
    uniqueIndex('uq_tgr_link').on(t.orgId, t.teamId, t.groupId, t.roleCode),
  ],
);
