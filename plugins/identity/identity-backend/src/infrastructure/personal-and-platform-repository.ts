import type { MemberOptions } from '@fasrun/plugin-identity-common';
// PostgreSQL repository for personal settings (org RLS) and platform-level admin tables (SF-8 T003, D-3, R-identity-008, R-identity-009).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type {
  AuthorizedClient,
  BackupDrillStatus,
  MemberPreference,
  PersonalAccessToken,
  PlatformBackupStatus,
  PlatformReleaseRecord,
  PreferenceTheme,
  ReleaseApprovalStatus,
  ReleaseType,
  StagingAcceptanceStatus,
} from '@fasrun/plugin-identity-common';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  authorizedClient,
  member,
  revokedSession,
  memberPreference,
  personalAccessToken,
  platformBackupStatus,
  platformReleaseRecord,
  platformSetting,
} from './schema/index.js';

function toMemberPreference(row: typeof memberPreference.$inferSelect): MemberPreference {
  return {
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    timezone: row.timezone,
    theme: row.theme as PreferenceTheme,
    defaultOrgId: row.defaultOrgId,
    ...row.options,
    defaultTeamId: row.defaultTeamId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

function toPat(row: typeof personalAccessToken.$inferSelect): PersonalAccessToken {
  return {
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: [...row.scopes],
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

function toAuthorizedClient(row: typeof authorizedClient.$inferSelect): AuthorizedClient {
  return {
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    clientId: row.clientId,
    clientName: row.clientName,
    scopes: [...row.scopes],
    grantedAt: row.grantedAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

function toReleaseRecord(row: typeof platformReleaseRecord.$inferSelect): PlatformReleaseRecord {
  return {
    id: row.id,
    componentVersion: row.componentVersion,
    releaseType: row.releaseType as ReleaseType,
    minNodeVersion: row.minNodeVersion,
    maxNodeVersion: row.maxNodeVersion,
    stagingAcceptanceStatus: row.stagingAcceptanceStatus as StagingAcceptanceStatus,
    stagingAcceptanceRef: row.stagingAcceptanceRef,
    stagingAcceptedAt: row.stagingAcceptedAt ? row.stagingAcceptedAt.toISOString() : null,
    approvalStatus: row.approvalStatus as ReleaseApprovalStatus,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toBackupStatus(row: typeof platformBackupStatus.$inferSelect): PlatformBackupStatus {
  return {
    id: row.id,
    lastFullBackupAt: row.lastFullBackupAt ? row.lastFullBackupAt.toISOString() : null,
    walArchiveHealthy: row.walArchiveHealthy,
    walArchiveFailedCount: row.walArchiveFailedCount,
    objectStorageLastBackupAt: row.objectStorageLastBackupAt ? row.objectStorageLastBackupAt.toISOString() : null,
    lastDrillAt: row.lastDrillAt ? row.lastDrillAt.toISOString() : null,
    lastDrillStatus: row.lastDrillStatus as BackupDrillStatus,
    offlineKeyCustodians: [...row.offlineKeyCustodians],
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface PersonalSettingsRepository {
  checkSession(
    orgId: string,
    memberId: string,
    hash: string,
    expiresAt: Date,
    issuedAt: number | undefined,
    now: Date,
  ): Promise<boolean>;
  revokeSessions(
    orgId: string,
    memberId: string,
    now: Date,
    single?: { hash: string; expiresAt: Date },
  ): Promise<number>;

  getMemberPreference(orgId: string, memberId: string): Promise<MemberPreference | undefined>;
  upsertMemberPreference(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly timezone: string;
    readonly theme: PreferenceTheme;
    readonly defaultOrgId: string | null;
    readonly options?: MemberOptions;
    readonly defaultTeamId: string | null;
    readonly createdBy: string;
  }): Promise<MemberPreference>;

  insertPersonalAccessToken(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly name: string;
    readonly tokenPrefix: string;
    readonly tokenHash: string;
    readonly scopes: readonly string[];
    readonly expiresAt: Date;
    readonly createdBy: string;
  }): Promise<PersonalAccessToken>;
  getPersonalAccessTokenById(orgId: string, tokenId: string): Promise<PersonalAccessToken | undefined>;
  findPersonalAccessTokenByHash(orgId: string, tokenHash: string): Promise<PersonalAccessToken | undefined>;
  listPersonalAccessTokens(orgId: string, memberId: string): Promise<readonly PersonalAccessToken[]>;
  revokePersonalAccessToken(
    orgId: string,
    memberId: string,
    tokenId: string,
    now?: Date,
  ): Promise<PersonalAccessToken | undefined>;
  revokeAllPersonalAccessTokensForMember(orgId: string, memberId: string, now?: Date): Promise<number>;
  touchPersonalAccessTokenLastUsed(orgId: string, tokenId: string, now?: Date): Promise<void>;

  upsertAuthorizedClient(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly clientId: string;
    readonly clientName: string;
    readonly scopes: readonly string[];
    readonly createdBy: string;
    readonly now?: Date;
  }): Promise<AuthorizedClient>;
  listAuthorizedClients(orgId: string, memberId: string): Promise<readonly AuthorizedClient[]>;
  revokeAuthorizedClient(
    orgId: string,
    memberId: string,
    clientId: string,
    now?: Date,
  ): Promise<AuthorizedClient | undefined>;
  revokeAllAuthorizedClientsForMember(orgId: string, memberId: string, now?: Date): Promise<number>;
}

export interface PlatformAdminRepository {
  getPlatformSetting(settingKey: string): Promise<
    | {
        readonly id: string;
        readonly settingKey: string;
        readonly payload: Readonly<Record<string, unknown>>;
        readonly updatedAt: string;
        readonly version: number;
      }
    | undefined
  >;
  upsertPlatformSetting(input: {
    readonly settingKey: string;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly actorId: string;
    readonly now?: Date;
  }): Promise<{
    readonly id: string;
    readonly settingKey: string;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly updatedAt: string;
    readonly version: number;
  }>;

  insertPlatformReleaseRecord(input: {
    readonly componentVersion: string;
    readonly releaseType: ReleaseType;
    readonly minNodeVersion: string;
    readonly maxNodeVersion: string | null;
    readonly stagingAcceptanceStatus: StagingAcceptanceStatus;
    readonly stagingAcceptanceRef: string | null;
    readonly stagingAcceptedAt: Date | null;
    readonly notes: string;
    readonly createdBy: string;
  }): Promise<PlatformReleaseRecord>;
  getPlatformReleaseRecordById(releaseId: string): Promise<PlatformReleaseRecord | undefined>;
  listPlatformReleaseRecords(): Promise<readonly PlatformReleaseRecord[]>;
  approvePlatformReleaseRecord(input: {
    readonly releaseId: string;
    readonly approvedBy: string;
    readonly approvedAt: Date;
    readonly notes?: string;
  }): Promise<PlatformReleaseRecord | undefined>;

  getLatestPlatformBackupStatus(): Promise<PlatformBackupStatus | undefined>;
  upsertPlatformBackupStatus(input: {
    readonly lastFullBackupAt: Date | null;
    readonly walArchiveHealthy: boolean;
    readonly walArchiveFailedCount: number;
    readonly objectStorageLastBackupAt: Date | null;
    readonly lastDrillAt: Date | null;
    readonly lastDrillStatus: BackupDrillStatus;
    readonly offlineKeyCustodians: readonly string[];
    readonly notes: string;
    readonly actorId: string;
    readonly now?: Date;
  }): Promise<PlatformBackupStatus>;
}

export function createPersonalSettingsRepository(
  database: OrgScopedDatabaseService,
  onRegistered?: (orgId: string, memberId: string, hash: string) => Promise<void>,
): PersonalSettingsRepository {
  return {
    async checkSession(orgId, memberId, hash, expiresAt, issuedAt, now) {
      const scope = and(eq(member.orgId, orgId), eq(member.id, memberId));
      const blocked = and(
        eq(revokedSession.orgId, orgId),
        eq(revokedSession.tokenHash, hash),
        sql`${revokedSession.expiresAt} > ${now}`,
      );
      const denied = (row: { inactive: Date | null; cutoff: Date | null }) =>
        !!row.inactive || (!!row.cutoff && issuedAt !== undefined && issuedAt <= row.cutoff.getTime());
      const status = { cutoff: member.sessionsRevokedAt, inactive: member.deactivatedAt };
      // The hot path reads one snapshot without locking or fetching the full session map.
      const [state] = await database.withOrg(orgId, (tx) =>
        tx
          .select({
            ...status,
            expiry: sql<string | null>`${member.sessionHashes} ->> ${hash}::text`,
            blocked: revokedSession.id,
          })
          .from(member)
          .leftJoin(revokedSession, blocked)
          .where(scope),
      );
      if (!state || state.blocked || denied(state)) return true;
      if (Number(state.expiry) > now.getTime()) return false;
      const result = await database.withOrg(orgId, async (tx) => {
        // Serialize only first use with logout, then recheck both revocation mechanisms.
        const [m] = await tx
          .select({ ...status, hashes: member.sessionHashes })
          .from(member)
          .where(scope)
          .for('update');
        if (!m || denied(m)) return 'blocked';
        const [revoked] = await tx.select({ id: revokedSession.id }).from(revokedSession).where(blocked);
        if (revoked) return 'blocked';
        if ((m.hashes[hash] ?? 0) > now.getTime()) return 'known';
        const hashes = Object.fromEntries(Object.entries(m.hashes).filter(([, expiry]) => expiry > now.getTime()));
        hashes[hash] = expiresAt.getTime();
        await tx.update(member).set({ sessionHashes: hashes }).where(scope);
        await tx
          .delete(revokedSession)
          .where(and(eq(revokedSession.orgId, orgId), sql`${revokedSession.expiresAt} <= ${now}`));
        return 'registered';
      });
      if (result === 'registered') await onRegistered?.(orgId, memberId, hash);
      return result === 'blocked';
    },
    async revokeSessions(orgId, memberId, now, single) {
      return database.withOrg(orgId, async (tx) => {
        const scope = and(eq(member.orgId, orgId), eq(member.id, memberId));
        const [m] = await tx.select({ hashes: member.sessionHashes }).from(member).where(scope).for('update');
        const hashes = m?.hashes ?? {};
        const targets = single
          ? [single]
          : Object.entries(hashes)
              .filter(([, exp]) => exp > now.getTime())
              .map(([hash, exp]) => ({ hash, expiresAt: new Date(exp) }));
        if (single) delete hashes[single.hash];
        await tx
          .update(member)
          .set({ sessionHashes: single ? hashes : {} })
          .where(scope);
        await tx
          .delete(revokedSession)
          .where(and(eq(revokedSession.orgId, orgId), sql`${revokedSession.expiresAt} <= ${now}`));
        if (!targets.length) return 0;
        const rows = await tx
          .insert(revokedSession)
          .values(
            targets.map(({ hash, expiresAt }) => ({
              id: newId('rvs'),
              orgId,
              memberId,
              tokenHash: hash,
              expiresAt,
              revokedAt: now,
              createdBy: memberId,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: revokedSession.id });
        return rows.length;
      });
    },
    async getMemberPreference(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(memberPreference)
          .where(and(eq(memberPreference.orgId, orgId), eq(memberPreference.memberId, memberId)));
        return row ? toMemberPreference(row) : undefined;
      });
    },

    async upsertMemberPreference(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(memberPreference)
          .values({
            id: newId('mpr'),
            orgId: input.orgId,
            memberId: input.memberId,
            timezone: input.timezone,
            theme: input.theme,
            defaultOrgId: input.defaultOrgId,
            defaultTeamId: input.defaultTeamId,
            options: input.options ?? {},
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [memberPreference.orgId, memberPreference.memberId],
            set: {
              timezone: input.timezone,
              theme: input.theme,
              defaultOrgId: input.defaultOrgId,
              defaultTeamId: input.defaultTeamId,
              options: sql`${memberPreference.options} || ${JSON.stringify(input.options ?? {})}::jsonb`,
              updatedAt: new Date(),
              version: sql`${memberPreference.version} + 1`,
            },
          })
          .returning();
        return toMemberPreference(inserted!);
      });
    },

    async insertPersonalAccessToken(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(personalAccessToken)
          .values({
            id: newId('pat'),
            orgId: input.orgId,
            memberId: input.memberId,
            name: input.name,
            tokenPrefix: input.tokenPrefix,
            tokenHash: input.tokenHash,
            scopes: [...input.scopes],
            expiresAt: input.expiresAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toPat(inserted!);
      });
    },

    async getPersonalAccessTokenById(orgId, tokenId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(personalAccessToken)
          .where(and(eq(personalAccessToken.orgId, orgId), eq(personalAccessToken.id, tokenId)));
        return row ? toPat(row) : undefined;
      });
    },

    async findPersonalAccessTokenByHash(orgId, tokenHash) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(personalAccessToken)
          .where(and(eq(personalAccessToken.orgId, orgId), eq(personalAccessToken.tokenHash, tokenHash)));
        return row ? toPat(row) : undefined;
      });
    },

    async listPersonalAccessTokens(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(personalAccessToken)
          .where(and(eq(personalAccessToken.orgId, orgId), eq(personalAccessToken.memberId, memberId)))
          .orderBy(desc(personalAccessToken.createdAt));
        return rows.map(toPat);
      });
    },

    async revokePersonalAccessToken(orgId, memberId, tokenId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(personalAccessToken)
          .set({
            revokedAt: now,
            updatedAt: now,
            version: sql`${personalAccessToken.version} + 1`,
          })
          .where(
            and(
              eq(personalAccessToken.orgId, orgId),
              eq(personalAccessToken.memberId, memberId),
              eq(personalAccessToken.id, tokenId),
            ),
          )
          .returning();
        return updated ? toPat(updated) : undefined;
      });
    },

    async revokeAllPersonalAccessTokensForMember(orgId, memberId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .update(personalAccessToken)
          .set({
            revokedAt: now,
            updatedAt: now,
            version: sql`${personalAccessToken.version} + 1`,
          })
          .where(
            and(
              eq(personalAccessToken.orgId, orgId),
              eq(personalAccessToken.memberId, memberId),
              isNull(personalAccessToken.revokedAt),
            ),
          )
          .returning({ id: personalAccessToken.id });
        return rows.length;
      });
    },

    async touchPersonalAccessTokenLastUsed(orgId, tokenId, now = new Date()) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(personalAccessToken)
          .set({ lastUsedAt: now, updatedAt: now })
          .where(and(eq(personalAccessToken.orgId, orgId), eq(personalAccessToken.id, tokenId)));
      });
    },

    async upsertAuthorizedClient(input) {
      const now = input.now ?? new Date();
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(authorizedClient)
          .where(
            and(
              eq(authorizedClient.orgId, input.orgId),
              eq(authorizedClient.memberId, input.memberId),
              eq(authorizedClient.clientId, input.clientId),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(authorizedClient)
            .set({
              clientName: input.clientName,
              scopes: [...input.scopes],
              revokedAt: null,
              lastUsedAt: now,
              updatedAt: now,
              version: existing.version + 1,
            })
            .where(eq(authorizedClient.id, existing.id))
            .returning();
          return toAuthorizedClient(updated!);
        }
        const [inserted] = await tx
          .insert(authorizedClient)
          .values({
            id: newId('acl'),
            orgId: input.orgId,
            memberId: input.memberId,
            clientId: input.clientId,
            clientName: input.clientName,
            scopes: [...input.scopes],
            grantedAt: now,
            createdBy: input.createdBy,
          })
          .returning();
        return toAuthorizedClient(inserted!);
      });
    },

    async listAuthorizedClients(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(authorizedClient)
          .where(and(eq(authorizedClient.orgId, orgId), eq(authorizedClient.memberId, memberId)))
          .orderBy(desc(authorizedClient.grantedAt));
        return rows.map(toAuthorizedClient);
      });
    },

    async revokeAuthorizedClient(orgId, memberId, clientId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(authorizedClient)
          .set({
            revokedAt: now,
            updatedAt: now,
            version: sql`${authorizedClient.version} + 1`,
          })
          .where(
            and(
              eq(authorizedClient.orgId, orgId),
              eq(authorizedClient.memberId, memberId),
              eq(authorizedClient.clientId, clientId),
            ),
          )
          .returning();
        return updated ? toAuthorizedClient(updated) : undefined;
      });
    },

    async revokeAllAuthorizedClientsForMember(orgId, memberId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .update(authorizedClient)
          .set({
            revokedAt: now,
            updatedAt: now,
            version: sql`${authorizedClient.version} + 1`,
          })
          .where(
            and(
              eq(authorizedClient.orgId, orgId),
              eq(authorizedClient.memberId, memberId),
              isNull(authorizedClient.revokedAt),
            ),
          )
          .returning({ id: authorizedClient.id });
        return rows.length;
      });
    },
  };
}

