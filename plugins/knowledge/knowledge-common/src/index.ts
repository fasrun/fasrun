// Shared contracts for knowledge governance: org guidelines, versioned process & spec templates, read-only Fasfile cache, and repo settings (SF-8 T006, D-6, R-knowledge-001, TC-SPC-002).
import { z } from 'zod';
import { STANDARD_PROCESS_TEMPLATES, ProcessConditionsSchema } from './process-catalog.js';
export * from './process-catalog.js';

export {
  CODE_MAP_SYMBOL_KINDS,
  QueryCodeMapInputSchema,
  UpdateCodeMapInputSchema,
  type CodeMapModuleEntry,
  type CodeMapQueryResult,
  type CodeMapSymbol,
  type CodeMapSymbolKind,
  type QueryCodeMapInput,
  type RepoCodeMapDocument,
  type RepoCodeMapRecord,
  type UpdateCodeMapInput,
} from './code-map.js';
export {
  CONTEXT_SOURCE_KINDS,
  DIAGNOSTIC_SOURCE_KINDS,
  isDiagnosticSourceKind,
  QueryExternalContextInputSchema,
  RegisterContextSourceInputSchema,
  type ContextCacheRecord,
  type ContextSourceKind,
  type ContextSourceRecord,
  type ExternalContextItem,
  type ExternalContextQueryResult,
  type QueryExternalContextInput,
  type RegisterContextSourceInput,
  type TriageInvestigationReport,
} from './context-sources.js';
export {
  CHANGE_PROPOSAL_STATUSES,
  CHANGE_PROPOSAL_TARGET_KINDS,
  CreateRetrospectiveInputSchema,
  LEGACY_ONBOARDING_GATE_TIMEOUT_HOURS,
  MarkEvalCandidateInputSchema,
  MISSING_TEST_LABEL,
  ReviewChangeProposalInputSchema,
  RunLegacyOnboardingInputSchema,
  RunWeeklyRetrospectiveInputSchema,
  type CreateRetrospectiveInput,
  type KnowledgeChangeProposalRecord,
  type KnowledgeChangeProposalStatus,
  type KnowledgeChangeProposalTargetKind,
  type LegacyOnboardingCapabilityDraft,
  type LegacyRepoOnboardingResult,
  type MarkEvalCandidateInput,
  type RetrospectiveRecord,
  type ReviewChangeProposalInput,
  type RunLegacyOnboardingInput,
  type RunWeeklyRetrospectiveInput,
  type WeeklyRetrospectiveReport,
} from './onboarding-retrospective.js';

export const KNOWLEDGE_PLUGIN_ID = 'knowledge' as const;

export const KNOWLEDGE_AUTONOMY_LEVELS = ['L1', 'L2', 'L3'] as const;
export type KnowledgeAutonomyLevel = (typeof KNOWLEDGE_AUTONOMY_LEVELS)[number];

const AUTONOMY_RANK: Readonly<Record<KnowledgeAutonomyLevel, number>> = {
  L1: 1,
  L2: 2,
  L3: 3,
};

/** Returns positive if `a` exceeds `b`, 0 if equal, negative if below. */
export function compareAutonomyLevels(a: KnowledgeAutonomyLevel, b: KnowledgeAutonomyLevel): number {
  return AUTONOMY_RANK[a] - AUTONOMY_RANK[b];
}

export const KNOWLEDGE_WORK_TYPES = ['feature', 'bug', 'maintenance', 'exploration'] as const;
export type KnowledgeWorkType = (typeof KNOWLEDGE_WORK_TYPES)[number];

