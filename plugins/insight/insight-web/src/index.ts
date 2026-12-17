// @fasrun/plugin-insight-web: C2 Observable Execution Traces, C13 Usage Insights & C16 Platform Telemetry (SF-8 T012, D-9).
export { AdminTracesPage, type AdminTracesPageProps } from './AdminTracesPage.js';
export { AdminUsageInsightsPage, type AdminUsageInsightsPageProps } from './AdminUsageInsightsPage.js';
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
export { XINGHE_OBSERVABLE_TRACES } from './xinghe-traces-data.js';
export {
  XINGHE_TELEMETRY_CONFIG,
  XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  XINGHE_USAGE_DAILY_ROLLUPS,
  XINGHE_USAGE_ORG_ID,
} from './xinghe-usage-data.js';
