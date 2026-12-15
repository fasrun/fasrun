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
export {
  assertMetadataOnlySearchPayload,
  FORBIDDEN_SEARCH_CONTENT_FIELDS,
  SEARCH_ENTITY_TYPES,
  SEARCH_HISTORY_KINDS,
  type RecentSearchSummary,
  type SearchDocumentInput,
  type SearchDocumentRecord,
  type SearchEntityType,
  type SearchHistoryKind,
  type SearchResultGroup,
  type SearchResultItem,
  type UnifiedSearchResponse,
  type UserSearchHistoryItem,
} from './search.js';
export {
  DEFAULT_NOTIFICATION_COALESCE_WINDOW_MS,
  DEFAULT_PENDING_DECISIONS_PER_MEMBER,
  NOTIFICATION_SEVERITIES,
  TODO_CHANNEL_LABELS,
  TODO_CHANNELS,
  TODO_KINDS,
  TODO_STATUSES,
  type EntrySseEvent,
  type EntrySseEventType,
  type NotificationChannelDeliveryStatus,
  type NotificationDeliveryState,
  type NotificationItem,
  type NotificationOutboxEntry,
  type NotificationPreference,
  type NotificationSeverity,
  type OutboxDeliveryStatus,
  type TeamPendingCapacityResult,
  type TeamPendingLimit,
  type TodoChangeSummaryEntry,
  type TodoDecisionCard,
  type TodoDecisionOption,
  type TodoExternalCardRef,
  type TodoItem,
  type TodoKind,
  type TodoResolutionChannel,
  type TodoStatus,
  type WorkTriggerSource,
} from './todos-notifications.js';
