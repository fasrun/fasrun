// Product event whitelist ingestion & 3-level self-hosted product telemetry service (SF-8 T007, D-7, R-insight-004, TC-INS-002).
// Strictly separated from OpenTelemetry operational observability; level 0 makes zero outbound requests; unreachable endpoints drop without backlog.
import { createHmac, randomBytes } from 'node:crypto';
import type { AuditService, EventsService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  buildLevel1TelemetryPayload,
  PRODUCT_TELEMETRY_ENDPOINT,
  TelemetryReportRequestSchema,
  UpdateTelemetryConfigInputSchema,
  validateProductEventInput,
  type ProductEventRecord,
  type PseudonymizedProductEvent,
  type TelemetryConfigRecord,
  type TelemetryDeploymentMode,
  type TelemetryGroupSnapshot,
  type TelemetryLevel1Payload,
  type TelemetryLevel2Payload,
  type TelemetryReportRequest,
} from '@fasrun/plugin-insight-common';
import type { ProductTelemetryService } from '@fasrun/plugin-insight-node';
import type { ProductTelemetryRepository } from '../infrastructure/product-telemetry-repository.js';

const DEFAULT_HMAC_KEY_REF = 'deployment:local-telemetry-hmac-v1';
const DEFAULT_PRODUCT_VERSION = '0.4.0';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SEND_TIMEOUT_MS = 5000;

export interface TelemetryTransportRequest {
  readonly endpoint: string;
  readonly level: 1 | 2;
  readonly payload: TelemetryLevel1Payload | TelemetryLevel2Payload;
}

export interface TelemetryTransportResult {
  readonly ok: boolean;
  readonly statusCode?: number;
  readonly errorCode?: string;
}

export type TelemetryHttpTransport = (request: TelemetryTransportRequest) => Promise<TelemetryTransportResult>;

export interface CreateProductTelemetryServiceOptions {
  readonly repository: ProductTelemetryRepository;
  readonly audit: AuditService;
  readonly deploymentMode?: TelemetryDeploymentMode;
  /** Installation preference, applied only before a persisted policy exists. */
  readonly initialLevel?: 0 | 1 | 2;
  /** Deployment-private HMAC secret for irreversible Level 2 pseudonymization (NEVER persisted in DB). */
  readonly hmacSecret?: string;
  readonly hmacKeyRef?: string;
  /** Optional pre-registered data agreement for Fasrun team's own dogfooding deployment (deploymentMode = 'fasrun_team'). */
  readonly defaultDataAgreementRef?: string;
  readonly defaultProductVersion?: string;
  readonly defaultEnabledFeatures?: readonly string[];
  /** Lists active org IDs for Level 2 per-org RLS product_event reads. */
  readonly listActiveOrgIds?: () => Promise<readonly string[]>;
  /** Resolves org/team group snapshots when caller omits groupSnapshots in Level 1 preview/send. */
  readonly resolveGroupSnapshots?: () => Promise<readonly TelemetryGroupSnapshot[]>;
  /** Injectable outbound HTTP transport; NEVER called at Level 0. */
  readonly transport?: TelemetryHttpTransport;
  readonly onSafeWriteError?: (error: unknown) => void;
  readonly clock?: () => Date;
}

/** Computes an irreversible HMAC-SHA256 pseudonym for org/member/team IDs using deployment-private secret. */
export function pseudonymizeIdentifier(rawId: string, domain: 'org' | 'actor' | 'team', hmacSecret: string): string {
  const prefix = domain === 'org' ? 'po' : domain === 'actor' ? 'pm' : 'pt';
  const digest = createHmac('sha256', hmacSecret).update(`fasrun-telemetry-v1:${domain}:${rawId}`).digest('hex');
  return `${prefix}_${digest}`;
}

export function createDefaultFetchTransport(fetchFn: typeof fetch = fetch): TelemetryHttpTransport {
  return async (request: TelemetryTransportRequest): Promise<TelemetryTransportResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      const response = await fetchFn(`${request.endpoint}/v1/ingest`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-fasrun-telemetry-level': String(request.level),
        },
        body: JSON.stringify(request.payload),
        signal: controller.signal,
      });
      if (response.ok) {
        return { ok: true, statusCode: response.status };
      }
      return { ok: false, statusCode: response.status, errorCode: `http_${response.status}` };
    } catch (err) {
      const code = err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_unreachable';
      return { ok: false, errorCode: code };
    } finally {
      clearTimeout(timer);
    }
  };
}

function asOptionalString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asOptionalRoundedNumber(value: unknown): number | null {
  return typeof value === 'number' ? Math.round(value) : null;
}

