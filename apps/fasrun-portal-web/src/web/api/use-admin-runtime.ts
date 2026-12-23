import { useCallback, useEffect, useRef, useState } from 'react';
import type { PortalAuthSession } from '../../auth.js';
import { portalApi, type WorkbenchSummary } from './portal-api.js';
import type { Runtime } from './admin.js';

interface Snapshot {
  session: PortalAuthSession;
  summary: WorkbenchSummary;
  runtime?: Runtime | undefined;
  lists: Awaited<ReturnType<typeof portalApi.adminLists>>;
  latency: number;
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
    const start = performance.now();
    try {
      const [summary, runtime, lists] = await Promise.all([
        portalApi.summary(signal),
        session.permissions.includes('observe.view') && session.permissions.includes('schedule.dispatch')
          ? portalApi.runtime(session, signal).catch(() => undefined)
          : undefined,
        portalApi.adminLists(session, signal),
      ]);
      if (signal.aborted) return false;
      if (
        summary.orgId !== session.orgId ||
        summary.teamId !== session.teamId ||
        summary.memberId !== session.user.memberId
      )
        throw Error('scope');
      setResult({ session, summary, runtime, lists, latency: Math.round(performance.now() - start) });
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
    setResult(undefined);
    setFailed(false);
    void refresh();
    return () => pending.current?.abort();
  }, [refresh]);
  return { snapshot: session && result?.session === session ? result : undefined, refresh, failed };
}
