import { z } from 'zod';
import {
  workStatuses,
  type ConnectorMappings,
  type MappingPreviewInput,
  type MappingPreviewResult,
} from './connector-management.js';
import { matchesIntegrationScope } from './integration-scope.js';

export interface ExternalSourceSchemaField {
  name: string;
  type: 'string' | 'number' | 'enum' | 'array';
  enumValues?: readonly string[];
  readOnly: boolean;
}
const key = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .regex(/^[\p{L}\p{N}_.:-]+(?:\/[\p{L}\p{N}_.-]+)*$/u);
export const ExternalSourceTeamBindingSchema = z.strictObject({
  teamId: z.string().regex(/^[\w-]{1,120}$/),
  projectOrBoardKey: key,
  viewId: key.optional(),
  filterLabel: z.string().trim().min(1).max(100).optional(),
  conflictPolicy: z.enum(['fasrun_wins', 'external_wins', 'manual_review']).optional(),
  statusOverrides: z.partialRecord(z.enum(workStatuses), z.string().trim().min(1).max(100)).optional(),
});
export type ExternalSourceTeamBinding = z.infer<typeof ExternalSourceTeamBindingSchema>;
export function authorizedBinding(scope: readonly string[], teamId: string, raw: unknown) {
  const b = ExternalSourceTeamBindingSchema.safeParse(raw).data;
  return b && b.teamId === teamId && matchesIntegrationScope(scope, b.projectOrBoardKey) ? b : undefined;
}
export function withTeamOverrides(m: ConnectorMappings, b: ExternalSourceTeamBinding): ConnectorMappings {
  const rows = m.teamStatusMapping.filter((r) => r.teamId !== b.teamId || !b.statusOverrides?.[r.workStatus]);
  for (const workStatus of workStatuses) {
    const ticketStatus = b.statusOverrides?.[workStatus];
    if (ticketStatus) rows.push({ teamId: b.teamId, workStatus, ticketStatus });
  }
  return { ...m, teamStatusMapping: rows };
}
interface Delta {
  items: readonly unknown[];
  cursor?: string;
}
export interface ExternalSourceContext<T extends Delta = Delta> {
  orgId: string;
  integrationId: string;
  teamId?: string;
  recent?: Record<string, unknown>;
  pull?: (cursor?: string) => Promise<T>;
  push?: (update: Readonly<Record<string, unknown>>) => Promise<void>;
}
export interface ExternalSourceContract {
  discoverSchema(ctx: ExternalSourceContext): readonly ExternalSourceSchemaField[];
  previewMapping(ctx: ExternalSourceContext, draft: MappingPreviewInput): MappingPreviewResult;
  pullDelta<T extends Delta = Delta>(ctx: ExternalSourceContext<T>, cursor?: string): Promise<T>;
  pushBack(ctx: ExternalSourceContext, update: Readonly<Record<string, unknown>>): Promise<void>;
  isTransient(error: unknown): boolean;
}
