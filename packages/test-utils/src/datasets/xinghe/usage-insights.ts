// Canonical Xinghe Tech ("星河科技") usage insight fixture & expected metrics for C13/C14 verification (SF-8 T007, R-insight-003.S1, R-insight-004.S1, TC-INS-001, TC-INS-002).
import { xingheId } from './ids.js';
import { XINGHE_MEMBER_IDS } from './members.js';
import { XINGHE_TEAM_IDS } from './teams.js';
import { XINGHE_WORK_IDS } from './works.js';

export const XINGHE_USAGE_PROJECT_IDS = {
  billingCore: 'proj_xinghe_billing_core',
  platformSec: 'proj_xinghe_platform_sec',
} as const;

export const XINGHE_USAGE_DATES = {
  day1: '2026-12-10',
  day2: '2026-12-11',
} as const;

export interface XingheUsageSourceRecord {
  readonly metricDate: string;
  readonly workId: string;
  readonly workKey: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repository: string;
  readonly triggerMemberId: string;
  readonly ticketRef: string | null;
  readonly workType: 'feature' | 'bug' | 'maintenance' | 'exploration';
  readonly workScale: 'xs' | 's' | 'm' | 'l' | 'xl';
  readonly entryChannel: 'workbench' | 'jira' | 'github' | 'feishu' | 'cli' | 'mcp' | 'schedule';
  readonly outcome: 'completed' | 'needs_human' | 'in_progress' | 'failed';
  readonly humanTakeover: boolean;
  readonly specConfirmed: boolean;
  readonly specModifiedAfterConfirm: boolean;
  readonly prMerged: boolean;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly gateResponses: readonly {
    readonly roleCode: string;
    readonly gateKind: 'clarification' | 'spec_review' | 'pr_review' | 'budget_release' | 'manual_takeover';
    readonly waitDurationMs: number;
  }[];
}

export const XINGHE_USAGE_SOURCE_RECORDS: readonly XingheUsageSourceRecord[] = [
  {
    metricDate: XINGHE_USAGE_DATES.day1,
    workId: XINGHE_WORK_IDS.sf1048,
    workKey: 'SF-1048',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/billing-service',
    triggerMemberId: XINGHE_MEMBER_IDS.luMingchuan,
    ticketRef: 'JIRA-1048',
    workType: 'feature',
    workScale: 'm',
    entryChannel: 'jira',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    specModifiedAfterConfirm: false,
    prMerged: true,
    teamApiCostUsd: 2.4,
    personalSubscriptionCalls: 0,
    gateResponses: [
      { roleCode: 'team_lead', gateKind: 'spec_review', waitDurationMs: 120_000 },
      { roleCode: 'member', gateKind: 'pr_review', waitDurationMs: 300_000 },
    ],
  },
  {
    metricDate: XINGHE_USAGE_DATES.day1,
    workId: XINGHE_WORK_IDS.sf1049,
    workKey: 'SF-1049',
    teamId: XINGHE_TEAM_IDS.security,
    projectId: XINGHE_USAGE_PROJECT_IDS.platformSec,
    repository: 'xinghe/audit-portal',
    triggerMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    ticketRef: 'JIRA-1049',
    workType: 'maintenance',
    workScale: 's',
    entryChannel: 'workbench',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    specModifiedAfterConfirm: true,
    prMerged: true,
    teamApiCostUsd: 1.6,
    personalSubscriptionCalls: 3,
    gateResponses: [{ roleCode: 'team_lead', gateKind: 'spec_review', waitDurationMs: 180_000 }],
  },
  {
    metricDate: XINGHE_USAGE_DATES.day2,
    workId: xingheId('wrk', '0000000000001053'),
    workKey: 'SF-1053',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/order-core',
    triggerMemberId: XINGHE_MEMBER_IDS.guXingchen,
    ticketRef: 'JIRA-1053',
    workType: 'bug',
    workScale: 'l',
    entryChannel: 'feishu',
    outcome: 'completed',
    humanTakeover: true,
    specConfirmed: true,
    specModifiedAfterConfirm: false,
    prMerged: true,
    teamApiCostUsd: 3.2,
    personalSubscriptionCalls: 5,
    gateResponses: [
      { roleCode: 'team_lead', gateKind: 'spec_review', waitDurationMs: 240_000 },
      { roleCode: 'team_lead', gateKind: 'manual_takeover', waitDurationMs: 600_000 },
    ],
  },
  {
    metricDate: XINGHE_USAGE_DATES.day2,
    workId: xingheId('wrk', '0000000000001054'),
    workKey: 'SF-1054',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/billing-service',
    triggerMemberId: XINGHE_MEMBER_IDS.zhouJingxing,
    ticketRef: 'GH-204',
    workType: 'exploration',
    workScale: 's',
    entryChannel: 'mcp',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    specModifiedAfterConfirm: true,
    prMerged: false,
    teamApiCostUsd: 0.8,
    personalSubscriptionCalls: 4,
    gateResponses: [{ roleCode: 'team_lead', gateKind: 'spec_review', waitDurationMs: 600_000 }],
  },
  {
    metricDate: XINGHE_USAGE_DATES.day2,
    workId: XINGHE_WORK_IDS.sf1052,
    workKey: 'SF-1052',
    teamId: XINGHE_TEAM_IDS.infra,
    projectId: XINGHE_USAGE_PROJECT_IDS.platformSec,
    repository: 'xinghe/deploy-charts',
    triggerMemberId: XINGHE_MEMBER_IDS.hanYutong,
    ticketRef: 'JIRA-1052',
    workType: 'maintenance',
    workScale: 'm',
    entryChannel: 'cli',
    outcome: 'needs_human',
    humanTakeover: false,
    specConfirmed: false,
    specModifiedAfterConfirm: false,
    prMerged: false,
    teamApiCostUsd: 0,
    personalSubscriptionCalls: 2,
    gateResponses: [{ roleCode: 'team_lead', gateKind: 'clarification', waitDurationMs: 420_000 }],
  },
];