export interface ProcessTemplateRecord {
  readonly id: string;
  readonly orgId: string;
  readonly templateKey: string;
  readonly templateVersion: number;
  readonly name: string;
  readonly description: string | null;
  readonly applicableWorkTypes: readonly KnowledgeWorkType[];
  readonly frontPhaseDefinition: Readonly<Record<string, unknown>>;
  readonly gateTimeoutHours: number;
  readonly maxReplans: number;
  readonly isBuiltinDefault: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const PROCESS_SPEC_LEVELS = ['small', 'standard', 'clarify'] as const;
export type ProcessSpecLevel = (typeof PROCESS_SPEC_LEVELS)[number];
const levelSchema = z.enum(PROCESS_SPEC_LEVELS);
export const ProcessSpecLevelsSchema = z
  .object({
    allowed: z.array(levelSchema).min(1).max(3),
    defaultLevel: levelSchema,
  })
  .strict()
  .refine(
    (p) => new Set(p.allowed).size === p.allowed.length && p.allowed.includes(p.defaultLevel),
    '可选规格层级不能重复，且必须包含默认层级',
  );

// Existing versions have no level policy. Never enable a shorter flow implicitly.
export function processSpecLevels(
  definition?: Readonly<Record<string, unknown>>,
): z.infer<typeof ProcessSpecLevelsSchema> {
  const parsed = ProcessSpecLevelsSchema.safeParse(definition?.['specLevels']);
  return parsed.success ? parsed.data : { allowed: ['standard'], defaultLevel: 'standard' };
}

// Knowledge definitions are persisted JSON. Reject invalid routing before publishing a template.
const ProcessStages = z.partialRecord(
  z.enum(['spec_draft', 'code_execute', 'ai_review', 'ci_repair']),
  z
    .object({
      executor: z.enum(['auto', 'agy', 'codex', 'claude-code']),
      modelPolicy: z.enum(['auto', 'explicit', 'cli_default']).optional(),
      modelId: z
        .string()
        .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/)
        .optional(),
      reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
    })
    .strict()
    .refine((s) => (s.modelPolicy === 'explicit' ? !!s.modelId : !s.modelPolicy || !s.modelId)),
);
export const CreateProcessTemplateInputSchema = z
  .object({
    expectedVersion: z.number().int().nonnegative().optional(),
    templateKey: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9._-]+$/),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    applicableWorkTypes: z.array(z.enum(KNOWLEDGE_WORK_TYPES)).min(1),
    frontPhaseDefinition: z
      .record(z.string(), z.unknown())
      .refine(
        (d) => d['stepExecutors'] === undefined || ProcessStages.safeParse(d['stepExecutors']).success,
        '阶段执行器或模型配置不合法',
      )
      .refine(
        (d) => d['specLevels'] === undefined || ProcessSpecLevelsSchema.safeParse(d['specLevels']).success,
        '规格层级至少选择一项，且必须包含默认层级',
      )
      .refine(
        (d) => d['conditions'] === undefined || ProcessConditionsSchema.safeParse(d['conditions']).success,
        '请检查流程条件组与规则',
      )
      .refine(
        (d) =>
          d['maintainerRole'] === undefined || z.string().trim().min(1).max(40).safeParse(d['maintainerRole']).success,
        '请检查维护人职责',
      )
      .default({}),
    gateTimeoutHours: z.number().int().min(1).max(720).default(24),
    maxReplans: z.number().int().min(0).max(10).default(2),
  })
  .strict();

export type CreateProcessTemplateInput = z.infer<typeof CreateProcessTemplateInputSchema>;

/** The organization bootstrap and lazy backfill share one ordered catalog. */
export const BUILT_IN_DEFAULT_PROCESS_TEMPLATES: readonly CreateProcessTemplateInput[] = [
  ...STANDARD_PROCESS_TEMPLATES,
  {
    ...STANDARD_PROCESS_TEMPLATES.find((t) => t.templateKey === 'three-layer-feature')!,
    templateKey: 'spec-first-dual-agent',
    name: '自举研发（双执行器）',
    description: '先合入规格 PR，再编码、独立评审和原分支续修。',
    frontPhaseDefinition: {
      ...STANDARD_PROCESS_TEMPLATES.find((t) => t.templateKey === 'three-layer-feature')!.frontPhaseDefinition,
      specFirst: true,
      stepExecutors: {
        spec_draft: { executor: 'agy' },
        code_execute: { executor: 'codex' },
        ai_review: { executor: 'agy' },
        ci_repair: { executor: 'codex' },
      },
    },
  },
];

export const SPEC_TEMPLATE_LAYERS = ['requirements', 'design', 'tasks'] as const;
export type SpecTemplateLayer = (typeof SPEC_TEMPLATE_LAYERS)[number];

/** Required headings relied on by `fasrun spec validate`; custom templates may only ADD sections, never remove these (R-knowledge-001.S1). */
export const REQUIRED_SPEC_TEMPLATE_SECTIONS: Readonly<Record<SpecTemplateLayer, readonly string[]>> = {
  requirements: ['目标', '范围', '用户场景', '成功标准', '待澄清'],
  design: ['背景与约束', '方案', '接口与数据的变化', '影响范围', '风险与回退', '项目长期约束检查'],
  tasks: ['任务'],
};

/** Required identifier patterns that must not be removed or altered by custom spec templates. */
export const REQUIRED_SPEC_ID_RULES: Readonly<Record<SpecTemplateLayer, readonly string[]>> = {
  requirements: ['US-', 'R-'],
  design: ['D-', 'R-'],
  tasks: ['T001'],
};

