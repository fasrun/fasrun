// PostgreSQL RLS repository for knowledge.* tables (SF-8 T006, D-6, R-knowledge-001).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type {
  FasfileCacheRecord,
  KnowledgeAutonomyLevel,
  KnowledgeWorkType,
  OrgGuidelineRecord,
  ProcessTemplateRecord,
  RepoSettingRecord,
  SpecTemplateLayer,
  SpecTemplateRecord,
} from '@fasrun/plugin-knowledge-common';
import type { MainlineCheck, TestTraceEntry } from '@fasrun/plugin-spec-common';
import { and, desc, eq, getTableColumns, max, sql } from 'drizzle-orm';
import { repoCodeMap, fasfileCache, orgGuideline, processTemplate, repoSetting, specTemplate } from './schema/index.js';

function toProcessTemplate(row: typeof processTemplate.$inferSelect): ProcessTemplateRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    templateKey: row.templateKey,
    templateVersion: row.templateVersion,
    name: row.name,
    description: row.description,
    applicableWorkTypes: [...(row.applicableWorkTypes as KnowledgeWorkType[])],
    frontPhaseDefinition: { ...row.frontPhaseDefinition },
    gateTimeoutHours: row.gateTimeoutHours,
    maxReplans: row.maxReplans,
    isBuiltinDefault: row.isBuiltinDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toSpecTemplate(row: typeof specTemplate.$inferSelect): SpecTemplateRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    layer: row.layer as SpecTemplateLayer,
    templateVersion: row.templateVersion,
    name: row.name,
    sections: [...row.sections],
    bodyMarkdown: row.bodyMarkdown,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toOrgGuideline(row: typeof orgGuideline.$inferSelect): OrgGuidelineRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    slug: row.slug,
    title: row.title,
    category: row.category,
    contentMarkdown: row.contentMarkdown,
    teamId: row.teamId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toFasfileCache(row: typeof fasfileCache.$inferSelect): FasfileCacheRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    repo: row.repo,
    branch: row.branch,
    commitSha: row.commitSha,
    rawContent: row.rawContent,
    parsedSummary: { ...row.parsedSummary },
    sourceUrl: row.sourceUrl,
    prReviewUrl: row.prReviewUrl,
    syncedAt: row.syncedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