// This is read on the node registration and dispatch paths. Never scan machines here.
export function latestApprovedNodeRange(database: OrgScopedDatabaseService) {
  return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
    const r = platformReleaseRecord;
    const [range] = await tx
      .select({ minNodeVersion: r.minNodeVersion, maxNodeVersion: r.maxNodeVersion })
      .from(r)
      .where(inArray(r.approvalStatus, ['approved', 'rolled_out']))
      .orderBy(desc(sql`coalesce(${r.approvedAt}, ${r.createdAt})`), desc(r.createdAt), desc(r.id))
      .limit(1);
    return range;
  });
}
export function createPlatformAdminRepository(database: OrgScopedDatabaseService): PlatformAdminRepository {
  return {
    async getPlatformSetting(settingKey) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [row] = await tx.select().from(platformSetting).where(eq(platformSetting.settingKey, settingKey));
        if (!row) return undefined;
        return {
          id: row.id,
          settingKey: row.settingKey,
          payload: { ...row.payload },
          updatedAt: row.updatedAt.toISOString(),
          version: row.version,
        };
      });
    },

    async upsertPlatformSetting(input) {
      const now = input.now ?? new Date();
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [existing] = await tx
          .select()
          .from(platformSetting)
          .where(eq(platformSetting.settingKey, input.settingKey));
        if (existing) {
          const [updated] = await tx
            .update(platformSetting)
            .set({
              payload: { ...input.payload },
              updatedAt: now,
              createdBy: input.actorId,
              version: existing.version + 1,
            })
            .where(eq(platformSetting.id, existing.id))
            .returning();
          return {
            id: updated!.id,
            settingKey: updated!.settingKey,
            payload: { ...updated!.payload },
            updatedAt: updated!.updatedAt.toISOString(),
            version: updated!.version,
          };
        }
        const [inserted] = await tx
          .insert(platformSetting)
          .values({
            id: newId('pls'),
            settingKey: input.settingKey,
            payload: { ...input.payload },
            createdBy: input.actorId,
          })
          .returning();
        return {
          id: inserted!.id,
          settingKey: inserted!.settingKey,
          payload: { ...inserted!.payload },
          updatedAt: inserted!.updatedAt.toISOString(),
          version: inserted!.version,
        };
      });
    },

    async insertPlatformReleaseRecord(input) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [inserted] = await tx
          .insert(platformReleaseRecord)
          .values({
            id: newId('plr'),
            componentVersion: input.componentVersion,
            releaseType: input.releaseType,
            minNodeVersion: input.minNodeVersion,
            maxNodeVersion: input.maxNodeVersion,
            stagingAcceptanceStatus: input.stagingAcceptanceStatus,
            stagingAcceptanceRef: input.stagingAcceptanceRef,
            stagingAcceptedAt: input.stagingAcceptedAt,
            notes: input.notes,
            createdBy: input.createdBy,
          })
          .returning();
        return toReleaseRecord(inserted!);
      });
    },

    async getPlatformReleaseRecordById(releaseId) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [row] = await tx.select().from(platformReleaseRecord).where(eq(platformReleaseRecord.id, releaseId));
        return row ? toReleaseRecord(row) : undefined;
      });
    },

    async listPlatformReleaseRecords() {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const rows = await tx.select().from(platformReleaseRecord).orderBy(desc(platformReleaseRecord.createdAt));
        return rows.map(toReleaseRecord);
      });
    },

    async approvePlatformReleaseRecord(input) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [existing] = await tx
          .select()
          .from(platformReleaseRecord)
          .where(eq(platformReleaseRecord.id, input.releaseId));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(platformReleaseRecord)
          .set({
            approvalStatus: 'approved',
            approvedBy: input.approvedBy,
            approvedAt: input.approvedAt,
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            updatedAt: input.approvedAt,
            version: existing.version + 1,
          })
          .where(eq(platformReleaseRecord.id, input.releaseId))
          .returning();
        return updated ? toReleaseRecord(updated) : undefined;
      });
    },

    async getLatestPlatformBackupStatus() {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [row] = await tx
          .select()
          .from(platformBackupStatus)
          .orderBy(desc(platformBackupStatus.updatedAt))
          .limit(1);
        return row ? toBackupStatus(row) : undefined;
      });
    },

    async upsertPlatformBackupStatus(input) {
      const now = input.now ?? new Date();
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [existing] = await tx
          .select()
          .from(platformBackupStatus)
          .orderBy(desc(platformBackupStatus.updatedAt))
          .limit(1);
        if (existing) {
          const [updated] = await tx
            .update(platformBackupStatus)
            .set({
              lastFullBackupAt: input.lastFullBackupAt,
              walArchiveHealthy: input.walArchiveHealthy,
              walArchiveFailedCount: input.walArchiveFailedCount,
              objectStorageLastBackupAt: input.objectStorageLastBackupAt,
              lastDrillAt: input.lastDrillAt,
              lastDrillStatus: input.lastDrillStatus,
              offlineKeyCustodians: [...input.offlineKeyCustodians],
              notes: input.notes,
              updatedAt: now,
              createdBy: input.actorId,
              version: existing.version + 1,
            })
            .where(eq(platformBackupStatus.id, existing.id))
            .returning();
          return toBackupStatus(updated!);
        }
        const [inserted] = await tx
          .insert(platformBackupStatus)
          .values({
            id: newId('pbs'),
            lastFullBackupAt: input.lastFullBackupAt,
            walArchiveHealthy: input.walArchiveHealthy,
            walArchiveFailedCount: input.walArchiveFailedCount,
            objectStorageLastBackupAt: input.objectStorageLastBackupAt,
            lastDrillAt: input.lastDrillAt,
            lastDrillStatus: input.lastDrillStatus,
            offlineKeyCustodians: [...input.offlineKeyCustodians],
            notes: input.notes,
            createdBy: input.actorId,
          })
          .returning();
        return toBackupStatus(inserted!);
      });
    },
  };
}
