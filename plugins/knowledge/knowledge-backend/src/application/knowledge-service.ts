// Knowledge governance service: org guidelines, versioned process & additive-only spec templates, read-only Fasfile cache, and bounded repo settings (SF-8 T006, D-6, R-knowledge-001, TC-SPC-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  BUILT_IN_DEFAULT_PROCESS_TEMPLATES,
  compareAutonomyLevels,
  CreateProcessTemplateInputSchema,
  CreateSpecTemplateInputSchema,
  SyncFasfileCacheInputSchema,
  UpsertOrgGuidelineInputSchema,
  UpsertRepoSettingInputSchema,
  validateSpecTemplateAdditiveOnly,
  type CreateProcessTemplateInput,
  type CreateSpecTemplateInput,
  type FasfileCacheRecord,
  type KnowledgeAutonomyLevel,
  type OrgGuidelineRecord,
  type ProcessTemplateRecord,
  type RepoSettingRecord,
  type SpecTemplateLayer,
  type SpecTemplateRecord,
  type SyncFasfileCacheInput,
  type UpsertOrgGuidelineInput,
  type UpsertRepoSettingInput,
} from '@fasrun/plugin-knowledge-common';
import {
  type MainlineCheck,
  type TestTraceEntry,
  buildFasfileConstraintsSummary,
  parseAndValidateFasfile,
} from '@fasrun/plugin-spec-common';
import type { KnowledgeRepository } from '../infrastructure/knowledge-repository.js';

