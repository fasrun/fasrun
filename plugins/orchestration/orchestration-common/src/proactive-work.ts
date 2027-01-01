import { QuietHoursSchema, type QuietHours } from '@fasrun/contracts-core';
// Shared contracts for proactive work rules, three-tier reception mode (off/observe/auto),
// and observation triage closure (SF-9 T003, D-3, R-orchestration-011, TC-ORCHESTRATION-011).
import { z } from 'zod';
import { WORK_TYPES, type WorkRecord } from './work.js';

export const TEAM_ALL_PROJECTS_ID = '*';

const chatId = z.string().regex(/^oc_[A-Za-z0-9_-]{4,128}$/);
const teamId = z.string().min(1).max(128);
export const ProactiveFeishuGroupSchema = z.strictObject({
  chatId,
  teamId,
  chatName: z.string().trim().max(120).optional(),
  repo: z.string().trim().min(1).max(256),
  enabled: z.boolean(),
});
export type ProactiveFeishuGroup = z.infer<typeof ProactiveFeishuGroupSchema>;
export const UpdateFeishuGroupSchema = z.union([
  ProactiveFeishuGroupSchema,
  z.strictObject({ chatId, teamId, remove: z.literal(true) }),
]);
export type UpdateFeishuGroup = z.infer<typeof UpdateFeishuGroupSchema>;
export const FeishuGroupSignalSchema = z.strictObject({
  orgId: z.string().min(1).max(128),
  integrationId: z.string().min(1).max(128),
  chatId,
  eventId: z.string().min(1).max(200),
  messageId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  senderOpenId: z.string().min(1).max(128),
  text: z.string(),
  mentions: z.array(z.string()),
  mentionedBot: z.literal(false),
  occurredAt: z.string(),
});

export type ProactiveSource = 'github' | 'jira' | 'feishu' | 'alert';
export interface ProactiveSourceDetail {
  groups?: ProactiveFeishuGroup[];
  appConnected?: boolean;
  ready: boolean;
  reason?: string;
  webhookUrls?: { name: string; repo?: string; url: string }[];
  hasWebhookSecret?: boolean;
}
export interface ProactiveSources {
  github: boolean;
  jira: boolean;
  alert?: boolean;
  feishu?: boolean;
  details?: Partial<Record<ProactiveSource, ProactiveSourceDetail>>;
}

export const BUILTIN_SCHEDULE_RULE_TEMPLATES = [
  { name: '每周依赖漏洞与安全巡检', cronExpr: '0 9 * * 1', templateKey: 'dependency-security-fix' },
  { name: '主干构建健康度日报', cronExpr: '30 8 * * 1-5', templateKey: 'standard-bugfix' },
  { name: '过期特性开关与技术债月度清理', cronExpr: '0 10 1 * *', templateKey: 'small-change' },
] as const;

export const PROACTIVE_MODES = ['off', 'observe', 'auto'] as const;
export type ProactiveMode = (typeof PROACTIVE_MODES)[number];

export const PROACTIVE_MODE_RANK: Readonly<Record<ProactiveMode, number>> = {
  off: 0,
  observe: 1,
  auto: 2,
};

export const PROACTIVE_SCOPE_TYPES = ['organization', 'team'] as const;
export type ProactiveScopeType = (typeof PROACTIVE_SCOPE_TYPES)[number];

export const PROACTIVE_OBSERVATION_STATUSES = ['pending', 'converted', 'ignored'] as const;
export type ProactiveObservationStatus = (typeof PROACTIVE_OBSERVATION_STATUSES)[number];

export const PROACTIVE_CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;
export type ProactiveConfidence = (typeof PROACTIVE_CONFIDENCE_LEVELS)[number];

export const UpsertProactivePolicyInputSchema = z
  .object({
    scopeType: z.enum(PROACTIVE_SCOPE_TYPES),
    scopeRefId: z.string().min(1).max(128),
    mode: z.enum(PROACTIVE_MODES),
    highConfidenceOnly: z.boolean().optional(),
    quietHours: QuietHoursSchema.optional(),
    maxAutoTriggersPerHour: z.number().int().min(1).max(500).nullable().optional(),
    orgAdminConfirmed: z.boolean().optional(),
    confirmReason: z.string().max(500).optional(),
  })
  .strict();

