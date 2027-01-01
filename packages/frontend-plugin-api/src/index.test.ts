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

import { DeclarativeCardSchema, DeclarativeSectionSchema, PLUGIN_PUBLIC_TOKEN_PREFIX } from './index.js';
it('accepts the five declarative sections and forbids executable content', () => {
  expect(PLUGIN_PUBLIC_TOKEN_PREFIX).toBe('--fasrun-');
  const card = {
    title: '概览',
    sections: [
      { type: 'metrics', items: [{ label: '数量', value: 8 }] },
      { type: 'status', label: '就绪', tone: 'success' },
      { type: 'list', items: [{ label: '团队' }] },
      { type: 'empty', title: '暂无记录' },
      { type: 'actions', items: [{ label: '刷新', actionId: 'refresh' }] },
    ],
  };
  expect(DeclarativeCardSchema.parse(card)).toEqual(card);
  expect(
    DeclarativeSectionSchema.safeParse({
      type: 'actions',
      items: [{ label: '运行', actionId: 'run', onClick: 'code' }],
    }).success,
  ).toBe(false);
});

it('accepts only bounded internal bindings and workbench navigation', () => {
  const card = { title: '质量', sections: [{ type: 'empty', title: '等待' }], layout: { defaultSpan: 2 } };
  const binding = (endpoint: string) =>
    DeclarativeCardSchema.safeParse({ ...card, dataBinding: { endpoint, teamScoped: true, refreshIntervalSec: 30 } })
      .success;
  expect(binding('/api/entry/v1/workbench-summary')).toBe(true);
  for (const url of [
    '//elsewhere.test/api/a',
    'https://elsewhere.test',
    '/api/../admin',
    '/api/%2e%2e',
    '/api/admin/x',
    '/api/test?url=x',
    '/api/\\bad',
  ])
    expect(binding(url)).toBe(false);
  for (const path of ['/admin/plugins', '//other.org', '/api/test', '/works/%2Fadmin', '/works/../admin']) {
    expect(
      DeclarativeSectionSchema.safeParse({
        type: 'actions',
        items: [{ kind: 'open_detail', label: '操作', actionId: 'go', path }],
      }).success,
    ).toBe(false);
  }
});
