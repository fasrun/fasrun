// @fasrun/plugin-connect-web frontend plugin manifest (C9 External Integrations & MCP Clients) (SF-8 T011, D-9).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminIntegrationsPage, type AdminIntegrationsPageProps } from './AdminIntegrationsPage.js';

export interface CreateConnectWebPluginOptions {
  readonly getIntegrationsProps?: () => AdminIntegrationsPageProps;
}

export function createConnectWebPlugin(options: CreateConnectWebPluginOptions = {}): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.connect',
    displayName: '外部接入与 MCP 管理',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'connect.nav.admin.integrations',
        surface: 'admin',
        group: 'main',
        label: '外部接入',
        path: '/admin/integrations',
        order: 75,
        requiredPermissions: ['integration.manage'],
      }),
      createPageExtension({
        id: 'connect.page.admin.integrations',
        surface: 'admin',
        path: '/admin/integrations',
        title: '外部接入与 MCP 客户端',
        requiredPermissions: ['integration.manage'],
        render: () => <AdminIntegrationsPage {...(options.getIntegrationsProps?.() ?? {})} />,
      }),
    ],
  });
}
