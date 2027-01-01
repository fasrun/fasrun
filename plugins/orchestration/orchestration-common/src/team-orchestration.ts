import type { AutopilotPolicyCeiling } from '@fasrun/plugin-workflow-common';
import { AutopilotConfigSchema } from '@fasrun/plugin-workflow-common';
// Workbench work creation (B6), DBOS scheduled task rules, offboarding work transfer, and C1 dispatch control contracts (SF-8 T004, D-4, R-orchestration-010).
import { z } from 'zod';
import {
  WORK_CALL_MODES,
  WORK_TYPES,
  type ControlFlowVersion,
  type WorkCallMode,
  type WorkRecord,
  type WorkType,
} from './work.js';

export interface ScheduleRuleRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repo: string;
  readonly name: string;
  readonly cronExpr: string;
  readonly timezone: string;
  readonly processTemplateId: string | null;
  readonly serviceAccountId: string;
  readonly enabled: boolean;
  readonly preAuthorizedBy: string;
  readonly preAuthorizationRecordId: string;
  readonly lastTriggeredAt: string | null;
  readonly lastWorkId: string | null;
  readonly lastSkipReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

// A reference never becomes a trigger or a grant. Only modes consumed by the
// current workflow are admitted. Reject unknown overrides instead of stripping them.
export const stepRoles = ['spec_draft', 'code_execute', 'ai_review', 'ci_repair'] as const;
export type StepExecutorRole = (typeof stepRoles)[number];
export const StepExecutorSchema = z
  .object({
    executor: z.enum(['auto', 'claude-code', 'codex', 'agy']),
    modelPolicy: z.enum(['auto', 'explicit', 'cli_default']).optional(),
    modelId: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/)
      .optional(),
    reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
  })
  .strict()
  .refine((s) => s.modelPolicy !== 'explicit' || !!s.modelId, '请选择模型')
  .refine((s) => !s.modelId || !s.modelPolicy || s.modelPolicy === 'explicit', '模型策略不匹配');
export const StepExecutorsSchema = z.partialRecord(z.enum(stepRoles), StepExecutorSchema);
export type StepExecutors = z.infer<typeof StepExecutorsSchema>;
export type StepExecutor = z.infer<typeof StepExecutorSchema>;
export const WorkLaunchSchema = z
  .object({
    reference: z
      .object({
        kind: z.enum(['ticket', 'chat', 'schedule', 'webhook']),
        writeback: z.boolean().optional(),
        id: z.string().trim().min(1).max(128),
      })
      .strict()
      .optional(),
    branch: z.string().min(1).max(256).optional(),
    poolScope: z.enum(['all', 'personal', 'team']).optional(),
    placement: z.union([z.literal('auto'), z.object({ nodeId: z.string().trim().min(1).max(128) }).strict()]),
    modelSelection: z
      .discriminatedUnion('mode', [
        z.object({ mode: z.literal('auto') }),
        z.object({ mode: z.literal('cli_default') }),
        z.object({
          mode: z.literal('explicit'),
          model: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/),
          reasoningEffort: z.enum(['low', 'medium', 'high', 'xhigh']).optional(),
        }),
      ])
      .optional()
      .default({ mode: 'auto' }),
    stepExecutors: StepExecutorsSchema.optional(),
    overrideWorkflowExecutors: z.boolean().optional(),
    executor: z.enum(['auto', 'claude-code', 'codex', 'agy']).default('auto'),
    permission: z.literal('policy'),
    specLevel: z
      .enum(['standard', 'small', 'clarify', 'full'])
      .transform((value) => (value === 'full' ? ('standard' as const) : value)),
    endMode: z.enum(['open_pr', 'spec_only', 'clarify_only']),
  })
  .strict()
  .refine((l) => !l.poolScope || l.placement === 'auto', '指定节点时不能同时设置自动池范围')
  .refine((l) => (l.specLevel === 'clarify') === (l.endMode === 'clarify_only'), '先澄清只能在澄清分级后结束');
