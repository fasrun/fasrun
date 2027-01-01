import { z } from 'zod';
import { INTEGRATION_SECRET_KINDS, type IntegrationProvider, type IntegrationSecretKind } from './integrations.js';

export const ticketFields = [
  'number',
  'title',
  'description',
  'type',
  'priority',
  'assignee',
  'status',
  'linkedWork',
] as const;
export const workStatuses = ['todo', 'in_progress', 'in_review', 'done'] as const;
const text = z.string().trim().min(1).max(100);
export const mappingSchema = z.strictObject({
  fieldMapping: z.record(
    z.enum(ticketFields),
    z.strictObject({ field: text, direction: z.enum(['read', 'both', 'write']) }),
  ),
  teamStatusMapping: z
    .array(z.strictObject({ teamId: text, workStatus: z.enum(workStatuses), ticketStatus: text }))
    .max(500)
    .refine((rows) => new Set(rows.map((r) => r.teamId + '@' + r.workStatus)).size === rows.length),
});
const mappingSampleSchema = z.strictObject({
  title: z.string().trim().min(1).max(500),
  externalKey: text.optional(),
  status: text.optional(),
  priority: text.optional(),
  issueType: text.optional(),
  labels: z.array(text).max(100).optional(),
  teamId: text.optional(),
});
export const mappingPreviewInputSchema = z.strictObject({
  mappings: mappingSchema,
  teamId: text.optional(),
  sample: mappingSampleSchema.optional(),
});
export type MappingPreviewInput = z.infer<typeof mappingPreviewInputSchema>;
export interface MappingPreviewResult {
  sourceKind: 'recent_inbox_event' | 'custom_sample' | 'builtin_sample';
  sourceSample: z.infer<typeof mappingSampleSchema>;
  mappedWork: {
    title: string;
    workType: string;
    priority: string;
    labels: string[];
    fasrunStatus: (typeof workStatuses)[number];
    mappedTeamId: string | null;
  };
  warnings: string[];
}
export type ConnectorMappings = z.infer<typeof mappingSchema>;
export function defaultMappings(provider: IntegrationProvider): ConnectorMappings {
  const jira = provider === 'jira';
  const fields = jira
    ? ['key', 'summary', 'description', 'issuetype', 'priority', 'assignee', 'status', 'issuelinks']
    : ['number', 'title', 'body', 'type', 'labels', 'assignees', 'state', 'linkedWork'];
  return {
    fieldMapping: Object.fromEntries(
      ticketFields.map((key, index) => [
        key,
        { field: fields[index], direction: key === 'status' ? 'both' : key === 'linkedWork' ? 'write' : 'read' },
      ]),
    ) as ConnectorMappings['fieldMapping'],
    teamStatusMapping: workStatuses.map((workStatus, index) => ({
      teamId: 'default',
      workStatus,
      ticketStatus: jira
        ? ['To Do', 'In Progress', 'In Review', 'Done'][index]!
        : workStatus === 'done'
          ? 'closed'
          : 'open',
    })),
  };
}
export const rotationSchema = z
  .strictObject({
    secretKind: z.enum(INTEGRATION_SECRET_KINDS),
    secret: z.string().trim().min(1).max(16384),
  })
  .refine((v) => v.secretKind !== 'webhook_secret' || v.secret.length >= 16);
export type RotationInput = z.infer<typeof rotationSchema>;
export interface ConnectorMetrics {
  totalCount: number;
  healthyCount: number;
  inboundEvents24h: number;
  medianLatencyMs: number | null;
  failedRetries24h: number;
  gatewaySecretsCount: number;
  lastRotatedAt: string | null;
  executorSecretsCount: 0;
}
export const connectorPolicies = z.strictObject({ readOnly: z.boolean(), reconciliation: z.boolean() });
export type ConnectorPolicies = z.infer<typeof connectorPolicies>;
export const registrationOptions = {
  testOnly: z.boolean().optional(),
  policies: connectorPolicies.optional(),
  mappings: mappingSchema.optional(),
};
export function registrationConfig(input: {
  policies?: ConnectorPolicies | undefined;
  mappings?: ConnectorMappings | undefined;
}) {
  return { ...input.mappings, ...(input.policies ? { policies: input.policies } : {}) };
}
export const connectorSettings = z.strictObject({
  name: z.string().trim().min(1).max(120),
  scope: z.array(z.string().trim().min(1).max(256)).min(1).max(50),
  policies: connectorPolicies,
  mappings: mappingSchema.optional(),
  version: z.number().int().positive().optional(),
  replacement: rotationSchema.optional(),
});
export type ConnectorSettings = z.infer<typeof connectorSettings>;
export const checkHistory = z
  .array(
    z.object({
      at: z.iso.datetime(),
      status: z.enum(['healthy', 'degraded']),
      source: z.enum(['scheduled', 'manual', 'registration']).optional(),
      durationMs: z.number().nonnegative().optional(),
      transient: z.boolean().optional(),
    }),
  )
  .max(10);
export interface ConnectorDetails extends ConnectorMappings {
  version?: number;
  policies?: ConnectorPolicies;
  checks?: z.infer<typeof checkHistory>;
  recentEvents?: Array<NonNullable<ConnectorDetails['lastEvent']>>;
  lastIssueSyncAt?: string;
  lastRepositorySyncAt?: string;
  eventCount24h?: number;
  eventMedianMs?: number | null;
  lastRotatedAt: string | null;
  credentials: readonly { secretKind: IntegrationSecretKind; keyFingerprint: string; lastRotatedAt: string | null }[];
  lastEvent: { receivedAt: string; eventType: string; status: string } | null;
}

// Keep provider identity, repository and thread routing independent of editable ticket content.
export function inboundTicketMapping(config?: Readonly<Record<string, unknown>>) {
  const parsed = mappingSchema.safeParse({
    fieldMapping: config?.fieldMapping,
    teamStatusMapping: config?.teamStatusMapping,
  });
  const mappings = parsed.data;
  return {
    field(key: (typeof ticketFields)[number], fallback: string) {
      const entry = mappings?.fieldMapping[key];
      return entry?.direction === 'write' ? '' : (entry?.field ?? fallback);
    },
    status(value: string) {
      if (!mappings || mappings.fieldMapping.status.direction === 'write') return undefined;
      const matches = mappings.teamStatusMapping.filter(
        (row) => row.ticketStatus.toLowerCase() === value.trim().toLowerCase(),
      );
      return (matches.find((row) => row.teamId === config?.teamId) ?? matches.find((row) => row.teamId === 'default'))
        ?.workStatus;
    },
  };
}
