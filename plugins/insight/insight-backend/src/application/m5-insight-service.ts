// M5 extended insight service: daily multi-dimensional attribution rollups, lightweight work feedback (strictly keeping free-text out of product_event), and personal workbench B13-B15 APIs (SF-9 T007, D-7, R-insight-005, TC-INS-003, TC-INS-004).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  buildWorkRetrospectiveFeedbackContext,
  computePersonalActivity,
  computePersonalAnalytics,
  computePersonalCosts,
  computeWorkFeedbackSummary,
  DEFAULT_HOURS_BASELINES,
  M5UsageAttributionSourceRecordSchema,
  normalizeM5EntryChannel,
  PersonalInsightQuerySchema,
  resolveBaselineHours,
  SubmitWorkFeedbackInputSchema,
  type HoursBaselineEntry,
  type M5UsageAttributionSourceRecord,
  type PersonalActivityResponse,
  type PersonalAnalyticsResponse,
  type PersonalCostsResponse,
  type PersonalInsightQuery,
  type UsageActivityEntry,
  type UsageAttributionDailyRecord,
  type WorkFeedbackRecord,
  type WorkFeedbackSummary,
  type WorkRetrospectiveFeedbackContext,
} from '@fasrun/plugin-insight-common';
import type {
  M5InsightService,
  PersonalInsightScopeContext,
  ProductTelemetryService,
  WorkFeedbackTargetInfo,
} from '@fasrun/plugin-insight-node';
import type { M5InsightRepository } from '../infrastructure/m5-insight-repository.js';
import type { UsageInsightRepository } from '../infrastructure/usage-repository.js';

export type ResolveWorkFeedbackTargetFn = (input: {
  readonly orgId: string;
  readonly workId: string;
  readonly memberId: string;
}) => Promise<WorkFeedbackTargetInfo | undefined>;

export interface CreateM5InsightServiceOptions {
  readonly repository: M5InsightRepository;
  readonly usageRepository?: UsageInsightRepository;
  readonly productTelemetryService: ProductTelemetryService;
  readonly audit: AuditService;
  /** Resolves work completion status, teamId, and caller view permission before accepting feedback. */
  readonly resolveWorkFeedbackTarget?: ResolveWorkFeedbackTargetFn;
  readonly clock?: () => Date;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function assertPersonalScope(scope: PersonalInsightScopeContext): {
  readonly mode: 'member' | 'team' | 'organization';
  readonly teamIds: readonly string[] | undefined;
} {
  if (scope.mode === 'forbidden' || scope.isPurePlatformAdmin) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      'Pure platform administrators cannot access tenant personal workbench insights',
      { errorCode: 'insight.usage_platform_admin_forbidden' },
    );
  }
  if (scope.mode === 'organization') {
    return { mode: 'organization', teamIds: undefined };
  }
  return { mode: scope.mode, teamIds: scope.allowedTeamIds ?? [] };
}

function parsePersonalQuery(raw: PersonalInsightQuery | undefined): PersonalInsightQuery {
  const parsed = PersonalInsightQuerySchema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Invalid personal insight query: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      { errorCode: 'insight.personal_query_invalid' },
    );
  }
  return parsed.data;
}

function toActivityEntry(item: M5UsageAttributionSourceRecord): UsageActivityEntry {
  const normalizedChannel = normalizeM5EntryChannel(item.entryChannel);
  const occurredAt = item.occurredAt ?? `${item.metricDate}T12:00:00.000Z`;
  const kind: UsageActivityEntry['kind'] = item.prMerged
    ? 'pr_merged'
    : item.outcome === 'completed'
      ? 'work_completed'
      : item.outcome === 'needs_human'
        ? 'work_needs_human'
        : 'work_received';
  const summary =
    kind === 'pr_merged'
      ? `${item.workKey} 已完成并合并 PR（${item.repository}）`
      : kind === 'work_completed'
        ? `${item.workKey} 已完成交付（${item.repository}）`
        : kind === 'work_needs_human'
          ? `${item.workKey} 已转交人工处理（${item.repository}）`
          : `${item.workKey} 已受理进入执行（${item.repository}）`;
  return {
    id: `act_${item.workId}`,
    occurredAt,
    kind,
    workId: item.workId,
    workKey: item.workKey,
    teamId: item.teamId,
    projectId: item.projectId,
    repository: item.repository,
    actorId: item.triggerMemberId,
    entryChannel: normalizedChannel,
    workType: item.workType,
    summary,
  };
}

