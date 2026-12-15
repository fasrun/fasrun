// PostgreSQL RLS repository for connect.mcp_client_registration (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { McpClientGroup, McpClientRegistration } from '@fasrun/plugin-connect-common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { mcpClientRegistration } from './schema/index.js';

function toMcpClientRegistration(row: typeof mcpClientRegistration.$inferSelect): McpClientRegistration {
  return {
    id: row.id,
    orgId: row.orgId,
    clientId: row.clientId,
    name: row.name,
    description: row.description,
    allowedScopes: [...row.allowedScopes],
    allowedGroups: [...(row.allowedGroups as McpClientGroup[])],
    redirectUris: [...row.redirectUris],
    enabled: row.enabled,
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
    disabledBy: row.disabledBy,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface McpClientRepository {
  insertClient(input: {
    readonly orgId: string;
    readonly clientId: string;
    readonly name: string;
    readonly description: string | null;
    readonly allowedScopes: readonly string[];
    readonly allowedGroups: readonly McpClientGroup[];
    readonly redirectUris: readonly string[];
    readonly createdBy: string;
  }): Promise<McpClientRegistration>;
  listClients(
    orgId: string,
    options?: { readonly includeDisabled?: boolean },
  ): Promise<readonly McpClientRegistration[]>;
  getClientById(orgId: string, id: string): Promise<McpClientRegistration | undefined>;
  getClientByClientId(orgId: string, clientId: string): Promise<McpClientRegistration | undefined>;
  updateClient(input: {
    readonly orgId: string;
    readonly id: string;
    readonly name?: string;
    readonly description?: string | null;
    readonly allowedScopes?: readonly string[];
    readonly allowedGroups?: readonly McpClientGroup[];
    readonly redirectUris?: readonly string[];
    readonly enabled?: boolean;
    readonly disabledAt?: Date | null;
    readonly disabledBy?: string | null;
  }): Promise<McpClientRegistration | undefined>;
  touchLastUsed(orgId: string, id: string, usedAt: Date): Promise<void>;
}

export function createMcpClientRepository(database: OrgScopedDatabaseService): McpClientRepository {
  return {
    async insertClient(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(mcpClientRegistration)
          .values({
            id: newId('mcr'),
            orgId: input.orgId,
            clientId: input.clientId,
            name: input.name,
            description: input.description,
            allowedScopes: [...input.allowedScopes],
            allowedGroups: [...input.allowedGroups],
            redirectUris: [...input.redirectUris],
            enabled: true,
            createdBy: input.createdBy,
          })
          .returning();
        return toMcpClientRegistration(inserted!);
      });
    },

    async listClients(orgId, options) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(mcpClientRegistration.orgId, orgId)];
        if (options?.includeDisabled === false) {
          conditions.push(eq(mcpClientRegistration.enabled, true));
        }
        const rows = await tx
          .select()
          .from(mcpClientRegistration)
          .where(and(...conditions))
          .orderBy(desc(mcpClientRegistration.createdAt));
        return rows.map(toMcpClientRegistration);
      });
    },

    async getClientById(orgId, id) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(mcpClientRegistration)
          .where(and(eq(mcpClientRegistration.orgId, orgId), eq(mcpClientRegistration.id, id)));
        return row ? toMcpClientRegistration(row) : undefined;
      });
    },

    async getClientByClientId(orgId, clientId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(mcpClientRegistration)
          .where(and(eq(mcpClientRegistration.orgId, orgId), eq(mcpClientRegistration.clientId, clientId)));
        return row ? toMcpClientRegistration(row) : undefined;
      });
    },

    async updateClient(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const updates: Record<string, unknown> = {
          updatedAt: new Date(),
          version: sql`${mcpClientRegistration.version} + 1`,
        };
        if (input.name !== undefined) updates['name'] = input.name;
        if (input.description !== undefined) updates['description'] = input.description;
        if (input.allowedScopes !== undefined) updates['allowedScopes'] = [...input.allowedScopes];
        if (input.allowedGroups !== undefined) updates['allowedGroups'] = [...input.allowedGroups];
        if (input.redirectUris !== undefined) updates['redirectUris'] = [...input.redirectUris];
        if (input.enabled !== undefined) updates['enabled'] = input.enabled;
        if (input.disabledAt !== undefined) updates['disabledAt'] = input.disabledAt;
        if (input.disabledBy !== undefined) updates['disabledBy'] = input.disabledBy;

        const [updated] = await tx
          .update(mcpClientRegistration)
          .set(updates)
          .where(and(eq(mcpClientRegistration.orgId, input.orgId), eq(mcpClientRegistration.id, input.id)))
          .returning();
        return updated ? toMcpClientRegistration(updated) : undefined;
      });
    },

    async touchLastUsed(orgId, id, usedAt) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .update(mcpClientRegistration)
          .set({ lastUsedAt: usedAt })
          .where(and(eq(mcpClientRegistration.orgId, orgId), eq(mcpClientRegistration.id, id)));
      });
    },
  };
}
