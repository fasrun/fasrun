// @fasrun/plugin-connect-web: C9 External Integrations Health & MCP Pre-Registered Clients (SF-8 T011, D-9).
export { AdminIntegrationsPage, type AdminIntegrationsPageProps } from './AdminIntegrationsPage.js';
export { createConnectWebPlugin, type CreateConnectWebPluginOptions } from './plugin.js';
export type { IntegrationProvider } from '@fasrun/plugin-connect-common';
export type { ExternalIntegrationView, McpClientView } from './types.js';
export { XINGHE_EXTERNAL_INTEGRATIONS, XINGHE_MCP_CLIENTS } from './xinghe-connect-data.js';
export { OpenAccessPage, type OpenAccessProps } from './open-access-page.js';
export type {
  ConnectorMetrics,
  ConnectorDetails,
  ConnectorSettings,
  ConnectorMappings,
  ExternalSourceTeamBinding,
  MappingPreviewInput,
  MappingPreviewResult,
  RotationInput,
} from '@fasrun/plugin-connect-common';
export * from './VariableLibrary.js';
