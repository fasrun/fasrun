// Unit tests for NodeTelemetrySpooler priority eviction, disk recovery, and ordered replay (SF-7 T006, D-6, R-insight-001.S2, TC-OBS-002).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TelemetryEnvelope } from '@fasrun/plugin-insight-common';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeTelemetrySpooler, type TelemetryStreamTransport } from './telemetry-spooler.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeLog(level: 'debug' | 'info' | 'warn' | 'error', msg: string): TelemetryEnvelope {
  return {
    kind: 'log',
    data: {
      timestamp: '2026-12-15T03:00:00.000Z',
      level,
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId: '11111111111111111111111111111111',
      spanId: '2222222222222222',
      orgId: 'org_test',
      workId: 'wrk_test',
      executionId: 'run_test',
      stepId: 'step_1',
      teamId: 'team_pay',
      message: msg,
      attributes: {},
    },
  };
}

function makeSpan(name: string): TelemetryEnvelope {
  return {
    kind: 'span',
    data: {
      traceId: '11111111111111111111111111111111',
      spanId: '3333333333333333',
      parentSpanId: null,
      name,
      kind: 'step_run',
      status: 'ok',
      orgId: 'org_test',
      workId: 'wrk_test',
      executionId: 'run_test',
      controlFlowVersion: 'v1',
      stepId: 'step_1',
      teamId: 'team_pay',
      startTimeMs: 1000,
      endTimeMs: 1200,
      durationMs: 200,
      attributes: {},
      events: [],
    },
  };
}

describe('NodeTelemetrySpooler offline disk spool & priority eviction (TC-OBS-002)', () => {
  it('TC-OBS-002 evicts debug and info logs first under byte quota while preserving error logs and spans, persists across restart, and replays in order on reconnect', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fasrun-spool-unit-'));
    tempDirs.push(dir);

    let connected = false;
    const delivered: Array<{ spoolSeq: number; envelope: TelemetryEnvelope }> = [];
    const transport: TelemetryStreamTransport = {
      isConnected: () => connected,
      sendTelemetry: (envelope, spoolSeq) => {
        delivered.push({ spoolSeq, envelope });
      },
    };

    // Cap at 1600 bytes so 6+ entries trigger eviction.
    const spooler = createNodeTelemetrySpooler({ spoolDir: dir, maxBytes: 1600, transport });

    spooler.enqueue(makeLog('debug', 'debug-1 '.repeat(12)));
    spooler.enqueue(makeLog('info', 'info-1 '.repeat(12)));
    spooler.enqueue(makeLog('error', 'critical-error-preserved'));
    spooler.enqueue(makeSpan('step.run:critical_preserved'));
    spooler.enqueue(makeLog('debug', 'debug-2 '.repeat(12)));
    spooler.enqueue(makeLog('info', 'info-2 '.repeat(12)));

    const stats = spooler.getStats();
    expect(stats.bufferedBytes).toBeLessThanOrEqual(1600);
    expect(stats.evictedDebugCount).toBeGreaterThan(0);
    expect(stats.evictedHighPriorityCount).toBe(0);

    const buffered = spooler.listBuffered();
    expect(buffered.some((e) => e.envelope.kind === 'log' && e.envelope.data.level === 'error')).toBe(true);
    expect(
      buffered.some((e) => e.envelope.kind === 'span' && e.envelope.data.name === 'step.run:critical_preserved'),
    ).toBe(true);

    // Simulate process restart: a fresh spooler recovers persisted entries from disk.
    const recovered = createNodeTelemetrySpooler({ spoolDir: dir, maxBytes: 1600, transport });
    expect(recovered.listBuffered().length).toBe(buffered.length);

    // Reconnect and flush in ascending spoolSeq order.
    connected = true;
    const flushed = recovered.flush();
    expect(flushed.flushedCount).toBe(buffered.length);
    expect(flushed.remainingCount).toBe(0);
    expect(delivered.length).toBe(buffered.length);
    for (let i = 1; i < delivered.length; i += 1) {
      expect(delivered[i]!.spoolSeq).toBeGreaterThan(delivered[i - 1]!.spoolSeq);
    }

    // While online, subsequent records deliver immediately without spooling.
    const direct = recovered.enqueue(makeLog('info', 'online-direct'));
    expect(direct.deliveredImmediately).toBe(true);
    expect(recovered.getStats().sentDirectCount).toBe(1);
    expect(recovered.listBuffered()).toHaveLength(0);
  });
});
