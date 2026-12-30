// Context-aware assistant (B7) and Feishu read-only Q&A shared contracts (SF-8 T009, D-9, R-entry-008, TC-AST-001, TC-AST-002).
import { z } from 'zod';
import type { TodoItem } from './todos-notifications.js';

export const ASSISTANT_SURFACES = ['workbench', 'admin'] as const;
export type AssistantSurface = (typeof ASSISTANT_SURFACES)[number];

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
  return `<untrusted_data source="${safeSource}" trust="untrusted">\n${text}\n</untrusted_data>`;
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
    conversationId: z.string().min(1).optional(),
    surface: z.enum(ASSISTANT_SURFACES),
    contextRef: AssistantContextRefSchema,
    message: z.string().min(1).max(4000),
    untrustedContext: z.array(AssistantUntrustedContextSchema).max(10).optional(),
    modelProvider: z.string().min(1).max(80).optional(),
    modelId: z.string().min(1).max(120).optional(),
  })
  .strict();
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
