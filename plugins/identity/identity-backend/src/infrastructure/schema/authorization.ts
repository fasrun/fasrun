// Immutable authorization records, append-only revocations, and short-lived agent identities (SF-5 T006, D-5, D-6).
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

export const authorizationRecord = identitySchema.table(
  'authorization_record',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    policyVersion: text('policy_version').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    requestStrength: text('request_strength').notNull(),
    matchedRule: text('matched_rule').notNull(),
    principalId: text('principal_id').notNull(),
    source: text('source').notNull(),
    grantedPermissions: jsonb('granted_permissions')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    receiveScope: jsonb('receive_scope')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_authorization_record', columns: [t.id] }),
    idCheck(t.id, 'auth'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_authorization_record_policy_version_length',
      sql`char_length(${t.policyVersion}) >= 1 and char_length(${t.policyVersion}) <= 64`,
    ),
    check(
      'ck_authorization_record_scope_type',
      sql`${t.scopeType} in ('platform', 'organization', 'team', 'project', 'personal')`,
    ),
    check(
      'ck_authorization_record_scope_ref_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 128`,
    ),
    check('ck_authorization_record_request_strength', sql`${t.requestStrength} in ('explicit', 'inferred')`),
    check(
      'ck_authorization_record_matched_rule_length',
      sql`char_length(${t.matchedRule}) >= 1 and char_length(${t.matchedRule}) <= 128`,
    ),
    check(
      'ck_authorization_record_principal_id_length',
      sql`char_length(${t.principalId}) >= 1 and char_length(${t.principalId}) <= 128`,
    ),
    check(
      'ck_authorization_record_source_length',
      sql`char_length(${t.source}) >= 1 and char_length(${t.source}) <= 128`,
    ),
    index('ix_authorization_record_org_principal').on(t.orgId, t.principalId),
    index('ix_authorization_record_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const authorizationRevocation = identitySchema.table(
  'authorization_revocation',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    authorizationRecordId: text('authorization_record_id').notNull(),
    reason: text('reason').notNull(),
    revokedBy: text('revoked_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_authorization_revocation', columns: [t.id] }),
    idCheck(t.id, 'arv'),
    idCheck(t.orgId, 'org'),
    idCheck(t.authorizationRecordId, 'auth'),
    foreignKey({
      name: 'fk_authorization_revocation_record',
      columns: [t.authorizationRecordId],
      foreignColumns: [authorizationRecord.id],
    }),
    check(
      'ck_authorization_revocation_reason_length',
      sql`char_length(${t.reason}) >= 1 and char_length(${t.reason}) <= 500`,
    ),
    check(
      'ck_authorization_revocation_revoked_by_length',
      sql`char_length(${t.revokedBy}) >= 1 and char_length(${t.revokedBy}) <= 128`,
    ),
    uniqueIndex('uq_authorization_revocation_org_record').on(t.orgId, t.authorizationRecordId),
  ],
);

export const agentIdentity = identitySchema.table(
  'agent_identity',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    executionId: text('execution_id').notNull(),
    authorizationRecordId: text('authorization_record_id').notNull(),
    triggerMemberId: text('trigger_member_id').notNull(),
    grantedPermissions: jsonb('granted_permissions')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_agent_identity', columns: [t.id] }),
    idCheck(t.id, 'agt'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    idCheck(t.authorizationRecordId, 'auth'),
    idCheck(t.triggerMemberId, 'mem'),
    foreignKey({
      name: 'fk_agent_identity_authorization_record',
      columns: [t.authorizationRecordId],
      foreignColumns: [authorizationRecord.id],
    }),
    check(
      'ck_agent_identity_execution_id_length',
      sql`char_length(${t.executionId}) >= 1 and char_length(${t.executionId}) <= 128`,
    ),
    check('ck_agent_identity_version_positive', sql`${t.version} >= 1`),
    index('ix_agent_identity_org_execution').on(t.orgId, t.executionId),
    index('ix_agent_identity_org_auth_record').on(t.orgId, t.authorizationRecordId),
    index('ix_agent_identity_org_work').on(t.orgId, t.workId),
  ],
);
