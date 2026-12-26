import { formatDriftCode } from '@fasrun/contracts-core';
import { nextDisplaySequence } from '@fasrun/backend-defaults';
// PostgreSQL RLS repository for spec.drift_finding (SF-8 T006, D-6, R-spec-009, TC-SPC-001).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { DriftSeverity, DriftSourceKind, DriftStatus, SpecDriftFinding } from '@fasrun/plugin-spec-common';
import { and, desc, eq, sql, inArray } from 'drizzle-orm';
import { driftFinding } from './schema/index.js';

function toDriftFinding(row: typeof driftFinding.$inferSelect): SpecDriftFinding {
  return {
    driftCode: row.driftCode,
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

type DraftFinding = Parameters<DriftFindingRepository['insertFinding']>[0];
function identity(f: DraftFinding | SpecDriftFinding) {
  return JSON.stringify([
    f.capability,
    f.sourceKind,
    f.requirementId,
    f.scenarioId,
    f.evidence.commitSha,
    f.sourceKind === 'periodic_agent_audit' ? f.title : null,
  ]);
}
export interface DriftFindingRepository {
  persistScan?(orgId: string, repo: string, drafts: DraftFinding[], verified: boolean): Promise<SpecDriftFinding[]>;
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
  changeDismissal(
    orgId: string,
    id: string,
    at: Date,
    dismissal?: { category: string; reason: string },
  ): Promise<SpecDriftFinding | undefined>;
  markWorkCreated(input: {
    readonly orgId: string;
    readonly driftId: string;
    readonly linkedWorkId: string;
    readonly resolvedAt: Date;
  }): Promise<SpecDriftFinding | undefined>;
}

export function createDriftFindingRepository(database: OrgScopedDatabaseService): DriftFindingRepository {
  return {
    async persistScan(orgId, repo, drafts, verified) {
      return database.withOrg(orgId, async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':repo:' + repo},0))`);
        const rows = await tx
          .select()
          .from(driftFinding)
          .where(
            and(
              eq(driftFinding.orgId, orgId),
              eq(driftFinding.repo, repo),
              inArray(driftFinding.status, ['open', 'work_created', 'dismissed']),
            ),
          )
          .for('update');
        const existing = new Map(rows.map((row) => [identity(toDriftFinding(row)), row]));
        const fresh = new Map(drafts.map((d) => [identity(d), d]));
        const result: SpecDriftFinding[] = [];
        const pending: DraftFinding[] = [];
        for (const [key, draft] of fresh) {
          const row = existing.get(key);
          if (!row) pending.push(draft);
          else result.push(toDriftFinding(row));
        }
        // Only a complete trace snapshot can resolve obsolete trace findings. Other sources may be partial.
        const obsolete = rows.filter(
          (r) =>
            verified &&
            r.sourceKind === 'missing_test_trace' &&
            r.status === 'open' &&
            !fresh.has(identity(toDriftFinding(r))),
        );
        if (obsolete.length)
          await tx
            .update(driftFinding)
            .set({
              status: 'resolved',
              resolvedAt: new Date(),
              updatedAt: new Date(),
              version: sql`${driftFinding.version}+1`,
            })
            .where(
              inArray(
                driftFinding.id,
                obsolete.map((row) => row.id),
              ),
            );
        const start = pending.length
          ? await nextDisplaySequence(tx, orgId, driftFinding, driftFinding.driftSeq, 1000)
          : 0;
        for (let j = 0; j < pending.length; j += 250) {
          const created = await tx
            .insert(driftFinding)
            .values(
              pending.slice(j, j + 250).map((d, n) => ({
                ...d,
                driftSeq: start + j + n,
                driftCode: formatDriftCode(start + j + n),
                id: newId('drf'),
                status: 'open',
              })),
            )
            .returning();
          result.push(...created.map(toDriftFinding));
        }
        return result;
      });
    },
    async insertFinding(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const driftSeq = await nextDisplaySequence(tx, input.orgId, driftFinding, driftFinding.driftSeq, 1000);
        const [inserted] = await tx
          .insert(driftFinding)
          .values({
            driftSeq,
            driftCode: formatDriftCode(driftSeq),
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

    async changeDismissal(orgId, id, at, dismissal) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .update(driftFinding)
          .set({
            status: dismissal ? 'dismissed' : 'open',
            resolvedAt: dismissal ? at : null,
            updatedAt: at,
            version: sql`${driftFinding.version}+1`,
            evidence: dismissal
              ? sql`${driftFinding.evidence} || ${JSON.stringify({ dismissal })}::jsonb`
              : sql`${driftFinding.evidence} - 'dismissal'`,
          })
          .where(
            and(
              eq(driftFinding.orgId, orgId),
              eq(driftFinding.id, id),
              eq(driftFinding.status, dismissal ? 'open' : 'dismissed'),
              sql`${driftFinding.linkedWorkId} is null`,
            ),
          )
          .returning();
        return row ? toDriftFinding(row) : undefined;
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
          .where(
            and(
              eq(driftFinding.orgId, input.orgId),
              eq(driftFinding.id, input.driftId),
              eq(driftFinding.status, 'open'),
            ),
          )
          .returning();
        return updated ? toDriftFinding(updated) : undefined;
      });
    },
  };
}
