// @vitest-environment happy-dom
import { vi, it, expect } from 'vitest';
import { scheduleLogin } from './web/api/login.js';
it('attempts silent renewal before showing the one-minute draft preservation warning', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  const warning = vi.fn();
  window.addEventListener('fasrun:session-expiring', warning);
  try {
    scheduleLogin(300000);
    await vi.advanceTimersByTimeAsync(180000);
    expect(fetch).toHaveBeenCalledWith('/auth/refresh', expect.objectContaining({ method: 'POST' }));
    expect(warning).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60000);
    expect(warning).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('fasrun:session-expiring', warning);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
