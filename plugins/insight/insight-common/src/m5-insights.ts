import { activityTypeForKind, type ActivityType, type PersonalDetails } from './personal-details.js';
// M5 customer-side usage habits & adoption, multi-dimensional attribution, lightweight work feedback, and personal workbench B13-B15 contracts (SF-9 T007, D-7, R-insight-005, TC-INS-003, TC-INS-004).
// Strictly separated from OpenTelemetry operational observability (telemetry.ts).
import { z } from 'zod';
import {
  DEFAULT_HOURS_BASELINES,
  PERSONAL_SUBSCRIPTION_VALUATION_NOTE,
  resolveBaselineHours,
  USAGE_WORK_OUTCOMES,
  USAGE_WORK_SCALES,
  USAGE_WORK_TYPES,
  type UsageWorkOutcome,
  type UsageWorkScale,
  type UsageWorkType,
} from './usage.js';

export const M5_USAGE_ENTRY_CHANNELS = [
  'ticket',
  'workbench',
  'cli',
  'mcp',
  'chat',
  'open_api',
  'proactive',
  'scheduled',
] as const;
export type M5UsageEntryChannel = (typeof M5_USAGE_ENTRY_CHANNELS)[number];

/** Accepts both M5 canonical channels and M4 channel aliases (jira, github, feishu, schedule, api). */
export type RawUsageEntryChannel = M5UsageEntryChannel | 'jira' | 'github' | 'feishu' | 'schedule' | 'api';

export function normalizeM5EntryChannel(raw: string): M5UsageEntryChannel {
  switch (raw) {
    case 'ticket':
    case 'jira':
    case 'github':
      return 'ticket';
    case 'workbench':
      return 'workbench';
    case 'cli':
      return 'cli';
    case 'mcp':
      return 'mcp';
    case 'chat':
    case 'feishu':
      return 'chat';
    case 'open_api':
    case 'api':
      return 'open_api';
    case 'proactive':
      return 'proactive';
    case 'scheduled':
    case 'schedule':
      return 'scheduled';
    default:
      return 'workbench';
  }
}

export const WORK_FEEDBACK_RATINGS = ['satisfied', 'unsatisfied'] as const;
export type WorkFeedbackRating = (typeof WORK_FEEDBACK_RATINGS)[number];

export const RETENTION_DEFINITION_NOTE =
  '以成员首次完成工作日期作为激活日；统计截止日距激活日满 7/30 日的成员计入分母，在激活后第 7/30 日及之后仍有工作活动的成员计入留存分子' as const;

export const SubmitWorkFeedbackInputSchema = z
  .object({
    rating: z.enum(WORK_FEEDBACK_RATINGS),
    comment: z.string().trim().max(500, 'Feedback comment must be at most 500 characters').optional(),
  })
  .strict();
export type SubmitWorkFeedbackInput = z.infer<typeof SubmitWorkFeedbackInputSchema>;

export interface WorkFeedbackRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly workId: string;
  readonly memberId: string;
  readonly rating: WorkFeedbackRating;
  readonly comment: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface WorkFeedbackSummary {
  readonly totalCount: number;
  readonly satisfiedCount: number;
  readonly unsatisfiedCount: number;
  readonly satisfactionRate: number;
}

export interface WorkRetrospectiveFeedbackContext {
  readonly workId: string;
  readonly totalCount: number;
  readonly satisfiedCount: number;
  readonly unsatisfiedCount: number;
  readonly satisfactionRate: number;
  readonly items: readonly {
    readonly id: string;
    readonly memberId: string;
    readonly rating: WorkFeedbackRating;
    readonly comment: string | null;
    readonly submittedAt: string;
  }[];
  /** Pre-formatted one-line summary directly consumable by archive retrospective generation (R-knowledge-003 / R-insight-005.S2). */
  readonly retrospectiveSummaryText: string | null;
}

export interface UsageActivityEntry {
  readonly id: string;
  readonly occurredAt: string;
  readonly kind: 'work_completed' | 'pr_merged' | 'work_needs_human' | 'work_received';
  readonly workId: string;
  readonly workKey: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repository: string;
  readonly actorId: string;
  readonly entryChannel: M5UsageEntryChannel;
  readonly workType: UsageWorkType;
  readonly summary: string;
}

