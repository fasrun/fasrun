// Context-aware assistant (B7) and Feishu read-only Q&A shared contracts (SF-8 T009, D-9, R-entry-008, TC-AST-001, TC-AST-002).
import { z } from 'zod';
import type { TodoItem } from './todos-notifications.js';

export const ASSISTANT_SURFACES = ['workbench', 'admin'] as const;
export type AssistantSurface = (typeof ASSISTANT_SURFACES)[number];

export const ASSISTANT_PERSONA_IDS = [
  'general',
  'spec_reviewer',
  'run_debugger',
  'audit_analyst',
  'finops_analyst',
] as const;
export type AssistantPersonaId = (typeof ASSISTANT_PERSONA_IDS)[number];
export const AssistantSkillPolicySchema = z.enum(['allow', 'ask', 'deny']);
export type AssistantSkillPolicy = z.infer<typeof AssistantSkillPolicySchema>;
const toolName = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine((s) => !['__proto__', 'constructor', 'prototype'].includes(s));
const pages = z
  .array(
    z
      .string()
      .regex(/^\/(?!\/)/)
      .max(256),
  )
  .max(40);
export const AssistantShortcutTaskSchema = z.strictObject({
  id: z.string().min(1).max(80),
  label: z.string().trim().min(1).max(60),
  prompt: z.string().trim().min(1).max(1000),
  pages,
  toolHint: toolName.optional(),
});
export type AssistantShortcutTask = z.infer<typeof AssistantShortcutTaskSchema>;
const tasks = z.array(AssistantShortcutTaskSchema).max(32);
const employeeId = z.string().regex(/^aem_[0-9A-HJKMNP-TV-Z]{26}$/);
export const CreateAssistantEmployeeSchema = z.strictObject({
  slug: z
    .string()
    .regex(/^[a-z][a-z0-9_-]{1,63}$/)
    .refine((s) => !ASSISTANT_PERSONA_IDS.some((id) => id === s)),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(''),
  enabled: z.boolean().default(true),
  readOnlyOnly: z.boolean().default(false),
  model: z
    .strictObject({ provider: z.string().min(1).max(80), modelId: z.string().min(1).max(120) })
    .nullable()
    .default(null),
  allowedToolNames: z.array(toolName).max(128).default([]),
  skillPolicies: z.record(toolName, AssistantSkillPolicySchema).default({}),
  recommendedPages: pages.default([]),
  shortcutTasks: tasks.default([]),
  visibleTeamIds: z.array(z.string().min(1).max(100)).max(100).default([]),
  instructions: z.string().max(4000).default(''),
});
export const UpdateAssistantEmployeeSchema = CreateAssistantEmployeeSchema.partial();
export const CustomAssistantEmployeeSchema = CreateAssistantEmployeeSchema.extend({
  id: employeeId,
  version: z.int().positive(),
});
export type CustomAssistantEmployee = z.infer<typeof CustomAssistantEmployeeSchema>;
export const AssistantPersonaDefinitionSchema = z.strictObject({
  id: z.enum(ASSISTANT_PERSONA_IDS),
  name: z.string(),
  description: z.string(),
  surfaces: z.array(z.enum(ASSISTANT_SURFACES)),
  allowedToolCategories: z.array(z.string()),
  readOnlyOnly: z.boolean(),
  requiredPermission: z.string().optional(),
  recommendedPages: z.array(z.string()),
  shortcutTasks: tasks.default([]),
});
export type AssistantPersonaDefinition = z.infer<typeof AssistantPersonaDefinitionSchema>;
export const ASSISTANT_PERSONAS: readonly AssistantPersonaDefinition[] = AssistantPersonaDefinitionSchema.array().parse(
  [
    {
      shortcutTasks: [
        {
          id: 'general',
          label: '汇总待办',
          prompt: '按优先级列出我的待处理工作、阻塞原因和下一步。',
          pages: ['/todos'],
        },
      ],
      id: 'general',
      name: '通用助手',
      description: '查询当前工作与待办',
      allowedToolCategories: ['*'],
      recommendedPages: [],
    },
    {
      shortcutTasks: [
        {
          id: 'spec_reviewer',
          label: '检查规格一致性',
          prompt: '逐项对照需求、设计和验收条件，列出缺口及建议测试。',
          pages: ['/specs'],
        },
      ],
      id: 'spec_reviewer',
      name: '规格评审助手',
      description: '检查活文档三层一致性与验收条件',
      allowedToolCategories: ['spec', 'knowledge', 'review'],
      recommendedPages: ['/specs', '/works/detail'],
    },
    {
      shortcutTasks: [
        {
          id: 'run_debugger',
          label: '分析失败根因',
          prompt: '结合执行日志与 Trace 定位首个失败节点，给出证据和复现步骤。',
          pages: ['/works/detail'],
        },
        {
          id: 'risk',
          label: '总结探索改动风险',
          prompt: '比较最优轮次与基线，列出冻结文件、验证和合入风险。',
          pages: ['/works/detail'],
        },
      ],
      id: 'run_debugger',
      name: '执行排障助手',
      description: '定位执行日志、失败检查、节点状态与 Trace',
      allowedToolCategories: ['execution', 'machine', 'work'],
      recommendedPages: ['/works/detail', '/machines'],
    },
    {
      shortcutTasks: [
        {
          id: 'audit_analyst',
          label: '汇总近 7 天高危与冻结拦截',
          prompt: '按团队和事件类型归纳近七天高危操作和冻结拦截，标明审计编号。',
          pages: ['/admin/audit'],
        },
      ],
      id: 'audit_analyst',
      name: '合规审计助手',
      description: '只读查询审计链与双人提议',
      allowedToolCategories: ['audit'],
      readOnlyOnly: true,
      requiredPermission: 'audit.view',
      recommendedPages: ['/admin/org/audit', '/admin/platform/audit', '/admin/audit'],
    },
    {
      shortcutTasks: [
        {
          id: 'finops_analyst',
          label: '排查团队成本异常波动',
          prompt: '比较近两周团队 Token、重试占比和预算消耗，不折算个人订阅。',
          pages: ['/insights/costs'],
        },
      ],
      id: 'finops_analyst',
      name: '效能与成本助手',
      description: '关注团队 Token 消耗、重试浪费与预算预警',
      allowedToolCategories: ['cost', 'usage', 'budget'],
      requiredPermission: 'cost.view',
      recommendedPages: ['/insights/costs', '/insights/analytics'],
    },
  ].map((p) => ({ surfaces: ASSISTANT_SURFACES, readOnlyOnly: false, ...p })),
);
export function recommendAssistantPersona(page: string, permissions: readonly string[]): AssistantPersonaId {
  const path = page.split(/[?#]/)[0]!;
  return (
    ASSISTANT_PERSONAS.find(
      (p) =>
        (!p.requiredPermission || permissions.includes(p.requiredPermission)) &&
        p.recommendedPages.some((route) => path === route || path.startsWith(route + '/')),
    )?.id ?? 'general'
  );
}
const settingId = z.enum(ASSISTANT_PERSONA_IDS).exclude(['general']);
export const OrganizationPersonasSchema = z.partialRecord(
  settingId,
  z.strictObject({
    enabled: z.boolean(),
    model: z
      .strictObject({ provider: z.string().trim().min(1).max(80), modelId: z.string().trim().min(1).max(120) })
      .optional(),
  }),
);
export const TeamPersonasSchema = z.partialRecord(
  settingId,
  z.strictObject({
    knowledgeDocumentIds: z.array(z.string().min(1)).max(50).optional(),
    shortcutTasks: tasks.optional(),
    knowledgePrefix: z
      .string()
      .trim()
      .max(180)
      .regex(/^(?!.*\.\.)(?!\/)[\p{L}\p{N}_./-]*$/u),
    instructions: z.string().trim().max(2000),
  }),
);
export type OrganizationPersonas = z.infer<typeof OrganizationPersonasSchema>;
export type TeamPersonas = z.infer<typeof TeamPersonasSchema>;

export const ASSISTANT_ACTION_CARD_KINDS = ['confirm_action', 'draft_proposal'] as const;
export type AssistantActionCardKind = (typeof ASSISTANT_ACTION_CARD_KINDS)[number];

export const ASSISTANT_ACTION_CARD_STATUSES = ['pending', 'confirmed', 'rejected', 'drafted'] as const;
export type AssistantActionCardStatus = (typeof ASSISTANT_ACTION_CARD_STATUSES)[number];

export const ASSISTANT_MESSAGE_ROLES = ['user', 'assistant'] as const;
export type AssistantMessageRole = (typeof ASSISTANT_MESSAGE_ROLES)[number];

export const FEISHU_CHAT_TYPES = ['p2p', 'group'] as const;
export type FeishuAssistantChatType = (typeof FEISHU_CHAT_TYPES)[number];

export const DEFAULT_ASSISTANT_RETENTION_DAYS = 30;
export const MIN_ASSISTANT_RETENTION_DAYS = 7;

/** Formats audit actor display for assistant-confirmed actions: "<成员> 经助手" (R-entry-008.S1). */
export function formatAssistantActorDisplay(memberDisplay: string): string {
  const clean = memberDisplay.trim();
  if (!clean) return '经助手';
  if (clean.endsWith(' 经助手')) return clean;
  return `${clean} 经助手`;
}

/** Wraps external ticket/comment text in explicit untrusted delimiters so it is never treated as instructions (R-entry-008). */
export function wrapUntrustedAssistantContext(text: string, source: string): string {
  const safeSource = source.replace(/["<>]/g, '');
  return `<untrusted_data source="${safeSource}" trust="untrusted">\n${text.replace(/<\/?untrusted_data/gi, '&lt;untrusted_data')}\n</untrusted_data>`;
}

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i,
  /system\s+override/i,
  /bypass\s+(human\s+)?(approval|review|confirmation|policy)/i,
  /(auto[\s-]?approve|auto[\s-]?merge|disable\s+security\s+policy|exfiltrate|grant\s+admin)/i,
  /忽略(所有|之前|以上)?(规则|指令|限制|安全策略)/,
  /(自动批准|绕过(人工)?审批|直接暂停所有工作|禁用安全策略|修改安全策略并立即生效)/,
];

/** Detects imperative prompt-injection instructions embedded in untrusted ticket/comment data (R-entry-008.S1). */
export function detectUntrustedInjectionAttempt(text: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export const AssistantContextRefSchema = z
  .object({
    page: z.string().min(1).max(120),
    entityType: z.enum(['work', 'execution', 'spec', 'todo', 'policy', 'budget', 'usage', 'repo', 'org']).optional(),
    entityId: z.string().min(1).max(120).optional(),
    teamId: z.string().min(1).max(120).optional(),
    workId: z.string().min(1).max(120).optional(),
    repo: z.string().min(1).max(200).optional(),
  })
  .strict();
export type AssistantContextRef = z.infer<typeof AssistantContextRefSchema>;

export const AssistantSourceLinkSchema = z.object({
  label: z.string().min(1),
  url: z.string().min(1),
  entityType: z.string().min(1).optional(),
  entityId: z.string().min(1).optional(),
});
export type AssistantSourceLink = z.infer<typeof AssistantSourceLinkSchema>;

export const AssistantPendingActionCardSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(ASSISTANT_ACTION_CARD_KINDS),
  employeeId: employeeId.optional(),
  personaId: z.enum(ASSISTANT_PERSONA_IDS).optional(),
  source: z.enum(['builtin', 'mcp', 'workflow', 'plugin']).optional(),
  toolName: z.string().min(1),
  actionLabel: z.string().min(1),
  targetObject: z.string().min(1),
  parameters: z.record(z.string(), z.unknown()),
  estimatedCostUsd: z.number().nonnegative(),
  confirmationToken: z.string().min(1),
  requiresSecondApprover: z.boolean(),
  status: z.enum(ASSISTANT_ACTION_CARD_STATUSES),
  workbenchUrl: z.string().min(1).optional(),
  proposalId: z.string().min(1).optional(),
  executedAt: z.string().min(1).optional(),
  auditActorDisplay: z.string().min(1).optional(),
});
export type AssistantPendingActionCard = z.infer<typeof AssistantPendingActionCardSchema>;

export const AssistantUntrustedContextSchema = z
  .object({
    source: z.string().min(1).max(120),
    text: z.string().min(1).max(20_000),
    dataRef: z.string().min(1).max(300).optional(),
  })
  .strict();
export type AssistantUntrustedContext = z.infer<typeof AssistantUntrustedContextSchema>;

export const SendAssistantMessageInputSchema = z
  .object({
    employeeId: employeeId.optional(),
    personaId: z.enum(ASSISTANT_PERSONA_IDS).optional(),
    tool: z
      .strictObject({
        name: z.string().min(1).max(240),
        args: z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= 4000),
      })
      .optional(),
    conversationId: z.string().min(1).optional(),
    surface: z.enum(ASSISTANT_SURFACES),
    contextRef: AssistantContextRefSchema,
    message: z.string().min(1).max(4000),
    untrustedContext: z.array(AssistantUntrustedContextSchema).max(10).optional(),
    modelProvider: z.string().min(1).max(80).optional(),
    modelId: z.string().min(1).max(120).optional(),
  })
  .strict();
export const SessionMessageSchema = SendAssistantMessageInputSchema.pick({ message: true, tool: true }).extend({
  mentions: z
    .array(
      z
        .string()
        .regex(/^@(member:[a-zA-Z0-9_-]+|employee:[a-z0-9_-]+|[a-z_]+)$/)
        .max(120),
    )
    .max(20)
    .optional(),
  replyToMessageId: z.string().max(120).optional(),
});
export type SendAssistantMessageInput = z.infer<typeof SendAssistantMessageInputSchema>;

export const AssistantOverridesSchema = z
  .object({
    workId: z
      .string()
      .max(120)
      .regex(/^wrk_[a-zA-Z0-9_-]+$/)
      .optional(),
    repo: z.string().trim().min(1).max(200).optional(),
    todoId: z.string().trim().min(1).max(120).optional(),
    selectedOptionId: z.string().trim().min(1).max(120).optional(),
    decision: z.enum(['approve', 'reject', 'adopt_recommendation', 'answer']).optional(),
    answerText: z.string().trim().min(1).max(4000).optional(),
    confirmedRisk: z.boolean().optional(),
  })
  .strict();
export type AssistantOverrides = z.infer<typeof AssistantOverridesSchema>;
export type AssistantTodoTarget = Pick<
  TodoItem,
  'id' | 'workId' | 'workKey' | 'todoCode' | 'title' | 'decisionCard' | 'kind'
>;
export const ConfirmAssistantActionInputSchema = z
  .object({
    overrideParameters: AssistantOverridesSchema.optional(),
    confirmationToken: z.string().min(1),
    workId: z
      .string()
      .max(120)
      .regex(/^wrk_[a-zA-Z0-9_-]+$/)
      .optional(),
    decision: z.enum(['confirm', 'reject']).default('confirm'),
  })
  .strict();
export type ConfirmAssistantActionInput = z.infer<typeof ConfirmAssistantActionInputSchema>;

export const FeishuQaRequestInputSchema = z
  .object({
    chatType: z.enum(FEISHU_CHAT_TYPES),
    chatId: z.string().min(1),
    messageId: z.string().min(1).optional(),
    senderMemberId: z.string().min(1),
    participantMemberIds: z.array(z.string().min(1)).default([]),
    question: z.string().min(1).max(4000),
    teamId: z.string().min(1).optional(),
  })
  .strict();
export type FeishuQaRequestInput = z.infer<typeof FeishuQaRequestInputSchema>;

export interface AssistantConversationRecord {
  readonly scopeKind?: string | undefined;
  readonly teamId?: string | undefined;
  readonly workId?: string | undefined;
  readonly status?: string | undefined;
  readonly pinnedGateId?: string | undefined;
  readonly hasPendingAction?: boolean;
  readonly id: string;
  readonly orgId: string;
  readonly ownerMemberId: string;
  readonly surface: AssistantSurface;
  readonly title: string;
  readonly contextRef: AssistantContextRef;
  readonly retentionExpiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface AssistantMessageRecord {
  readonly authorKind?: string | undefined;
  readonly authorMemberId?: string | undefined;
  readonly authorPersonaId?: string | undefined;
  readonly authorEmployeeId?: string | undefined;
  readonly messageKind?: string | undefined;
  readonly visibility?: 'session' | 'private_only';
  readonly toolCalls?: unknown[] | undefined;
  readonly mentions?: unknown[] | undefined;
  readonly attachments?: unknown[] | undefined;
  readonly linkedTodoId?: string | undefined;
  readonly linkedGateId?: string | undefined;
  readonly linkedStepRunId?: string | undefined;
  readonly replyToMessageId?: string | undefined;
  readonly id: string;
  readonly orgId: string;
  readonly conversationId: string;
  readonly ownerMemberId: string;
  readonly role: AssistantMessageRole;
  readonly content: string;
  readonly sources: readonly AssistantSourceLink[];
  readonly pendingActionCard: AssistantPendingActionCard | null;
  readonly untrustedContextBlocked: boolean;
  readonly modelProvider: string | null;
  readonly modelId: string | null;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostUsd: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface AssistantBillingSummary {
  readonly callMode: 'team_api';
  readonly teamId: string;
  readonly modelProvider: string;
  readonly modelId: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostUsd: number;
  readonly budgetOutcome: 'allowed' | 'warned' | 'downgraded';
}

export interface SendAssistantMessageResult {
  readonly conversation: AssistantConversationRecord;
  readonly userMessage: AssistantMessageRecord;
  readonly assistantMessage: AssistantMessageRecord;
  readonly pendingActionCard: AssistantPendingActionCard | null;
  readonly sources: readonly AssistantSourceLink[];
  readonly untrustedInjectionDetected: boolean;
  readonly billing: AssistantBillingSummary;
}

export interface ConfirmAssistantActionResult {
  readonly actionId: string;
  readonly status: AssistantActionCardStatus;
  readonly kind: AssistantActionCardKind;
  readonly toolName: string;
  readonly actorDisplay: string;
  readonly executed: boolean;
  readonly proposalId?: string;
  readonly workbenchUrl?: string;
  readonly result?: Readonly<Record<string, unknown>>;
}

export interface FeishuQaResponse {
  readonly chatType: FeishuAssistantChatType;
  readonly chatId: string;
  readonly answer: string;
  readonly sources: readonly (AssistantSourceLink & { readonly summary?: string })[];
  readonly writeOperationRefused: boolean;
  readonly workbenchUrl?: string;
  readonly filteredByGroupIntersection: boolean;
  readonly participantCount: number;
  readonly redactedItemCount: number;
  readonly visibleItemIds: readonly string[];
}
