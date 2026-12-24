import { unique } from 'drizzle-orm/pg-core';
// Third-party plugin installation, security-review request, hierarchical config, and platform trusted publisher tables (SF-9 T001, D-1, R-platform-023).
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
import { governanceSchema } from './schema.js';

export const pluginInstallation = governanceSchema.table(
  'plugin_installation',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    pluginName: text('plugin_name').notNull(),
    pluginVersion: text('plugin_version').notNull(),
    previousVersion: text('previous_version'),
    publisher: text('publisher').notNull(),
    runtimeMode: text('runtime_mode').notNull().default('wasm_sandbox'),
    source: text('source').notNull().default('npm'),
    artifactRef: text('artifact_ref').notNull(),
    contentSha256: text('content_sha256').notNull(),
    status: text('status').notNull().default('installed'),
    manifest: jsonb('manifest').$type<Record<string, unknown>>().notNull().default({}),
    grantedPermissions: jsonb('granted_permissions').$type<unknown[]>().notNull().default([]),
    targetTeamIds: jsonb('target_team_ids').$type<string[]>().notNull().default([]),
    targetProjectIds: jsonb('target_project_ids').$type<string[]>().notNull().default([]),
    businessDataPreserved: boolean('business_data_preserved').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_plugin_installation', columns: [t.id] }),
    idCheck(t.id, 'pli'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_plugin_installation_name_length',
      sql`char_length(${t.pluginName}) >= 1 and char_length(${t.pluginName}) <= 120`,
    ),
    check(
      'ck_plugin_installation_version_length',
      sql`char_length(${t.pluginVersion}) >= 1 and char_length(${t.pluginVersion}) <= 64`,
    ),
    check(
      'ck_plugin_installation_publisher_length',
      sql`char_length(${t.publisher}) >= 1 and char_length(${t.publisher}) <= 120`,
    ),
    check('ck_plugin_installation_runtime_mode', sql`${t.runtimeMode} in ('in_process', 'wasm_sandbox', 'container')`),
    check('ck_plugin_installation_source', sql`${t.source} in ('npm', 'oci', 'offline_bundle')`),
    check(
      'ck_plugin_installation_artifact_ref_length',
      sql`char_length(${t.artifactRef}) >= 1 and char_length(${t.artifactRef}) <= 400`,
    ),
    check('ck_plugin_installation_sha256_length', sql`char_length(${t.contentSha256}) = 64`),
    check(
      'ck_plugin_installation_status',
      sql`${t.status} in ('installed', 'enabled', 'running', 'stopped', 'disabled', 'uninstalled')`,
    ),
    check(
      'ck_plugin_installation_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    uniqueIndex('uq_plugin_installation_org_name').on(t.orgId, t.pluginName),
    index('ix_plugin_installation_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const pluginReviewRequest = governanceSchema.table(
  'plugin_review_request',
  {
    id: text('id').notNull(),
    reviewSeq: integer('review_seq').notNull(),
    reviewCode: text('review_code').notNull(),
    orgId: text('org_id').notNull(),
    pluginName: text('plugin_name').notNull(),
    targetVersion: text('target_version').notNull(),
    publisher: text('publisher').notNull(),
    runtimeMode: text('runtime_mode').notNull().default('wasm_sandbox'),
    kind: text('kind').notNull().default('install'),
    source: text('source').notNull().default('npm'),
    artifactRef: text('artifact_ref').notNull(),
    manifest: jsonb('manifest').$type<Record<string, unknown>>().notNull().default({}),
    permissionDiff: jsonb('permission_diff').$type<Record<string, unknown>>().notNull().default({}),
    requiresSecurityReview: boolean('requires_security_review').notNull().default(true),
    status: text('status').notNull().default('pending_security_review'),
    requestedBy: text('requested_by').notNull(),
    securityReviewedBy: text('security_reviewed_by'),
    securityReviewedAt: timestamp('security_reviewed_at', { withTimezone: true }),
    securityReviewNotes: text('security_review_notes'),
    approvedBy: text('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    decisionReason: text('decision_reason'),
    targetTeamIds: jsonb('target_team_ids').$type<string[]>().notNull().default([]),
    targetProjectIds: jsonb('target_project_ids').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_plugin_review_request_org_code').on(t.orgId, t.reviewCode),
    primaryKey({ name: 'pk_plugin_review_request', columns: [t.id] }),
    idCheck(t.id, 'plr'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_plugin_review_request_name_length',
      sql`char_length(${t.pluginName}) >= 1 and char_length(${t.pluginName}) <= 120`,
    ),
    check(
      'ck_plugin_review_request_version_length',
      sql`char_length(${t.targetVersion}) >= 1 and char_length(${t.targetVersion}) <= 64`,
    ),
    check(
      'ck_plugin_review_request_publisher_length',
      sql`char_length(${t.publisher}) >= 1 and char_length(${t.publisher}) <= 120`,
    ),
    check(
      'ck_plugin_review_request_runtime_mode',
      sql`${t.runtimeMode} in ('in_process', 'wasm_sandbox', 'container')`,
    ),
    check('ck_plugin_review_request_kind', sql`${t.kind} in ('install', 'upgrade', 'disable', 'uninstall')`),
    check('ck_plugin_review_request_source', sql`${t.source} in ('npm', 'oci', 'offline_bundle')`),
    check(
      'ck_plugin_review_request_status',
      sql`${t.status} in ('pending_security_review', 'security_reviewed', 'approved', 'rejected')`,
    ),
    check(
      'ck_plugin_review_request_sod_reviewer',
      sql`${t.securityReviewedBy} is null or ${t.securityReviewedBy} <> ${t.requestedBy}`,
    ),
    check(
      'ck_plugin_review_request_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    index('ix_plugin_review_request_org_status').on(t.orgId, t.status),
    index('ix_plugin_review_request_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

export const pluginConfig = governanceSchema.table(
  'plugin_config',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    installationId: text('installation_id').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeRefId: text('scope_ref_id').notNull(),
    values: jsonb('values').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_plugin_config', columns: [t.id] }),
    foreignKey({
      name: 'fk_plugin_config_installation_id',
      columns: [t.installationId],
      foreignColumns: [pluginInstallation.id],
    }),
    idCheck(t.id, 'plc'),
    idCheck(t.orgId, 'org'),
    check('ck_plugin_config_scope_type', sql`${t.scopeType} in ('organization', 'team', 'project')`),
    check(
      'ck_plugin_config_scope_ref_id_length',
      sql`char_length(${t.scopeRefId}) >= 1 and char_length(${t.scopeRefId}) <= 200`,
    ),
    check(
      'ck_plugin_config_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    uniqueIndex('uq_plugin_config_org_inst_scope').on(t.orgId, t.installationId, t.scopeType, t.scopeRefId),
    index('ix_plugin_config_org_created_id').on(t.orgId, t.createdAt, t.id),
  ],
);

/** Platform-level trusted publisher registry (no org_id, explicit platformLevel exception for migration-check). */
export const pluginTrustedPublisher = governanceSchema.table(
  'plugin_trusted_publisher',
  {
    id: text('id').notNull(),
    publisher: text('publisher').notNull(),
    signingKeyRef: text('signing_key_ref').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_plugin_trusted_publisher', columns: [t.id] }),
    idCheck(t.id, 'ptp'),
    check(
      'ck_plugin_trusted_publisher_name_length',
      sql`char_length(${t.publisher}) >= 1 and char_length(${t.publisher}) <= 120`,
    ),
    check(
      'ck_plugin_trusted_publisher_key_ref_length',
      sql`char_length(${t.signingKeyRef}) >= 1 and char_length(${t.signingKeyRef}) <= 200`,
    ),
    check(
      'ck_plugin_trusted_publisher_created_by_length',
      sql`char_length(${t.createdBy}) >= 1 and char_length(${t.createdBy}) <= 200`,
    ),
    uniqueIndex('uq_plugin_trusted_publisher_name').on(t.publisher),
  ],
);
