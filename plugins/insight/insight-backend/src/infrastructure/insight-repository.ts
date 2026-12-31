// PostgreSQL RLS-scoped telemetry store for insight.trace_span, insight.telemetry_log, and insight.metric_sample (SF-7 T007, D-7, R-insight-002).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  assertTelemetrySafePayload,
  FASRUN_GATE_WAIT_DURATION_METRIC,
  sanitizeTelemetryRecord,
  type GateMetricsQuery,
  type TelemetryEnvelope,
  type TelemetryLogLevel,
  type TelemetryLogRecord,
  type TelemetryMetricRecord,
  type TelemetrySpanKind,
  type TelemetrySpanRecord,
  type TelemetrySpanStatus,
  type TraceSearchFilter,
} from '@fasrun/plugin-insight-common';
import type { TelemetrySink } from '@fasrun/plugin-insight-node';
import { and, asc, desc, eq, gte, inArray, lt, lte } from 'drizzle-orm';
import { metricSample, telemetryLog, traceSpan } from './schema/index.js';

function toSpanRecord(row: typeof traceSpan.$inferSelect): TelemetrySpanRecord {
  return {
    traceId: row.traceId,
    spanId: row.spanId,
    parentSpanId: row.parentSpanId,
    name: row.name,
    kind: row.kind as TelemetrySpanKind,
    status: row.status as TelemetrySpanStatus,
    orgId: row.orgId,
    workId: row.workId,
    executionId: row.executionId,
    controlFlowVersion: row.controlFlowVersion,
    stepId: row.stepId,
    teamId: row.teamId,
    startTimeMs: row.startTimeMs,
    endTimeMs: row.endTimeMs,
    durationMs: row.durationMs,
    attributes: { ...row.attributes },
    events: row.events.map((ev) => ({
      name: typeof ev['name'] === 'string' ? ev['name'] : '',
      timestamp: typeof ev['timestamp'] === 'string' ? ev['timestamp'] : '',
      attributes:
        ev['attributes'] && typeof ev['attributes'] === 'object'
          ? { ...(ev['attributes'] as Record<string, unknown>) }
          : {},
    })),
  };
}

function toLogRecord(row: typeof telemetryLog.$inferSelect): TelemetryLogRecord {
  return {
    timestamp: row.loggedAt.toISOString(),
    level: row.level as TelemetryLogLevel,
    component: row.component,
    plugin: row.plugin,
    traceId: row.traceId,
    spanId: row.spanId,
    orgId: row.orgId,
    workId: row.workId,
    executionId: row.executionId,
    stepId: row.stepId,
    teamId: row.teamId,
    message: row.message,
    attributes: { ...row.attributes },
  };
}

function toMetricRecord(row: typeof metricSample.$inferSelect): TelemetryMetricRecord {
  return {
    name: row.name,
    value: Number(row.value),
    unit: row.unit,
    timestamp: row.recordedAt.toISOString(),
    orgId: row.orgId,
    workId: row.workId,
    executionId: row.executionId,
    teamId: row.teamId,
    attributes: { ...row.attributes },
  };
}

export interface PostgresInsightTelemetryStore extends TelemetrySink {
  pruneExpiredTelemetry(orgId: string, retentionDays: number, now: Date): Promise<void>;
  upsertSpan(span: TelemetrySpanRecord, actorId?: string): Promise<void>;
  insertLog(log: TelemetryLogRecord, actorId?: string): Promise<void>;
  insertMetric(metric: TelemetryMetricRecord, actorId?: string): Promise<void>;
  listSpans(filter: TraceSearchFilter): Promise<readonly TelemetrySpanRecord[]>;
  getTraceSpans(orgId: string, traceId: string): Promise<readonly TelemetrySpanRecord[]>;
  getTraceLogs(orgId: string, traceId: string): Promise<readonly TelemetryLogRecord[]>;
  listMetricSamples(
    query: GateMetricsQuery & { readonly metricName?: string },
  ): Promise<readonly TelemetryMetricRecord[]>;
}

