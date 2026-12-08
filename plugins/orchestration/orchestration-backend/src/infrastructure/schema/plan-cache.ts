// Orchestration plan_cache table (SF-5 T013, D-13, R-orchestration-007, TC-CF-008).
import { idCheck } from '@fasrun/backend-defaults';
import type { PlanDocument } from '@fasrun/plugin-orchestration-common';
import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { orchestrationSchema } from './schema.js';

export const planCache = orchestrationSchema.table(
  'plan_cache',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workflowVersion: text('workflow_version').notNull(),
    specStructureHash: text('spec_structure_hash').notNull(),
    envTemplateVersion: text('env_template_version').notNull(),
    policyVersion: text('policy_version').notNull(),
    structureSignature: text('structure_signature').notNull(),
    planTemplate: jsonb('plan_template').$type<PlanDocument>().notNull(),
    hitCount: integer('hit_count').notNull().default(0),
    lastHitAt: timestamp('last_hit_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_plan_cache', columns: [t.id] }),
    idCheck(t.id, 'plc'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_plan_cache_workflow_version_length',
      sql`char_length(${t.workflowVersion}) >= 1 and char_length(${t.workflowVersion}) <= 64`,
    ),
    check(
      'ck_plan_cache_spec_structure_hash_length',
      sql`char_length(${t.specStructureHash}) >= 1 and char_length(${t.specStructureHash}) <= 128`,
    ),
    check(
      'ck_plan_cache_env_template_version_length',
      sql`char_length(${t.envTemplateVersion}) >= 1 and char_length(${t.envTemplateVersion}) <= 64`,
    ),
    check(
      'ck_plan_cache_policy_version_length',
      sql`char_length(${t.policyVersion}) >= 1 and char_length(${t.policyVersion}) <= 64`,
    ),
    check(
      'ck_plan_cache_structure_signature_length',
      sql`char_length(${t.structureSignature}) >= 1 and char_length(${t.structureSignature}) <= 128`,
    ),
    check('ck_plan_cache_hit_count_nonneg', sql`${t.hitCount} >= 0`),
    check('ck_plan_cache_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_plan_cache_org_key').on(
      t.orgId,
      t.workflowVersion,
      t.specStructureHash,
      t.envTemplateVersion,
      t.policyVersion,
    ),
    index('ix_plan_cache_org_signature').on(t.orgId, t.structureSignature),
  ],
);
