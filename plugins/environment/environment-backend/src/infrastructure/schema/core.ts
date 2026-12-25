// Environment plugin core tables: execution_env_template (env_), execution_node (nod_), execution_run (run_), node_certificate_revocation (ncr_) (SF-6 T001, D-1, R-environment-001).
import { idCheck } from '@fasrun/backend-defaults';
import type {
  CallMode,
  E2eVerificationConfig,
  ExecutionHookConfig,
  ExecutionUsageSummary,
  ExecutionEnvTemplateRecord,
  ExecutionModelFields,
  ExecutorChainEntry,
  InstalledExecutor,
} from '@fasrun/plugin-environment-common';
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
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { environmentSchema } from './schema.js';

export const executionEnvTemplate = environmentSchema.table(
  'execution_env_template',
  {
    id: text('id').notNull(),
    templateSeq: integer('template_seq').notNull(),
    templateCode: text('template_code').notNull(),
    orgId: text('org_id').notNull(),
    name: text('name').notNull(),
    templateVersion: text('template_version').notNull().default('1.0.0'),
    modelRouting: jsonb('model_routing').$type<ExecutionEnvTemplateRecord['modelRouting']>(),
    executorChain: jsonb('executor_chain')
      .$type<ExecutorChainEntry[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    callModePreference: text('call_mode_preference').notNull().default('personal_first'),
    allowApiFallback: boolean('allow_api_fallback').notNull().default(true),
    requiredLabels: jsonb('required_labels')
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    allowedDomains: jsonb('allowed_domains')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    allowedTools: jsonb('allowed_tools')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    allowedModels: jsonb('allowed_models')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    preHooks: jsonb('pre_hooks')
      .$type<ExecutionHookConfig[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    postHooks: jsonb('post_hooks')
      .$type<ExecutionHookConfig[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    e2eConfig: jsonb('e2e_config').$type<E2eVerificationConfig | null>(),
    timeoutSeconds: integer('timeout_seconds').notNull().default(3600),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_env_template_org_code').on(t.orgId, t.templateCode),
    primaryKey({ name: 'pk_execution_env_template', columns: [t.id] }),
    idCheck(t.id, 'env'),
    idCheck(t.orgId, 'org'),
    check('ck_execution_env_template_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check(
      'ck_execution_env_template_tpl_version_length',
      sql`char_length(${t.templateVersion}) >= 1 and char_length(${t.templateVersion}) <= 40`,
    ),
    check('ck_execution_env_template_call_mode_pref', sql`${t.callModePreference} in ('personal_first', 'api_only')`),
    check('ck_execution_env_template_timeout_positive', sql`${t.timeoutSeconds} >= 10`),
    check('ck_execution_env_template_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_execution_env_template_org_name_ver').on(t.orgId, t.name, t.templateVersion),
    index('ix_execution_env_template_org').on(t.orgId),
  ],
);

export const executionNode = environmentSchema.table(
  'execution_node',
  {
    id: text('id').notNull(),
    nodeSeq: integer('node_seq').notNull(),
    nodeCode: text('node_code').notNull(),
    orgId: text('org_id').notNull(),
    settingsRevision: integer('settings_revision').notNull().default(0),
    ownerMemberId: text('owner_member_id').notNull(),
    teamIds: jsonb('team_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    name: text('name').notNull(),
    nodeVersion: text('node_version').notNull(),
    status: text('status').notNull().default('online'),
    executors: jsonb('executors')
      .$type<InstalledExecutor[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    enabledCallModes: jsonb('enabled_call_modes')
      .$type<CallMode[]>()
      .notNull()
      .default(sql`'["team_api"]'::jsonb`),
    personalQuotaCooldownUntil: timestamp('personal_quota_cooldown_until', { withTimezone: true }),
    labels: jsonb('labels')
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    cachedRepos: jsonb('cached_repos')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    maxConcurrency: integer('max_concurrency').notNull().default(2),
    activeRuns: integer('active_runs').notNull().default(0),
    certFingerprint: text('cert_fingerprint').notNull(),
    certRevokedAt: timestamp('cert_revoked_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_execution_node_org_code').on(t.orgId, t.nodeCode),
    primaryKey({ name: 'pk_execution_node', columns: [t.id] }),
    idCheck(t.id, 'nod'),
    idCheck(t.orgId, 'org'),
    idCheck(t.ownerMemberId, 'mem'),
    check('ck_execution_node_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check(
      'ck_execution_node_node_version_length',
      sql`char_length(${t.nodeVersion}) >= 1 and char_length(${t.nodeVersion}) <= 40`,
    ),
    check('ck_execution_node_status', sql`${t.status} in ('online', 'offline', 'incompatible', 'revoked')`),
    check('ck_execution_node_max_concurrency_positive', sql`${t.maxConcurrency} >= 1`),
    check('ck_execution_node_active_runs_nonneg', sql`${t.activeRuns} >= 0`),
    check(
      'ck_execution_node_cert_fp_length',
      sql`char_length(${t.certFingerprint}) >= 16 and char_length(${t.certFingerprint}) <= 128`,
    ),
    check('ck_execution_node_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_execution_node_org_cert_fp').on(t.orgId, t.certFingerprint),
    index('ix_execution_node_org_status').on(t.orgId, t.status),
  ],
);

export const executionRun = environmentSchema.table(
  'execution_run',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    workId: text('work_id').notNull(),
    stepRunId: text('step_run_id').notNull(),
    teamId: text('team_id'),
    executionCode: text('execution_code').notNull(),
    attemptNumber: integer('attempt_number').notNull().default(1),
    executorKey: text('executor_key').notNull(),
    callMode: text('call_mode').notNull().default('team_api'),
    nodeId: text('node_id'),
    branchName: text('branch_name').notNull(),
    status: text('status').notNull().default('queued'),
    queueReason: text('queue_reason'),
    infraRetryCount: integer('infra_retry_count').notNull().default(0),
    activeElapsedMs: integer('active_elapsed_ms').notNull().default(0),
    lastSeqAcked: integer('last_seq_acked').notNull().default(0),
    agentIdentityId: text('agent_identity_id'),
    modelKeyId: text('model_key_id'),
    requestedModel: text('requested_model').$type<NonNullable<ExecutionModelFields['requestedModel']>>(),
    resolvedModel: text('resolved_model').$type<NonNullable<ExecutionModelFields['resolvedModel']>>(),
    actualModel: text('actual_model').$type<NonNullable<ExecutionModelFields['actualModel']>>(),
    reasoningEffort: text('reasoning_effort').$type<NonNullable<ExecutionModelFields['reasoningEffort']>>(),
    modelTier: text('model_tier').$type<NonNullable<ExecutionModelFields['modelTier']>>(),
    modelRoutingReason: text('model_routing_reason').$type<NonNullable<ExecutionModelFields['modelRoutingReason']>>(),
    usageSummary: jsonb('usage_summary').$type<ExecutionUsageSummary | null>(),
    outputDataRef: text('output_data_ref'),
    evidenceRefs: jsonb('evidence_refs')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_execution_run', columns: [t.id] }),
    idCheck(t.id, 'run'),
    idCheck(t.orgId, 'org'),
    idCheck(t.workId, 'wrk'),
    idCheck(t.stepRunId, 'stp'),
    foreignKey({
      name: 'fk_execution_run_node',
      columns: [t.nodeId],
      foreignColumns: [executionNode.id],
    }),
    unique('uq_execution_run_org_code').on(t.orgId, t.executionCode),
    check('ck_execution_run_code', sql`${t.executionCode} ~ '^EXE-([0-9]+-)?[1-9][0-9]*$'`),
    check('ck_execution_run_attempt_positive', sql`${t.attemptNumber} >= 1`),
    check('ck_execution_run_executor_key', sql`${t.executorKey} in ('claude-code', 'codex', 'agy')`),
    check('ck_execution_run_call_mode', sql`${t.callMode} in ('personal_subscription', 'team_api')`),
    check(
      'ck_execution_run_status',
      sql`${t.status} in ('queued', 'preparing', 'running', 'waiting_input', 'completed', 'failed', 'cancelled', 'taken_over')`,
    ),
    check(
      'ck_execution_run_queue_reason',
      sql`${t.queueReason} is null or ${t.queueReason} in ('no_online_node', 'concurrency_full', 'quota_exhausted', 'budget_hold', 'no_matching_labels')`,
    ),
    check('ck_execution_run_infra_retry_nonneg', sql`${t.infraRetryCount} >= 0`),
    check('ck_execution_run_elapsed_nonneg', sql`${t.activeElapsedMs} >= 0`),
    check('ck_execution_run_seq_nonneg', sql`${t.lastSeqAcked} >= 0`),
    check(
      'ck_execution_run_branch_length',
      sql`char_length(${t.branchName}) >= 1 and char_length(${t.branchName}) <= 200`,
    ),
    check('ck_execution_run_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_execution_run_org_work_attempt').on(t.orgId, t.workId, t.attemptNumber),
    index('ix_execution_run_org_work').on(t.orgId, t.workId),
    index('ix_execution_run_org_node_status').on(t.orgId, t.nodeId, t.status),
  ],
);

export const nodeCertificateRevocation = environmentSchema.table(
  'node_certificate_revocation',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    nodeId: text('node_id').notNull(),
    certFingerprint: text('cert_fingerprint').notNull(),
    reason: text('reason').notNull(),
    revokedBy: text('revoked_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_node_certificate_revocation', columns: [t.id] }),
    idCheck(t.id, 'ncr'),
    idCheck(t.orgId, 'org'),
    idCheck(t.nodeId, 'nod'),
    foreignKey({
      name: 'fk_node_cert_revocation_node',
      columns: [t.nodeId],
      foreignColumns: [executionNode.id],
    }),
    check(
      'ck_node_cert_revocation_fp_length',
      sql`char_length(${t.certFingerprint}) >= 16 and char_length(${t.certFingerprint}) <= 128`,
    ),
    check(
      'ck_node_cert_revocation_reason_length',
      sql`char_length(${t.reason}) >= 1 and char_length(${t.reason}) <= 500`,
    ),
    uniqueIndex('uq_node_cert_revocation_org_fp').on(t.orgId, t.certFingerprint),
    index('ix_node_cert_revocation_org_node').on(t.orgId, t.nodeId),
  ],
);
