import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { createHash } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { jsonb, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { connectSchema } from './schema/schema.js';
import { sealedGrant, type SealedGrant } from '../application/github-user.js';

const time = (name: string) => timestamp(name, { withTimezone: true });
const table = connectSchema.table(
  'member_oauth_credential',
  {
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
    scopes: jsonb('scopes').$type<string[]>(),
    revokedAt: time('revoked_at'),
    stateHash: text('state_hash'),
    stateExpiresAt: time('state_expires_at'),
    updatedAt: time('updated_at'),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.memberId, t.provider] })],
);

const hash = (nonce: string) => createHash('sha256').update(nonce).digest('hex');
export function memberOAuthStore(db: OrgScopedDatabaseService, orgId: string, memberId: string) {
  const key = { orgId, memberId, provider: 'github' };
  const own = and(eq(table.orgId, orgId), eq(table.memberId, memberId), eq(table.provider, key.provider));
  return {
    async start(state: string) {
      const patch = { stateHash: hash(state), stateExpiresAt: new Date(Date.now() + 600_000), updatedAt: new Date() };
      await db.withOrg(orgId, (tx) =>
        tx
          .insert(table)
          .values({ ...key, ...patch })
          .onConflictDoUpdate({ target: [table.orgId, table.memberId, table.provider], set: patch }),
      );
    },
    async consume(state: string) {
      const rows = await db.withOrg(orgId, (tx) =>
        tx
          .update(table)
          .set({ stateHash: null, stateExpiresAt: null })
          .where(and(own, eq(table.stateHash, hash(state)), gt(table.stateExpiresAt, new Date())))
          .returning({ id: table.memberId }),
      );
      return rows.length === 1;
    },
    async save(input: SealedGrant) {
      const grant = sealedGrant.parse(input);
      const { iv, authTag, masterKeyId, encryptedDek, dekIv, dekAuthTag, ciphertext, keyFingerprint } = grant.envelope;
      const rows = await db.withOrg(orgId, (tx) =>
        tx
          .update(table)
          .set({
            externalId: grant.externalId,
            externalUsername: grant.externalUsername,
            iv,
            authTag,
            keyId: masterKeyId,
            encrypted: { encryptedDek, dekIv, dekAuthTag, ciphertext, keyFingerprint },
            tokenExpiresAt: grant.tokenExpiresAt ? new Date(grant.tokenExpiresAt) : null,
            refreshExpiresAt: grant.refreshExpiresAt ? new Date(grant.refreshExpiresAt) : null,
            scopes: grant.scopes,
            revokedAt: null,
            updatedAt: new Date(),
          })
          .where(own)
          .returning({ id: table.memberId }),
      );
      if (!rows.length) throw Error('Missing OAuth session');
    },
    async read() {
      const [row] = await db.withOrg(orgId, (tx) => tx.select().from(table).where(own));
      if (!row?.encrypted || row.revokedAt) return;
      return sealedGrant.parse({
        externalId: row.externalId,
        externalUsername: row.externalUsername,
        scopes: row.scopes,
        tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
        refreshExpiresAt: row.refreshExpiresAt?.toISOString() ?? null,
        envelope: {
          ...row.encrypted,
          masterKeyId: row.keyId,
          iv: row.iv,
          authTag: row.authTag,
          secretKind: 'access_token',
        },
      });
    },
    async revoke() {
      await db.withOrg(orgId, (tx) =>
        tx
          .update(table)
          .set({
            encrypted: null,
            keyId: null,
            iv: null,
            authTag: null,
            revokedAt: new Date(),
            tokenExpiresAt: null,
            refreshExpiresAt: null,
            stateHash: null,
            stateExpiresAt: null,
            scopes: [],
            updatedAt: new Date(),
          })
          .where(own),
      );
    },
  };
}
