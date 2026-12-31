import { it, expect, vi } from 'vitest';
import { wakeQueuedRuns } from './work-lifecycle.js';
it('logs a failed retry and continues in priority order without bypassing holds', async () => {
  const warn = vi.fn();
  const retry = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const rows = ['a', 'b', 'c'].map((id) => ({
    id,
    workId: id,
    queueReason: id === 'b' ? ('budget_hold' as const) : null,
  }));
  await wakeQueuedRuns('org', rows, retry, warn);
  expect(retry.mock.calls).toEqual([[rows[0]], [rows[2]]]);
  expect(warn).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org', runId: 'a', workId: 'a' }));
});
