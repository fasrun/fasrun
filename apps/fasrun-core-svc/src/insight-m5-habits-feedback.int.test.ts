import { platformMember } from './platform-fixture.js';
// Real PostgreSQL RLS + CoreHost E2E tests for SF-9 T007 M5 usage habits, 7/30d retention, 5-stage funnel, multi-dimensional attribution, lightweight work feedback, and B13-B15 personal workbench APIs (D-7, R-insight-005, TC-INS-003, TC-INS-004).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import type {
  PersonalActivityResponse,
  PersonalAnalyticsResponse,
  PersonalCostsResponse,
  UsageInsightCsvExport,
  UsageInsightReport,
  WorkFeedbackRecord,
  WorkRetrospectiveFeedbackContext,
} from '@fasrun/plugin-insight-common';
import {
  createTestDatabase,
  XINGHE_M5_EXPECTED_INSIGHT_METRICS,
  XINGHE_USAGE_DATES,
  XINGHE_USAGE_SOURCE_RECORDS,
  XINGHE_M5_USAGE_DATES,
  XINGHE_M5_USAGE_SOURCE_RECORDS,
  XINGHE_MEMBER_IDS,
  XINGHE_TEAM_IDS,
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

describe('SF-9 T007 M5 Usage Habits, Attribution, Feedback & Personal B13-B15 E2E with Real PostgreSQL RLS (TC-INS-003, TC-INS-004)', () => {
  it('TC-INS-003 TC-INS-004 verifies Xinghe M5 habits/retention/funnel/attribution, strict role/org RLS boundaries on B13-B15, and work feedback with enum-only product_event', async () => {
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

    const orgA = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-m5-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '天枢科技', slug: 'tianshu-m5-b', createdBy: 'sys' });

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
      externalSubject: 'sub-chen-m5',
      createdBy: 'sys',
    });
    const productLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周景行',
      email: 'zhou@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-zhou-m5',
      createdBy: 'sys',
    });
    const productMember = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '陆明川',
      email: 'lu@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-lu-m5',
      createdBy: 'sys',
    });
    const securityMember = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '许志伟',
      email: 'xu@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-xu-m5',
      createdBy: 'sys',
    });
    const purePlatformAdmin = await platformMember(identityDb);
    const orgBAdmin = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '天枢管理员',
      email: 'admin@tianshu.test',
      source: 'idp',
      externalSubject: 'sub-orgb-m5',
      createdBy: 'sys',
    });

    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamProduct.id,
      memberId: productLead.id,
      createdBy: 'sys',
    });
    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamProduct.id,
      memberId: productMember.id,
      createdBy: 'sys',
    });
    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamSecurity.id,
      memberId: securityMember.id,
      createdBy: 'sys',
    });

    await authz.assignRole({
      orgId: orgA.id,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: productLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamProduct.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: productMember.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: teamProduct.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: securityMember.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: teamSecurity.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: newId('req'),
    });

    const tokenMap = new Map<string, { orgId: string; memberId: string }>([
      ['tok-org-admin', { orgId: orgA.id, memberId: orgAdmin.id }],
      ['tok-team-lead', { orgId: orgA.id, memberId: productLead.id }],
      ['tok-member-lu', { orgId: orgA.id, memberId: productMember.id }],
      ['tok-member-xu', { orgId: orgA.id, memberId: securityMember.id }],
      ['tok-platform-admin', { orgId: purePlatformAdmin.orgId, memberId: purePlatformAdmin.id }],
      ['tok-orgb-admin', { orgId: orgB.id, memberId: orgBAdmin.id }],
    ]);

    const auth: AuthService = {
      authenticate(credential) {
        const entry = tokenMap.get(credential);
        if (!entry) return Promise.reject(new Error('unauthorized'));
        return Promise.resolve({
          principalId: entry.memberId,
          kind: 'member' as const,
          memberId: entry.memberId,
          orgId: entry.orgId,
        });
      },
      async authorize(input) {
        if (input.permission === 'authenticated') return { allowed: true };
        const memberTeamScope =
          input.principal.memberId === productLead.id || input.principal.memberId === productMember.id
            ? { teamId: teamProduct.id }
            : input.principal.memberId === securityMember.id
              ? { teamId: teamSecurity.id }
              : {};
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: {
            orgId: input.principal.orgId,
            ...(input.scopeType === 'team' && input.scopeId ? { teamId: input.scopeId } : memberTeamScope),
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

    const host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: silent,
      auth,
    });
    hosts.push(host);
    await host.backend.start();

    // Map canonical Xinghe M5 fixture teams & members to real DB IDs
    const teamIdMap = new Map<string, string>([
      [XINGHE_TEAM_IDS.product, teamProduct.id],
      [XINGHE_TEAM_IDS.security, teamSecurity.id],
      [XINGHE_TEAM_IDS.infra, teamInfra.id],
    ]);
    const memberIdMap = new Map<string, string>([
      [XINGHE_MEMBER_IDS.luMingchuan, productMember.id],
      [XINGHE_MEMBER_IDS.zhouJingxing, productLead.id],
      [XINGHE_MEMBER_IDS.xuZhiwei, securityMember.id],
      [XINGHE_MEMBER_IDS.chenMingyuan, orgAdmin.id],
    ]);

    const mappedXingheRecords = XINGHE_M5_USAGE_SOURCE_RECORDS.map((r) => ({
      ...r,
      teamId: teamIdMap.get(r.teamId) ?? teamProduct.id,
      triggerMemberId: memberIdMap.get(r.triggerMemberId) ?? r.triggerMemberId,
    }));

    await host.m5InsightService.runAttributionDailyRollup({
      orgId: orgA.id,
      records: mappedXingheRecords,
      actorId: orgAdmin.id,
    });

    // Seed Org B data to verify strict cross-org RLS isolation
    await host.m5InsightService.runAttributionDailyRollup({
      orgId: orgB.id,
      records: [
        {
          metricDate: XINGHE_M5_USAGE_DATES.asOfDate,
          workId: newId('wrk'),
          workKey: 'TS-101',
          teamId: teamB.id,
          projectId: 'proj_tianshu_core',
          repository: 'tianshu/core-engine',
          triggerMemberId: orgBAdmin.id,
          triggerRoleCode: 'org_admin',
          ticketRef: 'TS-101',
          workType: 'feature',
          workScale: 'xl',
          entryChannel: 'workbench',
          outcome: 'completed',
          humanTakeover: false,
          specConfirmed: true,
          executionCompleted: true,
          accepted: true,
          prMerged: true,
          teamApiCostUsd: 99.9,
          personalSubscriptionCalls: 50,
          occurredAt: '2026-12-11T10:00:00.000Z',
        },
      ],
      actorId: orgBAdmin.id,
    });

    // 1. TC-INS-003: Org Admin sees exact Xinghe M5 habits, 7/30d retention, 5-stage funnel, 5-dim attribution (no Org B leakage)
    const orgUsageRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/usage?toDate=${XINGHE_M5_USAGE_DATES.asOfDate}`,
      headers: { authorization: 'Bearer tok-org-admin' },
    });
    expect(orgUsageRes.statusCode).toBe(200);
    const orgUsage = orgUsageRes.json<UsageInsightReport>();
    expect(orgUsage.habits?.activeMemberCount).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.activeMemberCount);
    expect(orgUsage.habits?.entryDistribution).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.entryDistribution);
    expect(orgUsage.habits?.workTypeDistribution).toEqual(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.workTypeDistribution,
    );
    expect(orgUsage.habits?.retention.day7).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.retention.day7);
    expect(orgUsage.habits?.retention.day30).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.retention.day30);
    expect(orgUsage.habits?.funnel).toEqual(XINGHE_M5_EXPECTED_INSIGHT_METRICS.orgWide.funnel);
    expect(orgUsage.m5Attribution?.byTeam.some((t) => t.key === teamB.id)).toBe(false);
    expect(orgUsage.m5Attribution?.byTeam.every((t) => t.personalSubscriptionCostUsd === null)).toBe(true);
    expect(orgUsage.m5Attribution?.byProject.every((p) => p.personalSubscriptionCostUsd === null)).toBe(true);
    expect(orgUsage.m5Attribution?.byRepository.every((r) => r.personalSubscriptionCostUsd === null)).toBe(true);
    expect(orgUsage.m5Attribution?.byTriggerMember.every((m) => m.personalSubscriptionCostUsd === null)).toBe(true);
    expect(orgUsage.m5Attribution?.byTicket.every((t) => t.personalSubscriptionCostUsd === null)).toBe(true);

    // CSV export writes audit event
    const exportRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/insight/v1/usage/export',
      headers: { authorization: 'Bearer tok-org-admin' },
      payload: { toDate: XINGHE_M5_USAGE_DATES.asOfDate },
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.json<UsageInsightCsvExport>().auditEventId).toBeTruthy();

    // 2. Team Lead sees ONLY product team and gets 403 when requesting security team
    const leadUsageRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/usage?toDate=${XINGHE_M5_USAGE_DATES.asOfDate}`,
      headers: { authorization: 'Bearer tok-team-lead' },
    });
    expect(leadUsageRes.statusCode).toBe(200);
    const leadUsage = leadUsageRes.json<UsageInsightReport>();
    expect(leadUsage.m5Attribution?.byTeam).toHaveLength(1);
    expect(leadUsage.m5Attribution?.byTeam[0]).toMatchObject({
      key: teamProduct.id,
      completedWorkCount: XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.completedWorkCount,
      mergedPrCount: XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.mergedPrCount,
      teamApiCostUsd: XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.totalTeamApiCostUsd,
      personalSubscriptionCalls: XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.personalSubscriptionCalls,
      personalSubscriptionCostUsd: null,
    });

    const leadOtherTeamRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/usage?teamId=${teamSecurity.id}`,
      headers: { authorization: 'Bearer tok-team-lead' },
    });
    expect(leadOtherTeamRes.statusCode).toBe(403);

    const ordinaryTeamUsage = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/usage?teamId=' + teamProduct.id,
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(ordinaryTeamUsage.statusCode).toBe(200);
    expect(ordinaryTeamUsage.json<UsageInsightReport>().scope.teamIds).toEqual([teamProduct.id]);
    // 3. Ordinary member (Lu Mingchuan) sees ONLY personal + own team summary on B13/B14/B15
    const b13Res = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/me/analytics',
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(b13Res.statusCode).toBe(200);
    const b13 = b13Res.json<PersonalAnalyticsResponse>();
    expect(b13.scope.mode).toBe('member');
    expect(b13.personal.completedWorkCount).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.completedWorkCount,
    );
    expect(b13.personal.mergedPrCount).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.mergedPrCount);
    expect(b13.personal.estimatedSavedHours).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.estimatedSavedHours,
    );
    expect(b13.teamSummary.completedWorkCount).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.completedWorkCount,
    );
    expect(b13.teamSummary.activeMemberCount).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.activeMemberCount,
    );

    const b14Res = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/me/costs',
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(b14Res.statusCode).toBe(200);
    const b14 = b14Res.json<PersonalCostsResponse>();
    expect(b14.personal.teamApiCostUsd).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.teamApiCostUsd);
    expect(b14.personal.personalSubscriptionCalls).toBe(
      XINGHE_M5_EXPECTED_INSIGHT_METRICS.memberLuMingchuan.personalSubscriptionCalls,
    );
    expect(b14.personal.personalSubscriptionCostUsd).toBeNull();
    expect(b14.teamSummary).not.toHaveProperty('totalTeamApiCostUsd');
    expect(
      b14.dailySeries.every(
        (row) => !Object.hasOwn(row, 'teamApiCostUsd') && typeof row.personalTeamApiCostUsd === 'number',
      ),
    ).toBe(true);
    expect(b14.byRepository.every((row) => !Object.hasOwn(row, 'teamApiCostUsd'))).toBe(true);
    expect(b14.teamSummary.personalSubscriptionCostUsd).toBeNull();
    expect(b14.byRepository.every((r) => r.personalSubscriptionCostUsd === null)).toBe(true);
    expect(b14.byRepository.some((r) => r.key === 'xinghe/audit-portal')).toBe(false);

    const b15Res = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/me/activity',
      headers: { authorization: 'Bearer tok-member-lu' },
    });
    expect(b15Res.statusCode).toBe(200);
    const b15 = b15Res.json<PersonalActivityResponse>();
    expect(b15.totalCount).toBe(XINGHE_M5_EXPECTED_INSIGHT_METRICS.productTeamOnly.receivedWorkCount);
    expect(b15.items.every((item) => item.teamId === teamProduct.id)).toBe(true);

    // 4. Pure platform_admin returns 403 on ALL tenant usage & personal B13-B15 endpoints
    for (const url of [
      '/api/insight/v1/usage',
      '/api/insight/v1/me/analytics',
      '/api/insight/v1/me/costs',
      '/api/insight/v1/me/activity',
    ]) {
      const res = await host.backend.server.inject({
        method: 'GET',
        url,
        headers: { authorization: 'Bearer tok-platform-admin' },
      });
      expect(res.statusCode).toBe(403);
    }

    // CSV rows come from daily usage, independently of M5 attribution.
    for (const metricDate of [XINGHE_USAGE_DATES.day1, XINGHE_USAGE_DATES.day2]) {
      await host.usageInsightService.runDailyRollup({
        orgId: orgA.id,
        metricDate,
        actorId: 'system:rollup',
        records: XINGHE_USAGE_SOURCE_RECORDS.filter((row) => row.metricDate === metricDate).map((row) => ({
          ...row,
          teamId: teamIdMap.get(row.teamId)!,
        })),
      });
    }
    // No organization role or implicit team in the authorizer for these users.
    for (const roleCode of ['team_lead', 'member', 'budget_admin'] as const) {
      const user = await directoryRepo.createMember({
        orgId: orgA.id,
        name: roleCode,
        email: roleCode + '@insight.test',
        source: 'idp',
        externalSubject: 'sub-' + roleCode,
        createdBy: 'sys',
      });
      tokenMap.set(roleCode, { orgId: orgA.id, memberId: user.id });
      const headers = { authorization: 'Bearer ' + roleCode };
      const ids = [teamProduct.id, teamInfra.id];
      if (roleCode === 'budget_admin') {
        await authz.assignRole({
          orgId: orgA.id,
          memberId: user.id,
          roleCode,
          scopeType: 'organization',
          scopeRefId: orgA.id,
          actorId: orgAdmin.id,
          requestId: newId('req'),
        });
      } else
        for (const teamId of ids) {
          await directoryRepo.addMemberToTeam({ orgId: orgA.id, memberId: user.id, teamId, createdBy: 'sys' });
          await authz.assignRole({
            orgId: orgA.id,
            memberId: user.id,
            roleCode,
            scopeType: 'team',
            scopeRefId: teamId,
            actorId: orgAdmin.id,
            requestId: newId('req'),
          });
        }
      for (const path of ['usage', 'usage/export', 'me/analytics', 'me/costs', 'me/activity']) {
        const send = (team?: string) =>
          host.backend.server.inject({
            method: path === 'usage/export' ? 'POST' : 'GET',
            url: '/api/insight/v1/' + path + '?details=1',
            headers: { ...headers, ...(team ? { 'x-fasrun-team-id': team } : {}) },
            ...(path === 'usage/export' ? { payload: {} } : {}),
          });
        const result = await send();
        if (roleCode === 'budget_admin' && path !== 'me/costs') {
          expect(result.statusCode).toBe(403);
          continue;
        }
        expect(result.statusCode, result.body).toBe(200);
        if (roleCode === 'budget_admin') {
          expect(result.json<PersonalCostsResponse>().scope.teamIds).toBeNull();
          expect(result.json<PersonalCostsResponse>().teamSummary.totalTeamApiCostUsd).toBeGreaterThan(0);
          expect((await send(teamProduct.id)).json<PersonalCostsResponse>().scope.teamIds).toEqual([teamProduct.id]);
          continue;
        }
        if (path === 'usage/export') {
          const csv = result.json<{ csv: string }>().csv.trim().split('\n');
          const header = csv[0]!.split(',');
          expect(header.includes('team_api_cost_usd')).toBe(roleCode === 'team_lead');
          expect(csv.length).toBeGreaterThan(1);
          expect(csv.slice(1).every((line) => line.split(',').length === header.length)).toBe(true);
        }
        if (path !== 'usage/export')
          expect(result.json<UsageInsightReport>().scope.teamIds?.slice().sort()).toEqual([...ids].sort());
        expect(result.body).not.toContain(teamSecurity.id);
        expect(result.body).not.toContain('xinghe/audit-portal');
        expect((await send(teamSecurity.id)).statusCode).toBe(403);
      }
      if (roleCode === 'member') {
        await authz.assignRole({
          orgId: orgA.id,
          memberId: user.id,
          roleCode: 'team_lead',
          scopeType: 'team',
          scopeRefId: teamProduct.id,
          actorId: orgAdmin.id,
          requestId: newId('req'),
        });
        const mixed = await host.backend.server.inject({ url: '/api/insight/v1/usage', headers });
        expect(mixed.statusCode, mixed.body).toBe(200);
        const report = mixed.json<UsageInsightReport>();
        expect(report.costAndOutcome).not.toHaveProperty('totalTeamApiCostUsd');
        expect(report.dailySeries.find((row) => row.teamId === teamProduct.id)).toHaveProperty('teamApiCostUsd');
        const hidden = report.dailySeries.find((row) => row.teamId === teamInfra.id);
        expect(hidden).toBeDefined();
        expect(hidden).not.toHaveProperty('teamApiCostUsd');
      }
    }
    // 5. Org B Admin sees ONLY Org B data via PostgreSQL RLS
    const orgBRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/usage',
      headers: { authorization: 'Bearer tok-orgb-admin' },
    });
    expect(orgBRes.statusCode).toBe(200);
    const orgBUsage = orgBRes.json<UsageInsightReport>();
    expect(orgBUsage.m5Attribution?.byTeam).toHaveLength(1);
    expect(orgBUsage.m5Attribution?.byTeam[0]?.key).toBe(teamB.id);

    // 6. TC-INS-004: Lightweight work feedback, retrospective context, and zero free-text in insight.product_event
    const completedWork = await host.orchestrationRepository.insertWork({
      orgId: orgA.id,
      projectId: 'proj_xinghe_billing_core',
      sourceEventKey: `evt:${newId('evt')}`,
      title: '计费分账规则支持多币种',
      status: 'completed',
      phase: 'execution',
      triggerMemberId: productMember.id,
      authorizationRecordId: newId('auth'),
      createdBy: productMember.id,
      teamId: teamProduct.id,
      repo: 'xinghe/billing-service',
    });
    const inProgressWork = await host.orchestrationRepository.insertWork({
      orgId: orgA.id,
      projectId: 'proj_xinghe_billing_core',
      sourceEventKey: `evt:${newId('evt')}`,
      title: '未完成工作不允许反馈',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: productMember.id,
      authorizationRecordId: newId('auth'),
      createdBy: productMember.id,
      teamId: teamProduct.id,
      repo: 'xinghe/billing-service',
    });

    // Reject feedback on non-completed work (422)
    const notDoneRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/insight/v1/works/${inProgressWork.id}/feedback`,
      headers: { authorization: 'Bearer tok-member-lu' },
      payload: { rating: 'satisfied', comment: '不应该接受' },
    });
    expect(notDoneRes.statusCode).toBe(422);
    expect(notDoneRes.json<{ code: string }>().code).toBe('insight.work_not_completed');

    // Reject feedback from member of another team (403)
    const otherTeamFbRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/insight/v1/works/${completedWork.id}/feedback`,
      headers: { authorization: 'Bearer tok-member-xu' },
      payload: { rating: 'unsatisfied', comment: '跨团队越权' },
    });
    expect(otherTeamFbRes.statusCode).toBe(403);

    // Submit satisfied feedback + Chinese comment on completed work
    const chineseComment = '本次多币种改造一次通过测试并顺利合并，非常省心';
    const fbRes = await host.backend.server.inject({
      method: 'POST',
      url: `/api/insight/v1/works/${completedWork.id}/feedback`,
      headers: { authorization: 'Bearer tok-member-lu' },
      payload: { rating: 'satisfied', comment: chineseComment },
    });
    expect(fbRes.statusCode).toBe(201);
    expect(fbRes.json<WorkFeedbackRecord>()).toMatchObject({
      workId: completedWork.id,
      rating: 'satisfied',
      comment: chineseComment,
    });

    // Insight usage feedback summary updated
    const updatedUsageRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/usage',
      headers: { authorization: 'Bearer tok-org-admin' },
    });
    expect(updatedUsageRes.statusCode).toBe(200);
    expect(updatedUsageRes.json<UsageInsightReport>().feedback).toEqual({
      totalCount: 1,
      satisfiedCount: 1,
      unsatisfiedCount: 0,
      satisfactionRate: 1,
    });

    // Retrospective context exposes the feedback and integrates with knowledge archive retrospective
    const fbCtxRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/works/${completedWork.id}/feedback`,
      headers: { authorization: 'Bearer tok-team-lead' },
    });
    expect(fbCtxRes.statusCode).toBe(200);
    const fbCtx = fbCtxRes.json<WorkRetrospectiveFeedbackContext>();
    expect(fbCtx.totalCount).toBe(1);
    expect(fbCtx.items[0]?.comment).toBe(chineseComment);
    expect(fbCtx.retrospectiveSummaryText).toContain(chineseComment);

    const retroResult = await host.onboardingRetrospectiveService.createArchiveRetrospective({
      orgId: orgA.id,
      actorId: productLead.id,
      requestId: newId('req'),
      payload: {
        workId: completedWork.id,
        repo: 'xinghe/billing-service',
        workTitle: '计费分账规则支持多币种',
        repairReasons: [],
        clarificationQuestions: [],
        rejectionReasons: [],
        stageDurationsMs: { plan: 1500, execute: 8000 },
        feedbackSummary: {
          totalCount: fbCtx.totalCount,
          satisfiedCount: fbCtx.satisfiedCount,
          unsatisfiedCount: fbCtx.unsatisfiedCount,
          satisfactionRate: fbCtx.satisfactionRate,
          summaryText: fbCtx.retrospectiveSummaryText,
          comments: fbCtx.items.map((i) => i.comment).filter(Boolean),
        },
        evalCandidate: false,
        proposals: [],
      },
    });
    expect(JSON.stringify(retroResult.retrospective.feedbackSummary)).toContain(chineseComment);

    // Direct PostgreSQL check on insight.product_event: ONLY enum rating & work_id, ZERO free-text comment
    const rawPool = new pg.Pool({ connectionString: db.ownerUrl });
    pools.push(rawPool);
    const pevRows = await rawPool.query<Record<string, unknown>>(
      `SELECT * FROM insight.product_event WHERE org_id = $1 AND work_id = $2`,
      [orgA.id, completedWork.id],
    );
    expect(pevRows.rows).toHaveLength(1);
    expect(pevRows.rows[0]?.['event_name']).toBe('work_feedback_submitted');
    expect(pevRows.rows[0]?.['feedback_rating']).toBe('satisfied');
    expect(JSON.stringify(pevRows.rows[0])).not.toContain(chineseComment);

    // Attempting to send any free-text field directly to /product-events is rejected with 422
    const rejectFreeTextRes = await host.backend.server.inject({
      method: 'POST',
      url: '/api/insight/v1/product-events',
      headers: { authorization: 'Bearer tok-org-admin' },
      payload: {
        eventName: 'work_feedback_submitted',
        workId: completedWork.id,
        channel: 'workbench',
        feedbackRating: 'satisfied',
        comment: chineseComment,
      },
    });
    expect(rejectFreeTextRes.statusCode).toBe(422);
    expect(rejectFreeTextRes.json<{ code: string }>().code).toBe('insight.product_event_text_forbidden');
  });
});
