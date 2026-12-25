import { processConditions, PROCESS_RULES } from './process-catalog.js';
import type { KnowledgeWorkType, ProcessTemplateRecord } from './index.js';

type Rule = keyof typeof PROCESS_RULES;
export interface WorkflowMatchContext {
  workType: KnowledgeWorkType;
  specLevel?: string;
  source?: string;
  repoCount?: number;
  estimatedDays?: number;
  severity?: string;
  isBot?: boolean;
  missingExpected?: boolean;
  missingReproduction?: boolean;
  repoFallbackWorkflowId?: string | null;
  orgFallbackWorkflowKey?: string;
}

// Accept both persisted templates and the minimal, public work-creation catalog.
export interface WorkflowTemplate {
  id?: string;
  name: string;
  templateKey?: string;
  isBuiltinDefault?: boolean;
  applicableWorkTypes?: readonly KnowledgeWorkType[];
  frontPhaseDefinition?: Readonly<Record<string, unknown>>;
  conditions?: readonly { type: string; rules: readonly string[] }[];
}
export interface WorkflowMatchResult<T extends WorkflowTemplate = ProcessTemplateRecord> {
  matched: T | null;
  reason: string;
  matchedRules: Rule[];
  fallbackUsed: boolean;
  candidates: T[];
}

export function matchWorkflowTemplate<T extends WorkflowTemplate>(
  templates: readonly T[],
  ctx: WorkflowMatchContext,
): WorkflowMatchResult<T> {
  const repos = ctx.repoCount ?? 1;
  const facts: Record<Rule, boolean> = {
    feature: ctx.workType === 'feature',
    bug: ctx.workType === 'bug',
    maintenance: ctx.workType === 'maintenance',
    exploration: ctx.workType === 'exploration',
    small: ctx.specLevel === 'small',
    standard: ctx.specLevel === 'standard' || ctx.specLevel === 'full',
    singleRepo: repos === 1,
    multipleRepos: repos >= 2,
    threeDays: (ctx.estimatedDays ?? 0) >= 3,
    missingExpected: ctx.missingExpected ?? ctx.specLevel === 'clarify',
    missingReproduction: !!ctx.missingReproduction,
    scan: ['scan', 'code_scan', 'security_scan', 'code_scanning_alert'].includes(ctx.source ?? ''),
    highSeverity: ['high', 'critical', '高', '严重'].includes(ctx.severity?.toLowerCase() ?? ''),
    bot: !!ctx.isBot,
  };
  const applicable = templates.filter(
    (t) => !t.applicableWorkTypes?.length || t.applicableWorkTypes.includes(ctx.workType),
  );
  const matches = applicable
    .flatMap((template) => {
      const groups = processConditions(
        template.conditions ? { conditions: template.conditions } : template.frontPhaseDefinition,
      );
      const hits = new Set<Rule>();
      for (const { type, rules } of groups) {
        const positive = rules.filter((rule) => facts[rule]);
        if (type === 'all' ? positive.length !== rules.length : type === 'any' ? !positive.length : positive.length > 0)
          return [];
        for (const rule of type === 'none' ? rules : positive) hits.add(rule);
      }
      return [{ template, rules: [...hits], groups }];
    })
    .sort(
      (a, b) =>
        b.rules.length - a.rules.length ||
        Number(!!a.template.isBuiltinDefault) - Number(!!b.template.isBuiltinDefault),
    );
  const candidates = matches.map((m) => m.template);
  const best = matches[0];
  if (best?.rules.length) {
    const excluded = best.groups.flatMap((g) => (g.type === 'none' ? g.rules : []));
    return {
      matched: best.template,
      matchedRules: best.rules,
      fallbackUsed: false,
      candidates,
      reason: best.rules.map((rule) => (excluded.includes(rule) ? '排除：' : '') + PROCESS_RULES[rule]).join(' · '),
    };
  }
  const repo = ctx.repoFallbackWorkflowId && templates.find((t) => t.id === ctx.repoFallbackWorkflowId);
  const org = ctx.orgFallbackWorkflowKey && templates.find((t) => t.templateKey === ctx.orgFallbackWorkflowKey);
  // A published revision of a standard key remains the organization's current version.
  const defaultKey = {
    bug: 'standard-bugfix',
    feature: 'three-layer-feature',
    maintenance: 'small-change',
    exploration: 'clarify-first',
  }[ctx.workType];
  const standard = applicable.find((template) => template.templateKey === defaultKey);
  const matched =
    repo ||
    org ||
    standard ||
    applicable.find((t) => t.isBuiltinDefault) ||
    templates.find((t) => t.templateKey === 'three-layer-feature') ||
    best?.template ||
    null;
  return {
    matched,
    reason: repo ? '未命中条件，使用仓库兜底工作流' : matched ? '未命中条件，使用组织兜底工作流' : '暂无可用工作流',
    fallbackUsed: true,
    matchedRules: [],
    candidates: matched ? [matched, ...candidates.filter((t) => t !== matched)] : candidates,
  };
}

const stages = { spec_draft: '规格', code_execute: '编码', ai_review: '评审', ci_repair: '续修' } as const;
export function workflowStages(value: unknown) {
  const mapping = value as
    Record<string, { executor?: string; modelId?: string; modelPolicy?: string; reasoningEffort?: string }> | undefined;
  const names: Record<string, string> = { agy: 'AGY', codex: 'Codex', 'claude-code': 'Claude Code', auto: '自动选择' };
  const levels: Record<string, string> = { low: '低', medium: '中', high: '高', xhigh: '极高' };
  return Object.entries(stages).map(([role, label]) => {
    const stage = mapping?.[role];
    return {
      label,
      configured: !!stage,
      executor: names[stage?.executor ?? ''] ?? '沿用默认策略',
      model: stage?.modelId ?? (stage?.modelPolicy === 'cli_default' ? '本机 CLI 默认' : '自动'),
      effort: levels[stage?.reasoningEffort ?? ''] ?? '默认',
    };
  });
}
export function workflowSummary(value: unknown, separator = ' · ') {
  return (
    workflowStages(value)
      .filter((s) => s.configured)
      .map((s) => s.label + ' ' + s.executor)
      .join(separator) || '沿用默认策略'
  );
}
