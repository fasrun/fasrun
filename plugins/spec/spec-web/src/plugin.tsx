// @fasrun/plugin-spec-web frontend plugin manifest registering B8 Current Specs & Drift Findings (SF-8 T010, D-9, R-spec-009).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { CurrentSpecsPage } from './CurrentSpecsPage.js';
import type { SpecWebActions, SpecWebStateSnapshot } from './types.js';

export interface CreateSpecWebPluginOptions {
  readonly getState: () => SpecWebStateSnapshot;
  readonly actions: SpecWebActions;
}

export function createSpecWebPlugin(options: CreateSpecWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.spec',
    displayName: '现行规格与漂移检测',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'spec.nav.current',
        surface: 'workbench',
        group: 'library',
        label: '现行规格',
        path: '/specs',
        order: 10,
        requiredPermissions: ['work.view'],
        badgeCount: () => options.getState().drifts.filter((d) => d.status === 'open').length,
      }),
      createPageExtension({
        id: 'spec.page.current',
        surface: 'workbench',
        path: '/specs',
        title: '现行规格',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <CurrentSpecsPage
            state={options.getState()}
            actions={options.actions}
            canCreateFixWork={ctx.hasPermission('work.create')}
          />
        ),
      }),
    ],
  });
}