/** Exact expected metrics for the Xinghe Tech dataset under default hours baselines (TC-INS-001). */
export const XINGHE_EXPECTED_USAGE_METRICS = {
  orgWide: {
    completedWorkCount: 4,
    totalClosedWorkCount: 5,
    systemCompletedCount: 3,
    systemCompletionRate: 0.6,
    noManualInterventionRate: 0.8,
    needsHumanCount: 1,
    humanTakeoverCount: 1,
    humanTakeoverRate: 0.2,
    specConfirmedCount: 4,
    specModifiedAfterConfirmCount: 2,
    specPostConfirmModificationRate: 0.5,
    estimatedSavedHours: 13,
    teamLeadSpecReviewMedianMs: 210_000,
    teamLeadSpecReviewP90Ms: 600_000,
    activeMemberCount: 5,
    mergedPrCount: 3,
    totalTeamApiCostUsd: 8,
    costPerCompletedWorkUsd: 2,
    costPerMergedPrUsd: 2.6667,
    personalSubscriptionCalls: 14,
  },
  productTeamOnly: {
    completedWorkCount: 3,
    totalClosedWorkCount: 3,
    systemCompletedCount: 2,
    systemCompletionRate: 0.6667,
    humanTakeoverCount: 1,
    humanTakeoverRate: 0.3333,
    estimatedSavedHours: 12,
    activeMemberCount: 3,
    mergedPrCount: 2,
    totalTeamApiCostUsd: 6.4,
    personalSubscriptionCalls: 9,
  },
} as const;

/** Canonical telemetry Level 1 group snapshots including a 3-member small team (< 5, must be suppressed) and 6-member large team (included). */
export const XINGHE_TELEMETRY_GROUP_SNAPSHOTS = [
  {
    memberCount: 3,
    completedWorkCount: 1,
    systemCompletionRate: 1,
    humanTakeoverRate: 0,
    activeMemberCount: 2,
  },
  {
    memberCount: 6,
    completedWorkCount: 3,
    systemCompletionRate: 0.6667,
    humanTakeoverRate: 0.3333,
    activeMemberCount: 5,
  },
] as const;

// --- SF-9 M5 Extended Xinghe Tech Dataset (R-insight-005.S1, TC-INS-003, TC-INS-004) ---

export const XINGHE_M5_USAGE_DATES = {
  cohortDay0: '2026-11-05',
  cohortDay7: '2026-11-12',
  cohortDay31: '2026-12-06',
  recentDay1: '2026-12-10',
  asOfDate: '2026-12-11',
} as const;

