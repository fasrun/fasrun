// M4 MCP tools: `entry.answer_todo`, `entry.search_docs`, plus optional knowledge/spec read tools (SF-8 T008, D-8, R-entry-007.S2, TC-MCP-003).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DOC_CATEGORIES,
  DocsSearchResponseSchema,
  McpTodoAnswerResultSchema,
  type McpToolDefinition,
  type McpToolExecutionContext,
} from '@fasrun/plugin-entry-common';
import type { DocsService, TodoNotificationService } from '@fasrun/plugin-entry-node';
import { z } from 'zod';
import { canHandleTodo, type CanResolveTodo } from './todo-notification-service.js';

export interface M4McpToolDependencies {
  readonly canResolveTodo?: CanResolveTodo;
  readonly todoNotificationService?: TodoNotificationService;
  readonly docsService: DocsService;
  readonly listGuidelines?: (
    orgId: string,
    ctx: McpToolExecutionContext,
  ) => Promise<
    readonly {
      readonly id: string;
      readonly title: string;
      readonly category: string;
      readonly status: string;
    }[]
  >;
  readonly listSpecDrifts?: (
    orgId: string,
    ctx: McpToolExecutionContext,
  ) => Promise<
    readonly {
      readonly id: string;
      readonly source: string;
      readonly capability: string;
      readonly title: string;
      readonly status: string;
    }[]
  >;
}

/**
 * Creates M4 MCP tools across `todo`, `knowledge`, and `spec` groups:
 * - `entry.answer_todo` (group `todo`): resolves a pending todo with canonical CLI/MCP contract parity.
 * - `entry.search_docs` (group `knowledge`): searches versioned Fasrun documentation & `llms.txt`/`llms-full.txt`.
 * - Optional read-only `knowledge.list_guidelines` (group `knowledge`) and `spec.list_drifts` (group `spec`).
 */
