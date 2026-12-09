// Model gateway call and short-lived scoped key usage record table (SF-6 T006, D-7, R-connect-005).
import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { connectSchema } from './schema.js';

export const modelCallRecord = connectSchema.table(
  'model_call_record',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    executionRunId: text('execution_run_id').notNull(),
    callMode: text('call_mode').notNull().default('team_api'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    scopedKeyId: text('scoped_key_id'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    estimatedCostCents: integer('estimated_cost_cents').notNull().default(0),
    status: text('status').notNull().default('active'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_model_call_record', columns: [t.id] }),
    idCheck(t.id, 'mcr'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    idCheck(t.executionRunId, 'run'),
    check('ck_model_call_record_call_mode', sql`${t.callMode} in ('personal_subscription', 'team_api')`),
    check(
      'ck_model_call_record_provider_length',
      sql`char_length(${t.provider}) >= 1 and char_length(${t.provider}) <= 64`,
    ),
    check('ck_model_call_record_model_length', sql`char_length(${t.model}) >= 1 and char_length(${t.model}) <= 128`),
    check('ck_model_call_record_prompt_tokens_nonneg', sql`${t.promptTokens} >= 0`),
    check('ck_model_call_record_completion_tokens_nonneg', sql`${t.completionTokens} >= 0`),
    check('ck_model_call_record_cost_nonneg', sql`${t.estimatedCostCents} >= 0`),
    check('ck_model_call_record_status', sql`${t.status} in ('active', 'completed', 'revoked', 'rejected')`),
    check('ck_model_call_record_version_positive', sql`${t.version} >= 1`),
    index('ix_model_call_record_org_work').on(t.orgId, t.workId),
    index('ix_model_call_record_org_run').on(t.orgId, t.executionRunId),
  ],
);
