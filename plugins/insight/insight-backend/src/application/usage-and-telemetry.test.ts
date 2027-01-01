// Unit tests for customer-side usage insights (C13) and 3-level product telemetry (C14) (SF-8 T007, D-7, R-insight-003, R-insight-004, TC-INS-001, TC-INS-002).
import type { AuditRecord, AuditService, EventMeta, EventsService } from '@fasrun/backend-plugin-api';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  classifyDeploymentSizeBucket,
  classifyGroupSizeBucket,
  computePercentile,
  PRODUCT_TELEMETRY_ENDPOINT,
  type HoursBaselineEntry,
  type HoursBaselineRecord,
  type ProductEventInput,
  type ProductEventRecord,
  type TelemetryConfigRecord,
  type TelemetryLevel1Payload,
  type TelemetryLevel2Payload,
  type TelemetryReportRecord,
  type UsageDailyRollupRecord,
} from '@fasrun/plugin-insight-common';
import type { InsightQueryService, UsageInsightScopeContext } from '@fasrun/plugin-insight-node';
import {
  XINGHE_EXPECTED_USAGE_METRICS,
  XINGHE_MEMBER_IDS,
  XINGHE_ORG_ID,
  XINGHE_TEAM_IDS,
  XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  XINGHE_USAGE_DATES,
  XINGHE_USAGE_SOURCE_RECORDS,
  XINGHE_WORK_IDS,
} from '@fasrun/test-utils';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { ProductTelemetryRepository } from '../infrastructure/product-telemetry-repository.js';
import type { UpsertDailyRollupInput, UsageInsightRepository } from '../infrastructure/usage-repository.js';
import { registerInsightRoutes } from './insight-routes.js';
import {
  attachProductEventSubscriber,
  createDefaultFetchTransport,
  createProductTelemetryService,
  pseudonymizeIdentifier,
  type TelemetryTransportRequest,
} from './product-telemetry-service.js';
import { createUsageInsightService } from './usage-insight-service.js';

function createFakeAudit(): AuditService & { readonly records: AuditRecord[] } {
  const records: AuditRecord[] = [];
  return {
    records,
    record(context, action: string, details?: Record<string, unknown>): Promise<void> {
      const rec: AuditRecord = {
        id: newId('aud'),
        orgId: context.orgId,
        seq: records.length + 1,
        actorId: context.actorId,
        action,
        requestId: context.requestId ?? 'req_test',
        details: details ?? {},
        createdAt: new Date().toISOString(),
        createdBy: context.actorId,
        prevHash: '',
        eventHash: 'h',
      };
      records.push(rec);
      return Promise.resolve();
    },
    list(orgId: string) {
      return Promise.resolve(records.filter((r) => r.orgId === orgId));
    },
  };
}

function createInMemoryUsageRepo(): UsageInsightRepository {
  const baselines = new Map<string, HoursBaselineRecord>();
  const rollups = new Map<string, UsageDailyRollupRecord>();

  return {
    listHoursBaselines(orgId) {
      return Promise.resolve([...baselines.values()].filter((b) => b.orgId === orgId));
    },
    upsertHoursBaselines(orgId, entries: readonly HoursBaselineEntry[]) {
      const nowIso = new Date().toISOString();
      for (const e of entries) {
        const key = `${orgId}::${e.workType}::${e.workScale}`;
        const existing = baselines.get(key);
        baselines.set(key, {
          id: existing?.id ?? newId('hbl'),
          orgId,
          workType: e.workType,
          workScale: e.workScale,
          baselineHours: e.baselineHours,
          isCustom: true,
          updatedAt: nowIso,
        });
      }
      return Promise.resolve([...baselines.values()].filter((b) => b.orgId === orgId));
    },
    upsertDailyRollup(input: UpsertDailyRollupInput) {
      const key = `${input.orgId}::${input.teamId}::${input.projectId}::${input.metricDate}`;
      const existing = rollups.get(key);
      const nowIso = new Date().toISOString();
      const rec: UsageDailyRollupRecord = {
        id: existing?.id ?? newId('udr'),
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
        estimatedSavedHours: input.estimatedSavedHours,
        teamApiCostUsd: input.teamApiCostUsd,
        personalSubscriptionCalls: input.personalSubscriptionCalls,
        activeMemberCount: input.activeMemberCount,
        activeMemberIds: [...input.activeMemberIds],
        entryChannelCounts: { ...input.entryChannelCounts },
        workTypeCounts: { ...input.workTypeCounts },
        gateResponseSamples: [...input.gateResponseSamples],
        attributionEntries: [...input.attributionEntries],
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
        createdBy: input.createdBy,
        version: (existing?.version ?? 0) + 1,
      };
      rollups.set(key, rec);
      return Promise.resolve(rec);
    },
    listDailyRollups(filter) {
      return Promise.resolve(
        [...rollups.values()].filter((r) => {
          if (r.orgId !== filter.orgId) return false;
          if (filter.fromDate && r.metricDate < filter.fromDate) return false;
          if (filter.toDate && r.metricDate > filter.toDate) return false;
          if (filter.projectId && r.projectId !== filter.projectId) return false;
          if (filter.teamIds && !filter.teamIds.includes(r.teamId)) return false;
          return true;
        }),
      );
    },
  };
}

