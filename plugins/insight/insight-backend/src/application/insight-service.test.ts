// Unit tests for Jaeger v3 OTLP adapter, span tree builder, and token/subscription usage aggregation (SF-7 T007, D-7, R-insight-002, TC-OBS-003).
import {
  FASRUN_GATE_WAIT_DURATION_METRIC,
  FASRUN_OTEL_ATTRS,
  GEN_AI_OTEL_ATTRS,
  type TelemetryLogRecord,
  type TelemetryMetricRecord,
  type TelemetrySpanRecord,
} from '@fasrun/plugin-insight-common';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { PostgresInsightTelemetryStore } from '../infrastructure/insight-repository.js';
import { registerInsightRoutes } from './insight-routes.js';
import { aggregateTraceUsage, buildSpanTree, createInsightQueryService } from './insight-service.js';
import { createJaegerV3HttpAdapter, parseJaegerV3Spans } from './jaeger-adapter.js';

describe('Insight Jaeger v3 adapter, span tree & usage aggregation (TC-OBS-003)', () => {
  it('TC-OBS-003 parses Jaeger v3 OTLP spans while strictly filtering out foreign org spans and reconstructs span tree + usage', async () => {
    const otlpPayload = {
      result: {
        resourceSpans: [
          {
            resource: {
              attributes: [{ key: 'service.name', value: { stringValue: 'fasrun-core-svc' } }],
            },
            scopeSpans: [
              {
                spans: [
                  {
                    traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                    spanId: '1111111111111111',
                    name: 'step.run:plan',
                    startTimeUnixNano: '1700000000000000000',
                    endTimeUnixNano: '1700000001000000000',
                    status: { code: 1 },
                    attributes: [
                      { key: FASRUN_OTEL_ATTRS.ORG_ID, value: { stringValue: 'org_a' } },
                      { key: FASRUN_OTEL_ATTRS.WORK_ID, value: { stringValue: 'wrk_1' } },
                      { key: FASRUN_OTEL_ATTRS.EXECUTION_ID, value: { stringValue: 'run_1' } },
                      { key: FASRUN_OTEL_ATTRS.TEAM, value: { stringValue: 'tem_a' } },
                    ],
                  },
                  {
                    traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                    spanId: '2222222222222222',
                    parentSpanId: '1111111111111111',
                    name: 'model.call:claude',
                    startTimeUnixNano: '1700000000100000000',
                    endTimeUnixNano: '1700000000900000000',
                    status: { code: 1 },
                    attributes: [
                      { key: FASRUN_OTEL_ATTRS.ORG_ID, value: { stringValue: 'org_a' } },
                      { key: FASRUN_OTEL_ATTRS.WORK_ID, value: { stringValue: 'wrk_1' } },
                      { key: FASRUN_OTEL_ATTRS.EXECUTION_ID, value: { stringValue: 'run_1' } },
                      { key: FASRUN_OTEL_ATTRS.TEAM, value: { stringValue: 'tem_a' } },
                      { key: FASRUN_OTEL_ATTRS.CALL_MODE, value: { stringValue: 'personal_subscription' } },
                      { key: GEN_AI_OTEL_ATTRS.SYSTEM, value: { stringValue: 'anthropic' } },
                      { key: GEN_AI_OTEL_ATTRS.REQUEST_MODEL, value: { stringValue: 'claude-sonnet-4-5' } },
                      { key: GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS, value: { intValue: '1500' } },
                      { key: GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS, value: { intValue: '500' } },
                    ],
                  },
                  {
                    traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                    spanId: '9999999999999999',
                    name: 'foreign.org.span',
                    startTimeUnixNano: '1700000000100000000',
                    endTimeUnixNano: '1700000000200000000',
                    attributes: [{ key: FASRUN_OTEL_ATTRS.ORG_ID, value: { stringValue: 'org_b' } }],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const parsed = parseJaegerV3Spans(otlpPayload, 'org_a');
    expect(parsed).toHaveLength(2);
    expect(parsed.every((s) => s.orgId === 'org_a')).toBe(true);

    const tree = buildSpanTree(parsed);
    expect(tree).toHaveLength(1);
    expect(tree[0]!.span.spanId).toBe('1111111111111111');
    expect(tree[0]!.children).toHaveLength(1);
    expect(tree[0]!.children[0]!.span.spanId).toBe('2222222222222222');

    const usage = aggregateTraceUsage(parsed);
    expect(usage.inputTokens).toBe(1500);
    expect(usage.outputTokens).toBe(500);
    expect(usage.totalTokens).toBe(2000);
    expect(usage.personalSubscriptionCalls).toBe(1);
    expect(usage.teamApiCalls).toBe(0);
    expect(usage.byModel[0]?.model).toBe('claude-sonnet-4-5');

    // Verify HTTP adapter calls /api/v3/traces and VictoriaLogs /select/logsql/query cleanly.
    const requestedUrls: string[] = [];
    const adapter = createJaegerV3HttpAdapter({
      jaegerQueryUrl: 'http://127.0.0.1:16686',
      victoriaLogsUrl: 'http://127.0.0.1:9428',
      fetchImpl: (url) => {
        const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
        requestedUrls.push(href);
        if (href.includes('/api/v3/traces')) {
          return Promise.resolve(new Response(JSON.stringify(otlpPayload), { status: 200 }));
        }
        const vlLines = [
          JSON.stringify({ orgId: 'org_a', level: 'info', message: 'org-a log', spanId: '2222222222222222' }),
          JSON.stringify({ orgId: 'org_b', level: 'error', message: 'foreign log', spanId: '9999999999999999' }),
        ].join('\n');
        return Promise.resolve(new Response(vlLines, { status: 200 }));
      },
    });

    const fetchedSpans = await adapter.getTraceSpans('org_a', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(fetchedSpans).toHaveLength(2);
    const fetchedLogs = await adapter.getTraceLogs('org_a', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(fetchedLogs).toHaveLength(1);
    expect(fetchedLogs[0]?.message).toBe('org-a log');
    expect(requestedUrls.some((u) => u.includes('/api/v3/traces/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/select/logsql/query'))).toBe(true);
  });

  it('TC-OBS-003 covers insight-service filtering, team/org isolation, Jaeger adapter search/error branches, gate metrics & Fastify routes', async () => {
    const spans: TelemetrySpanRecord[] = [
      {
        orgId: 'org_a',
        traceId: 'trc_1',
        spanId: 's_root',
        parentSpanId: null,
        name: 'orchestration.run',
        kind: 'workflow',
        workId: 'wrk_1',
        executionId: 'exe_1',
        controlFlowVersion: null,
        stepId: null,
        teamId: 'tem_a',
        status: 'ok',
        startTimeMs: 1000,
        endTimeMs: 2500,
        durationMs: 1500,
        attributes: {
          [FASRUN_OTEL_ATTRS.CALL_MODE]: 'team_api',
          [GEN_AI_OTEL_ATTRS.SYSTEM]: 'openai',
          [GEN_AI_OTEL_ATTRS.REQUEST_MODEL]: 'gpt-5',
          [GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS]: 1200,
          [GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS]: 300,
        },
        events: [],
      },
      {
        orgId: 'org_a',
        traceId: 'trc_1',
        spanId: 's_err',
        parentSpanId: 's_root',
        name: 'step.check.timeout',
        kind: 'step_run',
        workId: null,
        executionId: null,
        controlFlowVersion: null,
        stepId: null,
        teamId: 'tem_a',
        status: 'error',
        startTimeMs: 1200,
        endTimeMs: 2200,
        durationMs: 1000,
        attributes: {
          [FASRUN_OTEL_ATTRS.CALL_MODE]: 'personal_subscription',
          [GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS]: 500,
          [GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS]: 100,
        },
        events: [],
      },
      {
        orgId: 'org_a',
        traceId: 'trc_no_team',
        spanId: 's_nt',
        parentSpanId: 'missing_parent',
        name: 'configure_timeout',
        kind: 'internal',
        workId: null,
        executionId: null,
        controlFlowVersion: null,
        stepId: null,
        teamId: null,
        status: 'ok',
        startTimeMs: 3000,
        endTimeMs: 3500,
        durationMs: 500,
        attributes: {
          [GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS]: 'not-a-number',
        },
        events: [],
      },
      {
        orgId: 'org_a',
        traceId: 'trc_fallback',
        spanId: 's_fb_root',
        parentSpanId: null,
        name: 'fallback.root',
        kind: 'workflow',
        workId: null,
        executionId: null,
        controlFlowVersion: null,
        stepId: null,
        teamId: null,
        status: 'ok',
        startTimeMs: 5000,
        endTimeMs: 5200,
        durationMs: 200,
        attributes: {},
        events: [],
      },
      {
        orgId: 'org_a',
        traceId: 'trc_fallback',
        spanId: 's_fb_child',
        parentSpanId: 's_fb_root',
        name: 'fallback.child',
        kind: 'internal',
        workId: 'wrk_fb',
        executionId: 'exe_fb',
        controlFlowVersion: null,
        stepId: null,
        teamId: 'tem_a',
        status: 'ok',
        startTimeMs: 5050,
        endTimeMs: 5150,
        durationMs: 100,
        attributes: {
          [GEN_AI_OTEL_ATTRS.REQUEST_MODEL]: 'claude-sonnet',
        },
        events: [],
      },
      {
        orgId: 'org_b',
        traceId: 'trc_b',
        spanId: 's_b',
        parentSpanId: null,
        name: 'foreign.run',
        kind: 'workflow',
        workId: 'wrk_b',
        executionId: 'exe_b',
        controlFlowVersion: null,
        stepId: null,
        teamId: 'tem_b',
        status: 'ok',
        startTimeMs: 4000,
        endTimeMs: 4200,
        durationMs: 200,
        attributes: {},
        events: [],
      },
    ];
    const logs: TelemetryLogRecord[] = [
      {
        timestamp: '2026-12-15T00:00:01.000Z',
        level: 'info',
        component: 'core',
        plugin: 'orchestration',
        orgId: 'org_a',
        traceId: 'trc_1',
        spanId: 's_root',
        workId: 'wrk_1',
        executionId: 'exe_1',
        stepId: null,
        teamId: 'tem_a',
        message: 'sanitized log',
        attributes: {},
      },
      {
        timestamp: '2026-12-15T00:00:01.000Z',
        level: 'error',
        component: 'core',
        plugin: 'orchestration',
        orgId: 'org_b',
        traceId: 'trc_1',
        spanId: 's_root',
        workId: 'wrk_b',
        executionId: 'exe_b',
        stepId: null,
        teamId: 'tem_b',
        message: 'foreign log',
        attributes: {},
      },
    ];
    let metrics: TelemetryMetricRecord[] = [];

    const store = {
      listSpans: () => Promise.resolve(spans),
      getTraceSpans: (_orgId: string, traceId: string) => Promise.resolve(spans.filter((s) => s.traceId === traceId)),
      getTraceLogs: (_orgId: string, traceId: string) => Promise.resolve(logs.filter((l) => l.traceId === traceId)),
      listMetricSamples: () => Promise.resolve(metrics),
    } as unknown as PostgresInsightTelemetryStore;

    const service = createInsightQueryService({
      store,
      listAuditEventsForTrace: ({ traceId }) => [
        {
          id: 'aud_1',
          action: 'model.call.completed',
          actorId: 'usr_1',
          requestId: 'req_1',
          createdAt: '2026-12-15T00:00:01.000Z',
          payload: { traceId },
        },
      ],
    });

    // Search with all filter branches
    const allA = await service.searchTraces({ orgId: 'org_a' });
    expect(allA).toHaveLength(3);
    expect(allA.find((t) => t.traceId === 'trc_no_team')?.timedOut).toBe(false);
    expect(allA.find((t) => t.traceId === 'trc_1')?.timedOut).toBe(true);
    const fbDetail = await service.getTraceDetail({ orgId: 'org_a', traceId: 'trc_fallback' });
    expect(fbDetail?.workId).toBe('wrk_fb');
    expect(fbDetail?.executionId).toBe('exe_fb');
    expect(fbDetail?.teamId).toBe('tem_a');
    const filtered = await service.searchTraces({
      orgId: 'org_a',
      workId: 'wrk_1',
      executionId: 'exe_1',
      teamId: 'tem_a',
      allowedTeamIds: ['tem_a'],
      status: 'ok',
      fromMs: 500,
      toMs: 2000,
      limit: 10,
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.teamApiCalls).toBe(1);

    // Filter out by allowedTeamIds, status, fromMs, toMs
    expect(await service.searchTraces({ orgId: 'org_a', allowedTeamIds: ['tem_other'] })).toHaveLength(0);
    expect(await service.searchTraces({ orgId: 'org_a', fromMs: 9999 })).toHaveLength(0);
    expect(await service.searchTraces({ orgId: 'org_a', toMs: 100 })).toHaveLength(0);

    // Trace detail: org-wide allowed, team-scoped allowed, denied for wrong/empty/null team, and missing trace
    const detail = await service.getTraceDetail({ orgId: 'org_a', traceId: 'trc_1', allowedTeamIds: ['tem_a'] });
    expect(detail?.source).toBe('postgres');
    expect(detail?.logs).toHaveLength(1);
    expect(detail?.auditEvents).toHaveLength(1);
    expect(await service.getTraceDetail({ orgId: 'org_a', traceId: 'trc_1', allowedTeamIds: [] })).toBeUndefined();
    expect(
      await service.getTraceDetail({ orgId: 'org_a', traceId: 'trc_1', allowedTeamIds: ['tem_x'] }),
    ).toBeUndefined();
    expect(
      await service.getTraceDetail({ orgId: 'org_a', traceId: 'trc_no_team', allowedTeamIds: ['tem_a'] }),
    ).toBeUndefined();
    expect(await service.getTraceDetail({ orgId: 'org_a', traceId: 'trc_missing' })).toBeUndefined();

    // Gate metrics: empty and populated
    const emptyMetrics = await service.getGateMetrics({ orgId: 'org_a' });
    expect(emptyMetrics.sampleCount).toBe(0);
    metrics = [
      {
        name: FASRUN_GATE_WAIT_DURATION_METRIC,
        orgId: 'org_a',
        workId: 'wrk_1',
        executionId: 'exe_1',
        teamId: 'tem_a',
        value: 1000,
        unit: 'ms',
        attributes: {},
        timestamp: '2026-12-15T00:00:01.000Z',
      },
      {
        name: FASRUN_GATE_WAIT_DURATION_METRIC,
        orgId: 'org_a',
        workId: 'wrk_1',
        executionId: 'exe_1',
        teamId: 'tem_a',
        value: 3000,
        unit: 'ms',
        attributes: {},
        timestamp: '2026-12-15T00:00:02.000Z',
      },
    ];
    const popMetrics = await service.getGateMetrics({ orgId: 'org_a' });
    expect(popMetrics.sampleCount).toBe(2);
    expect(popMetrics.avgWaitMs).toBe(2000);
    expect(popMetrics.maxWaitMs).toBe(3000);

    // Jaeger adapter searchTraces + error fallback branches + insight-service via Jaeger adapter
    const jaegerAdapter = createJaegerV3HttpAdapter({
      jaegerQueryUrl: 'http://127.0.0.1:16686',
      victoriaLogsUrl: 'http://127.0.0.1:9428',
      fetchImpl: (url) => {
        const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
        if (href.includes('trc_fail')) return Promise.resolve(new Response('err', { status: 500 }));
        if (href.includes('/select/logsql/query')) return Promise.resolve(new Response('err', { status: 500 }));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              resourceSpans: [
                {
                  resource: { attributes: [{ key: 'service.name', value: { stringValue: 'fasrun-core-svc' } }] },
                  scopeSpans: [
                    {
                      spans: [
                        {
                          traceId: 'trc_j1',
                          spanId: 'sj_1',
                          name: 'jaeger.span',
                          startTimeUnixNano: '1700000000000000000',
                          endTimeUnixNano: '1700000001000000000',
                          status: { code: 2 },
                          attributes: [
                            { key: FASRUN_OTEL_ATTRS.ORG_ID, value: { stringValue: 'org_a' } },
                            { key: FASRUN_OTEL_ATTRS.WORK_ID, value: { stringValue: 'w' } },
                            { key: FASRUN_OTEL_ATTRS.EXECUTION_ID, value: { stringValue: 'e' } },
                            { key: FASRUN_OTEL_ATTRS.TEAM, value: { stringValue: 'tem_a' } },
                            { key: 'bool_attr', value: { boolValue: true } },
                            { key: 'dbl_attr', value: { doubleValue: 1.5 } },
                          ],
                          events: [{ name: 'ev1', timeUnixNano: '1700000000500000000', attributes: [] }],
                        },
                      ],
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          ),
        );
      },
    });
    const jaegerService = createInsightQueryService({ store, jaegerAdapter });
    expect(
      await jaegerService.searchTraces({ orgId: 'org_a', workId: 'w', executionId: 'e', teamId: 'tem_a', limit: 5 }),
    ).toHaveLength(1);
    const jDetail = await jaegerService.getTraceDetail({ orgId: 'org_a', traceId: 'trc_j1' });
    expect(jDetail?.source).toBe('jaeger_v3');
    expect(await jaegerAdapter.getTraceSpans('org_a', 'trc_fail')).toEqual([]);

    // Fastify insight routes (401 without principal, 200 traces/detail/metrics, 404 missing trace)
    const app = Fastify();
    app.addHook('onRequest', (req, _rep, done) => {
      if (req.headers['x-test-auth'] === '1') {
        req.fasrunPrincipal = {
          orgId: 'org_a',
          principalId: 'usr_1',
          memberId: 'mem_1',
          kind: 'member',
        };
      }
      done();
    });
    registerInsightRoutes(app, {
      prefix: '/api/insight/v1',
      insightQueryService: service,
      resolveAllowedTeamIds: () => ['tem_a'],
    });
    expect((await app.inject({ method: 'GET', url: '/api/insight/v1/traces' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/insight/v1/traces/trc_1' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/insight/v1/metrics/gates' })).statusCode).toBe(401);

    const tracesRes = await app.inject({
      method: 'GET',
      url: '/api/insight/v1/traces?workId=wrk_1&executionId=exe_1&teamId=tem_a&status=ok&fromMs=0&toMs=9999&limit=5',
      headers: { 'x-test-auth': '1' },
    });
    expect(tracesRes.statusCode).toBe(200);
    expect(tracesRes.json<{ count: number }>().count).toBe(1);

    const detailOk = await app.inject({
      method: 'GET',
      url: '/api/insight/v1/traces/trc_1',
      headers: { 'x-test-auth': '1' },
    });
    expect(detailOk.statusCode).toBe(200);

    const detailMissing = await app.inject({
      method: 'GET',
      url: '/api/insight/v1/traces/trc_missing',
      headers: { 'x-test-auth': '1' },
    });
    expect(detailMissing.statusCode).toBe(404);

    const metricsRes = await app.inject({
      method: 'GET',
      url: '/api/insight/v1/metrics/gates?workId=wrk_1&executionId=exe_1&teamId=tem_a&limit=10',
      headers: { 'x-test-auth': '1' },
    });
    expect(metricsRes.statusCode).toBe(200);
    await app.close();
  });
});
