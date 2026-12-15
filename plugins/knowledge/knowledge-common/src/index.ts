// Shared contracts for knowledge governance: org guidelines, versioned process & spec templates, read-only Fasfile cache, and repo settings (SF-8 T006, D-6, R-knowledge-001, TC-SPC-002).
import { z } from 'zod';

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

export const CreateProcessTemplateInputSchema = z
  .object({
    templateKey: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9._-]+$/),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    applicableWorkTypes: z.array(z.enum(KNOWLEDGE_WORK_TYPES)).min(1),
    frontPhaseDefinition: z.record(z.string(), z.unknown()).default({}),
    gateTimeoutHours: z.number().int().min(1).max(720).default(24),
    maxReplans: z.number().int().min(0).max(10).default(2),
  })
  .strict();

export type CreateProcessTemplateInput = z.infer<typeof CreateProcessTemplateInputSchema>;

/** Built-in 2.17 default process templates seeded for every organization. */
export const BUILT_IN_DEFAULT_PROCESS_TEMPLATES: readonly CreateProcessTemplateInput[] = [
  {
    templateKey: 'std-feature-flow',
    name: '标准功能交付流程（2.17 默认）',
    description: '适用于需求、设计、任务三层规格评审与代码实施验证的完整功能交付流程',
    applicableWorkTypes: ['feature'],
    frontPhaseDefinition: {
      steps: [
        'spec.draft_requirements',
        'human.approve_requirements',
        'spec.draft_design',
        'human.approve_design',
        'spec.draft_tasks',
      ],
    },
    gateTimeoutHours: 24,
    maxReplans: 2,
  },
  {
    templateKey: 'fast-bugfix-flow',
    name: '缺陷快速修复流程（2.17 默认）',
    description: '适用于缺陷复现、定位、补齐回归测试与验证关闭的精简流程',
    applicableWorkTypes: ['bug', 'maintenance'],
    frontPhaseDefinition: {
      steps: ['spec.reproduce_bug', 'spec.draft_tasks'],
    },
    gateTimeoutHours: 12,
    maxReplans: 2,
  },
] as const;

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
  const declaredNormalized = new Set([...input.sections, ...headingMatches].map((s) => s.replace(/^#+\s*/, '').trim()));

  const missingSections: string[] = [];
  for (const req of requiredSections) {
    const inSections = input.sections.some((s) => s.trim() === req || s.trim().includes(req));
    const inBody = headingMatches.some((h) => h === req || h.includes(req)) || declaredNormalized.has(req);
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