export type UpsertProactivePolicyPayload = z.infer<typeof UpsertProactivePolicyInputSchema>;

export const PROACTIVE_DEGRADED_REASONS = {
  feishu_observe_only: '飞书群事件仅限观察，需人工转为工作',
  active_duplicate: '发现疑似重复的进行中工作，需人工确认',
  below_confidence_threshold: '事件置信度低于自动放行门槛',
  cooldown_deduped: '相同事件指纹仍在冷却期',
  daily_limit_reached: '规则近 24 小时自动建单已达上限',
  org_quiet_hours: '组织静默时段，仅记录观察线索',
  org_hourly_limit_reached: '组织近一小时自动接收已达上限',
  budget_blocked: '团队 API 预算已达硬上限',
  pending_limit_reached: '团队待决定数量已达上限',
  pre_auth_invalid: '预授权已失效，请重新检查规则授权',
  repository_mismatch: '仓库与团队或项目不匹配',
};

export const CONDITION_OPERATORS = [
  'eq',
  'neq',
  'in',
  'not_in',
  'contains',
  'not_contains',
  'gte',
  'lte',
  'exists',
] as const;
const field = z.string().trim().min(1).max(100);
const conditionText = z.string().trim().min(1).max(500);
const scalar = z.union([conditionText, z.number().finite(), z.boolean()]);
const clause = z
  .object({
    field,
    operator: z.enum(CONDITION_OPERATORS),
    value: z.union([scalar, z.array(scalar).min(1).max(50)]).optional(),
  })
  .strict()
  .refine(
    (c) =>
      c.operator === 'exists' ||
      (c.value !== undefined && (['in', 'not_in'].includes(c.operator) || !Array.isArray(c.value))),
    '请填写匹配值，只有集合操作符支持数组',
  );
const clauses = z.array(clause).max(32).default([]);
export const ConditionGroupSchema = z
  .object({ must: clauses, should: clauses, mustNot: clauses })
  .strict()
  .refine((g) => g.must.length + g.should.length + g.mustNot.length <= 32, '条件总数不能超过 32');
