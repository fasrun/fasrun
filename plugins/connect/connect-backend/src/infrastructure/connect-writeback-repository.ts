// PostgreSQL repository for connect.writeback_receipt and connect.reconciliation_cursor (SF-5 T009, D-9).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  ReconciliationCursor,
  ReconciliationRunStatus,
  WritebackActionKind,
  WritebackReceipt,
} from '@fasrun/plugin-connect-common';
import { and, eq, sql } from 'drizzle-orm';
import { reconciliationCursor, writebackReceipt } from './schema/index.js';

function toDbActionKind(actionKind: WritebackActionKind): WritebackActionKind {
  return actionKind;
}

function toWritebackReceipt(row: typeof writebackReceipt.$inferSelect): WritebackReceipt {
  const summary = { ...row.responseSummary };
  const logicalActionKind =
    typeof summary.logicalActionKind === 'string'
      ? (summary.logicalActionKind as WritebackActionKind)
      : (row.actionKind as WritebackActionKind);
  return {
    id: row.id,
    orgId: row.orgId,
    integrationId: row.integrationId,
    idempotencyKey: row.idempotencyKey,
    actionKind: logicalActionKind,
    repo: row.repo,
    externalObjectId: row.externalObjectId,
    externalNumber: row.externalNumber,
    responseSummary: summary,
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
  listReconciliationCursors(orgId: string): Promise<readonly ReconciliationCursor[]>;
  upsertReconciliationCursor(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly repo: string;
    readonly lastSyncedAt: Date;
    readonly lastRunStatus: ReconciliationRunStatus;
    readonly lastRunEventsEmitted: number;
    readonly createdBy: string;
  }): Promise<ReconciliationCursor>;
  /** Acquires a PostgreSQL transaction-scoped advisory lock per (orgId, repo) to serialize repo rebase/merges (SF-6 T008, D-8). */
  withRepoSerialMergeLock<T>(orgId: string, repo: string, fn: () => Promise<T>): Promise<T>;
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
        const dbActionKind = toDbActionKind(input.actionKind);
        const summaryWithAction =
          dbActionKind === input.actionKind
            ? { ...input.responseSummary }
            : { ...input.responseSummary, logicalActionKind: input.actionKind };
        const [created] = await tx
          .insert(writebackReceipt)
          .values({
            id: newId('wbk'),
            orgId: input.orgId,
            integrationId: input.integrationId,
            idempotencyKey: input.idempotencyKey,
            actionKind: dbActionKind,
            repo: input.repo,
            externalObjectId: input.externalObjectId,
            externalNumber: input.externalNumber ?? null,
            responseSummary: summaryWithAction,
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

    async listReconciliationCursors(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx.select().from(reconciliationCursor).where(eq(reconciliationCursor.orgId, orgId));
        return rows.map(toReconciliationCursor);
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

    async withRepoSerialMergeLock<T>(orgId: string, repo: string, fn: () => Promise<T>): Promise<T> {
      return database.withOrg(orgId, async (tx) => {
        const lockKey = `connect_merge:${orgId}:${repo}`;
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
        return fn();
      });
    },
  };
}
