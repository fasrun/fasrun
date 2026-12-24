import { unique } from 'drizzle-orm/pg-core';
// Dual-control security policy and change proposal tables in governance schema (SF-8 T001, D-1, R-governance-002).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, jsonb, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { governanceSchema } from './schema.js';

export const securityPolicy = governanceSchema.table(
  'security_policy',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    category: text('category').notNull(),
    scopeType: text('scope_type').notNull().default('organization'),
    scopeRefId: text('scope_ref_id').notNull(),
    name: text('name').notNull(),
    rulePayload: jsonb('rule_payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: text('status').notNull().default('active'),
    proposedBy: text('proposed_by').notNull(),
    confirmedBy: text('confirmed_by').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_security_policy', columns: [t.id] }),
    idCheck(t.id, 'pol'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_security_policy_category',
      sql`${t.category} in ('content_exclusion', 'model_provider', 'mcp_tool', 'network_egress')`,
    ),
    check('ck_security_policy_scope_type', sql`${t.scopeType} in ('organization', 'team', 'project')`),
    check(
      'ck_security_policy_scope_ref_id_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 200`,
    ),
    check('ck_security_policy_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`),
    check('ck_security_policy_status', sql`${t.status} in ('active', 'superseded')`),
    check(
      'ck_security_policy_proposed_by_length',
      sql`char_length(${t.proposedBy}) >= 1 and char_length(${t.proposedBy}) <= 200`,
    ),
    check(
      'ck_security_policy_confirmed_by_length',
      sql`char_length(${t.confirmedBy}) >= 1 and char_length(${t.confirmedBy}) <= 200`,
    ),
    check('ck_security_policy_sod_distinct', sql`${t.proposedBy} <> ${t.confirmedBy}`),
    check(
      'ck_security_policy_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    index('ix_security_policy_org_category_status').on(t.orgId, t.category, t.status),
    index('ix_security_policy_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const securityPolicyProposal = governanceSchema.table(
  'security_policy_proposal',
  {
    id: text('id').notNull(),
    proposalSeq: integer('proposal_seq').notNull(),
    proposalCode: text('proposal_code').notNull(),
    orgId: text('org_id').notNull(),
    targetPolicyId: text('target_policy_id'),
    category: text('category').notNull(),
    scopeType: text('scope_type').notNull().default('organization'),
    scopeRefId: text('scope_ref_id').notNull(),
    name: text('name').notNull(),
    rulePayload: jsonb('rule_payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: text('status').notNull().default('proposed'),
    proposedBy: text('proposed_by').notNull(),
    confirmedBy: text('confirmed_by'),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_security_policy_proposal_org_code').on(t.orgId, t.proposalCode),
    primaryKey({ name: 'pk_security_policy_proposal', columns: [t.id] }),
    foreignKey({
      name: 'fk_security_policy_proposal_target_policy_id',
      columns: [t.targetPolicyId],
      foreignColumns: [securityPolicy.id],
    }),
    idCheck(t.id, 'prp'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_security_policy_proposal_category',
      sql`${t.category} in ('content_exclusion', 'model_provider', 'mcp_tool', 'network_egress')`,
    ),
    check('ck_security_policy_proposal_scope_type', sql`${t.scopeType} in ('organization', 'team', 'project')`),
    check(
      'ck_security_policy_proposal_scope_ref_id_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 200`,
    ),
    check(
      'ck_security_policy_proposal_name_length',
      sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 200`,
    ),
    check('ck_security_policy_proposal_status', sql`${t.status} in ('proposed', 'confirmed', 'rejected')`),
    check(
      'ck_security_policy_proposal_proposed_by_length',
      sql`char_length(${t.proposedBy}) >= 1 and char_length(${t.proposedBy}) <= 200`,
    ),
    check(
      'ck_security_policy_proposal_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    index('ix_security_policy_proposal_org_status').on(t.orgId, t.status),
    index('ix_security_policy_proposal_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);
