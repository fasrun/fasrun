// Unit tests for createSanitizedLogger mandatory OTel/fasrun fields, secret redaction, and raw-content rejection (SF-7 T006, D-6, R-insight-001.S1, TC-OBS-001).
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createSanitizedLogger } from './telemetry-logger.js';

describe('createSanitizedLogger structured pino logging (TC-OBS-001)', () => {
  it('TC-OBS-001 attaches time, level, component, plugin, traceId, spanId, and fasrun.* while redacting secrets and rejecting raw content', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, cb) {
        lines.push(String(chunk));
        cb();
      },
    });

    const logger = createSanitizedLogger({
      component: 'fasrun-core-svc',
      plugin: 'orchestration',
      traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      spanId: 'bbbbbbbbbbbbbbbb',
      workId: 'wrk_sf7',
      executionId: 'run_701',
      stepId: 'step_code',
      teamId: 'team_pay',
      destination,
    });

    const fakePatA = ['ghp', '1234567890abcdefghij1234567890abcd'].join('_');
    const fakePatB = ['ghp', 'abcdefghijklmnopqrstuvwxyz1234567890'].join('_');
    logger.info(
      {
        authorization: 'Bearer super-secret-jwt-token',
        accessToken: fakePatA,
        safeMetric: 42,
      },
      `Connected with Bearer inline-secret-token and ${fakePatB}`,
    );

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(parsed['time']).toBeTypeOf('string');
    expect(parsed['level']).toBe(30);
    expect(parsed['component']).toBe('fasrun-core-svc');
    expect(parsed['plugin']).toBe('orchestration');
    expect(parsed['traceId']).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(parsed['spanId']).toBe('bbbbbbbbbbbbbbbb');
    expect(parsed['fasrun.work.id']).toBe('wrk_sf7');
    expect(parsed['fasrun.execution.id']).toBe('run_701');
    expect(parsed['fasrun.step.id']).toBe('step_code');
    expect(parsed['fasrun.team']).toBe('team_pay');
    expect(parsed['authorization']).toBe('[REDACTED]');
    expect(parsed['accessToken']).toBe('[REDACTED]');
    expect(parsed['safeMetric']).toBe(42);
    expect(String(parsed['msg'])).not.toContain('inline-secret-token');
    expect(String(parsed['msg'])).not.toContain('ghp_');

    // Rejects forbidden raw content fields in strict mode (default).
    expect(() => logger.info({ ticketBody: 'raw issue body' }, 'bad log')).toThrow(/forbids raw content field/i);
    expect(() => logger.info({ sourceCode: 'const x = 1;' }, 'bad log')).toThrow(/forbids raw content field/i);
    expect(() => logger.info({ modelPrompt: 'raw prompt' }, 'bad log')).toThrow(/forbids raw content field/i);
    expect(() => logger.info({ modelCompletion: 'raw completion' }, 'bad log')).toThrow(/forbids raw content field/i);

    // Non-strict mode strips forbidden raw content fields silently.
    const strippingLines: string[] = [];
    const strippingLogger = createSanitizedLogger({
      component: 'fasrun-node-svc',
      plugin: 'environment',
      traceId: 'cccccccccccccccccccccccccccccccc',
      spanId: 'dddddddddddddddd',
      strictRejectRawContent: false,
      destination: new Writable({
        write(chunk, _encoding, cb) {
          strippingLines.push(String(chunk));
          cb();
        },
      }),
    });
    strippingLogger.warn({ ticketBody: 'must be stripped', sourceCode: 'secret', ok: true }, 'stripped');
    const stripped = JSON.parse(strippingLines[0]!) as Record<string, unknown>;
    expect(stripped['ok']).toBe(true);
    expect(stripped).not.toHaveProperty('ticketBody');
    expect(stripped).not.toHaveProperty('sourceCode');
  });
});
