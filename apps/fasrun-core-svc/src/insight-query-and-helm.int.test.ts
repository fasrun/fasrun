// Real PostgreSQL RLS + CoreHost + RBAC + Audit Reconciliation + Helm Observability integration test (SF-7 T007, D-7, R-insight-002, TC-OBS-003).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { createModelCallRepository } from '@fasrun/plugin-connect-backend';
import { newId } from '@fasrun/contracts-core';
import { ALL_RESOURCE_HTTP_CONTRACTS, generateOpenApi31Document } from '@fasrun/plugin-entry-backend';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  FASRUN_GATE_WAIT_DURATION_METRIC,
  type GateMetricsSummary,
  type TraceDetailResponse,
  type TraceSummary,
} from '@fasrun/plugin-insight-common';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const HELM_CHART_DIR = fileURLToPath(new URL('../../../deploy/helm/fasrun', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Insight permission-filtered trace/log query, usage/audit reconciliation & optional Helm observability (R-insight-002)', () => {
  it('TC-OBS-003 drills down from work to span tree, events, correlated logs, and reconciles token/personal_subscription usage with governance audit while enforcing observe.view + org/team isolation and Helm defaults', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    // Seed Org A (Team Pay + Team Risk) and Org B (Team Other).
    const orgA = await directoryRepo.createOrganization({ name: '星河科技 A', slug: 'xinghe-obs-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '星河科技 B', slug: 'xinghe-obs-b', createdBy: 'sys' });
    const teamPay = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '支付核心团队',
      slug: 'pay-core',
      createdBy: 'sys',
    });
    const teamRisk = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '风控模型团队',
      slug: 'risk-model',
      createdBy: 'sys',
    });
    const teamOrgB = await directoryRepo.createTeam({
      orgId: orgB.id,
      name: '外组织团队',
      slug: 'orgb-team',
      createdBy: 'sys',
    });

    const operatorA = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '运维老周',
      email: 'ops@org-a.test',
      createdBy: 'sys',
    });
    const leadPay = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '支付负责人林晓',
      email: 'lead@org-a.test',
      createdBy: 'sys',
    });
    const memberNoObserve = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '普通成员小陈',
      email: 'member@org-a.test',
      createdBy: 'sys',
    });

    await directoryRepo.addMemberToTeam({
      orgId: orgA.id,
      teamId: teamPay.id,
      memberId: leadPay.id,
      createdBy: 'sys',
    });

    // Roles: operatorA (org-wide observe.view), leadPay (team_lead limited to teamPay), memberNoObserve (member, NO observe.view).
    await authz.assignRole({
      orgId: orgA.id,
      memberId: operatorA.id,
      roleCode: 'operator',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: leadPay.id,
      roleCode: 'team_lead',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: memberNoObserve.id,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-ops') {
          return Promise.resolve({
            principalId: operatorA.id,
            memberId: operatorA.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        if (token === 'tok-lead-pay') {
          return Promise.resolve({
            principalId: leadPay.id,
            memberId: leadPay.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        if (token === 'tok-member') {
          return Promise.resolve({
            principalId: memberNoObserve.id,
            memberId: memberNoObserve.id,
            orgId: orgA.id,
            kind: 'member',
          });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (input) => baseAuth.authorize!(input) } : {}),
    };

    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      auth: testAuth,
    });
    hosts.push(host);
    await host.backend.start();

    // Record a full trace for Org A / Team Pay with root step, model call (personal_subscription + team_api), dataRef event, gate wait, correlated log, and governance audit record!
    const workPay = newId('wrk');
    const execPay = newId('run');
    const tracePay = host.telemetryRecorder.generateTraceId();
    const rootSpan = await host.telemetryRecorder.recordStepRun({
      traceId: tracePay,
      orgId: orgA.id,
      workId: workPay,
      executionId: execPay,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_code',
      teamId: teamPay.id,
      startTimeMs: 1_700_000_000_000,
      endTimeMs: 1_700_000_008_000,
      genAi: {
        system: 'anthropic',
        model: 'claude-sonnet-4-5',
        inputTokens: 1800,
        outputTokens: 600,
        callMode: 'personal_subscription',
      },
    });
    await host.telemetryRecorder.recordDataRefAccess({
      traceId: tracePay,
      spanId: host.telemetryRecorder.generateSpanId(),
      parentSpanId: rootSpan.spanId,
      orgId: orgA.id,
      workId: workPay,
      executionId: execPay,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_code',
      teamId: teamPay.id,
      operation: 'read',
      dataRef: 'dref_spec_01',
      version: 'v1',
      labels: ['spec'],
    });
    await host.telemetryRecorder.recordGateWait({
      traceId: tracePay,
      parentSpanId: rootSpan.spanId,
      orgId: orgA.id,
      workId: workPay,
      executionId: execPay,
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_review_gate',
      teamId: teamPay.id,
      gateId: newId('gat'),
      gateKind: 'spec_review',
      waitDurationMs: 95_000,
    });
    await host.telemetryRecorder.recordLog({
      level: 'info',
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId: tracePay,
      spanId: rootSpan.spanId,
      orgId: orgA.id,
      workId: workPay,
      executionId: execPay,
      stepId: 'step_code',
      teamId: teamPay.id,
      message: 'Executed coding step cleanly on personal_subscription',
    });

    // Write matching governance audit record for token/personal_subscription reconciliation!
    await audit.record(
      { orgId: orgA.id, actorId: leadPay.id, requestId: newId('req') },
      'execution.model_usage_recorded',
      {
        workId: workPay,
        executionId: execPay,
        traceId: tracePay,
        callMode: 'personal_subscription',
        inputCount: 1800,
        outputCount: 600,
        totalUsage: 2400,
      },
    );

    // Record a second trace in Org A / Team Risk, and a third trace in Org B.
    const workRisk = newId('wrk');
    const traceRisk = host.telemetryRecorder.generateTraceId();
    const riskRun = newId('run');
    const ledger = createModelCallRepository(createDatabaseService(appPool, 'connect'));
    for (const executionRunId of [riskRun, newId('run')]) {
      const record = await ledger.createRecord({
        orgId: orgA.id,
        workId: workRisk,
        executionRunId,
        callMode: 'team_api',
        provider: 'test',
        model: 'model',
        scopedKeyId: null,
        status: 'active',
        createdBy: operatorA.id,
      });
      await ledger.finalizeRecord({
        orgId: orgA.id,
        recordId: record.id,
        status: 'completed',
        revokedAt: new Date(),
        promptTokens: 50,
        completionTokens: 18,
        estimatedCostCents: 42,
      });
    }
    await host.telemetryRecorder.recordStepRun({
      traceId: traceRisk,
      orgId: orgA.id,
      workId: workRisk,
      executionId: riskRun,
      genAi: { system: 'test', model: 'model', inputTokens: 50, outputTokens: 17, callMode: 'team_api' },
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_risk_eval',
      teamId: teamRisk.id,
      startTimeMs: 1_700_000_010_000,
      endTimeMs: 1_700_000_011_000,
    });

    const risk = await host.backend.server.inject({
      url: '/api/insight/v1/traces/' + traceRisk,
      headers: { authorization: 'Bearer tok-ops' },
    });
    expect(risk.json()).toMatchObject({
      reconciliation: {
        teamApiCostUsd: 0.42,
        teamApiCalls: 1,
        otelOutputTokens: 17,
        auditOutputTokens: 18,
        matched: false,
      },
    });
    const traceOrgB = host.telemetryRecorder.generateTraceId();
    await host.telemetryRecorder.recordStepRun({
      traceId: traceOrgB,
      orgId: orgB.id,
      workId: newId('wrk'),
      executionId: newId('run'),
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_orgb_secret',
      teamId: teamOrgB.id,
      startTimeMs: 1_700_000_020_000,
      endTimeMs: 1_700_000_021_000,
    });

    // 1. R-insight-002.S1: Operator searches by workId, drills down to trace detail, verifies span tree + correlated logs + token/personal_subscription usage matches audit record!
    const searchRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/traces?workId=${workPay}`,
      headers: { authorization: 'Bearer tok-ops' },
    });
    expect(searchRes.statusCode).toBe(200);
    const searchBody = searchRes.json<{ items: TraceSummary[]; count: number }>();
    expect(searchBody.count).toBe(1);
    expect(searchBody.items[0]?.traceId).toBe(tracePay);
    expect(searchBody.items[0]?.totalTokens).toBe(2400);
    expect(searchBody.items[0]?.personalSubscriptionCalls).toBe(1);

    const detailRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/traces/${tracePay}`,
      headers: { authorization: 'Bearer tok-ops' },
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = detailRes.json<TraceDetailResponse>();
    expect(detail.source).toBe('postgres');
    expect(detail.rootSpans).toHaveLength(1);
    expect(detail.rootSpans[0]!.children.length).toBeGreaterThanOrEqual(2);
    expect(detail.logs.some((l) => l.message.includes('personal_subscription'))).toBe(true);
    expect(detail.usage.inputTokens).toBe(1800);
    expect(detail.usage.outputTokens).toBe(600);
    expect(detail.usage.totalTokens).toBe(2400);
    expect(detail.reconciliation).toEqual({
      otelInputTokens: 1800,
      otelOutputTokens: 600,
      auditInputTokens: 1800,
      auditOutputTokens: 600,
      personalSubscriptionCalls: 1,
      teamApiCalls: 0,
      teamApiCostUsd: 0,
      matched: true,
    });
    expect(detail.usage.personalSubscriptionCalls).toBe(1);
    // Reconcile trace usage against governance audit record!
    const usageAudit = detail.auditEvents.find((e) => e.action === 'execution.model_usage_recorded');
    expect(usageAudit).toBeDefined();
    expect(usageAudit?.payload['totalUsage']).toBe(detail.usage.totalTokens);
    expect(usageAudit?.payload['callMode']).toBe('personal_subscription');

    // Verify gate metrics endpoint returns fasrun.gate.wait_duration!
    const gateRes = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/metrics/gates?workId=${workPay}`,
      headers: { authorization: 'Bearer tok-ops' },
    });
    expect(gateRes.statusCode).toBe(200);
    const gateMetrics = gateRes.json<GateMetricsSummary>();
    expect(gateMetrics.metricName).toBe(FASRUN_GATE_WAIT_DURATION_METRIC);
    expect(gateMetrics.sampleCount).toBe(1);
    expect(gateMetrics.avgWaitMs).toBe(95_000);

    // 2. R-insight-002.S2: RBAC 403 for member without observe.view, team-scoped filtering for team_lead, and strict cross-org RLS isolation!
    const forbiddenRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/traces',
      headers: { authorization: 'Bearer tok-member' },
    });
    expect(forbiddenRes.statusCode).toBe(403);

    // Team Pay lead sees Team Pay trace, NEVER Team Risk trace or Org B trace!
    const leadSearchRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/traces',
      headers: { authorization: 'Bearer tok-lead-pay' },
    });
    expect(leadSearchRes.statusCode).toBe(200);
    const leadIds = leadSearchRes.json<{ items: TraceSummary[] }>().items.map((t) => t.traceId);
    expect(leadIds).toEqual([tracePay]);
    expect(leadIds).not.toContain(traceRisk);
    expect(leadIds).not.toContain(traceOrgB);

    const leadForeignTeamDetail = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/traces/${traceRisk}`,
      headers: { authorization: 'Bearer tok-lead-pay' },
    });
    expect(leadForeignTeamDetail.statusCode).toBe(404);

    // Org A operator sees both Org A teams, NEVER Org B trace (RLS enforced)!
    const opsAllRes = await host.backend.server.inject({
      method: 'GET',
      url: '/api/insight/v1/traces',
      headers: { authorization: 'Bearer tok-ops' },
    });
    const opsIds = opsAllRes.json<{ items: TraceSummary[] }>().items.map((t) => t.traceId);
    expect(opsIds).toContain(tracePay);
    expect(opsIds).toContain(traceRisk);
    expect(opsIds).not.toContain(traceOrgB);

    const opsOrgBDetail = await host.backend.server.inject({
      method: 'GET',
      url: `/api/insight/v1/traces/${traceOrgB}`,
      headers: { authorization: 'Bearer tok-ops' },
    });
    expect(opsOrgBDetail.statusCode).toBe(404);

    // OpenAPI 3.1 contract exposes all 3 insight routes.
    const openapi = generateOpenApi31Document(ALL_RESOURCE_HTTP_CONTRACTS);
    expect(openapi.paths['/api/insight/v1/traces']).toBeDefined();
    expect(openapi.paths['/api/insight/v1/traces/{traceId}']).toBeDefined();
    expect(openapi.paths['/api/insight/v1/metrics/gates']).toBeDefined();

    // 3. R-insight-002.S2: Helm chart defaults omit observability backend; enabling observability.enabled=true renders all 4 Apache-2.0 ClusterIP components + core env vars and passes `helm lint`.
    let hasHelm = true;
    try {
      execFileSync('helm', ['version', '--short'], { stdio: 'pipe' });
    } catch {
      hasHelm = false;
    }
    if (hasHelm) {
      const defaultRendered = execFileSync('helm', ['template', 'fasrun', HELM_CHART_DIR], { encoding: 'utf8' });
      expect(defaultRendered).not.toContain('fasrun-otel-collector');
      expect(defaultRendered).not.toContain('fasrun-jaeger');
      expect(defaultRendered).not.toContain('fasrun-victoria-metrics');
      expect(defaultRendered).not.toContain('fasrun-victoria-logs');
      expect(defaultRendered).not.toContain('FASRUN_CORE_JAEGER_QUERY_URL');

      const enabledRendered = execFileSync(
        'helm',
        ['template', 'fasrun', HELM_CHART_DIR, '--set', 'observability.enabled=true'],
        { encoding: 'utf8' },
      );
      expect(enabledRendered).toContain('fasrun-otel-collector');
      expect(enabledRendered).toContain('fasrun-jaeger');
      expect(enabledRendered).toContain('fasrun-victoria-metrics');
      expect(enabledRendered).toContain('fasrun-victoria-logs');
      expect(enabledRendered).toContain('FASRUN_CORE_OTLP_ENDPOINT');
      expect(enabledRendered).toContain('FASRUN_CORE_JAEGER_QUERY_URL');
      expect(enabledRendered).toContain('FASRUN_CORE_VICTORIA_LOGS_URL');
      expect(enabledRendered).toContain('FASRUN_CORE_VICTORIA_METRICS_URL');
      expect(enabledRendered).not.toContain('kind: Ingress');

      const lintOutput = execFileSync('helm', ['lint', HELM_CHART_DIR, '--set', 'observability.enabled=true'], {
        encoding: 'utf8',
      });
      expect(lintOutput).toContain('0 chart(s) failed');
    }
  });
});
