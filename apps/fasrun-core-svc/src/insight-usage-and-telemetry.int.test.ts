import { platformMember } from './platform-fixture.js';
// Real PostgreSQL RLS + CoreHost integration tests for C13 customer usage insights and C14 3-level product telemetry (SF-8 T007, D-7, R-insight-003, R-insight-004, TC-INS-001, TC-INS-002).
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  createDefaultFetchTransport,
  pseudonymizeIdentifier,
  type TelemetryTransportRequest,
} from '@fasrun/plugin-insight-backend';
import {
  PRODUCT_TELEMETRY_ENDPOINT,
  type TelemetryConfigRecord,
  type TelemetryLevel1Payload,
  type TelemetryLevel2Payload,
  type TelemetryReportRecord,
  type UsageInsightCsvExport,
  type UsageInsightReport,
} from '@fasrun/plugin-insight-common';
import {
  createTestDatabase,
  XINGHE_EXPECTED_USAGE_METRICS,
  XINGHE_TEAM_IDS,
  XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  XINGHE_USAGE_DATES,
  XINGHE_USAGE_SOURCE_RECORDS,
  type TestDatabase,
} from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function allocateClosedLocalPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

describe('Customer Usage Insights & 3-Level Product Telemetry with Real PostgreSQL RLS (TC-INS-001, TC-INS-002)', () => {
  it('TC-INS-001 TC-INS-002 verifies Xinghe daily RLS rollups, org/team/platform_admin isolation, audited CSV export, append-only product_event whitelist, and 3-level telemetry rules', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const rbacRepo = createRbacRepository(identityDb);
    const authRecordRepo = createAuthorizationRepository(identityDb);
    const authz = createAuthzService({ repository: rbacRepo, authorizationRepository: authRecordRepo, audit });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-ins-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '天枢科技', slug: 'tianshu-ins-b', createdBy: 'sys' });

    const teamProduct = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '业务研发组',
      slug: 'product-eng',
      createdBy: 'sys',
    });
    const teamSecurity = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '质量与安全组',
      slug: 'quality-security',
      createdBy: 'sys',
    });
    const teamInfra = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '基础设施与运维组',
      slug: 'infra-ops',
      createdBy: 'sys',
    });
    const teamB = await directoryRepo.createTeam({
      orgId: orgB.id,
      name: '天枢核心组',
      slug: 'tianshu-core',
      createdBy: 'sys',
    });

    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '陈明远',
      email: 'chen@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-chen',
      createdBy: 'sys',
    });
    const productLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周景行',
      email: 'zhou@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-zhou',
      createdBy: 'sys',
    });
    const purePlatformAdmin = await platformMember(identityDb);
    const orgBAdmin = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '天枢管理员',
      email: 'admin@tianshu.test',
      source: 'idp',
      externalSubject: 'sub-orgb',
      createdBy: 'sys',
    });

    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamProduct.id,
      memberId: productLead.id,
      createdBy: 'sys',
    });

    await authz.assignRole({
      orgId: orgA.id,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'seed_1',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: productLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamProduct.id,
      actorId: 'sys',
      requestId: 'seed_2',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: 'seed_4',
    });

    const tokenMap: Record<string, { memberId: string; orgId: string }> = {
      'tok-org-admin': { memberId: orgAdmin.id, orgId: orgA.id },
      'tok-product-lead': { memberId: productLead.id, orgId: orgA.id },
      'tok-platform-admin': { memberId: purePlatformAdmin.id, orgId: purePlatformAdmin.orgId },
      'tok-orgb-admin': { memberId: orgBAdmin.id, orgId: orgB.id },
    };

    const auth: AuthService = {
      authenticate(credential) {
        const entry = tokenMap[credential];
        if (!entry) return Promise.reject(new Error('unauthorized'));
        return Promise.resolve({
          principalId: entry.memberId,
          memberId: entry.memberId,
          orgId: entry.orgId,
          kind: 'member' as const,
        });
      },
      async authorize(input) {
        if (input.permission === 'authenticated') return { allowed: true };
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: {
            orgId: input.principal.orgId,
            ...(input.principal.memberId === productLead.id ? { teamId: teamProduct.id } : {}),
          },
          requestId: newId('req'),
        });
        return {
          allowed: decision.allowed,
          ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
          ...(decision.reason ? { reason: decision.reason } : {}),
        };
      },
    };

    // Real closed local 127.0.0.1 port to prove unreachable endpoint drops without backlog (never touches external internet).
    const closedPort = await allocateClosedLocalPort();
    const realLocalFetchTransport = createDefaultFetchTransport();
    const outboundAttempts: TelemetryTransportRequest[] = [];
    const hmacSecret = 'xinghe-deployment-private-hmac-key-2026-abcdef';

    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
        FASRUN_TELEMETRY_HMAC_SECRET: hmacSecret,
        FASRUN_TELEMETRY_DEPLOYMENT_MODE: 'fasrun_team',
        FASRUN_TELEMETRY_LEVEL: '0',
      },
      logger: silent,
      auth,
      listCandidateOrgIds: () => [orgA.id, orgB.id],
      productTelemetryTransport: async (req) => {
        outboundAttempts.push(req);
        // Forward to the closed local 127.0.0.1 socket so real TCP ECONNREFUSED occurs cleanly.
        return realLocalFetchTransport({
          ...req,
          endpoint: `http://127.0.0.1:${closedPort}`,
        });
      },
    });
    hosts.push(host);
    await host.backend.start();

    const server = host.backend.server;
    const api = async (token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) => {
      const res = await server.inject({
        method,
        url: path,
        headers: {
          authorization: `Bearer ${token}`,
        },
        ...(body !== undefined ? { payload: body as Record<string, unknown> } : {}),
      });
      return { status: res.statusCode, json: res.body ? res.json<unknown>() : undefined };
    };

    // Map Xinghe canonical team IDs to the created PG teams for orgA.
    const teamIdRemap = new Map<string, string>([
      [XINGHE_TEAM_IDS.product, teamProduct.id],
      [XINGHE_TEAM_IDS.security, teamSecurity.id],
      [XINGHE_TEAM_IDS.infra, teamInfra.id],
    ]);
    const orgARecords = XINGHE_USAGE_SOURCE_RECORDS.map((r) => ({
      ...r,
      teamId: teamIdRemap.get(r.teamId) ?? teamProduct.id,
    }));

    // Seed daily rollups for orgA (Day 1 + Day 2) and orgB (RLS isolation sentinel).
    await host.usageInsightService.runDailyRollup({
      orgId: orgA.id,
      metricDate: XINGHE_USAGE_DATES.day1,
      records: orgARecords.filter((r) => r.metricDate === XINGHE_USAGE_DATES.day1),
      actorId: 'system:rollup',
    });
    await host.usageInsightService.runDailyRollup({
      orgId: orgA.id,
      metricDate: XINGHE_USAGE_DATES.day2,
      records: orgARecords.filter((r) => r.metricDate === XINGHE_USAGE_DATES.day2),
      actorId: 'system:rollup',
    });
    await host.usageInsightService.runDailyRollup({
      orgId: orgB.id,
      metricDate: XINGHE_USAGE_DATES.day1,
      records: [
        {
          workId: newId('wrk'),
          workKey: 'TS-999',
          teamId: teamB.id,
          projectId: 'proj_tianshu',
          repository: 'tianshu/secret-core',
          triggerMemberId: orgBAdmin.id,
          ticketRef: 'TS-999',
          workType: 'feature',
          workScale: 'xl',
          entryChannel: 'workbench',
          outcome: 'completed',
          humanTakeover: false,
          specConfirmed: true,
          specModifiedAfterConfirm: false,
          prMerged: true,
          teamApiCostUsd: 99.99,
          personalSubscriptionCalls: 50,
          gateResponses: [],
        },
      ],
      actorId: 'system:rollup',
    });

    // --- TC-INS-001: Usage Insights Metrics, Scope Isolation, Platform Admin 403 & Audited CSV Export ---

    // 1. Org admin gets exact Xinghe org-wide metrics with zero orgB leakage.
    const orgUsageRes = await api(
      'tok-org-admin',
      'GET',
      `/api/insight/v1/usage?fromDate=${XINGHE_USAGE_DATES.day1}&toDate=${XINGHE_USAGE_DATES.day2}`,
    );
    expect(orgUsageRes.status, JSON.stringify(orgUsageRes.json)).toBe(200);
    const orgReport = orgUsageRes.json as UsageInsightReport;
    const expOrg = XINGHE_EXPECTED_USAGE_METRICS.orgWide;
    expect(orgReport.value.completedWorkCount).toBe(expOrg.completedWorkCount);
    expect(orgReport.value.estimatedSavedHours).toBe(expOrg.estimatedSavedHours);
    expect(orgReport.reliance.systemCompletionRate).toBe(expOrg.systemCompletionRate);
    expect(orgReport.reliance.noManualInterventionRate).toBe(expOrg.noManualInterventionRate);
    expect(orgReport.reliance.humanTakeoverRate).toBe(expOrg.humanTakeoverRate);
    expect(orgReport.reliance.specPostConfirmModificationRate).toBe(expOrg.specPostConfirmModificationRate);
    const specGate = orgReport.reliance.gateResponseLatency.find(
      (g) => g.roleCode === 'team_lead' && g.gateKind === 'spec_review',
    );
    expect(specGate?.medianMs).toBe(expOrg.teamLeadSpecReviewMedianMs);
    expect(specGate?.p90Ms).toBe(expOrg.teamLeadSpecReviewP90Ms);
    expect(orgReport.costAndOutcome.totalTeamApiCostUsd).toBe(expOrg.totalTeamApiCostUsd);
    expect(orgReport.costAndOutcome.personalSubscriptionCalls).toBe(expOrg.personalSubscriptionCalls);
    expect(orgReport.costAndOutcome.personalSubscriptionCostUsd).toBeNull();
    expect(JSON.stringify(orgReport)).not.toContain('TS-999');

    // 2. Team lead sees ONLY their own team (product) and receives 403 when requesting another team.
    const teamUsageRes = await api('tok-product-lead', 'GET', '/api/insight/v1/usage');
    expect(teamUsageRes.status).toBe(200);
    const teamReport = teamUsageRes.json as UsageInsightReport;
    expect(teamReport.scope.mode).toBe('team');
    expect(teamReport.value.completedWorkCount).toBe(XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.completedWorkCount);
    expect(teamReport.value.estimatedSavedHours).toBe(
      XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.estimatedSavedHours,
    );
    expect(teamReport.costAndOutcome.totalTeamApiCostUsd).toBe(
      XINGHE_EXPECTED_USAGE_METRICS.productTeamOnly.totalTeamApiCostUsd,
    );

    const crossTeamRes = await api('tok-product-lead', 'GET', `/api/insight/v1/usage?teamId=${teamSecurity.id}`);
    expect(crossTeamRes.status).toBe(403);

    // 3. Pure platform admin receives 403 on tenant usage insights.
    const platUsageRes = await api('tok-platform-admin', 'GET', '/api/insight/v1/usage');
    expect(platUsageRes.status).toBe(403);

    // 4. CSV export succeeds and writes an immutable audit event in orgA's audit chain.
    const exportRes = await api('tok-org-admin', 'POST', '/api/insight/v1/usage/export', {
      fromDate: XINGHE_USAGE_DATES.day1,
      toDate: XINGHE_USAGE_DATES.day2,
    });
    expect(exportRes.status).toBe(200);
    const exportBody = exportRes.json as UsageInsightCsvExport;
    expect(exportBody.rowCount).toBeGreaterThan(0);
    expect(exportBody.csv).toContain('personal_subscription_cost_usd');
    const orgAAudits = (await audit.list?.(orgA.id, 100)) ?? [];
    expect(orgAAudits.some((rec) => rec.action === 'insight.usage.exported')).toBe(true);

    // --- TC-INS-002: Product Event Whitelist, Append-Only Trigger, RLS & 3-Level Telemetry ---

    // 1. Free text rejected with 422 insight.product_event_text_forbidden.
    const badEventRes = await api('tok-org-admin', 'POST', '/api/insight/v1/product-events', {
      eventName: 'work.completed',
      channel: 'jira',
      ticketBody: '禁止写入工单正文',
    });
    expect(badEventRes.status).toBe(422);
    expect((badEventRes.json as { code: string }).code).toBe('insight.product_event_text_forbidden');

    // 2. Valid whitelisted event persists; DB trigger blocks UPDATE/DELETE; RLS blocks cross-org reads.
    const forgedEvent = await api('tok-org-admin', 'POST', '/api/insight/v1/product-events', {
      eventName: 'work.completed',
      actorId: orgAdmin.id,
      orgId: purePlatformAdmin.orgId,
    });
    expect(forgedEvent.status).toBe(403);
    const goodEventRes = await api('tok-org-admin', 'POST', '/api/insight/v1/product-events', {
      eventName: 'work.completed',
      actorId: orgAdmin.id,
      teamId: teamProduct.id,
      channel: 'jira',
      workType: 'feature',
      workScale: 'm',
      roleCode: 'org_admin',
      resultCode: 'ok',
      durationMs: 420_000,
      tokenCount: 28_400,
    });
    expect(goodEventRes.status).toBe(201);
    const createdEvent = goodEventRes.json as { id: string };
    expect(createdEvent.id).toMatch(/^pev_/);

    // Raw PG verification of append-only trigger & FORCE RLS on insight.product_event.
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('fasrun.org_id', $1, true)`, [orgA.id]);
      await expect(
        client.query(`UPDATE insight.product_event SET result_code = 'failed' WHERE id = $1`, [createdEvent.id]),
      ).rejects.toThrow(/append-only/i);
      await client.query('ROLLBACK');

      await client.query('BEGIN');
      await client.query(`SELECT set_config('fasrun.org_id', $1, true)`, [orgB.id]);
      const crossOrgRows = await client.query(`SELECT id FROM insight.product_event`);
      expect(crossOrgRows.rows).toHaveLength(0);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    // 3. Non-platform-admin (org_admin) receives 403 on telemetry management endpoints.
    expect((await api('tok-org-admin', 'GET', '/api/insight/v1/platform/telemetry')).status).toBe(403);

    // 4. Platform admin: initial Level 0 makes ZERO outbound requests.
    const telCfg0 = await api('tok-platform-admin', 'GET', '/api/insight/v1/platform/telemetry');
    expect(telCfg0.status).toBe(200);
    expect(telCfg0.json as TelemetryConfigRecord).toMatchObject({ level: 0, deploymentMode: 'fasrun_team' });
    expect((telCfg0.json as TelemetryConfigRecord).endpoint).toBe(PRODUCT_TELEMETRY_ENDPOINT);

    const local = await api('tok-platform-admin', 'POST', '/api/insight/v1/platform/telemetry/preview', { level: 1 });
    expect(local.json).toMatchObject({ level: 1, status: 'preview', payload: { level: 1 } });
    const preview = local.json as TelemetryReportRecord;
    expect((preview.payload as TelemetryLevel1Payload).groups.length + preview.suppressedGroupCount).toBe(2);
    expect((await api('tok-platform-admin', 'GET', '/api/insight/v1/platform/telemetry/reports')).json).toMatchObject({
      items: [{ id: preview.id }],
    });
    expect(
      (await api('tok-platform-admin', 'POST', '/api/insight/v1/platform/telemetry/send', { level: 1 })).status,
    ).toBe(422);
    expect(
      (
        await api('tok-platform-admin', 'POST', '/api/insight/v1/platform/telemetry/preview', {
          level: 1,
          text: 'forbidden',
        })
      ).status,
    ).toBe(422);
    const lvl0SendRes = await api('tok-platform-admin', 'POST', '/api/insight/v1/platform/telemetry/send', {
      groupSnapshots: [...XINGHE_TELEMETRY_GROUP_SNAPSHOTS],
    });
    expect(lvl0SendRes.status).toBe(200);
    expect((lvl0SendRes.json as TelemetryReportRecord).status).toBe('skipped_disabled');
    expect(outboundAttempts).toHaveLength(0);

    // 5. Level 1: suppresses 3-member small team (< 5), includes 6-member team, previewable with zero text.
    expect((await api('tok-platform-admin', 'PUT', '/api/insight/v1/platform/telemetry', { level: 1 })).status).toBe(
      200,
    );
    const lvl1PreviewRes = await api('tok-platform-admin', 'POST', '/api/insight/v1/platform/telemetry/preview', {
      groupSnapshots: [...XINGHE_TELEMETRY_GROUP_SNAPSHOTS],
    });
    expect(lvl1PreviewRes.status).toBe(200);
    const lvl1Report = lvl1PreviewRes.json as TelemetryReportRecord;
    expect(lvl1Report.status).toBe('preview');
    expect(lvl1Report.suppressedGroupCount).toBe(1);
    const lvl1Payload = lvl1Report.payload as TelemetryLevel1Payload;
    expect(lvl1Payload.groups).toHaveLength(1);
    expect(lvl1Payload.groups[0]?.memberCount).toBe(6);

    // 6. Level 2: blocked without data agreement; succeeds after agreement with HMAC pseudonymization.
    const lvl2NoDpa = await api('tok-platform-admin', 'PUT', '/api/insight/v1/platform/telemetry', { level: 2 });
    expect(lvl2NoDpa.status).toBe(422);
    expect((lvl2NoDpa.json as { code: string }).code).toBe('insight.telemetry_data_agreement_required');

    const lvl2WithDpa = await api('tok-platform-admin', 'PUT', '/api/insight/v1/platform/telemetry', {
      level: 2,
      dataAgreementRef: 'DPA-2026-XINGHE-001',
    });
    expect(lvl2WithDpa.status).toBe(200);

    const lvl2SendRes = await api('tok-platform-admin', 'POST', '/api/insight/v1/platform/telemetry/send', {});
    expect(lvl2SendRes.status).toBe(200);
    const lvl2Dropped = lvl2SendRes.json as TelemetryReportRecord;
    expect(outboundAttempts).toHaveLength(1);
    expect(lvl2Dropped.status).toBe('dropped_unreachable');
    expect(lvl2Dropped.errorCode).toBe('network_unreachable');
    const lvl2Payload = lvl2Dropped.payload as TelemetryLevel2Payload;
    expect(lvl2Payload.eventCount).toBe(1);
    expect(lvl2Payload.events[0]?.pseudonymOrgId).toBe(pseudonymizeIdentifier(orgA.id, 'org', hmacSecret));
    expect(lvl2Payload.events[0]?.pseudonymActorId).toBe(pseudonymizeIdentifier(orgAdmin.id, 'actor', hmacSecret));
    expect(JSON.stringify(lvl2Payload)).not.toContain(orgA.id);
    expect(JSON.stringify(lvl2Payload)).not.toContain(orgAdmin.id);
    expect(JSON.stringify(lvl2Payload)).not.toContain(teamProduct.id);

    // Platform audit chain recorded config updates and unreachable drop without backlog.
    const platformAudits = (await audit.list?.(PLATFORM_ORG_ID, 100)) ?? [];
    expect(platformAudits.some((r) => r.action === 'insight.telemetry.config_updated')).toBe(true);
    expect(platformAudits.some((r) => r.action === 'insight.telemetry.report_dropped')).toBe(true);
  });
});
