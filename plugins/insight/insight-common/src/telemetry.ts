// OpenTelemetry semantic conventions, minimal observability contracts, and strict secret/raw-content guards (SF-7 T006, D-6, R-insight-001).
import { ErrorCodes, FasrunError, redactSecrets } from '@fasrun/contracts-core';
import { z } from 'zod';

/** Standardized Fasrun OpenTelemetry span & log attribute keys (R-insight-001). */
export const FASRUN_OTEL_ATTRS = {
  WORK_ID: 'fasrun.work.id',
  EXECUTION_ID: 'fasrun.execution.id',
  CONTROL_FLOW_VERSION: 'fasrun.control_flow.version',
  STEP_ID: 'fasrun.step.id',
  TEAM: 'fasrun.team',
  ORG_ID: 'fasrun.org.id',
  NODE_ID: 'fasrun.node.id',
  NODE_STATE: 'fasrun.node.state',
  DATA_REF: 'fasrun.data_ref.ref',
  DATA_REF_VERSION: 'fasrun.data_ref.version',
  DATA_REF_LABELS: 'fasrun.data_ref.labels',
  DATA_REF_OP: 'fasrun.data_ref.operation',
  GATE_ID: 'fasrun.gate.id',
  GATE_KIND: 'fasrun.gate.kind',
  CALL_MODE: 'fasrun.call_mode',
} as const;

/** OpenTelemetry GenAI semantic conventions for model call spans (R-insight-001). */
export const GEN_AI_OTEL_ATTRS = {
  SYSTEM: 'gen_ai.system',
  REQUEST_MODEL: 'gen_ai.request.model',
  USAGE_INPUT_TOKENS: 'gen_ai.usage.input_tokens',
  USAGE_OUTPUT_TOKENS: 'gen_ai.usage.output_tokens',
} as const;

/** Histogram metric recording human gate wait duration in milliseconds (R-insight-001). */
export const FASRUN_GATE_WAIT_DURATION_METRIC = 'fasrun.gate.wait_duration';

export const NODE_TELEMETRY_STATES = ['dispatched', 'started', 'heartbeat_lost', 'finished'] as const;
export type NodeTelemetryState = (typeof NODE_TELEMETRY_STATES)[number];

export const DATA_REF_TELEMETRY_OPS = ['read', 'write'] as const;
export type DataRefTelemetryOp = (typeof DATA_REF_TELEMETRY_OPS)[number];

export const TELEMETRY_LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'] as const;
export type TelemetryLogLevel = (typeof TELEMETRY_LOG_LEVELS)[number];

export const TELEMETRY_SPAN_KINDS = ['step_run', 'gate_wait', 'model_call', 'workflow', 'internal'] as const;
export type TelemetrySpanKind = (typeof TELEMETRY_SPAN_KINDS)[number];

export const TELEMETRY_SPAN_STATUSES = ['ok', 'error', 'unset'] as const;
export type TelemetrySpanStatus = (typeof TELEMETRY_SPAN_STATUSES)[number];

/** Fields strictly forbidden from entering traces, span events, metrics, or structured logs (R-insight-001). */
export const FORBIDDEN_TELEMETRY_CONTENT_FIELDS: ReadonlySet<string> = new Set([
  'ticketBody',
  'rawTicketBody',
  'issueBody',
  'sourceCode',
  'modelPrompt',
  'modelCompletion',
  'rawPrompt',
  'rawCompletion',
  'diffContent',
  'dataContent',
  'rawContent',
]);

function hasForbiddenKeyRecursive(value: unknown, seen = new WeakSet<object>()): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = hasForbiddenKeyRecursive(item, seen);
      if (found) return found;
    }
    return undefined;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_TELEMETRY_CONTENT_FIELDS.has(key)) return key;
    const nested = hasForbiddenKeyRecursive(entry, seen);
    if (nested) return nested;
  }
  return undefined;
}