export interface XingheM5UsageSourceRecord {
  readonly metricDate: string;
  readonly workId: string;
  readonly workKey: string;
  readonly teamId: string;
  readonly projectId: string;
  readonly repository: string;
  readonly triggerMemberId: string;
  readonly triggerRoleCode: string;
  readonly ticketRef: string | null;
  readonly workType: 'feature' | 'bug' | 'maintenance' | 'exploration';
  readonly workScale: 'xs' | 's' | 'm' | 'l' | 'xl';
  readonly entryChannel: 'ticket' | 'workbench' | 'cli' | 'mcp' | 'chat' | 'open_api' | 'proactive' | 'scheduled';
  readonly outcome: 'completed' | 'needs_human' | 'in_progress' | 'failed';
  readonly humanTakeover: boolean;
  readonly specConfirmed: boolean;
  readonly executionCompleted: boolean;
  readonly accepted: boolean;
  readonly prMerged: boolean;
  readonly teamApiCostUsd: number;
  readonly personalSubscriptionCalls: number;
  readonly occurredAt: string;
}

export const XINGHE_M5_USAGE_SOURCE_RECORDS: readonly XingheM5UsageSourceRecord[] = [
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay0,
    workId: xingheId('wrk', '0000000000002001'),
    workKey: 'SF-2001',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/billing-service',
    triggerMemberId: XINGHE_MEMBER_IDS.luMingchuan,
    triggerRoleCode: 'member',
    ticketRef: 'JIRA-2001',
    workType: 'feature',
    workScale: 'm',
    entryChannel: 'ticket',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 2.0,
    personalSubscriptionCalls: 2,
    occurredAt: '2026-11-05T09:00:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay0,
    workId: xingheId('wrk', '0000000000002002'),
    workKey: 'SF-2002',
    teamId: XINGHE_TEAM_IDS.security,
    projectId: XINGHE_USAGE_PROJECT_IDS.platformSec,
    repository: 'xinghe/audit-portal',
    triggerMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    triggerRoleCode: 'team_lead',
    ticketRef: 'JIRA-2002',
    workType: 'maintenance',
    workScale: 's',
    entryChannel: 'workbench',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 1.5,
    personalSubscriptionCalls: 3,
    occurredAt: '2026-11-05T10:30:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay0,
    workId: xingheId('wrk', '0000000000002003'),
    workKey: 'SF-2003',
    teamId: XINGHE_TEAM_IDS.infra,
    projectId: XINGHE_USAGE_PROJECT_IDS.platformSec,
    repository: 'xinghe/deploy-charts',
    triggerMemberId: XINGHE_MEMBER_IDS.hanYutong,
    triggerRoleCode: 'member',
    ticketRef: 'JIRA-2003',
    workType: 'bug',
    workScale: 's',
    entryChannel: 'cli',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 1.0,
    personalSubscriptionCalls: 1,
    occurredAt: '2026-11-05T14:00:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay7,
    workId: xingheId('wrk', '0000000000002004'),
    workKey: 'SF-2004',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/order-core',
    triggerMemberId: XINGHE_MEMBER_IDS.guXingchen,
    triggerRoleCode: 'member',
    ticketRef: 'GH-301',
    workType: 'bug',
    workScale: 'm',
    entryChannel: 'chat',
    outcome: 'completed',
    humanTakeover: true,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 2.5,
    personalSubscriptionCalls: 4,
    occurredAt: '2026-11-12T08:00:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay7,
    workId: xingheId('wrk', '0000000000002005'),
    workKey: 'SF-2005',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/billing-service',
    triggerMemberId: XINGHE_MEMBER_IDS.luMingchuan,
    triggerRoleCode: 'member',
    ticketRef: 'JIRA-2005',
    workType: 'feature',
    workScale: 's',
    entryChannel: 'mcp',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 1.2,
    personalSubscriptionCalls: 0,
    occurredAt: '2026-11-12T15:00:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay31,
    workId: xingheId('wrk', '0000000000002006'),
    workKey: 'SF-2006',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/billing-service',
    triggerMemberId: XINGHE_MEMBER_IDS.luMingchuan,
    triggerRoleCode: 'member',
    ticketRef: 'JIRA-2006',
    workType: 'exploration',
    workScale: 's',
    entryChannel: 'open_api',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: false,
    teamApiCostUsd: 0.8,
    personalSubscriptionCalls: 3,
    occurredAt: '2026-12-06T09:15:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.cohortDay31,
    workId: xingheId('wrk', '0000000000002007'),
    workKey: 'SF-2007',
    teamId: XINGHE_TEAM_IDS.security,
    projectId: XINGHE_USAGE_PROJECT_IDS.platformSec,
    repository: 'xinghe/audit-portal',
    triggerMemberId: XINGHE_MEMBER_IDS.xuZhiwei,
    triggerRoleCode: 'team_lead',
    ticketRef: 'JIRA-2007',
    workType: 'maintenance',
    workScale: 'm',
    entryChannel: 'scheduled',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 1.6,
    personalSubscriptionCalls: 2,
    occurredAt: '2026-12-06T11:30:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.recentDay1,
    workId: xingheId('wrk', '0000000000002008'),
    workKey: 'SF-2008',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/order-core',
    triggerMemberId: XINGHE_MEMBER_IDS.zhouJingxing,
    triggerRoleCode: 'team_lead',
    ticketRef: 'JIRA-2008',
    workType: 'feature',
    workScale: 'l',
    entryChannel: 'proactive',
    outcome: 'completed',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: true,
    prMerged: true,
    teamApiCostUsd: 3.4,
    personalSubscriptionCalls: 5,
    occurredAt: '2026-12-10T10:00:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.recentDay1,
    workId: xingheId('wrk', '0000000000002009'),
    workKey: 'SF-2009',
    teamId: XINGHE_TEAM_IDS.product,
    projectId: XINGHE_USAGE_PROJECT_IDS.billingCore,
    repository: 'xinghe/order-core',
    triggerMemberId: XINGHE_MEMBER_IDS.guXingchen,
    triggerRoleCode: 'member',
    ticketRef: 'JIRA-2009',
    workType: 'bug',
    workScale: 's',
    entryChannel: 'ticket',
    outcome: 'needs_human',
    humanTakeover: false,
    specConfirmed: true,
    executionCompleted: true,
    accepted: false,
    prMerged: false,
    teamApiCostUsd: 0.5,
    personalSubscriptionCalls: 1,
    occurredAt: '2026-12-10T16:00:00.000Z',
  },
  {
    metricDate: XINGHE_M5_USAGE_DATES.asOfDate,
    workId: xingheId('wrk', '0000000000002010'),
    workKey: 'SF-2010',
    teamId: XINGHE_TEAM_IDS.infra,
    projectId: XINGHE_USAGE_PROJECT_IDS.platformSec,
    repository: 'xinghe/deploy-charts',
    triggerMemberId: XINGHE_MEMBER_IDS.chenMingyuan,
    triggerRoleCode: 'org_admin',
    ticketRef: null,
    workType: 'maintenance',
    workScale: 'xs',
    entryChannel: 'workbench',
    outcome: 'in_progress',
    humanTakeover: false,
    specConfirmed: false,
    executionCompleted: false,
    accepted: false,
    prMerged: false,
    teamApiCostUsd: 0,
    personalSubscriptionCalls: 0,
    occurredAt: '2026-12-11T09:00:00.000Z',
  },
];

