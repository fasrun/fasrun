// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi, afterEach } from 'vitest';
import { useExecutionScope, useExecutionRuntime } from './web/ExecutionScope.js';
import { TenantWorks } from './web/TenantWorks.js';
import { portalApi, type TenantData } from './web/api/portal-api.js';
import type { PortalAuthSession } from './auth.js';
import { proxyScope } from './config-scope.js';
import { RuntimeOverview } from './web/RuntimeOverview.js';
import { tracePath } from './web/ExecutionViews.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const teams = ['a', 'b'].map((teamId) => ({ teamId, name: '团队' + teamId, slug: teamId, roles: ['member' as const] }));
function session(role: 'member' | 'org_admin' | 'team_lead' | 'budget_admin'): PortalAuthSession {
  const wide = role === 'org_admin' || role === 'budget_admin';
  const org = {
    orgId: 'org',
    memberId: 'me',
    name: '组织',
    slug: 'org',
    timezone: 'Asia/Shanghai',
    memberName: '成员',
    orgRoles: wide ? [role] : [],
    allTeamsOption: role === 'team_lead',
    teams: role === 'team_lead' ? teams : teams.slice(0, 1),
  };
  return {
    authMode: 'oidc',
    provider: 'feishu',
    orgId: 'org',
    orgName: '组织',
    teamId: 'a',
    teamName: '团队a',
    user: { sub: 'ou_x', name: '成员', memberId: 'me', email: 'me@example.org' },
    roles: [role],
    permissions: [
      'work.view',
      ...(role === 'budget_admin'
        ? ['budget.release']
        : role === 'member'
          ? []
          : ['observe.view', 'schedule.dispatch']),
    ],
    scopes: {
      currentOrgId: 'org',
      currentTeamId: 'a',
      workbenchScopes: [org],
      adminScopes: wide ? [{ ...org, teams }] : [],
    },
  };
}
const el = document.createElement('div');
document.body.appendChild(el);
let root: ReturnType<typeof createRoot>;
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === text);
async function render(role: Parameters<typeof session>[0], path: string, query: string) {
  const base = session(role);
  const navigate = vi.fn();
  const calls: string[] = [];
  const post = vi.fn();
  const dispatch = role === 'team_lead' || role === 'org_admin';
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    calls.push(url);
    if (typeof init?.body === 'string') post(url, JSON.parse(init.body));
    const name = url.split('?')[0]!;
    const teamId = new Headers(init?.headers).get('x-fasrun-workbench-team') ?? base.teamId;
    const reply = (value: object) => Promise.resolve(Response.json(value));
    if (name.endsWith('/me/profile')) return reply({ member: { orgId: 'org', name: '成员' } });
    if (name.endsWith('/me/scopes')) return reply(base.scopes);
    if (name.endsWith('/me/permissions'))
      return reply({
        orgId: 'org',
        memberId: 'me',
        effective: { permissions: base.permissions.map((permission) => ({ permission, allowed: true })) },
      });
    if (name.endsWith('/workbench-summary')) return reply({ orgId: 'org', memberId: 'me', teamId });
    if (name.endsWith('/metrics/gates')) return reply({ sampleCount: 2, p95WaitMs: 8000, avgWaitMs: 6000 });
    if (name.endsWith('/traces'))
      return reply({
        items: [
          {
            orgId: 'org',
            teamId,
            workId: 'w1',
            traceId: 'tr1',
            status: 'error',
            startTimeMs: Date.now(),
            durationMs: 4,
            rootSpanName: 'run',
            workTitle: '真实链路',
            spanCount: 1,
          },
        ],
      });
    if (name.endsWith('/traces/tr1'))
      return reply({ orgId: 'org', teamId, traceId: 'tr1', spans: [], rootSpans: [], logs: [], auditEvents: [] });
    if (name.endsWith('/admin-runtime'))
      return reply({
        orgId: 'org',
        memberId: 'me',
        teamId,
        operational: dispatch,
        completedToday: 3,
        running: 2,
        waiting: 1,
        failed: 7,
        dispatchQueue: ['w1', 'w2'].map((id, i) => ({
          id,
          workId: id,
          workKey: id,
          workTitle: '工作' + id,
          canDispatch: dispatch,
          canObserve: dispatch,
          teamId,
          teamName: '团队' + teamId,
          traceId: 'tr1',
          released: i === 0,
          priority: 'P2',
          callMode: 'team_api',
          queueReason: 'concurrency_full',
          queuedDurationMs: 60000,
        })),
        escalations: [],
        teamBacklogs: [],
        capacities: [{ teamId, teamName: '团队' + teamId, pendingCount: 5, pendingLimit: 5, proactivePaused: true }],
        budgetReleases: [
          {
            id: 'b1',
            canDecide: true,
            workKey: 'w1',
            workTitle: '订单修复',
            teamName: '团队a',
            teamSpentUsd: 97,
            teamLimitUsd: 100,
            estimatedCostUsd: 5,
            triggerName: '陈月',
            reason: 'P1 不可降级',
          },
        ],
      });
    return reply({ items: [] });
  });
  vi.stubGlobal('fetch', fetch);
  root = createRoot(el);
  const data: TenantData = await portalApi.load(base, path, null, new AbortController().signal);
  function Page() {
    const scope = useExecutionScope(base, path, query, 0, false);
    const exec = useExecutionRuntime(scope, path, true, false);
    if (path === '/')
      return (
        <>
          {scope.filter}
          <RuntimeOverview scope={scope} exec={exec} data={data} navigate={navigate} />
        </>
      );
    return (
      <TenantWorks
        scope={scope}
        exec={exec}
        session={scope.session}
        data={data}
        path={path}
        destinationQuery={query}
        busy={false}
        workId={null}
        workTab="spec"
        onDirtyChange={vi.fn()}
        openConnections={vi.fn()}
        run={vi.fn()}
        refresh={vi.fn()}
        openWork={vi.fn()}
        navigate={navigate}
      />
    );
  }
  await act(async () => {
    root.render(<Page />);
    await Promise.resolve();
  });
  return { calls, navigate, post, selector: el.querySelector<HTMLSelectElement>('select[aria-label="团队筛选"]')! };
}
it('locks a single membership and hides scheduling actions', async () => {
  const { selector } = await render('member', '/works', 'tab=queue');
  expect(selector.disabled).toBe(true);
  expect(button('优先置顶')).toBeUndefined();
  expect(el.textContent).toContain('并发上限');
  expect(proxyScope(session('member'), { 'x-fasrun-workbench-team': 'b' })).toBeNull();
});
it('restricts pinning to non-leading rows and links to the exact trace', async () => {
  const { selector, navigate, post } = await render('team_lead', '/works', 'tab=queue&team=b');
  expect(selector.value).toBe('b');
  const pins = [...el.querySelectorAll('button')].filter((b) => b.textContent === '优先置顶');
  expect(pins.map((b) => b.disabled)).toEqual([true, false]);
  await act(async () => {
    pins[1]!.click();
    await Promise.resolve();
  });
  expect(post).toHaveBeenCalledWith('/api/orchestration/v1/dispatch/reorder', { orderedWorkIds: ['w2', 'w1'] });
  act(() => button('执行链路')!.click());
  expect(navigate).toHaveBeenCalledWith('/works?tab=traces&work=w1&trace=tr1&team=b');
});
it('loads gate metrics and the detail for the work inspector deep link', async () => {
  const { calls } = await render('team_lead', '/works', tracePath('w1', 'tr1').split('?')[1]!);
  expect(calls).toContain('/api/insight/v1/metrics/gates');
  expect(calls).toContain('/api/insight/v1/traces/tr1');
  expect(el.textContent).toContain('关卡等待 P95 8 秒');
});
it('includes all organization teams and routes dashboard KPIs with team selection', async () => {
  const { selector, navigate } = await render('org_admin', '/', 'team=b');
  expect([...selector.options].map((o) => o.value)).toEqual(['all', 'a', 'b']);
  expect(el.textContent).toContain('人工发起的工作不受影响');
  act(() => el.querySelector<HTMLButtonElement>('.ex-kpi')!.click());
  expect(navigate).toHaveBeenCalledWith('/works?tab=queue&team=b');
});
it.each(['approved', 'rejected'])('lets budget_admin submit %s with review notes', async (decision) => {
  const { post, selector } = await render('budget_admin', '/todos', 'filter=budget_release');
  expect(selector.options).toHaveLength(3);
  expect(el.textContent).toContain('P1 不可降级');
  expect(el.textContent).toContain('97%');
  const input = el.querySelector<HTMLTextAreaElement>('[aria-label="审批意见"]')!;
  act(() => {
    Reflect.set(HTMLTextAreaElement.prototype, 'value', '审核记录', input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    button(decision === 'approved' ? '批准放行' : '拒绝')!.click();
    await Promise.resolve();
  });
  expect(post).toHaveBeenCalledWith('/api/orchestration/v1/dispatch/budget-release', {
    releaseId: 'b1',
    decision,
    reason: '审核记录',
  });
});
