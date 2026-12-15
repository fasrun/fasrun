export type {
  EntryEventStreamHub,
  SearchProvider,
  SearchProviderExtensionPoint,
  TodoNotificationService,
  UnifiedSearchService,
} from '@fasrun/plugin-entry-node';
export {
  createHttpContractRegistry,
  createMcpToolRegistry,
  type HttpContractRegistry,
  type McpToolRegistry,
} from './application/contract-registry.js';
export {
  registerEntryTodoNotificationRoutes,
  type RegisterEntryTodoNotificationRoutesOptions,
} from './application/entry-routes.js';
export { createEntryEventStreamHub } from './application/event-stream-hub.js';
export {
  mountUnifiedResourceRoutes,
  paginateByCursor,
  type MountUnifiedRoutesOptions,
  type UnifiedRouteHandler,
  type UnifiedRouteHandlerContext,
} from './application/http-router-adapter.js';
export {
  ALL_RESOURCE_HTTP_CONTRACTS,
  M1_RESOURCE_HTTP_CONTRACTS,
  M2_WORK_INTERVENTION_HTTP_CONTRACTS,
  M3_ENTRY_SEARCH_HTTP_CONTRACTS,
  M3_ENTRY_TODO_NOTIFICATION_HTTP_CONTRACTS,
  M3_IDENTITY_HTTP_CONTRACTS,
  M3_INSIGHT_HTTP_CONTRACTS,
} from './application/m1-contracts.js';
export {
  createM1McpTools,
  type M1McpToolDependencies,
  type McpDataRefContent,
  type McpSpecLayerSummary,
  type McpWorkSummary,
} from './application/m1-mcp-tools.js';
export { createM3EntryMcpTools, createM3SearchMcpTool } from './application/m3-mcp-tools.js';
export {
  mountStatelessMcpRoutes,
  type McpTimelineEvent,
  type MountStatelessMcpOptions,
} from './application/mcp-server.js';
export { generateOpenApi31Document } from './application/openapi-generator.js';
export { registerEntrySearchRoutes, type RegisterEntrySearchRoutesOptions } from './application/search-routes.js';
export {
  createSearchProviderRegistry,
  createUnifiedSearchService,
  type CreateUnifiedSearchServiceOptions,
  type SearchAuthzCheckFn,
} from './application/search-service.js';
export {
  createTodoNotificationService,
  type CreateTodoNotificationServiceOptions,
  type ExternalChannelSyncAdapter,
  type OutboxChannelDeliveryAdapter,
} from './application/todo-notification-service.js';
export {
  createEntryTodoNotificationRepository,
  type AtomicGateResolutionOutcome,
  type EntryTodoNotificationRepository,
} from './infrastructure/entry-repository.js';
export { createEntrySearchRepository, type EntrySearchRepository } from './infrastructure/search-repository.js';
export { entryPlugin as default, entryPlugin } from './starter/plugin.js';
