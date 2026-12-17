// PostgreSQL RLS repository for spec.archived_design_index (SF-9 T006, D-6, R-spec-010, TC-KNW-003).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { ArchivedDesignDecisionItem, ArchivedDesignIndexRecord } from '@fasrun/plugin-spec-common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { archivedDesignIndex } from './schema/index.js';

function toRecord(row: typeof archivedDesignIndex.$inferSelect): ArchivedDesignIndexRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    repo: row.repo,
    changeId: row.changeId,
    changeName: row.changeName,
    archivedDate: row.archivedDate,
    archivePath: row.archivePath,
    designPath: row.designPath,
    capabilities: [...row.capabilities],
    designItems: row.designItems.map((d) => ({ ...d })),
    summary: row.summary,
    dataRef: row.dataRef,
    trust: 'trusted_reference',
    readOnly: true,
    mandatoryConstraint: false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ArchivedDesignIndexRepository {
  upsertEntry(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly changeId: string;
    readonly changeName: string;
    readonly archivedDate: string;
    readonly archivePath: string;
    readonly designPath: string;
    readonly capabilities: readonly string[];
    readonly designItems: readonly ArchivedDesignDecisionItem[];
    readonly summary: string;
    readonly dataRef: string;
    readonly createdBy: string;
  }): Promise<ArchivedDesignIndexRecord>;

  listByCapability(
    orgId: string,
    capability: string,
    options?: { readonly repo?: string | undefined; readonly limit?: number | undefined },
  ): Promise<readonly ArchivedDesignIndexRecord[]>;

  listAll(
    orgId: string,
    options?: { readonly repo?: string | undefined; readonly limit?: number | undefined },
  ): Promise<readonly ArchivedDesignIndexRecord[]>;
}

export function createArchivedDesignIndexRepository(db: OrgScopedDatabaseService): ArchivedDesignIndexRepository {
  return {
    upsertEntry(input) {
      const id = newId('adi');
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .insert(archivedDesignIndex)
          .values({
            id,
            orgId: input.orgId,
            repo: input.repo,
            changeId: input.changeId,
            changeName: input.changeName,
            archivedDate: input.archivedDate,
            archivePath: input.archivePath,
            designPath: input.designPath,
            capabilities: [...input.capabilities],
            designItems: input.designItems.map((d) => ({ ...d })),
            summary: input.summary,
            dataRef: input.dataRef,
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [archivedDesignIndex.orgId, archivedDesignIndex.repo, archivedDesignIndex.archivePath],
            set: {
              changeId: input.changeId,
              changeName: input.changeName,
              archivedDate: input.archivedDate,
              designPath: input.designPath,
              capabilities: [...input.capabilities],
              designItems: input.designItems.map((d) => ({ ...d })),
              summary: input.summary,
              dataRef: input.dataRef,
              updatedAt: new Date(),
              version: sql`${archivedDesignIndex.version} + 1`,
            },
          })
          .returning();
        return toRecord(rows[0]!);
      });
    },

    listByCapability(orgId, capability, options) {
      const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
      return db.withOrg(orgId, async (tx) => {
        const conditions = [
          eq(archivedDesignIndex.orgId, orgId),
          sql`${archivedDesignIndex.capabilities} @> ${JSON.stringify([capability])}::jsonb`,
        ];
        if (options?.repo) {
          conditions.push(eq(archivedDesignIndex.repo, options.repo));
        }
        const rows = await tx
          .select()
          .from(archivedDesignIndex)
          .where(and(...conditions))
          .orderBy(desc(archivedDesignIndex.archivedDate), desc(archivedDesignIndex.createdAt))
          .limit(limit);
        return rows.map(toRecord);
      });
    },

    listAll(orgId, options) {
      const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
      return db.withOrg(orgId, async (tx) => {
        const whereClause = options?.repo
          ? and(eq(archivedDesignIndex.orgId, orgId), eq(archivedDesignIndex.repo, options.repo))
          : eq(archivedDesignIndex.orgId, orgId);
        const rows = await tx
          .select()
          .from(archivedDesignIndex)
          .where(whereClause)
          .orderBy(desc(archivedDesignIndex.archivedDate), desc(archivedDesignIndex.createdAt))
          .limit(limit);
        return rows.map(toRecord);
      });
    },
  };
}
