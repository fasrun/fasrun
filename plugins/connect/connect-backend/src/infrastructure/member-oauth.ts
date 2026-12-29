import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { createHash } from 'node:crypto';
import { and, eq, gt, inArray, isNull, isNotNull, or } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { newId } from '@fasrun/contracts-core';
import { memberOAuthCredential as table } from './schema/member-oauth.js';
import { sealedGrant, type SealedGrant } from '../application/github-user.js';
const hash = (nonce: string) => createHash('sha256').update(nonce).digest('hex');
// Directory views only need verified identities. Never read sealed tokens on this path.
export async function activeGithubGrants(db: OrgScopedDatabaseService, org: string, ids: string[]) {
  if (!ids.length) return new Map<string, string | null>();
  const now = new Date();
  const rows = await db.withOrg(org, (tx) =>
    tx
      .select({ id: table.memberId, externalId: table.externalId })
      .from(table)
      .where(
        and(
          eq(table.orgId, org),
          eq(table.provider, 'github'),
          inArray(table.memberId, ids),
          isNull(table.revokedAt),
          isNotNull(table.encrypted),
          or(isNull(table.tokenExpiresAt), gt(table.tokenExpiresAt, now), gt(table.refreshExpiresAt, now)),
        ),
      ),
  );
  return new Map(rows.map((r) => [r.id, r.externalId]));
}
export function memberOAuthStore(db: OrgScopedDatabaseService, orgId: string, memberId: string) {
  const key = { orgId, memberId, provider: 'github' };
  const own = and(eq(table.orgId, orgId), eq(table.memberId, memberId), eq(table.provider, key.provider));
  return {
    async start(state: string) {
      const patch = { stateHash: hash(state), stateExpiresAt: new Date(Date.now() + 600_000), updatedAt: new Date() };
      await db.withOrg(orgId, (tx) =>
        tx
          .insert(table)
          .values({ id: newId('moc'), createdBy: memberId, ...key, ...patch })
          .onConflictDoUpdate({
            target: [table.orgId, table.memberId, table.provider],
            set: { ...patch, version: sql`${table.version}+1` },
          }),
      );
    },
    async consume(state: string) {
      const rows = await db.withOrg(orgId, (tx) =>
        tx
          .update(table)
          .set({ version: sql`${table.version}+1`, stateHash: null, stateExpiresAt: null })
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
            version: sql`${table.version}+1`,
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
            version: sql`${table.version}+1`,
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
