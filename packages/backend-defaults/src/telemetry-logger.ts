// Sanitized structured pino logger carrying mandatory OTel trace/span & fasrun.* attributes with secret redaction and raw-content rejection (SF-7 T006, D-6, R-insight-001).
import { ErrorCodes, FasrunError, redactSecrets, redactSecretString } from '@fasrun/contracts-core';
import { trace } from '@opentelemetry/api';
import { pino, type DestinationStream, type LevelWithSilent, type Logger } from 'pino';

export const FORBIDDEN_LOG_RAW_FIELDS: ReadonlySet<string> = new Set([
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

export interface SanitizedLogContext {
  readonly component: string;
  readonly plugin: string;
  readonly traceId?: string;
  readonly spanId?: string;
  readonly workId?: string;
  readonly executionId?: string;
  readonly stepId?: string;
  readonly teamId?: string;
}

export interface CreateSanitizedLoggerOptions extends SanitizedLogContext {
  readonly level?: LevelWithSilent;
  readonly destination?: DestinationStream;
  /** When true (default), throws VALIDATION_FAILED if a caller passes a forbidden raw content field. When false, strips the field silently. */
  readonly strictRejectRawContent?: boolean;
}

export interface SanitizedLogger {
  readonly pino: Logger;
  debug(fields: Readonly<Record<string, unknown>>, message: string): void;
  info(fields: Readonly<Record<string, unknown>>, message: string): void;
  warn(fields: Readonly<Record<string, unknown>>, message: string): void;
  error(fields: Readonly<Record<string, unknown>>, message: string): void;
  child(context: Partial<SanitizedLogContext>): SanitizedLogger;
}

function findForbiddenRawField(value: unknown, seen = new WeakSet<object>()): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenRawField(item, seen);
      if (hit) return hit;
    }
    return undefined;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_LOG_RAW_FIELDS.has(key)) return key;
    const hit = findForbiddenRawField(entry, seen);
    if (hit) return hit;
  }
  return undefined;
}

function stripForbiddenRawFields(
  input: Readonly<Record<string, unknown>>,
  seen = new WeakSet<object>(),
): Record<string, unknown> {
  if (seen.has(input)) return {};
  seen.add(input);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (FORBIDDEN_LOG_RAW_FIELDS.has(key)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      out[key] = stripForbiddenRawFields(value as Record<string, unknown>, seen);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function resolveTraceIds(
  ctx: SanitizedLogContext,
  fields: Readonly<Record<string, unknown>>,
): {
  readonly traceId: string;
  readonly spanId: string;
} {
  const activeSpanCtx = trace.getActiveSpan()?.spanContext();
  const explicitTraceId = typeof fields['traceId'] === 'string' ? fields['traceId'] : ctx.traceId;
  const explicitSpanId = typeof fields['spanId'] === 'string' ? fields['spanId'] : ctx.spanId;
  return {
    traceId: explicitTraceId ?? activeSpanCtx?.traceId ?? '00000000000000000000000000000000',
    spanId: explicitSpanId ?? activeSpanCtx?.spanId ?? '0000000000000000',
  };
}

function buildSanitizedLogger(
  rawPino: Logger,
  ctx: SanitizedLogContext,
  strictRejectRawContent: boolean,
): SanitizedLogger {
  const preparePayload = (fields: Readonly<Record<string, unknown>>): Record<string, unknown> => {
    if (strictRejectRawContent) {
      const forbidden = findForbiddenRawField(fields);
      if (forbidden) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Structured log strictly forbids raw content field "${forbidden}"`,
          { field: forbidden, problemCode: 'insight.log_raw_content_forbidden' },
        );
      }
    }
    const stripped = stripForbiddenRawFields(fields);
    const { traceId, spanId } = resolveTraceIds(ctx, stripped);
    const merged: Record<string, unknown> = {
      ...stripped,
      component: ctx.component,
      plugin: ctx.plugin,
      traceId,
      spanId,
      ...(ctx.workId ? { 'fasrun.work.id': ctx.workId } : {}),
      ...(ctx.executionId ? { 'fasrun.execution.id': ctx.executionId } : {}),
      ...(ctx.stepId ? { 'fasrun.step.id': ctx.stepId } : {}),
      ...(ctx.teamId ? { 'fasrun.team': ctx.teamId } : {}),
    };
    return redactSecrets(merged);
  };

  return {
    pino: rawPino,
    debug(fields, message) {
      rawPino.debug(preparePayload(fields), redactSecretString(message));
    },
    info(fields, message) {
      rawPino.info(preparePayload(fields), redactSecretString(message));
    },
    warn(fields, message) {
      rawPino.warn(preparePayload(fields), redactSecretString(message));
    },
    error(fields, message) {
      rawPino.error(preparePayload(fields), redactSecretString(message));
    },
    child(override) {
      return buildSanitizedLogger(rawPino, { ...ctx, ...override }, strictRejectRawContent);
    },
  };
}

/** Creates a structured pino logger enforcing OTel trace/span binding, `fasrun.*` context, secret redaction, and raw-content rejection. */
export function createSanitizedLogger(options: CreateSanitizedLoggerOptions): SanitizedLogger {
  const rawPino = pino(
    {
      level: options.level ?? 'info',
      timestamp: pino.stdTimeFunctions.isoTime,
      base: null,
    },
    options.destination,
  );
  return buildSanitizedLogger(rawPino, options, options.strictRejectRawContent ?? true);
}