export interface SpecTemplateValidationResult {
  readonly valid: boolean;
  readonly missingSections: readonly string[];
  readonly missingIdRules: readonly string[];
}

/**
 * Validates that a customized spec template strictly preserves every required heading and ID numbering rule
 * depended on by `fasrun spec validate` (additive-only customization, R-knowledge-001.S1, TC-SPC-002).
 */
export function validateSpecTemplateAdditiveOnly(input: {
  readonly layer: SpecTemplateLayer;
  readonly sections: readonly string[];
  readonly bodyMarkdown: string;
}): SpecTemplateValidationResult {
  const requiredSections = REQUIRED_SPEC_TEMPLATE_SECTIONS[input.layer];
  const headingMatches = [...input.bodyMarkdown.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => (m[1] ?? '').trim());

  const missingSections: string[] = [];
  for (const req of requiredSections) {
    const inSections = input.sections.some((s) => s.trim() === req || s.trim().includes(req));
    const inBody = headingMatches.some((h) => h === req || h.includes(req));
    if (!inSections || !inBody) {
      missingSections.push(req);
    }
  }

  const missingIdRules: string[] = [];
  for (const rule of REQUIRED_SPEC_ID_RULES[input.layer]) {
    if (!input.bodyMarkdown.includes(rule)) {
      missingIdRules.push(rule);
    }
  }

  return {
    valid: missingSections.length === 0 && missingIdRules.length === 0,
    missingSections,
    missingIdRules,
  };
}

export interface SpecTemplateRecord {
  readonly id: string;
  readonly orgId: string;
  readonly layer: SpecTemplateLayer;
  readonly templateVersion: number;
  readonly name: string;
  readonly sections: readonly string[];
  readonly bodyMarkdown: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const CreateSpecTemplateInputSchema = z
  .object({
    expectedVersion: z.number().int().nonnegative().optional(),
    layer: z.enum(SPEC_TEMPLATE_LAYERS),
    name: z.string().trim().min(1).max(120),
    sections: z.array(z.string().trim().min(1).max(120)).min(1),
    bodyMarkdown: z.string().min(1).max(40_000),
  })
  .strict();

export type CreateSpecTemplateInput = z.infer<typeof CreateSpecTemplateInputSchema>;

export interface OrgGuidelineRecord {
  readonly id: string;
  readonly orgId: string;
  readonly slug: string;
  readonly title: string;
  readonly category: string;
  readonly contentMarkdown: string;
  readonly teamId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const UpsertOrgGuidelineInputSchema = z
  .object({
    expectedVersion: z.number().int().nonnegative().optional(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9._-]+$/),
    title: z.string().trim().min(1).max(160),
    category: z.string().trim().min(1).max(80).default('engineering'),
    contentMarkdown: z.string().min(1).max(40_000),
    teamId: z.string().trim().min(1).nullable().optional(),
  })
  .strict();

export type UpsertOrgGuidelineInput = z.infer<typeof UpsertOrgGuidelineInputSchema>;

export interface FasfileCacheRecord {
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly rawContent: string;
  readonly parsedSummary: Readonly<Record<string, unknown>>;
  readonly sourceUrl: string;
  readonly prReviewUrl: string | null;
  readonly syncedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const SyncFasfileCacheInputSchema = z
  .object({
    repo: z.string().trim().min(1).max(256),
    branch: z.string().trim().min(1).max(120).default('main'),
    commitSha: z.string().trim().min(7).max(64),
    rawContent: z.string().min(1).max(100_000),
    sourceUrl: z.string().url(),
    prReviewUrl: z.string().url().nullable().optional(),
  })
  .strict();

export type SyncFasfileCacheInput = z.infer<typeof SyncFasfileCacheInputSchema>;

export interface RepoSettingRecord {
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly teamId: string | null;
  readonly defaultProcessTemplateId: string | null;
  readonly defaultEnvTemplateId: string | null;
  readonly autonomyLevel: KnowledgeAutonomyLevel;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const UpsertRepoSettingInputSchema = z
  .object({
    repo: z.string().trim().min(1).max(256),
    teamId: z.string().trim().min(1).nullable().optional(),
    defaultProcessTemplateId: z.string().trim().min(1).nullable().optional(),
    defaultEnvTemplateId: z.string().trim().min(1).nullable().optional(),
    autonomyLevel: z.enum(KNOWLEDGE_AUTONOMY_LEVELS),
  })
  .strict();

export type UpsertRepoSettingInput = z.infer<typeof UpsertRepoSettingInputSchema>;
