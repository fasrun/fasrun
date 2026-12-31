import type { TicketReference } from '@fasrun/ui';
import type { TraceDetailResponse } from '@fasrun/plugin-insight-common';
// View models for @fasrun/plugin-insight-web C2 Observable Execution Traces (SF-7 T009, D-7, D-8, TC-UI-004).
export interface TraceSpanEventItem {
  readonly timestamp: string;
  readonly name: string;
  readonly detail: string;
}

export interface TraceSpanNode {
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly depth: number;
  readonly name: string;
  readonly serviceName: string;
  readonly status: 'ok' | 'error' | 'waiting';
  readonly durationMs: number;
  readonly offsetPct: number;
  readonly widthPct: number;
  readonly attributes: Readonly<Record<string, string | number>>;
  readonly events: readonly TraceSpanEventItem[];
}

export interface CorrelatedTraceLog {
  readonly id: string;
  readonly timestamp: string;
  readonly level: 'info' | 'warn' | 'error';
  readonly spanId: string;
  readonly message: string;
}

export interface TraceAuditReconciliation {
  readonly matched: boolean | null;
  readonly callMode: 'personal_subscription' | 'team_api';
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly auditInputTokens: number | null;
  readonly auditOutputTokens: number | null;
  readonly costCents?: number;
  readonly teamApiCostUsd?: number;
  readonly summary: string;
}

export interface ObservableTraceModel extends TicketReference {
  readonly triggerMemberId?: string | undefined;
  readonly timedOut?: boolean | undefined;
  nodeCode?: string | null;
  readonly spanCount?: number;
  readonly auditEvents?: readonly {
    id: string;
    action: string;
    createdAt: string;
    actorId: string;
    requestId: string;
  }[];
  readonly traceId: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly workId: string;
  readonly workKey: string;
  readonly workTitle: string;
  readonly executionId: string;
  readonly executionCode: string;
  readonly rootOperation: string;
  readonly status: 'ok' | 'error' | 'running';
  readonly totalDurationMs: number;
  readonly startedAt: string;
  readonly spans: readonly TraceSpanNode[];
  readonly logs: readonly CorrelatedTraceLog[];
  readonly usageReconciliation: TraceAuditReconciliation | null;
}

export interface InsightTracesStateSnapshot {
  readonly orgId: string;
  readonly orgName: string;
  readonly teamId: string | null;
  readonly teamName: string;
  readonly traces: readonly ObservableTraceModel[];
}

export interface InsightTracesActions {
  readonly searchTraces?: (
    filter: { key: 'workId' | 'executionId' | 'traceId' | 'q'; value: string },
    signal: AbortSignal,
  ) => Promise<InsightTracesStateSnapshot['traces']>;
  readonly loadTrace?: (id: string, signal: AbortSignal) => Promise<TraceDetailResponse>;
  readonly onOpenWorkDetail?: (workId: string) => void;
  readonly onOpenExecutionDetail?: (executionId: string) => void;
}
