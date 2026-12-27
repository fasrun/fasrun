import { z } from 'zod';
import type { CreateProcessTemplateInput, KnowledgeWorkType, ProcessSpecLevel } from './index.js';

export const PROCESS_RULES = {
  small: '规模 = 小改动',
  standard: '规模 = 标准',
  singleRepo: '涉及仓库数 = 1',
  multipleRepos: '涉及仓库数 ≥ 2',
  threeDays: '预计 ≥ 3 天',
  missingExpected: '缺少期望行为',
  missingReproduction: '缺少复现步骤',
  scan: '来源 = 代码扫描告警',
  highSeverity: '级别 ∈ 高、严重',
  bot: '发送方是 bot',
  bug: '工单类型 = 缺陷',
  feature: '工单类型 = 需求',
  maintenance: '工单类型 = 维护',
  exploration: '工单类型 = 技术调研',
} as const;
export const PROCESS_GROUPS = { all: '全部满足', any: '任一满足', none: '均不满足' } as const;
export const ProcessConditionsSchema = z
  .array(
    z
      .object({
        type: z.enum(['all', 'any', 'none']),
        rules: z
          .array(z.enum(Object.keys(PROCESS_RULES) as [keyof typeof PROCESS_RULES, ...(keyof typeof PROCESS_RULES)[]]))
          .min(1)
          .max(14)
          .refine((list) => new Set(list).size === list.length),
      })
      .strict(),
  )
  .min(1)
  .max(8);
export type ProcessCondition = z.infer<typeof ProcessConditionsSchema>[number];
export function processConditions(definition?: Readonly<Record<string, unknown>>): ProcessCondition[] {
  const result = ProcessConditionsSchema.safeParse(definition?.['conditions']);
  return result.success ? result.data : [];
}

export const PROCESS_STEPS = {
  'system.receive': '接收',
  'system.receive_alert': '接收告警',
  'system.check_spec': '规格自检',
  'system.spec_pr': '规格 PR',
  'system.three_layer_pr': '三层规格 PR',
  'system.check_license_scan': '许可与扫描校验',
  'agent.draft_summary': '起草变更摘要',
  'agent.triage': '澄清分级',
  'agent.draft_spec': '起草规格',
  'agent.breakdown': '需求拆解',
  'agent.architecture': '架构设计',
  'agent.diagnose': '缺失项诊断',
  'agent.clarify': '发起结构化澄清',
  'agent.cve_impact': 'CVE 影响分析',
  'agent.upgrade_plan': '生成升级方案',
  'human.confirm': '等待确认',
  'human.joint_review': '联合评审',
  'human.provide_info': '等待补充',
  'human.security_review': '安全复核',
} as const;

function builtin(input: {
  key: string;
  name: string;
  dualAgent?: boolean;
  role: string;
  description: string;
  work: KnowledgeWorkType[];
  level: ProcessSpecLevel;
  conditions: ProcessCondition[];
  steps: (keyof typeof PROCESS_STEPS)[];
  hours: number;
}): CreateProcessTemplateInput {
  return {
    templateKey: input.key,
    name: input.name,
    description: input.description,
    applicableWorkTypes: input.work,
    frontPhaseDefinition: {
      maintainerRole: input.role,
      ...(input.dualAgent
        ? {
            specFirst: true,
            stepExecutors: {
              spec_draft: { executor: 'agy' },
              code_execute: { executor: 'codex' },
              ai_review: { executor: 'agy' },
              ci_repair: { executor: 'codex' },
            },
          }
        : {}),
      conditions: input.conditions,
      steps: input.steps,
      specLevels: { allowed: [input.level], defaultLevel: input.level },
    },
    gateTimeoutHours: input.hours,
    maxReplans: 2,
  };
}

export const STANDARD_PROCESS_TEMPLATES = [
  builtin({
    key: 'small-change',
    name: '小改动',
    role: '团队负责人',
    description: '单仓库的小范围变更，起草变更摘要并完成规格自检后等待确认。',
    work: ['feature', 'bug', 'maintenance'],
    level: 'small',
    hours: 12,
    conditions: [{ type: 'all', rules: ['small', 'singleRepo'] }],
    steps: ['system.receive', 'agent.draft_summary', 'system.check_spec', 'human.confirm'],
  }),
  builtin({
    key: 'standard-bugfix',
    name: '缺陷修复（标准）',
    role: '团队负责人',
    description: '标准规模缺陷经过澄清分级、规格起草和自检后提交评审。',
    work: ['bug'],
    level: 'standard',
    hours: 24,
    conditions: [{ type: 'all', rules: ['bug', 'standard'] }],
    steps: [
      'system.receive',
      'agent.triage',
      'agent.draft_spec',
      'system.check_spec',
      'system.spec_pr',
      'human.confirm',
    ],
  }),
  builtin({
    key: 'three-layer-feature',
    name: '新功能（三层规格）',
    role: '架构负责人',
    description: '标准规模、跨仓库或预计至少三天的新需求，按需求、设计和任务三层规格联合评审。',
    work: ['feature'],
    level: 'standard',
    hours: 24,
    conditions: [
      { type: 'all', rules: ['feature'] },
      { type: 'any', rules: ['standard', 'multipleRepos', 'threeDays'] },
    ],
    steps: [
      'system.receive',
      'agent.breakdown',
      'agent.architecture',
      'system.check_spec',
      'system.three_layer_pr',
      'human.joint_review',
    ],
  }),
  builtin({
    key: 'clarify-first',
    name: '先澄清',
    role: '团队负责人',
    description: '缺少期望行为或复现步骤时，先诊断缺失项并等待提出人补充。',
    work: ['feature', 'bug', 'maintenance', 'exploration'],
    level: 'clarify',
    hours: 8,
    conditions: [{ type: 'any', rules: ['missingExpected', 'missingReproduction'] }],
    steps: ['system.receive', 'agent.diagnose', 'agent.clarify', 'human.provide_info'],
  }),
  builtin({
    key: 'dependency-security-fix',
    name: '依赖安全修复',
    role: '安全接口人',
    description: '针对高危和严重依赖告警分析影响、生成升级方案，校验许可并进行安全复核。',
    work: ['maintenance', 'bug'],
    level: 'standard',
    hours: 8,
    conditions: [
      { type: 'all', rules: ['scan', 'highSeverity'] },
      { type: 'none', rules: ['bot'] },
    ],
    steps: [
      'system.receive_alert',
      'agent.cve_impact',
      'agent.upgrade_plan',
      'system.check_license_scan',
      'human.security_review',
    ],
  }),
  builtin({
    key: 'spec-first-dual-agent',
    name: '自举研发（双执行器）',
    role: '团队负责人',
    description: '由 agy 起草规格与独立评审，规格合入后由 Codex 编码和原分支续修。',
    work: ['feature', 'bug', 'maintenance'],
    level: 'standard',
    hours: 24,
    conditions: [],
    dualAgent: true,
    steps: ['system.receive', 'agent.draft_spec', 'system.check_spec', 'system.spec_pr', 'human.confirm'],
  }),
];
