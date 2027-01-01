// OpenTelemetry minimal observability recorder & service contracts for all Fasrun hosts and plugins (SF-7 T006, D-6, R-insight-001).
import { randomBytes } from 'node:crypto';
import { createServiceRef } from '@fasrun/backend-plugin-api';
import { redactSecretString } from '@fasrun/contracts-core';
import {
  assertTelemetrySafePayload,
  FASRUN_GATE_WAIT_DURATION_METRIC,
  FASRUN_OTEL_ATTRS,
  GEN_AI_OTEL_ATTRS,
  sanitizeTelemetryRecord,
  type DataRefTelemetryOp,
  type GateMetricsQuery,
  type GateMetricsSummary,
  type HoursBaselineRecord,
  type M5UsageAttributionSourceRecord,
  type NodeTelemetryState,
  type PersonalActivityResponse,
  type PersonalAnalyticsResponse,
  type PersonalCostsResponse,
  type PersonalInsightQuery,
  type ProductEventRecord,
  type SubmitWorkFeedbackInput,
  type TelemetryConfigRecord,
  type TelemetryEnvelope,
  type TelemetryLogLevel,
  type TelemetryLogRecord,
  type TelemetryMetricRecord,
  type TelemetryReportRecord,
  type TelemetryReportRequest,
  type TelemetrySpanEventRecord,
  type TelemetrySpanRecord,
  type TelemetrySpanStatus,
  type TraceDetailResponse,
  type TraceSearchFilter,
  type TraceSummary,
  type UpsertHoursBaselinesInput,
  type UsageAttributionDailyRecord,
  type UsageDailyRollupRecord,
  type UsageDailySourceRecord,
  type UsageInsightCsvExport,
  type UsageInsightQuery,
  type UsageInsightReport,
  type UpdateTelemetryConfigInput,
  type WorkFeedbackRecord,
  type WorkFeedbackSummary,
  type WorkRetrospectiveFeedbackContext,
} from '@fasrun/plugin-insight-common';
import { metrics, SpanStatusCode, trace, type Attributes, type Histogram, type Tracer } from '@opentelemetry/api';

export interface TelemetrySink {
  emit(envelope: TelemetryEnvelope): void | Promise<void>;
}

