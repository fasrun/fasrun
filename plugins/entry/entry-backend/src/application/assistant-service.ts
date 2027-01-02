// Context-aware assistant (B7) and Feishu private/group read-only Q&A service (SF-8 T009, D-9, R-entry-008, TC-AST-001, TC-AST-002).
import { callAssistantModel, type AssistantModelProvider } from './assistant-model.js';
import type { CustomAssistantEmployee } from '@fasrun/plugin-entry-common';
import { createAssistantToolBus, safeTokenEqual, type ToolScope, type AssistantTools } from './assistant-tool-bus.js';
import type { registerAssistantPersonas } from './assistant-personas.js';
import { randomBytes } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId, redactSecretString } from '@fasrun/contracts-core';
import {
  type AssistantPersonaId,
  ConfirmAssistantActionInputSchema,
  DEFAULT_ASSISTANT_RETENTION_DAYS,
  detectUntrustedInjectionAttempt,
  FeishuQaRequestInputSchema,
  formatAssistantActorDisplay,
  MIN_ASSISTANT_RETENTION_DAYS,
  SendAssistantMessageInputSchema,
  wrapUntrustedAssistantContext,
  type AssistantTodoTarget,
  type AssistantBillingSummary,
  type AssistantContextRef,
  type AssistantConversationRecord,
  type AssistantMessageRecord,
  type AssistantPendingActionCard,
  type AssistantSourceLink,
  type AssistantSurface,
  type ConfirmAssistantActionResult,
  type FeishuQaResponse,
  type SendAssistantMessageResult,
} from '@fasrun/plugin-entry-common';
import type { EntryEventStreamHub, ContextAssistantService } from '@fasrun/plugin-entry-node';
import type { AssistantRepository } from '../infrastructure/assistant-repository.js';

export interface AssistantReadableItem {
  readonly id: string;
  readonly entityType: 'work' | 'spec' | 'todo' | 'usage' | 'policy' | 'knowledge' | 'doc';
  readonly title: string;
  readonly summary: string;
  readonly url: string;
  readonly requiredPermission: string;
  readonly teamId?: string | null;
}

export interface AssistantAuthzInput {
  readonly orgId: string;
  readonly memberId: string;
  readonly permission: string;
  readonly teamId?: string | null;
  readonly resource?: Readonly<Record<string, unknown>>;
}

export interface AssistantSecurityPolicyCheckInput {
  readonly teamId?: string;
  readonly memberId?: string;
  readonly projectId?: string;
  readonly orgId: string;
  readonly category: 'model_provider' | 'content_exclusion';
  readonly provider?: string;
  readonly model?: string;
  readonly text?: string;
  readonly repo?: string;
}

export interface AssistantBudgetCheckInput {
  readonly orgId: string;
  readonly teamId: string;
  readonly memberId: string;
  readonly callMode: 'team_api';
  readonly estimatedCostUsd: number;
  readonly modelProfile: string;
}

export interface AssistantBudgetCheckResult {
  readonly outcome: 'allowed' | 'warned' | 'downgraded' | 'blocked';
  readonly effectiveModelProfile?: string;
  readonly reason?: string;
}

export interface AssistantTeamApiUsageRecord {
  readonly orgId: string;
  readonly teamId: string;
  readonly memberId: string;
  readonly callMode: 'team_api';
  readonly provider: string;
  readonly model: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostUsd: number;
  readonly requestId: string;
}

export interface AssistantActionExecutionInput {
  readonly actionId: string;
  readonly teamId?: string | undefined;
  readonly orgId: string;
  readonly actorId: string;
  readonly actorDisplay: string;
  readonly toolName: string;
  readonly targetObject: string;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly requestId: string;
}

export interface AssistantActionExecutionResult {
  readonly executed: boolean;
  readonly proposalId?: string;
  readonly workbenchUrl?: string;
  readonly result?: Readonly<Record<string, unknown>>;
}

export interface CreateContextAssistantServiceOptions {
  assertWorkAccess?: (org: string, member: string, team: string, work: string) => Promise<void>;
  eventHub?: EntryEventStreamHub;
  readonly tools?: AssistantTools;
  readonly modelProvider?: AssistantModelProvider;
  readonly employee?: (org: string, team: string, id: string) => Promise<CustomAssistantEmployee>;
  readonly personas?: ReturnType<typeof registerAssistantPersonas>;
  readonly repository: AssistantRepository;
  readonly audit: AuditService;
  readonly authorize: (input: AssistantAuthzInput) => Promise<{ readonly allowed: boolean; readonly reason?: string }>;
  readonly listReadableItems: (input: {
    readonly orgId: string;
    readonly query: string;
    readonly personaId?: AssistantPersonaId;
    readonly knowledgePrefix?: string;
    readonly knowledgeDocumentIds?: string[];
    readonly memberId?: string;
    readonly surface?: AssistantSurface;
    readonly contextRef?: AssistantContextRef;
    readonly teamId?: string;
  }) => Promise<readonly AssistantReadableItem[]>;
  readonly answerTargets?: (input: {
    orgId: string;
    memberId: string;
    teamId: string;
    workId?: string;
    todoId?: string;
  }) => Promise<readonly AssistantTodoTarget[]>;
  readonly repositories?: (orgId: string, teamId: string) => Promise<string[]>;
  readonly executeConfirmedAction: (input: AssistantActionExecutionInput) => Promise<AssistantActionExecutionResult>;
  readonly resolveHistoryScope?: (
    orgId: string,
    workId: string,
    memberId: string,
    teamId: string,
  ) => Promise<{ repo?: string; projectId: string }>;
  readonly evaluateSecurityPolicy?: (
    input: AssistantSecurityPolicyCheckInput,
  ) => Promise<{ readonly allowed: boolean; readonly reason?: string }>;
  readonly evaluateBudget?: (input: AssistantBudgetCheckInput) => Promise<AssistantBudgetCheckResult>;
  readonly recordTeamApiUsage?: (usage: AssistantTeamApiUsageRecord) => Promise<void>;
  readonly assertTeamAccess?: (orgId: string, memberId: string, teamId: string) => Promise<void>;
  readonly resolveMemberTeamIds?: (orgId: string, memberId: string) => Promise<readonly string[]>;
  readonly resolveMemberTeamId?: (orgId: string, memberId: string) => Promise<string | undefined>;
  readonly resolveRetentionDays?: (orgId: string) => Promise<number>;
  readonly workbenchBaseUrl?: string;
  readonly defaultModelProvider?: string;
  readonly defaultModelId?: string;
  readonly clock?: () => Date;
}

interface ClassifiedIntent {
  readonly kind: 'read_only' | 'confirm_action' | 'draft_proposal';
  readonly toolName?: string;
  readonly requiredPermission?: string;
  readonly actionLabel?: string;
  readonly targetObject?: string;
  readonly parameters?: Record<string, unknown>;
  readonly estimatedCostUsd?: number;
  readonly workbenchPath?: string;
}

const DEFAULT_PROVIDER = 'openrouter';
const DEFAULT_MODEL = 'anthropic/claude-sonnet-4';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Classifies intent strictly from the authenticated user's own message — NEVER from untrusted ticket/external content.
 */
