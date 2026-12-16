// MCP 2026-07-28 shared contracts: task handles, work-status mapping, untrusted data tags, human confirmation boundary, and delegated actor formatting (SF-5 T017, D-15, R-entry-002, R-entry-003).
import { z } from 'zod';

export const MCP_PROTOCOL_VERSION_TARGET = '2026-07-28' as const;

export const MCP_TOOL_GROUPS = ['work', 'spec', 'todo', 'knowledge', 'data', 'admin'] as const;

export const MCP_DEFAULT_EXPOSED_GROUPS = ['work', 'spec', 'todo', 'knowledge', 'data'] as const;

export const McpTaskStatusSchema = z.enum(['working', 'input_required', 'completed', 'failed', 'cancelled']);
export type McpTaskStatus = z.infer<typeof McpTaskStatusSchema>;

export const McpTaskHandleSchema = z.object({
  taskId: z.string().min(1),
  status: McpTaskStatusSchema,
  workStatus: z.string().min(1),
  statusMessage: z.string().optional(),
  pollIntervalMs: z.number().int().positive(),
  workbenchUrl: z.string().url().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type McpTaskHandle = z.infer<typeof McpTaskHandleSchema>;

export const UntrustedTaggedValueSchema = z.object({
  value: z.unknown(),
  trust: z.literal('untrusted'),
  source: z.string().min(1),
});
export type UntrustedTaggedValue<T = unknown> = {
  readonly value: T;
  readonly trust: 'untrusted';
  readonly source: string;
};

export const HumanConfirmationRequiredSchema = z.object({
  status: z.literal('input_required'),
  requiresHumanConfirmation: z.literal(true),
  action: z.string().min(1),
  resourceId: z.string().min(1),
  workbenchUrl: z.string().url(),
  message: z.string().min(1),
});
export type HumanConfirmationRequired = z.infer<typeof HumanConfirmationRequiredSchema>;

/**
 * Maps orchestration `WorkStatus` strictly into MCP long-running task handle status (R-entry-003.S1).
 */
export function mapWorkStatusToMcpTaskStatus(workStatus: string): McpTaskStatus {
  switch (workStatus) {
    case 'pending':
    case 'front_running':
    case 'executing':
    case 'running':
    case 'queued':
      return 'working';
    case 'waiting_human_gate':
    case 'needs_human':
    case 'awaiting_review':
    case 'awaiting_input':
    case 'in_review':
      return 'input_required';
    case 'completed':
    case 'done':
      return 'completed';
    case 'failed':
      return 'failed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    default:
      return 'working';
  }
}

/**
 * Wraps an untrusted ticket/external field with an explicit untrusted trust label (R-entry-002.S2).
 */
export function tagUntrustedField<T>(value: T, source: string): UntrustedTaggedValue<T> {
  return {
    value,
    trust: 'untrusted',
    source,
  };
}

/**
 * Formats actor display for audit and timeline entries: "<成员> 经 <客户端名>" when delegated via OAuth client (R-entry-003.S2).
 */
export function formatDelegatedActorDisplay(memberDisplay: string, oauthClientName?: string): string {
  const cleanMember = memberDisplay.trim();
  const cleanClient = oauthClientName?.trim();
  if (!cleanClient) return cleanMember;
  if (cleanMember.endsWith(` 经 ${cleanClient}`)) return cleanMember;
  return `${cleanMember} 经 ${cleanClient}`;
}

/** Shared canonical result for `orchestration.start_work` MCP tool and `fasrun work start --json` (SF-8 D-8, R-entry-007.S2). */
export const McpWorkStartResultSchema = z.object({
  task: McpTaskHandleSchema,
  work: z.object({
    id: z.string(),
    projectId: z.string(),
    teamId: z.string().nullable().optional(),
    repo: z.string().nullable().optional(),
    title: z.string(),
    workType: z.string().optional(),
    status: z.string(),
    phase: z.string(),
  }),
  actorDisplay: z.string(),
});
export type McpWorkStartResult = z.infer<typeof McpWorkStartResultSchema>;

/** Shared canonical result for `orchestration.get_work` MCP tool and `fasrun work status --json` (SF-8 D-8, R-entry-007.S2). */
export const McpWorkStatusResultSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  teamId: z.string().nullable().optional(),
  repo: z.string().nullable().optional(),
  title: z.string(),
  workType: z.string().optional(),
  status: z.string(),
  phase: z.string(),
  task: McpTaskHandleSchema,
  ticketTitle: UntrustedTaggedValueSchema.optional(),
  ticketBody: UntrustedTaggedValueSchema.optional(),
  externalFields: UntrustedTaggedValueSchema.optional(),
});
export type McpWorkStatusResult = z.infer<typeof McpWorkStatusResultSchema>;

/** Shared canonical result for `entry.answer_todo` MCP tool and `fasrun todo answer --json` (SF-8 D-8, R-entry-007.S2). */
export const McpTodoAnswerResultSchema = z.object({
  todoId: z.string(),
  workId: z.string(),
  gateId: z.string(),
  title: z.string(),
  status: z.string(),
  resolvedBy: z.string().nullable(),
  resolvedChannel: z.string().nullable(),
  actorDisplay: z.string(),
  syncResults: z.array(
    z.object({
      channel: z.enum(['feishu', 'github']),
      synced: z.boolean(),
      error: z.string().optional(),
    }),
  ),
});
export type McpTodoAnswerResult = z.infer<typeof McpTodoAnswerResultSchema>;

export const DOC_CATEGORIES = [
  'overview',
  'capabilities',
  'openapi',
  'auth',
  'errors',
  'mcp',
  'cli',
  'skills',
] as const;
export type DocCategory = (typeof DOC_CATEGORIES)[number];

export const DocEntrySchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  category: z.enum(DOC_CATEGORIES),
  version: z.string().min(1),
  path: z.string().min(1),
  summary: z.string().min(1),
  keywords: z.array(z.string()),
  content: z.string().min(1),
});
export type DocEntry = z.infer<typeof DocEntrySchema>;

export const DocsSearchInputSchema = z
  .object({
    query: z.string().min(1),
    category: z.enum(DOC_CATEGORIES).optional(),
    version: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(20).optional(),
  })
  .strict();
export type DocsSearchInput = z.infer<typeof DocsSearchInputSchema>;

export const DocsSearchHitSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  category: z.enum(DOC_CATEGORIES),
  version: z.string(),
  path: z.string(),
  summary: z.string(),
  snippet: z.string(),
  score: z.number(),
});
export type DocsSearchHit = z.infer<typeof DocsSearchHitSchema>;

export const DocsSearchResponseSchema = z.object({
  query: z.string(),
  version: z.string(),
  totalCount: z.number().int(),
  items: z.array(DocsSearchHitSchema),
});
export type DocsSearchResponse = z.infer<typeof DocsSearchResponseSchema>;

export interface LlmsDocArtifacts {
  readonly version: string;
  readonly llmsTxt: string;
  readonly llmsFullTxt: string;
  readonly entries: readonly DocEntry[];
}
