// Unit tests for SF-9 T007 M5 usage habits, 7/30-day retention, 5-stage funnel, multi-dimensional attribution, lightweight work feedback, and B13-B15 personal APIs (D-7, R-insight-005, TC-INS-003, TC-INS-004).
import type { AuditRecord, AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  computeM5HabitsAndAttribution,
  normalizeM5EntryChannel,
  validateProductEventInput,
  type ProductEventInput,
  type ProductEventRecord,
  type TelemetryConfigRecord,
  type TelemetryReportRecord,
  type UsageAttributionDailyRecord,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-common';
import type {
  InsightQueryService,
  PersonalInsightScopeContext,
  UsageInsightScopeContext,
  WorkFeedbackTargetInfo,
} from '@fasrun/plugin-insight-node';
import {
  XINGHE_M5_EXPECTED_INSIGHT_METRICS,
  XINGHE_M5_USAGE_DATES,
  XINGHE_M5_USAGE_SOURCE_RECORDS,
  XINGHE_MEMBER_IDS,
  XINGHE_ORG_ID,
  XINGHE_TEAM_IDS,
} from '@fasrun/test-utils';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type {
  M5InsightRepository,
  UpsertUsageAttributionDailyInput,
  UpsertWorkFeedbackInput,
} from '../infrastructure/m5-insight-repository.js';
import type { ProductTelemetryRepository } from '../infrastructure/product-telemetry-repository.js';
import type { UsageInsightRepository } from '../infrastructure/usage-repository.js';
import { registerInsightRoutes } from './insight-routes.js';
import { createM5InsightService } from './m5-insight-service.js';
import { createProductTelemetryService } from './product-telemetry-service.js';
import { createUsageInsightService } from './usage-insight-service.js';

function createFakeAudit(): AuditService & { readonly records: AuditRecord[] } {
  const records: AuditRecord[] = [];
  return {
    records,
    record(context, action, details) {
      records.push({
        id: newId('aud'),
        orgId: context.orgId,
        seq: records.length + 1,
        actorId: context.actorId,
        action,
        requestId: context.requestId ?? 'req_unit',
        details: details ?? {},
        createdAt: new Date().toISOString(),
        createdBy: context.actorId,
        prevHash: '',
        eventHash: 'h',
      });
      return Promise.resolve();
    },
    list(orgId) {
      return Promise.resolve(records.filter((r) => r.orgId === orgId));
    },
  };
}

function createInMemoryM5Repo(): M5InsightRepository {
  const attrMap = new Map<string, UsageAttributionDailyRecord>();
  const fbMap = new Map<string, WorkFeedbackRecord>();

  return {
    upsertAttributionDaily(input: UpsertUsageAttributionDailyInput) {
      const key = `${input.orgId}::${input.teamId}::${input.projectId}::${input.repo}::${input.triggerMemberId}::${input.ticketRef ?? ''}::${input.metricDate}`;
      const existing = attrMap.get(key);
      const nowIso = new Date().toISOString();
      const rec: UsageAttributionDailyRecord = {
        id: existing?.id ?? newId('uad'),
        orgId: input.orgId,
        teamId: input.teamId,
        projectId: input.projectId,
        repo: input.repo,
        triggerMemberId: input.triggerMemberId,
        triggerRoleCode: input.triggerRoleCode,
        ticketRef: input.ticketRef,
        metricDate: input.metricDate,
        receivedWorkCount: input.receivedWorkCount,
        specConfirmedWorkCount: input.specConfirmedWorkCount,
        executionCompletedWorkCount: input.executionCompletedWorkCount,
        acceptedWorkCount: input.acceptedWorkCount,
        completedWorkCount: input.completedWorkCount,
        systemCompletedWorkCount: input.systemCompletedWorkCount,
        mergedPrCount: input.mergedPrCount,
        estimatedSavedHours: input.estimatedSavedHours,
        teamApiCostUsd: input.teamApiCostUsd,
        personalSubscriptionCalls: input.personalSubscriptionCalls,
        entryChannelCounts: { ...input.entryChannelCounts },
        workTypeCounts: { ...input.workTypeCounts },
        activeMemberIds: [...input.activeMemberIds],
        activityEntries: [...input.activityEntries],
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
        createdBy: input.createdBy,
        version: (existing?.version ?? 0) + 1,
      };
      attrMap.set(key, rec);
      return Promise.resolve(rec);
    },
    listAttributionDaily(filter) {
      if (filter.teamIds && filter.teamIds.length === 0) return Promise.resolve([]);
      return Promise.resolve(
        [...attrMap.values()].filter((r) => {
          if (r.orgId !== filter.orgId) return false;
          if (filter.fromDate && r.metricDate < filter.fromDate) return false;
          if (filter.toDate && r.metricDate > filter.toDate) return false;
          if (filter.projectId && r.projectId !== filter.projectId) return false;
          if (filter.triggerMemberId && r.triggerMemberId !== filter.triggerMemberId) return false;
          if (filter.teamIds && !filter.teamIds.includes(r.teamId)) return false;
          return true;
        }),
      );
    },
    upsertWorkFeedback(input: UpsertWorkFeedbackInput) {
      const key = `${input.orgId}::${input.workId}::${input.memberId}`;
      const existing = fbMap.get(key);
      const nowIso = (input.now ?? new Date()).toISOString();
      const rec: WorkFeedbackRecord = {
        id: existing?.id ?? newId('wfb'),
        orgId: input.orgId,
        teamId: input.teamId,
        workId: input.workId,
        memberId: input.memberId,
        rating: input.rating,
        comment: input.comment,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
        createdBy: input.actorId,
        version: (existing?.version ?? 0) + 1,
      };
      fbMap.set(key, rec);
      return Promise.resolve(rec);
    },
    listWorkFeedback(filter) {
      if (filter.teamIds && filter.teamIds.length === 0) return Promise.resolve([]);
      return Promise.resolve(
        [...fbMap.values()].filter((r) => {
          if (r.orgId !== filter.orgId) return false;
          if (filter.workId && r.workId !== filter.workId) return false;
          if (filter.memberId && r.memberId !== filter.memberId) return false;
          if (filter.teamIds && !filter.teamIds.includes(r.teamId)) return false;
          if (filter.fromIso && r.createdAt < filter.fromIso) return false;
          if (filter.toIso && r.createdAt > filter.toIso) return false;
          return true;
        }),
      );
    },
  };
}

function createInMemoryTelemetryRepo(): ProductTelemetryRepository & { readonly events: ProductEventRecord[] } {
  const events: ProductEventRecord[] = [];
  let config: TelemetryConfigRecord | undefined;
  const reports: TelemetryReportRecord[] = [];
  return {
    events,
    insertProductEvent(input: ProductEventInput, actorId: string, now = new Date()) {
      const rec: ProductEventRecord = {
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
        numericValue: input.numericValue ?? null,
        occurredAt: input.occurredAt ?? now.toISOString(),
        createdAt: now.toISOString(),
        createdBy: actorId,
      };
      events.push(rec);
      return Promise.resolve(rec);
    },
    listProductEvents(filter) {
      return Promise.resolve(events.filter((e) => e.orgId === filter.orgId));
    },
    getTelemetryConfig() {
      return Promise.resolve(config);
    },
    upsertTelemetryConfig(input) {
      const nowIso = (input.now ?? new Date()).toISOString();
      config = {
        id: config?.id ?? newId('tlc'),
        level: input.level,
        endpoint: 'https://telemetry.fasrun.dev',
        endpointReadOnly: true,
        dataAgreementRef: input.dataAgreementRef,
        dataAgreementSignedAt: input.dataAgreementSignedAt ? input.dataAgreementSignedAt.toISOString() : null,
        hmacKeyRef: input.hmacKeyRef,
        deploymentMode: input.deploymentMode,
        updatedAt: nowIso,
        updatedBy: input.actorId,
        version: (config?.version ?? 0) + 1,
      };
      return Promise.resolve(config);
    },
    insertTelemetryReport(input) {
      const nowIso = (input.now ?? new Date()).toISOString();
      const rec: TelemetryReportRecord = {
        id: newId('tlr'),
        level: input.level,
        periodStart: input.periodStart.toISOString(),
        periodEnd: input.periodEnd.toISOString(),
        status: input.status,
        endpoint: 'https://telemetry.fasrun.dev',
        payload: input.payload,
        suppressedGroupCount: input.suppressedGroupCount,
        eventCount: input.eventCount,
        sentAt: input.sentAt ? input.sentAt.toISOString() : null,
        errorCode: input.errorCode,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: input.actorId,
        version: 1,
      };
      reports.push(rec);
      return Promise.resolve(rec);
    },
    listTelemetryReports() {
      return Promise.resolve(reports);
    },
  };
}

function createEmptyUsageRepo(): UsageInsightRepository {
  return {
    listHoursBaselines: () => Promise.resolve([]),
    upsertHoursBaselines: () => Promise.resolve([]),
    upsertDailyRollup: () => Promise.reject(new Error('not used')),
    listDailyRollups: () => Promise.resolve([]),
  };
}

const dummyQueryService: InsightQueryService = {
  searchTraces: () => Promise.resolve([]),
  getTraceDetail: () => Promise.resolve(undefined),
  getGateMetrics: () =>
    Promise.resolve({
      orgId: XINGHE_ORG_ID,
      metricName: 'fasrun.gate.wait_duration',
      sampleCount: 0,
      minWaitMs: 0,
      maxWaitMs: 0,
      avgWaitMs: 0,
      p95WaitMs: 0,
      samples: [],
    }),
};

describe('SF-9 T007 M5 Usage Habits, Attribution, Feedback & Personal Insights (TC-INS-003, TC-INS-004)', () => {
  it('TC-INS-003 computes exact Xinghe M5 habits, 7/30d retention, 5-stage funnel, 5-dim attribution, and personal B13-B15 scope isolation', async () => {
    expect(normalizeM5EntryChannel('jira')).toBe('ticket');
    expect(normalizeM5EntryChannel('github')).toBe('ticket');
    expect(normalizeM5EntryChannel('feishu')).toBe('chat');
    expect(normalizeM5EntryChannel('api')).toBe('open_api');
    expect(normalizeM5EntryChannel('schedule')).toBe('scheduled');

    const audit = createFakeAudit();
    const m5Repo = createInMemoryM5Repo();
    const telemetryRepo = createInMemoryTelemetryRepo();
    const usageRepo = createEmptyUsageRepo();
    const productTelemetryService = createProductTelemetryService({ repository: telemetryRepo, audit });
    const usageService = createUsageInsightService({ repository: usageRepo, m5Repository: m5Repo, audit });
    const m5Service = createM5InsightService({
      repository: m5Repo,
      usageRepository: usageRepo,
      productTelemetryService,
      audit,
    });

    const persisted = await m5Service.runAttributionDailyRollup({
      orgId: XINGHE_ORG_ID,
      records: XINGHE_M5_USAGE_SOURCE_RECORDS,
      actorId: 'sys',
    });
    expect(persisted).toHaveLength(XINGHE_M5_USAGE_SOURCE_RECORDS.length);

    // Org-wide computation
    const { habits, attribution } = computeM5HabitsAndAttribution({
      rows: persisted,
      asOfDate: XINGHE_M5_USAGE_DATES.asOfDate,
    });
    expect(habits.activeMemberCount).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.activeMemberCount);
    expect(habits.entryDistribution).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.entryDistribution);
    expect(habits.workTypeDistribution).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.workTypeDistribution);
    expect(habits.retention.day7).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.retention.day7);
    expect(habits.retention.day30).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.retention.day30);
    expect(habits.funnel).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.funnel);

    // All 5 attribution dimensions populated and personalSubscriptionCostUsd is ALWAYS null
    expect(attribution.byTeam.length).toBe(3);
    expect(attribution.byProject.length).toBe(2);
    expect(attribution.byRepository.length).toBe(4);
    expect(attribution.byTriggerMember.length).toBe(6);
    expect(attribution.byTicket.length).toBe(9);
    for (const row of [
      ...attribution.byTeam,
      ...attribution.byProject,
      ...attribution.byRepository,
      ...attribution.byTriggerMember,
      ...attribution.byTicket,
    ]) {
      expect(row.personalSubscriptionCostUsd).toBeNull();
    }

    // Usage report includes M5 habits, attribution, and feedback summary
    const orgReport = await usageService.queryUsageInsight({
      orgId: XINGHE_ORG_ID,
      query: { toDate: XINGHE_M5_USAGE_DATES.asOfDate },
      scope: { mode: 'organization', isOrgAdmin: true },
    });
    expect(orgReport.habits?.retention.day7.retentionRate).toBe(0.75);
    expect(orgReport.habits?.retention.day30.retentionRate).toBe(0.6667);
    expect(orgReport.m5Attribution?.byTeam.find((t) => t.key === XINGHE_TEAM_IDS.product)).toMatchObject({
      completedWorkCount: 5,
      mergedPrCount: 4,
      teamApiCostUsd: 10.4,
      personalSubscriptionCalls: 15,
      personalSubscriptionCostUsd: null,
    });

    // B13/B14/B15 for ordinary member Lu Mingchuan (product team only)
    const memberScope: PersonalInsightScopeContext = {
      mode: 'member',
      memberId: XINGHE_MEMBER_IDS.luMingchuan,
      allowedTeamIds: [XINGHE_TEAM_IDS.product],
      isOrgAdmin: false,
    };
    const b13 = await m5Service.getPersonalAnalytics({ orgId: XINGHE_ORG_ID, scope: memberScope });
    expect(b13.personal.completedWorkCount).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.completedWorkCount,
    );
    expect(b13.personal.estimatedSavedHours).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.estimatedSavedHours,
    );
    expect(b13.teamSummary.completedWorkCount).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.completedWorkCount,
    );
    expect(b13.teamSummary.activeMemberCount).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.activeMemberCount,
    );

    const b14 = await m5Service.getPersonalCosts({ orgId: XINGHE_ORG_ID, scope: memberScope });
    expect(b14.personal.teamApiCostUsd).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.teamApiCostUsd);
    expect(b14.personal.personalSubscriptionCalls).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.personalSubscriptionCalls,
    );
    expect(b14.personal.personalSubscriptionCostUsd).toBeNull();
    expect(b14.teamSummary.totalTeamApiCostUsd).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.totalTeamApiCostUsd,
    );
    expect(b14.teamSummary.personalSubscriptionCostUsd).toBeNull();
    expect(b14.dailySeries.every((d) => d.personalSubscriptionCostUsd === null)).toBe(true);

    const b15 = await m5Service.getPersonalActivity({ orgId: XINGHE_ORG_ID, scope: memberScope });
    const page = await m5Service.getPersonalActivity({
      orgId: XINGHE_ORG_ID,
      scope: memberScope,
      query: { offset: 1, limit: 1 },
    });
    expect(page.items).toEqual(b15.items.slice(1, 2));
    expect(page.totalCount).toBe(b15.totalCount);
    await expect(
      m5Service.getPersonalActivity({ orgId: XINGHE_ORG_ID, scope: memberScope, query: { offset: -1 } }),
    ).rejects.toThrow();
    expect(b15.totalCount).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.receivedWorkCount);
    expect(b15.items.every((item) => item.teamId === XINGHE_TEAM_IDS.product)).toBe(true);
    expect(b15.items.filter((item) => item.isPersonal)).toHaveLength(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.receivedWorkCount,
    );

    // Pure platform_admin receives 403 on B13/B14/B15
    const platScope: PersonalInsightScopeContext = {
      mode: 'forbidden',
      memberId: 'usr_01J00000000000000000000099',
      isOrgAdmin: false,
      isPurePlatformAdmin: true,
    };
    await expect(m5Service.getPersonalAnalytics({ orgId: XINGHE_ORG_ID, scope: platScope })).rejects.toThrow(
      /Pure platform administrators/,
    );
    await expect(m5Service.getPersonalCosts({ orgId: XINGHE_ORG_ID, scope: platScope })).rejects.toThrow(
      /Pure platform administrators/,
    );
    await expect(m5Service.getPersonalActivity({ orgId: XINGHE_ORG_ID, scope: platScope })).rejects.toThrow(
      /Pure platform administrators/,
    );
  });

  it('TC-INS-004 enforces feedback eligibility, excludes free-text from product_event, rejects text fields 422, and feeds retrospective context via HTTP routes', async () => {
    const audit = createFakeAudit();
    const m5Repo = createInMemoryM5Repo();
    const telemetryRepo = createInMemoryTelemetryRepo();
    const usageRepo = createEmptyUsageRepo();
    const productTelemetryService = createProductTelemetryService({ repository: telemetryRepo, audit });
    const usageService = createUsageInsightService({ repository: usageRepo, m5Repository: m5Repo, audit });

    const completedWorkId = newId('wrk');
    const runningWorkId = newId('wrk');
    const forbiddenWorkId = newId('wrk');

    const targets = new Map<string, WorkFeedbackTargetInfo>([
      [
        completedWorkId,
        {
          workId: completedWorkId,
          orgId: XINGHE_ORG_ID,
          teamId: XINGHE_TEAM_IDS.product,
          isCompleted: true,
          canView: true,
        },
      ],
      [
        runningWorkId,
        {
          workId: runningWorkId,
          orgId: XINGHE_ORG_ID,
          teamId: XINGHE_TEAM_IDS.product,
          isCompleted: false,
          canView: true,
        },
      ],
      [
        forbiddenWorkId,
        {
          workId: forbiddenWorkId,
          orgId: XINGHE_ORG_ID,
          teamId: XINGHE_TEAM_IDS.security,
          isCompleted: true,
          canView: false,
        },
      ],
    ]);

    const m5Service = createM5InsightService({
      repository: m5Repo,
      usageRepository: usageRepo,
      productTelemetryService,
      audit,
      resolveWorkFeedbackTarget: ({ workId }) => Promise.resolve(targets.get(workId)),
    });

    const app = Fastify();
    let currentScope: UsageInsightScopeContext = {
      mode: 'team',
      allowedTeamIds: [XINGHE_TEAM_IDS.product],
      isOrgAdmin: false,
    };
    let currentPersonalScope: PersonalInsightScopeContext = {
      mode: 'member',
      memberId: XINGHE_MEMBER_IDS.luMingchuan,
      allowedTeamIds: [XINGHE_TEAM_IDS.product],
      isOrgAdmin: false,
    };

    app.addHook('preHandler', (req, _reply, done) => {
      req.fasrunPrincipal = {
        principalId: currentPersonalScope.memberId,
        kind: 'member',
        memberId: currentPersonalScope.memberId,
        orgId: XINGHE_ORG_ID,
        scopes: ['insight.usage_view'],
      };
      done();
    });

    registerInsightRoutes(app, {
      prefix: '/api/insight/v1',
      insightQueryService: dummyQueryService,
      usageInsightService: usageService,
      m5InsightService: m5Service,
      productTelemetryService,
      resolveUsageScope: () => currentScope,
      resolvePersonalScope: () => currentPersonalScope,
    });
    await app.ready();

    try {
      // Non-completed work rejected 422
      const runningRes = await app.inject({
        method: 'POST',
        url: `/api/insight/v1/works/${runningWorkId}/feedback`,
        payload: { rating: 'satisfied', comment: '尚未完成' },
      });
      expect(runningRes.statusCode).toBe(422);
      expect(runningRes.json<{ code: string }>().code).toBe('insight.work_not_completed');

      // Unauthorized team work rejected 403
      const forbiddenRes = await app.inject({
        method: 'POST',
        url: `/api/insight/v1/works/${forbiddenWorkId}/feedback`,
        payload: { rating: 'unsatisfied', comment: '无权查看' },
      });
      expect(forbiddenRes.statusCode).toBe(403);
      expect(forbiddenRes.json<{ code: string }>().code).toBe('insight.work_feedback_forbidden');

      // Completed work accepts satisfied + Chinese comment
      const commentText = '需求澄清精准，自动合并顺畅';
      const okRes = await app.inject({
        method: 'POST',
        url: `/api/insight/v1/works/${completedWorkId}/feedback`,
        payload: { rating: 'satisfied', comment: commentText },
      });
      expect(okRes.statusCode).toBe(201);
      expect(okRes.json<WorkFeedbackRecord>()).toMatchObject({
        workId: completedWorkId,
        rating: 'satisfied',
        comment: commentText,
      });

      // Retrospective feedback context exposes the comment for retrospective summaries
      const retroRes = await app.inject({
        method: 'GET',
        url: `/api/insight/v1/works/${completedWorkId}/feedback`,
      });
      expect(retroRes.statusCode).toBe(200);
      const retroBody = retroRes.json<{
        totalCount: number;
        retrospectiveSummaryText: string;
        items: { comment: string }[];
      }>();
      expect(retroBody.totalCount).toBe(1);
      expect(retroBody.items[0]?.comment).toBe(commentText);
      expect(retroBody.retrospectiveSummaryText).toContain(commentText);

      // product_event recorded ONLY enum rating & typed IDs — NEVER free-text comment!
      expect(telemetryRepo.events).toHaveLength(1);
      const pev = telemetryRepo.events[0]!;
      expect(pev.eventName).toBe('work_feedback_submitted');
      expect(pev.workId).toBe(completedWorkId);
      expect(pev.feedbackRating).toBe('satisfied');
      expect(JSON.stringify(pev)).not.toContain(commentText);

      // Direct write of any free-text field to product_event is rejected with 422
      const badEventRes = await app.inject({
        method: 'POST',
        url: '/api/insight/v1/product-events',
        payload: {
          eventName: 'work_feedback_submitted',
          workId: completedWorkId,
          channel: 'workbench',
          feedbackRating: 'satisfied',
          comment: commentText,
        },
      });
      expect(badEventRes.statusCode).toBe(422);
      expect(badEventRes.json<{ code: string }>().code).toBe('insight.product_event_text_forbidden');
      expect(() =>
        validateProductEventInput({
          orgId: XINGHE_ORG_ID,
          eventName: 'work_feedback_submitted',
          workId: completedWorkId,
          channel: 'workbench',
          feedbackRating: 'satisfied',
          freeText: 'forbidden text',
        }),
      ).toThrow(/strict whitelist/);

      // Pure platform_admin blocked 403 on HTTP routes
      currentScope = { mode: 'forbidden', isOrgAdmin: false, isPurePlatformAdmin: true };
      currentPersonalScope = {
        mode: 'forbidden',
        memberId: 'usr_01J00000000000000000000099',
        isOrgAdmin: false,
        isPurePlatformAdmin: true,
      };
      const platAnalytics = await app.inject({ method: 'GET', url: '/api/insight/v1/me/analytics' });
      expect(platAnalytics.statusCode).toBe(403);
      const platFeedback = await app.inject({
        method: 'POST',
        url: `/api/insight/v1/works/${completedWorkId}/feedback`,
        payload: { rating: 'satisfied' },
      });
      expect(platFeedback.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
