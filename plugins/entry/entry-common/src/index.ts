/** Plugin identifier of entry; also its database schema and route prefix (tech plan 2.1). */
export const ENTRY_PLUGIN_ID = 'entry';

/** Status reported by the entry plugin at /api/entry/v1/status. */
export interface EntryStatus {
  plugin: typeof ENTRY_PLUGIN_ID;
  status: 'ok';
}

export {
  createCursorPageSchema,
  CursorPaginationQuerySchema,
  RiskAttributesSchema,
  type HttpContractDefinition,
  type HttpMethod,
  type McpToolDefinition,
  type McpToolExecutionContext,
  type McpToolGroup,
  type OpenApi31Document,
  type RiskAttributes,
} from './contracts.js';
export {
  formatDelegatedActorDisplay,
  HumanConfirmationRequiredSchema,
  mapWorkStatusToMcpTaskStatus,
  MCP_PROTOCOL_VERSION_TARGET,
  MCP_TOOL_GROUPS,
  McpTaskHandleSchema,
  McpTaskStatusSchema,
  tagUntrustedField,
  UntrustedTaggedValueSchema,
  type HumanConfirmationRequired,
  type McpTaskHandle,
  type McpTaskStatus,
  type UntrustedTaggedValue,
} from './mcp.js';
