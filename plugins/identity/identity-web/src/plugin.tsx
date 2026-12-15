// @fasrun/plugin-identity-web frontend plugin manifest (SF-7 T008, D-2, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import type { AboutFasrunResponse } from '@fasrun/plugin-identity-common';
import { AboutFasrunPage } from './AboutFasrunPage.js';

export interface CreateIdentityWebPluginOptions {
  readonly getAboutData: () => AboutFasrunResponse;
}

export function createIdentityWebPlugin(options: CreateIdentityWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.identity',
    displayName: '身份与范围管理',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'identity.nav.about',
        surface: 'workbench',
        group: 'footer',
        label: '关于 Fasrun',
        path: '/about',
        order: 90,
        requiredPermissions: [],
      }),
      createPageExtension({
        id: 'identity.page.about',
        surface: 'workbench',
        path: '/about',
        title: '关于 Fasrun',
        requiredPermissions: [],
        render: () => <AboutFasrunPage about={options.getAboutData()} />,
      }),
    ],
  });
}
