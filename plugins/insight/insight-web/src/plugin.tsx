// @fasrun/plugin-insight-web frontend plugin manifest registering C2 Traces, C13 Usage Insights & C16 Platform Telemetry (SF-8 T012, D-9).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
  type FrontendRuntimeContext,
} from '@fasrun/frontend-plugin-api';
import { PersonalActivityPage, type PersonalActivityPageProps } from './PersonalActivityPage.js';
import { PersonalAnalyticsPage, type PersonalAnalyticsPageProps } from './PersonalAnalyticsPage.js';
import { PersonalCostsPage, type PersonalCostsPageProps } from './PersonalCostsPage.js';
import { PlatformTelemetryPage, type PlatformTelemetryPageProps } from './PlatformTelemetryPage.js';
import type { InsightTracesActions, InsightTracesStateSnapshot } from './types.js';

export interface CreateInsightWebPluginOptions {
  readonly getState: () => InsightTracesStateSnapshot;
  readonly actions?: InsightTracesActions;
  readonly onOpenWork?: (workId: string) => void;
  readonly getInitialWorkFilter?: () => string;
  readonly getInitialTraceId?: () => string | null;
  readonly getPlatformTelemetryProps?: () => PlatformTelemetryPageProps;
  readonly getPersonalAnalyticsProps?: (ctx: FrontendRuntimeContext) => PersonalAnalyticsPageProps;
  readonly getPersonalCostsProps?: (ctx: FrontendRuntimeContext) => PersonalCostsPageProps;
  readonly getPersonalActivityProps?: () => PersonalActivityPageProps;
}

export function createInsightWebPlugin(options: CreateInsightWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.insight',
    displayName: '全链路可观测与洞察',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      // Personal Workbench "洞察" nav group: B13 分析 / B14 成本 / B15 活动 (SF-9 T008, R-entry-010, R-insight-005)
      createNavItemExtension({
        id: 'insight.nav.workbench.analytics',
        surface: 'workbench',
        group: 'insights',
        label: '分析',
        path: '/insights/analytics',
        order: 10,
        requiredPermissions: ['work.view'],
      }),
      createPageExtension({
        id: 'insight.page.workbench.analytics',
        surface: 'workbench',
        path: '/insights/analytics',
        title: '组织效能',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <PersonalAnalyticsPage
            orgId={ctx.orgId}
            memberId={ctx.memberId}
            memberDisplayName={ctx.memberDisplayName}
            {...(options.getPersonalAnalyticsProps?.(ctx) ?? {})}
          />
        ),
      }),
      createNavItemExtension({
        id: 'insight.nav.workbench.costs',
        surface: 'workbench',
        group: 'insights',
        label: '成本',
        path: '/insights/costs',
        order: 20,
        requiredPermissions: ['work.view'],
      }),
      createPageExtension({
        id: 'insight.page.workbench.costs',
        surface: 'workbench',
        path: '/insights/costs',
        title: '成本管理',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <PersonalCostsPage
            orgId={ctx.orgId}
            memberId={ctx.memberId}
            memberDisplayName={ctx.memberDisplayName}
            {...(options.getPersonalCostsProps?.(ctx) ?? {})}
          />
        ),
      }),
      createNavItemExtension({
        id: 'insight.nav.workbench.activity',
        surface: 'workbench',
        group: 'insights',
        label: '活动',
        path: '/insights/activity',
        order: 30,
        requiredPermissions: ['work.view'],
      }),
      createPageExtension({
        id: 'insight.page.workbench.activity',
        surface: 'workbench',
        path: '/insights/activity',
        title: '近期活动',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <PersonalActivityPage
            orgId={ctx.orgId}
            memberId={ctx.memberId}
            memberDisplayName={ctx.memberDisplayName}
            {...(options.actions?.onOpenWorkDetail ? { onOpenWorkDetail: options.actions.onOpenWorkDetail } : {})}
            {...activityProps(options.getPersonalActivityProps?.(), ctx.effectivePermissions.has('audit.view'))}
          />
        ),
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

function activityProps(props: PersonalActivityPageProps | undefined, allowed: boolean) {
  return { ...props, canViewAudit: allowed && props?.canViewAudit !== false };
}
