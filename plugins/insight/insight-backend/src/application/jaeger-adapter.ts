// Pluggable Jaeger v2 `/api/v3` + VictoriaLogs HTTP query adapter with strict org/team filtering (SF-7 T007, D-7, R-insight-002).
import {
  FASRUN_OTEL_ATTRS,
  GEN_AI_OTEL_ATTRS,
  sanitizeTelemetryRecord,
  type TelemetryLogLevel,
  type TelemetryLogRecord,
  type TelemetrySpanKind,
  type TelemetrySpanRecord,
  type TelemetrySpanStatus,
  type TraceSearchFilter,
} from '@fasrun/plugin-insight-common';

interface OtlpAnyValue {
  readonly stringValue?: string;
  readonly intValue?: string | number;
  readonly doubleValue?: number;
  readonly boolValue?: boolean;
  readonly arrayValue?: { readonly values?: readonly OtlpAnyValue[] };
}

interface OtlpKeyValue {
  readonly key: string;
  readonly value?: OtlpAnyValue;
}

interface OtlpSpan {
  readonly traceId?: string;
  readonly spanId?: string;
  readonly parentSpanId?: string;
  readonly name?: string;
  readonly startTimeUnixNano?: string | number;
  readonly endTimeUnixNano?: string | number;
  readonly attributes?: readonly OtlpKeyValue[];
  readonly events?: ReadonlyArray<{
    readonly name?: string;
    readonly timeUnixNano?: string | number;
    readonly attributes?: readonly OtlpKeyValue[];
  }>;
  readonly status?: { readonly code?: number | string };
}

interface OtlpResourceSpansResponse {
  readonly result?: {
    readonly resourceSpans?: ReadonlyArray<{
      readonly resource?: { readonly attributes?: readonly OtlpKeyValue[] };
      readonly scopeSpans?: ReadonlyArray<{ readonly spans?: readonly OtlpSpan[] }>;
    }>;
  };
  readonly resourceSpans?: ReadonlyArray<{
    readonly resource?: { readonly attributes?: readonly OtlpKeyValue[] };
    readonly scopeSpans?: ReadonlyArray<{ readonly spans?: readonly OtlpSpan[] }>;
  }>;
}

function decodeOtlpValue(val: OtlpAnyValue | undefined): unknown {
  if (!val) return undefined;
  if (val.stringValue !== undefined) return val.stringValue;
  if (val.intValue !== undefined) return Number(val.intValue);
  if (val.doubleValue !== undefined) return val.doubleValue;
  if (val.boolValue !== undefined) return val.boolValue;
  if (val.arrayValue?.values) return val.arrayValue.values.map(decodeOtlpValue);
  return undefined;
}

function decodeAttributes(kvs: readonly OtlpKeyValue[] | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const kv of kvs ?? []) {
    out[kv.key] = decodeOtlpValue(kv.value);
  }
  return sanitizeTelemetryRecord(out);
}

function nanoToMs(nano: string | number | undefined): number {
  if (nano === undefined) return 0;
  const n = typeof nano === 'number' ? nano : Number(nano);
  if (!Number.isFinite(n)) return 0;
  return n > 1e14 ? Math.floor(n / 1_000_000) : n;
}

function mapStatus(code: number | string | undefined): TelemetrySpanStatus {
  if (code === 2 || code === 'STATUS_CODE_ERROR' || code === 'error') return 'error';
  if (code === 1 || code === 'STATUS_CODE_OK' || code === 'ok') return 'ok';
  return 'unset';
}

function inferKind(name: string, attrs: Readonly<Record<string, unknown>>): TelemetrySpanKind {
  if (attrs[GEN_AI_OTEL_ATTRS.REQUEST_MODEL]) return 'model_call';
  if (name.startsWith('gate.wait') || attrs[FASRUN_OTEL_ATTRS.GATE_ID]) return 'gate_wait';
  if (name.startsWith('step.run') || attrs[FASRUN_OTEL_ATTRS.STEP_ID]) return 'step_run';
  return 'internal';
}

/** Converts Jaeger v2 `/api/v3` OTLP JSON payload into sanitized `TelemetrySpanRecord[]` strictly scoped to `expectedOrgId`. */
function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function parseJaegerV3Spans(
  payload: OtlpResourceSpansResponse,
  expectedOrgId: string,
): readonly TelemetrySpanRecord[] {
  const resourceSpans = payload.result?.resourceSpans ?? payload.resourceSpans ?? [];
  const results: TelemetrySpanRecord[] = [];
  for (const rs of resourceSpans) {
    const resourceAttrs = decodeAttributes(rs.resource?.attributes);
    for (const ss of rs.scopeSpans ?? []) {
      for (const span of ss.spans ?? []) {
        const spanAttrs: Record<string, unknown> = { ...resourceAttrs, ...decodeAttributes(span.attributes) };
        const orgId = strOrNull(spanAttrs[FASRUN_OTEL_ATTRS.ORG_ID]) ?? '';
        // Strict tenant boundary: never return spans belonging to another org even if returned by shared Jaeger.
        if (orgId !== expectedOrgId) continue;

        const startTimeMs = nanoToMs(span.startTimeUnixNano);
        const endTimeMs = Math.max(nanoToMs(span.endTimeUnixNano), startTimeMs);
        const name = span.name ?? 'span';
        results.push({
          traceId: span.traceId ?? '',
          spanId: span.spanId ?? '',
          parentSpanId: span.parentSpanId && span.parentSpanId.length > 0 ? span.parentSpanId : null,
          name,
          kind: inferKind(name, spanAttrs),
          status: mapStatus(span.status?.code),
          orgId,
          workId: strOrNull(spanAttrs[FASRUN_OTEL_ATTRS.WORK_ID]),
          executionId: strOrNull(spanAttrs[FASRUN_OTEL_ATTRS.EXECUTION_ID]),
          controlFlowVersion: strOrNull(spanAttrs[FASRUN_OTEL_ATTRS.CONTROL_FLOW_VERSION]),
          stepId: strOrNull(spanAttrs[FASRUN_OTEL_ATTRS.STEP_ID]),
          teamId: strOrNull(spanAttrs[FASRUN_OTEL_ATTRS.TEAM]),
          startTimeMs,
          endTimeMs,
          durationMs: endTimeMs - startTimeMs,
          attributes: spanAttrs,
          events: (span.events ?? []).map((ev) => ({
            name: ev.name ?? 'event',
            timestamp: new Date(nanoToMs(ev.timeUnixNano)).toISOString(),
            attributes: decodeAttributes(ev.attributes),
          })),
        });
      }
    }
  }
  return results;
}

