// Query contracts for insight traces, span trees, correlated logs, usage reconciliation, and gate metrics (SF-7 T007, D-7, R-insight-002).
import type {
  TelemetryLogRecord,
  TelemetryMetricRecord,
  TelemetrySpanRecord,
  TelemetrySpanStatus,
} from './telemetry.js';

export interface TraceSearchFilter {
  readonly executionIds?: readonly string[];
  readonly workIds?: readonly string[];
  readonly traceId?: string;
  readonly orgId: string;
  readonly workId?: string;
  readonly executionId?: string;
  readonly teamId?: string;
  /** Optional allowlist of teamIds the caller is authorized to observe; undefined means org-wide access. */
  readonly allowedTeamIds?: readonly string[];
  readonly status?: TelemetrySpanStatus;
  readonly fromMs?: number;
  readonly toMs?: number;
  readonly limit?: number;
}

export interface TraceSummary {
  readonly timedOut?: boolean;
  readonly traceId: string;
  readonly rootSpanName: string;
  readonly orgId: string;
  readonly workId: string | null;
  readonly executionId: string | null;
  readonly teamId: string | null;
  readonly status: TelemetrySpanStatus;
  readonly startTimeMs: number;
  readonly endTimeMs: number;
  readonly durationMs: number;
  readonly spanCount: number;
  readonly errorCount: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly personalSubscriptionCalls: number;
  readonly teamApiCalls: number;
}

export interface TraceSpanTreeNode {
  readonly span: TelemetrySpanRecord;
  readonly children: readonly TraceSpanTreeNode[];
}

export interface TraceModelUsageBreakdown {
  readonly model: string;
  readonly system: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly callCount: number;
}

export interface TraceUsageSummary {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly personalSubscriptionCalls: number;
  readonly teamApiCalls: number;
  readonly byModel: readonly TraceModelUsageBreakdown[];
}

export interface TraceAuditEventSummary {
  readonly id: string;
  readonly action: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly createdAt: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface TraceDetailResponse {
  readonly traceId: string;
  readonly orgId: string;
  readonly workId: string | null;
  readonly executionId: string | null;
  readonly teamId: string | null;
  readonly rootSpans: readonly TraceSpanTreeNode[];
  readonly spans: readonly TelemetrySpanRecord[];
  readonly logs: readonly TelemetryLogRecord[];
  readonly usage: TraceUsageSummary;
  readonly reconciliation?: {
    readonly otelInputTokens: number;
    readonly otelOutputTokens: number;
    readonly auditInputTokens: number;
    readonly auditOutputTokens: number;
    readonly personalSubscriptionCalls: number;
    readonly teamApiCalls: number;
    readonly teamApiCostUsd: number;
    readonly matched: boolean;
  };
  readonly auditEvents: readonly TraceAuditEventSummary[];
  readonly source: 'jaeger_v3' | 'postgres';
}

export interface GateMetricsQuery {
  readonly orgId: string;
  readonly workId?: string;
  readonly executionId?: string;
  readonly teamId?: string;
  readonly allowedTeamIds?: readonly string[];
  readonly limit?: number;
}

export interface GateMetricsSummary {
  readonly metricName: string;
  readonly sampleCount: number;
  readonly avgWaitMs: number;
  readonly p95WaitMs: number;
  readonly maxWaitMs: number;
  readonly samples: readonly TelemetryMetricRecord[];
}
