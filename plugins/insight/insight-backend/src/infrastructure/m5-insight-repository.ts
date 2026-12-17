// PostgreSQL RLS-scoped repository for insight.usage_attribution_daily and insight.work_feedback (SF-9 T007, D-7, R-insight-005).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  UsageActivityEntry,
  UsageAttributionDailyRecord,
  WorkFeedbackRating,
  WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { usageAttributionDaily, workFeedback } from './schema/index.js';

function toAttributionDailyRecord(row: typeof usageAttributionDaily.$inferSelect): UsageAttributionDailyRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    projectId: row.projectId,
    repo: row.repo,
    triggerMemberId: row.triggerMemberId,
    triggerRoleCode: row.triggerRoleCode,
    ticketRef: row.ticketRef,
    metricDate: row.metricDate,
    receivedWorkCount: row.receivedWorkCount,
    specConfirmedWorkCount: row.specConfirmedWorkCount,
    executionCompletedWorkCount: row.executionCompletedWorkCount,
    acceptedWorkCount: row.acceptedWorkCount,
    completedWorkCount: row.completedWorkCount,
    systemCompletedWorkCount: row.systemCompletedWorkCount,
    mergedPrCount: row.mergedPrCount,
    estimatedSavedHours: Number(row.estimatedSavedHours),
    teamApiCostUsd: Number(row.teamApiCostUsd),
    personalSubscriptionCalls: row.personalSubscriptionCalls,
    entryChannelCounts: { ...row.entryChannelCounts },
    workTypeCounts: { ...row.workTypeCounts },
    activeMemberIds: [...row.activeMemberIds],
    activityEntries: [...row.activityEntries],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toWorkFeedbackRecord(row: typeof workFeedback.$inferSelect): WorkFeedbackRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    teamId: row.teamId,
    workId: row.workId,
    memberId: row.memberId,
    rating: row.rating as WorkFeedbackRating,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface UpsertUsageAttributionDailyInput {
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repo: string;
  readonly triggerMemberId: string;
  readonly triggerRoleCode: string;
  readonly ticketRef: string | null;
  readonly metricDate: string;
  readonly receivedWorkCount: number;
  readonly specConfirmedWorkCount: number;
  readonly executionCompletedWorkCount: number;
  readonly acceptedWorkCount: number;
  readonly completedWorkCount: number;
  readonly systemCompletedWorkCount: number;
  readonly mergedPrCount: number;
  readonly estimatedSavedHours: number;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly entryChannelCounts: Readonly<Record<string, number>>;
  readonly workTypeCounts: Readonly<Record<string, number>>;
  readonly activeMemberIds: readonly string[];
  readonly activityEntries: readonly UsageActivityEntry[];
  readonly createdBy: string;
}

export interface UpsertWorkFeedbackInput {
  readonly orgId: string;
  readonly teamId: string;
  readonly workId: string;
  readonly memberId: string;
  readonly rating: WorkFeedbackRating;
  readonly comment: string | null;
  readonly actorId: string;
  readonly now?: Date;
}

export interface M5InsightRepository {
  upsertAttributionDaily(input: UpsertUsageAttributionDailyInput): Promise<UsageAttributionDailyRecord>;
  listAttributionDaily(filter: {
    readonly orgId: string;
    readonly fromDate?: string;
    readonly toDate?: string;
    readonly teamIds?: readonly string[];
    readonly projectId?: string;
    readonly triggerMemberId?: string;
  }): Promise<readonly UsageAttributionDailyRecord[]>;
  upsertWorkFeedback(input: UpsertWorkFeedbackInput): Promise<WorkFeedbackRecord>;
  listWorkFeedback(filter: {
    readonly orgId: string;
    readonly workId?: string;
    readonly teamIds?: readonly string[];
    readonly memberId?: string;
    readonly fromIso?: string;
    readonly toIso?: string;
  }): Promise<readonly WorkFeedbackRecord[]>;
}

