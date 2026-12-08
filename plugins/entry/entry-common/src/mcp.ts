// MCP 2026-07-28 shared contracts: task handles, work-status mapping, untrusted data tags, human confirmation boundary, and delegated actor formatting (SF-5 T017, D-15, R-entry-002, R-entry-003).
import { z } from 'zod';

export const MCP_PROTOCOL_VERSION_TARGET = '2026-07-28' as const;

export const MCP_TOOL_GROUPS = ['work', 'spec', 'data', 'admin'] as const;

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
