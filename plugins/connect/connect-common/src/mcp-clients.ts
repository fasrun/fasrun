import type { ConnectorDetails, ConnectorMetrics } from './connector-management.js';
// C9 external integration health summary & MCP pre-registered OAuth client contracts (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import { z } from 'zod';
import type { IntegrationHealthStatus, IntegrationProvider } from './integrations.js';
import type { ReconciliationRunStatus } from './writeback.js';

export const MCP_CLIENT_GROUPS = ['work', 'spec', 'todo', 'knowledge', 'data', 'admin'] as const;
export type McpClientGroup = (typeof MCP_CLIENT_GROUPS)[number];

export interface McpClientRegistration {
  readonly id: string;
  readonly orgId: string;
  readonly clientId: string;
  readonly name: string;
  readonly description: string | null;
  readonly allowedScopes: readonly string[];
  readonly allowedGroups: readonly McpClientGroup[];
  readonly redirectUris: readonly string[];
  readonly enabled: boolean;
  readonly disabledAt: string | null;
  readonly disabledBy: string | null;
  readonly lastUsedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const CreateMcpClientInputSchema = z
  .object({
    clientId: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(
        /^[a-zA-Z0-9._:-]+$/,
        'clientId must contain only alphanumeric, dot, underscore, colon, or hyphen characters',
      ),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional(),
    allowedScopes: z.array(z.string().trim().min(1).max(120)).min(1).default(['work.view']),
    allowedGroups: z.array(z.enum(MCP_CLIENT_GROUPS)).min(1).default(['work', 'spec', 'todo', 'knowledge', 'data']),
    redirectUris: z.array(z.string().url()).default([]),
  })
  .strict();

export type CreateMcpClientInput = z.infer<typeof CreateMcpClientInputSchema>;

export const UpdateMcpClientInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    allowedScopes: z.array(z.string().trim().min(1).max(120)).min(1).optional(),
    allowedGroups: z.array(z.enum(MCP_CLIENT_GROUPS)).min(1).optional(),
    redirectUris: z.array(z.string().url()).optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export type UpdateMcpClientInput = z.infer<typeof UpdateMcpClientInputSchema>;

export interface IntegrationHealthSummary extends ConnectorDetails {
  readonly connectorCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly name: string;
  readonly scope: readonly string[];
  readonly healthStatus: IntegrationHealthStatus;
  readonly disabledAt: string | null;
  readonly secretConfigured: boolean;
  readonly keyFingerprint: string | null;
  readonly lastSyncedAt: string | null;
  readonly lastSyncStatus: ReconciliationRunStatus | 'none';
  readonly lastSyncEventsEmitted: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface IntegrationHealthOverview extends ConnectorMetrics {
  readonly items: readonly IntegrationHealthSummary[];
  readonly totalCount: number;
  readonly healthyCount: number;
  readonly degradedCount: number;
  readonly disabledCount: number;
}
