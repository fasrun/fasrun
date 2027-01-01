import { expect, it, vi } from 'vitest';
import { collaborationClient } from './collaboration-onboarding.js';
import { isTransientProbeFailure } from './probe-failure.js';
import { connectorProbes } from './connector-probes.js';

it('starts immediately, recovers on the next eligible check and stops with the host', async () => {
  vi.useFakeTimers();
  const record = vi.fn().mockResolvedValue(undefined);
  const verify = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue(undefined);
  const report = vi.fn();
  const monitor = connectorProbes({
    organizations: () => Promise.resolve(['tenant']),
    repository: {
      probeTargets: () => Promise.resolve([{ id: 'repo', provider: 'github', version: 4 }]),
      claimProbe: vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce(undefined).mockResolvedValue('next'),
      recordIntegrationHealth: record,
    },
    verify,
    report,
  });
  try {
    monitor.start();
    monitor.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(record).toHaveBeenCalledWith(
      'tenant',
      'repo',
      'degraded',
      expect.objectContaining({ lease: 'first', version: 4 }),
    );
    await vi.advanceTimersByTimeAsync(60000);
    expect(verify).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60000);
    expect(record).toHaveBeenLastCalledWith(
      'tenant',
      'repo',
      'healthy',
      expect.objectContaining({ lease: 'next', version: 4 }),
    );
    await monitor.stop();
    await vi.advanceTimersByTimeAsync(120000);
    expect(verify).toHaveBeenCalledTimes(2);
    expect(report).not.toHaveBeenCalled();
  } finally {
    await monitor.stop();
    vi.useRealTimers();
  }
});

it.each(['jira', 'feishu'])('keeps %s scheduled gateway failures distinct from validation errors', async (provider) => {
  const record = vi.fn().mockResolvedValue(undefined);
  const client = collaborationClient('http://gateway.test', 'internal');
  const monitor = connectorProbes({
    organizations: () => Promise.resolve(['tenant']),
    repository: {
      probeTargets: () => Promise.resolve([{ id: 'id', provider, version: 4 }]),
      claimProbe: () => Promise.resolve('lease'),
      recordIntegrationHealth: record,
    },
    verify: (org, id, _provider, signal) => client(org, 'probe', { action: 'verify', id }, signal),
    report: () => {
      throw Error('unexpected probe error');
    },
  });
  try {
    for (const status of [503, 401, 403, 404, 422, 0]) {
      vi.stubGlobal(
        'fetch',
        status
          ? vi.fn().mockResolvedValue(new Response(null, { status }))
          : vi.fn().mockRejectedValue(new TypeError('fetch failed')),
      );
      await monitor.tick();
      const last = record.mock.calls.at(-1)!;
      expect(last[2]).toBe('degraded');
      if (status === 503 || !status) expect(last[3]).toHaveProperty('transient', true);
      else expect(last[3]).not.toHaveProperty('transient');
    }
  } finally {
    await monitor.stop();
    vi.unstubAllGlobals();
  }
});

it('classifies transport errors without guessing from provider response text', () => {
  expect(isTransientProbeFailure(new DOMException('expired', 'TimeoutError'))).toBe(true);
  expect(isTransientProbeFailure(new Error('network', { cause: { code: 'ECONNREFUSED' } }))).toBe(true);
  expect(isTransientProbeFailure({ statusCode: 503 })).toBe(true);
  expect(isTransientProbeFailure({ status: 422, code: 'ETIMEDOUT' })).toBe(false);
  expect(isTransientProbeFailure(Error('invalid credentials'))).toBe(false);
});
