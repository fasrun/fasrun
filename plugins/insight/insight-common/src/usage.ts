// Customer-side usage insights contracts & pure aggregation helpers (SF-8 T007, D-7, R-insight-003, TC-INS-001).
// Strictly separated from OpenTelemetry operational observability (telemetry.ts).
import { z } from 'zod';
import type { M5AttributionMatrix, UsageHabitsAndAdoptionReport, WorkFeedbackSummary } from './m5-insights.js';

export const USAGE_WORK_TYPES = ['feature', 'bug', 'maintenance', 'exploration'] as const;
export type UsageWorkType = (typeof USAGE_WORK_TYPES)[number];

export const USAGE_WORK_SCALES = ['xs', 's', 'm', 'l', 'xl'] as const;
export type UsageWorkScale = (typeof USAGE_WORK_SCALES)[number];

export const USAGE_ENTRY_CHANNELS = ['workbench', 'jira', 'github', 'feishu', 'cli', 'mcp', 'schedule'] as const;
export type UsageEntryChannel = (typeof USAGE_ENTRY_CHANNELS)[number];

export const USAGE_GATE_KINDS = [
  'clarification',
  'spec_review',
  'pr_review',
  'budget_release',
  'manual_takeover',
] as const;
export type UsageGateKind = (typeof USAGE_GATE_KINDS)[number];

export const USAGE_WORK_OUTCOMES = ['completed', 'needs_human', 'in_progress', 'failed'] as const;
export type UsageWorkOutcome = (typeof USAGE_WORK_OUTCOMES)[number];

export const HOURS_SAVED_ALGORITHM_NOTE =
  '按组织可配置「工作类型 × 规模」基线工时累加已完成工作；未单独配置时采用系统预置基线默认值' as const;

export const PERSONAL_SUBSCRIPTION_VALUATION_NOTE = '个人订阅用量仅单独统计调用次数，绝不折算为金额成本' as const;

export const SYSTEM_COMPLETION_DEFINITION_NOTE =
  '系统完成比例仅统计系统自主完成且未经人工接管、未进入「需人工处理」的工作，严格区别于「无需处理比例」' as const;

export interface HoursBaselineEntry {
  readonly workType: UsageWorkType;
  readonly workScale: UsageWorkScale;
  readonly baselineHours: number;
}

export const DEFAULT_HOURS_BASELINES: readonly HoursBaselineEntry[] = [
  { workType: 'feature', workScale: 'xs', baselineHours: 1 },
  { workType: 'feature', workScale: 's', baselineHours: 2 },
  { workType: 'feature', workScale: 'm', baselineHours: 4 },
  { workType: 'feature', workScale: 'l', baselineHours: 8 },
  { workType: 'feature', workScale: 'xl', baselineHours: 16 },
  { workType: 'bug', workScale: 'xs', baselineHours: 0.5 },
  { workType: 'bug', workScale: 's', baselineHours: 1.5 },
  { workType: 'bug', workScale: 'm', baselineHours: 3 },
  { workType: 'bug', workScale: 'l', baselineHours: 6 },
  { workType: 'bug', workScale: 'xl', baselineHours: 12 },
  { workType: 'maintenance', workScale: 'xs', baselineHours: 0.5 },
  { workType: 'maintenance', workScale: 's', baselineHours: 1 },
  { workType: 'maintenance', workScale: 'm', baselineHours: 2 },
  { workType: 'maintenance', workScale: 'l', baselineHours: 4 },
  { workType: 'maintenance', workScale: 'xl', baselineHours: 8 },
  { workType: 'exploration', workScale: 'xs', baselineHours: 1 },
  { workType: 'exploration', workScale: 's', baselineHours: 2 },
  { workType: 'exploration', workScale: 'm', baselineHours: 3 },
  { workType: 'exploration', workScale: 'l', baselineHours: 5 },
  { workType: 'exploration', workScale: 'xl', baselineHours: 8 },
];

export const HoursBaselineEntrySchema = z
  .object({
    workType: z.enum(USAGE_WORK_TYPES),
    workScale: z.enum(USAGE_WORK_SCALES),
    baselineHours: z.number().finite().positive().max(200),
  })
  .strict();