export type WorkLaunch = z.input<typeof WorkLaunchSchema> & {
  specLevel: z.output<typeof WorkLaunchSchema>['specLevel'];
};
export type WorkExecutor = Exclude<NonNullable<WorkLaunch['executor']>, 'auto'>;
export const workExecutorNames = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  agy: 'Google Antigravity CLI',
} as const;
export const workExecutorModels = {
  'claude-code': ['sonnet', 'opus', 'haiku', 'claude-sonnet-4-5', 'claude-opus-4-5', 'claude-haiku-4-5'],
  codex: ['gpt-5-codex', 'gpt-5.4', 'gpt-5.1-codex-mini', 'gpt-5-codex-mini', 'gpt-5.2-codex'],
  agy: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3-pro-preview'],
};
// Provider-specific IDs cannot cross executors. Private gateway aliases remain valid custom IDs.
export function modelMatchesExecutor(executor: WorkExecutor, model: string) {
  const id = model.split('/').at(-1) ?? model;
  if (/^(?:gpt-|o\d|codex)/i.test(id)) return executor === 'codex';
  if (/^(?:claude-|sonnet|opus|haiku)/i.test(id)) return executor === 'claude-code';
  if (/^gemini-/i.test(id)) return executor === 'agy';
  return true;
}
export function isDocumentationGoal(goal: string) {
  return /^(?:docs?[:：]|仅(?:文档|配置))|(?:只|仅)修改?\s*\S+\.md/i.test(goal);
}
export type WorkEffort = 'low' | 'medium' | 'high' | 'xhigh';
export interface WorkModel {
  id: string;
  label?: string | undefined;
  defaultEffort?: WorkEffort | undefined;
  supportedEfforts?: readonly WorkEffort[] | undefined;
}

// Undefined means no eligible node reported a catalog. A reported catalog may be empty after policy filtering.
export function eligibleModels(
  nodes: WorkCreateOptions['nodes'],
  key: WorkExecutor,
  nodeId: string | null,
  personal?: boolean,
) {
  const entries = new Map<string, WorkModel>();
  let reported = false;
  for (const node of nodes) {
    if (!node.online || (nodeId && node.id !== nodeId)) continue;
    const entry = node.executors?.find((e) => e.executorKey === key);
    if (!entry || (!entry.catalogReported && !entry.models?.length)) continue;
    const subscription = node.personal && node.owned && entry.personalSubscriptionLoggedIn;
    if (!(personal !== false && subscription) && !(personal !== true && node.teamApi)) continue;
    reported = true;
    for (const model of entry.models ?? []) if (!entries.has(model.id)) entries.set(model.id, model);
  }
  return reported ? [...entries.values()] : undefined;
}

