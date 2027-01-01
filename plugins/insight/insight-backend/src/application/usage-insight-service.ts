// Customer-side usage insights application service (SF-8 T007, D-7, R-insight-003, TC-INS-001).
// Strictly separated from OpenTelemetry operational observability; enforces org RLS, team scope, pure platform_admin 403, and audited CSV exports.
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  computeM5HabitsAndAttribution,
  computeUsageInsightReport,
  computeWorkFeedbackSummary,
  DEFAULT_HOURS_BASELINES,
  formatUsageInsightCsv,
  resolveBaselineHours,
  UpsertHoursBaselinesInputSchema,
  UsageInsightQuerySchema,
  type GateResponseSample,
  type HoursBaselineRecord,
  type UsageAttributionEntry,
  type UsageDailyRollupRecord,
  type UsageDailySourceRecord,
  type UsageInsightCsvExport,
  type UsageInsightQuery,
  type UsageInsightReport,
} from '@fasrun/plugin-insight-common';
import type { UsageInsightScopeContext, UsageInsightService } from '@fasrun/plugin-insight-node';
import type { M5InsightRepository } from '../infrastructure/m5-insight-repository.js';
import type { UsageInsightRepository } from '../infrastructure/usage-repository.js';

const METRIC_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface CreateUsageInsightServiceOptions {
  readonly repository: UsageInsightRepository;
  readonly m5Repository?: M5InsightRepository;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function assertUsageScope(
  scope: UsageInsightScopeContext,
  requestedTeamId: string | undefined,
): { readonly mode: 'organization' | 'team'; readonly teamIds: readonly string[] | undefined } {
  if (scope.mode === 'forbidden' || scope.isPurePlatformAdmin) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      'Pure platform administrators cannot access tenant customer usage insights',
      { errorCode: 'insight.usage_platform_admin_forbidden' },
    );
  }
  if (scope.mode === 'organization') {
    return {
      mode: 'organization',
      teamIds: requestedTeamId ? [requestedTeamId] : undefined,
    };
  }
  const allowed = scope.allowedTeamIds ?? [];
  if (requestedTeamId && !allowed.includes(requestedTeamId)) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      `Requested team "${requestedTeamId}" is outside caller's authorized team scope`,
      { errorCode: 'insight.usage_team_scope_forbidden', teamId: requestedTeamId },
    );
  }
  return {
    mode: 'team',
    teamIds: requestedTeamId ? [requestedTeamId] : allowed,
  };
}

