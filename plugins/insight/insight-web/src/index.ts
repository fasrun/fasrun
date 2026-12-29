export { insightDates } from './insight-dates.js';
// @fasrun/plugin-insight-web: B13-B15 Personal Insights, C2 Observable Execution Traces, C13 Usage Insights & C16 Platform Telemetry (SF-8 T012, SF-9 T008).
export type { WorkFeedbackRecord } from '@fasrun/plugin-insight-common';
export { AdminTracesPage, type AdminTracesPageProps } from './AdminTracesPage.js';
export { AdminUsageInsightsPage, type AdminUsageInsightsPageProps } from './AdminUsageInsightsPage.js';
export { PersonalActivityPage, type PersonalActivityPageProps } from './PersonalActivityPage.js';
export { PersonalAnalyticsPage, type PersonalAnalyticsPageProps } from './PersonalAnalyticsPage.js';
export { PersonalCostsPage, type PersonalCostsPageProps } from './PersonalCostsPage.js';
export { PlatformTelemetryPage, type PlatformTelemetryPageProps } from './PlatformTelemetryPage.js';
export { createInsightWebPlugin, type CreateInsightWebPluginOptions } from './plugin.js';
export type {
  CorrelatedTraceLog,
  InsightTracesActions,
  InsightTracesStateSnapshot,
  ObservableTraceModel,
  TraceAuditReconciliation,
  TraceSpanEventItem,
  TraceSpanNode,
} from './types.js';
export {
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_MEMBER_DISPLAY_NAMES,
  XINGHE_PORTAL_MEMBER_IDS,
  XINGHE_PROJECT_DISPLAY_NAMES,
  XINGHE_TEAM_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
export { XINGHE_OBSERVABLE_TRACES } from './xinghe-traces-data.js';
export {
  XINGHE_TELEMETRY_CONFIG,
  XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  XINGHE_USAGE_DAILY_ROLLUPS,
  XINGHE_USAGE_ORG_ID,
  XINGHE_USAGE_TEAM_IDS,
} from './xinghe-usage-data.js';

export type { TraceDetailResponse } from '@fasrun/plugin-insight-common';
