// Cross-plugin HTTP contract & MCP tool extension points exported by entry-node (SF-5 T016, D-15, R-entry-001, R-entry-002).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  HttpContractDefinition,
  McpToolDefinition,
  McpToolGroup,
  OpenApi31Document,
} from '@fasrun/plugin-entry-common';

export interface HttpContractExtensionPoint {
  registerHttpContract(contract: HttpContractDefinition): void;
  listHttpContracts(): readonly HttpContractDefinition[];
}

export interface McpToolExtensionPoint {
  registerMcpTool(tool: McpToolDefinition): void;
  listMcpTools(options?: {
    readonly group?: McpToolGroup;
    readonly includeAdmin?: boolean;
  }): readonly McpToolDefinition[];
}

export const httpContractExtensionPoint = createExtensionPoint<HttpContractExtensionPoint>({
  id: 'entry.httpContracts',
});

export const mcpToolExtensionPoint = createExtensionPoint<McpToolExtensionPoint>({
  id: 'entry.mcpTools',
});

export interface EntryRegistryService {
  listHttpContracts(): readonly HttpContractDefinition[];
  listMcpTools(options?: {
    readonly group?: McpToolGroup;
    readonly includeAdmin?: boolean;
  }): readonly McpToolDefinition[];
  buildOpenApiDocument(): OpenApi31Document;
}

export const entryRegistryServiceRef = createServiceRef<EntryRegistryService>({
  id: 'entry.registryService',
  scope: 'root',
});
