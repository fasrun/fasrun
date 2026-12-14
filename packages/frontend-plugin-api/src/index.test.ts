import { describe, expect, it } from 'vitest';
import {
  createDetailTabExtension,
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  createWorkbenchCardExtension,
  hasAllPermissions,
} from './index.js';

describe('@fasrun/frontend-plugin-api helpers', () => {
  it('constructs typed frontend plugin and extension manifests and checks permission sets', () => {
    const plugin = createFrontendPlugin({
      id: 'demo.plugin',
      displayName: 'Demo',
      version: '1.0.0',
      extensions: [
        createPageExtension({
          id: 'demo.page',
          surface: 'workbench',
          path: '/demo',
          title: 'Demo',
          requiredPermissions: ['work.view'],
          render: () => null,
        }),
        createNavItemExtension({
          id: 'demo.nav',
          surface: 'workbench',
          group: 'main',
          label: 'Demo',
          path: '/demo',
          requiredPermissions: ['work.view'],
        }),
        createWorkbenchCardExtension({
          id: 'demo.card',
          title: 'Demo Card',
          requiredPermissions: [],
          render: () => null,
        }),
        createDetailTabExtension({
          id: 'demo.tab',
          target: 'work',
          tabKey: 'demo',
          label: 'Demo Tab',
          requiredPermissions: ['work.view'],
          render: () => null,
        }),
      ],
    });
    expect(plugin.extensions.map((e) => e.kind)).toEqual(['page', 'nav_item', 'workbench_card', 'detail_tab']);
    expect(hasAllPermissions(new Set(['work.view', 'work.create']), ['work.view'])).toBe(true);
    expect(hasAllPermissions(new Set(['work.view']), ['work.view', 'observe.view'])).toBe(false);
    expect(hasAllPermissions(new Set(), [])).toBe(true);
  });
});