function createInMemoryTelemetryRepo(): ProductTelemetryRepository {
  const events: ProductEventRecord[] = [];
  let config: TelemetryConfigRecord | undefined;
  const reports: TelemetryReportRecord[] = [];

  return {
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
      return Promise.resolve(
        events
          .filter((e) => {
            if (e.orgId !== filter.orgId) return false;
            if (filter.fromIso && e.occurredAt < filter.fromIso) return false;
            if (filter.toIso && e.occurredAt > filter.toIso) return false;
            return true;
          })
          .slice(0, filter.limit ?? 1000),
      );
    },
    getTelemetryConfig() {
      return Promise.resolve(config);
    },
    upsertTelemetryConfig(input) {
      const nowIso = (input.now ?? new Date()).toISOString();
      config = {
        id: config?.id ?? newId('tlc'),
        level: input.level,
        endpoint: PRODUCT_TELEMETRY_ENDPOINT,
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
        endpoint: PRODUCT_TELEMETRY_ENDPOINT,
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
      reports.unshift(rec);
      return Promise.resolve(rec);
    },
    listTelemetryReports(limit = 50) {
      return Promise.resolve(reports.slice(0, limit));
    },
  };
}

describe('TC-INS-001 customer-side usage insights (R-insight-003.S1)', () => {
  it('computes exact Xinghe metrics, enforces org/team/platform_admin scopes, custom baselines, and audited CSV export', async () => {
    const repo = createInMemoryUsageRepo();
    const audit = createFakeAudit();
    const fixedNow = new Date('2026-12-12T10:00:00.000Z');
    const service = createUsageInsightService({ repository: repo, audit, clock: () => fixedNow });

    // Run daily rollups for Day 1 and Day 2 of Xinghe dataset.
    const day1Records = XINGHE_USAGE_SOURCE_RECORDS.filter((r) => r.metricDate === XINGHE_USAGE_DATES.day1);
    const day2Records = XINGHE_USAGE_SOURCE_RECORDS.filter((r) => r.metricDate === XINGHE_USAGE_DATES.day2);
    await service.runDailyRollup({
      orgId: XINGHE_ORG_ID,
      metricDate: XINGHE_USAGE_DATES.day1,
      records: day1Records,
      actorId: 'system:rollup',
    });
    await service.runDailyRollup({
      orgId: XINGHE_ORG_ID,
      metricDate: XINGHE_USAGE_DATES.day2,
      records: day2Records,
      actorId: 'system:rollup',
    });

    // Org admin sees exact full-organization metrics.
    const orgReport = await service.queryUsageInsight({
      orgId: XINGHE_ORG_ID,
      query: { fromDate: XINGHE_USAGE_DATES.day1, toDate: XINGHE_USAGE_DATES.day2 },
      scope: { mode: 'organization', isOrgAdmin: true },
    });

    const exp = XINGHE_EXPECTED_USAGE_METRICS.orgWide;
    expect(orgReport.value.completedWorkCount).toBe(exp.completedWorkCount);
    expect(orgReport.value.estimatedSavedHours).toBe(exp.estimatedSavedHours);
    expect(orgReport.value.estimatedSavedHoursFormula).toContain('工作类型 × 规模');
    expect(orgReport.value.attribution.byTeam.length).toBeGreaterThanOrEqual(3);
    expect(orgReport.value.attribution.byTicket.some((t) => t.key === 'JIRA-1048')).toBe(true);

    expect(orgReport.reliance.totalClosedWorkCount).toBe(exp.totalClosedWorkCount);
    expect(orgReport.reliance.systemCompletedCount).toBe(exp.systemCompletedCount);
    expect(orgReport.reliance.systemCompletionRate).toBe(exp.systemCompletionRate);
    expect(orgReport.reliance.noManualInterventionRate).toBe(exp.noManualInterventionRate);
    expect(orgReport.reliance.systemCompletionRate).not.toBe(orgReport.reliance.noManualInterventionRate);
    expect(orgReport.reliance.humanTakeoverCount).toBe(exp.humanTakeoverCount);
    expect(orgReport.reliance.humanTakeoverRate).toBe(exp.humanTakeoverRate);
    expect(orgReport.reliance.specPostConfirmModificationRate).toBe(exp.specPostConfirmModificationRate);

    const specReviewStat = orgReport.reliance.gateResponseLatency.find(
      (g) => g.roleCode === 'team_lead' && g.gateKind === 'spec_review',
    );
    expect(specReviewStat).toBeDefined();
    expect(specReviewStat?.medianMs).toBe(exp.teamLeadSpecReviewMedianMs);
    expect(specReviewStat?.p90Ms).toBe(exp.teamLeadSpecReviewP90Ms);

    expect(orgReport.adoption.activeMemberCount).toBe(exp.activeMemberCount);
    expect(orgReport.adoption.entryChannelDistribution['jira']).toBe(1);
    expect(orgReport.adoption.workTypeDistribution['maintenance']).toBe(2);

    expect(orgReport.costAndOutcome.mergedPrCount).toBe(exp.mergedPrCount);
    expect(orgReport.costAndOutcome.totalTeamApiCostUsd).toBe(exp.totalTeamApiCostUsd);
    expect(orgReport.costAndOutcome.costPerCompletedWorkUsd).toBe(exp.costPerCompletedWorkUsd);
    expect(orgReport.costAndOutcome.costPerMergedPrUsd).toBe(exp.costPerMergedPrUsd);
    expect(orgReport.costAndOutcome.personalSubscriptionCalls).toBe(exp.personalSubscriptionCalls);
    expect(orgReport.costAndOutcome.personalSubscriptionCostUsd).toBeNull();
    expect(orgReport.costAndOutcome.personalSubscriptionValuationNote).toContain('绝不折算');

    // Team lead sees ONLY their authorized team and is blocked from querying another team.
    const teamReport = await service.queryUsageInsight({
      orgId: XINGHE_ORG_ID,
      scope: { mode: 'team', allowedTeamIds: [XINGHE_TEAM_IDS.product], isOrgAdmin: false },
    });
    expect(teamReport.value.completedWorkCount).toBe(XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.completedWorkCount);
    expect(teamReport.value.estimatedSavedHours).toBe(
      XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.estimatedSavedHours,
    );
    expect(teamReport.costAndOutcome.totalTeamApiCostUsd).toBe(
      XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.totalTeamApiCostUsd,
    );
    expect(teamReport.costAndOutcome.personalSubscriptionCalls).toBe(
      XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.personalSubscriptionCalls,
    );

    await expect(
      service.queryUsageInsight({
        orgId: XINGHE_ORG_ID,
        query: { teamId: XINGHE_TEAM_IDS.security },
        scope: { mode: 'team', allowedTeamIds: [XINGHE_TEAM_IDS.product], isOrgAdmin: false },
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.usage_team_scope_forbidden' } });

    // Pure platform admin is strictly forbidden (403).
    await expect(
      service.queryUsageInsight({
        orgId: XINGHE_ORG_ID,
        scope: { mode: 'forbidden', isOrgAdmin: false, isPurePlatformAdmin: true },
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.usage_platform_admin_forbidden' } });

    // CSV export succeeds and records an audit event.
    const exported = await service.exportUsageInsightCsv({
      orgId: XINGHE_ORG_ID,
      scope: { mode: 'organization', isOrgAdmin: true },
      actorId: XINGHE_MEMBER_IDS.chenMingyuan,
      requestId: 'req_export_1',
    });
    expect(exported.rowCount).toBeGreaterThan(0);
    expect(exported.csv).toContain('personal_subscription_cost_usd');
    expect(exported.csv).toContain(',N/A');
    expect(audit.records.some((r) => r.action === 'insight.usage.exported' && r.id === exported.auditEventId)).toBe(
      true,
    );

    // Custom baseline override updates saved-hours calculation and writes audit.
    const updatedBaselines = await service.upsertHoursBaselines({
      orgId: XINGHE_ORG_ID,
      payload: { entries: [{ workType: 'feature', workScale: 'm', baselineHours: 10 }] },
      actorId: XINGHE_MEMBER_IDS.chenMingyuan,
      requestId: 'req_base_1',
    });
    expect(updatedBaselines.find((b) => b.workType === 'feature' && b.workScale === 'm')?.baselineHours).toBe(10);
    await service.runDailyRollup({
      orgId: XINGHE_ORG_ID,
      metricDate: XINGHE_USAGE_DATES.day1,
      records: day1Records,
      actorId: 'system:rollup',
    });
    const refreshed = await service.queryUsageInsight({
      orgId: XINGHE_ORG_ID,
      scope: { mode: 'organization', isOrgAdmin: true },
    });
    expect(refreshed.value.estimatedSavedHours).toBe(19); // +6 hours from 4 -> 10 on SF-1048

    // Validation errors on invalid metricDate / query / baseline.
    await expect(
      service.runDailyRollup({ orgId: XINGHE_ORG_ID, metricDate: '2026/12/10', records: [], actorId: 'system' }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.invalid_metric_date' } });
    await expect(
      service.queryUsageInsight({
        orgId: XINGHE_ORG_ID,
        query: { fromDate: 'not-a-date' },
        scope: { mode: 'organization', isOrgAdmin: true },
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.usage_query_invalid' } });
    await expect(
      service.upsertHoursBaselines({
        orgId: XINGHE_ORG_ID,
        payload: { entries: [{ workType: 'feature', workScale: 'm', baselineHours: -5 }] },
        actorId: XINGHE_MEMBER_IDS.chenMingyuan,
        requestId: 'req_bad',
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.hours_baseline_invalid' } });

    // Edge cases for percentile & bucket helpers.
    expect(computePercentile([], 50)).toBe(0);
    expect(computePercentile([10, 20, 30], 50)).toBe(20);
    expect(classifyDeploymentSizeBucket(5)).toBe('1-10');
    expect(classifyDeploymentSizeBucket(30)).toBe('11-50');
    expect(classifyDeploymentSizeBucket(120)).toBe('51-200');
    expect(classifyDeploymentSizeBucket(500)).toBe('201+');
    expect(classifyGroupSizeBucket(6)).toBe('5-10');
    expect(classifyGroupSizeBucket(15)).toBe('11-25');
    expect(classifyGroupSizeBucket(40)).toBe('26-50');
    expect(classifyGroupSizeBucket(80)).toBe('51+');
  });
});

describe('TC-INS-002 product event whitelist & 3-level product telemetry (R-insight-004.S1)', () => {
  it('rejects free text in product_event, enforces level 0/1/2 rules, HMAC pseudonymization, and drops unreachable without backlog', async () => {
    const repo = createInMemoryTelemetryRepo();
    const audit = createFakeAudit();
    const outboundCalls: TelemetryTransportRequest[] = [];
    let transportMode: 'ok' | 'http_fail' | 'throw' = 'ok';
    const fixedNow = new Date('2026-12-12T12:00:00.000Z');
    const deploymentSecret = 'deployment-private-hmac-secret-0123456789abcdef';

    const service = createProductTelemetryService({
      repository: repo,
      audit,
      hmacSecret: deploymentSecret,
      listActiveOrgIds: () => Promise.resolve([XINGHE_ORG_ID]),
      resolveGroupSnapshots: () => Promise.resolve([...XINGHE_TELEMETRY_GROUP_SNAPSHOTS]),
      clock: () => fixedNow,
      transport: (req) => {
        outboundCalls.push(req);
        if (transportMode === 'throw') return Promise.reject(new Error('ECONNREFUSED'));
        if (transportMode === 'http_fail')
          return Promise.resolve({ ok: false, statusCode: 503, errorCode: 'http_503' });
        return Promise.resolve({ ok: true, statusCode: 202 });
      },
    });

    // 1. Free-text / ticket body / unknown fields are strictly rejected by Zod whitelist.
    await expect(
      service.recordProductEvent(
        {
          orgId: XINGHE_ORG_ID,
          eventName: 'work.completed',
          channel: 'jira',
          ticketBody: '敏感工单正文内容绝对不允许写入',
        },
        XINGHE_MEMBER_IDS.luMingchuan,
      ),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.product_event_text_forbidden' } });

    // Safe write catches rejection without disrupting control flow.
    const safeErrors: unknown[] = [];
    const safeService = createProductTelemetryService({
      repository: repo,
      audit,
      onSafeWriteError: (e) => safeErrors.push(e),
    });
    const safeResult = await safeService.recordProductEventSafe({ orgId: XINGHE_ORG_ID, prompt: 'raw prompt' }, 'sys');
    expect(safeResult).toBeNull();
    expect(safeErrors).toHaveLength(1);

    // Valid whitelisted event persists cleanly.
    const recorded = await service.recordProductEvent(
      {
        orgId: XINGHE_ORG_ID,
        eventName: 'work.completed',
        actorId: XINGHE_MEMBER_IDS.luMingchuan,
        teamId: XINGHE_TEAM_IDS.product,
        workId: XINGHE_WORK_IDS.sf1048,
        channel: 'jira',
        workType: 'feature',
        workScale: 'm',
        roleCode: 'member',
        resultCode: 'ok',
        durationMs: 420_000,
        tokenCount: 28_400,
        occurredAt: '2026-12-11T09:00:00.000Z',
      },
      XINGHE_MEMBER_IDS.luMingchuan,
    );
    expect(recorded.id).toMatch(/^pev_/);
    expect((await service.listProductEvents({ orgId: XINGHE_ORG_ID })).length).toBe(1);

    // Event-bus subscriber writes valid events and silently swallows invalid ones without throwing.
    const handlers = new Map<string, Array<(payload: unknown, meta?: EventMeta) => Promise<void>>>();
    const fakeEvents: EventsService = {
      subscribe(topic, handler) {
        const list = handlers.get(topic) ?? [];
        list.push(handler);
        handlers.set(topic, list);
      },
      async publish(topic, payload, opts) {
        for (const h of handlers.get(topic) ?? []) {
          await h(payload, {
            eventId: opts?.eventId ?? newId('evt'),
            topic,
            ...(opts?.orgId ? { orgId: opts.orgId } : {}),
            publishedAt: fixedNow.toISOString(),
          });
        }
      },
    };
    attachProductEventSubscriber(fakeEvents, service);
    await fakeEvents.publish('work.completed', {
      orgId: XINGHE_ORG_ID,
      actorId: XINGHE_MEMBER_IDS.xuZhiwei,
      channel: 'workbench',
    });
    expect((await service.listProductEvents({ orgId: XINGHE_ORG_ID })).length).toBe(2);

    // 2. Default Level 0: read-only endpoint, ZERO outbound HTTP requests.
    const initialConfig = await service.getTelemetryConfig();
    expect(initialConfig.level).toBe(0);
    expect(initialConfig.endpoint).toBe(PRODUCT_TELEMETRY_ENDPOINT);
    expect(initialConfig.endpointReadOnly).toBe(true);

    const lvl0Preview = await service.previewTelemetryReport({ actorId: 'mem_platform_admin' });
    expect(lvl0Preview.status).toBe('skipped_disabled');
    expect(lvl0Preview.payload).toBeNull();

    const lvl0Send = await service.sendTelemetryReport({ actorId: 'mem_platform_admin', requestId: 'req_lvl0' });
    expect(lvl0Send.status).toBe('skipped_disabled');
    expect(outboundCalls).toHaveLength(0);

    // Endpoint is strictly read-only.
    await expect(
      service.updateTelemetryConfig({
        payload: { level: 1, endpoint: 'https://evil.example.com' },
        actorId: 'mem_platform_admin',
        requestId: 'req_ro',
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.telemetry_endpoint_readonly' } });

    // 3. Level 1: suppresses < 5 member group, keeps >= 5 group, no text fields, previewable.
    const lvl1Cfg = await service.updateTelemetryConfig({
      payload: { level: 1 },
      actorId: 'mem_platform_admin',
      requestId: 'req_cfg1',
    });
    expect(lvl1Cfg.level).toBe(1);
    expect(
      audit.records.some((r) => r.orgId === PLATFORM_ORG_ID && r.action === 'insight.telemetry.config_updated'),
    ).toBe(true);

    const lvl1Preview = await service.previewTelemetryReport({ actorId: 'mem_platform_admin' });
    expect(lvl1Preview.status).toBe('preview');
    expect(lvl1Preview.suppressedGroupCount).toBe(1);
    const lvl1Payload = lvl1Preview.payload as TelemetryLevel1Payload;
    expect(lvl1Payload.level).toBe(1);
    expect(lvl1Payload.includedGroupCount).toBe(1);
    expect(lvl1Payload.groups).toHaveLength(1);
    expect(lvl1Payload.groups[0]?.memberCount).toBe(6);
    expect(JSON.stringify(lvl1Payload)).not.toContain(XINGHE_ORG_ID);
    expect(JSON.stringify(lvl1Payload)).not.toContain('星河');

    const lvl1Sent = await service.sendTelemetryReport({ actorId: 'mem_platform_admin', requestId: 'req_send1' });
    expect(lvl1Sent.status).toBe('sent');
    expect(outboundCalls).toHaveLength(1);
    expect(audit.records.some((r) => r.action === 'insight.telemetry.report_sent')).toBe(true);

    // 4. Level 2: rejected without data agreement; succeeds after registering agreement with HMAC pseudonymization.
    await expect(
      service.updateTelemetryConfig({
        payload: { level: 2 },
        actorId: 'mem_platform_admin',
        requestId: 'req_cfg2_fail',
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.telemetry_data_agreement_required' } });

    const lvl2Cfg = await service.updateTelemetryConfig({
      payload: { level: 2, dataAgreementRef: 'DPA-2026-XINGHE-001' },
      actorId: 'mem_platform_admin',
      requestId: 'req_cfg2_ok',
    });
    expect(lvl2Cfg.level).toBe(2);
    expect(lvl2Cfg.dataAgreementRef).toBe('DPA-2026-XINGHE-001');

    const lvl2Preview = await service.previewTelemetryReport({ actorId: 'mem_platform_admin' });
    const lvl2Payload = lvl2Preview.payload as TelemetryLevel2Payload;
    expect(lvl2Payload.level).toBe(2);
    expect(lvl2Payload.eventCount).toBe(2);
    expect(lvl2Payload.pseudonymizationAlgorithm).toBe('HMAC-SHA256');
    const serializedLvl2 = JSON.stringify(lvl2Payload);
    expect(serializedLvl2).not.toContain(XINGHE_ORG_ID);
    expect(serializedLvl2).not.toContain(XINGHE_MEMBER_IDS.luMingchuan);
    expect(serializedLvl2).not.toContain(XINGHE_TEAM_IDS.product);
    expect(lvl2Payload.events[0]?.pseudonymOrgId).toBe(pseudonymizeIdentifier(XINGHE_ORG_ID, 'org', deploymentSecret));
    expect(lvl2Payload.events[0]?.pseudonymOrgId).not.toBe(
      pseudonymizeIdentifier(XINGHE_ORG_ID, 'org', 'different-deployment-secret-value'),
    );

    // 5. Unreachable endpoint: drops current period report without retry backlog and writes platform audit.
    transportMode = 'throw';
    const dropped1 = await service.sendTelemetryReport({ actorId: 'mem_platform_admin', requestId: 'req_drop1' });
    expect(dropped1.status).toBe('dropped_unreachable');
    expect(dropped1.sentAt).toBeNull();
    expect(dropped1.errorCode).toBeTruthy();

    transportMode = 'http_fail';
    const dropped2 = await service.sendTelemetryReport({ actorId: 'mem_platform_admin', requestId: 'req_drop2' });
    expect(dropped2.status).toBe('dropped_unreachable');
    expect(dropped2.errorCode).toBe('http_503');
    expect(audit.records.filter((r) => r.action === 'insight.telemetry.report_dropped')).toHaveLength(2);
    expect((await service.listTelemetryReports(10)).length).toBeGreaterThanOrEqual(5);

    // 6. Fasrun team's own deployment still requires explicit opt-in with a registered agreement.
    const teamDeployRepo = createInMemoryTelemetryRepo();
    const teamDeploySvc = createProductTelemetryService({
      repository: teamDeployRepo,
      audit,
      deploymentMode: 'fasrun_team',
      defaultDataAgreementRef: 'FASRUN-INTERNAL-DOGFOOD-2026',
    });
    const teamCfg = await teamDeploySvc.getTelemetryConfig();
    expect(teamCfg.level).toBe(0);
    expect(teamCfg.deploymentMode).toBe('fasrun_team');

    // 7. Validation & transport edge cases (defaultFetchTransport, invalid requests, explicit timestamps, missing orgId).
    await expect(
      service.updateTelemetryConfig({
        payload: { level: 9 as 0 },
        actorId: 'mem_platform_admin',
        requestId: 'req_bad_lvl',
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.telemetry_config_invalid' } });

    await expect(
      service.previewTelemetryReport({
        request: { periodStart: 'invalid-date' },
        actorId: 'mem_platform_admin',
      }),
    ).rejects.toMatchObject({ details: { errorCode: 'insight.telemetry_request_invalid' } });

    // Explicit signedAt and periodStart/periodEnd.
    const updatedWithSignedAt = await service.updateTelemetryConfig({
      payload: {
        level: 2,
        dataAgreementRef: 'DPA-2026-XINGHE-002',
        dataAgreementSignedAt: '2026-12-01T00:00:00.000Z',
      },
      actorId: 'mem_platform_admin',
      requestId: 'req_signed_at',
    });
    expect(updatedWithSignedAt.dataAgreementSignedAt).toBe('2026-12-01T00:00:00.000Z');
    const keepSignedAt = await service.updateTelemetryConfig({
      payload: { level: 1, dataAgreementSignedAt: null },
      actorId: 'mem_platform_admin',
      requestId: 'req_clear_signed_at',
    });
    expect(keepSignedAt.dataAgreementSignedAt).toBeNull();
    const explicitWindowPreview = await service.previewTelemetryReport({
      request: {
        periodStart: '2026-12-01T00:00:00.000Z',
        periodEnd: '2026-12-12T00:00:00.000Z',
      },
      actorId: 'mem_platform_admin',
    });
    expect(explicitWindowPreview.periodStart).toBe('2026-12-01T00:00:00.000Z');

    // Subscriber ignores payloads without orgId and handles full numeric/enum payloads.
    await fakeEvents.publish('work.completed', { channel: 'cli' });
    await fakeEvents.publish('work.completed', {
      orgId: XINGHE_ORG_ID,
      actorId: XINGHE_MEMBER_IDS.xuZhiwei,
      teamId: XINGHE_TEAM_IDS.security,
      workId: XINGHE_WORK_IDS.sf1049,
      channel: 'cli',
      workType: 'maintenance',
      workScale: 's',
      roleCode: 'member',
      resultCode: 'ok',
      durationMs: 1200,
      tokenCount: 500,
      numericValue: 2,
    });

    // Exercise defaultFetchTransport across 202 ok, 503 http error, AbortError timeout, and network failure.
    const okTransport = createDefaultFetchTransport((() =>
      Promise.resolve({ ok: true, status: 202 })) as unknown as typeof fetch);
    expect(await okTransport({ endpoint: PRODUCT_TELEMETRY_ENDPOINT, level: 1, payload: lvl1Payload })).toEqual({
      ok: true,
      statusCode: 202,
    });
    const failTransport = createDefaultFetchTransport((() =>
      Promise.resolve({ ok: false, status: 503 })) as unknown as typeof fetch);
    expect(await failTransport({ endpoint: PRODUCT_TELEMETRY_ENDPOINT, level: 1, payload: lvl1Payload })).toEqual({
      ok: false,
      statusCode: 503,
      errorCode: 'http_503',
    });
    const abortTransport = createDefaultFetchTransport(() => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    });
    expect(await abortTransport({ endpoint: PRODUCT_TELEMETRY_ENDPOINT, level: 1, payload: lvl1Payload })).toEqual({
      ok: false,
      errorCode: 'timeout',
    });
    const netTransport = createDefaultFetchTransport(() => Promise.reject(new Error('ECONNREFUSED')));
    expect(await netTransport({ endpoint: PRODUCT_TELEMETRY_ENDPOINT, level: 1, payload: lvl1Payload })).toEqual({
      ok: false,
      errorCode: 'network_unreachable',
    });
  });
});

describe('insight HTTP routes for C13 usage insights & C14 product telemetry', () => {
  it('enforces auth, scope, org_admin baseline updates, 422 text rejection, and telemetry endpoints', async () => {
    const usageRepo = createInMemoryUsageRepo();
    const telemetryRepo = createInMemoryTelemetryRepo();
    const audit = createFakeAudit();
    const usageInsightService = createUsageInsightService({ repository: usageRepo, audit });
    const productTelemetryService = createProductTelemetryService({
      repository: telemetryRepo,
      audit,
      resolveGroupSnapshots: () => Promise.resolve([...XINGHE_TELEMETRY_GROUP_SNAPSHOTS]),
      transport: () => Promise.resolve({ ok: false, errorCode: 'endpoint_unreachable' }),
    });

    const stubQuery: InsightQueryService = {
      searchTraces: () => Promise.resolve([]),
      getTraceDetail: () => Promise.resolve(undefined),
      getGateMetrics: () =>
        Promise.resolve({
          metricName: 'fasrun.gate.wait_duration',
          sampleCount: 0,
          avgWaitMs: 0,
          p95WaitMs: 0,
          maxWaitMs: 0,
          samples: [],
        }),
    };

    let allowCost = false;
    let currentScope: UsageInsightScopeContext = { mode: 'organization', isOrgAdmin: true };
    const server = Fastify();
    server.addHook('preHandler', (request, _reply, done) => {
      const roleHeader = request.headers['x-test-principal'];
      if (roleHeader !== 'none') {
        request.fasrunPrincipal = {
          principalId: 'mem_test',
          memberId: XINGHE_MEMBER_IDS.chenMingyuan,
          orgId: request.url.includes('/platform/') ? PLATFORM_ORG_ID : XINGHE_ORG_ID,
          kind: 'member',
          scopes: ['*'],
        };
      }
      done();
    });

    registerInsightRoutes(server, {
      prefix: '/api/insight/v1',
      insightQueryService: stubQuery,
      usageInsightService,
      productTelemetryService,
      canViewCost: () => Promise.resolve(allowCost),
      resolveUsageScope: () => currentScope,
    });

    // Unauthenticated returns 401.
    const r401 = await server.inject({
      method: 'GET',
      url: '/api/insight/v1/usage',
      headers: { 'x-test-principal': 'none' },
    });
    expect(r401.statusCode).toBe(401);

    // Org admin queries usage, baselines, and exports CSV.
    const rUsage = await server.inject({ method: 'GET', url: '/api/insight/v1/usage' });
    expect(rUsage.statusCode).toBe(200);

    const rExport = await server.inject({ method: 'POST', url: '/api/insight/v1/usage/export', payload: {} });
    expect(rExport.statusCode).toBe(200);
    expect(rExport.body).not.toContain('team_api_cost_usd');
    allowCost = true;
    expect((await server.inject({ method: 'POST', url: '/api/insight/v1/usage/export', payload: {} })).body).toContain(
      'team_api_cost_usd',
    );

    const rBaseGet = await server.inject({ method: 'GET', url: '/api/insight/v1/usage/baselines' });
    expect(rBaseGet.statusCode).toBe(200);

    const rBasePut = await server.inject({
      method: 'PUT',
      url: '/api/insight/v1/usage/baselines',
      payload: { entries: [{ workType: 'bug', workScale: 's', baselineHours: 2.5 }] },
    });
    expect(rBasePut.statusCode).toBe(200);

    // Non-org_admin blocked from modifying baselines (403).
    currentScope = { mode: 'team', allowedTeamIds: [XINGHE_TEAM_IDS.product], isOrgAdmin: false };
    const rBaseForbidden = await server.inject({
      method: 'PUT',
      url: '/api/insight/v1/usage/baselines',
      payload: { entries: [{ workType: 'bug', workScale: 's', baselineHours: 2.5 }] },
    });
    expect(rBaseForbidden.statusCode).toBe(403);

    // Pure platform admin blocked from usage & baselines (403).
    currentScope = { mode: 'forbidden', isOrgAdmin: false, isPurePlatformAdmin: true };
    const rPlatformForbidden = await server.inject({ method: 'GET', url: '/api/insight/v1/usage' });
    expect(rPlatformForbidden.statusCode).toBe(403);
    const rBasePlatformForbidden = await server.inject({ method: 'GET', url: '/api/insight/v1/usage/baselines' });
    expect(rBasePlatformForbidden.statusCode).toBe(403);

    // Product event whitelist route rejects free text with 422, accepts valid whitelisted payload with 201.
    const rBadEvent = await server.inject({
      method: 'POST',
      url: '/api/insight/v1/product-events',
      payload: { eventName: 'work.completed', channel: 'workbench', message: 'free text forbidden' },
    });
    expect(rBadEvent.statusCode).toBe(422);
    expect(rBadEvent.json<{ code: string }>().code).toBe('insight.product_event_text_forbidden');

    const rGoodEvent = await server.inject({
      method: 'POST',
      url: '/api/insight/v1/product-events',
      payload: { eventName: 'work.completed', channel: 'workbench', resultCode: 'ok' },
    });
    expect(rGoodEvent.statusCode).toBe(201);

    // Platform telemetry endpoints.
    const rTelGet = await server.inject({ method: 'GET', url: '/api/insight/v1/platform/telemetry' });
    expect(rTelGet.statusCode).toBe(200);
    expect(rTelGet.json<{ level: number }>().level).toBe(0);

    const rTelPut = await server.inject({
      method: 'PUT',
      url: '/api/insight/v1/platform/telemetry',
      payload: { level: 1 },
    });
    expect(rTelPut.statusCode).toBe(200);

    const rTelPreview = await server.inject({
      method: 'POST',
      url: '/api/insight/v1/platform/telemetry/preview',
      payload: {},
    });
    expect(rTelPreview.statusCode).toBe(200);
    expect(rTelPreview.json<{ suppressedGroupCount: number }>().suppressedGroupCount).toBe(1);

    const rTelSend = await server.inject({
      method: 'POST',
      url: '/api/insight/v1/platform/telemetry/send',
      payload: {},
    });
    expect(rTelSend.statusCode).toBe(200);
    expect(rTelSend.json<{ status: string }>().status).toBe('dropped_unreachable');

    const rTelReports = await server.inject({ method: 'GET', url: '/api/insight/v1/platform/telemetry/reports' });
    expect(rTelReports.statusCode).toBe(200);
    expect(rTelReports.json<{ count: number }>().count).toBe(2);

    await server.close();
  });

  it('TC-INS-003 enriches queryUsageInsight with M5 habits, attribution, and feedback when m5Repository is wired', async () => {
    const repo = createInMemoryUsageRepo();
    const audit = createFakeAudit();
    const m5Repo = {
      upsertAttributionDaily: () => Promise.reject(new Error('not used')),
      listAttributionDaily: () =>
        Promise.resolve([
          {
            id: newId('uad'),
            orgId: XINGHE_ORG_ID,
            teamId: 'tem_biz',
            projectId: 'prj_billing',
            repo: 'xinghe/billing-api',
            triggerMemberId: 'mem_alice',
            triggerRoleCode: 'member',
            ticketRef: 'XINGHE-101',
            metricDate: '2026-12-10',
            receivedWorkCount: 2,
            specConfirmedWorkCount: 2,
            executionCompletedWorkCount: 2,
            acceptedWorkCount: 2,
            completedWorkCount: 2,
            systemCompletedWorkCount: 2,
            mergedPrCount: 2,
            estimatedSavedHours: 6,
            teamApiCostUsd: 12.5,
            personalSubscriptionCalls: 3,
            entryChannelCounts: { workbench: 1, ticket: 1 },
            workTypeCounts: { feature: 2 },
            activeMemberIds: ['mem_alice'],
            activityEntries: [],
            createdAt: '2026-12-10T10:00:00.000Z',
            updatedAt: '2026-12-10T10:00:00.000Z',
            createdBy: 'system:rollup',
            version: 1,
          },
        ]),
      upsertWorkFeedback: () => Promise.reject(new Error('not used')),
      listWorkFeedback: () =>
        Promise.resolve([
          {
            id: newId('wfb'),
            orgId: XINGHE_ORG_ID,
            workId: newId('wrk'),
            teamId: 'tem_biz',
            memberId: 'mem_alice',
            rating: 'satisfied' as const,
            comment: 'Great turnaround',
            createdAt: '2026-12-10T12:00:00.000Z',
            updatedAt: '2026-12-10T12:00:00.000Z',
            createdBy: 'mem_alice',
            version: 1,
          },
        ]),
    };

    const service = createUsageInsightService({
      repository: repo,
      m5Repository: m5Repo,
      audit,
      clock: () => new Date('2026-12-12T10:00:00.000Z'),
    });

    await service.runDailyRollup({
      orgId: XINGHE_ORG_ID,
      metricDate: '2026-12-10',
      records: [
        {
          ...XINGHE_USAGE_SOURCE_RECORDS[0]!,
          participantMemberIds: ['mem_reviewer_extra'],
        },
      ],
      actorId: 'system:rollup',
    });

    const filtered = await service.queryUsageInsight({
      orgId: XINGHE_ORG_ID,
      query: { fromDate: '2026-12-01', toDate: '2026-12-12', teamId: 'tem_biz', projectId: 'prj_billing' },
      scope: { mode: 'organization', isOrgAdmin: true, isPurePlatformAdmin: false },
    });
    expect(filtered.habits?.activeMemberCount).toBeGreaterThanOrEqual(1);
    expect(filtered.m5Attribution?.byTeam.length).toBe(1);
    expect(filtered.feedback?.satisfiedCount).toBe(1);

    const unfiltered = await service.queryUsageInsight({
      orgId: XINGHE_ORG_ID,
      query: {},
      scope: { mode: 'organization', isOrgAdmin: true, isPurePlatformAdmin: false },
    });
    expect(unfiltered.feedback?.totalCount).toBe(1);
  });
});
