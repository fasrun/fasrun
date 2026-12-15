/** Plugin identifier of insight; also its database schema and route prefix (tech plan 2.1). */
export const INSIGHT_PLUGIN_ID = 'insight';

/** Status reported by the insight plugin at /api/insight/v1/status. */
export interface InsightStatus {
  plugin: typeof INSIGHT_PLUGIN_ID;
  status: 'ok';
}

export {
  assertTelemetrySafePayload,
  DATA_REF_TELEMETRY_OPS,
  FASRUN_GATE_WAIT_DURATION_METRIC,
  FASRUN_OTEL_ATTRS,
  FORBIDDEN_TELEMETRY_CONTENT_FIELDS,
  GEN_AI_OTEL_ATTRS,
  NODE_TELEMETRY_STATES,
  sanitizeTelemetryRecord,
  TELEMETRY_LOG_LEVELS,
  TELEMETRY_SPAN_KINDS,
  TELEMETRY_SPAN_STATUSES,
  TelemetryEnvelopeSchema,
  TelemetryLogRecordSchema,
  TelemetryMetricRecordSchema,
  TelemetrySpanEventRecordSchema,
  TelemetrySpanRecordSchema,
  type DataRefTelemetryOp,
  type NodeTelemetryState,
  type TelemetryEnvelope,
  type TelemetryLogLevel,
  type TelemetryLogRecord,
  type TelemetryMetricRecord,
  type TelemetrySpanEventRecord,
  type TelemetrySpanKind,
  type TelemetrySpanRecord,
  type TelemetrySpanStatus,
} from './telemetry.js';
export type {
  GateMetricsQuery,
  GateMetricsSummary,
  TraceAuditEventSummary,
  TraceDetailResponse,
  TraceModelUsageBreakdown,
  TraceSearchFilter,
  TraceSpanTreeNode,
  TraceSummary,
  TraceUsageSummary,
} from './query.js';
