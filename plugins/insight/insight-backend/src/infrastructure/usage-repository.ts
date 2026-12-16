// PostgreSQL RLS-scoped repository for insight.usage_daily_rollup and insight.hours_baseline (SF-8 T007, D-7, R-insight-003).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  GateResponseSample,
  HoursBaselineEntry,
  HoursBaselineRecord,
  UsageAttributionEntry,
  UsageDailyRollupRecord,
  UsageWorkScale,
  UsageWorkType,
} from '@fasrun/plugin-insight-common';
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { hoursBaseline, usageDailyRollup } from './schema/index.js';

function toHoursBaselineRecord(row: typeof hoursBaseline.$inferSelect): HoursBaselineRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workType: row.workType as UsageWorkType,
    workScale: row.workScale as UsageWorkScale,
    baselineHours: Number(row.baselineHours),
    isCustom: true,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toUsageDailyRollupRecord(row: typeof usageDailyRollup.$inferSelect): UsageDailyRollupRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    projectId: row.projectId,
    metricDate: row.metricDate,
    completedWorkCount: row.completedWorkCount,
    systemCompletedCount: row.systemCompletedCount,
    totalClosedWorkCount: row.totalClosedWorkCount,
    needsHumanCount: row.needsHumanCount,
    humanTakeoverCount: row.humanTakeoverCount,
    mergedPrCount: row.mergedPrCount,
    specConfirmedCount: row.specConfirmedCount,
    specModifiedAfterConfirmCount: row.specModifiedAfterConfirmCount,
    estimatedSavedHours: Number(row.estimatedSavedHours),
    teamApiCostUsd: Number(row.teamApiCostUsd),
    personalSubscriptionCalls: row.personalSubscriptionCalls,
    activeMemberCount: row.activeMemberCount,
    activeMemberIds: [...row.activeMemberIds],
    entryChannelCounts: { ...row.entryChannelCounts },
    workTypeCounts: { ...row.workTypeCounts },
    gateResponseSamples: [...row.gateResponseSamples],
    attributionEntries: [...row.attributionEntries],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface UpsertDailyRollupInput {
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly metricDate: string;
  readonly completedWorkCount: number;
  readonly systemCompletedCount: number;
  readonly totalClosedWorkCount: number;
  readonly needsHumanCount: number;
  readonly humanTakeoverCount: number;
  readonly mergedPrCount: number;
  readonly specConfirmedCount: number;
  readonly specModifiedAfterConfirmCount: number;
  readonly estimatedSavedHours: number;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly activeMemberCount: number;
  readonly activeMemberIds: readonly string[];
  readonly entryChannelCounts: Readonly<Record<string, number>>;
  readonly workTypeCounts: Readonly<Record<string, number>>;
  readonly gateResponseSamples: readonly GateResponseSample[];
  readonly attributionEntries: readonly UsageAttributionEntry[];
  readonly createdBy: string;
}

export interface UsageInsightRepository {
  listHoursBaselines(orgId: string): Promise<readonly HoursBaselineRecord[]>;
  upsertHoursBaselines(
    orgId: string,
    entries: readonly HoursBaselineEntry[],
    actorId: string,
  ): Promise<readonly HoursBaselineRecord[]>;
  upsertDailyRollup(input: UpsertDailyRollupInput): Promise<UsageDailyRollupRecord>;
  listDailyRollups(filter: {
    readonly orgId: string;
    readonly fromDate?: string;
    readonly toDate?: string;
    readonly teamIds?: readonly string[];
    readonly projectId?: string;
  }): Promise<readonly UsageDailyRollupRecord[]>;
}

