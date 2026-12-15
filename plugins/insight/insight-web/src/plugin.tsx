// @fasrun/plugin-insight-web frontend plugin manifest registering C2 Observable Execution Traces (SF-7 T009, D-7, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminTracesPage } from './AdminTracesPage.js';
import type { InsightTracesActions, InsightTracesStateSnapshot } from './types.js';

export interface CreateInsightWebPluginOptions {
  readonly getState: () => InsightTracesStateSnapshot;
  readonly actions?: InsightTracesActions;
  readonly getInitialWorkFilter?: () => string;
  readonly getInitialTraceId?: () => string | null;
}

export function createInsightWebPlugin(options: CreateInsightWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.insight',
    displayName: '全链路可观测与洞察',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'insight.nav.admin.traces',
        surface: 'admin',
        group: 'main',
        label: '可观测链路',
        path: '/admin/traces',
        order: 20,
        requiredPermissions: ['observe.view'],
        badgeCount: () => options.getState().traces.filter((t) => t.status === 'error').length,
      }),
      createPageExtension({
        id: 'insight.page.admin.traces',
        surface: 'admin',
        path: '/admin/traces',
        title: '可观测执行链路',
        requiredPermissions: ['observe.view'],
        render: () => (
          <AdminTracesPage
            state={options.getState()}
            {...(options.actions ? { actions: options.actions } : {})}
            initialWorkFilter={options.getInitialWorkFilter?.() ?? ''}
            initialTraceId={options.getInitialTraceId?.() ?? null}
          />
        ),
      }),
    ],
  });
}