/** Creates the M5 extended insight service covering attribution rollups, work feedback, and B13-B15 personal APIs. */
export function createM5InsightService(options: CreateM5InsightServiceOptions): M5InsightService {
  const clock = options.clock ?? (() => new Date());

  const loadEffectiveBaselines = async (orgId: string): Promise<readonly HoursBaselineEntry[]> => {
    if (!options.usageRepository) return DEFAULT_HOURS_BASELINES;
    const custom = await options.usageRepository.listHoursBaselines(orgId);
    if (custom.length === 0) return DEFAULT_HOURS_BASELINES;
    const map = new Map<string, HoursBaselineEntry>();
    for (const def of DEFAULT_HOURS_BASELINES) map.set(`${def.workType}::${def.workScale}`, def);
    for (const row of custom) map.set(`${row.workType}::${row.workScale}`, row);
    return [...map.values()];
  };

  return {
    async runAttributionDailyRollup({ orgId, records, actorId }): Promise<readonly UsageAttributionDailyRecord[]> {
      const baselines = await loadEffectiveBaselines(orgId);
      const grouped = new Map<
        string,
        {
          teamId: string;
          projectId: string;
          repo: string;
          triggerMemberId: string;
          triggerRoleCode: string;
          ticketRef: string | null;
          metricDate: string;
          items: M5UsageAttributionSourceRecord[];
        }
      >();

      for (const raw of records) {
        const parsed = M5UsageAttributionSourceRecordSchema.safeParse(raw);
        if (!parsed.success) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Invalid attribution source record: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
            { errorCode: 'insight.attribution_source_invalid' },
          );
        }
        const parsedItem = parsed.data;
        const item: M5UsageAttributionSourceRecord = {
          metricDate: parsedItem.metricDate,
          workId: parsedItem.workId,
          workKey: parsedItem.workKey,
          teamId: parsedItem.teamId,
          projectId: parsedItem.projectId,
          repository: parsedItem.repository,
          triggerMemberId: parsedItem.triggerMemberId,
          triggerRoleCode: parsedItem.triggerRoleCode,
          ticketRef: parsedItem.ticketRef,
          workType: parsedItem.workType,
          workScale: parsedItem.workScale,
          entryChannel: parsedItem.entryChannel,
          outcome: parsedItem.outcome,
          humanTakeover: parsedItem.humanTakeover,
          specConfirmed: parsedItem.specConfirmed,
          executionCompleted: parsedItem.executionCompleted,
          accepted: parsedItem.accepted,
          prMerged: parsedItem.prMerged,
          teamApiCostUsd: parsedItem.teamApiCostUsd,
          personalSubscriptionCalls: parsedItem.personalSubscriptionCalls,
          ...(parsedItem.participantMemberIds !== undefined
            ? { participantMemberIds: parsedItem.participantMemberIds }
            : {}),
          ...(parsedItem.occurredAt !== undefined ? { occurredAt: parsedItem.occurredAt } : {}),
        };
        const ticketKey = item.ticketRef ?? '';
        const key = `${item.metricDate}::${item.teamId}::${item.projectId}::${item.repository}::${item.triggerMemberId}::${ticketKey}`;
        const bucket = grouped.get(key) ?? {
          teamId: item.teamId,
          projectId: item.projectId,
          repo: item.repository,
          triggerMemberId: item.triggerMemberId,
          triggerRoleCode: item.triggerRoleCode,
          ticketRef: item.ticketRef,
          metricDate: item.metricDate,
          items: [],
        };
        bucket.items.push(item);
        grouped.set(key, bucket);
      }

      const persisted: UsageAttributionDailyRecord[] = [];
      for (const bucket of grouped.values()) {
        let receivedWorkCount = 0;
        let specConfirmedWorkCount = 0;
        let executionCompletedWorkCount = 0;
        let acceptedWorkCount = 0;
        let completedWorkCount = 0;
        let systemCompletedWorkCount = 0;
        let mergedPrCount = 0;
        let estimatedSavedHours = 0;
        let teamApiCostUsd = 0;
        let personalSubscriptionCalls = 0;

        const entryChannelCounts: Record<string, number> = {};
        const workTypeCounts: Record<string, number> = {};
        const activeMemberIds = new Set<string>();
        const activityEntries: UsageActivityEntry[] = [];

        for (const item of bucket.items) {
          receivedWorkCount += 1;
          if (item.specConfirmed) specConfirmedWorkCount += 1;
          if (item.executionCompleted) executionCompletedWorkCount += 1;
          if (item.accepted) acceptedWorkCount += 1;
          const isCompleted = item.outcome === 'completed';
          if (isCompleted) completedWorkCount += 1;
          if (isCompleted && !item.humanTakeover) systemCompletedWorkCount += 1;
          if (item.prMerged) mergedPrCount += 1;

          const saved = isCompleted ? resolveBaselineHours(item.workType, item.workScale, baselines) : 0;
          estimatedSavedHours = roundTo(estimatedSavedHours + saved, 4);
          teamApiCostUsd = roundTo(teamApiCostUsd + Math.max(0, item.teamApiCostUsd), 6);
          // Personal subscription calls are counted separately and NEVER converted into monetary cost (R-insight-005).
          personalSubscriptionCalls += Math.max(0, Math.trunc(item.personalSubscriptionCalls));

          const normalizedChannel = normalizeM5EntryChannel(item.entryChannel);
          entryChannelCounts[normalizedChannel] = (entryChannelCounts[normalizedChannel] ?? 0) + 1;
          workTypeCounts[item.workType] = (workTypeCounts[item.workType] ?? 0) + 1;

          activeMemberIds.add(item.triggerMemberId);
          for (const participant of item.participantMemberIds ?? []) {
            activeMemberIds.add(participant);
          }
          activityEntries.push(toActivityEntry(item));
        }

        const row = await options.repository.upsertAttributionDaily({
          orgId,
          teamId: bucket.teamId,
          projectId: bucket.projectId,
          repo: bucket.repo,
          triggerMemberId: bucket.triggerMemberId,
          triggerRoleCode: bucket.triggerRoleCode,
          ticketRef: bucket.ticketRef,
          metricDate: bucket.metricDate,
          receivedWorkCount,
          specConfirmedWorkCount,
          executionCompletedWorkCount,
          acceptedWorkCount,
          completedWorkCount,
          systemCompletedWorkCount,
          mergedPrCount,
          estimatedSavedHours: roundTo(estimatedSavedHours, 2),
          teamApiCostUsd: roundTo(teamApiCostUsd, 6),
          personalSubscriptionCalls,
          entryChannelCounts,
          workTypeCounts,
          activeMemberIds: [...activeMemberIds].sort(),
          activityEntries,
          createdBy: actorId,
        });
        persisted.push(row);
      }

      return persisted;
    },

    async submitWorkFeedback({ orgId, workId, memberId, payload, requestId }): Promise<WorkFeedbackRecord> {
      const parsed = SubmitWorkFeedbackInputSchema.safeParse(payload);
      if (!parsed.success) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid work feedback input: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
          { errorCode: 'insight.work_feedback_invalid' },
        );
      }

      if (!options.resolveWorkFeedbackTarget) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${workId}" could not be resolved for feedback`, {
          errorCode: 'insight.work_not_found',
        });
      }
      const target = await options.resolveWorkFeedbackTarget({ orgId, workId, memberId });
      if (!target || target.orgId !== orgId) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${workId}" was not found`, {
          errorCode: 'insight.work_not_found',
        });
      }
      if (!target.canView) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Member is not authorized to submit feedback for work "${workId}"`,
          {
            errorCode: 'insight.work_feedback_forbidden',
          },
        );
      }
      if (!target.isCompleted) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Work "${workId}" is not completed; lightweight feedback is only accepted after completion`,
          { errorCode: 'insight.work_not_completed' },
        );
      }

      const now = clock();
      const comment = parsed.data.comment && parsed.data.comment.length > 0 ? parsed.data.comment : null;
      const saved = await options.repository.upsertWorkFeedback({
        orgId,
        teamId: target.teamId,
        workId,
        memberId,
        rating: parsed.data.rating,
        comment,
        actorId: memberId,
        now,
      });

      // Strictly emit ONLY enum rating & typed IDs to insight.product_event — NEVER free-text comment (R-insight-005.S2).
      await options.productTelemetryService.recordProductEvent(
        {
          orgId,
          eventName: 'work_feedback_submitted',
          actorId: memberId,
          teamId: target.teamId,
          workId,
          channel: 'workbench',
          resultCode: 'ok',
          feedbackRating: parsed.data.rating,
          numericValue: parsed.data.rating === 'satisfied' ? 1 : 0,
          occurredAt: now.toISOString(),
        },
        memberId,
      );

      await options.audit.record({ orgId, actorId: memberId, requestId }, 'insight.work_feedback.submitted', {
        target: `work:${workId}:feedback:${saved.id}`,
        workId,
        teamId: target.teamId,
        rating: saved.rating,
        hasComment: comment !== null,
      });

      return saved;
    },

    async getWorkFeedbackForRetrospective({ orgId, workId, scope }): Promise<WorkRetrospectiveFeedbackContext> {
      const resolved = assertPersonalScope(scope);
      const allForWork = await options.repository.listWorkFeedback({
        orgId,
        workId,
        ...(resolved.teamIds !== undefined ? { teamIds: resolved.teamIds } : {}),
      });
      return buildWorkRetrospectiveFeedbackContext(workId, allForWork);
    },

    async getScopedFeedbackSummary({ orgId, scope, fromDate, toDate }): Promise<WorkFeedbackSummary> {
      if (scope.mode === 'forbidden' || scope.isPurePlatformAdmin) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Pure platform administrators cannot access tenant work feedback summaries',
          { errorCode: 'insight.usage_platform_admin_forbidden' },
        );
      }
      const feedbacks = await options.repository.listWorkFeedback({
        orgId,
        ...(scope.mode === 'team' ? { teamIds: scope.allowedTeamIds ?? [] } : {}),
        ...(fromDate ? { fromIso: `${fromDate}T00:00:00.000Z` } : {}),
        ...(toDate ? { toIso: `${toDate}T23:59:59.999Z` } : {}),
      });
      return computeWorkFeedbackSummary(feedbacks);
    },

    async getPersonalAnalytics({ orgId, scope, query }): Promise<PersonalAnalyticsResponse> {
      const resolved = assertPersonalScope(scope);
      const q = parsePersonalQuery(query);
      const teamRows = await options.repository.listAttributionDaily({
        orgId,
        ...(q.fromDate ? { fromDate: q.fromDate } : {}),
        ...(q.toDate ? { toDate: q.toDate } : {}),
        ...(resolved.teamIds !== undefined ? { teamIds: resolved.teamIds } : {}),
      });
      const teamFeedbacks = await options.repository.listWorkFeedback({
        orgId,
        ...(resolved.teamIds !== undefined ? { teamIds: resolved.teamIds } : {}),
        ...(q.fromDate ? { fromIso: `${q.fromDate}T00:00:00.000Z` } : {}),
        ...(q.toDate ? { toIso: `${q.toDate}T23:59:59.999Z` } : {}),
      });

      return computePersonalAnalytics({
        orgId,
        scope: {
          mode: resolved.mode,
          memberId: scope.memberId,
          teamIds: resolved.teamIds ? [...resolved.teamIds] : null,
          fromDate: q.fromDate ?? null,
          toDate: q.toDate ?? null,
        },
        teamRows,
        teamFeedbacks,
      });
    },

    async getPersonalCosts({ orgId, scope, query }): Promise<PersonalCostsResponse> {
      const resolved = assertPersonalScope(scope);
      const q = parsePersonalQuery(query);
      const teamRows = await options.repository.listAttributionDaily({
        orgId,
        ...(q.fromDate ? { fromDate: q.fromDate } : {}),
        ...(q.toDate ? { toDate: q.toDate } : {}),
        ...(resolved.teamIds !== undefined ? { teamIds: resolved.teamIds } : {}),
      });

      return computePersonalCosts({
        orgId,
        scope: {
          mode: resolved.mode,
          memberId: scope.memberId,
          teamIds: resolved.teamIds ? [...resolved.teamIds] : null,
          fromDate: q.fromDate ?? null,
          toDate: q.toDate ?? null,
        },
        teamRows,
      });
    },

    async getPersonalActivity({ orgId, scope, query }): Promise<PersonalActivityResponse> {
      const resolved = assertPersonalScope(scope);
      const q = parsePersonalQuery(query);
      const teamRows = await options.repository.listAttributionDaily({
        orgId,
        ...(q.fromDate ? { fromDate: q.fromDate } : {}),
        ...(q.toDate ? { toDate: q.toDate } : {}),
        ...(resolved.teamIds !== undefined ? { teamIds: resolved.teamIds } : {}),
      });
      const teamFeedbacks = await options.repository.listWorkFeedback({
        orgId,
        ...(resolved.teamIds !== undefined ? { teamIds: resolved.teamIds } : {}),
        ...(q.fromDate ? { fromIso: `${q.fromDate}T00:00:00.000Z` } : {}),
        ...(q.toDate ? { toIso: `${q.toDate}T23:59:59.999Z` } : {}),
      });

      return computePersonalActivity({
        orgId,
        scope: {
          mode: resolved.mode,
          memberId: scope.memberId,
          teamIds: resolved.teamIds ? [...resolved.teamIds] : null,
          fromDate: q.fromDate ?? null,
          toDate: q.toDate ?? null,
        },
        teamRows,
        teamFeedbacks,
        ...(q.limit !== undefined ? { limit: q.limit } : {}),
        ...(q.offset !== undefined ? { offset: q.offset } : {}),
      });
    },
  };
}