export interface JaegerV3HttpAdapter {
  searchTraces(filter: TraceSearchFilter): Promise<readonly TelemetrySpanRecord[]>;
  getTraceSpans(orgId: string, traceId: string): Promise<readonly TelemetrySpanRecord[]>;
  getTraceLogs(orgId: string, traceId: string): Promise<readonly TelemetryLogRecord[]>;
}

export interface CreateJaegerV3HttpAdapterOptions {
  readonly jaegerQueryUrl: string;
  readonly victoriaLogsUrl?: string;
  readonly fetchImpl?: typeof fetch;
}

export function createJaegerV3HttpAdapter(options: CreateJaegerV3HttpAdapterOptions): JaegerV3HttpAdapter {
  const jaegerBase = options.jaegerQueryUrl.replace(/\/+$/, '');
  const vlBase = options.victoriaLogsUrl?.replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;

  return {
    async searchTraces(filter: TraceSearchFilter): Promise<readonly TelemetrySpanRecord[]> {
      const params = new URLSearchParams();
      params.set('query.service_name', 'fasrun-core-svc');
      params.set(`query.attributes.${FASRUN_OTEL_ATTRS.ORG_ID}`, filter.orgId);
      if (filter.workId) params.set(`query.attributes.${FASRUN_OTEL_ATTRS.WORK_ID}`, filter.workId);
      if (filter.executionId) params.set(`query.attributes.${FASRUN_OTEL_ATTRS.EXECUTION_ID}`, filter.executionId);
      if (filter.teamId) params.set(`query.attributes.${FASRUN_OTEL_ATTRS.TEAM}`, filter.teamId);
      if (filter.limit) params.set('query.num_traces', String(filter.limit));

      const res = await fetchFn(`${jaegerBase}/api/v3/traces?${params.toString()}`);
      if (!res.ok) return [];
      const body = (await res.json()) as OtlpResourceSpansResponse;
      return parseJaegerV3Spans(body, filter.orgId);
    },

    async getTraceSpans(orgId: string, traceId: string): Promise<readonly TelemetrySpanRecord[]> {
      const res = await fetchFn(`${jaegerBase}/api/v3/traces/${encodeURIComponent(traceId)}`);
      if (!res.ok) return [];
      const body = (await res.json()) as OtlpResourceSpansResponse;
      return parseJaegerV3Spans(body, orgId);
    },

    async getTraceLogs(orgId: string, traceId: string): Promise<readonly TelemetryLogRecord[]> {
      if (!vlBase) return [];
      const params = new URLSearchParams({
        query: `traceId:${traceId} AND orgId:${orgId}`,
      });
      const res = await fetchFn(`${vlBase}/select/logsql/query?${params.toString()}`);
      if (!res.ok) return [];
      const text = await res.text();
      const logs: TelemetryLogRecord[] = [];
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed) as Record<string, unknown>;
          if (obj['orgId'] !== orgId) continue;
          const levelRaw = strOrNull(obj['level']) ?? 'info';
          const level: TelemetryLogLevel =
            levelRaw === 'debug' ||
            levelRaw === 'info' ||
            levelRaw === 'warn' ||
            levelRaw === 'error' ||
            levelRaw === 'fatal'
              ? levelRaw
              : 'info';
          logs.push({
            timestamp: strOrNull(obj['timestamp']) ?? strOrNull(obj['_time']) ?? new Date().toISOString(),
            level,
            component: strOrNull(obj['component']) ?? 'fasrun-core-svc',
            plugin: strOrNull(obj['plugin']) ?? 'insight',
            traceId,
            spanId: strOrNull(obj['spanId']) ?? '',
            orgId,
            workId: strOrNull(obj['workId']),
            executionId: strOrNull(obj['executionId']),
            stepId: strOrNull(obj['stepId']),
            teamId: strOrNull(obj['teamId']),
            message: strOrNull(obj['message']) ?? strOrNull(obj['_msg']) ?? '',
            attributes: sanitizeTelemetryRecord(
              obj['attributes'] && typeof obj['attributes'] === 'object'
                ? (obj['attributes'] as Record<string, unknown>)
                : {},
            ),
          });
        } catch {
          // Skip malformed log line
        }
      }
      return logs;
    },
  };
}
