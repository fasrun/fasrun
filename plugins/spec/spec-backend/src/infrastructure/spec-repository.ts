import { currentSpecPath } from '@fasrun/plugin-spec-common';
// PostgreSQL repository for spec.spec_layer, spec.change_proposal, and spec.current_spec_index (SF-5 T014, D-14).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  ChangeProposalRecord,
  ChangeProposalStatus,
  CurrentSpecIndexRecord,
  TestTraceEntry,
  SpecLayerKind,
  SpecLayerRecord,
  SpecLayerStatus,
} from '@fasrun/plugin-spec-common';
import { matchesApprovedChange } from './lifecycle.js';
import { SpecChangeSchema, parseSpecFile } from '@fasrun/plugin-spec-common';
import { createHash } from 'node:crypto';
import { and, count, inArray, notInArray, asc, desc, eq, sql } from 'drizzle-orm';
import { changeProposal, currentSpecIndex, specLayer } from './schema/index.js';

function toSpecLayer(row: typeof specLayer.$inferSelect): SpecLayerRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    layer: row.layer as SpecLayerKind,
    layerVersion: row.layerVersion,
    contentDataRef: row.contentDataRef,
    prNumber: row.prNumber,
    prUrl: row.prUrl,
    status: row.status as SpecLayerStatus,
    requiredApprovers: [...row.requiredApprovers],
    approvedBy: [...row.approvedBy],
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toChangeProposal(row: typeof changeProposal.$inferSelect): ChangeProposalRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    changeDir: row.changeDir,
    deltaDataRef: row.deltaDataRef,
    status: row.status as ChangeProposalStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toCurrentSpecIndex(row: typeof currentSpecIndex.$inferSelect): CurrentSpecIndexRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    repo: row.repo,
    capability: row.capability,
    specPath: row.specPath,
    specVersion: row.specVersion,
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface SpecRepository {
  insertSpecLayer(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly layer: SpecLayerKind;
    readonly contentDataRef: string;
    readonly requiredApprovers?: readonly string[];
    readonly createdBy: string;
  }): Promise<SpecLayerRecord>;

  findSpecLayerById(orgId: string, specLayerId: string): Promise<SpecLayerRecord | undefined>;

  findSpecLayerByPrNumber(orgId: string, prNumber: number): Promise<SpecLayerRecord | undefined>;

  listSpecLayersByWork(orgId: string, workId: string, layer?: SpecLayerKind): Promise<readonly SpecLayerRecord[]>;

  updateSpecLayerReviewState(input: {
    readonly orgId: string;
    readonly specLayerId: string;
    readonly status?: SpecLayerStatus;
    readonly prNumber?: number;
    readonly prUrl?: string;
    readonly requiredApprovers?: readonly string[];
    readonly approvedBy?: readonly string[];
    readonly approvedAt?: Date | null;
  }): Promise<SpecLayerRecord | undefined>;

  upsertChangeProposal(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly changeDir: string;
    readonly deltaDataRef: string;
    readonly status: ChangeProposalStatus;
    readonly createdBy: string;
  }): Promise<ChangeProposalRecord>;

  listChangeProposalsByWork(orgId: string, workId: string): Promise<readonly ChangeProposalRecord[]>;

  upsertCurrentSpecIndex(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly capability: string;
    readonly specPath: string;
    readonly specVersion: string;
    readonly contentHash: string;
    readonly catalog?: Pick<
      typeof currentSpecIndex.$inferInsert,
      'requirementCount' | 'scenarioCount' | 'coveredScenarioCount' | 'searchEntries'
    >;
    readonly createdBy: string;
  }): Promise<CurrentSpecIndexRecord>;

  countCurrentSpecsByRepo(orgId: string, repos: readonly string[]): Promise<ReadonlyMap<string, number>>;
  countCurrentSpecs(orgId: string, repos: readonly string[]): Promise<number>;
  listCurrentSpecIndex(orgId: string, repo: string): Promise<readonly CurrentSpecIndexRecord[]>;
}

