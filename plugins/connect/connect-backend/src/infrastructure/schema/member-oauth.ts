import { idCheck } from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { check, uniqueIndex, integer, jsonb, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { connectSchema } from './schema.js';

const time = (name: string) => timestamp(name, { withTimezone: true });
export const memberOAuthCredential = connectSchema.table(
  'member_oauth_credential',
  {
    id: text('id').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: time('created_at').notNull().defaultNow(),
    version: integer('version').notNull().default(1),
    orgId: text('org_id').notNull(),
    memberId: text('member_id').notNull(),
    provider: text('provider').notNull(),
    externalId: text('external_user_id'),
    externalUsername: text('external_username'),
    encrypted: jsonb('encrypted_payload').$type<Record<string, string>>(),
    keyId: text('key_id'),
    iv: text('iv'),
    authTag: text('auth_tag'),
    tokenExpiresAt: time('token_expires_at'),
    refreshExpiresAt: time('refresh_expires_at'),
    scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
    revokedAt: time('revoked_at'),
    stateHash: text('state_hash'),
    stateExpiresAt: time('state_expires_at'),
    updatedAt: time('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'pk_member_oauth_credential', columns: [t.id] }),
    idCheck(t.id, 'moc'),
    check('ck_member_oauth_credential_org_id', sql.raw(`org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'`)),
    check('ck_member_oauth_credential_member_id', sql.raw(`member_id ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'`)),
    check('ck_member_oauth_credential_provider', sql.raw(`provider='github'`)),
    check(
      'ck_member_oauth_credential_user',
      sql.raw(`external_user_id ~ '^[1-9][0-9]{0,19}$' AND char_length(external_username) BETWEEN 1 AND 100`),
    ),
    check('ck_member_oauth_credential_scopes', sql.raw(`jsonb_typeof(scopes)='array'`)),
    check(
      'ck_member_oauth_credential_state',
      sql.raw(`(state_hash IS NULL)=(state_expires_at IS NULL) AND state_hash ~ '^[a-f0-9]{64}$'`),
    ),
    check(
      'ck_member_oauth_credential_envelope',
      sql.raw(`
   (encrypted_payload IS NULL AND key_id IS NULL AND iv IS NULL AND auth_tag IS NULL) OR
   (revoked_at IS NULL AND external_user_id IS NOT NULL AND external_username IS NOT NULL AND key_id IS NOT NULL
    AND encrypted_payload IS NOT NULL AND jsonb_typeof(encrypted_payload)='object'
    AND encrypted_payload ?& ARRAY['encryptedDek','dekIv','dekAuthTag','ciphertext','keyFingerprint']
    AND encrypted_payload - ARRAY['encryptedDek','dekIv','dekAuthTag','ciphertext','keyFingerprint'] = '{}'::jsonb
    AND iv IS NOT NULL AND auth_tag IS NOT NULL AND char_length(iv)=16 AND char_length(auth_tag)=24)`),
    ),
    uniqueIndex('uq_member_oauth_owner').on(t.orgId, t.memberId, t.provider),
  ],
);
