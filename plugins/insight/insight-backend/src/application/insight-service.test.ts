// Unit tests for Jaeger v3 OTLP adapter, span tree builder, and token/subscription usage aggregation (SF-7 T007, D-7, R-insight-002, TC-OBS-003).
import { FASRUN_OTEL_ATTRS, GEN_AI_OTEL_ATTRS } from '@fasrun/plugin-insight-common';
import { describe, expect, it } from 'vitest';
import { aggregateTraceUsage, buildSpanTree } from './insight-service.js';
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
});
