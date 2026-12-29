import { useEffect, useRef } from 'react';
const key = 'fasrun:scopes';
export function broadcastScopes(orgId: string) {
  try {
    const channel = new BroadcastChannel(key);
    channel.postMessage(orgId);
    channel.close();
  } catch {
    try {
      localStorage.setItem(key, JSON.stringify({ orgId, time: Date.now() }));
    } catch {
      /* Storage may be disabled. */
    }
  }
}
export function useScopeSync(orgId: string, enabled: boolean, refresh: () => Promise<void>) {
  const current = useRef(refresh);
  current.current = refresh;
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now(),
      pending = false,
      again = false,
      disposed = false;
    const sync = () => {
      if (pending) {
        again = true;
        return;
      }
      pending = true;
      last = Date.now();
      void current
        .current()
        .catch(() => undefined)
        .finally(() => {
          pending = false;
          if (again && !disposed) {
            again = false;
            sync();
          }
        });
    };
    const visible = () => {
      if (document.visibilityState === 'visible' && Date.now() - last >= 300000) sync();
    };
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(key);
      channel.onmessage = (e) => {
        if (e.data === orgId) sync();
      };
    } catch {
      /* Fall back to storage notifications. */
    }
    const storage = (e: StorageEvent) => {
      if (e.key === key && e.newValue) {
        try {
          if ((JSON.parse(e.newValue) as { orgId?: unknown } | null)?.orgId === orgId) sync();
        } catch {
          /* Ignore malformed signals. */
        }
      }
    };
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', visible);
    return () => {
      disposed = true;
      channel?.close();
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [orgId, enabled]);
}
