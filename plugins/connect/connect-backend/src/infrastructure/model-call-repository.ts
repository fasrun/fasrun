// PostgreSQL repository for connect.model_call_record (SF-6 T006, D-7, R-connect-005).
// Runs ONLY on fasrun-core-svc; stores only scopedKeyId and token usage, NEVER raw API keys.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { ModelCallMode, ModelCallRecord, ModelCallStatus } from '@fasrun/plugin-connect-common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { modelCallRecord } from './schema/index.js';

function toModelCallRecord(row: typeof modelCallRecord.$inferSelect): ModelCallRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    executionRunId: row.executionRunId,
    callMode: row.callMode as ModelCallMode,
    provider: row.provider,
    model: row.model,
    scopedKeyId: row.scopedKeyId,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    estimatedCostCents: row.estimatedCostCents,
    status: row.status as ModelCallStatus,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface CreateModelCallRecordInput {
  readonly orgId: string;
  readonly workId: string;
  readonly executionRunId: string;
  readonly callMode?: ModelCallMode;
  readonly provider: string;
  readonly model: string;
  readonly scopedKeyId: string | null;
  readonly status: ModelCallStatus;
  readonly createdBy: string;
  readonly now?: Date;
}

export interface FinalizeModelCallRecordInput {
  readonly orgId: string;
  readonly recordId: string;
  readonly status: 'completed' | 'revoked';
  readonly revokedAt: Date;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostCents: number;
  readonly now?: Date;
}

export interface ModelCallRepository {
  createRecord(input: CreateModelCallRecordInput): Promise<ModelCallRecord>;
  finalizeRecord(input: FinalizeModelCallRecordInput): Promise<ModelCallRecord | undefined>;
  findById(orgId: string, recordId: string): Promise<ModelCallRecord | undefined>;
  listRecords(orgId: string, workId?: string | readonly string[]): Promise<readonly ModelCallRecord[]>;
}

export function createModelCallRepository(database: OrgScopedDatabaseService): ModelCallRepository {
  return {
    async createRecord(input) {
      const now = input.now ?? new Date();
      return database.withOrg(input.orgId, async (tx) => {
        const [created] = await tx
          .insert(modelCallRecord)
          .values({
            id: newId('mcr'),
            orgId: input.orgId,
            workId: input.workId,
            executionRunId: input.executionRunId,
            callMode: input.callMode ?? 'team_api',
            provider: input.provider,
            model: input.model,
            scopedKeyId: input.scopedKeyId,
            status: input.status,
            createdAt: now,
            updatedAt: now,
            createdBy: input.createdBy,
          })
          .returning();
        return toModelCallRecord(created!);
      });
    },

    async finalizeRecord(input) {
      const now = input.now ?? new Date();
      return database.withOrg(input.orgId, async (tx) => {
        const [updated] = await tx
          .update(modelCallRecord)
          .set({
            status: input.status,
            revokedAt: input.revokedAt,
            promptTokens: input.promptTokens,
            completionTokens: input.completionTokens,
            estimatedCostCents: input.estimatedCostCents,
            updatedAt: now,
            version: sql`${modelCallRecord.version} + 1`,
          })
          .where(and(eq(modelCallRecord.orgId, input.orgId), eq(modelCallRecord.id, input.recordId)))
          .returning();
        return updated ? toModelCallRecord(updated) : undefined;
      });
    },

    async findById(orgId, recordId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(modelCallRecord)
          .where(and(eq(modelCallRecord.orgId, orgId), eq(modelCallRecord.id, recordId)));
        return row ? toModelCallRecord(row) : undefined;
      });
    },

    async listRecords(orgId, workId) {
      if (Array.isArray(workId) && !workId.length) return [];
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(modelCallRecord.orgId, orgId)];
        if (workId !== undefined) {
          conditions.push(
            typeof workId === 'string'
              ? eq(modelCallRecord.workId, workId)
              : inArray(modelCallRecord.workId, [...workId]),
          );
        }
        const rows = await tx
          .select()
          .from(modelCallRecord)
          .where(and(...conditions))
          .orderBy(asc(modelCallRecord.createdAt), asc(modelCallRecord.id));
        return rows.map(toModelCallRecord);
      });
    },
  };
}
