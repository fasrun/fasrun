// Unit tests for FasrunTelemetryRecorder minimal observability set, GenAI attributes, and raw-content rejection (SF-7 T006, D-6, R-insight-001.S1, TC-OBS-001).
import { FASRUN_GATE_WAIT_DURATION_METRIC, FASRUN_OTEL_ATTRS, GEN_AI_OTEL_ATTRS } from '@fasrun/plugin-insight-common';
import { describe, expect, it } from 'vitest';
import { createFasrunTelemetryRecorder, createInMemoryTelemetryCollector } from './index.js';

describe('FasrunTelemetryRecorder minimal observability set (TC-OBS-001)', () => {
  it('TC-OBS-001 emits all 4 minimal observability records, GenAI usage, and fasrun.gate.wait_duration while rejecting raw content and redacting secrets', async () => {
    const collector = createInMemoryTelemetryCollector();
    const recorder = createFasrunTelemetryRecorder({ sinks: [collector] });
    const traceId = recorder.generateTraceId();

    // 1. Step run span with all 5 fasrun.* attributes + GenAI semantic attributes
    const stepSpan = await recorder.recordStepRun({
      traceId,
      orgId: 'org_xinghe',
      workId: 'wrk_sf7',
      executionId: 'run_701',
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_code',
      teamId: 'team_pay',
      genAi: {
        system: 'anthropic',
        model: 'claude-sonnet-4-5',
        inputTokens: 1200,
        outputTokens: 450,
        callMode: 'team_api',
      },
      attributes: {
        apiKey: 'sk-ant-secret-123456',
      },
    });
    expect(stepSpan.attributes[FASRUN_OTEL_ATTRS.WORK_ID]).toBe('wrk_sf7');
    expect(stepSpan.attributes[FASRUN_OTEL_ATTRS.EXECUTION_ID]).toBe('run_701');
    expect(stepSpan.attributes[FASRUN_OTEL_ATTRS.CONTROL_FLOW_VERSION]).toBe('v1.0.0');
    expect(stepSpan.attributes[FASRUN_OTEL_ATTRS.STEP_ID]).toBe('step_code');
    expect(stepSpan.attributes[FASRUN_OTEL_ATTRS.TEAM]).toBe('team_pay');
    expect(stepSpan.attributes[GEN_AI_OTEL_ATTRS.REQUEST_MODEL]).toBe('claude-sonnet-4-5');
    expect(stepSpan.attributes[GEN_AI_OTEL_ATTRS.USAGE_INPUT_TOKENS]).toBe(1200);
    expect(stepSpan.attributes[GEN_AI_OTEL_ATTRS.USAGE_OUTPUT_TOKENS]).toBe(450);
    expect(stepSpan.attributes['apiKey']).toBe('[REDACTED]');

    // 2. DataRef read/write span event (ref + version + labels only, zero content)
    const dataRefRec = await recorder.recordDataRefAccess({
      traceId,
      spanId: recorder.generateSpanId(),
      parentSpanId: stepSpan.spanId,
      orgId: 'org_xinghe',
      workId: 'wrk_sf7',
      executionId: 'run_701',
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_code',
      teamId: 'team_pay',
      operation: 'read',
      dataRef: 'dref_01abc',
      version: 'v2',
      labels: ['untrusted_external', 'internal'],
    });
    expect(dataRefRec.event.name).toBe('fasrun.data_ref.read');
    expect(dataRefRec.event.attributes[FASRUN_OTEL_ATTRS.DATA_REF]).toBe('dref_01abc');
    expect(dataRefRec.event.attributes[FASRUN_OTEL_ATTRS.DATA_REF_VERSION]).toBe('v2');
    expect(dataRefRec.event.attributes[FASRUN_OTEL_ATTRS.DATA_REF_LABELS]).toEqual(['untrusted_external', 'internal']);

    // 3. Execution node state event (dispatched / started / heartbeat_lost / finished)
    const nodeEv = await recorder.recordNodeStateEvent({
      traceId,
      spanId: recorder.generateSpanId(),
      parentSpanId: stepSpan.spanId,
      orgId: 'org_xinghe',
      workId: 'wrk_sf7',
      executionId: 'run_701',
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_code',
      teamId: 'team_pay',
      nodeId: 'nod_mbp01',
      state: 'dispatched',
    });
    expect(nodeEv.event.name).toBe('fasrun.node.dispatched');
    expect(nodeEv.event.attributes[FASRUN_OTEL_ATTRS.NODE_ID]).toBe('nod_mbp01');

    // 4. Human gate wait span + fasrun.gate.wait_duration histogram metric
    const gateRec = await recorder.recordGateWait({
      traceId,
      parentSpanId: stepSpan.spanId,
      orgId: 'org_xinghe',
      workId: 'wrk_sf7',
      executionId: 'run_701',
      controlFlowVersion: 'v1.0.0',
      stepId: 'step_gate',
      teamId: 'team_pay',
      gateId: 'gat_01',
      gateKind: 'spec_review',
      waitDurationMs: 42_500,
    });
    expect(gateRec.span.kind).toBe('gate_wait');
    expect(gateRec.span.durationMs).toBe(42_500);
    expect(gateRec.metric.name).toBe(FASRUN_GATE_WAIT_DURATION_METRIC);
    expect(gateRec.metric.value).toBe(42_500);

    // 5. Strict rejection of forbidden raw content fields (ticketBody / sourceCode / modelPrompt)
    await expect(
      recorder.recordStepRun({
        traceId,
        orgId: 'org_xinghe',
        workId: 'wrk_sf7',
        executionId: 'run_701',
        controlFlowVersion: 'v1.0.0',
        stepId: 'step_code',
        teamId: 'team_pay',
        attributes: { ticketBody: 'untrusted raw ticket body' },
      }),
    ).rejects.toThrow(/raw content field/i);

    await expect(
      recorder.recordLog({
        level: 'info',
        component: 'fasrun-core-svc',
        plugin: 'orchestration',
        traceId,
        spanId: stepSpan.spanId,
        orgId: 'org_xinghe',
        message: 'attempting to log raw model prompt',
        attributes: { modelPrompt: 'secret system prompt' },
      }),
    ).rejects.toThrow(/raw content field/i);

    expect(collector.spans).toHaveLength(4);
    expect(collector.metrics).toHaveLength(1);
  });
});
