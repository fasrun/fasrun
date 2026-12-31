// Permission-aware trace search, span tree reconstruction, usage reconciliation, and gate metrics service (SF-7 T007, D-7, R-insight-002).
import {
  FASRUN_GATE_WAIT_DURATION_METRIC,
  FASRUN_OTEL_ATTRS,
  GEN_AI_OTEL_ATTRS,
  type GateMetricsQuery,
  type GateMetricsSummary,
  type TelemetrySpanRecord,
  type TelemetrySpanStatus,
  type TraceAuditEventSummary,
  type TraceDetailResponse,
  type TraceModelUsageBreakdown,
  type TraceSearchFilter,
  type TraceSpanTreeNode,
  type TraceSummary,
  type TraceUsageSummary,
} from '@fasrun/plugin-insight-common';
import type { InsightQueryService } from '@fasrun/plugin-insight-node';
import type { PostgresInsightTelemetryStore } from '../infrastructure/insight-repository.js';
import type { JaegerV3HttpAdapter } from './jaeger-adapter.js';

export type ListTraceAuditEventsFn = (input: {
  readonly orgId: string;
  readonly workId?: string | null;
  readonly executionId?: string | null;
  readonly traceId: string;
}) => Promise<readonly TraceAuditEventSummary[]> | readonly TraceAuditEventSummary[];

