import { useCallback, useEffect, useRef, useState } from 'react';
import type { PortalAuthSession } from '../../auth.js';
import { portalApi, type WorkbenchSummary } from './portal-api.js';
import type { Runtime } from './admin.js';

interface Snapshot {
  session: PortalAuthSession;
  summary: WorkbenchSummary;
  runtime?: Runtime | undefined;
  lists: Awaited<ReturnType<typeof portalApi.adminLists>>;
}

export function useAdminRuntime(session: PortalAuthSession | undefined) {
  const [result, setResult] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const pending = useRef<AbortController | undefined>(undefined);
  // Measure the portal → Core readiness round trip independently of tenant data and execution nodes.
  const [cluster, setCluster] = useState<{ status: 'healthy' | 'degraded' | 'offline'; latency?: number }>();
  const probe = useRef<AbortController | undefined>(undefined);
  const checkCluster = useCallback(async () => {
    probe.current?.abort();
    const controller = new AbortController();
    probe.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    const start = performance.now();
    try {
      const response = await fetch('/portal-ready', {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (probe.current !== controller) return;
      const status = response.status === 204 ? 'healthy' : 'degraded';
      setCluster({ status, latency: Math.round(performance.now() - start) });
      return status;
    } catch {
      if (probe.current !== controller) return;
      setCluster({ status: 'offline' });
      return 'offline';
    } finally {
      window.clearTimeout(timeout);
      if (probe.current === controller) probe.current = undefined;
    }
  }, []);
  const refresh = useCallback(async () => {
    if (!session || !session.permissions.includes('work.view')) return false;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    void checkCluster();
    try {
      const [summary, runtime, lists] = await Promise.all([
        portalApi.summary(signal, session),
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
      setResult({ session, summary, runtime, lists });
      setFailed(false);
      return true;
    } catch {
      if (!signal.aborted) {
        setResult(undefined);
        setFailed(true);
      }
      return false;
    }
  }, [session, checkCluster]);
  useEffect(() => {
    setResult(undefined);
    setFailed(false);
    setCluster(undefined);
    void refresh();
    const online = () => void checkCluster();
    if (session?.permissions.includes('work.view')) window.addEventListener('online', online);
    return () => {
      window.removeEventListener('online', online);
      pending.current?.abort();
      probe.current?.abort();
      probe.current = undefined;
    };
  }, [refresh, session, checkCluster]);
  return {
    snapshot: session && result?.session === session ? result : undefined,
    refresh,
    failed,
    cluster,
    checkCluster,
  };
}