/** Creates the RLS-isolated PostgreSQL repository for M5 daily attribution and lightweight work feedback. */
export function createM5InsightRepository(database: OrgScopedDatabaseService): M5InsightRepository {
  return {
    async upsertAttributionDaily(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const now = new Date();
        const ticketKey = input.ticketRef ?? '';
        const [existing] = await tx
          .select()
          .from(usageAttributionDaily)
          .where(
            and(
              eq(usageAttributionDaily.orgId, input.orgId),
              eq(usageAttributionDaily.teamId, input.teamId),
              eq(usageAttributionDaily.projectId, input.projectId),
              eq(usageAttributionDaily.repo, input.repo),
              eq(usageAttributionDaily.triggerMemberId, input.triggerMemberId),
              eq(usageAttributionDaily.ticketKey, ticketKey),
              eq(usageAttributionDaily.metricDate, input.metricDate),
            ),
          );

        if (existing) {
          const [updated] = await tx
            .update(usageAttributionDaily)
            .set({
              triggerRoleCode: input.triggerRoleCode,
              ticketRef: input.ticketRef,
              receivedWorkCount: input.receivedWorkCount,
              specConfirmedWorkCount: input.specConfirmedWorkCount,
              executionCompletedWorkCount: input.executionCompletedWorkCount,
              acceptedWorkCount: input.acceptedWorkCount,
              completedWorkCount: input.completedWorkCount,
              systemCompletedWorkCount: input.systemCompletedWorkCount,
              mergedPrCount: input.mergedPrCount,
              estimatedSavedHours: String(input.estimatedSavedHours),
              teamApiCostUsd: input.teamApiCostUsd.toFixed(6),
              personalSubscriptionCalls: input.personalSubscriptionCalls,
              entryChannelCounts: { ...input.entryChannelCounts },
              workTypeCounts: { ...input.workTypeCounts },
              activeMemberIds: [...input.activeMemberIds],
              activityEntries: [...input.activityEntries],
              updatedAt: now,
              version: existing.version + 1,
            })
            .where(eq(usageAttributionDaily.id, existing.id))
            .returning();
          return toAttributionDailyRecord(updated!);
        }

        const [inserted] = await tx
          .insert(usageAttributionDaily)
          .values({
            id: newId('uad'),
            orgId: input.orgId,
            teamId: input.teamId,
            projectId: input.projectId,
            repo: input.repo,
            triggerMemberId: input.triggerMemberId,
            triggerRoleCode: input.triggerRoleCode,
            ticketKey,
            ticketRef: input.ticketRef,
            metricDate: input.metricDate,
            receivedWorkCount: input.receivedWorkCount,
            specConfirmedWorkCount: input.specConfirmedWorkCount,
            executionCompletedWorkCount: input.executionCompletedWorkCount,
            acceptedWorkCount: input.acceptedWorkCount,
            completedWorkCount: input.completedWorkCount,
            systemCompletedWorkCount: input.systemCompletedWorkCount,
            mergedPrCount: input.mergedPrCount,
            estimatedSavedHours: String(input.estimatedSavedHours),
            teamApiCostUsd: input.teamApiCostUsd.toFixed(6),
            personalSubscriptionCalls: input.personalSubscriptionCalls,
            entryChannelCounts: { ...input.entryChannelCounts },
            workTypeCounts: { ...input.workTypeCounts },
            activeMemberIds: [...input.activeMemberIds],
            activityEntries: [...input.activityEntries],
            createdAt: now,
            updatedAt: now,
            createdBy: input.createdBy,
            version: 1,
          })
          .returning();
        return toAttributionDailyRecord(inserted!);
      });
    },

    async listAttributionDaily(filter) {
      if (filter.teamIds && filter.teamIds.length === 0) {
        return [];
      }
      return database.withOrg(filter.orgId, async (tx) => {
        const conditions = [eq(usageAttributionDaily.orgId, filter.orgId)];
        if (filter.fromDate) conditions.push(gte(usageAttributionDaily.metricDate, filter.fromDate));
        if (filter.toDate) conditions.push(lte(usageAttributionDaily.metricDate, filter.toDate));
        if (filter.projectId) conditions.push(eq(usageAttributionDaily.projectId, filter.projectId));
        if (filter.triggerMemberId) conditions.push(eq(usageAttributionDaily.triggerMemberId, filter.triggerMemberId));
        if (filter.teamIds && filter.teamIds.length > 0) {
          conditions.push(inArray(usageAttributionDaily.teamId, [...filter.teamIds]));
        }
        const rows = await tx
          .select()
          .from(usageAttributionDaily)
          .where(and(...conditions))
          .orderBy(asc(usageAttributionDaily.metricDate), asc(usageAttributionDaily.teamId));
        return rows.map(toAttributionDailyRecord);
      });
    },

    async upsertWorkFeedback(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const now = input.now ?? new Date();
        const [existing] = await tx
          .select()
          .from(workFeedback)
          .where(
            and(
              eq(workFeedback.orgId, input.orgId),
              eq(workFeedback.workId, input.workId),
              eq(workFeedback.memberId, input.memberId),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(workFeedback)
            .set({
              rating: input.rating,
              comment: input.comment,
              updatedAt: now,
              createdBy: input.actorId,
              version: existing.version + 1,
            })
            .where(eq(workFeedback.id, existing.id))
            .returning();
          return toWorkFeedbackRecord(updated!);
        }

        const [inserted] = await tx
          .insert(workFeedback)
          .values({
            id: newId('wfb'),
            orgId: input.orgId,
            teamId: input.teamId,
            workId: input.workId,
            memberId: input.memberId,
            rating: input.rating,
            comment: input.comment,
            createdAt: now,
            updatedAt: now,
            createdBy: input.actorId,
            version: 1,
          })
          .returning();
        return toWorkFeedbackRecord(inserted!);
      });
    },

    async listWorkFeedback(filter) {
      if (filter.teamIds && filter.teamIds.length === 0) {
        return [];
      }
      return database.withOrg(filter.orgId, async (tx) => {
        const conditions = [eq(workFeedback.orgId, filter.orgId)];
        if (filter.workId) conditions.push(eq(workFeedback.workId, filter.workId));
        if (filter.memberId) conditions.push(eq(workFeedback.memberId, filter.memberId));
        if (filter.teamIds && filter.teamIds.length > 0) {
          conditions.push(inArray(workFeedback.teamId, [...filter.teamIds]));
        }
        if (filter.fromIso) conditions.push(gte(workFeedback.createdAt, new Date(filter.fromIso)));
        if (filter.toIso) conditions.push(lte(workFeedback.createdAt, new Date(filter.toIso)));
        const rows = await tx
          .select()
          .from(workFeedback)
          .where(and(...conditions))
          .orderBy(desc(workFeedback.updatedAt));
        return rows.map(toWorkFeedbackRecord);
      });
    },
  };
}