export function createSpecRepository(database: OrgScopedDatabaseService): SpecRepository {
  return {
    async insertSpecLayer(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const latest = await tx
          .select({ layerVersion: specLayer.layerVersion })
          .from(specLayer)
          .where(
            and(eq(specLayer.orgId, input.orgId), eq(specLayer.workId, input.workId), eq(specLayer.layer, input.layer)),
          )
          .orderBy(desc(specLayer.layerVersion))
          .limit(1);

        const nextLayerVersion = (latest[0]?.layerVersion ?? 0) + 1;
        const [created] = await tx
          .insert(specLayer)
          .values({
            id: newId('spl'),
            orgId: input.orgId,
            workId: input.workId,
            layer: input.layer,
            layerVersion: nextLayerVersion,
            contentDataRef: input.contentDataRef,
            status: 'draft',
            requiredApprovers: [...(input.requiredApprovers ?? [])],
            approvedBy: [],
            createdBy: input.createdBy,
          })
          .returning();
        return toSpecLayer(created!);
      });
    },

    async findSpecLayerById(orgId, specLayerId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(specLayer)
          .where(and(eq(specLayer.orgId, orgId), eq(specLayer.id, specLayerId)));
        return row ? toSpecLayer(row) : undefined;
      });
    },

    async findSpecLayerByPrNumber(orgId, prNumber) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(specLayer)
          .where(and(eq(specLayer.orgId, orgId), eq(specLayer.prNumber, prNumber)))
          .orderBy(desc(specLayer.layerVersion))
          .limit(1);
        return row ? toSpecLayer(row) : undefined;
      });
    },

    async listSpecLayersByWork(orgId, workId, layer) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(specLayer.orgId, orgId), eq(specLayer.workId, workId)];
        if (layer) conditions.push(eq(specLayer.layer, layer));
        const rows = await tx
          .select()
          .from(specLayer)
          .where(and(...conditions))
          .orderBy(asc(specLayer.layer), asc(specLayer.layerVersion));
        return rows.map(toSpecLayer);
      });
    },

    async updateSpecLayerReviewState(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [updated] = await tx
          .update(specLayer)
          .set({
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.prNumber !== undefined ? { prNumber: input.prNumber } : {}),
            ...(input.prUrl !== undefined ? { prUrl: input.prUrl } : {}),
            ...(input.requiredApprovers !== undefined ? { requiredApprovers: [...input.requiredApprovers] } : {}),
            ...(input.approvedBy !== undefined ? { approvedBy: [...input.approvedBy] } : {}),
            ...(input.approvedAt !== undefined ? { approvedAt: input.approvedAt } : {}),
            updatedAt: new Date(),
            version: sql`${specLayer.version} + 1`,
          })
          .where(and(eq(specLayer.orgId, input.orgId), eq(specLayer.id, input.specLayerId)))
          .returning();
        return updated ? toSpecLayer(updated) : undefined;
      });
    },

    async upsertChangeProposal(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(changeProposal)
          .where(
            and(
              eq(changeProposal.orgId, input.orgId),
              eq(changeProposal.workId, input.workId),
              eq(changeProposal.changeDir, input.changeDir),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(changeProposal)
            .set({
              deltaDataRef: input.deltaDataRef,
              status: input.status,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(changeProposal.id, existing.id))
            .returning();
          return toChangeProposal(updated!);
        }

        const [created] = await tx
          .insert(changeProposal)
          .values({
            id: newId('chg'),
            orgId: input.orgId,
            workId: input.workId,
            changeDir: input.changeDir,
            deltaDataRef: input.deltaDataRef,
            status: input.status,
            createdBy: input.createdBy,
          })
          .returning();
        return toChangeProposal(created!);
      });
    },

    async listChangeProposalsByWork(orgId, workId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(changeProposal)
          .where(and(eq(changeProposal.orgId, orgId), eq(changeProposal.workId, workId)))
          .orderBy(asc(changeProposal.createdAt));
        return rows.map(toChangeProposal);
      });
    },

    async upsertCurrentSpecIndex(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(currentSpecIndex)
          .where(
            and(
              eq(currentSpecIndex.orgId, input.orgId),
              eq(currentSpecIndex.repo, input.repo),
              eq(currentSpecIndex.capability, input.capability),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(currentSpecIndex)
            .set({
              specPath: input.specPath,
              specVersion: input.specVersion,
              contentHash: input.contentHash,
              ...(input.catalog ?? {
                requirementCount: null,
                scenarioCount: null,
                coveredScenarioCount: null,
                searchEntries: null,
              }),
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(currentSpecIndex.id, existing.id))
            .returning();
          return toCurrentSpecIndex(updated!);
        }

        const [created] = await tx
          .insert(currentSpecIndex)
          .values({
            id: newId('csi'),
            orgId: input.orgId,
            repo: input.repo,
            capability: input.capability,
            specPath: input.specPath,
            specVersion: input.specVersion,
            contentHash: input.contentHash,
            ...(input.catalog ?? {
              requirementCount: null,
              scenarioCount: null,
              coveredScenarioCount: null,
              searchEntries: null,
            }),
            createdBy: input.createdBy,
          })
          .returning();
        return toCurrentSpecIndex(created!);
      });
    },

    async countCurrentSpecsByRepo(orgId, repos) {
      if (!repos.length) return new Map();
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ repo: currentSpecIndex.repo, total: count() })
          .from(currentSpecIndex)
          .where(and(eq(currentSpecIndex.orgId, orgId), inArray(currentSpecIndex.repo, [...repos])))
          .groupBy(currentSpecIndex.repo);
        return new Map(rows.map((row) => [row.repo, row.total]));
      });
    },
    async countCurrentSpecs(orgId, repos) {
      if (repos.length === 0) return 0;
      return database.withOrg(orgId, async (tx) => {
        const [result] = await tx
          .select({ total: count() })
          .from(currentSpecIndex)
          .where(and(eq(currentSpecIndex.orgId, orgId), inArray(currentSpecIndex.repo, [...repos])));
        return result?.total ?? 0;
      });
    },

    async listCurrentSpecIndex(orgId, repo) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(currentSpecIndex)
          .where(and(eq(currentSpecIndex.orgId, orgId), eq(currentSpecIndex.repo, repo)))
          .orderBy(asc(currentSpecIndex.capability));
        return rows.map(toCurrentSpecIndex);
      });
    },
  };
}