export const UpsertHoursBaselinesInputSchema = z
  .object({
    entries: z.array(HoursBaselineEntrySchema).min(1).max(40),
  })
  .strict();
export type UpsertHoursBaselinesInput = z.infer<typeof UpsertHoursBaselinesInputSchema>;

export interface HoursBaselineRecord extends HoursBaselineEntry {
  readonly id: string;
  readonly orgId: string;
  readonly isCustom: boolean;
  readonly updatedAt: string;
}

export interface GateResponseSample {
  readonly roleCode: string;
  readonly gateKind: UsageGateKind;
  readonly waitDurationMs: number;
}

export interface UsageAttributionEntry {
  readonly teamId: string;
  readonly projectId: string;
  readonly repository: string;
  readonly triggerMemberId: string;
  readonly ticketRef: string | null;
  readonly completedWorkCount: number;
  readonly estimatedSavedHours: number;
  readonly mergedPrCount: number;
  readonly teamApiCostUsd: number;
}

/** Source work/execution/todo/cost snapshot fed into daily rollup calculation. */
export interface UsageDailySourceRecord {
  readonly workId: string;
  readonly workKey: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repository: string;
  readonly triggerMemberId: string;
  readonly ticketRef: string | null;
  readonly workType: UsageWorkType;
  readonly workScale: UsageWorkScale;
  readonly entryChannel: UsageEntryChannel;
  readonly outcome: UsageWorkOutcome;
  readonly humanTakeover: boolean;
  readonly specConfirmed: boolean;
  readonly specModifiedAfterConfirm: boolean;
  readonly prMerged: boolean;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly gateResponses: readonly GateResponseSample[];
  readonly participantMemberIds?: readonly string[];
}

/** Persisted daily rollup row in insight.usage_daily_rollup (udr_). */
export interface UsageDailyRollupRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly metricDate: string; // YYYY-MM-DD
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
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const UsageInsightQuerySchema = z
  .object({
    fromDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'fromDate must be YYYY-MM-DD')
      .optional(),
    toDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'toDate must be YYYY-MM-DD')
      .optional(),
    teamId: z.string().min(1).max(64).optional(),
    projectId: z.string().min(1).max(128).optional(),
  })
  .strict();
export type UsageInsightQuery = z.infer<typeof UsageInsightQuerySchema>;

export interface AttributionSummaryRow {
  readonly key: string;
  readonly completedWorkCount: number;
  readonly estimatedSavedHours: number;
  readonly mergedPrCount: number;
  readonly teamApiCostUsd: number;
}

export interface GateResponseLatencyStat {
  readonly roleCode: string;
  readonly gateKind: UsageGateKind;
  readonly sampleCount: number;
  readonly medianMs: number;
  readonly p90Ms: number;
}