/** Source work record fed into M5 daily attribution & habit rollup. */
export interface M5UsageAttributionSourceRecord {
  readonly metricDate: string; // YYYY-MM-DD
  readonly workId: string;
  readonly workKey: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repository: string;
  readonly triggerMemberId: string;
  readonly triggerRoleCode: string;
  readonly ticketRef: string | null;
  readonly workType: UsageWorkType;
  readonly workScale: UsageWorkScale;
  readonly entryChannel: RawUsageEntryChannel;
  readonly outcome: UsageWorkOutcome;
  readonly humanTakeover: boolean;
  readonly specConfirmed: boolean;
  readonly executionCompleted: boolean;
  readonly accepted: boolean;
  readonly prMerged: boolean;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly participantMemberIds?: readonly string[];
  readonly occurredAt?: string;
}

export const M5UsageAttributionSourceRecordSchema = z
  .object({
    metricDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    workId: z.string().min(1).max(64),
    workKey: z.string().min(1).max(64),
    teamId: z.string().min(1).max(64),
    projectId: z.string().min(1).max(128),
    repository: z.string().min(1).max(200),
    triggerMemberId: z.string().min(1).max(64),
    triggerRoleCode: z.string().min(1).max(64),
    ticketRef: z.string().max(128).nullable(),
    workType: z.enum(USAGE_WORK_TYPES),
    workScale: z.enum(USAGE_WORK_SCALES),
    entryChannel: z.enum([
      'ticket',
      'workbench',
      'cli',
      'mcp',
      'chat',
      'open_api',
      'proactive',
      'scheduled',
      'jira',
      'github',
      'feishu',
      'schedule',
      'api',
    ]),
    outcome: z.enum(USAGE_WORK_OUTCOMES),
    humanTakeover: z.boolean(),
    specConfirmed: z.boolean(),
    executionCompleted: z.boolean(),
    accepted: z.boolean(),
    prMerged: z.boolean(),
    teamApiCostUsd: z.number().finite().min(0),
    personalSubscriptionCalls: z.number().int().min(0),
    participantMemberIds: z.array(z.string().min(1).max(64)).optional(),
    occurredAt: z.string().optional(),
  })
  .strict();

/** Persisted daily attribution row in insight.usage_attribution_daily (uad_). */
export interface UsageAttributionDailyRecord {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repo: string;
  readonly triggerMemberId: string;
  readonly triggerRoleCode: string;
  readonly ticketRef: string | null;
  readonly metricDate: string; // YYYY-MM-DD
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
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface M5AttributionSummaryRow {
  readonly key: string;
  readonly completedWorkCount: number;
  readonly estimatedSavedHours: number;
  readonly mergedPrCount: number;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly personalSubscriptionCostUsd: null;
}

export interface TeamUsageIntensityRow {
  readonly teamId: string;
  readonly activeMemberCount: number;
  readonly totalWorkCount: number;
  readonly completedWorkCount: number;
  readonly worksPerActiveMember: number;
}

export interface RoleUsageIntensityRow {
  readonly roleCode: string;
  readonly activeMemberCount: number;
  readonly totalWorkCount: number;
  readonly completedWorkCount: number;
  readonly worksPerActiveMember: number;
}

export interface RetentionCohortMetric {
  readonly eligibleMemberCount: number;
  readonly retainedMemberCount: number;
  readonly retentionRate: number;
}

export interface UsageConversionFunnel {
  readonly receivedCount: number;
  readonly specConfirmedCount: number;
  readonly executionCompletedCount: number;
  readonly acceptedCount: number;
  readonly mergedCount: number;
  readonly specConfirmRate: number;
  readonly executionCompleteRate: number;
  readonly acceptanceRate: number;
  readonly mergeRate: number;
  readonly overallConversionRate: number;
}

export interface UsageHabitsAndAdoptionReport {
  readonly activeMemberCount: number;
  readonly entryDistribution: Readonly<Record<M5UsageEntryChannel, number>>;
  readonly workTypeDistribution: Readonly<Record<UsageWorkType, number>>;
  readonly intensityByTeam: readonly TeamUsageIntensityRow[];
  readonly intensityByRole: readonly RoleUsageIntensityRow[];
  readonly retention: {
    readonly asOfDate: string | null;
    readonly day7: RetentionCohortMetric;
    readonly day30: RetentionCohortMetric;
    readonly definitionNote: typeof RETENTION_DEFINITION_NOTE;
  };
  readonly funnel: UsageConversionFunnel;
}

export interface M5AttributionMatrix {
  readonly byTeam: readonly M5AttributionSummaryRow[];
  readonly byProject: readonly M5AttributionSummaryRow[];
  readonly byRepository: readonly M5AttributionSummaryRow[];
  readonly byTriggerMember: readonly M5AttributionSummaryRow[];
  readonly byTicket: readonly M5AttributionSummaryRow[];
}

export const PersonalInsightQuerySchema = z
  .object({
    fromDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'fromDate must be YYYY-MM-DD')
      .optional(),
    toDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'toDate must be YYYY-MM-DD')
      .optional(),
    limit: z.number().int().min(1).max(200).optional(),
    offset: z.number().int().nonnegative().optional(),
  })
  .strict();