export type ProactiveConditionGroup = z.infer<typeof ConditionGroupSchema>;
export type ConditionClause = ProactiveConditionGroup['must'][number];
const guardFields = {
  conditionGroup: ConditionGroupSchema.nullable().optional(),
  autoMinConfidence: z.enum(['high', 'medium']).optional(),
  cooldownMinutes: z.number().int().min(0).max(43200).optional(),
  dailyLimit: z.number().int().min(1).max(500).optional(),
};
export const ProactiveRuleRunStepSchema = z.strictObject({
  kind: z.enum([
    'policy_mode',
    'rule_match',
    'dedupe_cooldown',
    'pending_capacity',
    'repo_binding',
    'pre_authorization',
    'confidence_budget_guard',
    'action',
  ]),
  label: z.string(),
  outcome: z.enum(['passed', 'blocked', 'skipped', 'degraded', 'executed']),
  summary: z.string(),
  durationMs: z.number().int().nonnegative(),
});
export type ProactiveRuleRunStep = z.infer<typeof ProactiveRuleRunStepSchema>;
export const ProactiveRunDecisionSchema = z.enum([
  'converted',
  'observed',
  'paused_by_pending_limit',
  'ignored_unmatched',
  'ignored_disabled',
]);
export const ProactiveRuleRunSchema = z.strictObject({
  id: z.string(),
  orgId: z.string(),
  teamId: z.string(),
  ruleId: z.string().nullable(),
  ruleName: z.string().nullable(),
  observationId: z.string().nullable(),
  workId: z.string().nullable(),
  sourceSystem: z.string(),
  externalEventId: z.string(),
  repo: z.string(),
  title: z.string(),
  effectiveMode: z.enum(['off', 'observe', 'auto']),
  decision: ProactiveRunDecisionSchema,
  degradedReason: z.string().nullable(),
  steps: z.array(ProactiveRuleRunStepSchema),
  durationMs: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type ProactiveRuleRun = z.infer<typeof ProactiveRuleRunSchema>;
export interface ProactiveReplay {
  ruleRunId: string;
  ruleId: string;
  originalDecision: ProactiveRuleRun['decision'];
  replayedDecision: ProactiveRuleRun['decision'];
  changed: boolean;
  originalSteps: ProactiveRuleRunStep[];
  replayedSteps: ProactiveRuleRunStep[];
  replayedAt: string;
}
export type ProactiveRunFilter = {
  id?: string;
  teamId?: string | undefined;
  ruleId?: string | undefined;
  decision?: ProactiveRuleRun['decision'] | undefined;
  limit?: number | undefined;
};
export type ProactiveDryRun = {
  sampleCount: number;
  matchCount: number;
  autoCount: number;
  observationCount: number;
  dedupedCount: number;
  details: {
    title: string;
    repo: string;
    at: string;
    decision: 'auto' | 'observe' | 'deduped' | 'unmatched';
    steps: ProactiveRuleRunStep[];
    failedClauses: string[];
    predictedDecision: ProactiveRuleRun['decision'];
    reason: string | null;
  }[];
};
export const CreateProactiveRuleInputSchema = z
  .object({
    teamId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    sourceSystem: z.string().min(1).max(80),
    ...guardFields,
    repoPattern: z.string().min(1).max(256).default('*'),
    matchLabels: z.array(z.string().min(1).max(100)).default([]),
    matchFields: z.record(z.string().min(1), z.string().min(1)).default({}),
    processTemplateId: z.string().min(1).max(128).optional(),
    priority: z.number().int().min(0).max(1000).default(100),
    enabled: z.boolean().default(true),
  })
  .strict();

export type CreateProactiveRulePayload = z.infer<typeof CreateProactiveRuleInputSchema>;

// The GitHub adapter accepts only default-branch failures without a linked PR.
function preset(
  key: string,
  name: string,
  sourceSystem: string,
  priority: number,
  must: ConditionClause[],
  mustNot: ConditionClause[] = [],
) {
  return {
    key,
    autoSeed: sourceSystem !== 'jira',
    rule: CreateProactiveRuleInputSchema.omit({ teamId: true }).parse({
      name,
      sourceSystem,
      priority,
      projectId: TEAM_ALL_PROJECTS_ID,
      enabled: sourceSystem !== 'feishu_group',
      conditionGroup: { must, mustNot },
    }),
  };
}
export const BUILTIN_PROACTIVE_RULE_PRESETS = [
  preset(
    'github-security',
    'GitHub 高危安全告警',
    'github',
    90,
    [
      { field: 'eventType', operator: 'in', value: ['dependabot_alert', 'code_scanning_alert'] },
      { field: 'severity', operator: 'in', value: ['critical', 'high', 'error'] },
    ],
    [{ field: 'state', operator: 'in', value: ['fixed', 'dismissed', 'closed'] }],
  ),
  preset('github-ci', 'GitHub 主干构建失败', 'github', 80, [
    { field: 'eventType', operator: 'in', value: ['workflow_run', 'check_run'] },
    { field: 'branch', operator: 'exists' },
    { field: 'conclusion', operator: 'in', value: ['failure', 'timed_out', 'startup_failure'] },
  ]),
  preset(
    'github-agent-ok',
    'GitHub 标记 agent-ok 的工单',
    'github',
    70,
    [
      { field: 'eventType', operator: 'eq', value: 'issues' },
      { field: 'state', operator: 'eq', value: 'open' },
      { field: 'labels', operator: 'contains', value: 'agent-ok' },
    ],
    [{ field: 'senderType', operator: 'in', value: ['Bot', 'bot'] }],
  ),
  preset('production-alert', '生产环境高优先级告警', 'alert', 60, [
    { field: 'severity', operator: 'in', value: ['critical', 'high', 'error', 'fatal', 'highest'] },
  ]),
  preset('feishu-group', '飞书群消息线索', 'feishu_group', 50, []),
  preset(
    'jira-agent-ok',
    'Jira 标记 agent-ok 的工单',
    'jira',
    40,
    [{ field: 'labels', operator: 'contains', value: 'agent-ok' }],
    [{ field: 'state', operator: 'in', value: ['closed', 'done'] }],
  ),
] as const;

export const UpdateProactiveRuleInputSchema = z
  .object({
    projectId: z.string().min(1).max(128).optional(),
    name: z.string().min(1).max(200).optional(),
    ...guardFields,
    repoPattern: z.string().min(1).max(256).optional(),
    matchLabels: z.array(z.string().min(1).max(100)).optional(),
    matchFields: z.record(z.string().min(1), z.string().min(1)).optional(),
    processTemplateId: z.string().min(1).max(128).nullable().optional(),
    priority: z.number().int().min(0).max(1000).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export type UpdateProactiveRulePayload = z.infer<typeof UpdateProactiveRuleInputSchema>;

export const EvaluateProactiveEventInputSchema = z
  .object({
    teamId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128).optional(),
    sourceSystem: z.string().min(1).max(80),
    externalEventId: z.string().min(1).max(200),
    repo: z.string().min(1).max(256),
    title: z.string().min(1).max(500),
    bodyText: z.string().max(16000).optional(),
    labels: z.array(z.string()).default([]),
    fingerprint: z.string().trim().min(1).max(512).optional(),
    fields: z.record(z.string(), z.string()).default({}),
    confidence: z.enum(PROACTIVE_CONFIDENCE_LEVELS).default('medium'),
    simulate: z.boolean().optional(),
  })
  .strict();

export type EvaluateProactiveEventPayload = z.infer<typeof EvaluateProactiveEventInputSchema> & {
  /** Trusted internal callers only. Never accepted by the strict HTTP schema. */
  readonly explicitRequesterId?: string;
};

export const ConvertProactiveObservationInputSchema = z
  .object({
    workType: z.enum(WORK_TYPES).default('feature'),
    processTemplateId: z.string().min(1).max(128).optional(),
    note: z.string().max(500).optional(),
  })
  .strict();

export type ConvertProactiveObservationPayload = z.infer<typeof ConvertProactiveObservationInputSchema>;

export const IgnoreProactiveObservationInputSchema = z
  .object({
    reason: z.string().trim().min(1).max(500),
    appendExclusion: z
      .object({ field, operator: z.enum(['eq', 'in', 'contains']), value: conditionText })
      .strict()
      .optional(),
  })
  .strict();

export type IgnoreProactiveObservationPayload = z.infer<typeof IgnoreProactiveObservationInputSchema>;

export interface ProactivePolicyRecord {
  readonly quietHours?: QuietHours;
  readonly maxAutoTriggersPerHour?: number;
  readonly id: string;
  readonly orgId: string;
  readonly scopeType: ProactiveScopeType;
  readonly scopeRefId: string;
  readonly mode: ProactiveMode;
  readonly highConfidenceOnly?: boolean;
  readonly orgAdminConfirmedBy: string | null;
  readonly orgAdminConfirmedAt: string | null;
  readonly auditRequestId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ProactiveRuleRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly name: string;
  readonly sourceSystem: string;
  readonly repoPattern: string;
  readonly conditionGroup?: ProactiveConditionGroup | null | undefined;
  readonly autoMinConfidence?: 'high' | 'medium';
  readonly cooldownMinutes?: number;
  readonly dailyLimit?: number;
  readonly matchLabels: readonly string[];
  readonly matchFields: Readonly<Record<string, string>>;
  readonly processTemplateId: string | null;
  readonly priority: number;
  readonly enabled: boolean;
  readonly preAuthorizedBy: string;
  readonly preAuthorizationRecordId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ProactiveTriageDiagnosis {
  confidence: ProactiveConfidence;
  summary: string;
  evidence: string[];
  duplicateCandidates: { workId: string; workKey: string; title: string; status: string }[];
  estimatedCostUsd: number;
  readOnly?: true;
  codeModified?: false;
}
export interface ProactiveCalibrationSummary {
  observingDays: number;
  windowDays: 7;
  totalMatched: number;
  pendingCount: number;
  convertedCount: number;
  ignoredCount: number;
  adoptionRate: number | null;
  ignoreReasonBreakdown: Record<string, number>;
  estimatedWeeklyCostUsd: number;
  readyForAuto: boolean;
  recommendation: string;
}

export interface ProactiveObservationRecord {
  readonly fingerprint?: string | null;
  readonly degradedReason?: string | null;
  readonly observationCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly ruleId: string;
  readonly ruleName: string;
  readonly sourceSystem: string;
  readonly externalEventId: string;
  readonly repo: string;
  readonly title: string;
  readonly predictedProcessTemplateId: string | null;
  readonly confidence: ProactiveConfidence;
  readonly status: ProactiveObservationStatus;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly decisionReason: string | null;
  readonly convertedWorkKey?: string;
  readonly convertedWorkId: string | null;
  readonly payload: Readonly<Record<string, unknown>> & { readonly triage?: ProactiveTriageDiagnosis };
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export function proactiveMetrics(items: readonly ProactiveObservationRecord[], now = Date.now()) {
  const recent = items.filter((o) => Date.parse(o.createdAt) >= now - 7 * 86400000);
  const converted = recent.filter((o) => o.status === 'converted');
  const manual = converted.filter((o) => o.decidedBy !== 'system:proactive').length;
  const ignored = recent.filter((o) => o.status === 'ignored').length;
  const ruleHits: Record<string, number> = {};
  for (const o of recent) ruleHits[o.ruleId] = (ruleHits[o.ruleId] ?? 0) + 1;
  return {
    hits: recent.length,
    pending: items.filter((o) => o.status === 'pending').length,
    converted: converted.length,
    manual,
    ignored,
    adoptionRate: manual + ignored ? Math.round((100 * manual) / (manual + ignored)) : null,
    ruleHits,
  };
}
export interface ProactiveOrganizationSummary {
  readonly quietHours?: QuietHours;
  readonly maxAutoTriggersPerHour?: number;
  ceiling: ProactiveMode;
  confirmedBy: string | null;
  confirmedAt: string | null;
  teams: (ReturnType<typeof proactiveMetrics> & {
    teamId: string;
    name: string;
    mode: ProactiveMode;
    effectiveMode: ProactiveMode;
    calibration: ProactiveCalibrationSummary;
    enabledRules: number;
    pendingCount: number;
    maxPendingDecisions: number;
  })[];
}

export type ProactiveEventEvaluationResult =
  | { decision: 'simulated'; matchedRuleId: string; effectiveMode: ProactiveMode; ruleName: string }
  | {
      readonly decision: 'explicit_request_accepted';
      readonly work: WorkRecord;
      readonly authorizationRecordId: string;
    }
  | {
      readonly decision: 'unmatched';
      readonly reason: string;
    }
  | {
      readonly decision: 'ignored_mode_off';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'off';
    }
  | {
      readonly decision: 'observed';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'observe';
      readonly observation: ProactiveObservationRecord;
    }
  | {
      readonly decision: 'paused_by_pending_limit';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'auto';
      readonly pendingCount: number;
      readonly maxPendingDecisions: number;
      readonly reason: string;
    }
  | {
      readonly decision: 'auto_work_created';
      readonly matchedRuleId: string;
      readonly effectiveMode: 'auto';
      readonly work: WorkRecord;
      readonly authorizationRecordId: string;
    };

export interface ConvertProactiveObservationResult {
  readonly observation: ProactiveObservationRecord;
  readonly work: WorkRecord;
  readonly authorizationRecordId: string;
}
