// @fasrun/plugin-insight-web frontend plugin manifest registering C2 Traces, C13 Usage Insights & C16 Platform Telemetry (SF-8 T012, D-9).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminTracesPage } from './AdminTracesPage.js';
import { AdminUsageInsightsPage, type AdminUsageInsightsPageProps } from './AdminUsageInsightsPage.js';
import { PlatformTelemetryPage, type PlatformTelemetryPageProps } from './PlatformTelemetryPage.js';
import type { InsightTracesActions, InsightTracesStateSnapshot } from './types.js';

export interface CreateInsightWebPluginOptions {
  readonly getState: () => InsightTracesStateSnapshot;
  readonly actions?: InsightTracesActions;
  readonly getInitialWorkFilter?: () => string;
  readonly getInitialTraceId?: () => string | null;
  readonly getUsageInsightsProps?: () => AdminUsageInsightsPageProps;
  readonly getPlatformTelemetryProps?: () => PlatformTelemetryPageProps;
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
      createNavItemExtension({
        id: 'insight.nav.admin.usage',
        surface: 'admin',
        group: 'main',
        label: '使用洞察',
        path: '/admin/usage-insights',
        order: 85,
        requiredPermissions: ['insight.usage_view'],
      }),
      createPageExtension({
        id: 'insight.page.admin.usage',
        surface: 'admin',
        path: '/admin/usage-insights',
        title: '使用洞察',
        requiredPermissions: ['insight.usage_view'],
        render: () => {
          const state = options.getState();
          return (
            <AdminUsageInsightsPage
              orgId={state.orgId}
              orgName={state.orgName}
              teamId={state.teamId}
              teamName={state.teamName}
              {...(options.getUsageInsightsProps?.() ?? {})}
            />
          );
        },
      }),
      createNavItemExtension({
        id: 'insight.nav.platform.telemetry',
        surface: 'admin',
        group: 'platform',
        label: '产品遥测',
        path: '/admin/platform/telemetry',
        order: 30,
        requiredPermissions: ['telemetry.manage'],
      }),
      createPageExtension({
        id: 'insight.page.platform.telemetry',
        surface: 'admin',
        path: '/admin/platform/telemetry',
        title: '产品遥测',
        requiredPermissions: ['telemetry.manage'],
        render: () => <PlatformTelemetryPage {...(options.getPlatformTelemetryProps?.() ?? {})} />,
      }),
    ],
  });
}