/** Attaches a non-blocking platform event subscriber that writes whitelisted product events without disrupting control flow. */
export function attachProductEventSubscriber(
  events: EventsService,
  service: ProductTelemetryService,
  topics: readonly string[] = ['work.completed', 'work.taken_over', 'todo.answered', 'spec.confirmed'],
): void {
  for (const topic of topics) {
    events.subscribe(topic, async (rawPayload, meta) => {
      const payload = rawPayload && typeof rawPayload === 'object' ? (rawPayload as Record<string, unknown>) : {};
      const orgId = asOptionalString(payload['orgId']) ?? meta?.orgId;
      if (!orgId) return;
      await service.recordProductEventSafe(
        {
          orgId,
          eventName: topic,
          actorId: asOptionalString(payload['actorId']),
          teamId: asOptionalString(payload['teamId']),
          workId: asOptionalString(payload['workId']),
          channel: asOptionalString(payload['channel']) ?? 'workbench',
          workType: asOptionalString(payload['workType']),
          workScale: asOptionalString(payload['workScale']),
          roleCode: asOptionalString(payload['roleCode']),
          resultCode: asOptionalString(payload['resultCode']) ?? 'ok',
          durationMs: asOptionalRoundedNumber(payload['durationMs']),
          tokenCount: asOptionalRoundedNumber(payload['tokenCount']),
          numericValue: typeof payload['numericValue'] === 'number' ? payload['numericValue'] : null,
        },
        'system:product_event_collector',
      );
    });
  }
}

function resolveAgreementSignedAt(
  explicitSignedAt: string | null | undefined,
  nextAgreementRef: string | null,
  previousSignedAt: string | null,
  now: Date,
): Date | null {
  if (explicitSignedAt !== undefined) {
    return explicitSignedAt ? new Date(explicitSignedAt) : null;
  }
  if (nextAgreementRef && !previousSignedAt) {
    return now;
  }
  return previousSignedAt ? new Date(previousSignedAt) : null;
}