export interface KnowledgeGovernanceService {
  listProcessTemplates(orgId: string): Promise<readonly ProcessTemplateRecord[]>;
  createProcessTemplate(input: {
    readonly orgId: string;
    readonly payload: CreateProcessTemplateInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ProcessTemplateRecord>;

  listSpecTemplates(orgId: string, layer?: SpecTemplateLayer): Promise<readonly SpecTemplateRecord[]>;
  createSpecTemplate(input: {
    readonly orgId: string;
    readonly payload: CreateSpecTemplateInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<SpecTemplateRecord>;

  listGuidelines(
    orgId: string,
    filter?: { readonly category?: string; readonly teamId?: string },
  ): Promise<readonly OrgGuidelineRecord[]>;
  upsertGuideline(input: {
    readonly orgId: string;
    readonly payload: UpsertOrgGuidelineInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<OrgGuidelineRecord>;

  syncFasfileCache(input: {
    readonly orgId: string;
    readonly payload: SyncFasfileCacheInput;
    readonly snapshot?: {
      integrationId: string;
      specFiles: Record<string, string>;
      testTraces?: readonly TestTraceEntry[];
      mainline?: MainlineCheck;
    };
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<FasfileCacheRecord>;
  getLatestFasfileCache(orgId: string, repo: string): Promise<FasfileCacheRecord | undefined>;
  listFasfileCaches(orgId: string): Promise<readonly FasfileCacheRecord[]>;

  getRepoSetting(orgId: string, repo: string): Promise<RepoSettingRecord | undefined>;
  listRepoSettings(orgId: string): Promise<readonly RepoSettingRecord[]>;
  unbindRepo(input: {
    orgId: string;
    repo: string;
    actorId: string;
    requestId: string;
    teamId?: string | null;
    hasActiveWorks: () => Promise<boolean>;
  }): Promise<void>;
  upsertRepoSetting(input: {
    readonly orgId: string;
    readonly payload: UpsertRepoSettingInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<RepoSettingRecord>;
}

export interface CreateKnowledgeGovernanceServiceOptions {
  readonly repository: KnowledgeRepository;
  readonly audit: AuditService;
  /** Resolves the organization's maximum permitted autonomy level (defaults to L2 if unspecified). */
  readonly resolveOrgMaxAutonomyLevel?: (orgId: string) => Promise<KnowledgeAutonomyLevel>;
  readonly clock?: () => Date;
}

export function createKnowledgeGovernanceService(
  options: CreateKnowledgeGovernanceServiceOptions,
): KnowledgeGovernanceService {
  const clock = options.clock ?? (() => new Date());
  const resolveOrgMaxAutonomyLevel =
    options.resolveOrgMaxAutonomyLevel ?? (() => Promise.resolve<KnowledgeAutonomyLevel>('L2'));

  return {
    async listProcessTemplates(orgId) {
      const existing = await options.repository.listProcessTemplates(orgId);
      const keys = new Set(existing.map((item) => item.templateKey));
      // Retired seeds stay addressable by ID for historical work. Never hide user versions.
      const retired = new Set([
        'std-feature-flow',
        'fast-bugfix-flow',
        'legacy-onboarding-flow',
        'weekly-retrospective',
      ]);
      // Some older releases also left an empty onboarding placeholder without a plan.
      const catalog = existing.filter(
        (item) =>
          !item.isBuiltinDefault ||
          (!retired.has(item.templateKey) &&
            (item.templateKey !== 'legacy-repo-onboarding' || Object.keys(item.frontPhaseDefinition).length > 0)),
      );

      // Backfill only missing keys, preserving custom versions and repository bindings.
      const seeded: ProcessTemplateRecord[] = [];
      for (const def of BUILT_IN_DEFAULT_PROCESS_TEMPLATES) {
        if (keys.has(def.templateKey)) continue;
        seeded.push(
          await options.repository.insertProcessTemplate({
            orgId,
            templateKey: def.templateKey,
            name: def.name,
            description: def.description ?? null,
            applicableWorkTypes: def.applicableWorkTypes,
            frontPhaseDefinition: def.frontPhaseDefinition,
            gateTimeoutHours: def.gateTimeoutHours,
            maxReplans: def.maxReplans,
            isBuiltinDefault: true,
            createdBy: 'system:knowledge-seed',
          }),
        );
      }
      const order = new Map(BUILT_IN_DEFAULT_PROCESS_TEMPLATES.map((item, i) => [item.templateKey, i]));
      // Normalize the original built-in rule on read, without changing pinned history or custom revisions.
      const feature = BUILT_IN_DEFAULT_PROCESS_TEMPLATES.find((t) => t.templateKey === 'three-layer-feature')!;
      return [...catalog, ...seeded]
        .map((t) =>
          t.isBuiltinDefault && t.templateKey === feature.templateKey
            ? {
                ...t,
                frontPhaseDefinition: {
                  ...t.frontPhaseDefinition,
                  conditions: feature.frontPhaseDefinition['conditions'],
                },
              }
            : t,
        )
        .sort((a, b) => (order.get(a.templateKey) ?? order.size) - (order.get(b.templateKey) ?? order.size));
    },

    async createProcessTemplate(input) {
      const parsed = CreateProcessTemplateInputSchema.parse(input.payload);
      const created = await options.repository.insertProcessTemplate({
        orgId: input.orgId,
        expectedVersion: parsed.expectedVersion,
        templateKey: parsed.templateKey,
        name: parsed.name,
        description: parsed.description ?? null,
        applicableWorkTypes: parsed.applicableWorkTypes,
        frontPhaseDefinition: parsed.frontPhaseDefinition,
        gateTimeoutHours: parsed.gateTimeoutHours,
        maxReplans: parsed.maxReplans,
        isBuiltinDefault: false,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.process_template_saved',
        {
          id: created.id,
          templateKey: created.templateKey,
          templateVersion: created.templateVersion,
          name: created.name,
          applicableWorkTypes: created.applicableWorkTypes,
        },
      );
      return created;
    },

    listSpecTemplates(orgId, layer) {
      return options.repository.listSpecTemplates(orgId, layer);
    },

    async createSpecTemplate(input) {
      const parsed = CreateSpecTemplateInputSchema.parse(input.payload);
      const validation = validateSpecTemplateAdditiveOnly({
        layer: parsed.layer,
        sections: parsed.sections,
        bodyMarkdown: parsed.bodyMarkdown,
      });
      if (!validation.valid) {
        const parts: string[] = [];
        if (validation.missingSections.length > 0) {
          parts.push(`missing required sections: ${validation.missingSections.join(', ')}`);
        }
        if (validation.missingIdRules.length > 0) {
          parts.push(`missing required ID numbering rules: ${validation.missingIdRules.join(', ')}`);
        }
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Custom ${parsed.layer} spec template violates additive-only rule (${parts.join('; ')})`,
          {
            layer: parsed.layer,
            missingSections: validation.missingSections,
            missingIdRules: validation.missingIdRules,
            problemCode: 'knowledge.required_section_removed',
          },
        );
      }

      const created = await options.repository.insertSpecTemplate({
        orgId: input.orgId,
        expectedVersion: parsed.expectedVersion,
        layer: parsed.layer,
        name: parsed.name,
        sections: parsed.sections,
        bodyMarkdown: parsed.bodyMarkdown,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.spec_template_saved',
        {
          id: created.id,
          layer: created.layer,
          templateVersion: created.templateVersion,
          name: created.name,
          sections: created.sections,
        },
      );
      return created;
    },

    listGuidelines(orgId, filter) {
      return options.repository.listGuidelines(orgId, filter);
    },

    async upsertGuideline(input) {
      const parsed = UpsertOrgGuidelineInputSchema.parse(input.payload);
      const saved = await options.repository.upsertGuideline({
        orgId: input.orgId,
        expectedVersion: parsed.expectedVersion,
        slug: parsed.slug,
        title: parsed.title,
        category: parsed.category,
        contentMarkdown: parsed.contentMarkdown,
        teamId: parsed.teamId ?? null,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.guideline_saved',
        {
          id: saved.id,
          slug: saved.slug,
          category: saved.category,
          teamId: saved.teamId,
          version: saved.version,
        },
      );
      return saved;
    },

    async syncFasfileCache(input) {
      const parsed = SyncFasfileCacheInputSchema.parse(input.payload);
      const fasfileResult = parseAndValidateFasfile(parsed.rawContent);
      if (input.snapshot && parsed.rawContent && !fasfileResult.ok)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Fasfile 校验失败');
      const parsedSummary: Record<string, unknown> =
        !parsed.rawContent && input.snapshot
          ? { ...input.snapshot, missing: true }
          : fasfileResult.ok && fasfileResult.document
            ? {
                valid: true,
                ...input.snapshot,
                maxAutonomyLevel: fasfileResult.document.security_overrides?.max_autonomy_level ?? null,
                reviewRuleCount: fasfileResult.document.review_rules.length,
                constraintsSummary: buildFasfileConstraintsSummary(fasfileResult.document),
              }
            : {
                valid: false,
                issues: fasfileResult.issues,
              };

      const cached = await options.repository.upsertFasfileCache({
        orgId: input.orgId,
        repo: parsed.repo,
        branch: parsed.branch,
        commitSha: parsed.commitSha,
        rawContent: parsed.rawContent,
        parsedSummary,
        sourceUrl: parsed.sourceUrl,
        prReviewUrl: parsed.prReviewUrl ?? null,
        syncedAt: clock(),
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.fasfile_cached',
        {
          id: cached.id,
          repo: cached.repo,
          branch: cached.branch,
          commitSha: cached.commitSha,
          valid: parsedSummary['valid'],
        },
      );
      return cached;
    },

    getLatestFasfileCache(orgId, repo) {
      return options.repository.getLatestFasfileCache(orgId, repo);
    },

    listFasfileCaches(orgId) {
      return options.repository.listFasfileCaches(orgId);
    },

    getRepoSetting(orgId, repo) {
      return options.repository.getRepoSetting(orgId, repo);
    },

    listRepoSettings(orgId) {
      return options.repository.listRepoSettings(orgId);
    },

    async unbindRepo({ orgId, actorId, requestId, repo, teamId, hasActiveWorks }) {
      const setting = await options.repository.getRepoSetting(orgId, repo);
      if (!setting || (teamId !== undefined && teamId !== setting.teamId))
        throw new FasrunError(ErrorCodes.NOT_FOUND, '仓库未绑定或不在当前团队范围');
      if (await hasActiveWorks())
        throw new FasrunError(ErrorCodes.CONFLICT, '该仓库仍有进行中工作，暂不能解绑。', {
          problemCode: 'knowledge.repo_has_active_works',
        });
      await options.repository.deleteRepoSetting(setting);
      await options.audit.record({ orgId, actorId, requestId }, 'knowledge.repo_unbound', {
        repo,
        id: setting.id,
        teamId: setting.teamId,
      });
    },
    async upsertRepoSetting(input) {
      const parsed = UpsertRepoSettingInputSchema.parse(input.payload);
      const orgMaxAutonomy = await resolveOrgMaxAutonomyLevel(input.orgId);

      if (compareAutonomyLevels(parsed.autonomyLevel, orgMaxAutonomy) > 0) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Repository autonomy level "${parsed.autonomyLevel}" exceeds organization ceiling "${orgMaxAutonomy}"`,
          {
            repo: parsed.repo,
            requestedAutonomyLevel: parsed.autonomyLevel,
            orgMaxAutonomyLevel: orgMaxAutonomy,
            problemCode: 'knowledge.autonomy_exceeds_org_limit',
          },
        );
      }

      if (parsed.defaultProcessTemplateId) {
        const tmpl = await options.repository.getProcessTemplateById(input.orgId, parsed.defaultProcessTemplateId);
        if (!tmpl) {
          throw new FasrunError(
            ErrorCodes.NOT_FOUND,
            `Process template "${parsed.defaultProcessTemplateId}" not found`,
            {
              defaultProcessTemplateId: parsed.defaultProcessTemplateId,
              problemCode: 'knowledge.process_template_not_found',
            },
          );
        }
      }

      const saved = await options.repository.upsertRepoSetting({
        orgId: input.orgId,
        repo: parsed.repo,
        teamId: parsed.teamId ?? null,
        defaultProcessTemplateId: parsed.defaultProcessTemplateId ?? null,
        defaultEnvTemplateId: parsed.defaultEnvTemplateId ?? null,
        autonomyLevel: parsed.autonomyLevel,
        ...(parsed.autoMergeOnExternalApproval !== undefined
          ? { autoMergeOnExternalApproval: parsed.autoMergeOnExternalApproval }
          : {}),
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.repo_setting_saved',
        {
          id: saved.id,
          repo: saved.repo,
          teamId: saved.teamId,
          defaultProcessTemplateId: saved.defaultProcessTemplateId,
          defaultEnvTemplateId: saved.defaultEnvTemplateId,
          autonomyLevel: saved.autonomyLevel,
          autoMergeOnExternalApproval: saved.autoMergeOnExternalApproval,
          orgMaxAutonomyLevel: orgMaxAutonomy,
        },
      );
      return saved;
    },
  };
}
