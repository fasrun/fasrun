// @fasrun/plugin-insight-web: C2 Observable Execution Traces Frontend Plugin (SF-7 T009, D-7, D-8).
export { AdminTracesPage, type AdminTracesPageProps } from './AdminTracesPage.js';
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
