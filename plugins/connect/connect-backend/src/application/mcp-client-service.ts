// C9 external integration health overview and MCP pre-registered OAuth client lifecycle service (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  defaultMappings,
  connectorPolicies,
  checkHistory,
  mappingSchema,
  CreateMcpClientInputSchema,
  UpdateMcpClientInputSchema,
  type IntegrationHealthOverview,
  type IntegrationHealthSummary,
  type McpClientRegistration,
  type ReconciliationCursor,
} from '@fasrun/plugin-connect-common';
import type { McpClientRegistryService } from '@fasrun/plugin-connect-node';
import type { ConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import type { McpClientRepository } from '../infrastructure/mcp-client-repository.js';

export interface CreateMcpClientRegistryServiceOptions {
  readonly mcpClientRepository: McpClientRepository;
  readonly storeRepository: Pick<ConnectStoreRepository, 'listIntegrations'> &
    Partial<Pick<ConnectStoreRepository, 'metrics'>>;
  readonly listRepositorySyncTimes?: (orgId: string) => Promise<ReadonlyMap<string, string>>;
  readonly listReconciliationCursors?: (orgId: string) => Promise<readonly ReconciliationCursor[]>;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}

export function createMcpClientRegistryService(
  options: CreateMcpClientRegistryServiceOptions,
): McpClientRegistryService {
  const clock = options.clock ?? (() => new Date());

  return {
    async getIntegrationsHealth(orgId): Promise<IntegrationHealthOverview> {
      const [integrations, metrics, cursors, repositorySyncTimes] = await Promise.all([
        options.storeRepository.listIntegrations(orgId),
        options.storeRepository.metrics?.(orgId),
        options.listReconciliationCursors ? options.listReconciliationCursors(orgId) : Promise.resolve([]),
        options.listRepositorySyncTimes?.(orgId),
      ]);

      const latestCursorByIntegration = new Map<string, ReconciliationCursor>();
      for (const c of cursors) {
        if (c.repo.startsWith('writeback/')) continue;
        const prev = latestCursorByIntegration.get(c.integrationId);
        if (!prev || Date.parse(c.lastSyncedAt) > Date.parse(prev.lastSyncedAt)) {
          latestCursorByIntegration.set(c.integrationId, c);
        }
      }

      let healthyCount = 0;
      let degradedCount = 0;
      let disabledCount = 0;

      const items: IntegrationHealthSummary[] = integrations
        .filter((i) => i.config.kind !== 'plugin_secret')
        .map((integration) => {
          const cursor = latestCursorByIntegration.get(integration.id);
          const lastRepositorySyncAt = repositorySyncTimes?.get(integration.id);
          const checks = checkHistory.safeParse(integration.config.checks).data ?? [];
          const age = clock().getTime() - Date.parse(checks[0]?.at ?? '');
          const fresh = age >= 0 && age <= 12 * 60_000;
          const effectiveHealth =
            integration.disabledAt !== null
              ? 'disabled'
              : cursor?.lastRunStatus === 'failed'
                ? 'degraded'
                : !fresh || integration.healthStatus === 'unknown'
                  ? 'unknown'
                  : checks[0]!.status;
          if (effectiveHealth === 'healthy') healthyCount += 1;
          else if (effectiveHealth === 'degraded') degradedCount += 1;
          else if (effectiveHealth === 'disabled') disabledCount += 1;

          const credentials = integration.credentials ?? [];
          const mappings = mappingSchema.safeParse({
            fieldMapping: integration.config.fieldMapping,
            teamStatusMapping: integration.config.teamStatusMapping,
          });
          return {
            ...(integration.connectorCode ? { connectorCode: integration.connectorCode } : {}),
            ...(mappings.success ? mappings.data : defaultMappings(integration.provider)),
            credentials,
            lastRotatedAt:
              credentials
                .flatMap((c) => (c.lastRotatedAt ? [c.lastRotatedAt] : []))
                .sort()
                .at(-1) ?? null,
            version: integration.version,
            policies: connectorPolicies.safeParse(integration.config.policies).data ?? {
              readOnly: false,
              reconciliation: true,
            },
            checks,
            recentEvents: metrics?.recent.get(integration.id) ?? [],
            lastEvent: metrics?.recent.get(integration.id)?.[0] ?? null,
            ...(metrics?.stats.get(integration.id) ?? { eventCount24h: 0, eventMedianMs: null }),
            id: integration.id,
            orgId: integration.orgId,
            provider: integration.provider,
            ...(integration.provider === 'custom' &&
            (integration.config.provider === 'slack' || integration.config.provider === 'alert')
              ? {
                  config: {
                    provider: integration.config.provider,
                    ...(integration.config.provider === 'alert' && typeof integration.config.teamId === 'string'
                      ? { teamId: integration.config.teamId }
                      : {}),
                  },
                }
              : {}),
            name: integration.name,
            scope: integration.scope,
            healthStatus: effectiveHealth,
            disabledAt: integration.disabledAt,
            secretConfigured: integration.secretConfigured,
            keyFingerprint: integration.keyFingerprint,
            ...(integration.provider === 'github' &&
            typeof integration.config.lastIssueSyncAt === 'string' &&
            Number.isFinite(Date.parse(integration.config.lastIssueSyncAt))
              ? { lastIssueSyncAt: new Date(integration.config.lastIssueSyncAt).toISOString() }
              : {}),
            ...(lastRepositorySyncAt ? { lastRepositorySyncAt } : {}),
            lastSyncedAt: cursor?.lastSyncedAt ?? null,
            lastSyncStatus: cursor?.lastRunStatus ?? 'none',
            lastSyncEventsEmitted: cursor?.lastRunEventsEmitted ?? 0,
            createdAt: integration.createdAt,
            updatedAt: integration.updatedAt,
          };
        });

      return {
        items,
        totalCount: items.length,
        inboundEvents24h: metrics?.inboundEvents24h ?? 0,
        medianLatencyMs: metrics?.medianLatencyMs ?? null,
        failedRetries24h: metrics?.failedRetries24h ?? 0,
        gatewaySecretsCount: items.reduce((n, i) => n + i.credentials.length, 0),
        executorSecretsCount: 0,
        lastRotatedAt:
          items
            .flatMap((i) => (i.lastRotatedAt ? [i.lastRotatedAt] : []))
            .sort()
            .at(-1) ?? null,
        healthyCount,
        degradedCount,
        disabledCount,
      };
    },

    async registerClient(input): Promise<McpClientRegistration> {
      const parsed = CreateMcpClientInputSchema.parse(input.payload);
      const existing = await options.mcpClientRepository.getClientByClientId(input.orgId, parsed.clientId);
      if (existing) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `MCP client "${parsed.clientId}" is already registered in this organization`,
          {
            clientId: parsed.clientId,
            problemCode: 'connect.mcp_client_already_exists',
          },
        );
      }

      const created = await options.mcpClientRepository.insertClient({
        orgId: input.orgId,
        clientId: parsed.clientId,
        name: parsed.name,
        description: parsed.description ?? null,
        allowedScopes: parsed.allowedScopes,
        allowedGroups: parsed.allowedGroups,
        redirectUris: parsed.redirectUris,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.mcp_client_registered',
        {
          id: created.id,
          clientId: created.clientId,
          name: created.name,
          allowedScopes: created.allowedScopes,
          allowedGroups: created.allowedGroups,
        },
      );

      return created;
    },

    listClients(orgId, opts) {
      return options.mcpClientRepository.listClients(orgId, opts);
    },

    getClient(orgId, id) {
      return options.mcpClientRepository.getClientById(orgId, id);
    },

    getClientByClientId(orgId, clientId) {
      return options.mcpClientRepository.getClientByClientId(orgId, clientId);
    },

    async updateClient(input): Promise<McpClientRegistration> {
      const existing = await options.mcpClientRepository.getClientById(input.orgId, input.id);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `MCP client registration "${input.id}" not found`, {
          id: input.id,
          problemCode: 'connect.mcp_client_not_found',
        });
      }
      const parsed = UpdateMcpClientInputSchema.parse(input.payload);
      const now = clock();
      const toggledDisable = parsed.enabled === false && existing.enabled;
      const toggledEnable = parsed.enabled === true && !existing.enabled;

      const updated = (await options.mcpClientRepository.updateClient({
        orgId: input.orgId,
        id: existing.id,
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description } : {}),
        ...(parsed.allowedScopes !== undefined ? { allowedScopes: parsed.allowedScopes } : {}),
        ...(parsed.allowedGroups !== undefined ? { allowedGroups: parsed.allowedGroups } : {}),
        ...(parsed.redirectUris !== undefined ? { redirectUris: parsed.redirectUris } : {}),
        ...(parsed.enabled !== undefined ? { enabled: parsed.enabled } : {}),
        ...(toggledDisable ? { disabledAt: now, disabledBy: input.actorId } : {}),
        ...(toggledEnable ? { disabledAt: null, disabledBy: null } : {}),
      }))!;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.mcp_client_updated',
        {
          id: updated.id,
          clientId: updated.clientId,
          enabled: updated.enabled,
        },
      );

      return updated;
    },

    async disableClient(input): Promise<McpClientRegistration> {
      const existing = await options.mcpClientRepository.getClientById(input.orgId, input.id);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `MCP client registration "${input.id}" not found`, {
          id: input.id,
          problemCode: 'connect.mcp_client_not_found',
        });
      }

      const disabled = (await options.mcpClientRepository.updateClient({
        orgId: input.orgId,
        id: existing.id,
        enabled: false,
        disabledAt: clock(),
        disabledBy: input.actorId,
      }))!;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.mcp_client_disabled',
        {
          id: disabled.id,
          clientId: disabled.clientId,
          name: disabled.name,
        },
      );

      return disabled;
    },

    async verifyActiveClient(orgId, clientId) {
      const normalized = clientId.trim();
      const found = await options.mcpClientRepository.getClientByClientId(orgId, normalized);
      if (!found) {
        return {
          allowed: false,
          disabled: false,
          reason: `MCP client "${normalized}" is not pre-registered in C9`,
        };
      }
      if (!found.enabled || found.disabledAt !== null) {
        return {
          allowed: false,
          disabled: true,
          reason: `MCP client "${normalized}" has been disabled in C9`,
        };
      }
      await options.mcpClientRepository.touchLastUsed(orgId, found.id, clock());
      return { allowed: true, client: found };
    },
  };
}
