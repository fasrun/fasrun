// PostgreSQL repository for identity.service_account, identity.service_account_token, and identity.directory_sync_run (SF-8 T002, D-2, R-identity-007).
// Every query executes strictly inside `database.withOrg(orgId, ...)`; Drizzle row types never escape infrastructure/.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  DirectorySyncRun,
  DirectorySyncStatus,
  ServiceAccount,
  ServiceAccountScopeType,
  ServiceAccountToken,
} from '@fasrun/plugin-identity-common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { directorySyncRun, member, serviceAccount, serviceAccountToken } from './schema/index.js';

function toServiceAccount(row: typeof serviceAccount.$inferSelect): ServiceAccount {
  return {
    id: row.id,
    orgId: row.orgId,
    scopeType: row.scopeType as ServiceAccountScopeType,
    scopeRefId: row.scopeRefId,
    name: row.name,
    description: row.description,
    deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toServiceAccountToken(row: typeof serviceAccountToken.$inferSelect): ServiceAccountToken {
  return {
    id: row.id,
    orgId: row.orgId,
    serviceAccountId: row.serviceAccountId,
    tokenPrefix: row.tokenPrefix,
    scopes: [...row.scopes],
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toDirectorySyncRun(row: typeof directorySyncRun.$inferSelect): DirectorySyncRun {
  return {
    id: row.id,
    orgId: row.orgId,
    provider: row.provider,
    addedCount: row.addedCount,
    deactivatedCount: row.deactivatedCount,
    pendingLinkCount: row.pendingLinkCount,
    status: row.status as DirectorySyncStatus,
    summary: { ...row.summary },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ServiceAccountRepository {
  createServiceAccount(input: {
    readonly orgId: string;
    readonly scopeType: ServiceAccountScopeType;
    readonly scopeRefId: string;
    readonly name: string;
    readonly description: string;
    readonly createdBy: string;
  }): Promise<ServiceAccount>;
  getServiceAccountById(orgId: string, serviceAccountId: string): Promise<ServiceAccount | undefined>;
  listServiceAccounts(
    orgId: string,
    filter?: {
      readonly scopeType?: ServiceAccountScopeType;
      readonly scopeRefId?: string;
      readonly includeDeactivated?: boolean;
    },
  ): Promise<readonly ServiceAccount[]>;
  deactivateServiceAccount(orgId: string, serviceAccountId: string, now?: Date): Promise<ServiceAccount | undefined>;

  insertServiceAccountToken(input: {
    readonly orgId: string;
    readonly serviceAccountId: string;
    readonly tokenPrefix: string;
    readonly tokenHash: string;
    readonly scopes: readonly string[];
    readonly expiresAt: Date;
    readonly createdBy: string;
  }): Promise<ServiceAccountToken>;
  getServiceAccountTokenById(orgId: string, tokenId: string): Promise<ServiceAccountToken | undefined>;
  findServiceAccountTokenByHash(orgId: string, tokenHash: string): Promise<ServiceAccountToken | undefined>;
  listServiceAccountTokens(orgId: string, serviceAccountId: string): Promise<readonly ServiceAccountToken[]>;
  revokeServiceAccountToken(orgId: string, tokenId: string, now?: Date): Promise<ServiceAccountToken | undefined>;
  revokeAllTokensForServiceAccount(orgId: string, serviceAccountId: string, now?: Date): Promise<number>;
  touchServiceAccountTokenLastUsed(orgId: string, tokenId: string, now?: Date): Promise<void>;

  insertDirectorySyncRun(input: {
    readonly scheduledRunId?: string;
    readonly orgId: string;
    readonly provider: string;
    readonly addedCount: number;
    readonly deactivatedCount: number;
    readonly pendingLinkCount: number;
    readonly status: DirectorySyncStatus;
    readonly summary: Readonly<Record<string, unknown>>;
    readonly createdBy: string;
  }): Promise<DirectorySyncRun>;
  listDirectorySyncRuns(orgId: string): Promise<readonly DirectorySyncRun[]>;
}

export function createServiceAccountRepository(database: OrgScopedDatabaseService): ServiceAccountRepository {
  return {
    async createServiceAccount(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(serviceAccount)
          .values({
            id: newId('sac'),
            orgId: input.orgId,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            name: input.name,
            description: input.description,
            createdBy: input.createdBy,
          })
          .returning();
        return toServiceAccount(inserted!);
      });
    },

    async getServiceAccountById(orgId, serviceAccountId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(serviceAccount)
          .where(and(eq(serviceAccount.orgId, orgId), eq(serviceAccount.id, serviceAccountId)));
        return row ? toServiceAccount(row) : undefined;
      });
    },

    async listServiceAccounts(orgId, filter) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(serviceAccount.orgId, orgId)];
        if (filter?.scopeType) conditions.push(eq(serviceAccount.scopeType, filter.scopeType));
        if (filter?.scopeRefId) conditions.push(eq(serviceAccount.scopeRefId, filter.scopeRefId));
        if (!filter?.includeDeactivated) conditions.push(isNull(serviceAccount.deactivatedAt));
        const rows = await tx
          .select({ record: serviceAccount, creatorName: member.name })
          .from(serviceAccount)
          .leftJoin(member, and(eq(member.orgId, serviceAccount.orgId), eq(member.id, serviceAccount.createdBy)))
          .where(and(...conditions))
          .orderBy(desc(serviceAccount.createdAt));
        return rows.map(({ record, creatorName }) => ({
          ...toServiceAccount(record),
          ...(creatorName ? { creatorName } : {}),
        }));
      });
    },

    async deactivateServiceAccount(orgId, serviceAccountId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(serviceAccount)
          .set({
            deactivatedAt: now,
            updatedAt: now,
            version: sql`${serviceAccount.version} + 1`,
          })
          .where(and(eq(serviceAccount.orgId, orgId), eq(serviceAccount.id, serviceAccountId)))
          .returning();
        return updated ? toServiceAccount(updated) : undefined;
      });
    },

    async insertServiceAccountToken(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(serviceAccountToken)
          .values({
            id: newId('sat'),
            orgId: input.orgId,
            serviceAccountId: input.serviceAccountId,
            tokenPrefix: input.tokenPrefix,
            tokenHash: input.tokenHash,
            scopes: [...input.scopes],
            expiresAt: input.expiresAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toServiceAccountToken(inserted!);
      });
    },

    async getServiceAccountTokenById(orgId, tokenId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(serviceAccountToken)
          .where(and(eq(serviceAccountToken.orgId, orgId), eq(serviceAccountToken.id, tokenId)));
        return row ? toServiceAccountToken(row) : undefined;
      });
    },

    async findServiceAccountTokenByHash(orgId, tokenHash) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(serviceAccountToken)
          .where(and(eq(serviceAccountToken.orgId, orgId), eq(serviceAccountToken.tokenHash, tokenHash)));
        return row ? toServiceAccountToken(row) : undefined;
      });
    },

    async listServiceAccountTokens(orgId, serviceAccountId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ record: serviceAccountToken, creatorName: member.name })
          .from(serviceAccountToken)
          .leftJoin(
            member,
            and(eq(member.orgId, serviceAccountToken.orgId), eq(member.id, serviceAccountToken.createdBy)),
          )
          .where(and(eq(serviceAccountToken.orgId, orgId), eq(serviceAccountToken.serviceAccountId, serviceAccountId)))
          .orderBy(desc(serviceAccountToken.createdAt));
        return rows.map(({ record, creatorName }) => ({
          ...toServiceAccountToken(record),
          ...(creatorName ? { creatorName } : {}),
        }));
      });
    },

    async revokeServiceAccountToken(orgId, tokenId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const [updated] = await tx
          .update(serviceAccountToken)
          .set({
            revokedAt: now,
            updatedAt: now,
            version: sql`${serviceAccountToken.version} + 1`,
          })
          .where(and(eq(serviceAccountToken.orgId, orgId), eq(serviceAccountToken.id, tokenId)))
          .returning();
        return updated ? toServiceAccountToken(updated) : undefined;
      });
    },

    async revokeAllTokensForServiceAccount(orgId, serviceAccountId, now = new Date()) {
      return database.withOrg(orgId, async (tx) => {
        const updated = await tx
          .update(serviceAccountToken)
          .set({
            revokedAt: now,
            updatedAt: now,
            version: sql`${serviceAccountToken.version} + 1`,
          })
          .where(
            and(
              eq(serviceAccountToken.orgId, orgId),
              eq(serviceAccountToken.serviceAccountId, serviceAccountId),
              isNull(serviceAccountToken.revokedAt),
            ),
          )
          .returning({ id: serviceAccountToken.id });
        return updated.length;
      });
    },

    async touchServiceAccountTokenLastUsed(orgId, tokenId, now = new Date()) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(serviceAccountToken)
          .set({ lastUsedAt: now, updatedAt: now })
          .where(and(eq(serviceAccountToken.orgId, orgId), eq(serviceAccountToken.id, tokenId)));
      });
    },

    async insertDirectorySyncRun(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const { scheduledRunId, ...values } = input;
        const t = directorySyncRun;
        const [inserted] = scheduledRunId
          ? await tx
              .update(t)
              .set({ ...values, updatedAt: new Date(), version: sql`${t.version}+1` })
              .where(
                and(
                  eq(t.orgId, input.orgId),
                  eq(t.id, scheduledRunId),
                  eq(t.provider, input.provider),
                  eq(t.createdBy, input.createdBy),
                  eq(t.version, 1),
                ),
              )
              .returning()
          : await tx
              .insert(t)
              .values({ ...values, id: newId('dsr') })
              .returning();
        if (!inserted) throw new Error('Scheduled directory run already finalized');
        return toDirectorySyncRun(inserted);
      });
    },

    async listDirectorySyncRuns(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(directorySyncRun)
          .where(eq(directorySyncRun.orgId, orgId))
          .orderBy(desc(directorySyncRun.createdAt))
          .limit(50);
        return rows.map(toDirectorySyncRun);
      });
    },
  };
}
