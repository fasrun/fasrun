// PostgreSQL repository for append-only insight.product_event (org RLS) and platform-level telemetry_config / telemetry_report (SF-8 T007, D-7, R-insight-004).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  PRODUCT_TELEMETRY_ENDPOINT,
  type ProductEventChannel,
  type ProductEventFeedbackRating,
  type ProductEventInput,
  type ProductEventName,
  type ProductEventRecord,
  type ProductEventResultCode,
  type ProductEventRoleCode,
  type ProductTelemetryLevel,
  type TelemetryConfigRecord,
  type TelemetryDeploymentMode,
  type TelemetryReportPayload,
  type TelemetryReportRecord,
  type TelemetryReportStatus,
  type UsageWorkScale,
  type UsageWorkType,
} from '@fasrun/plugin-insight-common';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { productEvent, telemetryConfig, telemetryReport } from './schema/index.js';

const DEFAULT_TELEMETRY_CONFIG_KEY = 'default';

function toProductEventRecord(row: typeof productEvent.$inferSelect): ProductEventRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    eventName: row.eventName as ProductEventName,
    actorId: row.actorId,
    teamId: row.teamId,
    workId: row.workId,
    channel: row.channel as ProductEventChannel,
    workType: (row.workType as UsageWorkType | null) ?? null,
    workScale: (row.workScale as UsageWorkScale | null) ?? null,
    roleCode: (row.roleCode as ProductEventRoleCode | null) ?? null,
    resultCode: row.resultCode as ProductEventResultCode,
    feedbackRating: (row.feedbackRating as ProductEventFeedbackRating | null) ?? null,
    durationMs: row.durationMs,
    tokenCount: row.tokenCount,
    numericValue: row.numericValue !== null ? Number(row.numericValue) : null,
    occurredAt: row.occurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function toTelemetryConfigRecord(row: typeof telemetryConfig.$inferSelect): TelemetryConfigRecord {
  return {
    id: row.id,
    level: row.level as ProductTelemetryLevel,
    endpoint: PRODUCT_TELEMETRY_ENDPOINT,
    endpointReadOnly: true,
    dataAgreementRef: row.dataAgreementRef,
    dataAgreementSignedAt: row.dataAgreementSignedAt ? row.dataAgreementSignedAt.toISOString() : null,
    hmacKeyRef: row.hmacKeyRef,
    deploymentMode: row.deploymentMode as TelemetryDeploymentMode,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.createdBy,
    version: row.version,
  };
}

