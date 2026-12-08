// Role assignment and permission rule tables for 14 built-in roles & 2.17 matrix (SF-5 T005, D-4, R-identity-003).
import { idCheck } from '@fasrun/backend-defaults';
import type { BuiltInRoleCode, DynamicPrincipalDomain } from '@fasrun/plugin-identity-common';
import type { ConditionExpression } from '@fasrun/plugin-orchestration-common';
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

export const roleAssignment = identitySchema.table(
  'role_assignment',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    roleCode: text('role_code').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_role_assignment', columns: [t.id] }),
    idCheck(t.id, 'ras'),
    idCheck(t.orgId, 'org'),
    idCheck(t.memberId, 'mem'),
    foreignKey({ name: 'fk_role_assignment_member', columns: [t.memberId], foreignColumns: [member.id] }),
    check(
      'ck_role_assignment_role_code_length',
      sql`char_length(${t.roleCode}) >= 1 and char_length(${t.roleCode}) <= 64`,
    ),
    check(
      'ck_role_assignment_scope_type',
      sql`${t.scopeType} in ('platform', 'organization', 'team', 'project', 'personal')`,
    ),
    check(
      'ck_role_assignment_scope_ref_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 128`,
    ),
    check('ck_role_assignment_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_role_assignment_org_member_role_scope').on(
      t.orgId,
      t.memberId,
      t.roleCode,
      t.scopeType,
      t.scopeRefId,
    ),
    index('ix_role_assignment_org_member').on(t.orgId, t.memberId),
  ],
);

export const permissionRule = identitySchema.table(
  'permission_rule',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    ruleKey: text('rule_key').notNull(),
    permission: text('permission').notNull(),
    grantedRoles: jsonb('granted_roles')
      .$type<BuiltInRoleCode[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    dynamicDomains: jsonb('dynamic_domains')
      .$type<DynamicPrincipalDomain[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    additionalCheck: jsonb('additional_check').$type<ConditionExpression | null>(),
    additionalCheckNote: text('additional_check_note'),
    isBuiltin: boolean('is_builtin').notNull().default(false),
    isCustomized: boolean('is_customized').notNull().default(false),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_permission_rule', columns: [t.id] }),
    idCheck(t.id, 'prm'),
    idCheck(t.orgId, 'org'),
    check('ck_permission_rule_key_length', sql`char_length(${t.ruleKey}) >= 1 and char_length(${t.ruleKey}) <= 120`),
    check(
      'ck_permission_rule_permission_length',
      sql`char_length(${t.permission}) >= 1 and char_length(${t.permission}) <= 120`,
    ),
    check('ck_permission_rule_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_permission_rule_org_key').on(t.orgId, t.ruleKey),
    index('ix_permission_rule_org_permission').on(t.orgId, t.permission),
  ],
);
