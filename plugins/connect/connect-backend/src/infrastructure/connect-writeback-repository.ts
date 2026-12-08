// PostgreSQL repository for connect.writeback_receipt and connect.reconciliation_cursor (SF-5 T009, D-9).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  ReconciliationCursor,
  ReconciliationRunStatus,
  WritebackActionKind,
  WritebackReceipt,
} from '@fasrun/plugin-connect-common';
import { and, eq } from 'drizzle-orm';
import { reconciliationCursor, writebackReceipt } from './schema/index.js';

function toWritebackReceipt(row: typeof writebackReceipt.$inferSelect): WritebackReceipt {
  return {
    id: row.id,
    orgId: row.orgId,
    integrationId: row.integrationId,
    idempotencyKey: row.idempotencyKey,
    actionKind: row.actionKind as WritebackActionKind,
    repo: row.repo,
    externalObjectId: row.externalObjectId,
    externalNumber: row.externalNumber,
    responseSummary: { ...row.responseSummary },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toReconciliationCursor(row: typeof reconciliationCursor.$inferSelect): ReconciliationCursor {
  return {
    id: row.id,
    orgId: row.orgId,
    integrationId: row.integrationId,
    repo: row.repo,
    lastSyncedAt: row.lastSyncedAt.toISOString(),
    lastRunStatus: row.lastRunStatus as ReconciliationRunStatus,
    lastRunEventsEmitted: row.lastRunEventsEmitted,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ConnectWritebackRepository {
  findWritebackByIdempotencyKey(orgId: string, idempotencyKey: string): Promise<WritebackReceipt | undefined>;
  insertWritebackReceipt(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly idempotencyKey: string;
    readonly actionKind: WritebackActionKind;
    readonly repo: string;
    readonly externalObjectId: string;
    readonly externalNumber?: number | null;
    readonly responseSummary: Readonly<Record<string, unknown>>;
    readonly createdBy: string;
  }): Promise<WritebackReceipt>;
  getReconciliationCursor(
    orgId: string,
    integrationId: string,
    repo: string,
  ): Promise<ReconciliationCursor | undefined>;
  upsertReconciliationCursor(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly repo: string;
    readonly lastSyncedAt: Date;
    readonly lastRunStatus: ReconciliationRunStatus;
    readonly lastRunEventsEmitted: number;
    readonly createdBy: string;
  }): Promise<ReconciliationCursor>;
}

export function createConnectWritebackRepository(database: OrgScopedDatabaseService): ConnectWritebackRepository {
  return {
    async findWritebackByIdempotencyKey(orgId, idempotencyKey) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(writebackReceipt)
          .where(and(eq(writebackReceipt.orgId, orgId), eq(writebackReceipt.idempotencyKey, idempotencyKey)));
        return row ? toWritebackReceipt(row) : undefined;
      });
    },

    async insertWritebackReceipt(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(writebackReceipt)
          .where(
            and(eq(writebackReceipt.orgId, input.orgId), eq(writebackReceipt.idempotencyKey, input.idempotencyKey)),
          );
        if (existing) {
          return toWritebackReceipt(existing);
        }
        const [created] = await tx
          .insert(writebackReceipt)
          .values({
            id: newId('wbk'),
            orgId: input.orgId,
            integrationId: input.integrationId,
            idempotencyKey: input.idempotencyKey,
            actionKind: input.actionKind,
            repo: input.repo,
            externalObjectId: input.externalObjectId,
            externalNumber: input.externalNumber ?? null,
            responseSummary: { ...input.responseSummary },
            createdBy: input.createdBy,
          })
          .returning();
        return toWritebackReceipt(created!);
      });
    },

    async getReconciliationCursor(orgId, integrationId, repo) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(reconciliationCursor)
          .where(
            and(
              eq(reconciliationCursor.orgId, orgId),
              eq(reconciliationCursor.integrationId, integrationId),
              eq(reconciliationCursor.repo, repo),
            ),
          );
        return row ? toReconciliationCursor(row) : undefined;
      });
    },

    async upsertReconciliationCursor(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(reconciliationCursor)
          .where(
            and(
              eq(reconciliationCursor.orgId, input.orgId),
              eq(reconciliationCursor.integrationId, input.integrationId),
              eq(reconciliationCursor.repo, input.repo),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(reconciliationCursor)
            .set({
              lastSyncedAt: input.lastSyncedAt,
              lastRunStatus: input.lastRunStatus,
              lastRunEventsEmitted: input.lastRunEventsEmitted,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(reconciliationCursor.id, existing.id))
            .returning();
          return toReconciliationCursor(updated!);
        }
        const [created] = await tx
          .insert(reconciliationCursor)
          .values({
            id: newId('rec'),
            orgId: input.orgId,
            integrationId: input.integrationId,
            repo: input.repo,
            lastSyncedAt: input.lastSyncedAt,
            lastRunStatus: input.lastRunStatus,
            lastRunEventsEmitted: input.lastRunEventsEmitted,
            createdBy: input.createdBy,
          })
          .returning();
        return toReconciliationCursor(created!);
      });
    },
  };
}