export type PersonalInsightQuery = z.infer<typeof PersonalInsightQuerySchema>;

export interface PersonalInsightScopeSummary {
  readonly mode: 'member' | 'team' | 'organization';
  readonly memberId: string;
  readonly teamIds: readonly string[] | null;
  readonly fromDate: string | null;
  readonly toDate: string | null;
}

/** B13 Personal Workbench Analytics response (personal + caller's own team summary). */
export interface PersonalAnalyticsResponse {
  readonly details?: PersonalDetails;
  readonly orgId: string;
  readonly scope: PersonalInsightScopeSummary;
  readonly personal: {
    readonly receivedWorkCount: number;
    readonly completedWorkCount: number;
    readonly mergedPrCount: number;
    readonly estimatedSavedHours: number;
    readonly entryDistribution: Readonly<Record<M5UsageEntryChannel, number>>;
    readonly workTypeDistribution: Readonly<Record<UsageWorkType, number>>;
    readonly feedback: WorkFeedbackSummary;
  };
  readonly teamSummary: {
    readonly teamIds: readonly string[] | null;
    readonly receivedWorkCount: number;
    readonly completedWorkCount: number;
    readonly mergedPrCount: number;
    readonly estimatedSavedHours: number;
    readonly activeMemberCount: number;
    readonly systemCompletionRate: number;
    readonly funnel: UsageConversionFunnel;
    readonly feedback: WorkFeedbackSummary;
  };
  readonly dailySeries: readonly {
    readonly metricDate: string;
    readonly personalCompletedWorkCount: number;
    readonly teamCompletedWorkCount: number;
    readonly personalSavedHours: number;
    readonly teamSavedHours: number;
  }[];
}

/** B14 Personal Workbench Costs response (personal + caller's own team costs; personal subscription NEVER priced). */
export interface PersonalCostsResponse {
  readonly details?: PersonalDetails;
  readonly orgId: string;
  readonly scope: PersonalInsightScopeSummary;
  readonly personal: {
    readonly teamApiCostUsd: number;
    readonly personalSubscriptionCalls: number;
    readonly personalSubscriptionCostUsd: null;
    readonly personalSubscriptionValuationNote: typeof PERSONAL_SUBSCRIPTION_VALUATION_NOTE;
  };
  readonly teamSummary: {
    readonly teamIds: readonly string[] | null;
    readonly totalTeamApiCostUsd: number;
    readonly costPerCompletedWorkUsd: number;
    readonly costPerMergedPrUsd: number;
    readonly personalSubscriptionCalls: number;
    readonly personalSubscriptionCostUsd: null;
    readonly personalSubscriptionValuationNote: typeof PERSONAL_SUBSCRIPTION_VALUATION_NOTE;
  };
  readonly byProject: readonly M5AttributionSummaryRow[];
  readonly byRepository: readonly M5AttributionSummaryRow[];
  readonly dailySeries: readonly {
    readonly metricDate: string;
    readonly personalTeamApiCostUsd: number;
    readonly teamApiCostUsd: number;
    readonly personalSubscriptionCalls: number;
    readonly teamPersonalSubscriptionCalls: number;
    readonly personalSubscriptionCostUsd: null;
  }[];
}

export interface PersonalActivityItem {
  readonly activityType?: ActivityType;
  readonly id: string;
  readonly occurredAt: string;
  readonly kind: 'work_completed' | 'pr_merged' | 'work_needs_human' | 'work_received' | 'feedback_submitted';
  readonly workId: string;
  readonly workKey: string | null;
  readonly teamId: string;
  readonly projectId: string | null;
  readonly repository: string | null;
  readonly actorId: string;
  readonly entryChannel: M5UsageEntryChannel | null;
  readonly workType: UsageWorkType | null;
  readonly summary: string;
  readonly isPersonal: boolean;
}