export interface CreateInsightQueryServiceOptions {
  readonly store: PostgresInsightTelemetryStore;
  readonly jaegerAdapter?: JaegerV3HttpAdapter;
  readonly listAuditEventsForTrace?: ListTraceAuditEventsFn;
  readonly listUsageForExecution?: (
    orgId: string,
    workId: string,
    executionId: string,
  ) => Promise<
    readonly {
      callMode: string;
      promptTokens: number;
      completionTokens: number;
      estimatedCostCents: number;
    }[]
  >;
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function buildSpanTree(spans: readonly TelemetrySpanRecord[]): readonly TraceSpanTreeNode[] {
  const byId = new Map<string, { span: TelemetrySpanRecord; children: TraceSpanTreeNode[] }>();
  const sorted = [...spans].sort((a, b) => a.startTimeMs - b.startTimeMs);
  for (const span of sorted) {
    byId.set(span.spanId, { span, children: [] });
  }
  const roots: TraceSpanTreeNode[] = [];
  for (const span of sorted) {
    const node = byId.get(span.spanId)!;
    if (span.parentSpanId && byId.has(span.parentSpanId)) {
      byId.get(span.parentSpanId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export function aggregateTraceUsage(spans: readonly TelemetrySpanRecord[]): TraceUsageSummary {
  let inputTokens = 0;
  let outputTokens = 0;
  let personalSubscriptionCalls = 0;
  let teamApiCalls = 0;
  const modelMap = new Map<
    string,
    { model: string; system: string; inputTokens: number; outputTokens: number; callCount: number }
  >();

  for (const span of spans) {
    const inTok = asNumber(span.attributes[GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS]);
    const outTok = asNumber(span.attributes[GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS]);
    const callMode = span.attributes[FASRUN_OTEL_ATTRS.CALL_MODE];
    const model = span.attributes[GEN_AI_OTEL_ATTRS.REQUEST_MODEL];
    const system = span.attributes[GEN_AI_OTEL_ATTRS.SYSTEM];

    if (inTok > 0 || outTok > 0 || typeof model === 'string') {
      inputTokens += inTok;
      outputTokens += outTok;
      if (callMode === 'personal_subscription') personalSubscriptionCalls += 1;
      else if (callMode === 'team_api') teamApiCalls += 1;

      const modelKey = typeof model === 'string' ? model : 'unknown';
      const systemKey = typeof system === 'string' ? system : 'unknown';
      const prev = modelMap.get(`${systemKey}:${modelKey}`) ?? {
        model: modelKey,
        system: systemKey,
        inputTokens: 0,
        outputTokens: 0,
        callCount: 0,
      };
      prev.inputTokens += inTok;
      prev.outputTokens += outTok;
      prev.callCount += 1;
      modelMap.set(`${systemKey}:${modelKey}`, prev);
    }
  }

  const byModel: TraceModelUsageBreakdown[] = [...modelMap.values()].map((m) => ({
    model: m.model,
    system: m.system,
    inputTokens: m.inputTokens,
    outputTokens: m.outputTokens,
    totalTokens: m.inputTokens + m.outputTokens,
    callCount: m.callCount,
  }));

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    personalSubscriptionCalls,
    teamApiCalls,
    byModel,
  };
}

function isTraceAllowedForTeams(
  spans: readonly TelemetrySpanRecord[],
  allowedTeamIds: readonly string[] | undefined,
): boolean {
  if (!allowedTeamIds) return true;
  if (allowedTeamIds.length === 0) return false;
  const allowSet = new Set(allowedTeamIds);
  // Every span with a teamId must belong to the caller's allowed teams, and at least one span must match.
  const teamIds = spans.map((s) => s.teamId).filter((t): t is string => t !== null);
  if (teamIds.length === 0) return false;
  return teamIds.every((t) => allowSet.has(t));
}

export function createInsightQueryService(options: CreateInsightQueryServiceOptions): InsightQueryService {
  return {
    async searchTraces(filter: TraceSearchFilter): Promise<readonly TraceSummary[]> {
      const spans = options.jaegerAdapter
        ? await options.jaegerAdapter.searchTraces(filter)
        : await options.store.listSpans(filter);

      // Apply in-memory defense-in-depth filters for external Jaeger responses as well as local store.
      const filtered = spans.filter((s) => {
        if (filter.traceId && s.traceId !== filter.traceId) return false;
        if (s.orgId !== filter.orgId) return false;
        if (filter.executionIds && (!s.executionId || !filter.executionIds.includes(s.executionId))) return false;
        if (filter.workIds && (!s.workId || !filter.workIds.includes(s.workId))) return false;
        if (filter.workId && s.workId !== filter.workId) return false;
        if (filter.executionId && s.executionId !== filter.executionId) return false;
        if (filter.teamId && s.teamId !== filter.teamId) return false;
        if (filter.allowedTeamIds && (!s.teamId || !filter.allowedTeamIds.includes(s.teamId))) return false;
        if (filter.status && s.status !== filter.status) return false;
        if (filter.fromMs !== undefined && s.startTimeMs < filter.fromMs) return false;
        if (filter.toMs !== undefined && s.startTimeMs > filter.toMs) return false;
        return true;
      });

      const byTrace = new Map<string, TelemetrySpanRecord[]>();
      for (const span of filtered) {
        const list = byTrace.get(span.traceId) ?? [];
        list.push(span);
        byTrace.set(span.traceId, list);
      }

      const summaries: TraceSummary[] = [];
      for (const [traceId, traceSpans] of byTrace.entries()) {
        traceSpans.sort((a, b) => a.startTimeMs - b.startTimeMs);
        const root = traceSpans.find((s) => s.parentSpanId === null) ?? traceSpans[0]!;
        const startTimeMs = Math.min(...traceSpans.map((s) => s.startTimeMs));
        const endTimeMs = Math.max(...traceSpans.map((s) => s.endTimeMs));
        const errorCount = traceSpans.filter((s) => s.status === 'error').length;
        const status: TelemetrySpanStatus = errorCount > 0 ? 'error' : root.status;
        const usage = aggregateTraceUsage(traceSpans);

        summaries.push({
          traceId,
          rootSpanName: root.name,
          orgId: filter.orgId,
          workId: root.workId ?? traceSpans.find((s) => s.workId !== null)?.workId ?? null,
          executionId: root.executionId ?? traceSpans.find((s) => s.executionId !== null)?.executionId ?? null,
          teamId: root.teamId ?? traceSpans.find((s) => s.teamId !== null)?.teamId ?? null,
          status,
          timedOut: traceSpans.some(
            (s) =>
              s.status === 'error' &&
              [
                s.name,
                s.attributes['error.type'],
                s.attributes['fasrun.failure_reason'],
                ...s.events.map((e) => e.name),
              ].some((v) => typeof v === 'string' && /timeout|timed.?out|deadline.exceeded|超时/i.test(v)),
          ),
          startTimeMs,
          endTimeMs,
          durationMs: Math.max(0, endTimeMs - startTimeMs),
          spanCount: traceSpans.length,
          errorCount,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.totalTokens,
          personalSubscriptionCalls: usage.personalSubscriptionCalls,
          teamApiCalls: usage.teamApiCalls,
        });
      }

      summaries.sort((a, b) => b.startTimeMs - a.startTimeMs);
      return summaries.slice(0, filter.limit ?? 50);
    },

    async getTraceDetail(input): Promise<TraceDetailResponse | undefined> {
      const source: 'jaeger_v3' | 'postgres' = options.jaegerAdapter ? 'jaeger_v3' : 'postgres';
      const spans = options.jaegerAdapter
        ? await options.jaegerAdapter.getTraceSpans(input.orgId, input.traceId)
        : await options.store.getTraceSpans(input.orgId, input.traceId);

      const orgSpans = spans.filter((s) => s.orgId === input.orgId);
      if (orgSpans.length === 0) return undefined;
      if (!isTraceAllowedForTeams(orgSpans, input.allowedTeamIds)) return undefined;

      const logs = options.jaegerAdapter
        ? await options.jaegerAdapter.getTraceLogs(input.orgId, input.traceId)
        : await options.store.getTraceLogs(input.orgId, input.traceId);

      const rootSpans = buildSpanTree(orgSpans);
      const usage = aggregateTraceUsage(orgSpans);
      const primary = orgSpans[0]!;
      const workId = primary.workId ?? orgSpans.find((s) => s.workId !== null)?.workId ?? null;
      const executionId = primary.executionId ?? orgSpans.find((s) => s.executionId !== null)?.executionId ?? null;
      const teamId = primary.teamId ?? orgSpans.find((s) => s.teamId !== null)?.teamId ?? null;

      const auditEvents = options.listAuditEventsForTrace
        ? await options.listAuditEventsForTrace({
            orgId: input.orgId,
            workId,
            executionId,
            traceId: input.traceId,
          })
        : [];

      // Never add the ledger and its audit mirror together. A work can have many attempts.
      const calls =
        workId && executionId && options.listUsageForExecution
          ? await options.listUsageForExecution(input.orgId, workId, executionId)
          : [];
      const ledger = calls.length
        ? calls
        : auditEvents
            .filter((e) => {
              const row = e.payload;
              return (
                e.action === 'execution.model_usage_recorded' &&
                (row.traceId
                  ? row.traceId === input.traceId
                  : !!executionId && (row.executionId ?? row.runId) === executionId) &&
                (!row.workId || row.workId === workId)
              );
            })
            .map(({ payload: r }) => ({
              callMode: r.callMode,
              promptTokens: asNumber(r.inputCount ?? r.inputTokens),
              completionTokens: asNumber(r.outputCount ?? r.outputTokens),
              estimatedCostCents: r.callMode === 'team_api' ? asNumber(r.estimatedCostCents ?? r.costCents) : 0,
            }));
      let auditInputTokens = 0,
        auditOutputTokens = 0,
        teamCents = 0;
      for (const call of ledger) {
        auditInputTokens += call.promptTokens;
        auditOutputTokens += call.completionTokens;
        if (call.callMode === 'team_api') teamCents += call.estimatedCostCents;
      }
      const reconciliation = {
        otelInputTokens: usage.inputTokens,
        otelOutputTokens: usage.outputTokens,
        auditInputTokens,
        auditOutputTokens,
        personalSubscriptionCalls: usage.personalSubscriptionCalls,
        teamApiCalls: usage.teamApiCalls,
        teamApiCostUsd: teamCents / 100,
        matched:
          usage.inputTokens === auditInputTokens &&
          usage.outputTokens === auditOutputTokens &&
          usage.teamApiCalls === ledger.filter((c) => c.callMode === 'team_api').length &&
          usage.personalSubscriptionCalls === ledger.filter((c) => c.callMode === 'personal_subscription').length,
      };
      return {
        reconciliation,
        traceId: input.traceId,
        orgId: input.orgId,
        workId,
        executionId,
        teamId,
        rootSpans,
        spans: orgSpans,
        logs: logs.filter((l) => l.orgId === input.orgId),
        usage,
        auditEvents,
        source,
      };
    },

    async getGateMetrics(query: GateMetricsQuery): Promise<GateMetricsSummary> {
      const samples = await options.store.listMetricSamples({
        ...query,
        metricName: FASRUN_GATE_WAIT_DURATION_METRIC,
      });
      if (samples.length === 0) {
        return {
          metricName: FASRUN_GATE_WAIT_DURATION_METRIC,
          sampleCount: 0,
          avgWaitMs: 0,
          p95WaitMs: 0,
          maxWaitMs: 0,
          samples: [],
        };
      }
      const values = samples.map((s) => s.value).sort((a, b) => a - b);
      const sum = values.reduce((acc, v) => acc + v, 0);
      const p95Idx = Math.min(values.length - 1, Math.floor(values.length * 0.95));
      return {
        metricName: FASRUN_GATE_WAIT_DURATION_METRIC,
        sampleCount: values.length,
        avgWaitMs: Math.round(sum / values.length),
        p95WaitMs: values[p95Idx]!,
        maxWaitMs: values[values.length - 1]!,
        samples,
      };
    },
  };
}