// Resolve a retired repository default for future launches without changing a pinned work record.
// An organization revision of the original key takes precedence over a replacement seed.
const effectiveRepoColumns = {
  ...getTableColumns(repoSetting),
  defaultProcessTemplateId: sql<string | null>`coalesce((
 select replacement.id from ${processTemplate} old
 join ${processTemplate} replacement on replacement.org_id=old.org_id
 where old.org_id=repo_setting.org_id and old.id=repo_setting.default_process_template_id
 and old.is_builtin_default and old.template_key in ('std-feature-flow','fast-bugfix-flow','legacy-onboarding-flow')
 and ((replacement.template_key=old.template_key and not replacement.is_builtin_default)
 or replacement.template_key=case old.template_key when 'std-feature-flow' then 'three-layer-feature' when 'legacy-onboarding-flow' then 'legacy-repo-onboarding' else 'standard-bugfix' end)
 order by (replacement.template_key=old.template_key) desc, replacement.template_version desc limit 1
 ),${repoSetting.defaultProcessTemplateId})`,
};
function toRepoSetting(row: typeof repoSetting.$inferSelect): RepoSettingRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    repo: row.repo,
    teamId: row.teamId,
    defaultProcessTemplateId: row.defaultProcessTemplateId,
    defaultEnvTemplateId: row.defaultEnvTemplateId,
    autoMergeOnExternalApproval: row.autoMergeOnExternalApproval,
    autonomyLevel: row.autonomyLevel as KnowledgeAutonomyLevel,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface KnowledgeRepository {
  insertProcessTemplate(input: {
    readonly expectedVersion?: number | undefined;
    readonly orgId: string;
    readonly templateKey: string;
    readonly name: string;
    readonly description: string | null;
    readonly applicableWorkTypes: readonly KnowledgeWorkType[];
    readonly frontPhaseDefinition: Readonly<Record<string, unknown>>;
    readonly gateTimeoutHours: number;
    readonly maxReplans: number;
    readonly isBuiltinDefault: boolean;
    readonly createdBy: string;
  }): Promise<ProcessTemplateRecord>;
  listProcessTemplates(orgId: string): Promise<readonly ProcessTemplateRecord[]>;
  getProcessTemplateById(orgId: string, id: string): Promise<ProcessTemplateRecord | undefined>;

  insertSpecTemplate(input: {
    readonly expectedVersion?: number | undefined;
    readonly orgId: string;
    readonly layer: SpecTemplateLayer;
    readonly name: string;
    readonly sections: readonly string[];
    readonly bodyMarkdown: string;
    readonly createdBy: string;
  }): Promise<SpecTemplateRecord>;
  listSpecTemplates(orgId: string, layer?: SpecTemplateLayer): Promise<readonly SpecTemplateRecord[]>;

  upsertGuideline(input: {
    readonly expectedVersion?: number | undefined;
    readonly orgId: string;
    readonly slug: string;
    readonly title: string;
    readonly category: string;
    readonly contentMarkdown: string;
    readonly teamId: string | null;
    readonly createdBy: string;
  }): Promise<OrgGuidelineRecord>;
  listGuidelines(
    orgId: string,
    filter?: { readonly category?: string; readonly teamId?: string },
  ): Promise<readonly OrgGuidelineRecord[]>;

  upsertFasfileCache(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly branch: string;
    readonly commitSha: string;
    readonly rawContent: string;
    readonly parsedSummary: Readonly<Record<string, unknown>>;
    readonly sourceUrl: string;
    readonly prReviewUrl: string | null;
    readonly syncedAt: Date;
    readonly createdBy: string;
  }): Promise<FasfileCacheRecord>;
  getLatestFasfileCache(orgId: string, repo: string): Promise<FasfileCacheRecord | undefined>;
  listRepositorySyncTimes(orgId: string): Promise<ReadonlyMap<string, string>>;
  listFasfileCaches(orgId: string): Promise<readonly FasfileCacheRecord[]>;

  upsertRepoSetting(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly teamId: string | null;
    readonly defaultProcessTemplateId: string | null;
    readonly defaultEnvTemplateId: string | null;
    readonly autonomyLevel: KnowledgeAutonomyLevel;
    readonly autoMergeOnExternalApproval?: boolean;
    readonly createdBy: string;
  }): Promise<RepoSettingRecord>;
  getRepoSetting(orgId: string, repo: string): Promise<RepoSettingRecord | undefined>;
  deleteRepoSetting(setting: RepoSettingRecord): Promise<void>;
  listRepoSettings(orgId: string): Promise<readonly RepoSettingRecord[]>;
}

