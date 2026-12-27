// @vitest-environment happy-dom
import { vi, it, expect } from 'vitest';
import { dismissSessionWarning, scheduleLogin, sessionWarning } from './web/api/login.js';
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
    expect(sessionWarning()).toBe(true);
    dismissSessionWarning();
    expect(sessionWarning()).toBe(false);
  } finally {
    window.removeEventListener('fasrun:session-expiring', warning);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('allows a real refresh attempt during the last minute', async () => {
  vi.useFakeTimers();
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { headers: { 'x-fasrun-session-ttl-ms': '300000' } })),
  );
  try {
    scheduleLogin(52000);
    await vi.advanceTimersByTimeAsync(10);
    expect(timeout).toHaveBeenCalledWith(10000);
  } finally {
    timeout.mockRestore();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('rechecks a failed exchange before interrupting an active session', async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(new Response(null, { headers: { 'x-fasrun-session-ttl-ms': '300000' } }));
  vi.stubGlobal('fetch', fetch);
  try {
    scheduleLogin(300000);
    await vi.advanceTimersByTimeAsync(240000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sessionWarning()).toBe(false);
    await vi.advanceTimersByTimeAsync(180000);
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('renews short-lived access tokens and warns only when the session itself can no longer renew', async () => {
  vi.useFakeTimers();
  const response = (renewable: boolean) =>
    new Response(null, {
      headers: { 'x-fasrun-session-ttl-ms': '45000', 'x-fasrun-session-renewable': String(renewable) },
    });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response(false)));
  try {
    scheduleLogin(45000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sessionWarning()).toBe(false);
    await vi.advanceTimersByTimeAsync(22000);
    expect(sessionWarning()).toBe(true);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