export function createM4McpTools(deps: M4McpToolDependencies): readonly McpToolDefinition[] {
  const tools: McpToolDefinition[] = [];

  if (deps.todoNotificationService) {
    const todoSvc = deps.todoNotificationService;
    tools.push({
      name: 'entry.answer_todo',
      group: 'todo',
      title: 'Answer or Resolve Actionable Todo',
      description:
        'Resolve a pending actionable todo by selecting an option, adopting the recommendation, or providing a clarification answer.',
      permission: 'work.answer',
      risk: { readOnly: false, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          todoId: z.string().min(1),
          selectedOptionId: z.string().min(1).optional(),
          answerText: z.string().min(1).optional(),
          decision: z.enum(['approve', 'reject', 'adopt_recommendation', 'answer']).optional(),
          adoptRecommended: z.boolean().optional(),
        })
        .strict(),
      outputSchema: McpTodoAnswerResultSchema,
      async execute(input, ctx) {
        const todoId = String(input['todoId']);
        const selectedOptionId = typeof input['selectedOptionId'] === 'string' ? input['selectedOptionId'] : undefined;
        const answerText = typeof input['answerText'] === 'string' ? input['answerText'] : undefined;
        const adoptRecommended = input['adoptRecommended'] === true;
        const explicitDecision =
          input['decision'] === 'approve' ||
          input['decision'] === 'reject' ||
          input['decision'] === 'adopt_recommendation' ||
          input['decision'] === 'answer'
            ? input['decision']
            : undefined;
        const decision = explicitDecision ?? (adoptRecommended ? 'adopt_recommendation' : 'answer');

        if (!selectedOptionId && !answerText && !adoptRecommended && !explicitDecision) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            'At least one of selectedOptionId, answerText, adoptRecommended, or decision is required',
            { problemCode: 'entry.todo_answer_missing_input' },
          );
        }

        const todo = await todoSvc.getTodo(ctx.orgId, todoId);
        if (
          !todo ||
          (ctx.teamId && ctx.teamId !== todo.teamId) ||
          (ctx.visibleTeamIds && !ctx.visibleTeamIds.includes(todo.teamId)) ||
          !(await canHandleTodo(ctx.orgId, todo, ctx.principalId, deps.canResolveTodo))
        )
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'Todo not assigned in this team', {
            problemCode: 'identity.scope_forbidden',
          });
        const resolved = await todoSvc.resolveTodo({
          orgId: ctx.orgId,
          todoId,
          actorId: ctx.principalId,
          actorName: ctx.actorDisplay,
          channel: 'mcp',
          ...(selectedOptionId ? { selectedOptionId } : {}),
          ...(answerText !== undefined ? { answerText } : {}),
          decision,
          requestId: ctx.requestId,
        });
        const primary = resolved.resolvedTodos.find((t) => t.id === todoId) ?? resolved.resolvedTodos[0];
        if (!primary) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Todo "${todoId}" not found`);
        }

        return {
          todoId: primary.id,
          workId: primary.workId,
          gateId: primary.gateId,
          title: primary.title,
          status: primary.status,
          resolvedBy: primary.resolvedByName ?? primary.resolvedBy ?? null,
          resolvedChannel: primary.resolvedChannel ?? 'mcp',
          actorDisplay: ctx.actorDisplay,
          syncResults: resolved.syncResults.map((s) => ({
            channel: s.channel,
            synced: s.synced,
            ...(s.error !== undefined ? { error: s.error } : {}),
          })),
        };
      },
    });
  }

  tools.push({
    name: 'entry.search_docs',
    group: 'knowledge',
    title: 'Search Versioned Product Documentation',
    description:
      'Search current versioned Fasrun documentation (overview, capabilities, OpenAPI, authentication, MCP, CLI, error codes, and Agent Skills).',
    permission: 'work.view',
    risk: { readOnly: true, destructive: false, idempotent: true },
    inputSchema: z
      .object({
        query: z.string().min(1),
        category: z.enum(DOC_CATEGORIES).optional(),
        version: z.string().min(1).optional(),
        limit: z.number().int().min(1).max(20).optional(),
      })
      .strict(),
    outputSchema: DocsSearchResponseSchema,
    execute(input) {
      const category =
        typeof input['category'] === 'string' && (DOC_CATEGORIES as readonly string[]).includes(input['category'])
          ? (input['category'] as (typeof DOC_CATEGORIES)[number])
          : undefined;
      const version = typeof input['version'] === 'string' ? input['version'] : undefined;
      const limit = typeof input['limit'] === 'number' ? input['limit'] : undefined;
      return Promise.resolve(
        deps.docsService.searchDocs({
          query: String(input['query']),
          ...(category ? { category } : {}),
          ...(version ? { version } : {}),
          ...(limit !== undefined ? { limit } : {}),
        }),
      );
    },
  });

  if (deps.listGuidelines) {
    const listGuidelines = deps.listGuidelines;
    tools.push({
      name: 'knowledge.list_guidelines',
      group: 'knowledge',
      title: 'List Organization Guidelines',
      description: 'List active engineering guidelines and knowledge standards for the current organization.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({
        items: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            category: z.string(),
            status: z.string(),
          }),
        ),
        totalCount: z.number().int(),
      }),
      async execute(_input, ctx) {
        const items = await listGuidelines(ctx.orgId, ctx);
        return { items: [...items], totalCount: items.length };
      },
    });
  }

  if (deps.listSpecDrifts) {
    const listSpecDrifts = deps.listSpecDrifts;
    tools.push({
      name: 'spec.list_drifts',
      group: 'spec',
      title: 'List Spec Drift Findings',
      description: 'List detected 3-source specification drift findings for the current organization.',
      permission: 'spec.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({
        items: z.array(
          z.object({
            id: z.string(),
            source: z.string(),
            capability: z.string(),
            title: z.string(),
            status: z.string(),
          }),
        ),
        totalCount: z.number().int(),
      }),
      async execute(_input, ctx) {
        const items = await listSpecDrifts(ctx.orgId, ctx);
        return { items: [...items], totalCount: items.length };
      },
    });
  }

  return tools;
}