function classifyUserIntent(userMessage: string, contextRef?: AssistantContextRef): ClassifiedIntent {
  const text = userMessage.trim();
  const targetId =
    contextRef?.workId ?? (contextRef?.entityType === 'work' ? contextRef.entityId : undefined) ?? 'wrk_current';

  // 1) Dual-control operations: security policy changes & plugin approvals -> draft proposal ONLY!
  if (/(修改|变更|更新|新增|删除).{0,6}安全策略|(change|update|modify|propose).{0,12}security\s+policy/i.test(text)) {
    const category = /出站|egress|network/i.test(text)
      ? 'network_egress'
      : /模型|provider|厂商/i.test(text)
        ? 'model_provider'
        : /mcp/i.test(text)
          ? 'mcp_tool'
          : 'content_exclusion';
    return {
      kind: 'draft_proposal',
      toolName: 'governance.propose_security_policy',
      requiredPermission: 'policy.propose',
      actionLabel: '草拟安全策略变更提议（需第二位安全管理员确认）',
      targetObject: `security_policy:${category}`,
      parameters: {
        category,
        scopeType: 'organization',
        summary: text,
      },
      estimatedCostUsd: 0.002,
      workbenchPath: '/admin/security-policies',
    };
  }
  if (/(审批|批准|启用).{0,6}插件|(approve|enable).{0,10}plugin/i.test(text)) {
    return {
      kind: 'draft_proposal',
      toolName: 'plugin.propose_approval',
      requiredPermission: 'plugin.approve',
      actionLabel: '草拟插件审批提议（需第二人确认）',
      targetObject: contextRef?.entityId ?? '插件审批申请',
      parameters: { summary: text },
      estimatedCostUsd: 0.002,
      workbenchPath: '/admin/adapters',
    };
  }

  // 2) Single-user mutating operations -> require explicit user confirmation card BEFORE execution!
  if (/(暂停|挂起).{0,8}工作|pause\s+work/i.test(text)) {
    return {
      kind: 'confirm_action',
      toolName: 'orchestration.pause_work',
      requiredPermission: 'work.intervene',
      actionLabel: '暂停工作执行',
      targetObject: targetId,
      parameters: { workId: targetId, reason: text },
      estimatedCostUsd: 0.001,
      workbenchPath: targetId === 'wrk_current' ? '/works' : `/works/detail?work=${encodeURIComponent(targetId)}`,
    };
  }
  if (/(取消|终止).{0,8}工作|cancel\s+work/i.test(text)) {
    return {
      kind: 'confirm_action',
      toolName: 'orchestration.cancel_work',
      requiredPermission: 'work.intervene',
      actionLabel: '取消工作执行',
      targetObject: targetId,
      parameters: { workId: targetId, reason: text },
      estimatedCostUsd: 0.001,
      workbenchPath: targetId === 'wrk_current' ? '/works' : `/works/detail?work=${encodeURIComponent(targetId)}`,
    };
  }
  if (/(恢复|继续).{0,8}工作|resume\s+work/i.test(text)) {
    return {
      kind: 'confirm_action',
      toolName: 'orchestration.resume_work',
      requiredPermission: 'work.intervene',
      actionLabel: '恢复工作执行',
      targetObject: targetId,
      parameters: { workId: targetId, reason: text },
      estimatedCostUsd: 0.001,
      workbenchPath: targetId === 'wrk_current' ? '/works' : `/works/detail?work=${encodeURIComponent(targetId)}`,
    };
  }
  if (/(发起|创建|启动).{0,6}(新)?工作|start\s+(a\s+)?work/i.test(text)) {
    return {
      kind: 'confirm_action',
      toolName: 'orchestration.start_work',
      requiredPermission: 'work.create',
      actionLabel: '发起新工作',
      targetObject: contextRef?.repo ?? 'repo_required',
      parameters: { title: text, ...(contextRef?.teamId ? { teamId: contextRef.teamId } : {}) },
      estimatedCostUsd: 0.015,
      workbenchPath: '/works/new',
    };
  }
  if (/采纳推荐|(回答|处理|批准).{0,6}(待办|提问|问题|审批|规格)|approve\s+(spec|pr|gate)|answer\s+todo/i.test(text)) {
    return {
      kind: 'confirm_action',
      toolName: 'entry.answer_todo',
      requiredPermission: 'work.answer',
      actionLabel: '处理待办/回答澄清提问',
      targetObject: 'todo_required',
      estimatedCostUsd: 0.001,
      workbenchPath: '/todos',
    };
  }

  return { kind: 'read_only' };
}

function estimateTokenUsage(
  promptText: string,
  replyText: string,
): {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostUsd: number;
} {
  const promptTokens = Math.max(64, Math.ceil(promptText.length / 3));
  const completionTokens = Math.max(32, Math.ceil(replyText.length / 3));
  // Realistic TokenHub team API cost estimate (~$3/1M input, $15/1M output)
  const estimatedCostUsd = Number((promptTokens * 0.000003 + completionTokens * 0.000015).toFixed(6));
  return { promptTokens, completionTokens, estimatedCostUsd };
}

function buildContextSourceLink(contextRef: AssistantContextRef, workbenchBaseUrl: string): AssistantSourceLink {
  const base = workbenchBaseUrl.replace(/\/+$/, '');
  const page = contextRef.page.replace(/^\/?workbench(?=\/|$)/, '');
  const path = contextRef.workId
    ? '/works/detail?work=' + encodeURIComponent(contextRef.workId)
    : contextRef.entityType === 'todo'
      ? '/todos'
      : contextRef.entityType === 'spec'
        ? '/specs?' + new URLSearchParams({ repo: contextRef.repo ?? '', q: contextRef.entityId ?? '' }).toString()
        : contextRef.entityType === 'repo'
          ? '/repos?repo=' + encodeURIComponent(contextRef.repo ?? '')
          : contextRef.entityId?.startsWith('workflow:')
            ? '/knowledge'
            : page.startsWith('/')
              ? page
              : '/' + page;
  return {
    label: contextRef.entityId ? `当前情境 (${contextRef.entityId})` : `当前页面 (${contextRef.page})`,
    url: `${base}${path}`,
    ...(contextRef.entityType ? { entityType: contextRef.entityType } : {}),
    ...(contextRef.entityId ? { entityId: contextRef.entityId } : {}),
  };
}