export interface UsageInsightReport {
  readonly orgId: string;
  readonly scope: {
    readonly mode: 'organization' | 'team';
    readonly teamIds: readonly string[] | null;
    readonly fromDate: string | null;
    readonly toDate: string | null;
    readonly projectId: string | null;
  };
  readonly value: {
    readonly completedWorkCount: number;
    readonly estimatedSavedHours: number;
    readonly estimatedSavedHoursFormula: string;
    readonly attribution: {
      readonly byTeam: readonly AttributionSummaryRow[];
      readonly byProject: readonly AttributionSummaryRow[];
      readonly byRepository: readonly AttributionSummaryRow[];
      readonly byTriggerMember: readonly AttributionSummaryRow[];
      readonly byTicket: readonly AttributionSummaryRow[];
    };
  };
  readonly reliance: {
    readonly totalClosedWorkCount: number;
    readonly systemCompletedCount: number;
    readonly systemCompletionRate: number;
    readonly systemCompletionDefinition: string;
    readonly noManualInterventionRate: number;
    readonly needsHumanCount: number;
    readonly humanTakeoverCount: number;
    readonly humanTakeoverRate: number;
    readonly specConfirmedCount: number;
    readonly specModifiedAfterConfirmCount: number;
    readonly specPostConfirmModificationRate: number;
    readonly gateResponseLatency: readonly GateResponseLatencyStat[];
  };
  readonly adoption: {
    readonly activeMemberCount: number;
    readonly entryChannelDistribution: Readonly<Record<string, number>>;
    readonly workTypeDistribution: Readonly<Record<string, number>>;
  };
  readonly costAndOutcome: {
    readonly mergedPrCount: number;
    readonly totalTeamApiCostUsd: number;
    readonly costPerCompletedWorkUsd: number;
    readonly costPerMergedPrUsd: number;
    readonly personalSubscriptionCalls: number;
    readonly personalSubscriptionCostUsd: null;
    readonly personalSubscriptionValuationNote: string;
  };
  readonly dailySeries: readonly {
    readonly metricDate: string;
    readonly teamId: string;
    readonly projectId: string;
    readonly completedWorkCount: number;
    readonly estimatedSavedHours: number;
    readonly teamApiCostUsd: number;
    readonly personalSubscriptionCalls: number;
  }[];
  /** M5 extended habits, 7/30-day activation retention, and 5-stage funnel (SF-9 T007, R-insight-005). */
  readonly habits?: UsageHabitsAndAdoptionReport;
  /** M5 multi-dimensional attribution including personal subscription call counts with null monetary cost. */
  readonly m5Attribution?: M5AttributionMatrix;
  /** M5 aggregated lightweight work feedback satisfaction stats (comments excluded from product_event). */
  readonly feedback?: WorkFeedbackSummary;
}

export interface UsageInsightCsvExport {
  readonly filename: string;
  readonly csv: string;
  readonly rowCount: number;
  readonly exportedAt: string;
  readonly auditEventId: string;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Computes percentile on a non-empty numeric array: exact median for p=50, nearest-rank ceil for other percentiles. */
export function computePercentile(values: readonly number[], percentile: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (percentile === 50) {
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) {
      return roundTo(sorted[mid]!, 2);
    }
    return roundTo((sorted[mid - 1]! + sorted[mid]!) / 2, 2);
  }
  const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1));
  return roundTo(sorted[rank]!, 2);
}

/** Looks up baseline hours for a given (workType, workScale) pair with fallback to platform defaults. */
export function resolveBaselineHours(
  workType: UsageWorkType,
  workScale: UsageWorkScale,
  baselines: readonly HoursBaselineEntry[] = DEFAULT_HOURS_BASELINES,
): number {
  const matched = baselines.find((b) => b.workType === workType && b.workScale === workScale);
  if (matched) return matched.baselineHours;
  const fallback = DEFAULT_HOURS_BASELINES.find((b) => b.workType === workType && b.workScale === workScale);
  return fallback ? fallback.baselineHours : 2;
}

function accumulateAttribution(
  map: Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >,
  key: string,
  entry: UsageAttributionEntry,
): void {
  const existing = map.get(key) ?? {
    completedWorkCount: 0,
    estimatedSavedHours: 0,
    mergedPrCount: 0,
    teamApiCostUsd: 0,
  };
  existing.completedWorkCount += entry.completedWorkCount;
  existing.estimatedSavedHours = roundTo(existing.estimatedSavedHours + entry.estimatedSavedHours, 4);
  existing.mergedPrCount += entry.mergedPrCount;
  existing.teamApiCostUsd = roundTo(existing.teamApiCostUsd + entry.teamApiCostUsd, 6);
  map.set(key, existing);
}

function toAttributionList(
  map: Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >,
): AttributionSummaryRow[] {
  return [...map.entries()]
    .map(([key, stats]) => ({
      key,
      completedWorkCount: stats.completedWorkCount,
      estimatedSavedHours: roundTo(stats.estimatedSavedHours, 2),
      mergedPrCount: stats.mergedPrCount,
      teamApiCostUsd: roundTo(stats.teamApiCostUsd, 4),
    }))
    .sort((a, b) => b.completedWorkCount - a.completedWorkCount || a.key.localeCompare(b.key));
}