/** Rejects any payload containing forbidden raw ticket body, source code, or model prompt/completion fields. */
export function assertTelemetrySafePayload(input: unknown): void {
  const forbidden = hasForbiddenKeyRecursive(input);
  if (forbidden) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Telemetry strictly forbids recording raw content field "${forbidden}"`,
      { field: forbidden, problemCode: 'insight.raw_content_forbidden' },
    );
  }
}

/** Non-secret numeric OpenTelemetry GenAI token counter keys that must not be redacted by generic `*token*` rules. */
const SAFE_NUMERIC_USAGE_KEYS: ReadonlySet<string> = new Set([
  GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS,
  GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS,
  'inputTokens',
  'outputTokens',
  'totalTokens',
  'promptTokens',
  'completionTokens',
]);

/** Strips forbidden raw content fields and redacts secrets/tokens/keys from arbitrary telemetry attributes. */
export function sanitizeTelemetryRecord(
  input: Readonly<Record<string, unknown>>,
  seen = new WeakSet<object>(),
): Record<string, unknown> {
  if (seen.has(input)) return {};
  seen.add(input);
  const cleaned: Record<string, unknown> = {};
  const preservedNumericUsage: Record<string, number> = {};
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_TELEMETRY_CONTENT_FIELDS.has(key)) {
      continue;
    }
    if (SAFE_NUMERIC_USAGE_KEYS.has(key) && typeof value === 'number' && Number.isFinite(value)) {
      preservedNumericUsage[key] = value;
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      cleaned[key] = sanitizeTelemetryRecord(value as Record<string, unknown>, seen);
    } else {
      cleaned[key] = value;
    }
  }
  return { ...redactSecrets(cleaned), ...preservedNumericUsage };
}

export const TelemetrySpanEventRecordSchema = z
  .object({
    name: z.string().min(1),
    timestamp: z.string().min(1),
    attributes: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type TelemetrySpanEventRecord = z.infer<typeof TelemetrySpanEventRecordSchema>;

export const TelemetrySpanRecordSchema = z
  .object({
    traceId: z.string().min(1),
    spanId: z.string().min(1),
    parentSpanId: z.string().nullable().default(null),
    name: z.string().min(1),
    kind: z.enum(TELEMETRY_SPAN_KINDS),
    status: z.enum(TELEMETRY_SPAN_STATUSES).default('ok'),
    orgId: z.string().min(1),
    workId: z.string().nullable().default(null),
    executionId: z.string().nullable().default(null),
    controlFlowVersion: z.string().nullable().default(null),
    stepId: z.string().nullable().default(null),
    teamId: z.string().nullable().default(null),
    startTimeMs: z.number().nonnegative(),
    endTimeMs: z.number().nonnegative(),
    durationMs: z.number().nonnegative(),
    attributes: z.record(z.string(), z.unknown()).default({}),
    events: z.array(TelemetrySpanEventRecordSchema).default([]),
  })
  .strict();
export type TelemetrySpanRecord = z.infer<typeof TelemetrySpanRecordSchema>;

export const TelemetryLogRecordSchema = z
  .object({
    timestamp: z.string().min(1),
    level: z.enum(TELEMETRY_LOG_LEVELS),
    component: z.string().min(1),
    plugin: z.string().min(1),
    traceId: z.string().min(1),
    spanId: z.string().min(1),
    orgId: z.string().min(1),
    workId: z.string().nullable().default(null),
    executionId: z.string().nullable().default(null),
    stepId: z.string().nullable().default(null),
    teamId: z.string().nullable().default(null),
    message: z.string(),
    attributes: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type TelemetryLogRecord = z.infer<typeof TelemetryLogRecordSchema>;

export const TelemetryMetricRecordSchema = z
  .object({
    name: z.string().min(1),
    value: z.number(),
    unit: z.string().min(1).default('ms'),
    timestamp: z.string().min(1),
    orgId: z.string().min(1),
    workId: z.string().nullable().default(null),
    executionId: z.string().nullable().default(null),
    teamId: z.string().nullable().default(null),
    attributes: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type TelemetryMetricRecord = z.infer<typeof TelemetryMetricRecordSchema>;

export const TelemetryEnvelopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('span'), data: TelemetrySpanRecordSchema }).strict(),
  z.object({ kind: z.literal('log'), data: TelemetryLogRecordSchema }).strict(),
  z.object({ kind: z.literal('metric'), data: TelemetryMetricRecordSchema }).strict(),
]);
export type TelemetryEnvelope = z.infer<typeof TelemetryEnvelopeSchema>;