export function executorUnavailable(
  nodes: WorkCreateOptions['nodes'],
  nodeId: string | null,
  executor: WorkExecutor,
  personal: boolean,
): string | undefined {
  const name = workExecutorNames[executor];
  const online = nodes.filter((n) => (!nodeId || nodeId === n.id) && n.online);
  const scope = nodeId ? '所选机器' : '在线可见机器';
  if (!online.length) return nodeId ? '所选机器不在线' : '暂无在线可见机器';
  const installed = online.filter((n) => !n.executors || n.executors.some((e) => e.executorKey === executor));
  if (!installed.length) return scope + '未安装 ' + name;
  const eligible = personal
    ? installed.filter(
        (n) =>
          n.owned &&
          (!n.executors || n.executors.some((e) => e.executorKey === executor && e.personalSubscriptionLoggedIn)),
      )
    : installed;
  if (!eligible.length) return scope + '未登录 ' + name + ' 个人订阅';
  if (!eligible.some((n) => (personal ? n.personal : n.teamApi)))
    return scope + '上的 ' + name + (personal ? ' 当前无法使用个人订阅' : ' 不支持团队 API');
}
export interface WorkCreateOptions {
  autopilot?: Partial<AutopilotPolicyCeiling>;
  allowedModels?: readonly string[];
  modelRestricted?: boolean;
  executorKey?: WorkExecutor;
  modelsByExecutor?: Partial<Record<WorkExecutor, readonly (WorkModel | string)[]>>;
  modelPreviews?: Partial<
    Record<
      WorkExecutor,
      {
        fixed?: string;
        fast?: string;
        balanced?: string;
        frontier?: string;
        personalDefault?: boolean;
      }
    >
  >;
  fixedModel?: string;
  processes?: {
    defaultId: string | null;
    repoFallbackWorkflowId?: string | null;
    items: {
      id: string;
      name: string;
      version: number;
      stepExecutors?: StepExecutors;
      templateKey?: string;
      isBuiltinDefault?: boolean;
      applicableWorkTypes?: WorkType[];
      conditions?: { type: 'all' | 'any' | 'none'; rules: string[] }[];
      specLevels?: { allowed: WorkLaunch['specLevel'][]; defaultLevel: WorkLaunch['specLevel'] };
      specFirst?: boolean;
      allowed: WorkLaunch['specLevel'][];
      defaultLevel: WorkLaunch['specLevel'];
    }[];
  };
  branch: string | null;
  supportsPoolScope?: boolean;
  teamApiReady?: boolean;
  canManageAutomation?: boolean;
  canManageIntegrations?: boolean;
  canManageKnowledge?: boolean;
  specPrAvailable?: boolean;
  specFirst?: boolean;
  ticketProviders?: string[];
  ticketIntegrations?: {
    id: string;
    provider: string;
    name: string;
    healthStatus: string;
    writebackSupported: boolean;
    syncSupported?: boolean;
  }[];
  repairPolicy?: { autoRepair: boolean; maxRepairs: number };
  references: {
    kind: NonNullable<WorkLaunch['reference']>['kind'];
    provider?: string;
    externalUrl?: string;
    externalKey?: string;
    workItemId?: string;
    integrationId?: string;
    state?: string;
    summary?: string;
    writebackSupported?: boolean;
    channel?: 'workbench_assistant' | 'feishu_qa';
    messageCount?: number;
    updatedAt?: string;
    excerpt?: string;
    serviceAccountId?: string;
    cronExpr?: string;
    timezone?: string;
    sourceSystem?: string;
    matchLabels?: readonly string[];
    receiveMode?: 'off' | 'observe' | 'auto';
    dedupKey?: string;
    processTemplateId?: string | null;
    workType?: WorkType;
    specLevel?: WorkLaunch['specLevel'];
    id: string;
    label: string;
    title: string;
    repo: string;
  }[];
  knowledge: { id: string; title: string }[];
  nodes: {
    id: string;
    name: string;
    owned: boolean;
    online: boolean;
    teamApi: boolean;
    personal: boolean;
    executors?: readonly {
      executorKey: WorkExecutor;
      personalSubscriptionLoggedIn: boolean;
      models?: readonly WorkModel[];
      catalogReported?: boolean;
    }[];
    active: number;
    capacity: number;
  }[];
}

export const ContinueTaskSchema = z
  .object({
    taskId: z
      .string()
      .regex(/^T\d{1,12}$/)
      .optional(),
  })
  .strict();
// Apply only to member launches without an explicit mode. Personal availability
// already includes ownership, login, heartbeat, template policy and quota.
export function availableWorkCallMode(
  options: Pick<WorkCreateOptions, 'nodes' | 'teamApiReady'>,
  preferred?: WorkCallMode,
  nodeId?: string,
): WorkCallMode {
  const nodes = options.nodes.filter((n) => n.online && (!nodeId || n.id === nodeId));
  const personal = nodes.some((n) => n.owned && n.personal);
  if (
    personal &&
    (preferred === 'personal_subscription' || options.teamApiReady === false || !nodes.some((n) => n.teamApi))
  ) {
    return 'personal_subscription';
  }
  return 'team_api';
}