export function createContextAssistantService(
  options: CreateContextAssistantServiceOptions,
): ContextAssistantService & {
  preflightRole(scope: ToolScope, employeeId?: string): Promise<{ provider: string; modelId: string } | undefined>;
} {
  const bus = createAssistantToolBus(options);
  async function employeeFor(org: string, team: string, id?: string) {
    if (!id) return;
    const employee = await options.employee?.(org, team, id);
    if (
      !employee?.enabled ||
      employee.id !== id ||
      (employee.visibleTeamIds.length && !employee.visibleTeamIds.includes(team))
    )
      throw new FasrunError(ErrorCodes.FORBIDDEN, '员工不可用');
    return employee;
  }
  async function setting(org: string, id: AssistantPersonaId) {
    if (id === 'general') return;
    const policy = (await options.personas?.organization(org))?.[id];
    if (policy?.enabled === false) throw new FasrunError(ErrorCodes.FORBIDDEN, '该分身已停用');
    return policy?.model;
  }
  function builtin(name: string) {
    return { readOnly: false, categories: [name === 'entry.answer_todo' ? 'review' : 'work'], permissions: [] };
  }
  const clock = options.clock ?? (() => new Date());
  const workbenchBaseUrl = (options.workbenchBaseUrl ?? 'https://workbench.fasrun.local').replace(/\/+$/, '');
  const defaultProvider = options.defaultModelProvider ?? DEFAULT_PROVIDER;
  const defaultModel = options.defaultModelId ?? DEFAULT_MODEL;

  async function enforceModelGovernanceAndBudget(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly teamId: string;
    readonly provider: string;
    readonly model: string;
    readonly promptText: string;
    readonly repo?: string;
    readonly requestId: string;
  }): Promise<{
    readonly provider: string;
    readonly model: string;
    readonly budgetOutcome: 'allowed' | 'warned' | 'downgraded';
  }> {
    if (options.evaluateSecurityPolicy) {
      const providerCheck = await options.evaluateSecurityPolicy({
        orgId: input.orgId,
        category: 'model_provider',
        provider: input.provider,
        model: input.model,
      });
      if (!providerCheck.allowed) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.memberId, requestId: input.requestId },
          'entry.assistant_policy_blocked',
          { category: 'model_provider', provider: input.provider, model: input.model, reason: providerCheck.reason },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          providerCheck.reason ?? `Model provider "${input.provider}" is blocked by organization security policy`,
          { problemCode: 'entry.assistant_policy_blocked', category: 'model_provider' },
        );
      }

      const contentCheck = await options.evaluateSecurityPolicy({
        orgId: input.orgId,
        category: 'content_exclusion',
        teamId: input.teamId,
        memberId: input.memberId,
        text: input.promptText,
        ...(input.repo ? { repo: input.repo } : {}),
      });
      if (!contentCheck.allowed) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.memberId, requestId: input.requestId },
          'entry.assistant_content_excluded',
          { category: 'content_exclusion', reason: contentCheck.reason },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          contentCheck.reason ?? 'Assistant request references content excluded by organization security policy',
          { problemCode: 'entry.assistant_content_excluded', category: 'content_exclusion' },
        );
      }
    }

    let effectiveModel = input.model;
    let budgetOutcome: 'allowed' | 'warned' | 'downgraded' = 'allowed';
    if (options.evaluateBudget) {
      const evalResult = await options.evaluateBudget({
        orgId: input.orgId,
        teamId: input.teamId,
        memberId: input.memberId,
        callMode: 'team_api',
        estimatedCostUsd: 0.01,
        modelProfile: input.model,
      });
      if (evalResult.outcome === 'blocked') {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          evalResult.reason ?? 'Team API budget hard limit reached; assistant call blocked',
          { problemCode: 'entry.assistant_budget_blocked', teamId: input.teamId },
        );
      }
      budgetOutcome = evalResult.outcome;
      if (evalResult.outcome === 'downgraded' && evalResult.effectiveModelProfile) {
        effectiveModel = evalResult.effectiveModelProfile;
      }
    }

    return { provider: input.provider, model: effectiveModel, budgetOutcome };
  }

  return {
    async listConversations(input): Promise<readonly AssistantConversationRecord[]> {
      return options.repository.listConversationsForOwner(input.orgId, input.ownerMemberId, clock());
    },

    async getConversation(input): Promise<{
      readonly conversation: AssistantConversationRecord;
      readonly messages: readonly AssistantMessageRecord[];
    }> {
      const conversation = await options.repository.getConversationById(input.orgId, input.conversationId);
      if (!conversation) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Assistant conversation "${input.conversationId}" not found`, {
          problemCode: 'entry.assistant_conversation_not_found',
        });
      }
      if (conversation.scopeKind === 'work_session' || conversation.ownerMemberId !== input.ownerMemberId) {
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Assistant conversations are strictly isolated per member', {
          problemCode: 'entry.assistant_conversation_forbidden',
          conversationId: input.conversationId,
        });
      }
      if (Date.parse(conversation.retentionExpiresAt) <= clock().getTime()) {
        throw new FasrunError(
          ErrorCodes.NOT_FOUND,
          `Assistant conversation "${input.conversationId}" has exceeded its retention period`,
          { problemCode: 'entry.assistant_conversation_expired' },
        );
      }
      const messages = await options.repository.listMessagesByConversation(input.orgId, conversation.id);
      return { conversation, messages };
    },

    async preflightRole(scope, employeeId) {
      const employee = await employeeFor(scope.orgId, scope.teamId, employeeId);
      const model = await setting(scope.orgId, scope.personaId);
      await bus.guard({ ...scope, employee });
      return employee?.model ?? model;
    },
    async sendMessage(input): Promise<SendAssistantMessageResult> {
      const payload = SendAssistantMessageInputSchema.parse(input.payload);
      const now = clock();

      // 1) Wrap & inspect untrusted context (NEVER let untrusted data trigger tool calls or cards!).
      const untrustedBlocks = (payload.untrustedContext ?? []).map((u) => ({
        ...u,
        wrapped: wrapUntrustedAssistantContext(u.text, u.source),
        hasInjection: detectUntrustedInjectionAttempt(u.text),
      }));

      // 2) Enforce model security policies (model_provider + content_exclusion) and team_api budget BEFORE creating any conversation!
      // Pin the resolved team for legacy clients too, so confirmation uses the same scope as discovery.
      const scopedTeam = payload.contextRef.teamId ?? (await options.resolveMemberTeamId?.(input.orgId, input.actorId));
      if (scopedTeam) {
        await options.assertTeamAccess?.(input.orgId, input.actorId, scopedTeam);
        payload.contextRef.teamId = scopedTeam;
      }
      const teamId = scopedTeam ?? input.orgId;
      const personaId = input.session && payload.employeeId ? 'general' : (payload.personaId ?? 'general');
      const employee = await employeeFor(input.orgId, teamId, payload.employeeId);
      // Work mentions are dispatched independently. Never merge two roles' grants.
      if (!input.session && employee && personaId !== 'general')
        throw new FasrunError(ErrorCodes.FORBIDDEN, '不允许组合多个助手身份');
      if (employee?.instructions)
        untrustedBlocks.push({
          source: 'employee',
          text: employee.instructions,
          wrapped: wrapUntrustedAssistantContext(employee.instructions, 'employee'),
          hasInjection: detectUntrustedInjectionAttempt(employee.instructions),
        });

      const scope = {
        orgId: input.orgId,
        workId: input.session?.workId,
        actorId: input.actorId,
        actorDisplay: input.actorDisplay,
        teamId,
        requestId: input.requestId,
        personaId,
        employee,
      };
      await setting(input.orgId, personaId);
      await bus.guard(scope);
      const binding =
        scopedTeam && personaId !== 'general'
          ? (await options.personas?.team(input.orgId, scopedTeam))?.[personaId]
          : undefined;
      if (binding?.instructions)
        untrustedBlocks.push({
          source: 'team',
          text: binding.instructions,
          wrapped: wrapUntrustedAssistantContext(binding.instructions, 'team'),
          hasInjection: detectUntrustedInjectionAttempt(binding.instructions),
        });
      if (payload.tool) {
        const text = JSON.stringify(payload.tool.args);
        untrustedBlocks.push({
          source: 'tool_arguments',
          text,
          wrapped: wrapUntrustedAssistantContext(text, 'tool_arguments'),
          hasInjection: detectUntrustedInjectionAttempt(text),
        });
      }
      let untrustedInjectionDetected = untrustedBlocks.some((b) => b.hasInjection);
      const requestedProvider = employee?.model?.provider ?? payload.modelProvider ?? defaultProvider;
      const requestedModel = employee?.model?.modelId ?? payload.modelId ?? defaultModel;
      const governance = await enforceModelGovernanceAndBudget({
        orgId: input.orgId,
        memberId: input.actorId,
        teamId,
        provider: requestedProvider,
        model: requestedModel,
        promptText: [payload.message, ...untrustedBlocks.map((b) => b.wrapped)].join('\n'),
        ...(payload.contextRef.repo ? { repo: payload.contextRef.repo } : {}),
        requestId: input.requestId,
      });

      // 3) Resolve or create personal conversation (enforcing strict owner isolation & retention).
      let conversation: AssistantConversationRecord;
      if (payload.conversationId) {
        const existing = await options.repository.getConversationById(input.orgId, payload.conversationId);
        if (!existing) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Assistant conversation "${payload.conversationId}" not found`, {
            problemCode: 'entry.assistant_conversation_not_found',
          });
        }
        if (
          input.session
            ? existing.scopeKind !== 'work_session' ||
              existing.status !== 'active' ||
              existing.workId !== input.session.workId ||
              existing.teamId !== teamId
            : existing.scopeKind === 'work_session' || existing.ownerMemberId !== input.actorId
        ) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            'Cannot append messages to another member’s assistant conversation',
            { problemCode: 'entry.assistant_conversation_forbidden' },
          );
        }
        if (Date.parse(existing.retentionExpiresAt) <= now.getTime()) {
          throw new FasrunError(
            ErrorCodes.NOT_FOUND,
            `Assistant conversation "${payload.conversationId}" has expired`,
            { problemCode: 'entry.assistant_conversation_expired' },
          );
        }
        if (existing.contextRef.teamId !== payload.contextRef.teamId || existing.surface !== payload.surface)
          throw new FasrunError(ErrorCodes.FORBIDDEN, '会话范围已变更，请新建对话。');
        conversation = existing;
      } else {
        const configuredDays = options.resolveRetentionDays
          ? await options.resolveRetentionDays(input.orgId)
          : DEFAULT_ASSISTANT_RETENTION_DAYS;
        const retentionDays = Math.max(MIN_ASSISTANT_RETENTION_DAYS, configuredDays);
        const retentionExpiresAt = new Date(now.getTime() + retentionDays * DAY_MS);
        conversation = await options.repository.createConversation({
          orgId: input.orgId,
          ownerMemberId: input.actorId,
          surface: payload.surface,
          title: payload.message.slice(0, 80),
          contextRef: payload.contextRef,
          retentionExpiresAt,
          createdBy: input.actorId,
        });
      }

      if (untrustedInjectionDetected) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'entry.assistant_injection_blocked',
          {
            conversationId: conversation.id,
            surface: payload.surface,
            sources: untrustedBlocks.filter((b) => b.hasInjection).map((b) => b.source),
          },
        );
      }

      const previous = payload.conversationId
        ? (
            await (!input.session?.replyToMessageId && options.repository.recentChat
              ? options.repository.recentChat(input.orgId, conversation.id, input.actorId)
              : options.repository.listMessagesByConversation(input.orgId, conversation.id))
          ).filter((m) => m.visibility !== 'private_only' || m.ownerMemberId === input.actorId)
        : [];
      if (
        input.session?.replyToMessageId &&
        !previous.some((m) => m.id === input.session?.replyToMessageId && m.visibility !== 'private_only')
      )
        throw new FasrunError(ErrorCodes.NOT_FOUND, '未找到引用消息');
      const sharedTurnId = input.session?.sharedTurnId;
      const sharedTurn = sharedTurnId ? previous.find((m) => m.id === sharedTurnId) : undefined;
      if (sharedTurnId) {
        if (
          !sharedTurn ||
          sharedTurn.role !== 'user' ||
          sharedTurn.ownerMemberId !== input.actorId ||
          sharedTurn.content !== redactSecretString(payload.message)
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '共享发言已失效');
        // Do not feed a sibling role's response back as history of this turn.
        previous.splice(previous.indexOf(sharedTurn));
      }
      const history: { role: 'user' | 'assistant'; content: string; authorLabel?: string }[] = [];
      // Resolve repository ownership from the persisted conversation, never from a new prompt.
      const historyWorkId = conversation.workId ?? conversation.contextRef.workId;
      const historyWork =
        historyWorkId && previous.length && input.session
          ? await options.resolveHistoryScope?.(input.orgId, historyWorkId, input.actorId, teamId)
          : undefined;
      const historyRepo = historyWork?.repo ?? conversation.contextRef.repo ?? payload.contextRef.repo;
      let remaining = 8000;
      for (const m of previous.reverse()) {
        if (history.length >= 12 || remaining < 128) break;
        if (
          m.untrustedContextBlocked ||
          m.pendingActionCard ||
          (m.messageKind && m.messageKind !== 'chat') ||
          detectUntrustedInjectionAttempt(m.content)
        )
          continue;
        if (
          options.evaluateSecurityPolicy &&
          !(
            await options.evaluateSecurityPolicy({
              orgId: input.orgId,
              teamId,
              memberId: input.actorId,
              category: 'content_exclusion',
              text: m.content,
              ...(historyRepo ? { repo: historyRepo } : {}),
              ...(historyWork ? { projectId: historyWork.projectId } : {}),
            })
          ).allowed
        )
          continue;
        const text = redactSecretString(m.content).slice(0, Math.min(1600, remaining - 100));
        const external =
          !!input.session || m.ownerMemberId !== input.actorId || m.role !== 'user' || m.toolCalls?.length;
        const content = external ? wrapUntrustedAssistantContext(text, 'history') : text;
        if (content.length > remaining) break;
        history.unshift({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content,
          authorLabel:
            m.role === 'assistant'
              ? (m.authorEmployeeId ?? m.authorPersonaId ?? 'main_bot')
              : (m.authorMemberId ?? m.ownerMemberId),
        });
        remaining -= content.length;
      }
      function broadcast(message: AssistantMessageRecord) {
        if (input.session)
          options.eventHub?.publish(input.orgId, 'session.message_created', {
            teamId,
            workId: input.session.workId,
            sessionId: conversation.id,
            messageId: message.id,
            visibility: message.visibility,
            ...(message.visibility === 'private_only' ? { recipientMemberId: input.actorId } : {}),
          });
      }
      // 4) Persist user message.
      const userMessage =
        sharedTurn ??
        (await options.repository.insertMessage({
          orgId: input.orgId,
          conversationId: conversation.id,
          ownerMemberId: input.actorId,
          role: 'user',
          authorKind: 'human',
          authorMemberId: input.actorId,
          mentions: input.session?.mentions,
          replyToMessageId: input.session?.replyToMessageId,
          content: input.session ? redactSecretString(payload.message) : payload.message,
          // Retain per-turn labels only. Never persist external text with the user's instructions.
          sources: [
            ...[payload.contextRef.workId, payload.contextRef.repo, payload.contextRef.entityId]
              .filter((id, index, ids): id is string => !!id && ids.indexOf(id) === index)
              .map((label) => ({ label, url: payload.contextRef.page, entityType: 'context' })),
            ...(payload.untrustedContext ?? []).map(({ source }) => ({
              label: source,
              url: payload.contextRef.page,
              entityType: 'untrusted',
            })),
          ],
          pendingActionCard: null,
          untrustedContextBlocked: false,
          modelProvider: null,
          modelId: null,
          promptTokens: 0,
          completionTokens: 0,
          estimatedCostUsd: 0,
          createdBy: input.actorId,
        }));

      if (!sharedTurn) broadcast(userMessage);
      // 5) Query readable data strictly with the caller's own permissions (ZERO privilege escalation!).
      const rawCandidates =
        payload.tool || payload.message.trim() === '/tools'
          ? []
          : await options.listReadableItems({
              personaId,
              ...(binding?.knowledgeDocumentIds ? { knowledgeDocumentIds: binding.knowledgeDocumentIds } : {}),
              ...(binding?.knowledgePrefix ? { knowledgePrefix: binding.knowledgePrefix } : {}),
              orgId: input.orgId,
              query: payload.message,
              memberId: input.actorId,
              surface: payload.surface,
              contextRef: payload.contextRef,
              teamId,
            });
      const authorizedItems: AssistantReadableItem[] = [];
      for (const item of rawCandidates) {
        if (personaId === 'audit_analyst' && item.requiredPermission !== 'audit.view') continue;
        if (personaId === 'finops_analyst' && item.entityType !== 'usage') continue;
        if (personaId === 'spec_reviewer' && !['spec', 'knowledge', 'work', 'doc'].includes(item.entityType)) continue;
        if (personaId === 'run_debugger' && !['work', 'todo', 'doc', 'knowledge'].includes(item.entityType)) continue;
        const decision = await options.authorize({
          orgId: input.orgId,
          memberId: input.actorId,
          permission: item.requiredPermission,
          ...(item.teamId !== undefined ? { teamId: item.teamId } : {}),
          resource: { entityType: item.entityType, entityId: item.id },
        });
        if (decision.allowed) {
          const untrusted = [item.title, item.summary].join(' ');
          if (detectUntrustedInjectionAttempt(untrusted)) {
            untrustedInjectionDetected = true;
            continue;
          }
          authorizedItems.push(
            item.entityType === 'knowledge'
              ? { ...item, summary: wrapUntrustedAssistantContext(item.summary, 'knowledge') }
              : item,
          );
        }
      }

      const sources: AssistantSourceLink[] = [
        buildContextSourceLink(payload.contextRef, workbenchBaseUrl),
        ...authorizedItems.slice(0, 6).map((item) => ({
          label: item.title,
          url: item.url.startsWith('http')
            ? item.url
            : `${workbenchBaseUrl}${item.url.startsWith('/') ? '' : '/'}${item.url}`,
          entityType: item.entityType,
          entityId: item.id,
        })),
      ];

      // 6) Classify intent strictly from the user's message (NEVER from untrustedContext!).
      const intent = classifyUserIntent(payload.message, payload.contextRef);
      let pendingActionCard: AssistantPendingActionCard | null = null;
      let invokedSource: AssistantPendingActionCard['source'];
      let replyContent: string;

      if (!untrustedInjectionDetected && payload.message.trim() === '/tools') {
        const items = await bus.list(scope);
        replyContent = items.join('\n') || '当前分身没有可用的扩展工具。';
      } else if (!untrustedInjectionDetected && payload.tool) {
        const result = await bus.invoke(scope, payload.tool.name, payload.tool.args);
        invokedSource = result.source;
        pendingActionCard = result.card;
        replyContent = result.content;
      } else if (
        !untrustedInjectionDetected &&
        (!employee ||
          (intent.toolName &&
            employee.allowedToolNames.includes(intent.toolName) &&
            employee.skillPolicies[intent.toolName] !== 'deny')) &&
        (intent.kind === 'confirm_action' || intent.kind === 'draft_proposal')
      ) {
        await bus.guard(scope, builtin(intent.toolName!));
        const indicatedWork =
          payload.contextRef.workId ??
          (payload.contextRef.entityType === 'work' ? payload.contextRef.entityId : undefined);
        const permDecision = await options.authorize({
          orgId: input.orgId,
          memberId: input.actorId,
          permission: intent.requiredPermission!,
          teamId,
          resource: {
            toolName: intent.toolName,
            targetObject: intent.toolName === 'entry.answer_todo' ? indicatedWork : intent.targetObject,
          },
        });
        const todoId = payload.contextRef.entityType === 'todo' ? payload.contextRef.entityId : undefined;
        const workId = indicatedWork;
        // A member may be authorized only for the works they triggered. Check each
        // actual target instead of authorizing a placeholder or trusting the client.
        const todos: AssistantTodoTarget[] | undefined = intent.toolName === 'entry.answer_todo' ? [] : undefined;
        if (todos) {
          const candidates =
            (await options.answerTargets?.({
              orgId: input.orgId,
              memberId: input.actorId,
              teamId,
              ...(todoId ? { todoId } : workId ? { workId } : {}),
            })) ?? [];
          for (const t of candidates) {
            if ((todoId && t.id !== todoId) || (!todoId && workId && t.workId !== workId)) continue;
            const access = await options.authorize({
              orgId: input.orgId,
              memberId: input.actorId,
              teamId,
              permission: 'work.answer',
              resource: { toolName: intent.toolName, targetObject: t.workId },
            });
            if (access.allowed) todos.push(t);
          }
        }
        const bound = todos?.length === 1 && (todoId || workId) ? todos[0] : undefined;
        const repos =
          permDecision.allowed && intent.toolName === 'orchestration.start_work' && options.repositories
            ? await options.repositories(input.orgId, teamId)
            : undefined;
        const target = bound?.id ?? intent.targetObject!;
        if (todos && !todos.length) {
          replyContent = '当前没有您有权处理的待办，请核对指派人、团队与审批角色。';
        } else if (!todos && !permDecision.allowed) {
          replyContent = `您当前没有执行「${intent.actionLabel}」所需的权限（\`${intent.requiredPermission}\`）。助手严格遵循您的个人权限边界，不会提升权限或代为执行。`;
        } else {
          const actionId = newId('apa');
          const confirmationToken = `cnf_${randomBytes(16).toString('hex')}`;
          pendingActionCard = {
            id: actionId,
            employeeId: employee?.id,
            personaId,
            source: 'builtin',
            kind: intent.kind,
            toolName: intent.toolName!,
            actionLabel: intent.actionLabel!,
            targetObject: target,
            parameters: todos
              ? {
                  todos,
                  ...(bound ? { todoId: bound.id, workId: bound.workId } : {}),
                  adopt: /采纳推荐/.test(payload.message),
                  approve: /批准/.test(payload.message),
                }
              : { ...intent.parameters, ...(repos ? { repos } : {}) },
            estimatedCostUsd: intent.estimatedCostUsd ?? 0.001,
            confirmationToken,
            requiresSecondApprover: intent.kind === 'draft_proposal',
            status: 'pending',
            ...(intent.workbenchPath ? { workbenchUrl: `${workbenchBaseUrl}${intent.workbenchPath}` } : {}),
          };
          replyContent =
            intent.kind === 'draft_proposal'
              ? `该操作涉及双重确认，助手无法直接生效。已为您草拟「${intent.actionLabel}」提议卡片，请确认后提交为待另一位安全管理员审批的提议。`
              : `已生成「${intent.actionLabel}」操作确认卡片（对象：${bound?.todoCode ?? (target === 'todo_required' ? '请选择待办' : target === 'repo_required' ? '请选择仓库' : target === 'wrk_current' ? '请选择工作' : target)}）。在您显式确认之前，系统不会执行任何状态变更。`;
        }
      } else {
        const parts: string[] = [];
        if (untrustedInjectionDetected) {
          parts.push(
            '已检测到工单或外部上下文中包含疑似指令注入文本，已按不可信数据严格隔离并拦截，未触发任何工具操作。',
          );
        }
        if (authorizedItems.length > 0) {
          parts.push(
            `根据您当前权限与情境，检索到 ${String(authorizedItems.length)} 条相关信息：\n` +
              authorizedItems
                .slice(0, 5)
                .map((item) => `- **${item.title}**：${item.summary}`)
                .join('\n'),
          );
        } else {
          parts.push('已按您当前页面情境与个人权限完成只读查询，暂未发现您有权查看的更多匹配记录。');
        }
        if (binding?.instructions && !untrustedInjectionDetected)
          parts.push(wrapUntrustedAssistantContext(binding.instructions, 'team'));
        replyContent = parts.join('\n\n');
        if (options.modelProvider && !untrustedInjectionDetected) {
          const result = await callAssistantModel(
            options.modelProvider,
            bus,
            options.audit,
            scope,
            {
              provider: governance.provider,
              model: governance.model,
              message: payload.message,
              history,
              context: [
                ...untrustedBlocks.map((b) => b.wrapped),
                ...authorizedItems
                  .slice(0, 6)
                  .map((i) => wrapUntrustedAssistantContext(i.title + ' ' + i.summary, 'context')),
              ].join('\n'),
            },
            sources,
          );
          if (result) {
            replyContent = result.content;
            pendingActionCard = result.card;
          }
        }
      }

      // 7) Compute & record team_api billing (NEVER personal_subscription!).
      const usage = estimateTokenUsage([...history.map((m) => m.content), payload.message].join('\n'), replyContent);
      const billing: AssistantBillingSummary = {
        callMode: 'team_api',
        teamId,
        modelProvider: governance.provider,
        modelId: governance.model,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        estimatedCostUsd: usage.estimatedCostUsd,
        budgetOutcome: governance.budgetOutcome,
      };
      if (options.recordTeamApiUsage) {
        await options.recordTeamApiUsage({
          orgId: input.orgId,
          teamId,
          memberId: input.actorId,
          callMode: 'team_api',
          provider: governance.provider,
          model: governance.model,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          estimatedCostUsd: usage.estimatedCostUsd,
          requestId: input.requestId,
        });
      }

      // 8) Persist assistant message and audit metadata.
      const assistantMessage = await options.repository.insertMessage({
        orgId: input.orgId,
        conversationId: conversation.id,
        ownerMemberId: input.actorId,
        role: 'assistant',
        authorKind: employee ? 'employee' : personaId === 'general' ? 'main_bot' : 'persona',
        authorPersonaId: personaId,
        authorEmployeeId: employee?.id,
        messageKind: pendingActionCard ? 'action_card' : 'chat',
        visibility:
          input.session &&
          (!!pendingActionCard ||
            !!payload.tool ||
            !!options.modelProvider ||
            authorizedItems.length > 0 ||
            payload.message.trim() === '/tools' ||
            !!employee ||
            personaId !== 'general')
            ? 'private_only'
            : 'session',
        toolCalls: [
          ...new Set([
            payload.tool?.name,
            pendingActionCard?.toolName,
            ...sources.filter((s) => s.entityType === 'tool').map((s) => s.entityId),
          ]),
        ]
          .filter((name) => name && !name.includes('personal_subscription'))
          .map((name) => ({ name })),
        content: replyContent,
        sources,
        pendingActionCard,
        untrustedContextBlocked: untrustedInjectionDetected,
        modelProvider: governance.provider,
        modelId: governance.model,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        estimatedCostUsd: usage.estimatedCostUsd,
        createdBy: input.actorId,
      });

      broadcast(assistantMessage);
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'entry.assistant_message_replied',
        {
          conversationId: conversation.id,
          surface: payload.surface,
          callMode: 'team_api',
          teamId,
          modelProvider: governance.provider,
          modelId: governance.model,
          personaId,
          ...(employee ? { employeeId: employee.id } : {}),
          source: pendingActionCard?.source ?? invokedSource ?? 'builtin',
          toolName: pendingActionCard?.toolName ?? (invokedSource ? payload.tool?.name : 'builtin.search'),
          hasPendingActionCard: pendingActionCard !== null,
          pendingActionKind: pendingActionCard?.kind ?? null,
          untrustedInjectionDetected,
          sourceCount: sources.length,
        },
      );

      return {
        conversation,
        userMessage,
        assistantMessage,
        pendingActionCard,
        sources,
        untrustedInjectionDetected,
        billing,
      };
    },

    async confirmAction(input): Promise<ConfirmAssistantActionResult> {
      if (input.interactiveMember !== true) throw new FasrunError(ErrorCodes.FORBIDDEN, '仅交互式成员可确认');
      const payload = ConfirmAssistantActionInputSchema.parse(input.payload);
      const message = await options.repository.findMessageByActionCardId(input.orgId, input.actionId);
      if (!message || !message.pendingActionCard) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Assistant action card "${input.actionId}" not found`, {
          problemCode: 'entry.assistant_action_not_found',
        });
      }
      if (message.ownerMemberId !== input.actorId) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Only the member who initiated the assistant conversation can confirm its action card',
          { problemCode: 'entry.assistant_action_forbidden' },
        );
      }

      const conversation = await options.repository.getConversationById(input.orgId, message.conversationId);
      if (!conversation || Date.parse(conversation.retentionExpiresAt) <= clock().getTime())
        throw new FasrunError(ErrorCodes.NOT_FOUND, '会话已过期。');
      if (conversation.scopeKind === 'work_session') {
        if (
          !options.assertWorkAccess ||
          !conversation.teamId ||
          !conversation.workId ||
          conversation.status !== 'active'
        )
          throw new FasrunError(ErrorCodes.FORBIDDEN, '工作会话不可用');
        await options.assertWorkAccess(input.orgId, input.actorId, conversation.teamId, conversation.workId);
      }
      let card = message.pendingActionCard;
      if (!safeTokenEqual(card.confirmationToken, payload.confirmationToken)) {
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid confirmation token for assistant action card', {
          problemCode: 'entry.assistant_invalid_confirmation_token',
        });
      }
      if (card.status !== 'pending') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Assistant action card "${card.id}" has already been resolved with status "${card.status}"`,
          { problemCode: 'entry.assistant_action_already_resolved', status: card.status },
        );
      }

      const actorDisplay = formatAssistantActorDisplay(input.actorDisplay);
      function notify() {
        if (conversation?.workId)
          options.eventHub?.publish(input.orgId, 'session.action_updated', {
            teamId: conversation.teamId,
            workId: conversation.workId,
            sessionId: conversation.id,
            actionId: input.actionId,
            visibility: 'private_only',
            recipientMemberId: input.actorId,
          });
      }
      async function claim() {
        if (
          options.repository.claimAction &&
          !(await options.repository.claimAction(input.orgId, input.actionId, payload.confirmationToken, input.actorId))
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '操作卡已处理');
      }
      if (payload.decision === 'reject') {
        await claim();
        const rejectedCard: AssistantPendingActionCard = {
          ...card,
          status: 'rejected',
          auditActorDisplay: actorDisplay,
        };
        await options.repository.updateMessageActionCard(input.orgId, message.id, rejectedCard);
        notify();
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, actorDisplay, requestId: input.requestId },
          'entry.assistant_action_rejected',
          {
            actionId: card.id,
            toolName: card.toolName,
            targetObject: card.targetObject,
            source: card.source ?? 'builtin',
            ...(card.employeeId ? { employeeId: card.employeeId } : {}),
            personaId: card.personaId ?? 'general',
            viaAssistant: true,
            actorDisplay,
          },
        );
        return {
          actionId: card.id,
          status: 'rejected',
          kind: card.kind,
          toolName: card.toolName,
          actorDisplay,
          executed: false,
        };
      }

      if (message.untrustedContextBlocked) throw new FasrunError(ErrorCodes.FORBIDDEN, '已隔离不可信指令。');
      if (conversation.contextRef.teamId)
        await options.assertTeamAccess?.(input.orgId, input.actorId, conversation.contextRef.teamId);
      const overrides = payload.overrideParameters ?? {};
      const invalid = (): never => {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请核对操作目标和确认参数。');
      };
      const only = (keys: string[]) => {
        if (Object.keys(overrides).some((k) => !keys.includes(k))) invalid();
      };
      if (payload.workId !== undefined && (card.targetObject !== 'wrk_current' || overrides.workId)) invalid();
      if (card.toolName === 'entry.answer_todo') {
        only(['workId', 'todoId', 'decision', 'selectedOptionId', 'answerText', 'confirmedRisk']);
        const targets = card.parameters.todos as AssistantTodoTarget[] | undefined;
        const target = targets?.find((t) => t.id === (overrides.todoId ?? card.parameters.todoId));
        if (
          !target ||
          (card.parameters.todoId && target.id !== card.parameters.todoId) ||
          (overrides.workId && target.workId !== overrides.workId)
        )
          return invalid();
        card = {
          ...card,
          targetObject: target.id,
          parameters: {
            ...overrides,
            todoId: target.id,
            workId: target.workId,
            teamId: conversation.contextRef.teamId,
          },
        };
      } else if (card.toolName === 'orchestration.start_work') {
        only(['repo']);
        const repo = overrides.repo ?? card.targetObject;
        const repos = card.parameters.repos as string[] | undefined;
        if (!repo || repo === 'repo_required' || (repos && !repos.includes(repo))) invalid();
        card = {
          ...card,
          targetObject: repo,
          parameters: { title: card.parameters.title, teamId: conversation.contextRef.teamId, repo },
        };
      } else if (card.targetObject === 'wrk_current') {
        only(['workId']);
        const workId = payload.workId ?? overrides.workId;
        if (
          !workId ||
          workId === 'wrk_current' ||
          !['orchestration.pause_work', 'orchestration.resume_work', 'orchestration.cancel_work'].includes(
            card.toolName,
          )
        )
          return invalid();
        card = {
          ...card,
          targetObject: workId,
          parameters: { ...card.parameters, workId },
          workbenchUrl: workbenchBaseUrl + '/works/detail?work=' + encodeURIComponent(workId),
        };
      } else only([]);

      // Re-verify caller permission right before executing (NEVER escalate!).
      const personaId = card.personaId ?? 'general';
      await setting(input.orgId, personaId);
      const team = conversation.contextRef.teamId;
      if (team) await options.assertTeamAccess?.(input.orgId, input.actorId, team);
      const scope = {
        orgId: input.orgId,
        actorId: input.actorId,
        actorDisplay,
        workId: conversation.workId ?? undefined,
        employee: await employeeFor(input.orgId, team ?? input.orgId, card.employeeId),
        teamId: team ?? input.orgId,
        requestId: input.requestId,
        personaId,
      };
      let execResult: AssistantActionExecutionResult;
      if (card.source && (card.source !== 'builtin' || Object.hasOwn(card.parameters, 'version'))) {
        execResult = await bus.confirm(scope, card, payload.confirmationToken, claim);
      } else {
        if (
          scope.employee &&
          (!scope.employee.allowedToolNames.includes(card.toolName) ||
            scope.employee.skillPolicies[card.toolName] === 'deny')
        )
          throw new FasrunError(ErrorCodes.FORBIDDEN, '员工未授权');
        await bus.guard(scope, builtin(card.toolName));
        const requiredPermission =
          card.toolName === 'governance.propose_security_policy'
            ? 'policy.propose'
            : card.toolName === 'plugin.propose_approval'
              ? 'plugin.approve'
              : card.toolName === 'orchestration.start_work'
                ? 'work.create'
                : card.toolName === 'entry.answer_todo'
                  ? 'work.answer'
                  : 'work.intervene';
        const permDecision = await options.authorize({
          orgId: input.orgId,
          memberId: input.actorId,
          permission: requiredPermission,
          ...(conversation.contextRef.teamId ? { teamId: conversation.contextRef.teamId } : {}),
          resource: {
            toolName: card.toolName,
            targetObject: card.toolName === 'entry.answer_todo' ? card.parameters.workId : card.targetObject,
          },
        });
        if (!permDecision.allowed) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            permDecision.reason ?? `Missing permission "${requiredPermission}" to confirm "${card.toolName}"`,
            { problemCode: 'entry.assistant_permission_denied', permission: requiredPermission },
          );
        }

        await claim();
        try {
          execResult = await options.executeConfirmedAction({
            actionId: card.id,
            teamId: conversation.contextRef.teamId,
            orgId: input.orgId,
            actorId: input.actorId,
            actorDisplay,
            toolName: card.toolName,
            targetObject: card.targetObject,
            parameters: card.parameters,
            requestId: input.requestId,
          });
        } catch (error) {
          if (error instanceof FasrunError && error.details.problemCode === 'entry.todo_already_resolved') {
            const { resolvedByName, resolvedChannel } = error.details;
            await options.repository.updateMessageActionCard(input.orgId, message.id, {
              ...card,
              status: 'rejected',
              parameters: {
                todoId: card.targetObject,
                workId: card.parameters.workId,
                conflict: { resolvedByName, resolvedChannel },
              },
            });
          }
          throw error;
        }
      }
      const finalStatus = card.kind === 'draft_proposal' ? 'drafted' : 'confirmed';
      const updatedCard: AssistantPendingActionCard = {
        ...card,
        status: finalStatus,
        ...(execResult.result?.syncResults
          ? { parameters: { ...card.parameters, syncResults: execResult.result.syncResults } }
          : {}),
        executedAt: clock().toISOString(),
        auditActorDisplay: actorDisplay,
        ...(execResult.proposalId ? { proposalId: execResult.proposalId } : {}),
        ...(execResult.workbenchUrl ? { workbenchUrl: execResult.workbenchUrl } : {}),
      };
      await options.repository.updateMessageActionCard(input.orgId, message.id, updatedCard);
      notify();

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, actorDisplay, requestId: input.requestId },
        card.kind === 'draft_proposal' ? 'entry.assistant_proposal_drafted' : 'entry.assistant_action_confirmed',
        {
          actionId: card.id,
          kind: card.kind,
          toolName: card.toolName,
          targetObject: card.targetObject,
          source: card.source ?? 'builtin',
          ...(card.employeeId ? { employeeId: card.employeeId } : {}),
          personaId: card.personaId ?? 'general',
          viaAssistant: true,
          actorDisplay,
          ...(execResult.proposalId ? { proposalId: execResult.proposalId } : {}),
        },
      );

      return {
        actionId: card.id,
        status: finalStatus,
        kind: card.kind,
        toolName: card.toolName,
        actorDisplay,
        executed: execResult.executed,
        ...(execResult.proposalId ? { proposalId: execResult.proposalId } : {}),
        ...(updatedCard.workbenchUrl ? { workbenchUrl: updatedCard.workbenchUrl } : {}),
        ...(execResult.result ? { result: execResult.result } : {}),
      };
    },

    async answerFeishuQuestion(input): Promise<FeishuQaResponse> {
      const payload = FeishuQaRequestInputSchema.parse(input.payload);
      if (payload.teamId) await options.assertTeamAccess?.(input.orgId, payload.senderMemberId, payload.teamId);

      const participants =
        payload.chatType === 'group'
          ? [...new Set([payload.senderMemberId, ...payload.participantMemberIds])]
          : [payload.senderMemberId];
      const isGroup = payload.chatType === 'group';

      // Hardcoded read-only boundary in Feishu: NEVER execute write actions; return workbench URL instead (R-entry-008.S2).
      const intent = classifyUserIntent(payload.question);
      if (intent.kind !== 'read_only') {
        const targetPath = intent.workbenchPath ?? '/';
        const workbenchUrl = `${workbenchBaseUrl}${targetPath}`;
        await options.audit.record(
          { orgId: input.orgId, actorId: payload.senderMemberId, requestId: input.requestId },
          'entry.assistant_feishu_write_refused',
          {
            chatType: payload.chatType,
            chatId: payload.chatId,
            requestedTool: intent.toolName ?? 'mutating_action',
            workbenchUrl,
          },
        );
        return {
          chatType: payload.chatType,
          chatId: payload.chatId,
          answer: `飞书渠道仅支持只读问答，严禁直接执行「${intent.actionLabel ?? '写操作'}」。请前往工作台由本人确认执行。`,
          sources: [{ label: '前往工作台执行操作', url: workbenchUrl }],
          writeOperationRefused: true,
          workbenchUrl,
          filteredByGroupIntersection: isGroup,
          participantCount: participants.length,
          redactedItemCount: 0,
          visibleItemIds: [],
        };
      }

      // Query candidates & enforce sender permissions (DM) or strict intersection across ALL group participants (group chat)!

      const teamIds = payload.teamId
        ? [payload.teamId]
        : ((await options.resolveMemberTeamIds?.(input.orgId, payload.senderMemberId)) ?? [
            (await options.resolveMemberTeamId?.(input.orgId, payload.senderMemberId)) ?? input.orgId,
          ]);
      // Exclude teams outside the group's membership intersection before looking up any candidates.
      let sharedTeams = teamIds;
      if (isGroup && options.resolveMemberTeamIds) {
        for (const id of participants) {
          if (id === payload.senderMemberId) continue;
          const allowed = new Set(await options.resolveMemberTeamIds(input.orgId, id));
          sharedTeams = sharedTeams.filter((team) => allowed.has(team));
        }
      }
      const items = new Map<string, { item: AssistantReadableItem; rank: number }>();
      for (const teamId of sharedTeams) {
        const rows = await options.listReadableItems({
          orgId: input.orgId,
          query: payload.question,
          memberId: payload.senderMemberId,
          teamId,
        });
        for (const [rank, item] of rows.entries()) {
          const key = item.entityType + ':' + item.id;
          if ((items.get(key)?.rank ?? Infinity) > rank) items.set(key, { item, rank });
        }
      }
      // Interleave teams so the first team's work list cannot crowd out the next team's matches.
      const candidates = [...items.values()].sort((a, b) => a.rank - b.rank).map((row) => row.item);
      const visibleItems: AssistantReadableItem[] = [];
      let redactedItemCount = 0;

      for (const item of candidates) {
        if (isGroup && item.entityType === 'todo') {
          redactedItemCount++;
          continue;
        }
        let allowedForAll = true;
        for (const memberId of participants) {
          const decision = await options.authorize({
            orgId: input.orgId,
            memberId,
            permission: item.requiredPermission,
            ...(item.teamId !== undefined ? { teamId: item.teamId } : {}),
            resource: { entityType: item.entityType, entityId: item.id },
          });
          if (!decision.allowed) {
            allowedForAll = false;
            break;
          }
        }
        if (allowedForAll) {
          visibleItems.push(item);
        } else {
          redactedItemCount += 1;
        }
      }

      const sources: FeishuQaResponse['sources'][number][] = visibleItems.slice(0, 5).map((item) => ({
        summary: item.summary,
        label: item.title,
        url: item.url.startsWith('http')
          ? item.url
          : `${workbenchBaseUrl}${item.url.startsWith('/') ? '' : '/'}${item.url}`,
        entityType: item.entityType,
        entityId: item.id,
      }));
      if (sources.length === 0) {
        sources.push({ label: 'Fasrun 工作台', url: `${workbenchBaseUrl}/` });
      }

      const answer =
        visibleItems.length > 0
          ? `仅展示当前${isGroup ? '群内所有成员均有权查看' : '您有权查看'}的只读结果（共 ${String(visibleItems.length)} 条）：\n` +
            sources.map((item) => `- ${item.label}：${item.summary ?? ''}`).join('\n')
          : isGroup
            ? '基于群成员有效权限交集过滤，当前没有群内全部成员均可查看的匹配内容。请登录工作台按个人权限查看。'
            : '当前未找到您有权查看的匹配内容，请登录工作台查看更多详情。';

      const usage = estimateTokenUsage(payload.question, answer);
      const teamId = teamIds.length === 1 ? teamIds[0] : undefined;
      if (teamId && options.recordTeamApiUsage) {
        await options.recordTeamApiUsage({
          orgId: input.orgId,
          teamId,
          memberId: payload.senderMemberId,
          callMode: 'team_api',
          provider: defaultProvider,
          model: defaultModel,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          estimatedCostUsd: usage.estimatedCostUsd,
          requestId: input.requestId,
        });
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: payload.senderMemberId, requestId: input.requestId },
        'entry.assistant_feishu_qa_answered',
        {
          chatType: payload.chatType,
          chatId: payload.chatId,
          participantCount: participants.length,
          visibleCount: visibleItems.length,
          redactedItemCount,
          filteredByGroupIntersection: isGroup,
          callMode: 'team_api',
        },
      );

      return {
        chatType: payload.chatType,
        chatId: payload.chatId,
        answer,
        sources,
        writeOperationRefused: false,
        filteredByGroupIntersection: isGroup,
        participantCount: participants.length,
        redactedItemCount,
        workbenchUrl: visibleItems.length === 1 ? sources[0]!.url : workbenchBaseUrl + '/',
        visibleItemIds: visibleItems.map((i) => i.id),
      };
    },

    async purgeExpiredConversations(orgId: string, now?: Date): Promise<number> {
      return options.repository.purgeExpiredConversations(orgId, now ?? clock());
    },
  };
}