/** Creates the customer-side usage insight service for C13 value/reliance/adoption/cost analytics. */
export function createUsageInsightService(options: CreateUsageInsightServiceOptions): UsageInsightService {
  const clock = options.clock ?? (() => new Date());

  const resolveEffectiveBaselines = async (orgId: string): Promise<readonly HoursBaselineRecord[]> => {
    const customRows = await options.repository.listHoursBaselines(orgId);
    const customMap = new Map<string, HoursBaselineRecord>();
    for (const row of customRows) {
      customMap.set(`${row.workType}::${row.workScale}`, row);
    }
    const nowIso = clock().toISOString();
    return DEFAULT_HOURS_BASELINES.map((def) => {
      const existing = customMap.get(`${def.workType}::${def.workScale}`);
      if (existing) return existing;
      return {
        id: `default_${def.workType}_${def.workScale}`,
        orgId,
        workType: def.workType,
        workScale: def.workScale,
        baselineHours: def.baselineHours,
        isCustom: false,
        updatedAt: nowIso,
      };
    });
  };

  const queryUsageInsight: UsageInsightService['queryUsageInsight'] = async ({
    orgId,
    query = {},
    scope,
  }): Promise<UsageInsightReport> => {
    const parsedQuery = UsageInsightQuerySchema.safeParse(query);
    if (!parsedQuery.success) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Invalid usage insight query: ${parsedQuery.error.issues.map((i) => i.message).join('; ')}`,
        { errorCode: 'insight.usage_query_invalid' },
      );
    }
    const q: UsageInsightQuery = parsedQuery.data;
    const resolvedScope = assertUsageScope(scope, q.teamId);

    const rollups = await options.repository.listDailyRollups({
      orgId,
      ...(q.fromDate ? { fromDate: q.fromDate } : {}),
      ...(q.toDate ? { toDate: q.toDate } : {}),
      ...(resolvedScope.teamIds !== undefined ? { teamIds: resolvedScope.teamIds } : {}),
      ...(q.projectId ? { projectId: q.projectId } : {}),
    });

    const baseReport = computeUsageInsightReport({
      orgId,
      scope: {
        mode: resolvedScope.mode,
        teamIds: resolvedScope.teamIds ? [...resolvedScope.teamIds] : null,
        fromDate: q.fromDate ?? null,
        toDate: q.toDate ?? null,
        projectId: q.projectId ?? null,
      },
      rollups,
    });

    if (!options.m5Repository) {
      return baseReport;
    }

    const [attributionRows, feedbacks] = await Promise.all([
      options.m5Repository.listAttributionDaily({
        orgId,
        ...(q.fromDate ? { fromDate: q.fromDate } : {}),
        ...(q.toDate ? { toDate: q.toDate } : {}),
        ...(resolvedScope.teamIds !== undefined ? { teamIds: resolvedScope.teamIds } : {}),
        ...(q.projectId ? { projectId: q.projectId } : {}),
      }),
      options.m5Repository.listWorkFeedback({
        orgId,
        ...(resolvedScope.teamIds !== undefined ? { teamIds: resolvedScope.teamIds } : {}),
        ...(q.fromDate ? { fromIso: `${q.fromDate}T00:00:00.000Z` } : {}),
        ...(q.toDate ? { toIso: `${q.toDate}T23:59:59.999Z` } : {}),
      }),
    ]);

    const { habits, attribution: m5Attribution } = computeM5HabitsAndAttribution({
      rows: attributionRows,
      ...(q.toDate ? { asOfDate: q.toDate } : {}),
    });

    return {
      ...baseReport,
      habits,
      m5Attribution,
      feedback: computeWorkFeedbackSummary(feedbacks),
    };
  };

  return {
    getHoursBaselines: resolveEffectiveBaselines,

    async upsertHoursBaselines({ orgId, payload, actorId, requestId }) {
      const parsed = UpsertHoursBaselinesInputSchema.safeParse(payload);
      if (!parsed.success) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid hours baseline input: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
          { errorCode: 'insight.hours_baseline_invalid' },
        );
      }
      await options.repository.upsertHoursBaselines(orgId, parsed.data.entries, actorId);
      await options.audit.record({ orgId, actorId, requestId }, 'insight.usage.baselines_updated', {
        target: `org:${orgId}:hours_baseline`,
        entryCount: parsed.data.entries.length,
      });
      return resolveEffectiveBaselines(orgId);
    },

    async runDailyRollup({ orgId, metricDate, records, actorId }): Promise<readonly UsageDailyRollupRecord[]> {
      if (!METRIC_DATE_REGEX.test(metricDate)) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `metricDate "${metricDate}" must be YYYY-MM-DD`, {
          errorCode: 'insight.invalid_metric_date',
        });
      }
      const baselines = await resolveEffectiveBaselines(orgId);
      const grouped = new Map<string, { teamId: string; projectId: string; items: UsageDailySourceRecord[] }>();

      for (const rec of records) {
        const key = `${rec.teamId}::${rec.projectId}`;
        const bucket = grouped.get(key) ?? { teamId: rec.teamId, projectId: rec.projectId, items: [] };
        bucket.items.push(rec);
        grouped.set(key, bucket);
      }

      const persisted: UsageDailyRollupRecord[] = [];
      for (const bucket of grouped.values()) {
        let completedWorkCount = 0;
        let systemCompletedCount = 0;
        let totalClosedWorkCount = 0;
        let needsHumanCount = 0;
        let humanTakeoverCount = 0;
        let mergedPrCount = 0;
        let specConfirmedCount = 0;
        let specModifiedAfterConfirmCount = 0;
        let estimatedSavedHours = 0;
        let teamApiCostUsd = 0;
        let personalSubscriptionCalls = 0;

        const activeMemberIds = new Set<string>();
        const entryChannelCounts: Record<string, number> = {};
        const workTypeCounts: Record<string, number> = {};
        const gateResponseSamples: GateResponseSample[] = [];
        const attributionEntries: UsageAttributionEntry[] = [];

        for (const item of bucket.items) {
          const isCompleted = item.outcome === 'completed';
          const isClosed = isCompleted || item.outcome === 'needs_human' || item.outcome === 'failed';
          if (isCompleted) completedWorkCount += 1;
          if (isClosed) totalClosedWorkCount += 1;
          if (item.outcome === 'needs_human') needsHumanCount += 1;
          if (item.humanTakeover) humanTakeoverCount += 1;
          // System completion strictly excludes human takeover and needs_human (R-insight-003).
          if (isCompleted && !item.humanTakeover) systemCompletedCount += 1;
          if (item.prMerged) mergedPrCount += 1;
          if (item.specConfirmed) {
            specConfirmedCount += 1;
            if (item.specModifiedAfterConfirm) specModifiedAfterConfirmCount += 1;
          }

          const savedHours = isCompleted ? resolveBaselineHours(item.workType, item.workScale, baselines) : 0;
          estimatedSavedHours = roundTo(estimatedSavedHours + savedHours, 4);
          // Personal subscription usage is NEVER converted into monetary cost (R-insight-003).
          teamApiCostUsd = roundTo(teamApiCostUsd + Math.max(0, item.teamApiCostUsd), 6);
          personalSubscriptionCalls += Math.max(0, Math.trunc(item.personalSubscriptionCalls));

          activeMemberIds.add(item.triggerMemberId);
          for (const participantId of item.participantMemberIds ?? []) {
            activeMemberIds.add(participantId);
          }
          entryChannelCounts[item.entryChannel] = (entryChannelCounts[item.entryChannel] ?? 0) + 1;
          workTypeCounts[item.workType] = (workTypeCounts[item.workType] ?? 0) + 1;
          for (const sample of item.gateResponses) {
            gateResponseSamples.push(sample);
          }

          attributionEntries.push({
            teamId: item.teamId,
            projectId: item.projectId,
            repository: item.repository,
            triggerMemberId: item.triggerMemberId,
            ticketRef: item.ticketRef,
            completedWorkCount: isCompleted ? 1 : 0,
            estimatedSavedHours: roundTo(savedHours, 2),
            mergedPrCount: item.prMerged ? 1 : 0,
            teamApiCostUsd: roundTo(Math.max(0, item.teamApiCostUsd), 4),
          });
        }

        const row = await options.repository.upsertDailyRollup({
          orgId,
          teamId: bucket.teamId,
          projectId: bucket.projectId,
          metricDate,
          completedWorkCount,
          systemCompletedCount,
          totalClosedWorkCount,
          needsHumanCount,
          humanTakeoverCount,
          mergedPrCount,
          specConfirmedCount,
          specModifiedAfterConfirmCount,
          estimatedSavedHours: roundTo(estimatedSavedHours, 2),
          teamApiCostUsd: roundTo(teamApiCostUsd, 4),
          personalSubscriptionCalls,
          activeMemberCount: activeMemberIds.size,
          activeMemberIds: [...activeMemberIds].sort(),
          entryChannelCounts,
          workTypeCounts,
          gateResponseSamples,
          attributionEntries,
          createdBy: actorId,
        });
        persisted.push(row);
      }

      return persisted;
    },

    queryUsageInsight,

    async exportUsageInsightCsv({
      includeCost = false,
      orgId,
      query,
      scope,
      actorId,
      requestId,
    }): Promise<UsageInsightCsvExport> {
      const report = await queryUsageInsight({ orgId, ...(query ? { query } : {}), scope });
      const { csv, rowCount } = formatUsageInsightCsv(report, includeCost);
      const exportedAt = clock().toISOString();
      const dateStamp = exportedAt.slice(0, 10);
      const filename = `fasrun-usage-insights-${orgId}-${dateStamp}.csv`;

      await options.audit.record({ orgId, actorId, requestId }, 'insight.usage.exported', {
        target: `org:${orgId}:usage_export`,
        scopeMode: report.scope.mode,
        teamIds: report.scope.teamIds,
        fromDate: report.scope.fromDate,
        toDate: report.scope.toDate,
        projectId: report.scope.projectId,
        rowCount,
        filename,
      });
      const recentAudit = options.audit.list ? await options.audit.list(orgId, 10) : [];
      const matchedAudit = recentAudit.find(
        (rec) => rec.action === 'insight.usage.exported' && rec.requestId === requestId,
      );

      return {
        filename,
        csv,
        rowCount,
        exportedAt,
        auditEventId: matchedAudit?.id ?? requestId,
      };
    },
  };
}