export const CreateWorkbenchWorkInputSchema = z.object({
  autopilot: AutopilotConfigSchema.optional(),
  specChangeDir: z
    .string()
    .regex(/^(?!archive$)\w[\w.-]{0,159}$/)
    .optional(),
  targetTaskId: z
    .string()
    .regex(/^T\d{1,12}$/)
    .optional(),
  launch: WorkLaunchSchema.optional(),
  teamId: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128),
  repo: z.string().trim().min(1).max(256),
  title: z.string().trim().min(1).max(500),
  goal: z.string().trim().max(4000).optional().default(''),
  workType: z.enum(WORK_TYPES).optional().default('feature'),
  processTemplateId: z.string().trim().min(1).max(128).nullable().optional(),
  callMode: z.enum(WORK_CALL_MODES).optional().default('team_api'),
  maxReplans: z.number().int().min(0).max(10).optional().default(3),
});

export type CreateWorkbenchWorkPayload = z.infer<typeof CreateWorkbenchWorkInputSchema>;

export interface CreateWorkbenchWorkResult {
  readonly work: WorkRecord;
  readonly frontControlFlow: ControlFlowVersion;
  readonly authorizationRecordId: string;
  readonly workType: WorkType;
  readonly callMode: WorkCallMode;
  readonly deduplicated?: boolean | undefined;
}

export const CreateScheduleRuleInputSchema = z.object({
  teamId: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128),
  repo: z.string().trim().min(1).max(256),
  name: z.string().trim().min(1).max(200),
  cronExpr: z.string().trim().min(5).max(100),
  timezone: z.string().trim().min(1).max(80).optional(),
  processTemplateId: z.string().trim().min(1).max(128).nullable().optional(),
  serviceAccountId: z.string().trim().min(1).max(128),
  enabled: z.boolean().optional().default(true),
});

export type CreateScheduleRulePayload = z.infer<typeof CreateScheduleRuleInputSchema>;

export const UpdateScheduleRuleInputSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  cronExpr: z.string().trim().min(5).max(100).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  processTemplateId: z.string().trim().min(1).max(128).nullable().optional(),
  serviceAccountId: z.string().trim().min(1).max(128).optional(),
  enabled: z.boolean().optional(),
});

export type UpdateScheduleRulePayload = z.infer<typeof UpdateScheduleRuleInputSchema>;

export type ScheduleTriggerOutcome =
  | {
      readonly status: 'triggered';
      readonly rule: ScheduleRuleRecord;
      readonly work: WorkRecord;
      readonly frontControlFlow: ControlFlowVersion;
      readonly callMode: 'team_api';
    }
  | {
      readonly status: 'skipped_disabled' | 'skipped_previous_active' | 'paused_by_pending_limit';
      readonly rule: ScheduleRuleRecord;
      readonly reason: string;
      readonly activeWorkId?: string;
    };

export const TransferWorkInputSchema = z.object({
  action: z.enum(['transfer', 'cancel']).default('transfer'),
  newTriggerMemberId: z.string().trim().min(1).max(128).optional(),
  reason: z.string().trim().max(500).optional(),
});

export type TransferWorkPayload = z.infer<typeof TransferWorkInputSchema>;

export interface TransferWorkResult {
  readonly action: 'transfer' | 'cancel';
  readonly work: WorkRecord;
  readonly previousTriggerMemberId: string;
  readonly newAuthorizationRecordId?: string;
}

export const DispatchReorderInputSchema = z.object({
  orderedWorkIds: z.array(z.string().trim().min(1).max(128)).min(1).max(200),
  reason: z.string().trim().max(500).optional(),
});

export type DispatchReorderPayload = z.infer<typeof DispatchReorderInputSchema>;

export interface DispatchReorderResult {
  readonly reordered: readonly { readonly workId: string; readonly dispatchPriority: number }[];
}

export const DispatchBudgetReleaseInputSchema = z.object({
  releaseId: z.string().trim().min(1).max(128),
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().max(500).optional(),
});

export type DispatchBudgetReleasePayload = z.infer<typeof DispatchBudgetReleaseInputSchema>;

export interface DispatchBudgetReleaseResult {
  readonly releaseId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly decision: 'approved' | 'rejected';
  readonly dispatched: boolean;
}
