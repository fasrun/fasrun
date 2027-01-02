import { ErrorCodes, FasrunError, redactSecretString } from '@fasrun/contracts-core';
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { AssistantPendingActionCard, AssistantSourceLink } from '@fasrun/plugin-entry-common';
import type { AssistantToolBus, ToolScope } from './assistant-tool-bus.js';
export interface AssistantModelRequest {
  orgId: string;
  teamId: string;
  provider: string;
  model: string;
  message: string;
  history?: readonly { role: 'user' | 'assistant'; content: string; authorLabel?: string }[];
  context: string;
  toolSpecs: Awaited<ReturnType<AssistantToolBus['listToolSpecs']>>;
  results: { index: number; name: string; args: Record<string, unknown>; content: string }[];
}
export type AssistantModelProvider = (
  request: AssistantModelRequest,
) => Promise<
  | { invalidArguments?: string; content?: string; toolCalls?: { name: string; args: Record<string, unknown> }[] }
  | undefined
>;
export async function callAssistantModel(
  model: AssistantModelProvider,
  bus: AssistantToolBus,
  audit: AuditService,
  scope: ToolScope,
  input: Pick<AssistantModelRequest, 'provider' | 'model' | 'message' | 'context' | 'history'>,
  sources: AssistantSourceLink[],
) {
  const { orgId, actorId, requestId, teamId, personaId } = scope;
  const toolSpecs = await bus.listToolSpecs(scope);
  const results: AssistantModelRequest['results'] = [];
  let card: AssistantPendingActionCard | null = null;
  for (let turn = 0; turn <= 3; turn++) {
    const response = await model({
      ...input,
      orgId,
      teamId,
      results: [...results],
      toolSpecs: results.length === 3 ? [] : toolSpecs,
    });
    if (!response) return;
    if (response.invalidArguments !== undefined) {
      const spec = toolSpecs.find((t) => t.name === response.invalidArguments);
      await audit.record({ orgId, actorId, requestId }, 'entry.assistant_tool_rejected', {
        personaId,
        teamId,
        employeeId: scope.employee?.id,
        toolName: spec?.name ?? 'unlisted',
        reason: 'invalid_arguments',
      });
      return { card, content: '模型返回的工具参数格式无效，已拦截本次调用，请重试。' };
    }
    if (!response.toolCalls?.length) return { card, content: redactSecretString(response.content ?? '') };
    for (const { name, args } of response.toolCalls) {
      if (results.length >= 3) return { card, content: '已达到本轮 3 次工具调用上限。' };
      const spec = toolSpecs.find((t) => t.name === name);
      try {
        if (!spec || !args || Array.isArray(args) || typeof args !== 'object' || JSON.stringify(args).length > 4000)
          throw new FasrunError(ErrorCodes.FORBIDDEN, '工具不可用');
        const result = await bus.invoke(scope, name, args);
        if (result.card) {
          card = result.card;
          return { card, content: result.content };
        }
        results.push({ index: toolSpecs.indexOf(spec), name, args, content: result.content });
        sources.push({ label: '工具 · ' + spec.title, entityType: 'tool', entityId: name, url: sources[0]!.url });
      } catch (err) {
        await audit.record({ orgId, actorId, requestId }, 'entry.assistant_tool_rejected', {
          personaId,
          teamId,
          toolName: spec?.name ?? 'unlisted',
          source: spec?.source,
          employeeId: scope.employee?.id,
        });
        if (err instanceof FasrunError && err.platformCode === ErrorCodes.FORBIDDEN) throw err;
        throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '工具调用失败');
      }
    }
  }
}