/** Creates the RLS-isolated PostgreSQL repository for customer usage insights. */
export function createUsageInsightRepository(database: OrgScopedDatabaseService): UsageInsightRepository {
  return {
    async listHoursBaselines(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(hoursBaseline)
          .where(eq(hoursBaseline.orgId, orgId))
          .orderBy(asc(hoursBaseline.workType), asc(hoursBaseline.workScale));
        return rows.map(toHoursBaselineRecord);
      });
    },

    async upsertHoursBaselines(orgId, entries, actorId) {
      return database.withOrg(orgId, async (tx) => {
        const now = new Date();
        for (const entry of entries) {
          const [existing] = await tx
            .select()
            .from(hoursBaseline)
            .where(
              and(
                eq(hoursBaseline.orgId, orgId),
                eq(hoursBaseline.workType, entry.workType),
                eq(hoursBaseline.workScale, entry.workScale),
              ),
            );
          if (existing) {
            await tx
              .update(hoursBaseline)
              .set({
                baselineHours: String(entry.baselineHours),
                updatedAt: now,
                createdBy: actorId,
                version: existing.version + 1,
              })
              .where(eq(hoursBaseline.id, existing.id));
          } else {
            await tx.insert(hoursBaseline).values({
              id: newId('hbl'),
              orgId,
              workType: entry.workType,
              workScale: entry.workScale,
              baselineHours: String(entry.baselineHours),
              createdAt: now,
              updatedAt: now,
              createdBy: actorId,
              version: 1,
            });
          }
        }
        const rows = await tx
          .select()
          .from(hoursBaseline)
          .where(eq(hoursBaseline.orgId, orgId))
          .orderBy(asc(hoursBaseline.workType), asc(hoursBaseline.workScale));
        return rows.map(toHoursBaselineRecord);
      });
    },

    async upsertDailyRollup(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const now = new Date();
        const [existing] = await tx
          .select()
          .from(usageDailyRollup)
          .where(
            and(
              eq(usageDailyRollup.orgId, input.orgId),
              eq(usageDailyRollup.teamId, input.teamId),
              eq(usageDailyRollup.projectId, input.projectId),
              eq(usageDailyRollup.metricDate, input.metricDate),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(usageDailyRollup)
            .set({
              completedWorkCount: input.completedWorkCount,
              systemCompletedCount: input.systemCompletedCount,
              totalClosedWorkCount: input.totalClosedWorkCount,
              needsHumanCount: input.needsHumanCount,
              humanTakeoverCount: input.humanTakeoverCount,
              mergedPrCount: input.mergedPrCount,
              specConfirmedCount: input.specConfirmedCount,
              specModifiedAfterConfirmCount: input.specModifiedAfterConfirmCount,
              estimatedSavedHours: String(input.estimatedSavedHours),
              teamApiCostUsd: String(input.teamApiCostUsd),
              personalSubscriptionCalls: input.personalSubscriptionCalls,
              activeMemberCount: input.activeMemberCount,
              activeMemberIds: [...input.activeMemberIds],
              entryChannelCounts: { ...input.entryChannelCounts },
              workTypeCounts: { ...input.workTypeCounts },
              gateResponseSamples: [...input.gateResponseSamples],
              attributionEntries: [...input.attributionEntries],
              updatedAt: now,
              version: existing.version + 1,
            })
            .where(eq(usageDailyRollup.id, existing.id))
            .returning();
          return toUsageDailyRollupRecord(updated!);
        }

        const [inserted] = await tx
          .insert(usageDailyRollup)
          .values({
            id: newId('udr'),
            orgId: input.orgId,
            teamId: input.teamId,
            projectId: input.projectId,
            metricDate: input.metricDate,
            completedWorkCount: input.completedWorkCount,
            systemCompletedCount: input.systemCompletedCount,
            totalClosedWorkCount: input.totalClosedWorkCount,
            needsHumanCount: input.needsHumanCount,
            humanTakeoverCount: input.humanTakeoverCount,
            mergedPrCount: input.mergedPrCount,
            specConfirmedCount: input.specConfirmedCount,
            specModifiedAfterConfirmCount: input.specModifiedAfterConfirmCount,
            estimatedSavedHours: String(input.estimatedSavedHours),
            teamApiCostUsd: String(input.teamApiCostUsd),
            personalSubscriptionCalls: input.personalSubscriptionCalls,
            activeMemberCount: input.activeMemberCount,
            activeMemberIds: [...input.activeMemberIds],
            entryChannelCounts: { ...input.entryChannelCounts },
            workTypeCounts: { ...input.workTypeCounts },
            gateResponseSamples: [...input.gateResponseSamples],
            attributionEntries: [...input.attributionEntries],
            createdAt: now,
            updatedAt: now,
            createdBy: input.createdBy,
            version: 1,
          })
          .returning();
        return toUsageDailyRollupRecord(inserted!);
      });
    },

    async listDailyRollups(filter) {
      if (filter.teamIds && filter.teamIds.length === 0) {
        return [];
      }
      return database.withOrg(filter.orgId, async (tx) => {
        const conditions = [eq(usageDailyRollup.orgId, filter.orgId)];
        if (filter.fromDate) conditions.push(gte(usageDailyRollup.metricDate, filter.fromDate));
        if (filter.toDate) conditions.push(lte(usageDailyRollup.metricDate, filter.toDate));
        if (filter.projectId) conditions.push(eq(usageDailyRollup.projectId, filter.projectId));
        if (filter.teamIds && filter.teamIds.length > 0) {
          conditions.push(inArray(usageDailyRollup.teamId, [...filter.teamIds]));
        }
        const rows = await tx
          .select()
          .from(usageDailyRollup)
          .where(and(...conditions))
          .orderBy(asc(usageDailyRollup.metricDate), asc(usageDailyRollup.teamId));
        return rows.map(toUsageDailyRollupRecord);
      });
    },
  };
}