/** B15 Personal Workbench Activity timeline (personal + caller's own team activity). */
export interface PersonalActivityResponse {
  readonly details?: PersonalDetails;
  readonly orgId: string;
  readonly scope: PersonalInsightScopeSummary;
  readonly items: readonly PersonalActivityItem[];
  readonly totalCount: number;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function daysBetweenIsoDates(startYmd: string, endYmd: string): number {
  const startMs = Date.parse(`${startYmd}T00:00:00.000Z`);
  const endMs = Date.parse(`${endYmd}T00:00:00.000Z`);
  return Math.floor((endMs - startMs) / 86_400_000);
}

export function createEmptyEntryDistribution(): Record<M5UsageEntryChannel, number> {
  return {
    ticket: 0,
    workbench: 0,
    cli: 0,
    mcp: 0,
    chat: 0,
    open_api: 0,
    proactive: 0,
    scheduled: 0,
  };
}

export function createEmptyWorkTypeDistribution(): Record<UsageWorkType, number> {
  return {
    feature: 0,
    bug: 0,
    maintenance: 0,
    exploration: 0,
  };
}

export function computeWorkFeedbackSummary(feedbacks: readonly WorkFeedbackRecord[]): WorkFeedbackSummary {
  let satisfiedCount = 0;
  let unsatisfiedCount = 0;
  for (const item of feedbacks) {
    if (item.rating === 'satisfied') satisfiedCount += 1;
    else unsatisfiedCount += 1;
  }
  const totalCount = satisfiedCount + unsatisfiedCount;
  return {
    totalCount,
    satisfiedCount,
    unsatisfiedCount,
    satisfactionRate: totalCount > 0 ? roundTo(satisfiedCount / totalCount, 4) : 0,
  };
}

export function buildWorkRetrospectiveFeedbackContext(
  workId: string,
  feedbacks: readonly WorkFeedbackRecord[],
): WorkRetrospectiveFeedbackContext {
  const summary = computeWorkFeedbackSummary(feedbacks);
  const items = [...feedbacks]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((f) => ({
      id: f.id,
      memberId: f.memberId,
      rating: f.rating,
      comment: f.comment,
      submittedAt: f.updatedAt,
    }));
  const comments = items.map((i) => i.comment).filter((c): c is string => Boolean(c && c.trim().length > 0));
  const retrospectiveSummaryText =
    summary.totalCount === 0
      ? null
      : `收到 ${summary.totalCount} 条反馈（满意 ${summary.satisfiedCount} / 不满意 ${summary.unsatisfiedCount}）${comments.length > 0 ? `：${comments.join('；')}` : ''}`;

  return {
    workId,
    ...summary,
    items,
    retrospectiveSummaryText,
  };
}

interface AttributionAccumulator {
  completedWorkCount: number;
  estimatedSavedHours: number;
  mergedPrCount: number;
  teamApiCostUsd: number;
  personalSubscriptionCalls: number;
}

function addAttributionRow(
  map: Map<string, AttributionAccumulator>,
  key: string,
  row: UsageAttributionDailyRecord,
): void {
  const existing = map.get(key) ?? {
    completedWorkCount: 0,
    estimatedSavedHours: 0,
    mergedPrCount: 0,
    teamApiCostUsd: 0,
    personalSubscriptionCalls: 0,
  };
  existing.completedWorkCount += row.completedWorkCount;
  existing.estimatedSavedHours = roundTo(existing.estimatedSavedHours + row.estimatedSavedHours, 4);
  existing.mergedPrCount += row.mergedPrCount;
  existing.teamApiCostUsd = roundTo(existing.teamApiCostUsd + row.teamApiCostUsd, 6);
  existing.personalSubscriptionCalls += row.personalSubscriptionCalls;
  map.set(key, existing);
}

function finalizeAttributionList(map: Map<string, AttributionAccumulator>): M5AttributionSummaryRow[] {
  return [...map.entries()]
    .map(([key, stats]) => ({
      key,
      completedWorkCount: stats.completedWorkCount,
      estimatedSavedHours: roundTo(stats.estimatedSavedHours, 2),
      mergedPrCount: stats.mergedPrCount,
      teamApiCostUsd: roundTo(stats.teamApiCostUsd, 4),
      personalSubscriptionCalls: stats.personalSubscriptionCalls,
      personalSubscriptionCostUsd: null,
    }))
    .sort((a, b) => b.completedWorkCount - a.completedWorkCount || a.key.localeCompare(b.key));
}

function computeFunnel(rows: readonly UsageAttributionDailyRecord[]): UsageConversionFunnel {
  let receivedCount = 0;
  let specConfirmedCount = 0;
  let executionCompletedCount = 0;
  let acceptedCount = 0;
  let mergedCount = 0;
  for (const row of rows) {
    receivedCount += row.receivedWorkCount;
    specConfirmedCount += row.specConfirmedWorkCount;
    executionCompletedCount += row.executionCompletedWorkCount;
    acceptedCount += row.acceptedWorkCount;
    mergedCount += row.mergedPrCount;
  }
  return {
    receivedCount,
    specConfirmedCount,
    executionCompletedCount,
    acceptedCount,
    mergedCount,
    specConfirmRate: receivedCount > 0 ? roundTo(specConfirmedCount / receivedCount, 4) : 0,
    executionCompleteRate: specConfirmedCount > 0 ? roundTo(executionCompletedCount / specConfirmedCount, 4) : 0,
    acceptanceRate: executionCompletedCount > 0 ? roundTo(acceptedCount / executionCompletedCount, 4) : 0,
    mergeRate: acceptedCount > 0 ? roundTo(mergedCount / acceptedCount, 4) : 0,
    overallConversionRate: receivedCount > 0 ? roundTo(mergedCount / receivedCount, 4) : 0,
  };
}

/** Deterministically aggregates M5 daily attribution rows into habits, retention, funnel, and 5-dimension attribution. */
export function computeM5HabitsAndAttribution(input: {
  readonly rows: readonly UsageAttributionDailyRecord[];
  readonly asOfDate?: string;
}): {
  readonly habits: UsageHabitsAndAdoptionReport;
  readonly attribution: M5AttributionMatrix;
} {
  const entryDistribution = createEmptyEntryDistribution();
  const workTypeDistribution = createEmptyWorkTypeDistribution();
  const activeMembers = new Set<string>();

  const teamStats = new Map<string, { members: Set<string>; total: number; completed: number }>();
  const roleStats = new Map<string, { members: Set<string>; total: number; completed: number }>();

  const memberFirstCompletedDate = new Map<string, string>();
  const memberActiveDates = new Map<string, Set<string>>();

  const byTeam = new Map<string, AttributionAccumulator>();
  const byProject = new Map<string, AttributionAccumulator>();
  const byRepository = new Map<string, AttributionAccumulator>();
  const byTriggerMember = new Map<string, AttributionAccumulator>();
  const byTicket = new Map<string, AttributionAccumulator>();

  let maxDate: string | null = null;

  for (const row of input.rows) {
    if (!maxDate || row.metricDate > maxDate) maxDate = row.metricDate;

    for (const [channel, count] of Object.entries(row.entryChannelCounts)) {
      const normalized = normalizeM5EntryChannel(channel);
      entryDistribution[normalized] += count;
    }
    for (const [workType, count] of Object.entries(row.workTypeCounts)) {
      if (workType in workTypeDistribution) {
        workTypeDistribution[workType as UsageWorkType] += count;
      }
    }

    const rowMembers = new Set<string>([row.triggerMemberId, ...row.activeMemberIds]);
    for (const m of rowMembers) {
      activeMembers.add(m);
      const dates = memberActiveDates.get(m) ?? new Set<string>();
      dates.add(row.metricDate);
      memberActiveDates.set(m, dates);
    }

    if (row.completedWorkCount > 0) {
      const prevFirst = memberFirstCompletedDate.get(row.triggerMemberId);
      if (!prevFirst || row.metricDate < prevFirst) {
        memberFirstCompletedDate.set(row.triggerMemberId, row.metricDate);
      }
    }

    const tBucket = teamStats.get(row.teamId) ?? { members: new Set<string>(), total: 0, completed: 0 };
    for (const m of rowMembers) tBucket.members.add(m);
    tBucket.total += row.receivedWorkCount;
    tBucket.completed += row.completedWorkCount;
    teamStats.set(row.teamId, tBucket);

    const rBucket = roleStats.get(row.triggerRoleCode) ?? { members: new Set<string>(), total: 0, completed: 0 };
    rBucket.members.add(row.triggerMemberId);
    rBucket.total += row.receivedWorkCount;
    rBucket.completed += row.completedWorkCount;
    roleStats.set(row.triggerRoleCode, rBucket);

    addAttributionRow(byTeam, row.teamId, row);
    addAttributionRow(byProject, row.projectId, row);
    addAttributionRow(byRepository, row.repo, row);
    addAttributionRow(byTriggerMember, row.triggerMemberId, row);
    if (row.ticketRef) {
      addAttributionRow(byTicket, row.ticketRef, row);
    }
  }

  const effectiveAsOf = input.asOfDate ?? maxDate;
  const computeCohortRetention = (horizonDays: number): RetentionCohortMetric => {
    if (!effectiveAsOf) {
      return { eligibleMemberCount: 0, retainedMemberCount: 0, retentionRate: 0 };
    }
    let eligibleMemberCount = 0;
    let retainedMemberCount = 0;
    for (const [memberId, firstDate] of memberFirstCompletedDate.entries()) {
      if (daysBetweenIsoDates(firstDate, effectiveAsOf) < horizonDays) continue;
      eligibleMemberCount += 1;
      const dates = memberActiveDates.get(memberId);
      if (dates) {
        const retained = [...dates].some((d) => daysBetweenIsoDates(firstDate, d) >= horizonDays);
        if (retained) retainedMemberCount += 1;
      }
    }
    return {
      eligibleMemberCount,
      retainedMemberCount,
      retentionRate: eligibleMemberCount > 0 ? roundTo(retainedMemberCount / eligibleMemberCount, 4) : 0,
    };
  };

  const intensityByTeam: TeamUsageIntensityRow[] = [...teamStats.entries()]
    .map(([teamId, stats]) => ({
      teamId,
      activeMemberCount: stats.members.size,
      totalWorkCount: stats.total,
      completedWorkCount: stats.completed,
      worksPerActiveMember: stats.members.size > 0 ? roundTo(stats.total / stats.members.size, 2) : 0,
    }))
    .sort((a, b) => b.totalWorkCount - a.totalWorkCount || a.teamId.localeCompare(b.teamId));

  const intensityByRole: RoleUsageIntensityRow[] = [...roleStats.entries()]
    .map(([roleCode, stats]) => ({
      roleCode,
      activeMemberCount: stats.members.size,
      totalWorkCount: stats.total,
      completedWorkCount: stats.completed,
      worksPerActiveMember: stats.members.size > 0 ? roundTo(stats.total / stats.members.size, 2) : 0,
    }))
    .sort((a, b) => b.totalWorkCount - a.totalWorkCount || a.roleCode.localeCompare(b.roleCode));

  return {
    habits: {
      activeMemberCount: activeMembers.size,
      entryDistribution,
      workTypeDistribution,
      intensityByTeam,
      intensityByRole,
      retention: {
        asOfDate: effectiveAsOf,
        day7: computeCohortRetention(7),
        day30: computeCohortRetention(30),
        definitionNote: RETENTION_DEFINITION_NOTE,
      },
      funnel: computeFunnel(input.rows),
    },
    attribution: {
      byTeam: finalizeAttributionList(byTeam),
      byProject: finalizeAttributionList(byProject),
      byRepository: finalizeAttributionList(byRepository),
      byTriggerMember: finalizeAttributionList(byTriggerMember),
      byTicket: finalizeAttributionList(byTicket),
    },
  };
}

/** Pure aggregator for B13 Personal Workbench Analytics. */
export function computePersonalAnalytics(input: {
  readonly orgId: string;
  readonly scope: PersonalInsightScopeSummary;
  readonly teamRows: readonly UsageAttributionDailyRecord[];
  readonly teamFeedbacks: readonly WorkFeedbackRecord[];
}): PersonalAnalyticsResponse {
  const memberId = input.scope.memberId;
  const personalRows = input.teamRows.filter((r) => r.triggerMemberId === memberId);
  const personalFeedbacks = input.teamFeedbacks.filter((f) => f.memberId === memberId);

  const personalEntry = createEmptyEntryDistribution();
  const personalWorkTypes = createEmptyWorkTypeDistribution();
  let personalReceived = 0;
  let personalCompleted = 0;
  let personalMerged = 0;
  let personalSavedHours = 0;

  for (const row of personalRows) {
    personalReceived += row.receivedWorkCount;
    personalCompleted += row.completedWorkCount;
    personalMerged += row.mergedPrCount;
    personalSavedHours = roundTo(personalSavedHours + row.estimatedSavedHours, 4);
    for (const [ch, c] of Object.entries(row.entryChannelCounts)) {
      personalEntry[normalizeM5EntryChannel(ch)] += c;
    }
    for (const [wt, c] of Object.entries(row.workTypeCounts)) {
      if (wt in personalWorkTypes) personalWorkTypes[wt as UsageWorkType] += c;
    }
  }

  let teamReceived = 0;
  let teamCompleted = 0;
  let teamSystemCompleted = 0;
  let teamMerged = 0;
  let teamSavedHours = 0;
  const activeMembers = new Set<string>();
  const dailyMap = new Map<string, { pComp: number; tComp: number; pHours: number; tHours: number }>();

  for (const row of input.teamRows) {
    teamReceived += row.receivedWorkCount;
    teamCompleted += row.completedWorkCount;
    teamSystemCompleted += row.systemCompletedWorkCount;
    teamMerged += row.mergedPrCount;
    teamSavedHours = roundTo(teamSavedHours + row.estimatedSavedHours, 4);
    activeMembers.add(row.triggerMemberId);
    for (const m of row.activeMemberIds) activeMembers.add(m);

    const day = dailyMap.get(row.metricDate) ?? { pComp: 0, tComp: 0, pHours: 0, tHours: 0 };
    day.tComp += row.completedWorkCount;
    day.tHours = roundTo(day.tHours + row.estimatedSavedHours, 4);
    if (row.triggerMemberId === memberId) {
      day.pComp += row.completedWorkCount;
      day.pHours = roundTo(day.pHours + row.estimatedSavedHours, 4);
    }
    dailyMap.set(row.metricDate, day);
  }

  const dailySeries = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([metricDate, d]) => ({
      metricDate,
      personalCompletedWorkCount: d.pComp,
      teamCompletedWorkCount: d.tComp,
      personalSavedHours: roundTo(d.pHours, 2),
      teamSavedHours: roundTo(d.tHours, 2),
    }));