/** Deterministically aggregates daily rollup rows into the four C13 usage insight metric groups. */
export function computeUsageInsightReport(input: {
  readonly orgId: string;
  readonly scope: UsageInsightReport['scope'];
  readonly rollups: readonly UsageDailyRollupRecord[];
}): UsageInsightReport {
  let completedWorkCount = 0;
  let systemCompletedCount = 0;
  let totalClosedWorkCount = 0;
  let needsHumanCount = 0;
  let humanTakeoverCount = 0;
  let mergedPrCount = 0;
  let specConfirmedCount = 0;
  let specModifiedAfterConfirmCount = 0;
  let estimatedSavedHours = 0;
  let totalTeamApiCostUsd = 0;
  let personalSubscriptionCalls = 0;

  const activeMembers = new Set<string>();
  const entryChannelDistribution: Record<string, number> = {};
  const workTypeDistribution: Record<string, number> = {};
  const gateBuckets = new Map<string, { roleCode: string; gateKind: UsageGateKind; values: number[] }>();

  const byTeam = new Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >();
  const byProject = new Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >();
  const byRepository = new Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >();
  const byTriggerMember = new Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >();
  const byTicket = new Map<
    string,
    { completedWorkCount: number; estimatedSavedHours: number; mergedPrCount: number; teamApiCostUsd: number }
  >();

  const dailySeries = [...input.rollups]
    .sort((a, b) => a.metricDate.localeCompare(b.metricDate) || a.teamId.localeCompare(b.teamId))
    .map((row) => {
      completedWorkCount += row.completedWorkCount;
      systemCompletedCount += row.systemCompletedCount;
      totalClosedWorkCount += row.totalClosedWorkCount;
      needsHumanCount += row.needsHumanCount;
      humanTakeoverCount += row.humanTakeoverCount;
      mergedPrCount += row.mergedPrCount;
      specConfirmedCount += row.specConfirmedCount;
      specModifiedAfterConfirmCount += row.specModifiedAfterConfirmCount;
      estimatedSavedHours = roundTo(estimatedSavedHours + row.estimatedSavedHours, 4);
      totalTeamApiCostUsd = roundTo(totalTeamApiCostUsd + row.teamApiCostUsd, 6);
      personalSubscriptionCalls += row.personalSubscriptionCalls;

      for (const memberId of row.activeMemberIds) {
        activeMembers.add(memberId);
      }
      for (const [channel, count] of Object.entries(row.entryChannelCounts)) {
        entryChannelDistribution[channel] = (entryChannelDistribution[channel] ?? 0) + count;
      }
      for (const [workType, count] of Object.entries(row.workTypeCounts)) {
        workTypeDistribution[workType] = (workTypeDistribution[workType] ?? 0) + count;
      }
      for (const sample of row.gateResponseSamples) {
        const key = `${sample.roleCode}::${sample.gateKind}`;
        const bucket = gateBuckets.get(key) ?? { roleCode: sample.roleCode, gateKind: sample.gateKind, values: [] };
        bucket.values.push(sample.waitDurationMs);
        gateBuckets.set(key, bucket);
      }
      for (const attr of row.attributionEntries) {
        accumulateAttribution(byTeam, attr.teamId, attr);
        accumulateAttribution(byProject, attr.projectId, attr);
        accumulateAttribution(byRepository, attr.repository, attr);
        accumulateAttribution(byTriggerMember, attr.triggerMemberId, attr);
        if (attr.ticketRef) {
          accumulateAttribution(byTicket, attr.ticketRef, attr);
        }
      }

      return {
        metricDate: row.metricDate,
        teamId: row.teamId,
        projectId: row.projectId,
        completedWorkCount: row.completedWorkCount,
        estimatedSavedHours: roundTo(row.estimatedSavedHours, 2),
        teamApiCostUsd: roundTo(row.teamApiCostUsd, 4),
        personalSubscriptionCalls: row.personalSubscriptionCalls,
      };
    });

  const gateResponseLatency: GateResponseLatencyStat[] = [...gateBuckets.values()]
    .map((bucket) => ({
      roleCode: bucket.roleCode,
      gateKind: bucket.gateKind,
      sampleCount: bucket.values.length,
      medianMs: computePercentile(bucket.values, 50),
      p90Ms: computePercentile(bucket.values, 90),
    }))
    .sort((a, b) => a.roleCode.localeCompare(b.roleCode) || a.gateKind.localeCompare(b.gateKind));

  const systemCompletionRate = totalClosedWorkCount > 0 ? roundTo(systemCompletedCount / totalClosedWorkCount, 4) : 0;
  const noManualInterventionRate =
    totalClosedWorkCount > 0 ? roundTo((totalClosedWorkCount - needsHumanCount) / totalClosedWorkCount, 4) : 0;
  const humanTakeoverRate = totalClosedWorkCount > 0 ? roundTo(humanTakeoverCount / totalClosedWorkCount, 4) : 0;
  const specPostConfirmModificationRate =
    specConfirmedCount > 0 ? roundTo(specModifiedAfterConfirmCount / specConfirmedCount, 4) : 0;

  return {
    orgId: input.orgId,
    scope: input.scope,
    value: {
      completedWorkCount,
      estimatedSavedHours: roundTo(estimatedSavedHours, 2),
      estimatedSavedHoursFormula: HOURS_SAVED_ALGORITHM_NOTE,
      attribution: {
        byTeam: toAttributionList(byTeam),
        byProject: toAttributionList(byProject),
        byRepository: toAttributionList(byRepository),
        byTriggerMember: toAttributionList(byTriggerMember),
        byTicket: toAttributionList(byTicket),
      },
    },
    reliance: {
      totalClosedWorkCount,
      systemCompletedCount,
      systemCompletionRate,
      systemCompletionDefinition: SYSTEM_COMPLETION_DEFINITION_NOTE,
      noManualInterventionRate,
      needsHumanCount,
      humanTakeoverCount,
      humanTakeoverRate,
      specConfirmedCount,
      specModifiedAfterConfirmCount,
      specPostConfirmModificationRate,
      gateResponseLatency,
    },
    adoption: {
      activeMemberCount: activeMembers.size,
      entryChannelDistribution,
      workTypeDistribution,
    },
    costAndOutcome: {
      mergedPrCount,
      totalTeamApiCostUsd: roundTo(totalTeamApiCostUsd, 4),
      costPerCompletedWorkUsd: completedWorkCount > 0 ? roundTo(totalTeamApiCostUsd / completedWorkCount, 4) : 0,
      costPerMergedPrUsd: mergedPrCount > 0 ? roundTo(totalTeamApiCostUsd / mergedPrCount, 4) : 0,
      personalSubscriptionCalls,
      personalSubscriptionCostUsd: null,
      personalSubscriptionValuationNote: PERSONAL_SUBSCRIPTION_VALUATION_NOTE,
    },
    dailySeries,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/** Serializes a usage insight report into CSV with formula-injection protection (R-insight-003). */
export function formatUsageInsightCsv(
  report: UsageInsightReport,
  includeCost = false,
): { readonly csv: string; readonly rowCount: number } {
  const header = [
    'metric_date',
    'org_id',
    'team_id',
    'project_id',
    'completed_work_count',
    'estimated_saved_hours',
    ...(includeCost ? ['team_api_cost_usd'] : []),
    'personal_subscription_calls',
    'personal_subscription_cost_usd',
  ];
  const lines = [header.join(',')];
  for (const row of report.dailySeries) {
    lines.push(
      [
        escapeCsvCell(row.metricDate),
        escapeCsvCell(report.orgId),
        escapeCsvCell(row.teamId),
        escapeCsvCell(row.projectId),
        escapeCsvCell(row.completedWorkCount),
        escapeCsvCell(row.estimatedSavedHours),
        ...(includeCost ? [escapeCsvCell(row.teamApiCostUsd)] : []),
        escapeCsvCell(row.personalSubscriptionCalls),
        escapeCsvCell('N/A'),
      ].join(','),
    );
  }
  return { csv: lines.join('\n'), rowCount: report.dailySeries.length };
}