export async function syncCurrentSpecs(
  database: OrgScopedDatabaseService,
  orgId: string,
  repo: string,
  files: Record<string, string>,
  sha: string,
  createdBy: string,
  traces?: readonly TestTraceEntry[],
) {
  const covered = traces && new Set(traces.filter((t) => t.passed).flatMap((t) => t.scenarioIds));
  const byCapability = new Map<string, ReturnType<typeof parseSpecFile>>();
  const specs = Object.entries(files)
    .filter(([path]) => currentSpecPath.test(path))
    .map(([path, text]) => {
      const capability = path.slice('fasrun/specs/'.length, -'/spec.md'.length);
      const parsed = parseSpecFile(path, capability, text);
      byCapability.set(parsed.capability, parsed);
      const scenarios = parsed.requirements.flatMap((r) => r.scenarios);
      return {
        orgId,
        repo,
        capability: parsed.capability,
        specPath: path,
        specVersion: sha,
        catalog: {
          requirementCount: parsed.requirements.length,
          scenarioCount: scenarios.length,
          coveredScenarioCount: covered ? scenarios.filter((sc) => covered.has(sc.id)).length : null,
          searchEntries: parsed.requirements.map((r) => ({
            id: r.id,
            title: r.title,
            content: [r.body, ...r.scenarios.flatMap((sc) => [sc.id, sc.title, sc.body])].join('\n'),
          })),
        },
        createdBy,
        contentHash: createHash('sha256').update(text).digest('hex'),
      };
    });
  return database.withOrg(orgId, async (tx) => {
    const repository = createSpecRepository({ ...database, withOrg: (_, run) => run(tx) });
    for (const spec of specs) await repository.upsertCurrentSpecIndex(spec);
    await tx.delete(currentSpecIndex).where(
      and(
        eq(currentSpecIndex.orgId, orgId),
        eq(currentSpecIndex.repo, repo),
        specs.length
          ? notInArray(
              currentSpecIndex.capability,
              specs.map((s) => s.capability),
            )
          : undefined,
      ),
    );
    const approved = await tx
      .select({ id: changeProposal.id, delta: changeProposal.requestedDelta })
      .from(changeProposal)
      .where(
        and(
          eq(changeProposal.orgId, orgId),
          eq(changeProposal.status, 'approved'),
          sql`${changeProposal.requestedDelta}->>'repo'=${repo}`,
        ),
      );
    const landed = approved.filter((row) => {
      const parsed = SpecChangeSchema.safeParse(row.delta);
      if (!parsed.success || parsed.data.revision === sha) return false;
      const requirements = byCapability.get(parsed.data.capability)?.requirements;
      return !!requirements && matchesApprovedChange(parsed.data, requirements, traces);
    });
    if (landed.length)
      await tx
        .update(changeProposal)
        .set({ status: 'archived', updatedAt: new Date(), version: sql`${changeProposal.version}+1` })
        .where(
          and(
            eq(changeProposal.orgId, orgId),
            eq(changeProposal.status, 'approved'),
            inArray(
              changeProposal.id,
              landed.map((row) => row.id),
            ),
          ),
        );
    return specs.length;
  });
}