  return {
    orgId: input.orgId,
    scope: input.scope,
    personal: {
      receivedWorkCount: personalReceived,
      completedWorkCount: personalCompleted,
      mergedPrCount: personalMerged,
      estimatedSavedHours: roundTo(personalSavedHours, 2),
      entryDistribution: personalEntry,
      workTypeDistribution: personalWorkTypes,
      feedback: computeWorkFeedbackSummary(personalFeedbacks),
    },
    teamSummary: {
      teamIds: input.scope.teamIds,
      receivedWorkCount: teamReceived,
      completedWorkCount: teamCompleted,
      mergedPrCount: teamMerged,
      estimatedSavedHours: roundTo(teamSavedHours, 2),
      activeMemberCount: activeMembers.size,
      systemCompletionRate: teamReceived > 0 ? roundTo(teamSystemCompleted / teamReceived, 4) : 0,
      funnel: computeFunnel(input.teamRows),
      feedback: computeWorkFeedbackSummary(input.teamFeedbacks),
    },
    dailySeries,
  };
}

/** Pure aggregator for B14 Personal Workbench Costs (personal subscription cost ALWAYS null). */
export function computePersonalCosts(input: {
  readonly orgId: string;
  readonly scope: PersonalInsightScopeSummary;
  readonly teamRows: readonly UsageAttributionDailyRecord[];
}): PersonalCostsResponse {
  const memberId = input.scope.memberId;
  let personalTeamApiCostUsd = 0;
  let personalSubCalls = 0;

  let teamTotalApiCostUsd = 0;
  let teamSubCalls = 0;
  let teamCompleted = 0;
  let teamMerged = 0;

  const byProject = new Map<string, AttributionAccumulator>();
  const byRepository = new Map<string, AttributionAccumulator>();
  const dailyMap = new Map<string, { pCost: number; tCost: number; pSub: number; tSub: number }>();

  for (const row of input.teamRows) {
    teamTotalApiCostUsd = roundTo(teamTotalApiCostUsd + row.teamApiCostUsd, 6);
    teamSubCalls += row.personalSubscriptionCalls;
    teamCompleted += row.completedWorkCount;
    teamMerged += row.mergedPrCount;

    addAttributionRow(byProject, row.projectId, row);
    addAttributionRow(byRepository, row.repo, row);

    const day = dailyMap.get(row.metricDate) ?? { pCost: 0, tCost: 0, pSub: 0, tSub: 0 };
    day.tCost = roundTo(day.tCost + row.teamApiCostUsd, 6);
    day.tSub += row.personalSubscriptionCalls;

    if (row.triggerMemberId === memberId) {
      personalTeamApiCostUsd = roundTo(personalTeamApiCostUsd + row.teamApiCostUsd, 6);
      personalSubCalls += row.personalSubscriptionCalls;
      day.pCost = roundTo(day.pCost + row.teamApiCostUsd, 6);
      day.pSub += row.personalSubscriptionCalls;
    }
    dailyMap.set(row.metricDate, day);
  }

  const dailySeries = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([metricDate, d]) => ({
      metricDate,
      personalTeamApiCostUsd: roundTo(d.pCost, 4),
      teamApiCostUsd: roundTo(d.tCost, 4),
      personalSubscriptionCalls: d.pSub,
      teamPersonalSubscriptionCalls: d.tSub,
      personalSubscriptionCostUsd: null,
    }));

  return {
    orgId: input.orgId,
    scope: input.scope,
    personal: {
      teamApiCostUsd: roundTo(personalTeamApiCostUsd, 4),
      personalSubscriptionCalls: personalSubCalls,
      personalSubscriptionCostUsd: null,
      personalSubscriptionValuationNote: PERSONAL_SUBSCRIPTION_VALUATION_NOTE,
    },
    teamSummary: {
      teamIds: input.scope.teamIds,
      totalTeamApiCostUsd: roundTo(teamTotalApiCostUsd, 4),
      costPerCompletedWorkUsd: teamCompleted > 0 ? roundTo(teamTotalApiCostUsd / teamCompleted, 4) : 0,
      costPerMergedPrUsd: teamMerged > 0 ? roundTo(teamTotalApiCostUsd / teamMerged, 4) : 0,
      personalSubscriptionCalls: teamSubCalls,
      personalSubscriptionCostUsd: null,
      personalSubscriptionValuationNote: PERSONAL_SUBSCRIPTION_VALUATION_NOTE,
    },
    byProject: finalizeAttributionList(byProject),
    byRepository: finalizeAttributionList(byRepository),
    dailySeries,
  };
}