export function createKnowledgeRepository(database: OrgScopedDatabaseService): KnowledgeRepository {
  return {
    async insertProcessTemplate(input) {
      return database.withOrg(input.orgId, async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${input.orgId + ':ProcessTemplate:' + input.templateKey},0))`,
        );
        // Concurrent first reads may both request a seed. Recheck under the per-key lock.
        const [latest] = await tx
          .select()
          .from(processTemplate)
          .where(and(eq(processTemplate.orgId, input.orgId), eq(processTemplate.templateKey, input.templateKey)))
          .orderBy(desc(processTemplate.templateVersion))
          .limit(1);
        if (input.isBuiltinDefault && latest) return toProcessTemplate(latest);
        const version = latest?.templateVersion ?? 0;
        if (input.expectedVersion !== undefined && input.expectedVersion !== version)
          throw new FasrunError(ErrorCodes.CONFLICT, '已有更新版本，请复制草稿并刷新后重新编辑。');
        const nextVer = version + 1;
        const [inserted] = await tx
          .insert(processTemplate)
          .values({
            id: newId('prc'),
            orgId: input.orgId,
            templateKey: input.templateKey,
            templateVersion: nextVer,
            name: input.name,
            description: input.description,
            applicableWorkTypes: [...input.applicableWorkTypes],
            frontPhaseDefinition: { ...input.frontPhaseDefinition },
            gateTimeoutHours: input.gateTimeoutHours,
            maxReplans: input.maxReplans,
            isBuiltinDefault: input.isBuiltinDefault,
            createdBy: input.createdBy,
          })
          .returning();
        return toProcessTemplate(inserted!);
      });
    },

    async listProcessTemplates(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(processTemplate)
          .where(eq(processTemplate.orgId, orgId))
          .orderBy(desc(processTemplate.createdAt));
        return rows.map(toProcessTemplate);
      });
    },

    async getProcessTemplateById(orgId, id) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(processTemplate)
          .where(and(eq(processTemplate.orgId, orgId), eq(processTemplate.id, id)));
        return row ? toProcessTemplate(row) : undefined;
      });
    },

    async insertSpecTemplate(input) {
      return database.withOrg(input.orgId, async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${input.orgId + ':SpecTemplate:' + input.layer},0))`,
        );
        const [agg] = await tx
          .select({ maxVer: max(specTemplate.templateVersion) })
          .from(specTemplate)
          .where(and(eq(specTemplate.orgId, input.orgId), eq(specTemplate.layer, input.layer)));
        if (input.expectedVersion !== undefined && input.expectedVersion !== (agg?.maxVer ?? 0))
          throw new FasrunError(ErrorCodes.CONFLICT, '已有更新版本，请复制草稿并刷新后重新编辑。');
        const nextVer = (agg?.maxVer ?? 0) + 1;
        const [inserted] = await tx
          .insert(specTemplate)
          .values({
            id: newId('spt'),
            orgId: input.orgId,
            layer: input.layer,
            templateVersion: nextVer,
            name: input.name,
            sections: [...input.sections],
            bodyMarkdown: input.bodyMarkdown,
            createdBy: input.createdBy,
          })
          .returning();
        return toSpecTemplate(inserted!);
      });
    },

    async listSpecTemplates(orgId, layer) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(specTemplate.orgId, orgId)];
        if (layer) conditions.push(eq(specTemplate.layer, layer));
        const rows = await tx
          .select()
          .from(specTemplate)
          .where(and(...conditions))
          .orderBy(desc(specTemplate.templateVersion), desc(specTemplate.createdAt));
        return rows.map(toSpecTemplate);
      });
    },

    async upsertGuideline(input) {
      return database.withOrg(input.orgId, async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${input.orgId + ':Guideline:' + input.slug},0))`,
        );
        const [existing] = await tx
          .select()
          .from(orgGuideline)
          .where(and(eq(orgGuideline.orgId, input.orgId), eq(orgGuideline.slug, input.slug)));

        if (existing) {
          if (input.expectedVersion !== undefined && input.expectedVersion !== existing.version)
            throw new FasrunError(ErrorCodes.CONFLICT, '规范已更新，请复制草稿并刷新后重新编辑。');
          if ((existing.teamId ?? null) !== (input.teamId ?? null))
            throw new FasrunError(ErrorCodes.CONFLICT, '规范标识已用于其他范围');
          const [updated] = await tx
            .update(orgGuideline)
            .set({
              title: input.title,
              category: input.category,
              contentMarkdown: input.contentMarkdown,
              teamId: input.teamId,
              updatedAt: new Date(),
              version: sql`${orgGuideline.version} + 1`,
            })
            .where(and(eq(orgGuideline.orgId, input.orgId), eq(orgGuideline.id, existing.id)))
            .returning();
          return toOrgGuideline(updated!);
        }

        const [inserted] = await tx
          .insert(orgGuideline)
          .values({
            id: newId('ogl'),
            orgId: input.orgId,
            slug: input.slug,
            title: input.title,
            category: input.category,
            contentMarkdown: input.contentMarkdown,
            teamId: input.teamId,
            createdBy: input.createdBy,
          })
          .returning();
        return toOrgGuideline(inserted!);
      });
    },

    async listGuidelines(orgId, filter) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(orgGuideline.orgId, orgId)];
        if (filter?.category) conditions.push(eq(orgGuideline.category, filter.category));
        if (filter?.teamId) conditions.push(eq(orgGuideline.teamId, filter.teamId));
        const rows = await tx
          .select()
          .from(orgGuideline)
          .where(and(...conditions))
          .orderBy(desc(orgGuideline.updatedAt));
        return rows.map(toOrgGuideline);
      });
    },

    async upsertFasfileCache(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(fasfileCache)
          .where(
            and(
              eq(fasfileCache.orgId, input.orgId),
              eq(fasfileCache.repo, input.repo),
              eq(fasfileCache.commitSha, input.commitSha),
            ),
          );

        if (existing) {
          const [updated] = await tx
            .update(fasfileCache)
            .set({
              branch: input.branch,
              rawContent: input.rawContent,
              parsedSummary: { ...input.parsedSummary },
              sourceUrl: input.sourceUrl,
              prReviewUrl: input.prReviewUrl,
              syncedAt: input.syncedAt,
              updatedAt: new Date(),
              version: sql`${fasfileCache.version} + 1`,
            })
            .where(and(eq(fasfileCache.orgId, input.orgId), eq(fasfileCache.id, existing.id)))
            .returning();
          return toFasfileCache(updated!);
        }

        const [inserted] = await tx
          .insert(fasfileCache)
          .values({
            id: newId('ffc'),
            orgId: input.orgId,
            repo: input.repo,
            branch: input.branch,
            commitSha: input.commitSha,
            rawContent: input.rawContent,
            parsedSummary: { ...input.parsedSummary },
            sourceUrl: input.sourceUrl,
            prReviewUrl: input.prReviewUrl,
            syncedAt: input.syncedAt,
            createdBy: input.createdBy,
          })
          .returning();
        return toFasfileCache(inserted!);
      });
    },

    async getLatestFasfileCache(orgId, repo) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(fasfileCache)
          .where(and(eq(fasfileCache.orgId, orgId), eq(fasfileCache.repo, repo)))
          .orderBy(desc(fasfileCache.syncedAt))
          .limit(1);
        return row ? toFasfileCache(row) : undefined;
      });
    },

    async listRepositorySyncTimes(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const integrationId = sql<string>`${fasfileCache.parsedSummary}->>'integrationId'`;
        const rows = await tx
          .select({ integrationId, syncedAt: max(fasfileCache.syncedAt) })
          .from(fasfileCache)
          .where(and(eq(fasfileCache.orgId, orgId), sql`${integrationId} is not null`))
          .groupBy(integrationId);
        const times = new Map<string, string>();
        for (const row of rows) {
          if (row.syncedAt) times.set(row.integrationId, row.syncedAt.toISOString());
        }
        return times;
      });
    },

    async listFasfileCaches(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .selectDistinctOn([fasfileCache.repo])
          .from(fasfileCache)
          .where(eq(fasfileCache.orgId, orgId))
          .orderBy(fasfileCache.repo, desc(fasfileCache.syncedAt));
        return rows.map(toFasfileCache);
      });
    },

    async upsertRepoSetting(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(repoSetting)
          .where(and(eq(repoSetting.orgId, input.orgId), eq(repoSetting.repo, input.repo)));

        if (existing) {
          const [updated] = await tx
            .update(repoSetting)
            .set({
              teamId: input.teamId,
              defaultProcessTemplateId: input.defaultProcessTemplateId,
              defaultEnvTemplateId: input.defaultEnvTemplateId,
              autonomyLevel: input.autonomyLevel,
              autoMergeOnExternalApproval: input.autoMergeOnExternalApproval,
              updatedAt: new Date(),
              version: sql`${repoSetting.version} + 1`,
            })
            .where(and(eq(repoSetting.orgId, input.orgId), eq(repoSetting.id, existing.id)))
            .returning();
          return toRepoSetting(updated!);
        }

        const [inserted] = await tx
          .insert(repoSetting)
          .values({
            id: newId('rps'),
            orgId: input.orgId,
            repo: input.repo,
            teamId: input.teamId,
            defaultProcessTemplateId: input.defaultProcessTemplateId,
            defaultEnvTemplateId: input.defaultEnvTemplateId,
            autonomyLevel: input.autonomyLevel,
            autoMergeOnExternalApproval: input.autoMergeOnExternalApproval,
            createdBy: input.createdBy,
          })
          .returning();
        return toRepoSetting(inserted!);
      });
    },

    async getRepoSetting(orgId, repo) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select(effectiveRepoColumns)
          .from(repoSetting)
          .where(and(eq(repoSetting.orgId, orgId), eq(repoSetting.repo, repo)));
        return row ? toRepoSetting(row) : undefined;
      });
    },

    async deleteRepoSetting({ orgId, repo, id, version }) {
      await database.withOrg(orgId, async (tx) => {
        const removed = await tx
          .delete(repoSetting)
          .where(
            and(
              eq(repoSetting.orgId, orgId),
              eq(repoSetting.id, id),
              eq(repoSetting.repo, repo),
              eq(repoSetting.version, version),
            ),
          )
          .returning({ id: repoSetting.id });
        if (!removed.length) throw new FasrunError(ErrorCodes.CONFLICT, '仓库设置发生变化，请刷新后重试');
        await tx.delete(fasfileCache).where(and(eq(fasfileCache.orgId, orgId), eq(fasfileCache.repo, repo)));
        await tx.delete(repoCodeMap).where(and(eq(repoCodeMap.orgId, orgId), eq(repoCodeMap.repo, repo)));
      });
    },
    async listRepoSettings(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select(effectiveRepoColumns)
          .from(repoSetting)
          .where(eq(repoSetting.orgId, orgId))
          .orderBy(desc(repoSetting.updatedAt));
        return rows.map(toRepoSetting);
      });
    },
  };
}

// Project only the latest bound snapshot. The host composes this with the spec index in one RLS transaction.
export function repoSnapshotQuery(orgId: string, teams?: readonly string[], repo?: string) {
  return sql`select r.repo,r.team_id,c.synced_at,c.commit_sha,c.parsed_summary
    from ${repoSetting} r left join lateral (
      select synced_at,commit_sha,parsed_summary from ${fasfileCache}
      where org_id=r.org_id and repo=r.repo order by synced_at desc limit 1
    ) c on true
    where r.org_id=${orgId}
    ${teams ? sql`and r.team_id in (select jsonb_array_elements_text(${JSON.stringify(teams)}::jsonb))` : sql``}
    ${repo ? sql`and r.repo=${repo}` : sql``}`;
}

export function cacheSnapshotTraces(
  database: OrgScopedDatabaseService,
  orgId: string,
  cacheId: string,
  traces: readonly TestTraceEntry[],
  mainline?: MainlineCheck,
) {
  return database.withOrg(orgId, async (tx) => {
    await tx
      .update(fasfileCache)
      .set({
        parsedSummary: sql`${fasfileCache.parsedSummary} || ${JSON.stringify({ testTraces: traces, mainline })}::jsonb`,
      })
      .where(and(eq(fasfileCache.orgId, orgId), eq(fasfileCache.id, cacheId)));
  });
}