export interface StepRunTelemetryInput {
  readonly traceId?: string;
  readonly spanId?: string;
  readonly parentSpanId?: string | null;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string | null;
  readonly controlFlowVersion: string;
  readonly stepId: string;
  readonly teamId: string;
  readonly name?: string;
  readonly status?: TelemetrySpanStatus;
  readonly startTimeMs?: number;
  readonly endTimeMs?: number;
  readonly genAi?: {
    readonly requestedModel?: string;
    readonly system: string;
    readonly model: string;
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly callMode?: string;
  };
  readonly events?: readonly TelemetrySpanEventRecord[];
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export interface DataRefAccessTelemetryInput {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string | null;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly controlFlowVersion: string;
  readonly stepId: string;
  readonly teamId: string;
  readonly operation: DataRefTelemetryOp;
  readonly dataRef: string;
  readonly version: string;
  readonly labels: readonly string[];
  readonly timestamp?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export interface NodeStateTelemetryInput {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string | null;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string;
  readonly controlFlowVersion: string;
  readonly stepId: string;
  readonly teamId: string;
  readonly nodeId: string;
  readonly state: NodeTelemetryState;
  readonly reason?: string;
  readonly timestamp?: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export interface GateWaitTelemetryInput {
  readonly traceId: string;
  readonly spanId?: string;
  readonly parentSpanId?: string | null;
  readonly orgId: string;
  readonly workId: string;
  readonly executionId: string | null;
  readonly controlFlowVersion: string;
  readonly stepId: string;
  readonly teamId: string;
  readonly gateId: string;
  readonly gateKind: string;
  readonly waitDurationMs: number;
  readonly startTimeMs?: number;
  readonly endTimeMs?: number;
  readonly status?: TelemetrySpanStatus;
  readonly attributes?: Readonly<Record<string, unknown>>;
}

export interface TelemetryLogInput {
  readonly level: TelemetryLogLevel;
  readonly component: string;
  readonly plugin: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly orgId: string;
  readonly workId?: string | null;
  readonly executionId?: string | null;
  readonly stepId?: string | null;
  readonly teamId?: string | null;
  readonly message: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
  readonly timestamp?: string;
}

export interface FasrunTelemetryRecorder {
  generateTraceId(): string;
  generateSpanId(): string;
  addSink(sink: TelemetrySink): void;
  recordStepRun(input: StepRunTelemetryInput): Promise<TelemetrySpanRecord>;
  recordDataRefAccess(input: DataRefAccessTelemetryInput): Promise<{
    readonly span: TelemetrySpanRecord;
    readonly event: TelemetrySpanEventRecord;
  }>;
  recordNodeStateEvent(input: NodeStateTelemetryInput): Promise<{
    readonly span: TelemetrySpanRecord;
    readonly event: TelemetrySpanEventRecord;
  }>;
  recordGateWait(input: GateWaitTelemetryInput): Promise<{
    readonly span: TelemetrySpanRecord;
    readonly metric: TelemetryMetricRecord;
  }>;
  recordLog(input: TelemetryLogInput): Promise<TelemetryLogRecord>;
}

export interface CreateFasrunTelemetryRecorderOptions {
  readonly tracerName?: string;
  readonly meterName?: string;
  readonly sinks?: readonly TelemetrySink[];
  readonly clock?: () => Date;
  readonly strictRejectRawContent?: boolean;
}

function toOtelAttributes(record: Readonly<Record<string, unknown>>): Attributes {
  const out: Attributes = {};
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v;
    } else if (Array.isArray(v) && v.every((item) => typeof item === 'string')) {
      out[k] = v;
    }
  }
  return out;
}

export function generateOtelTraceId(): string {
  return randomBytes(16).toString('hex');
}

export function generateOtelSpanId(): string {
  return randomBytes(8).toString('hex');
}

/** Creates the unified OpenTelemetry + minimal-observability-set recorder (SF-7 T006, D-6, R-insight-001). */
export function createFasrunTelemetryRecorder(
  options: CreateFasrunTelemetryRecorderOptions = {},
): FasrunTelemetryRecorder {
  const clock = options.clock ?? (() => new Date());
  const strictReject = options.strictRejectRawContent ?? true;
  const sinks: TelemetrySink[] = [...(options.sinks ?? [])];
  const tracer: Tracer = trace.getTracer(options.tracerName ?? 'fasrun.insight', '0.1.0');
  const meter = metrics.getMeter(options.meterName ?? 'fasrun.insight', '0.1.0');
  const gateWaitHistogram: Histogram = meter.createHistogram(FASRUN_GATE_WAIT_DURATION_METRIC, {
    description: 'Human gate wait duration in milliseconds',
    unit: 'ms',
  });

  const dispatch = async (envelope: TelemetryEnvelope): Promise<void> => {
    for (const sink of sinks) {
      await sink.emit(envelope);
    }
  };

  const guardAndSanitize = (attrs: Readonly<Record<string, unknown>> | undefined): Record<string, unknown> => {
    if (!attrs) return {};
    if (strictReject) {
      assertTelemetrySafePayload(attrs);
    }
    return sanitizeTelemetryRecord(attrs);
  };

  return {
    generateTraceId: generateOtelTraceId,
    generateSpanId: generateOtelSpanId,

    addSink(sink: TelemetrySink): void {
      sinks.push(sink);
    },

    async recordStepRun(input: StepRunTelemetryInput): Promise<TelemetrySpanRecord> {
      const safeExtra = guardAndSanitize(input.attributes);
      const nowMs = clock().getTime();
      const startTimeMs = input.startTimeMs ?? nowMs;
      const endTimeMs = Math.max(input.endTimeMs ?? nowMs, startTimeMs);
      const traceId = input.traceId ?? generateOtelTraceId();
      const spanId = input.spanId ?? generateOtelSpanId();
      const status: TelemetrySpanStatus = input.status ?? 'ok';

      const attributes: Record<string, unknown> = {
        ...safeExtra,
        [FASRUN_OTEL_ATTRS.ORG_ID]: input.orgId,
        [FASRUN_OTEL_ATTRS.WORK_ID]: input.workId,
        [FASRUN_OTEL_ATTRS.EXECUTION_ID]: input.executionId,
        [FASRUN_OTEL_ATTRS.CONTROL_FLOW_VERSION]: input.controlFlowVersion,
        [FASRUN_OTEL_ATTRS.STEP_ID]: input.stepId,
        [FASRUN_OTEL_ATTRS.TEAM]: input.teamId,
      };
      if (input.genAi) {
        attributes[GEN_AI_OTEL_ATTRS.SYSTEM] = input.genAi.system;
        attributes[GEN_AI_OTEL_ATTRS.REQUEST_MODEL] = input.genAi.requestedModel ?? input.genAi.model;
        attributes[GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS] = input.genAi.inputTokens;
        attributes[GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS] = input.genAi.outputTokens;
        if (input.genAi.callMode) {
          attributes[FASRUN_OTEL_ATTRS.CALL_MODE] = input.genAi.callMode;
        }
      }

      const spanName = input.name ?? `step.run:${input.stepId}`;
      const otelSpan = tracer.startSpan(spanName, {
        startTime: startTimeMs,
        attributes: toOtelAttributes(attributes),
      });
      const events = (input.events ?? []).map((ev) => {
        const sanitizedEventAttrs = guardAndSanitize(ev.attributes);
        otelSpan.addEvent(ev.name, toOtelAttributes(sanitizedEventAttrs));
        return {
          name: ev.name,
          timestamp: ev.timestamp,
          attributes: sanitizedEventAttrs,
        };
      });
      if (status === 'error') {
        otelSpan.setStatus({ code: SpanStatusCode.ERROR });
      } else if (status === 'ok') {
        otelSpan.setStatus({ code: SpanStatusCode.OK });
      }
      otelSpan.end(endTimeMs);

      const record: TelemetrySpanRecord = {
        traceId,
        spanId,
        parentSpanId: input.parentSpanId ?? null,
        name: spanName,
        kind: input.genAi ? 'model_call' : 'step_run',
        status,
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        controlFlowVersion: input.controlFlowVersion,
        stepId: input.stepId,
        teamId: input.teamId,
        startTimeMs,
        endTimeMs,
        durationMs: endTimeMs - startTimeMs,
        attributes,
        events,
      };
      await dispatch({ kind: 'span', data: record });
      return record;
    },

    async recordDataRefAccess(input: DataRefAccessTelemetryInput) {
      const safeExtra = guardAndSanitize(input.attributes);
      const now = clock();
      const timestamp = input.timestamp ?? now.toISOString();
      const eventName = input.operation === 'read' ? 'fasrun.data_ref.read' : 'fasrun.data_ref.write';
      const eventAttrs: Record<string, unknown> = {
        ...safeExtra,
        [FASRUN_OTEL_ATTRS.DATA_REF]: input.dataRef,
        [FASRUN_OTEL_ATTRS.DATA_REF_VERSION]: input.version,
        [FASRUN_OTEL_ATTRS.DATA_REF_LABELS]: [...input.labels],
        [FASRUN_OTEL_ATTRS.DATA_REF_OP]: input.operation,
      };
      const event: TelemetrySpanEventRecord = {
        name: eventName,
        timestamp,
        attributes: eventAttrs,
      };
      const span = await this.recordStepRun({
        traceId: input.traceId,
        spanId: input.spanId,
        parentSpanId: input.parentSpanId ?? null,
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        controlFlowVersion: input.controlFlowVersion,
        stepId: input.stepId,
        teamId: input.teamId,
        name: eventName,
        startTimeMs: now.getTime(),
        endTimeMs: now.getTime(),
        events: [event],
        attributes: eventAttrs,
      });
      return { span, event };
    },

    async recordNodeStateEvent(input: NodeStateTelemetryInput) {
      const safeExtra = guardAndSanitize(input.attributes);
      const now = clock();
      const timestamp = input.timestamp ?? now.toISOString();
      const eventName = `fasrun.node.${input.state}`;
      const eventAttrs: Record<string, unknown> = {
        ...safeExtra,
        [FASRUN_OTEL_ATTRS.NODE_ID]: input.nodeId,
        [FASRUN_OTEL_ATTRS.NODE_STATE]: input.state,
        ...(input.reason ? { reason: redactSecretString(input.reason) } : {}),
      };
      const event: TelemetrySpanEventRecord = {
        name: eventName,
        timestamp,
        attributes: eventAttrs,
      };
      const span = await this.recordStepRun({
        traceId: input.traceId,
        spanId: input.spanId,
        parentSpanId: input.parentSpanId ?? null,
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        controlFlowVersion: input.controlFlowVersion,
        stepId: input.stepId,
        teamId: input.teamId,
        name: eventName,
        status: input.state === 'heartbeat_lost' ? 'error' : 'ok',
        startTimeMs: now.getTime(),
        endTimeMs: now.getTime(),
        events: [event],
        attributes: eventAttrs,
      });
      return { span, event };
    },

    async recordGateWait(input: GateWaitTelemetryInput) {
      const safeExtra = guardAndSanitize(input.attributes);
      const now = clock();
      const endTimeMs = input.endTimeMs ?? now.getTime();
      const startTimeMs = input.startTimeMs ?? Math.max(0, endTimeMs - input.waitDurationMs);
      const spanId = input.spanId ?? generateOtelSpanId();
      const status: TelemetrySpanStatus = input.status ?? 'ok';

      const attributes: Record<string, unknown> = {
        ...safeExtra,
        [FASRUN_OTEL_ATTRS.ORG_ID]: input.orgId,
        [FASRUN_OTEL_ATTRS.WORK_ID]: input.workId,
        [FASRUN_OTEL_ATTRS.EXECUTION_ID]: input.executionId,
        [FASRUN_OTEL_ATTRS.CONTROL_FLOW_VERSION]: input.controlFlowVersion,
        [FASRUN_OTEL_ATTRS.STEP_ID]: input.stepId,
        [FASRUN_OTEL_ATTRS.TEAM]: input.teamId,
        [FASRUN_OTEL_ATTRS.GATE_ID]: input.gateId,
        [FASRUN_OTEL_ATTRS.GATE_KIND]: input.gateKind,
      };

      const otelSpan = tracer.startSpan(`gate.wait:${input.gateKind}`, {
        startTime: startTimeMs,
        attributes: toOtelAttributes(attributes),
      });
      otelSpan.setStatus({ code: status === 'error' ? SpanStatusCode.ERROR : SpanStatusCode.OK });
      otelSpan.end(endTimeMs);

      gateWaitHistogram.record(input.waitDurationMs, toOtelAttributes(attributes));

      const span: TelemetrySpanRecord = {
        traceId: input.traceId,
        spanId,
        parentSpanId: input.parentSpanId ?? null,
        name: `gate.wait:${input.gateKind}`,
        kind: 'gate_wait',
        status,
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        controlFlowVersion: input.controlFlowVersion,
        stepId: input.stepId,
        teamId: input.teamId,
        startTimeMs,
        endTimeMs,
        durationMs: input.waitDurationMs,
        attributes,
        events: [],
      };
      const metric: TelemetryMetricRecord = {
        name: FASRUN_GATE_WAIT_DURATION_METRIC,
        value: input.waitDurationMs,
        unit: 'ms',
        timestamp: now.toISOString(),
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        teamId: input.teamId,
        attributes,
      };

      await dispatch({ kind: 'span', data: span });
      await dispatch({ kind: 'metric', data: metric });
      return { span, metric };
    },

    async recordLog(input: TelemetryLogInput): Promise<TelemetryLogRecord> {
      const safeAttrs = guardAndSanitize(input.attributes);
      const record: TelemetryLogRecord = {
        timestamp: input.timestamp ?? clock().toISOString(),
        level: input.level,
        component: input.component,
        plugin: input.plugin,
        traceId: input.traceId,
        spanId: input.spanId,
        orgId: input.orgId,
        workId: input.workId ?? null,
        executionId: input.executionId ?? null,
        stepId: input.stepId ?? null,
        teamId: input.teamId ?? null,
        message: redactSecretString(input.message),
        attributes: {
          ...safeAttrs,
          ...(input.workId ? { [FASRUN_OTEL_ATTRS.WORK_ID]: input.workId } : {}),
          ...(input.executionId ? { [FASRUN_OTEL_ATTRS.EXECUTION_ID]: input.executionId } : {}),
          ...(input.stepId ? { [FASRUN_OTEL_ATTRS.STEP_ID]: input.stepId } : {}),
          ...(input.teamId ? { [FASRUN_OTEL_ATTRS.TEAM]: input.teamId } : {}),
        },
      };
      await dispatch({ kind: 'log', data: record });
      return record;
    },
  };
}

/** In-memory telemetry sink collecting emitted spans, logs, and metrics for inspection and testing. */
export interface InMemoryTelemetryCollector extends TelemetrySink {
  readonly spans: readonly TelemetrySpanRecord[];
  readonly logs: readonly TelemetryLogRecord[];
  readonly metrics: readonly TelemetryMetricRecord[];
  clear(): void;
}

export function createInMemoryTelemetryCollector(): InMemoryTelemetryCollector {
  const spans: TelemetrySpanRecord[] = [];
  const logs: TelemetryLogRecord[] = [];
  const metricsList: TelemetryMetricRecord[] = [];
  return {
    get spans() {
      return spans;
    },
    get logs() {
      return logs;
    },
    get metrics() {
      return metricsList;
    },
    emit(envelope) {
      if (envelope.kind === 'span') spans.push(envelope.data);
      else if (envelope.kind === 'log') logs.push(envelope.data);
      else metricsList.push(envelope.data);
    },
    clear() {
      spans.length = 0;
      logs.length = 0;
      metricsList.length = 0;
    },
  };
}

export const telemetryRecorderServiceRef = createServiceRef<FasrunTelemetryRecorder>({
  id: 'insight.telemetryRecorder',
});

export interface InsightQueryService {
  searchTraces(filter: TraceSearchFilter): Promise<readonly TraceSummary[]>;
  getTraceDetail(input: {
    readonly orgId: string;
    readonly traceId: string;
    readonly allowedTeamIds?: readonly string[];
  }): Promise<TraceDetailResponse | undefined>;
  getGateMetrics(query: GateMetricsQuery): Promise<GateMetricsSummary>;
}

export const insightQueryServiceRef = createServiceRef<InsightQueryService>({
  id: 'insight.queryService',
});

export interface UsageInsightScopeContext {
  readonly mode: 'organization' | 'team' | 'forbidden';
  readonly allowedTeamIds?: readonly string[];
  readonly isOrgAdmin: boolean;
  readonly isPurePlatformAdmin?: boolean;
}

export interface UsageInsightService {
  getHoursBaselines(orgId: string): Promise<readonly HoursBaselineRecord[]>;
  upsertHoursBaselines(input: {
    readonly orgId: string;
    readonly payload: UpsertHoursBaselinesInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<readonly HoursBaselineRecord[]>;
  runDailyRollup(input: {
    readonly orgId: string;
    readonly metricDate: string;
    readonly records: readonly UsageDailySourceRecord[];
    readonly actorId: string;
  }): Promise<readonly UsageDailyRollupRecord[]>;
  queryUsageInsight(input: {
    readonly orgId: string;
    readonly query?: UsageInsightQuery;
    readonly scope: UsageInsightScopeContext;
  }): Promise<UsageInsightReport>;
  exportUsageInsightCsv(input: {
    readonly includeCost?: boolean;
    readonly orgId: string;
    readonly query?: UsageInsightQuery;
    readonly scope: UsageInsightScopeContext;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<UsageInsightCsvExport>;
}

export const usageInsightServiceRef = createServiceRef<UsageInsightService>({
  id: 'insight.usageInsightService',
});

export interface ProductTelemetryService {
  recordProductEvent(input: unknown, actorId: string): Promise<ProductEventRecord>;
  recordProductEventSafe(input: unknown, actorId: string): Promise<ProductEventRecord | null>;
  listProductEvents(input: {
    readonly orgId: string;
    readonly fromIso?: string;
    readonly toIso?: string;
    readonly limit?: number;
  }): Promise<readonly ProductEventRecord[]>;
  getTelemetryConfig(): Promise<TelemetryConfigRecord>;
  updateTelemetryConfig(input: {
    readonly payload: UpdateTelemetryConfigInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TelemetryConfigRecord>;
  previewTelemetryReport(input: {
    readonly previewLevel?: 1;
    readonly request?: TelemetryReportRequest;
    readonly actorId: string;
  }): Promise<TelemetryReportRecord>;
  sendTelemetryReport(input: {
    readonly request?: TelemetryReportRequest;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TelemetryReportRecord>;
  listTelemetryReports(limit?: number): Promise<readonly TelemetryReportRecord[]>;
}

export const productTelemetryServiceRef = createServiceRef<ProductTelemetryService>({
  id: 'insight.productTelemetryService',
});

/** Caller authorization scope for B13-B15 personal insights and work feedback (SF-9 T007, D-7, R-insight-005). */
export interface PersonalInsightScopeContext {
  readonly mode: 'member' | 'team' | 'organization' | 'forbidden';
  readonly memberId: string;
  readonly allowedTeamIds?: readonly string[];
  readonly isOrgAdmin: boolean;
  readonly isPurePlatformAdmin?: boolean;
}

/** Work completion and visibility check result resolved by the host before recording lightweight feedback. */
export interface WorkFeedbackTargetInfo {
  readonly workId: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly isCompleted: boolean;
  readonly canView: boolean;
}

/** M5 extended insight service: daily attribution rollups, lightweight work feedback, and personal B13-B15 queries (SF-9 T007, D-7, R-insight-005). */
export interface M5InsightService {
  runAttributionDailyRollup(input: {
    readonly orgId: string;
    readonly records: readonly M5UsageAttributionSourceRecord[];
    readonly actorId: string;
  }): Promise<readonly UsageAttributionDailyRecord[]>;
  submitWorkFeedback(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly memberId: string;
    readonly payload: SubmitWorkFeedbackInput;
    readonly requestId: string;
  }): Promise<WorkFeedbackRecord>;
  getWorkFeedbackForRetrospective(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly scope: PersonalInsightScopeContext;
  }): Promise<WorkRetrospectiveFeedbackContext>;
  getScopedFeedbackSummary(input: {
    readonly orgId: string;
    readonly scope: UsageInsightScopeContext;
    readonly fromDate?: string;
    readonly toDate?: string;
  }): Promise<WorkFeedbackSummary>;
  getPersonalAnalytics(input: {
    readonly orgId: string;
    readonly scope: PersonalInsightScopeContext;
    readonly query?: PersonalInsightQuery;
  }): Promise<PersonalAnalyticsResponse>;
  getPersonalCosts(input: {
    readonly orgId: string;
    readonly scope: PersonalInsightScopeContext;
    readonly query?: PersonalInsightQuery;
  }): Promise<PersonalCostsResponse>;
  getPersonalActivity(input: {
    readonly orgId: string;
    readonly scope: PersonalInsightScopeContext;
    readonly query?: PersonalInsightQuery;
  }): Promise<PersonalActivityResponse>;
}

export const m5InsightServiceRef = createServiceRef<M5InsightService>({
  id: 'insight.m5InsightService',
});
