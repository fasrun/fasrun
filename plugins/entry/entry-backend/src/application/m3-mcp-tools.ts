// M3 MCP tools for separated todos and bell notifications (SF-7 T004, D-4, R-entry-004).
import { SEARCH_ENTITY_TYPES, type McpToolDefinition, type SearchEntityType } from '@fasrun/plugin-entry-common';
import type { TodoNotificationService, UnifiedSearchService } from '@fasrun/plugin-entry-node';
import { z } from 'zod';

export function createM3EntryMcpTools(deps: {
  readonly todoNotificationService: TodoNotificationService;
}): readonly McpToolDefinition[] {
  return [
    {
      name: 'entry.list_todos',
      group: 'todo',
      title: 'List Actionable Todos',
      description: 'List pending, completed, or invalidated actionable todos assigned to the caller.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          status: z.enum(['pending', 'completed', 'invalidated']).optional(),
          teamId: z.string().min(1).optional(),
          workId: z.string().min(1).optional(),
        })
        .strict(),
      outputSchema: z.object({
        items: z.array(
          z.object({
            id: z.string(),
            workId: z.string(),
            gateId: z.string(),
            teamId: z.string(),
            kind: z.string(),
            title: z.string(),
            status: z.string(),
            escalationLevel: z.number().int(),
            deadlineAt: z.string().nullable(),
          }),
        ),
        pendingCount: z.number().int(),
      }),
      async execute(input, ctx) {
        const status =
          input['status'] === 'pending' || input['status'] === 'completed' || input['status'] === 'invalidated'
            ? input['status']
            : undefined;
        const teamId = ctx.teamId ?? (typeof input['teamId'] === 'string' ? input['teamId'] : undefined);
        const workId = typeof input['workId'] === 'string' ? input['workId'] : undefined;
        const items = await deps.todoNotificationService.listTodos({
          orgId: ctx.orgId,
          memberId: ctx.principalId,
          ...(status ? { status } : {}),
          ...(teamId ? { teamId } : {}),
          ...(workId ? { workId } : {}),
        });
        return {
          items: items
            .filter((t) => !ctx.visibleTeamIds || ctx.visibleTeamIds.includes(t.teamId))
            .map((t) => ({
              id: t.id,
              workId: t.workId,
              gateId: t.gateId,
              teamId: t.teamId,
              kind: t.kind,
              title: t.title,
              status: t.status,
              escalationLevel: t.escalationLevel,
              deadlineAt: t.deadlineAt,
            })),
          pendingCount: items.filter((t) => t.status === 'pending').length,
        };
      },
    },
    {
      name: 'entry.list_notifications',
      group: 'todo',
      title: 'List Bell Notifications',
      description: 'List structured notifications (separated from todos) with read/saved and channel delivery states.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          unreadOnly: z.boolean().optional(),
          savedOnly: z.boolean().optional(),
        })
        .strict(),
      outputSchema: z.object({
        items: z.array(
          z.object({
            id: z.string(),
            topic: z.string(),
            severity: z.string(),
            title: z.string(),
            summary: z.string(),
            workId: z.string().nullable(),
            readAt: z.string().nullable(),
            savedAt: z.string().nullable(),
            channelDeliveryStatus: z.record(z.string(), z.string()),
          }),
        ),
        unreadCount: z.number().int(),
      }),
      async execute(input, ctx) {
        const items = await deps.todoNotificationService.listNotifications({
          orgId: ctx.orgId,
          recipientMemberId: ctx.principalId,
          ...(ctx.teamId ? { teamId: ctx.teamId, includeOrgWide: true } : {}),
          ...(ctx.visibleTeamIds ? { visibleTeams: [...ctx.visibleTeamIds] } : {}),
          unreadOnly: input['unreadOnly'] === true,
          savedOnly: input['savedOnly'] === true,
        });
        return {
          items: items.map((n) => ({
            id: n.id,
            topic: n.topic,
            severity: n.severity,
            title: n.title,
            summary: n.summary,
            workId: n.workId,
            readAt: n.readAt,
            savedAt: n.savedAt,
            channelDeliveryStatus: { ...n.channelDeliveryStatus },
          })),
          unreadCount: items.filter((n) => n.readAt === null).length,
        };
      },
    },
  ];
}

/** M3 unified cross-domain metadata search MCP tool (`entry.search`) (SF-7 T005, D-5, R-entry-005.S1). */
export function createM3SearchMcpTool(deps: { readonly searchService: UnifiedSearchService }): McpToolDefinition {
  return {
    name: 'entry.search',
    group: 'work',
    title: 'Unified Cross-Domain Metadata Search',
    description:
      'Search metadata across works, executions, specs, repositories, and members using pg_trgm with permission and content-exclusion filtering.',
    permission: 'work.view',
    risk: { readOnly: true, destructive: false, idempotent: true },
    inputSchema: z
      .object({
        query: z.string().min(1),
        entityTypes: z.array(z.enum(SEARCH_ENTITY_TYPES)).optional(),
        teamId: z.string().min(1).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      })
      .strict(),
    outputSchema: z.object({
      query: z.string(),
      totalCount: z.number().int(),
      groups: z.array(
        z.object({
          entityType: z.enum(SEARCH_ENTITY_TYPES),
          count: z.number().int(),
          items: z.array(
            z.object({
              entityType: z.enum(SEARCH_ENTITY_TYPES),
              entityId: z.string(),
              code: z.string(),
              title: z.string(),
              status: z.string(),
              teamId: z.string().nullable(),
              requiredPermission: z.string(),
              score: z.number(),
              providerId: z.string(),
            }),
          ),
        }),
      ),
    }),
    async execute(input, ctx) {
      const entityTypes = Array.isArray(input['entityTypes'])
        ? (input['entityTypes'] as SearchEntityType[])
        : undefined;
      const teamId = ctx.teamId ?? (typeof input['teamId'] === 'string' ? input['teamId'] : undefined);
      const limit = typeof input['limit'] === 'number' ? input['limit'] : undefined;
      return deps.searchService.search({
        orgId: ctx.orgId,
        principalId: ctx.principalId,
        query: String(input['query']),
        ...(entityTypes ? { entityTypes } : {}),
        ...(teamId ? { teamId } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
    },
  };
}
