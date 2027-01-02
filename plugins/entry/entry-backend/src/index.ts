export type {
  ContextAssistantService,
  DocsService,
  EntryEventStreamHub,
  SearchProvider,
  SearchProviderExtensionPoint,
  TodoNotificationService,
  UnifiedSearchService,
} from '@fasrun/plugin-entry-node';
export {
  registerEntryAssistantRoutes,
  type RegisterEntryAssistantRoutesOptions,
} from './application/assistant-routes.js';
export {
  createContextAssistantService,
  type AssistantActionExecutionInput,
  type AssistantActionExecutionResult,
  type AssistantAuthzInput,
  type AssistantBudgetCheckInput,
  type AssistantBudgetCheckResult,
  type AssistantReadableItem,
  type AssistantSecurityPolicyCheckInput,
  type AssistantTeamApiUsageRecord,
  type CreateContextAssistantServiceOptions,
} from './application/assistant-service.js';
export {
  createHttpContractRegistry,
  createMcpToolRegistry,
  type HttpContractRegistry,
  type McpToolRegistry,
} from './application/contract-registry.js';
export {
  buildVersionedDocEntries,
  createDocsService,
  DEFAULT_DOCS_VERSION,
  renderLlmsFullTxt,
  renderLlmsTxt,
  type CreateDocsServiceOptions,
} from './application/docs-service.js';
export {
  registerEntryDocsRoutes,
  registerEntryTodoNotificationRoutes,
  type RegisterEntryDocsRoutesOptions,
  type RegisterEntryTodoNotificationRoutesOptions,
} from './application/entry-routes.js';
export { createSessionStore } from './infrastructure/sessions.js';
export { registerCollaborationRoutes } from './application/collaboration.js';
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
export { createM4McpTools, type M4McpToolDependencies } from './application/m4-mcp-tools.js';
export { createM5McpTools, type M5McpToolDependencies } from './application/m5-mcp-tools.js';
export {
  toJsonSchema as mcpInputSchema,
  mountStatelessMcpRoutes,
  type McpAdminGroupAuthzInput,
  type McpClientAccessVerificationInput,
  type McpClientAccessVerificationResult,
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
  canHandleTodo,
  createTodoNotificationService,
  publishTodoResolution,
  type CreateTodoNotificationServiceOptions,
  type ExternalChannelSyncAdapter,
  type OutboxChannelDeliveryAdapter,
} from './application/todo-notification-service.js';
export { createEntryAssistantRepository, type AssistantRepository } from './infrastructure/assistant-repository.js';
export {
  invalidateWorkflowTodos,
  createEntryTodoNotificationRepository,
  type AtomicGateResolutionOutcome,
  type EntryTodoNotificationRepository,
} from './infrastructure/entry-repository.js';
export { createEntrySearchRepository, type EntrySearchRepository } from './infrastructure/search-repository.js';
export { entryPlugin as default, entryPlugin } from './starter/plugin.js';

export * from './application/email-templates.js';
export { sendMail } from './infrastructure/email-transport.js';
export { registerDashboardLayout } from './application/dashboard-layout.js';
export * from './application/assistant-tool-bus.js';
export * from './application/assistant-personas.js';
export { registerNotificationRouting } from './application/notification-routing.js';
export { dashboardSettings } from './application/dashboard-layout.js';
export { registerSavedViews } from './application/saved-views.js';
export * from './application/employees.js';
export * from './application/assistant-model.js';
export * from './application/gateway-provider.js';

export * from './application/notification-templates.js';
