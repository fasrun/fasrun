import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { ErrorCodes, FasrunError, newId, redactSecretString } from '@fasrun/contracts-core';
import {
  ASSISTANT_PERSONAS,
  detectUntrustedInjectionAttempt,
  formatAssistantActorDisplay,
  wrapUntrustedAssistantContext,
  type AssistantPendingActionCard,
  type AssistantPersonaId,
  type CustomAssistantEmployee,
} from '@fasrun/plugin-entry-common';
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { AssistantAuthzInput } from './assistant-service.js';

export function safeTokenEqual(expected: string, actual: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(expected), digest(actual));
}

export interface ToolScope {
  workId?: string | undefined;
  employee?: CustomAssistantEmployee | undefined;
  orgId: string;
  teamId: string;
  actorId: string;
  actorDisplay: string;
  requestId: string;
  personaId: AssistantPersonaId;
}
export interface AssistantTool {
  description?: string;
  inputJsonSchema?: Record<string, unknown>;
  source: 'builtin' | 'plugin' | 'mcp' | 'workflow';
  name: string;
  title: string;
  categories: readonly string[];
  permissions: readonly string[];
  readOnly: boolean;
  version: string;
  requiresSecondApprover?: boolean;
  estimatedCostUsd?: number;
  validateConfirmation?: (args: Record<string, unknown>) => Promise<void>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}
export type AssistantTools = (scope: ToolScope) => Promise<readonly AssistantTool[]>;
function denied(): never {
  throw new FasrunError(ErrorCodes.FORBIDDEN, '当前分身或成员无权调用该工具');
}
const sensitive =
  /^(?:token|auth|apiKey|key)$|secret|password|passwd|refresh[_-]?token|authorization|cookie|credential|api[_-]?key|access[_-]?token|private[_-]?key|confirmationToken|waitToken|stack/i;
