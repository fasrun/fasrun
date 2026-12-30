import { OpenAccessPage, type OpenAccessProps } from './open-access-page.js';
// @fasrun/plugin-connect-web frontend plugin manifest (C9 External Integrations & MCP Clients) (SF-8 T011, D-9).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminIntegrationsPage, type AdminIntegrationsPageProps } from './AdminIntegrationsPage.js';

export interface CreateConnectWebPluginOptions {
  readonly getAccessProps?: () => OpenAccessProps;
  readonly getIntegrationsProps?: () => AdminIntegrationsPageProps;
}

export function createConnectWebPlugin(options: CreateConnectWebPluginOptions = {}): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.connect',
    displayName: '连接器与开放接入',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'connect.nav.admin.integrations',
        surface: 'admin',
        group: 'main',
        label: '系统集成',
        path: '/admin/integrations',
        order: 74,
        requiredPermissions: ['integration.manage'],
      }),
      createPageExtension({
        id: 'connect.page.admin.integrations',
        surface: 'admin',
        path: '/admin/integrations',
        title: '系统集成',
        requiredPermissions: ['integration.manage'],
        render: () => <AdminIntegrationsPage {...(options.getIntegrationsProps?.() ?? {})} />,
      }),
      createNavItemExtension({
        id: 'connect.nav.admin.open-access',
        surface: 'admin',
        group: 'main',
        label: '开放接入',
        path: '/admin/open-access',
        order: 75,
        requiredPermissions: ['integration.manage'],
      }),
      createPageExtension({
        id: 'connect.page.admin.open-access',
        surface: 'admin',
        title: '开放接入',
        path: '/admin/open-access',
        requiredPermissions: ['integration.manage'],
        render: () => <OpenAccessPage {...(options.getAccessProps?.() ?? {})} />,
      }),
    ],
  });
}