function toTelemetryReportRecord(row: typeof telemetryReport.$inferSelect): TelemetryReportRecord {
  return {
    id: row.id,
    level: row.level as ProductTelemetryLevel,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    status: row.status as TelemetryReportStatus,
    endpoint: PRODUCT_TELEMETRY_ENDPOINT,
    payload: row.payload ?? null,
    suppressedGroupCount: row.suppressedGroupCount,
    eventCount: row.eventCount,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    errorCode: row.errorCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface ProductTelemetryRepository {
  insertProductEvent(input: ProductEventInput, actorId: string, now?: Date): Promise<ProductEventRecord>;
  listProductEvents(filter: {
    readonly orgId: string;
    readonly fromIso?: string;
    readonly toIso?: string;
    readonly limit?: number;
  }): Promise<readonly ProductEventRecord[]>;
  getTelemetryConfig(): Promise<TelemetryConfigRecord | undefined>;
  upsertTelemetryConfig(input: {
    readonly level: ProductTelemetryLevel;
    readonly dataAgreementRef: string | null;
    readonly dataAgreementSignedAt: Date | null;
    readonly hmacKeyRef: string;
    readonly deploymentMode: TelemetryDeploymentMode;
    readonly actorId: string;
    readonly now?: Date;
  }): Promise<TelemetryConfigRecord>;
  insertTelemetryReport(input: {
    readonly level: ProductTelemetryLevel;
    readonly periodStart: Date;
    readonly periodEnd: Date;
    readonly status: TelemetryReportStatus;
    readonly payload: TelemetryReportPayload;
    readonly suppressedGroupCount: number;
    readonly eventCount: number;
    readonly sentAt: Date | null;
    readonly errorCode: string | null;
    readonly actorId: string;
    readonly now?: Date;
  }): Promise<TelemetryReportRecord>;
  listTelemetryReports(limit?: number): Promise<readonly TelemetryReportRecord[]>;
}

/** Creates PostgreSQL persistence for append-only product events (org RLS) and platform-level telemetry config/reports. */
export function createProductTelemetryRepository(database: OrgScopedDatabaseService): ProductTelemetryRepository {
  return {
    async insertProductEvent(input, actorId, now = new Date()) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(productEvent)
          .values({
            id: newId('pev'),
            orgId: input.orgId,
            eventName: input.eventName,
            actorId: input.actorId ?? null,
            teamId: input.teamId ?? null,
            workId: input.workId ?? null,
            channel: input.channel,
            workType: input.workType ?? null,
            workScale: input.workScale ?? null,
            roleCode: input.roleCode ?? null,
            resultCode: input.resultCode ?? 'ok',
            feedbackRating: input.feedbackRating ?? null,
            durationMs: input.durationMs ?? null,
            tokenCount: input.tokenCount ?? null,
            numericValue:
              input.numericValue !== undefined && input.numericValue !== null ? String(input.numericValue) : null,
            occurredAt: input.occurredAt ? new Date(input.occurredAt) : now,
            createdAt: now,
            createdBy: actorId,
          })
          .returning();
        return toProductEventRecord(inserted!);
      });
    },

    async listProductEvents(filter) {
      return database.withOrg(filter.orgId, async (tx) => {
        const conditions = [eq(productEvent.orgId, filter.orgId)];
        if (filter.fromIso) conditions.push(gte(productEvent.occurredAt, new Date(filter.fromIso)));
        if (filter.toIso) conditions.push(lte(productEvent.occurredAt, new Date(filter.toIso)));
        const rows = await tx
          .select()
          .from(productEvent)
          .where(and(...conditions))
          .orderBy(desc(productEvent.occurredAt))
          .limit(Math.max(1, Math.min(filter.limit ?? 1000, 5000)));
        return rows.map(toProductEventRecord);
      });
    },

    async getTelemetryConfig() {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [row] = await tx
          .select()
          .from(telemetryConfig)
          .where(eq(telemetryConfig.configKey, DEFAULT_TELEMETRY_CONFIG_KEY));
        return row ? toTelemetryConfigRecord(row) : undefined;
      });
    },

    async upsertTelemetryConfig(input) {
      const now = input.now ?? new Date();
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [existing] = await tx
          .select()
          .from(telemetryConfig)
          .where(eq(telemetryConfig.configKey, DEFAULT_TELEMETRY_CONFIG_KEY));
        if (existing) {
          const [updated] = await tx
            .update(telemetryConfig)
            .set({
              level: input.level,
              endpoint: PRODUCT_TELEMETRY_ENDPOINT,
              dataAgreementRef: input.dataAgreementRef,
              dataAgreementSignedAt: input.dataAgreementSignedAt,
              hmacKeyRef: input.hmacKeyRef,
              deploymentMode: input.deploymentMode,
              updatedAt: now,
              createdBy: input.actorId,
              version: existing.version + 1,
            })
            .where(eq(telemetryConfig.id, existing.id))
            .returning();
          return toTelemetryConfigRecord(updated!);
        }

        const [inserted] = await tx
          .insert(telemetryConfig)
          .values({
            id: newId('tlc'),
            configKey: DEFAULT_TELEMETRY_CONFIG_KEY,
            level: input.level,
            endpoint: PRODUCT_TELEMETRY_ENDPOINT,
            dataAgreementRef: input.dataAgreementRef,
            dataAgreementSignedAt: input.dataAgreementSignedAt,
            hmacKeyRef: input.hmacKeyRef,
            deploymentMode: input.deploymentMode,
            createdAt: now,
            updatedAt: now,
            createdBy: input.actorId,
            version: 1,
          })
          .returning();
        return toTelemetryConfigRecord(inserted!);
      });
    },

    async insertTelemetryReport(input) {
      const now = input.now ?? new Date();
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const [inserted] = await tx
          .insert(telemetryReport)
          .values({
            id: newId('tlr'),
            level: input.level,
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
            status: input.status,
            endpoint: PRODUCT_TELEMETRY_ENDPOINT,
            payload: input.payload,
            suppressedGroupCount: input.suppressedGroupCount,
            eventCount: input.eventCount,
            sentAt: input.sentAt,
            errorCode: input.errorCode,
            createdAt: now,
            updatedAt: now,
            createdBy: input.actorId,
            version: 1,
          })
          .returning();
        return toTelemetryReportRecord(inserted!);
      });
    },

    async listTelemetryReports(limit = 50) {
      return database.withOrg(PLATFORM_ORG_ID, async (tx) => {
        const rows = await tx
          .select()
          .from(telemetryReport)
          .orderBy(desc(telemetryReport.createdAt))
          .limit(Math.max(1, Math.min(limit, 200)));
        return rows.map(toTelemetryReportRecord);
      });
    },
  };
}
