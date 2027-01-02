import { Select } from '@fasrun/ui';
import { useMemo, useState, useEffect, useCallback } from 'react';
import type { PortalAuthSession } from '../auth.js';
import { portalApi, workbenchApi } from './api/portal-api.js';
import type { Runtime } from './api/admin.js';

export function workbenchTeams(session: PortalAuthSession) {
  const org = session.scopes.workbenchScopes.find((o) => o.orgId === session.orgId);
  const wide = org?.orgRoles.some((role) => ['operator', 'org_admin', 'budget_admin'].includes(role)) ?? false;
  const admin = wide ? session.scopes.adminScopes.find((o) => o.orgId === session.orgId)?.teams : [];
  const teams = [...new Map([...(admin ?? []), ...(org?.teams ?? [])].map((t) => [t.teamId, t])).values()];
  return { wide, teams };
}

export interface ExecutionScope {
  session: PortalAuthSession;
  api: typeof portalApi;
  filter: React.ReactElement;
  token: string;
  teams: ReturnType<typeof workbenchTeams>['teams'];
  href: (path: string) => string;
}
export function useExecutionScope(
  base: PortalAuthSession,
  path: string,
  query: string,
  revision: number,
  sync: boolean,
): ExecutionScope {
  const enabled = [
    '/',
    '/works',
    '/works/detail',
    '/works/new',
    '/todos',
    '/machines',
    '/insights/costs',
    '/insights/analytics',
    '/insights/activity',
    '/repos',
    '/specs',
    '/knowledge',
  ].includes(path);
  const { wide, teams } = workbenchTeams(base);
  const key = JSON.stringify([base.orgId, base.teamId, base.user.memberId, path, revision, query]);
  const [selection, setSelection] = useState<{ key: string; id: string }>();
  const params = new URLSearchParams(sync ? window.location.search : query);
  const requested = !sync && selection?.key === key ? selection.id : params.get('team');
  const selected = teams.find((t) => t.teamId === requested);
  const canChoose = wide || teams.length > 1;
  const teamId = enabled ? (selected?.teamId ?? (requested === 'all' && canChoose ? null : base.teamId)) : base.teamId;
  const label = teams.find((t) => t.teamId === teamId)?.name ?? null;
  const session = useMemo(
    () => (base.teamId === teamId ? base : { ...base, teamId, teamName: label }),
    [base, teamId, label],
  );
  const api = useMemo(() => (enabled ? workbenchApi(session) : portalApi), [session, enabled]);
  const token = teamId ?? (canChoose ? 'all' : (teams[0]?.teamId ?? 'all'));
  const filter = (
    <label className="ex-team">
      团队
      <Select
        native
        aria-label="团队筛选"
        value={token}
        disabled={!canChoose || !teams.length}
        onChange={(event) => {
          const id = event.target.value;
          setSelection({ key, id });
          if (sync) {
            const url = new URL(window.location.href);
            url.searchParams.set('team', id);
            window.history.replaceState(window.history.state, '', url);
          }
        }}
      >
        {(canChoose || !teams.length) && (
          <option value="all">{wide ? '全部团队' : teams.length ? '全部可见团队' : '暂无团队'}</option>
        )}
        {teams.map((t) => (
          <option key={t.teamId} value={t.teamId}>
            {t.name}
          </option>
        ))}
      </Select>
    </label>
  );
  const href = (path: string) => path + (path.includes('?') ? '&' : '?') + 'team=' + encodeURIComponent(token);
  return { session, api, filter, href, teams, token };
}

export function useExecutionRuntime(scope: ExecutionScope, path: string, enabled: boolean, auto: boolean) {
  const { api, session } = scope;
  const [revision, bump] = useState(0);
  const refresh = useCallback(() => bump((v) => v + 1), []);
  const [result, set] = useState<{ session: PortalAuthSession; runtime?: Runtime; error?: string }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let pending = false;
    async function read() {
      if (pending) return;
      pending = true;
      try {
        const runtime = await api.runtime(session, controller.signal, path === '/' ? 'home' : 'list');
        if (!controller.signal.aborted) set({ session, runtime });
      } catch {
        if (!controller.signal.aborted) set({ session, error: '运行数据加载失败，请刷新重试。' });
      } finally {
        pending = false;
      }
    }
    void read();
    const interval = auto
      ? setInterval(() => {
          if (!document.hidden) void read();
        }, 30000)
      : undefined;
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [session, api, path, revision, enabled, auto]);
  const current = result?.session === session && enabled ? result : undefined;
  return { runtime: current?.runtime, error: current?.error, refresh };
}
export type ExecutionRuntime = ReturnType<typeof useExecutionRuntime>;