/** Pure aggregator for B15 Personal Workbench Activity timeline. */
export function computePersonalActivity(input: {
  readonly orgId: string;
  readonly scope: PersonalInsightScopeSummary;
  readonly teamRows: readonly UsageAttributionDailyRecord[];
  readonly teamFeedbacks: readonly WorkFeedbackRecord[];
  readonly limit?: number;
  readonly offset?: number;
}): PersonalActivityResponse {
  const memberId = input.scope.memberId;
  const items: PersonalActivityItem[] = [];

  for (const row of input.teamRows) {
    for (const act of row.activityEntries) {
      items.push({
        id: act.id,
        occurredAt: act.occurredAt,
        kind: act.kind,
        activityType: activityTypeForKind(act.kind),
        workId: act.workId,
        workKey: act.workKey,
        teamId: act.teamId,
        projectId: act.projectId,
        repository: act.repository,
        actorId: act.actorId,
        entryChannel: act.entryChannel,
        workType: act.workType,
        summary: act.summary,
        isPersonal: act.actorId === memberId,
      });
    }
  }

  for (const fb of input.teamFeedbacks) {
    items.push({
      id: fb.id,
      occurredAt: fb.updatedAt,
      kind: 'feedback_submitted',
      activityType: '评审',
      workId: fb.workId,
      workKey: null,
      teamId: fb.teamId,
      projectId: null,
      repository: null,
      actorId: fb.memberId,
      entryChannel: 'workbench',
      workType: null,
      summary: fb.rating === 'satisfied' ? '提交了「满意」工作反馈' : '提交了「不满意」工作反馈',
      isPersonal: fb.memberId === memberId,
    });
  }

  items.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || a.id.localeCompare(b.id));
  const limit = input.limit ?? 50;
  const offset = input.offset ?? 0;
  return {
    orgId: input.orgId,
    scope: input.scope,
    items: items.slice(offset, offset + limit),
    totalCount: items.length,
  };
}

/** Helper to compute saved hours for a single source work record using baseline lookup. */
export function estimateWorkSavedHours(
  record: Pick<M5UsageAttributionSourceRecord, 'outcome' | 'workType' | 'workScale'>,
  baselines = DEFAULT_HOURS_BASELINES,
): number {
  if (record.outcome !== 'completed') return 0;
  return resolveBaselineHours(record.workType, record.workScale, baselines);
}
