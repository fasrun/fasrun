// PostgreSQL RLS repository for spec.drift_finding (SF-8 T006, D-6, R-spec-009, TC-SPC-001).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { DriftSeverity, DriftSourceKind, DriftStatus, SpecDriftFinding } from '@fasrun/plugin-spec-common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { driftFinding } from './schema/index.js';

function toDriftFinding(row: typeof driftFinding.$inferSelect): SpecDriftFinding {
  return {
    id: row.id,
    orgId: row.orgId,
    repo: row.repo,
    capability: row.capability,
    sourceKind: row.sourceKind as DriftSourceKind,
    severity: row.severity as DriftSeverity,
    status: row.status as DriftStatus,
    requirementId: row.requirementId,
    scenarioId: row.scenarioId,
    title: row.title,
    summary: row.summary,
    evidence: { ...row.evidence },
    linkedWorkId: row.linkedWorkId,
    detectedAt: row.detectedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface DriftFindingRepository {
  insertFinding(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly capability: string;
    readonly sourceKind: DriftSourceKind;
    readonly severity: DriftSeverity;
    readonly requirementId: string | null;
    readonly scenarioId: string | null;
    readonly title: string;
    readonly summary: string;
    readonly evidence: Readonly<Record<string, unknown>>;
    readonly detectedAt: Date;
    readonly createdBy: string;
  }): Promise<SpecDriftFinding>;
  getFindingById(orgId: string, driftId: string): Promise<SpecDriftFinding | undefined>;
  listFindings(
    orgId: string,
    filter?: {
      readonly repo?: string;
      readonly capability?: string;
      readonly sourceKind?: DriftSourceKind;
      readonly status?: DriftStatus;
    },
  ): Promise<readonly SpecDriftFinding[]>;
  markWorkCreated(input: {
    readonly orgId: string;
    readonly driftId: string;
    readonly linkedWorkId: string;
    readonly resolvedAt: Date;
  }): Promise<SpecDriftFinding | undefined>;
}

export function createDriftFindingRepository(database: OrgScopedDatabaseService): DriftFindingRepository {
  return {
    async insertFinding(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(driftFinding)
          .values({
            id: newId('drf'),
            orgId: input.orgId,
            repo: input.repo,
            capability: input.capability,
            sourceKind: input.sourceKind,
            severity: input.severity,
            status: 'open',
            requirementId: input.requirementId,
            scenarioId: input.scenarioId,
            title: input.title,
            summary: input.summary,
            evidence: { ...input.evidence },
            detectedAt: input.detectedAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toDriftFinding(inserted!);
      });
    },

    async getFindingById(orgId, driftId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(driftFinding)
          .where(and(eq(driftFinding.orgId, orgId), eq(driftFinding.id, driftId)));
        return row ? toDriftFinding(row) : undefined;
      });
    },

    async listFindings(orgId, filter) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(driftFinding.orgId, orgId)];
        if (filter?.repo) conditions.push(eq(driftFinding.repo, filter.repo));
        if (filter?.capability) conditions.push(eq(driftFinding.capability, filter.capability));
        if (filter?.sourceKind) conditions.push(eq(driftFinding.sourceKind, filter.sourceKind));
        if (filter?.status) conditions.push(eq(driftFinding.status, filter.status));

        const rows = await tx
          .select()
          .from(driftFinding)
          .where(and(...conditions))
          .orderBy(desc(driftFinding.detectedAt));
        return rows.map(toDriftFinding);
      });
    },

    async markWorkCreated(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [updated] = await tx
          .update(driftFinding)
          .set({
            status: 'work_created',
            linkedWorkId: input.linkedWorkId,
            resolvedAt: input.resolvedAt,
            updatedAt: input.resolvedAt,
            version: sql`${driftFinding.version} + 1`,
          })
          .where(and(eq(driftFinding.orgId, input.orgId), eq(driftFinding.id, input.driftId)))
          .returning();
        return updated ? toDriftFinding(updated) : undefined;
      });
    },
  };
}
