// @fasrun/plugin-environment-web frontend plugin manifest registering C3 Machine & Execution Nodes (SF-7 T009, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminNodesPage } from './AdminNodesPage.js';
import type { EnvironmentNodesStateSnapshot } from './types.js';

export interface CreateEnvironmentWebPluginOptions {
  readonly getState: () => EnvironmentNodesStateSnapshot;
}

export function createEnvironmentWebPlugin(options: CreateEnvironmentWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.environment',
    displayName: '执行环境与节点池',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'environment.nav.admin.nodes',
        surface: 'admin',
        group: 'main',
        label: '机器与执行节点',
        path: '/admin/nodes',
        order: 30,
        requiredPermissions: ['node.view'],
        badgeCount: () =>
          options.getState().nodes.filter((n) => n.status === 'offline' || n.status === 'incompatible').length,
      }),
      createPageExtension({
        id: 'environment.page.admin.nodes',
        surface: 'admin',
        path: '/admin/nodes',
        title: '机器与执行节点',
        requiredPermissions: ['node.view'],
        render: () => <AdminNodesPage state={options.getState()} />,
      }),
    ],
  });
}