function validateArgs(value: unknown, depth = 0): void {
  if (depth > 16) denied();
  if (typeof value === 'string') {
    if (
      detectUntrustedInjectionAttempt(value) ||
      redactSecretString(value) !== value ||
      /Bearer\s+|sk-[\w-]{8}|(?:token|secret|password|api[_-]?key)\s*[:=]/i.test(value)
    )
      denied();
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (
        sensitive.test(k) ||
        /^(?:orgId|teamId|memberId|principalId|actorId|__proto__|constructor|prototype)$/i.test(k)
      )
        denied();
      validateArgs(v, depth + 1);
    }
  }
}
export function isolatedResult(value: unknown, source: string) {
  const text = (
    JSON.stringify(value, (key, v: unknown) => {
      if (sensitive.test(key)) return '[REDACTED]';
      if (v && typeof v === 'object' && Object.values(v).includes('personal_subscription')) return '[个人订阅]';
      if (typeof v === 'string' && /Bearer\s|(?:token|secret|password|key)\s*[:=]|sk-[\w-]{8}/i.test(v))
        return '[REDACTED]';
      return typeof v === 'string' ? redactSecretString(v) : v;
    }) ?? ''
  ).slice(0, 8000);
  return wrapUntrustedAssistantContext(detectUntrustedInjectionAttempt(text) ? '外部指令已隔离' : text, source);
}
export function createAssistantToolBus(opts: {
  tools?: AssistantTools | undefined;
  audit: AuditService;
  authorize: (input: AssistantAuthzInput) => Promise<{ allowed: boolean }>;
}) {
  async function guard(
    s: ToolScope,
    tool?: Pick<AssistantTool, 'readOnly' | 'categories' | 'permissions' | 'requiresSecondApprover'>,
  ) {
    const p = ASSISTANT_PERSONAS.find((x) => x.id === s.personaId);
    if (
      !p ||
      (tool &&
        (((p.readOnlyOnly || s.employee?.readOnlyOnly) && (!tool.readOnly || tool.requiresSecondApprover)) ||
          (!p.allowedToolCategories.includes('*') &&
            !tool.categories.some((c) => p.allowedToolCategories.includes(c)))))
    )
      denied();
    const permissions = new Set(tool?.permissions);
    if (p.requiredPermission) permissions.add(p.requiredPermission);
    for (const permission of permissions)
      if (
        !permission ||
        permission === 'public' ||
        !(await opts.authorize({ orgId: s.orgId, memberId: s.actorId, permission, teamId: s.teamId })).allowed
      )
        denied();
  }
  function policy(t: AssistantTool, employee?: CustomAssistantEmployee) {
    if (
      employee &&
      (!employee.enabled || !employee.allowedToolNames.includes(t.name) || employee.skillPolicies[t.name] === 'deny')
    )
      return 'deny';
    if (!t.readOnly || t.requiresSecondApprover || employee?.skillPolicies[t.name] === 'ask') return 'ask';
    return 'allow';
  }
  async function listToolSpecs(s: ToolScope, employeeConfig = s.employee) {
    await guard(s);
    if (!s.teamId || s.orgId === s.teamId) return [];
    const visible = [];
    const tools = (await opts.tools?.(s)) ?? [];
    for (const t of tools) {
      const effective = policy(t, employeeConfig);
      if (!t.permissions.length || effective === 'deny' || tools.filter((a) => a.name === t.name).length !== 1)
        continue;
      try {
        await guard({ ...s, employee: employeeConfig }, t);
      } catch (error) {
        if (error instanceof FasrunError && error.platformCode === ErrorCodes.FORBIDDEN) continue;
        throw error;
      }
      visible.push({
        name: t.name,
        title: t.title,
        description: t.description ?? t.title,
        source: t.source,
        readOnly: t.readOnly,
        categories: t.categories,
        requiresSecondApprover: !!t.requiresSecondApprover,
        inputJsonSchema: t.inputJsonSchema ?? { type: 'object' },
        policy: effective,
      });
    }
    return visible;
  }
  async function list(s: ToolScope) {
    return (await listToolSpecs(s)).map(
      (t) => '/tool ' + t.name + ' {} · ' + (t.policy === 'allow' ? '只读' : '需确认'),
    );
  }
  async function lookup(s: ToolScope, name: string) {
    await guard(s);
    const matches = ((await opts.tools?.(s)) ?? []).filter((t) => t.name === name);
    const tool = matches[0];
    if (!tool || matches.length !== 1 || !tool.permissions.length || !s.teamId || s.teamId === s.orgId) denied();
    if (policy(tool, s.employee) === 'deny') denied();
    await guard(s, tool);
    return tool;
  }
  async function invoke(s: ToolScope, name: string, args: Record<string, unknown>) {
    const t = await lookup(s, name);
    validateArgs(args);
    if (policy(t, s.employee) === 'ask') {
      const card: AssistantPendingActionCard = {
        id: newId('apa'),
        source: t.source,
        personaId: s.personaId,
        ...(s.employee ? { employeeId: s.employee.id } : {}),
        kind: t.requiresSecondApprover ? 'draft_proposal' : 'confirm_action',
        toolName: t.name,
        actionLabel: t.title,
        targetObject: t.name,
        parameters: { args, version: t.version, teamId: s.teamId },
        estimatedCostUsd: t.estimatedCostUsd ?? 0.001,
        confirmationToken: 'cnf_' + randomBytes(16).toString('hex'),
        requiresSecondApprover: !!t.requiresSecondApprover,
        status: 'pending',
      };
      return {
        source: t.source,
        card,
        content: t.requiresSecondApprover
          ? '该操作需双人复核，请前往原审批流程办理，助手不能直接执行。'
          : '已生成操作确认卡片，确认前不会执行。',
      };
    }
    const result = await t.execute(args);
    await opts.audit.record(
      {
        orgId: s.orgId,
        actorId: s.actorId,
        requestId: s.requestId,
        actorDisplay: formatAssistantActorDisplay(s.actorDisplay),
      },
      'entry.assistant_tool_read',
      {
        source: t.source,
        toolName: t.name,
        personaId: s.personaId,
        teamId: s.teamId,
        ...(s.employee ? { employeeId: s.employee.id } : {}),
      },
    );
    return { source: t.source, card: null, content: isolatedResult(result, t.source) };
  }
  // Only used with an owner-checked card loaded from the server repository.
  async function confirm(s: ToolScope, card: AssistantPendingActionCard, token: string, claim: () => Promise<void>) {
    if (
      card.status !== 'pending' ||
      !token ||
      !safeTokenEqual(card.confirmationToken, token) ||
      card.personaId !== s.personaId ||
      card.parameters.teamId !== s.teamId
    )
      denied();
    const t = await lookup(s, card.toolName);
    if (
      policy(t, s.employee) !== 'ask' ||
      card.employeeId !== s.employee?.id ||
      t.version !== card.parameters.version ||
      t.source !== card.source ||
      t.requiresSecondApprover ||
      card.requiresSecondApprover
    )
      denied();
    const args = card.parameters.args as Record<string, unknown>;
    await t.validateConfirmation?.(args);
    await claim();
    await t.execute(args);
    return { executed: true };
  }
  return { guard, invoke, confirm, list, listToolSpecs };
}

export type AssistantToolBus = ReturnType<typeof createAssistantToolBus>;