/** Exact expected M5 habit/retention/funnel/attribution metrics for the Xinghe Tech M5 dataset (TC-INS-003). */
export const XINGHE_M5_EXPECTED_INSIGHT_METRICS = {
  orgWide: {
    activeMemberCount: 6,
    entryDistribution: {
      ticket: 2,
      workbench: 2,
      cli: 1,
      mcp: 1,
      chat: 1,
      open_api: 1,
      proactive: 1,
      scheduled: 1,
    },
    workTypeDistribution: {
      feature: 3,
      bug: 3,
      maintenance: 3,
      exploration: 1,
    },
    retention: {
      day7: { eligibleMemberCount: 4, retainedMemberCount: 3, retentionRate: 0.75 },
      day30: { eligibleMemberCount: 3, retainedMemberCount: 2, retentionRate: 0.6667 },
    },
    funnel: {
      receivedCount: 10,
      specConfirmedCount: 9,
      executionCompletedCount: 9,
      acceptedCount: 8,
      mergedCount: 7,
      specConfirmRate: 0.9,
      executionCompleteRate: 1,
      acceptanceRate: 0.8889,
      mergeRate: 0.875,
      overallConversionRate: 0.7,
    },
    completedWorkCount: 8,
    mergedPrCount: 7,
    estimatedSavedHours: 23.5,
    totalTeamApiCostUsd: 14.5,
    personalSubscriptionCalls: 21,
    personalSubscriptionCostUsd: null,
  },
  productTeamOnly: {
    activeMemberCount: 3,
    receivedWorkCount: 6,
    completedWorkCount: 5,
    mergedPrCount: 4,
    estimatedSavedHours: 19,
    totalTeamApiCostUsd: 10.4,
    personalSubscriptionCalls: 15,
    personalSubscriptionCostUsd: null,
  },
  memberLuMingchuan: {
    receivedWorkCount: 3,
    completedWorkCount: 3,
    mergedPrCount: 2,
    estimatedSavedHours: 8,
    teamApiCostUsd: 4.0,
    personalSubscriptionCalls: 5,
    personalSubscriptionCostUsd: null,
  },
} as const;
