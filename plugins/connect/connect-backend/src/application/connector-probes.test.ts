import { expect, it, vi } from 'vitest';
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