/** Creates the product event whitelist recorder & 3-level product telemetry manager (R-insight-004). */
export function createProductTelemetryService(options: CreateProductTelemetryServiceOptions): ProductTelemetryService {
  const clock = options.clock ?? (() => new Date());
  const deploymentMode: TelemetryDeploymentMode = options.deploymentMode ?? 'self_hosted';
  const hmacSecret =
    options.hmacSecret && options.hmacSecret.length >= 16 ? options.hmacSecret : randomBytes(32).toString('hex');
  const defaultHmacKeyRef = options.hmacKeyRef ?? DEFAULT_HMAC_KEY_REF;
  const defaultProductVersion = options.defaultProductVersion ?? DEFAULT_PRODUCT_VERSION;
  const defaultEnabledFeatures = options.defaultEnabledFeatures ?? ['usage_insights', 'spec_drift', 'governance'];
  const transport = options.transport ?? createDefaultFetchTransport();

  const ensureConfig = async (): Promise<TelemetryConfigRecord> => {
    const existing = await options.repository.getTelemetryConfig();
    if (existing) return existing;

    // Self-hosted defaults strictly to Level 0 (off, zero outbound connections).
    // Fasrun team's own deployment may default to Level 2 when a data agreement is registered (R-insight-004).
    const preferred = options.initialLevel ?? (deploymentMode === 'fasrun_team' ? 2 : 0);
    const defaultLevel = preferred === 2 && !options.defaultDataAgreementRef?.trim() ? 0 : preferred;
    const now = clock();
    return options.repository.upsertTelemetryConfig({
      level: defaultLevel,
      dataAgreementRef: defaultLevel === 2 ? (options.defaultDataAgreementRef ?? null) : null,
      dataAgreementSignedAt: defaultLevel === 2 ? now : null,
      hmacKeyRef: defaultHmacKeyRef,
      deploymentMode,
      actorId: 'system:telemetry_init',
      now,
    });
  };

  const resolveWindow = (request: TelemetryReportRequest): { periodStart: Date; periodEnd: Date } => {
    const periodEnd = request.periodEnd ? new Date(request.periodEnd) : clock();
    const periodStart = request.periodStart
      ? new Date(request.periodStart)
      : new Date(periodEnd.getTime() - SEVEN_DAYS_MS);
    return { periodStart, periodEnd };
  };

  const buildReportData = async (
    config: TelemetryConfigRecord,
    rawRequest: TelemetryReportRequest | undefined,
  ): Promise<{
    readonly periodStart: Date;
    readonly periodEnd: Date;
    readonly payload: TelemetryLevel1Payload | TelemetryLevel2Payload | null;
    readonly suppressedGroupCount: number;
    readonly eventCount: number;
  }> => {
    const parsedReq = TelemetryReportRequestSchema.safeParse(rawRequest ?? {});
    if (!parsedReq.success) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Invalid telemetry report request: ${parsedReq.error.issues.map((i) => i.message).join('; ')}`,
        { errorCode: 'insight.telemetry_request_invalid' },
      );
    }
    const req = parsedReq.data;
    const { periodStart, periodEnd } = resolveWindow(req);
    const productVersion = req.productVersion ?? defaultProductVersion;

    if (config.level === 0) {
      return { periodStart, periodEnd, payload: null, suppressedGroupCount: 0, eventCount: 0 };
    }

    if (config.level === 1) {
      const groupSnapshots =
        req.groupSnapshots ?? (options.resolveGroupSnapshots ? await options.resolveGroupSnapshots() : []);
      const payload = buildLevel1TelemetryPayload({
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
        productVersion,
        enabledFeatures: req.enabledFeatures ?? defaultEnabledFeatures,
        groupSnapshots,
      });
      return {
        periodStart,
        periodEnd,
        payload,
        suppressedGroupCount: payload.suppressedGroupCount,
        eventCount: 0,
      };
    }

    // Level 2 requires a registered data agreement before generating or sending pseudonymized events.
    if (!config.dataAgreementRef) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        'Telemetry level 2 requires a registered data agreement before report generation or transmission',
        { errorCode: 'insight.telemetry_data_agreement_required' },
      );
    }

    const orgIds = options.listActiveOrgIds ? await options.listActiveOrgIds() : [];
    const pseudonymizedEvents: PseudonymizedProductEvent[] = [];
    for (const orgId of orgIds) {
      const orgEvents = await options.repository.listProductEvents({
        orgId,
        fromIso: periodStart.toISOString(),
        toIso: periodEnd.toISOString(),
        limit: 5000,
      });
      for (const ev of orgEvents) {
        pseudonymizedEvents.push({
          eventId: ev.id,
          pseudonymOrgId: pseudonymizeIdentifier(ev.orgId, 'org', hmacSecret),
          pseudonymActorId: ev.actorId ? pseudonymizeIdentifier(ev.actorId, 'actor', hmacSecret) : null,
          pseudonymTeamId: ev.teamId ? pseudonymizeIdentifier(ev.teamId, 'team', hmacSecret) : null,
          eventName: ev.eventName,
          channel: ev.channel,
          workType: ev.workType,
          workScale: ev.workScale,
          roleCode: ev.roleCode,
          resultCode: ev.resultCode,
          ...(ev.feedbackRating !== undefined ? { feedbackRating: ev.feedbackRating } : {}),
          durationMs: ev.durationMs,
          tokenCount: ev.tokenCount,
          numericValue: ev.numericValue,
          occurredAt: ev.occurredAt,
        });
      }
    }

    const payload: TelemetryLevel2Payload = {
      schemaVersion: 1,
      level: 2,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      productVersion,
      dataAgreementRef: config.dataAgreementRef,
      pseudonymizationAlgorithm: 'HMAC-SHA256',
      eventCount: pseudonymizedEvents.length,
      events: pseudonymizedEvents,
    };

    return {
      periodStart,
      periodEnd,
      payload,
      suppressedGroupCount: 0,
      eventCount: pseudonymizedEvents.length,
    };
  };

  return {
    async recordProductEvent(rawInput, actorId): Promise<ProductEventRecord> {
      const validated = validateProductEventInput(rawInput);
      return options.repository.insertProductEvent(validated, actorId, clock());
    },

    async recordProductEventSafe(rawInput, actorId): Promise<ProductEventRecord | null> {
      try {
        const validated = validateProductEventInput(rawInput);
        return await options.repository.insertProductEvent(validated, actorId, clock());
      } catch (err) {
        options.onSafeWriteError?.(err);
        return null;
      }
    },

    async listProductEvents(filter) {
      return options.repository.listProductEvents(filter);
    },

    getTelemetryConfig: ensureConfig,

    async updateTelemetryConfig({ payload, actorId, requestId }) {
      const parsed = UpdateTelemetryConfigInputSchema.safeParse(payload);
      if (!parsed.success) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid telemetry configuration: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
          { errorCode: 'insight.telemetry_config_invalid' },
        );
      }
      const data = parsed.data;
      if (data.endpoint !== undefined && data.endpoint !== PRODUCT_TELEMETRY_ENDPOINT) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Telemetry endpoint "${PRODUCT_TELEMETRY_ENDPOINT}" is read-only and cannot be modified`,
          { errorCode: 'insight.telemetry_endpoint_readonly' },
        );
      }

      const previous = await ensureConfig();
      const nextAgreementRef = data.dataAgreementRef !== undefined ? data.dataAgreementRef : previous.dataAgreementRef;
      if (data.level === 2 && (!nextAgreementRef || nextAgreementRef.trim().length === 0)) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'Enabling telemetry level 2 requires registering a data agreement reference first',
          { errorCode: 'insight.telemetry_data_agreement_required' },
        );
      }

      const now = clock();
      const nextAgreementSignedAt = resolveAgreementSignedAt(
        data.dataAgreementSignedAt,
        nextAgreementRef,
        previous.dataAgreementSignedAt,
        now,
      );

      const updated = await options.repository.upsertTelemetryConfig({
        level: data.level,
        dataAgreementRef: nextAgreementRef,
        dataAgreementSignedAt: nextAgreementSignedAt,
        hmacKeyRef: data.hmacKeyRef ?? previous.hmacKeyRef,
        deploymentMode: previous.deploymentMode,
        actorId,
        now,
      });

      await options.audit.record({ orgId: PLATFORM_ORG_ID, actorId, requestId }, 'insight.telemetry.config_updated', {
        target: `platform:telemetry_config:${updated.id}`,
        previousLevel: previous.level,
        nextLevel: updated.level,
        dataAgreementRef: updated.dataAgreementRef,
        endpoint: updated.endpoint,
      });

      return updated;
    },

    async previewTelemetryReport({ request, actorId }) {
      const config = await ensureConfig();
      const built = await buildReportData(config, request);
      return options.repository.insertTelemetryReport({
        level: config.level,
        periodStart: built.periodStart,
        periodEnd: built.periodEnd,
        status: config.level === 0 ? 'skipped_disabled' : 'preview',
        payload: built.payload,
        suppressedGroupCount: built.suppressedGroupCount,
        eventCount: built.eventCount,
        sentAt: null,
        errorCode: null,
        actorId,
        now: clock(),
      });
    },

    async sendTelemetryReport({ request, actorId, requestId }) {
      const config = await ensureConfig();
      const built = await buildReportData(config, request);
      const now = clock();

      // Level 0 strictly guarantees ZERO outbound network requests (R-insight-004).
      if (config.level === 0 || built.payload === null) {
        return options.repository.insertTelemetryReport({
          level: 0,
          periodStart: built.periodStart,
          periodEnd: built.periodEnd,
          status: 'skipped_disabled',
          payload: null,
          suppressedGroupCount: 0,
          eventCount: 0,
          sentAt: null,
          errorCode: null,
          actorId,
          now,
        });
      }

      let result: TelemetryTransportResult;
      try {
        result = await transport({
          endpoint: PRODUCT_TELEMETRY_ENDPOINT,
          level: config.level,
          payload: built.payload,
        });
      } catch (err) {
        result = {
          ok: false,
          errorCode: err instanceof Error ? err.name || 'network_unreachable' : 'network_unreachable',
        };
      }

      if (result.ok) {
        const report = await options.repository.insertTelemetryReport({
          level: config.level,
          periodStart: built.periodStart,
          periodEnd: built.periodEnd,
          status: 'sent',
          payload: built.payload,
          suppressedGroupCount: built.suppressedGroupCount,
          eventCount: built.eventCount,
          sentAt: now,
          errorCode: null,
          actorId,
          now,
        });
        await options.audit.record({ orgId: PLATFORM_ORG_ID, actorId, requestId }, 'insight.telemetry.report_sent', {
          target: `platform:telemetry_report:${report.id}`,
          level: config.level,
          endpoint: PRODUCT_TELEMETRY_ENDPOINT,
          suppressedGroupCount: built.suppressedGroupCount,
          eventCount: built.eventCount,
        });
        return report;
      }

      // Unreachable endpoint: drop this period's report immediately without backlog/retry queue (R-insight-004, 2.18).
      const errorCode = result.errorCode ?? 'endpoint_unreachable';
      const dropped = await options.repository.insertTelemetryReport({
        level: config.level,
        periodStart: built.periodStart,
        periodEnd: built.periodEnd,
        status: 'dropped_unreachable',
        payload: built.payload,
        suppressedGroupCount: built.suppressedGroupCount,
        eventCount: built.eventCount,
        sentAt: null,
        errorCode,
        actorId,
        now,
      });
      await options.audit.record({ orgId: PLATFORM_ORG_ID, actorId, requestId }, 'insight.telemetry.report_dropped', {
        target: `platform:telemetry_report:${dropped.id}`,
        level: config.level,
        endpoint: PRODUCT_TELEMETRY_ENDPOINT,
        errorCode,
        droppedWithoutBacklog: true,
      });
      return dropped;
    },

    async listTelemetryReports(limit) {
      return options.repository.listTelemetryReports(limit);
    },
  };
}
