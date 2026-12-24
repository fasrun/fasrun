import { unique } from 'drizzle-orm/pg-core';
// External system integration and opaque AES-256-GCM encrypted secret envelope tables (SF-5 T007, D-7, R-connect-001).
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
import { connectSchema } from './schema.js';

export const externalIntegration = connectSchema.table(
  'external_integration',
  {
    id: text('id').notNull(),
    connectorSeq: integer('connector_seq').notNull(),
    connectorCode: text('connector_code').notNull(),
    orgId: text('org_id').notNull(),
    provider: text('provider').notNull(),
    name: text('name').notNull(),
    scope: jsonb('scope')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    config: jsonb('config')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    healthStatus: text('health_status').notNull().default('unknown'),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    unique('uq_external_integration_org_code').on(t.orgId, t.connectorCode),
    primaryKey({ name: 'pk_external_integration', columns: [t.id] }),
    idCheck(t.id, 'int'),
    idCheck(t.orgId, 'org'),
    check(
      'ck_external_integration_provider',
      sql`${t.provider} in ('github', 'gitlab', 'gitee', 'custom', 'jira', 'feishu')`,
    ),
    check('ck_external_integration_name_length', sql`char_length(${t.name}) >= 1 and char_length(${t.name}) <= 120`),
    check(
      'ck_external_integration_health_status',
      sql`${t.healthStatus} in ('healthy', 'degraded', 'disabled', 'unknown')`,
    ),
    check('ck_external_integration_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_external_integration_org_name').on(t.orgId, t.name),
    index('ix_external_integration_org_provider').on(t.orgId, t.provider),
  ],
);

export const integrationSecret = connectSchema.table(
  'integration_secret',
  {
    id: text('id').notNull(),
    orgId: text('org_id').notNull(),
    integrationId: text('integration_id').notNull(),
    secretKind: text('secret_kind').notNull(),
    masterKeyId: text('master_key_id').notNull(),
    encryptedDek: text('encrypted_dek').notNull(),
    dekIv: text('dek_iv').notNull(),
    dekAuthTag: text('dek_auth_tag').notNull(),
    ciphertext: text('ciphertext').notNull(),
    iv: text('iv').notNull(),
    authTag: text('auth_tag').notNull(),
    keyFingerprint: text('key_fingerprint').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').notNull(),
    version: integer('version').notNull().default(1),
  },
  (t) => [
    primaryKey({ name: 'pk_integration_secret', columns: [t.id] }),
    idCheck(t.id, 'sec'),
    idCheck(t.orgId, 'org'),
    idCheck(t.integrationId, 'int'),
    foreignKey({
      name: 'fk_integration_secret_integration',
      columns: [t.integrationId],
      foreignColumns: [externalIntegration.id],
    }),
    check(
      'ck_integration_secret_kind',
      sql`${t.secretKind} in ('private_key', 'webhook_secret', 'access_token', 'app_secret', 'verification_token', 'encrypt_key')`,
    ),
    check(
      'ck_integration_secret_master_key_id_length',
      sql`char_length(${t.masterKeyId}) >= 1 and char_length(${t.masterKeyId}) <= 64`,
    ),
    check('ck_integration_secret_encrypted_dek_nonempty', sql`char_length(${t.encryptedDek}) >= 1`),
    check('ck_integration_secret_dek_iv_nonempty', sql`char_length(${t.dekIv}) >= 1`),
    check('ck_integration_secret_dek_auth_tag_nonempty', sql`char_length(${t.dekAuthTag}) >= 1`),
    check('ck_integration_secret_ciphertext_nonempty', sql`char_length(${t.ciphertext}) >= 1`),
    check('ck_integration_secret_iv_nonempty', sql`char_length(${t.iv}) >= 1`),
    check('ck_integration_secret_auth_tag_nonempty', sql`char_length(${t.authTag}) >= 1`),
    check(
      'ck_integration_secret_fingerprint_length',
      sql`char_length(${t.keyFingerprint}) >= 1 and char_length(${t.keyFingerprint}) <= 128`,
    ),
    check('ck_integration_secret_version_positive', sql`${t.version} >= 1`),
    uniqueIndex('uq_integration_secret_org_integration_kind').on(t.orgId, t.integrationId, t.secretKind),
    index('ix_integration_secret_org_integration').on(t.orgId, t.integrationId),
  ],
);