/** Creates the RLS-isolated PostgreSQL telemetry persistence and query store. */
export function createPostgresInsightTelemetryStore(database: OrgScopedDatabaseService): PostgresInsightTelemetryStore {
  const upsertSpan = async (span: TelemetrySpanRecord, actorId = 'system:insight'): Promise<void> => {
    assertTelemetrySafePayload(span);
    const safeAttrs = sanitizeTelemetryRecord(span.attributes);
    const safeEvents: Array<Record<string, unknown>> = span.events.map((ev) => ({
      name: ev.name,
      timestamp: ev.timestamp,
      attributes: sanitizeTelemetryRecord(ev.attributes),
    }));

    await database.withOrg(span.orgId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(traceSpan)
        .where(
          and(eq(traceSpan.orgId, span.orgId), eq(traceSpan.traceId, span.traceId), eq(traceSpan.spanId, span.spanId)),
        );
      if (existing) {
        await tx
          .update(traceSpan)
          .set({
            status: span.status,
            endTimeMs: Math.round(span.endTimeMs),
            durationMs: Math.round(span.durationMs),
            attributes: safeAttrs,
            events: safeEvents,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(eq(traceSpan.id, existing.id));
        return;
      }

      await tx.insert(traceSpan).values({
        id: newId('spn'),
        orgId: span.orgId,
        traceId: span.traceId,
        spanId: span.spanId,
        parentSpanId: span.parentSpanId ?? null,
        name: span.name,
        kind: span.kind,
        status: span.status,
        workId: span.workId ?? null,
        executionId: span.executionId ?? null,
        controlFlowVersion: span.controlFlowVersion ?? null,
        stepId: span.stepId ?? null,
        teamId: span.teamId ?? null,
        startTimeMs: Math.round(span.startTimeMs),
        endTimeMs: Math.round(span.endTimeMs),
        durationMs: Math.round(span.durationMs),
        attributes: safeAttrs,
        events: safeEvents,
        createdBy: actorId,
      });
    });
  };

  const insertLog = async (log: TelemetryLogRecord, actorId = 'system:insight'): Promise<void> => {
    assertTelemetrySafePayload(log);
    const safeAttrs = sanitizeTelemetryRecord(log.attributes);
    await database.withOrg(log.orgId, async (tx) => {
      await tx.insert(telemetryLog).values({
        id: newId('tlg'),
        orgId: log.orgId,
        loggedAt: new Date(log.timestamp),
        level: log.level,
        component: log.component,
        plugin: log.plugin,
        traceId: log.traceId,
        spanId: log.spanId,
        workId: log.workId ?? null,
        executionId: log.executionId ?? null,
        stepId: log.stepId ?? null,
        teamId: log.teamId ?? null,
        message: log.message,
        attributes: safeAttrs,
        createdBy: actorId,
      });
    });
  };

  const insertMetric = async (metric: TelemetryMetricRecord, actorId = 'system:insight'): Promise<void> => {
    assertTelemetrySafePayload(metric);
    const safeAttrs = sanitizeTelemetryRecord(metric.attributes);
    await database.withOrg(metric.orgId, async (tx) => {
      await tx.insert(metricSample).values({
        id: newId('mtr'),
        orgId: metric.orgId,
        name: metric.name,
        value: String(metric.value),
        unit: metric.unit,
        recordedAt: new Date(metric.timestamp),
        workId: metric.workId ?? null,
        executionId: metric.executionId ?? null,
        teamId: metric.teamId ?? null,
        attributes: safeAttrs,
        createdBy: actorId,
      });
    });
  };

  return {
    async pruneExpiredTelemetry(orgId, retentionDays, now) {
      if (!Number.isInteger(retentionDays) || retentionDays < 7 || retentionDays > 365)
        throw new RangeError('Invalid trace retention');
      const cutoff = new Date(now.getTime() - retentionDays * 86400000);
      await database.withOrg(orgId, async (tx) => {
        await tx.delete(telemetryLog).where(and(eq(telemetryLog.orgId, orgId), lt(telemetryLog.loggedAt, cutoff)));
        await tx.delete(metricSample).where(and(eq(metricSample.orgId, orgId), lt(metricSample.recordedAt, cutoff)));
        await tx.delete(traceSpan).where(and(eq(traceSpan.orgId, orgId), lt(traceSpan.startTimeMs, cutoff.getTime())));
      });
    },
    async emit(envelope: TelemetryEnvelope): Promise<void> {
      if (envelope.kind === 'span') await upsertSpan(envelope.data);
      else if (envelope.kind === 'log') await insertLog(envelope.data);
      else await insertMetric(envelope.data);
    },
    upsertSpan,
    insertLog,
    insertMetric,

    async listSpans(filter: TraceSearchFilter): Promise<readonly TelemetrySpanRecord[]> {
      return database.withOrg(filter.orgId, async (tx) => {
        const conditions = [eq(traceSpan.orgId, filter.orgId)];
        if (filter.executionIds) conditions.push(inArray(traceSpan.executionId, [...filter.executionIds]));
        if (filter.workIds) conditions.push(inArray(traceSpan.workId, [...filter.workIds]));
        if (filter.workId) conditions.push(eq(traceSpan.workId, filter.workId));
        if (filter.traceId) conditions.push(eq(traceSpan.traceId, filter.traceId));
        if (filter.executionId) conditions.push(eq(traceSpan.executionId, filter.executionId));
        if (filter.teamId) conditions.push(eq(traceSpan.teamId, filter.teamId));
        if (filter.allowedTeamIds) {
          if (filter.allowedTeamIds.length === 0) return [];
          conditions.push(inArray(traceSpan.teamId, [...filter.allowedTeamIds]));
        }
        if (filter.status) conditions.push(eq(traceSpan.status, filter.status));
        if (filter.fromMs !== undefined) conditions.push(gte(traceSpan.startTimeMs, filter.fromMs));
        if (filter.toMs !== undefined) conditions.push(lte(traceSpan.startTimeMs, filter.toMs));

        const rows = await tx
          .select()
          .from(traceSpan)
          .where(and(...conditions))
          .orderBy(desc(traceSpan.startTimeMs))
          .limit(Math.min(Math.max((filter.limit ?? 50) * 20, 20), 2000));
        return rows.map(toSpanRecord);
      });
    },

    async getTraceSpans(orgId: string, traceId: string): Promise<readonly TelemetrySpanRecord[]> {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(traceSpan)
          .where(and(eq(traceSpan.orgId, orgId), eq(traceSpan.traceId, traceId)))
          .orderBy(asc(traceSpan.startTimeMs));
        return rows.map(toSpanRecord);
      });
    },

    async getTraceLogs(orgId: string, traceId: string): Promise<readonly TelemetryLogRecord[]> {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(telemetryLog)
          .where(and(eq(telemetryLog.orgId, orgId), eq(telemetryLog.traceId, traceId)))
          .orderBy(asc(telemetryLog.loggedAt));
        return rows.map(toLogRecord);
      });
    },

    async listMetricSamples(query): Promise<readonly TelemetryMetricRecord[]> {
      const metricName = query.metricName ?? FASRUN_GATE_WAIT_DURATION_METRIC;
      return database.withOrg(query.orgId, async (tx) => {
        const conditions = [eq(metricSample.orgId, query.orgId), eq(metricSample.name, metricName)];
        if (query.workId) conditions.push(eq(metricSample.workId, query.workId));
        if (query.executionId) conditions.push(eq(metricSample.executionId, query.executionId));
        if (query.teamId) conditions.push(eq(metricSample.teamId, query.teamId));
        if (query.allowedTeamIds) {
          if (query.allowedTeamIds.length === 0) return [];
          conditions.push(inArray(metricSample.teamId, [...query.allowedTeamIds]));
        }
        const rows = await tx
          .select()
          .from(metricSample)
          .where(and(...conditions))
          .orderBy(desc(metricSample.recordedAt))
          .limit(Math.min(Math.max(query.limit ?? 200, 1), 1000));
        return rows.map(toMetricRecord);
      });
    },
  };
}
