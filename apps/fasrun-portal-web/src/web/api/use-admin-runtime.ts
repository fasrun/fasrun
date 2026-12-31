import { useCallback, useEffect, useRef, useState } from 'react';
import type { PortalAuthSession } from '../../auth.js';
import { adminApi, type portalApi } from './portal-api.js';
import { sameAdminAccess } from '../config-window.js';
import type { Runtime } from './admin.js';

interface Snapshot {
  session: PortalAuthSession;
  runtime?: Runtime | undefined;
  lists: Awaited<ReturnType<typeof portalApi.adminLists>>;
}

export function useAdminRuntime(session: PortalAuthSession | undefined) {
  const [result, setResult] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const pending = useRef<AbortController | undefined>(undefined);
  const refresh = useCallback(async () => {
    if (!session || !session.permissions.includes('work.view')) return false;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    const api = adminApi(session);
    try {
      const [runtime, lists] = await Promise.all([
        session.permissions.includes('observe.view') && session.permissions.includes('schedule.dispatch')
          ? api.runtime(session, signal).catch(() => undefined)
          : undefined,
        api.adminLists(session, signal),
      ]);
      if (signal.aborted) return false;
      setResult({ session, runtime, lists });
      setFailed(false);
      return true;
    } catch {
      if (!signal.aborted) {
        setResult(undefined);
        setFailed(true);
      }
      return false;
    }
  }, [session]);
  useEffect(() => {
    setResult((prev) => (session && prev && sameAdminAccess(prev.session, session) ? prev : undefined));
    setFailed(false);
    void refresh();
    return () => pending.current?.abort();
  }, [refresh, session]);
  return {
    snapshot: session && result && sameAdminAccess(result.session, session) ? result : undefined,
    refresh,
    failed,
  };
}
