import { executionRedirect } from './execution-redirect.js';
import {
  DEFAULT_ORGANIZATION_EXECUTION_POLICY,
  OrgExecutionPolicyPage,
  TeamExecutionPolicyPage,
  type TeamExecutionPolicyResponse,
} from '@fasrun/plugin-orchestration-web';
// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi, afterEach } from 'vitest';
import { useExecutionScope, useExecutionRuntime } from './web/ExecutionScope.js';
import { TenantWorks } from './web/TenantWorks.js';
import { portalApi, workbenchApi, type TenantData } from './web/api/portal-api.js';
import type { PortalAuthSession } from './auth.js';
import { proxyScope } from './config-scope.js';
import { WorkbenchPluginCards } from './web/WorkbenchPluginCards.js';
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
        ? ['budget.release', 'cost.view']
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === text);
async function render(
  role: Parameters<typeof session>[0],
  path: string,
  query: string,
  mixed?: 'operator' | 'org_auditor',
  pluginMode?: 'review' | 'approve' | 'self' | 'cards',
) {
  const original = {
    ...session(role),
    ...(pluginMode
      ? {
          permissions:
            pluginMode === 'cards'
              ? ['work.view', 'plugin.approve']
              : pluginMode === 'approve'
                ? ['plugin.approve']
                : ['plugin.security_review'],
        }
      : {}),
  };
  const base: PortalAuthSession = mixed
    ? {
        ...original,
        roles: [mixed],
        scopes: {
          ...original.scopes,
          workbenchScopes: original.scopes.workbenchScopes.map((o) => ({
            ...o,
            orgRoles: [mixed],
            teams: o.teams.map((t) => ({ ...t, roles: [mixed === 'operator' ? 'team_lead' : 'member'] })),
          })),
        },
      }
    : original;
  const navigate = vi.fn();
  const calls: string[] = [];
  const post = vi.fn();
  const dispatch = role === 'team_lead' || role === 'org_admin';
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    calls.push(url);
    if (typeof init?.body === 'string') post(url, JSON.parse(init.body));
    const name = url.split('?')[0]!;
    const selected = new Headers(init?.headers).get('x-fasrun-workbench-team') ?? base.teamId;
    const teamId = selected === 'all' ? null : selected;
    const reply = (value: object) => Promise.resolve(Response.json(value));
    if (name.endsWith('/plugins/requests'))
      return reply({
        items: [
          {
            id: 'r1',
            pluginName: 'pager',
            orgId: 'org',
            publisher: 'Fasrun 官方',
            targetVersion: '1.0.0',
            source: 'offline_bundle',
            artifactRef: 'pager.json',
            runtimeMode: 'wasm_sandbox',
            createdAt: new Date().toISOString(),
            manifest: {
              displayName: '值班联动',
              permissionPoints: [{ code: 'pager.sync', suggestedRoles: ['team_lead'] }],
            },
            permissionDiff: {
              addedPlatformServices: ['gateway'],
              addedOutboundDomains: ['api.pagerduty.com'],
              addedDataCategories: ['work'],
              addedPermissionPoints: ['pager.sync'],
            },
            status: pluginMode === 'approve' ? 'security_reviewed' : 'pending_security_review',
            requestedBy: pluginMode === 'self' ? 'me' : 'other',
            requestedByName: '陈星',
          },
        ],
      });
    if (name.endsWith('/workbench-cards'))
      return reply({
        items:
          pluginMode === 'cards'
            ? [
                {
                  id: 'c',
                  pluginName: 'fasrun.builtin.custom-workbench-card',
                  title: teamId + '公告',
                  quickLinks: [
                    { label: '值班', url: 'https://example.org' },
                    { label: '队列', url: '/works?tab=queue' },
                  ],
                },
                {
                  id: 'r',
                  pluginName: 'fasrun.builtin.release-readiness',
                  title: '发布就绪度评估卡片',
                  warnChangedFiles: 30,
                },
              ]
            : [],
      });
    if (name.endsWith('/me/profile')) return reply({ member: { orgId: 'org', name: '成员' } });
    if (name.endsWith('/me/scopes')) return reply(base.scopes);
    if (name.endsWith('/me/permissions')) {
      const target = new URL(url, 'https://example.org').searchParams.get('teamId');
      if (mixed) {
        const grants = target
          ? mixed === 'operator'
            ? ['work.view', 'cost.view', 'budget.release']
            : ['work.view']
          : [mixed === 'operator' ? 'observe.view' : 'audit.view'];
        return reply({
          orgId: 'org',
          memberId: 'me',
          effective: {
            roles: target ? undefined : [mixed],
            permissions: grants.map((permission) => ({ permission, allowed: true })),
          },
        });
      }
      const scoped = role === 'team_lead' || role === 'member';
      const roles = scoped && !target ? [] : [role];
      const permissions = !roles.length
        ? []
        : role === 'team_lead'
          ? [...base.permissions, 'automation.manage']
          : base.permissions;
      return reply({
        orgId: 'org',
        memberId: 'me',
        effective: { roles, permissions: permissions.map((permission) => ({ permission, allowed: true })) },
      });
    }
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
        budgets: role === 'budget_admin' ? [{ teamId: 'a', spent: 95.2, limit: 100 }] : [],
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
          { id: 'b2', canDecide: true, workKey: 'w2', workTitle: '第二笔放行', teamName: '团队a', reason: '超出上限' },
        ].slice(post.mock.calls.length),
      });
    return reply({ items: [] });
  });
  vi.stubGlobal('fetch', fetch);
  root = createRoot(el);
  const all = new URLSearchParams(query).get('team') === 'all';
  const current = all ? { ...base, teamId: null, teamName: null } : base;
  const client = all ? workbenchApi(current) : portalApi;
  const data: TenantData = await client.load(current, path, null, new AbortController().signal);
  function Page({ snapshot = data }: { snapshot?: TenantData }) {
    const scope = useExecutionScope(base, path, query, 0, false);
    const exec = useExecutionRuntime(scope, path, true, false);
    if (path === '/machines') return scope.filter;
    if (path === '/')
      return (
        <>
          {scope.filter}
          <WorkbenchPluginCards scope={scope} data={snapshot} navigate={navigate} />
          <RuntimeOverview scope={scope} exec={exec} data={snapshot} navigate={navigate} />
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
  return {
    calls,
    navigate,
    post,
    data,
    current,
    client,
    showSnapshot: (snapshot: TenantData) => act(() => root.render(<Page snapshot={snapshot} />)),
    selector: el.querySelector<HTMLSelectElement>('select[aria-label="团队筛选"]')!,
  };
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
  const { post, selector } = await render('budget_admin', '/todos', 'filter=budget_release&release=b1');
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
  expect(el.querySelector('article h2')?.textContent).toContain('第二笔放行');
  await act(async () => {
    button('拒绝')!.click();
    await Promise.resolve();
  });
  expect(el.querySelector('.ib-list')?.textContent).toContain('暂无待审批的超预算放行');
});

it.each(['/', '/works', '/todos', '/machines'])('unions team-only grants for all visible teams on %s', async (path) => {
  const { selector, data, calls, client, current } = await render('team_lead', path, 'team=all&tab=queue');
  expect(selector.value).toBe('all');
  expect(data.permissions).toEqual(new Set(['work.view', 'observe.view', 'schedule.dispatch', 'automation.manage']));
  for (const suffix of ['', '?teamId=a']) expect(calls).toContain('/api/identity/v1/me/permissions' + suffix);
  if (path === '/works') {
    expect(el.textContent).toContain('优先置顶');
    await client.refreshWorks(current, data, new AbortController().signal);
    expect(calls.filter((c) => c.endsWith('/me/permissions?teamId=b'))).toHaveLength(0);
    expect(calls.filter((c) => c.endsWith('/me/permissions?teamId=a'))).toHaveLength(2);
  }
  if (path === '/machines') expect(data.machines).toBeDefined();
});
it('opens team budgets without usage insight permission and formats currency', async () => {
  const { navigate } = await render('budget_admin', '/', 'team=all');
  expect(el.querySelectorAll('.ex-kpi')).toHaveLength(5);
  const budget = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('$95.20 / $100.00'));
  act(() => budget!.click());
  expect(navigate).toHaveBeenCalledWith('/admin/team/budgets?team=a');
});
it('searches outside the default trace time window using the team name from memberships', async () => {
  const { calls, client, current } = await render('team_lead', '/works', 'tab=traces');
  const input = el.querySelector<HTMLInputElement>('input[placeholder*="Trace ID"]')!;
  act(() => {
    Reflect.set(HTMLInputElement.prototype, 'value', 'WRK-1001', input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
  expect(calls).toContain('/api/insight/v1/traces?teamId=a&q=WRK-1001');
  expect(
    (await client.searchTraces(current, { key: 'traceId', value: 'tr1' }, new AbortController().signal))[0]?.teamName,
  ).toBe('团队a');
});

it.each(['/', '/todos', '/machines'])('re-reads the URL after sidebar navigation to %s', (path) => {
  const base = session('team_lead');
  function Selector({ revision }: { revision: number }) {
    return useExecutionScope(base, path, '', revision, true).filter;
  }
  const previous = window.location.href;
  root = createRoot(el);
  try {
    window.history.replaceState(null, '', path);
    act(() => root.render(<Selector revision={1} />));
    const select = el.querySelector('select')!;
    act(() => {
      select.value = 'all';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(window.location.search).toBe('?team=all');
    expect(select.value).toBe('all');
    window.history.replaceState(null, '', path);
    act(() => root.render(<Selector revision={2} />));
    expect(select.value).toBe('a');
  } finally {
    window.history.replaceState(null, '', previous);
  }
});

it.each(['operator', 'org_auditor'] as const)(
  'merges organization and team permissions for %s on team=all',
  async (role) => {
    const { data, client, current } = await render('team_lead', '/works', 'team=all', role);
    expect(data.permissions).toEqual(
      new Set(
        role === 'operator'
          ? ['observe.view', 'work.view', 'budget.release', 'cost.view']
          : ['audit.view', 'work.view'],
      ),
    );
    await client.refreshWorks(current, data, new AbortController().signal);
  },
);

function teamStrategy(canEdit: boolean) {
  const result: TeamExecutionPolicyResponse = {
    policy: {
      teamMaxConcurrency: null,
      defaultEnvTemplateId: null,
      defaultPriority: 'P2',
      budgetDowngradeExemptP1: true,
      l1EscalationMinutes: 30,
      l2EscalationMinutes: 60,
      preferredNodeLabels: ['linux'],
      effectiveTeamMaxConcurrency: 4,
      inheritsTeamMaxConcurrency: true,
    },
    canEditPendingLimit: false,
    effective: {
      maxPendingDecisions: 5,
      l1EscalationMinutes: 30,
      l2EscalationMinutes: 60,
      budgetDowngradeExemptP1: false,
    },
    orgBaseline: {
      envTemplates: [
        { id: 'env_test', name: '研发模板', templateCode: 'ENV-002', version: 2, executorChain: ['codex'] },
      ],
      ...DEFAULT_ORGANIZATION_EXECUTION_POLICY,
      orgMaxConcurrency: 8,
      allowP1BudgetExempt: false,
      maxPendingDecisionsCap: 5,
      defaultTeamMaxConcurrency: 4,
      nodeVersionPolicy: { minSupportedVersion: '1.0', recommendedVersion: '2.0', maxSupportedVersion: '3.0' },
    },
    pendingDecisionLimit: { memberCount: 3, defaultMaxPendingDecisions: 15, maxPendingDecisions: 13 },
    canEdit,
  };
  return result;
}

async function renderTeamStrategy(result: TeamExecutionPolicyResponse) {
  vi.useFakeTimers();
  const navigate = vi.fn();
  const load = vi.fn().mockResolvedValue(result);
  const save = vi.fn().mockResolvedValue(result);
  const notify = vi.fn();
  const toast = vi.fn();
  root = createRoot(el);
  await act(async () => {
    root.render(
      <TeamExecutionPolicyPage
        teamId="a"
        api={{ loadExecutionPolicy: load, saveExecutionPolicy: save }}
        toast={toast}
        navigate={navigate}
        notify={notify}
      />,
    );
    await Promise.resolve();
  });
  return { load, save, notify, navigate, toast };
}

function inputPolicy(id: string, value: string) {
  const input = el.querySelector<HTMLInputElement>('#ep-' + id)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
}
async function advance(ms = 500) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
it('saves the team template and restores live organization inheritance on group reset', async () => {
  const data = teamStrategy(true);
  data.policy.preferredNodeLabels = [];
  const { save } = await renderTeamStrategy(data);
  save.mockResolvedValueOnce({ ...data, policy: { ...data.policy, defaultEnvTemplateId: 'env_test' } });
  const picker = el.querySelector<HTMLButtonElement>('#ep-template')!;
  expect(picker.textContent).toContain('继承组织默认');
  act(() => picker.click());
  const template = [...el.querySelectorAll<HTMLElement>('[role=option]')].find((o) =>
    o.textContent?.includes('研发模板（ENV-002 · v2）'),
  );
  act(() => template!.click());
  await advance();
  expect(save).toHaveBeenCalledWith('a', { defaultEnvTemplateId: 'env_test' });
  act(() => el.querySelector<HTMLButtonElement>('[aria-label="重置并发与队列默认值"]')!.click());
  await advance();
  expect(save).toHaveBeenLastCalledWith('a', { defaultEnvTemplateId: null });
  expect(picker.textContent).toContain('继承组织默认');
});

it('filters priorities without saving search text and commits only a confirmed choice', async () => {
  const { save } = await renderTeamStrategy(teamStrategy(true));
  const priority = el.querySelector<HTMLInputElement>('#ep-priority')!;
  const press = (key: string) =>
    act(() => {
      priority.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
  act(() => priority.focus());
  inputPolicy('priority', 'p3');
  expect(el.querySelector('[role=listbox]')?.textContent).toBe('P3');
  act(() => el.querySelector<HTMLButtonElement>('.fr-select-clear')!.click());
  expect(el.querySelectorAll('[role=option]')).toHaveLength(3);
  expect(el.querySelector('[aria-selected=true]')?.textContent).toBe('P2');
  press('Escape');
  expect(priority.value).toBe('P2');
  await advance();
  expect(save).not.toHaveBeenCalled();
  press('ArrowDown');
  press('ArrowDown');
  press('Enter');
  await advance();
  expect(save).toHaveBeenCalledExactlyOnceWith('a', { defaultPriority: 'P3' });
});

it('debounces policy stepper edits and disables inherited and unauthorized controls', async () => {
  const { save } = await renderTeamStrategy(teamStrategy(true));
  for (const id of ['ep-concurrency', 'ep-pending']) {
    expect(el.querySelectorAll('button[aria-controls="' + id + '"]:disabled')).toHaveLength(2);
  }
  const up = el.querySelector<HTMLButtonElement>('button[aria-controls="ep-l1"][aria-label="增加"]')!;
  act(() => up.click());
  act(() => up.click());
  await advance(499);
  expect(save).not.toHaveBeenCalled();
  await advance(1);
  expect(save).toHaveBeenCalledExactlyOnceWith('a', { l1EscalationMinutes: 32 });
});

it('clears only the pending node label and commits separated labels when leaving the control', async () => {
  const { save } = await renderTeamStrategy(teamStrategy(true));
  const tag = inputPolicy('labels', 'AI');
  const count = el.querySelector('#ep-label-count')!;
  expect(count.textContent).toBe('2/64');
  const clear = el.querySelector<HTMLButtonElement>('[aria-label="清空标签输入"]')!;
  act(() => {
    tag.focus();
    clear.focus();
    clear.click();
  });
  await advance();
  expect(document.activeElement).toBe(tag);
  expect(tag.value).toBe('');
  expect(count.textContent).toBe('0/64');
  expect(el.querySelector('.ep-tags')?.textContent).toContain('linux');
  expect(save).not.toHaveBeenCalled();
  inputPolicy('labels', 'gpu、pay-runner');
  act(() => tag.blur());
  await advance();
  expect(save).toHaveBeenCalledExactlyOnceWith('a', { preferredNodeLabels: ['linux', 'gpu', 'pay-runner'] });
});

it.each([true, false])('renders only team strategy and honors canEdit=%s', async (canEdit) => {
  const result = teamStrategy(canEdit);
  const { navigate, save, toast, load } = await renderTeamStrategy(result);
  expect(el.querySelectorAll('fieldset')).toHaveLength(5);
  expect(el.querySelector('table')).toBeNull();
  expect([...el.querySelectorAll('.ep-group-heading > span')].map((group) => group.textContent)).toEqual([
    '并发与队列默认值',
    '待决定积压阈值',
    '预算降级与超预算豁免',
    '超时升级规则与节点版本基线',
    '自动探索与棘轮策略',
  ]);
  expect(el.querySelectorAll('.ep-fields .ep-columns')).toHaveLength(5);
  expect(el.textContent).toContain('推荐版本 2.0');
  expect(el.textContent).toContain('当前受组织上限钳制为 5');
  expect(el.textContent).toContain('已由组织执行策略全局禁用');
  expect(el.querySelector<HTMLInputElement>('[role=switch]')!.disabled).toBe(true);
  expect(el.querySelector<HTMLInputElement>('[type=number][value="13"]')!.disabled).toBe(true);
  expect(el.querySelector<HTMLInputElement>('#ep-priority')!.disabled).toBe(!canEdit);
  expect(el.querySelector('header nav, footer, form')).toBeNull();
  expect(button('保存')).toBeUndefined();
  button('配置团队月度预算')!.click();
  expect(navigate).toHaveBeenCalledWith('/admin/team/budgets?team=a');
  const resets = el.querySelectorAll<HTMLButtonElement>('legend button');
  expect(resets).toHaveLength(canEdit ? 5 : 0);
  resets.forEach((button) => {
    expect(button.dataset.fasrunButtonVariant).toBe('ghost');
    expect(button.dataset.buttonSize).toBe('md');
    expect(button.style.color).toBe('');
  });
  if (!canEdit) {
    expect(el.querySelector('fieldset')!.disabled).toBe(true);
    return;
  }
  expect(resets[1]!.disabled).toBe(true);
  expect(resets[2]!.disabled).toBe(true);
  const tag = inputPolicy('labels', 'linux');
  act(() => {
    tag.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
  await advance();
  expect(save).not.toHaveBeenCalled();
  expect(tag.value).toBe('');
  act(() => el.querySelector<HTMLInputElement>('[type=checkbox]')!.click());
  inputPolicy('concurrency', '9');
  await advance();
  expect(el.querySelector('[role=alert]')?.textContent).toContain('不得超过组织上限 8');
  expect(save).not.toHaveBeenCalled();
  save.mockResolvedValueOnce({ ...result, policy: { ...result.policy, teamMaxConcurrency: 3 } });
  inputPolicy('concurrency', '2');
  const input = inputPolicy('concurrency', '3');
  await advance(499);
  expect(save).not.toHaveBeenCalled();
  await advance(1);
  expect(save).toHaveBeenCalledExactlyOnceWith('a', { teamMaxConcurrency: 3 });
  expect(toast).toHaveBeenCalledWith({ id: 'execution-policy-a', tone: 'success', message: '团队执行策略已保存' });
  expect(el.querySelector('#ep-concurrency')).toBe(input);
  expect(input.value).toBe('3');
  act(() => resets[0]!.click());
  await advance();
  expect(save).toHaveBeenLastCalledWith('a', { teamMaxConcurrency: null, preferredNodeLabels: [] });
  expect(load).toHaveBeenCalledTimes(1);
});

it('resets just the selected group within organization limits and keeps other invalid inputs', async () => {
  const result = teamStrategy(true);
  result.canEditPendingLimit = true;
  result.orgBaseline.allowP1BudgetExempt = true;
  result.policy.budgetDowngradeExemptP1 = false;
  result.policy.l1EscalationMinutes = 10;
  result.policy.l2EscalationMinutes = 20;
  const { save, load } = await renderTeamStrategy(result);
  const resets = el.querySelectorAll<HTMLButtonElement>('legend button');
  const l1 = inputPolicy('l1', '25');
  await advance();
  expect(save).not.toHaveBeenCalled();
  expect(el.textContent).toContain('L2 升级宽限必须大于 L1');
  act(() => resets[1]!.click());
  await advance();
  expect(save).toHaveBeenLastCalledWith('a', { maxPendingDecisions: 5 });
  act(() => resets[2]!.click());
  await advance();
  expect(save).toHaveBeenLastCalledWith('a', { budgetDowngradeExemptP1: true });
  expect(l1.value).toBe('25');
  act(() => resets[3]!.click());
  await advance();
  expect(save).toHaveBeenLastCalledWith('a', { l1EscalationMinutes: 30, l2EscalationMinutes: 60 });
  expect(save).toHaveBeenCalledTimes(3);
  expect(load).toHaveBeenCalledTimes(1);
});

it('saves only the latest draft after a slow write and retries failed fields without reloading', async () => {
  const result = teamStrategy(true);
  const { save, load, toast } = await renderTeamStrategy(result);
  const first = Promise.withResolvers<TeamExecutionPolicyResponse>();
  save.mockReturnValueOnce(first.promise).mockRejectedValueOnce(new Error('保存失败'));
  const l1 = inputPolicy('l1', '12');
  await advance();
  expect(toast).not.toHaveBeenCalled();
  inputPolicy('l1', '13');
  await advance();
  expect(el.textContent).not.toContain('正在保存');
  expect(toast).toHaveBeenCalledWith({ id: 'execution-policy-a', tone: 'loading', message: '保存中', closable: false });
  expect(save).toHaveBeenCalledExactlyOnceWith('a', { l1EscalationMinutes: 12 });
  await act(async () => {
    first.resolve({ ...result, policy: { ...result.policy, l1EscalationMinutes: 12 } });
    await first.promise;
  });
  expect(l1.value).toBe('13');
  await advance();
  expect(save).toHaveBeenLastCalledWith('a', { l1EscalationMinutes: 13 });
  expect(el.querySelector('[role=alert]')?.textContent).toContain('保存失败');
  expect(l1.value).toBe('13');
  save.mockResolvedValueOnce({ ...result, policy: { ...result.policy, l1EscalationMinutes: 13 } });
  act(() => button('重试')!.click());
  await advance();
  expect(save).toHaveBeenCalledTimes(3);
  expect(toast).toHaveBeenLastCalledWith({ id: 'execution-policy-a', tone: 'success', message: '团队执行策略已保存' });
  expect(el.querySelector('[role=alert]')).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
  expect(el.querySelector('#ep-l1')).toBe(l1);
});

async function renderOrgStrategy(canEdit = true) {
  vi.useFakeTimers();
  const result = {
    policy: { ...DEFAULT_ORGANIZATION_EXECUTION_POLICY, autopilot: { enabled: false, maxIterationsCap: 12 } },
    platformBaseline: {
      platformMaxConcurrency: 500,
      defaultConcurrency: { orgMaxConcurrency: 24, defaultTeamMaxConcurrency: 6 },
      nodeVersionPolicy: { minSupportedVersion: '0.1.0', maxSupportedVersion: '2.0.0' },
    },
    canEdit,
  };
  const save = vi.fn().mockResolvedValue(result);
  const load = vi.fn().mockResolvedValue(result);
  const notify = vi.fn();
  const markDirty = vi.fn();
  root = createRoot(el);
  await act(async () => {
    root.render(
      <OrgExecutionPolicyPage
        navigate={vi.fn()}
        notify={notify}
        markDirty={markDirty}
        api={{ loadOrgExecutionPolicy: load, saveOrgExecutionPolicy: save }}
      />,
    );
    await Promise.resolve();
  });
  return { result, save, load, notify, markDirty };
}

it.each([true, false])(
  'uses the shared policy editor and autosaves organization changes with canEdit=%s',
  async (canEdit) => {
    const { save, load, notify, result, markDirty } = await renderOrgStrategy(canEdit);
    expect(el.querySelectorAll('.ep-fields .ep-columns')).toHaveLength(5);
    expect(el.querySelector('form, footer, table')).toBeNull();
    expect(el.querySelectorAll('legend button')).toHaveLength(canEdit ? 5 : 0);
    expect(el.querySelector('fieldset')!.disabled).toBe(!canEdit);
    expect(button('保存')).toBeUndefined();
    expect(button('刷新')).toBeTruthy();
    if (!canEdit) {
      expect(el.textContent).toContain('只读');
      inputPolicy('org-orgMaxConcurrency', '8');
      await advance();
      expect(save).not.toHaveBeenCalled();
      return;
    }
    const input = inputPolicy('org-orgMaxConcurrency', '2');
    await advance();
    expect(save).not.toHaveBeenCalled();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('默认团队并发不得超过组织总并发');
    expect(markDirty).toHaveBeenLastCalledWith(true);
    save.mockResolvedValueOnce({ ...result, policy: { ...result.policy, orgMaxConcurrency: 8 } });
    inputPolicy('org-orgMaxConcurrency', '7');
    inputPolicy('org-orgMaxConcurrency', '8');
    await advance(499);
    expect(save).not.toHaveBeenCalled();
    await advance(1);
    expect(save).toHaveBeenCalledExactlyOnceWith({ orgMaxConcurrency: 8 });
    expect(input.value).toBe('8');
    expect(markDirty).toHaveBeenLastCalledWith(false);
    expect(load).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('组织执行策略已保存');
    await act(async () => {
      button('刷新')!.click();
      await Promise.resolve();
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect(input.value).toBe('16');
  },
);

it('resets only the selected organization group and keeps invalid drafts across retries and refresh', async () => {
  const { save, load, result } = await renderOrgStrategy();
  const l1 = inputPolicy('org-defaultL1EscalationMinutes', '90');
  const resets = el.querySelectorAll<HTMLButtonElement>('legend button');
  save.mockRejectedValueOnce(new Error('保存失败'));
  act(() => resets[0]!.click());
  await advance();
  expect(save).toHaveBeenCalledExactlyOnceWith(result.platformBaseline.defaultConcurrency);
  expect(el.textContent).toContain('保存失败');
  act(() => button('重试')!.click());
  await advance();
  expect(save).toHaveBeenCalledTimes(2);
  expect(el.textContent).not.toContain('保存失败');
  await act(async () => {
    button('刷新')!.click();
    await Promise.resolve();
  });
  expect(load).toHaveBeenCalledTimes(2);
  expect(l1.value).toBe('90');
  expect(el.textContent).toContain('L2 默认值和上限必须分别大于 L1');
  act(() => resets[4]!.click());
  await advance();
  const patch = save.mock.lastCall![0] as Partial<typeof DEFAULT_ORGANIZATION_EXECUTION_POLICY>;
  expect(patch.autopilot).toMatchObject({ enabled: true, maxIterationsCap: 200 });
  expect(patch.autopilot).not.toHaveProperty('maxRunCostUsdCap');
  expect(l1.value).toBe('90');
});

it('refreshes team policy values in place without dropping local edits', async () => {
  const result = teamStrategy(true);
  const { load, save } = await renderTeamStrategy(result);
  const l1 = inputPolicy('l1', '90');
  load.mockResolvedValueOnce({ ...result, policy: { ...result.policy, l2EscalationMinutes: 45 } });
  await act(async () => {
    button('刷新')!.click();
    await Promise.resolve();
  });
  expect(l1.value).toBe('90');
  expect(el.querySelector<HTMLInputElement>('#ep-l2')?.value).toBe('45');
  await advance();
  expect(save).not.toHaveBeenCalled();
});

it('keeps the team and selected observation when redirecting an old review link', () => {
  root = createRoot(el);
  expect(executionRedirect('/admin/team/proactive?team=T1&observation=obs_1')).toBe(
    '/works?tab=proactive&team=T1&observation=obs_1',
  );
  expect(executionRedirect('/admin/team/proactive?team=T1')).toBeUndefined();
});
it.each(['security_admin', 'org_auditor', 'env_template_admin', 'platform_admin', 'platform_auditor'] as const)(
  'keeps the native null team scope for %s without granting other teams',
  (role) => {
    root = createRoot(el);
    const base = session('member');
    const org = { ...base.scopes.workbenchScopes[0]!, orgRoles: [role], teams: [], allTeamsOption: false };
    const current = {
      ...base,
      roles: [role],
      teamId: null,
      teamName: null,
      scopes: { ...base.scopes, workbenchScopes: [org], currentTeamId: null },
    };
    const all = { 'x-fasrun-workbench-team': 'all' };
    expect(proxyScope(current, all)).toEqual({ orgId: base.orgId, teamId: null });
    expect(proxyScope(current, { 'x-fasrun-workbench-team': 'foreign' })).toBeNull();
    expect(proxyScope(base, all)).toBeNull();
  },
);
it.each(['/insights/analytics', '/insights/activity', '/insights/costs', '/repos', '/knowledge', '/specs'])(
  'binds %s requests to the selected team and back to all',
  async (path) => {
    root = createRoot(el);
    const base = session(path === '/insights/costs' ? 'budget_admin' : 'org_admin');
    const requests: { url: string; team: string | null; body: unknown; method: string }[] = [];
    vi.stubGlobal('fetch', (url: string, opts: RequestInit) => {
      requests.push({
        url,
        team: new Headers(opts.headers).get('x-fasrun-workbench-team'),
        method: opts.method ?? 'GET',
        body: typeof opts.body === 'string' ? (JSON.parse(opts.body) as unknown) : null,
      });
      const team = requests.at(-1)?.team;
      const items = ['a', 'b'].map((teamId) => ({ id: teamId, teamId, repo: 'acme/' + teamId }));
      const identity = { orgId: 'org', memberId: 'me', teamId: team === 'all' ? null : team };
      const answer = url.startsWith('/api/insight/v1/me/costs')
        ? { byRepository: [] }
        : url.endsWith('/me/scopes')
          ? base.scopes
          : url.includes('/permissions')
            ? {
                ...identity,
                effective: {
                  roles: base.roles,
                  permissions: base.permissions.map((permission) => ({ permission, allowed: true })),
                },
              }
            : url.includes('/me/profile')
              ? { member: { orgId: 'org', name: '成员' } }
              : { ...identity, items: /repo-settings|repos\/summary|guidelines/.test(url) ? items : [], totalCount: 0 };
      return Promise.resolve(Response.json(answer));
    });
    let current!: ReturnType<typeof useExecutionScope>;
    function View() {
      current = useExecutionScope(base, path, 'team=a', 0, false);
      return current.filter;
    }
    act(() => root.render(<View />));
    const signal = new AbortController().signal;
    for (const selected of ['b', 'all']) {
      const select = el.querySelector('select')!;
      act(() => {
        select.value = selected;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const team = selected === 'all' ? null : selected;
      expect(current.session.teamId).toBe(team);
      const client = current.api;
      if (path === '/insights/analytics') {
        await client.usage(team, signal);
        expect(requests.at(-1)?.url).toBe('/api/insight/v1/usage' + (team ? '?teamId=b' : ''));
        await client.exportUsage(team);
        expect(requests.at(-1)).toMatchObject({
          url: '/api/insight/v1/usage/export',
          method: 'POST',
          body: team ? { teamId: 'b' } : {},
        });
      } else if (path === '/insights/activity') await client.activity(0, signal);
      else if (path === '/insights/costs') {
        const data = await client.load(current.session, path, null, signal);
        expect(data.costReport).toBeDefined();
        expect(requests.some((r) => r.url.startsWith('/api/insight/v1/me/costs'))).toBe(true);
      } else {
        const data = await client.load(current.session, path, null, signal);
        const expected = team ? ['b'] : ['a', 'b'];
        expect(data.repos.map((r) => r.teamId)).toEqual(expected);
        if (path === '/knowledge') expect(data.guidelines.map((r) => r.teamId)).toEqual(expected);
        else expect(data.specs.map((r) => r.teamId)).toEqual(expected);
      }
      expect(requests.length).toBeGreaterThan(0);
      expect(requests.every((r) => r.team === selected)).toBe(true);
      requests.length = 0;
    }
  },
);

it.each(['self', 'review', 'approve'] as const)(
  'routes plugin inbox decisions without work.view (%s)',
  async (mode) => {
    const { calls, post } = await render('org_admin', '/todos', 'proposal=plugin_review/r1', undefined, mode);
    expect(calls.some((c) => c.startsWith('/api/entry/v1/todos'))).toBe(false);
    expect(el.textContent).toContain('api.pagerduty.com');
    const approve = button(mode === 'approve' ? '批准并安装' : '通过安全审查')!;
    expect(approve.disabled).toBe(mode === 'self');
    await act(async () => {
      approve.click();
      await Promise.resolve();
    });
    if (mode === 'self') {
      expect(post).not.toHaveBeenCalled();
      expect(el.textContent).toContain('申请人不能自审');
    } else
      expect(post).toHaveBeenCalledWith(
        '/api/governance/v1/plugins/requests/r1/' + (mode === 'review' ? 'security-review' : 'approve'),
        mode === 'approve'
          ? { decision: 'approve', permissionGrants: [{ permissionCode: 'pager.sync', roles: ['team_lead'] }] }
          : { decision: 'approve' },
      );
  },
);
it('loads scoped dashboard cards and navigates using the selected team', async () => {
  const { current, navigate, showSnapshot } = await render('org_admin', '/', 'team=a', undefined, 'cards');
  expect(el.textContent).toContain('a公告');
  expect(el.textContent).toContain('发布就绪度');
  expect(el.querySelector('a[href="https://example.org"]')?.getAttribute('rel')).toBe('noopener noreferrer');
  act(() => button('队列')!.click());
  expect(navigate).toHaveBeenCalledWith('/works?tab=queue&team=a');
  const other = { ...current, teamId: 'b' };
  const data = await workbenchApi(other).load(other, '/', null, new AbortController().signal);
  showSnapshot(data);
  expect(el.textContent).toContain('b公告');
  expect(el.textContent).not.toContain('a公告');
  showSnapshot({ ...data, pluginCards: data.pluginCards!.filter((c) => c.id !== 'c') });
  expect(el.textContent).not.toContain('b公告');
  expect(el.textContent).toContain('发布就绪度');
});

it('drives six live built-ins, scoped overrides, lifecycle and catalog applications from organization settings', async () => {
  const { adminApi } = await import('./web/api/portal-api.js');
  const { AdminPluginsPage } = await import('@fasrun/plugin-governance-web');
  const base = { ...session('org_admin'), teamId: null };
  const items = [
    '服务目录与仓库上下文源',
    '发布就绪度评估卡片',
    '自定义工作台卡片',
    '外部质量门禁检查器',
    'Linear 工单系统适配',
    '飞书多维表格同步适配',
  ].map((displayName, i) => ({
    orgId: 'org',
    id: 'ext' + i,
    pluginName: i === 3 ? 'fasrun.builtin.external-quality-gate' : i === 5 ? 'fasrun.builtin.feishu-bitable' : 'p' + i,
    version: '1.0.0',
    publisher: 'Fasrun 官方',
    status: i < 3 ? 'running' : 'stopped',
    grantedPermissions: [{ permissionCode: 'linear.ticket.sync', roles: ['team_lead'] }],
    manifest: {
      displayName,
      builtIn: true,
      runtimeMode: i < 3 ? 'in_process' : 'wasm_sandbox',
      capabilities: [{ extensionPoint: 'connect.ticket_system' }],
      permissions: { outboundDomains: ['sonar.internal'] },
      configSchema: [
        { key: 'apiTokenRef', type: 'secret' },
        { key: 'timeoutSeconds', type: 'number', defaultValue: 60, overridable: true },
      ],
    },
  }));
  const template = {
    kind: 'install',
    source: 'offline_bundle',
    artifactRef: 'pager.json',
    manifest: { name: 'pager', displayName: 'PagerDuty', version: '1.0.0', runtimeMode: 'wasm_sandbox' },
  };
  const writes = vi.fn();
  const rootUrl = '/api/governance/v1/plugins';
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    const response = (body: object) => Promise.resolve(Response.json(body));
    if (typeof options.body === 'string') writes(options.method, url, JSON.parse(options.body));
    if (url.endsWith('/me/scopes')) return response(base.scopes);
    if (url.endsWith('/me/profile')) return response({ member: { orgId: 'org', name: '成员' } });
    if (url.endsWith('/me/permissions'))
      return response({
        orgId: 'org',
        memberId: 'me',
        effective: {
          permissions: ['plugin.request', 'plugin.approve'].map((permission) => ({ permission, allowed: true })),
        },
      });
    if (url.endsWith('/plugin-secrets'))
      return response(
        options.method === 'POST'
          ? { secretRef: 'new.key', label: '新凭据', allowedDomains: ['sonar.internal'] }
          : {
              items: [
                { secretRef: 'other', label: '其他', allowedDomains: ['else.test'] },
                { secretRef: 'existing', label: '可用', allowedDomains: ['sonar.internal'] },
              ],
            },
      );
    if (url.endsWith('/test'))
      return response(
        options.body === '{}'
          ? { ok: true, summary: '真实探测通过', latencyMs: 57 }
          : { ok: false, summary: '质量评级 C 低于最低要求 B', latencyMs: 31 },
      );
    if (url === rootUrl) return response({ items });
    if (url.endsWith('/catalog'))
      return response({ items: [{ ...template, description: '值班告警', installed: false }] });
    if (url.endsWith('/requests') && options.method === 'POST')
      return response({
        request: {
          ...template,
          pluginName: 'pager',
          targetVersion: '1.0.0',
          requiresSecurityReview: true,
          id: 'app',
          createdAt: new Date().toISOString(),
          status: 'pending_security_review',
        },
      });
    if (url.endsWith('/lifecycle')) return response({ installation: { ...items[3], status: 'running' } });
    if (url.includes('/config'))
      return response({
        records: [],
        effectiveValues: { apiTokenRef: 'existing', endpointUrl: 'https://sonar.internal/check' },
      });
    return response({ items: [] });
  });
  root = createRoot(el);
  const data = await adminApi(base).load(base, '/admin/plugins', null, new AbortController().signal);
  await act(async () => {
    root.render(<AdminPluginsPage live canRequest canApprove {...data.admin.plugins} />);
    await Promise.resolve();
  });
  const press = async (name: string, index = 0) => {
    const btn = [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name)[index];
    expect(btn, name).toBeTruthy();
    await act(async () => {
      btn!.click();
      await Promise.resolve();
    });
  };
  expect(el.querySelectorAll('.ext-tag')).toHaveLength(6);
  expect(el.querySelectorAll('.ext-running')).toHaveLength(3);
  expect(el.textContent).not.toContain('卸载');
  expect(el.textContent).not.toContain('undefined');
  const tabs = () => [...el.querySelectorAll('.ext-tabs button')].map((b) => b.textContent);
  expect(tabs()).toEqual(['已安装插件6', '插件目录1', '申请与审批记录0']);
  expect(el.textContent).toContain('缺少必要配置');
  const filter = (label: string, option: string) => {
    act(() => el.querySelector<HTMLButtonElement>('[role="combobox"][aria-label="' + label + '"]')!.click());
    const choice = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent === option);
    expect(choice, option).toBeTruthy();
    act(() => choice!.click());
  };
  filter('运行环境', 'WASM 沙箱');
  expect(el.querySelectorAll('.ext-rows article')).toHaveLength(3);
  filter('插件状态', '待配置');
  expect(el.querySelectorAll('.ext-rows article')).toHaveLength(1);
  const search = el.querySelector<HTMLInputElement>('[aria-label="搜索插件"]')!;
  const keyword = (text: string) =>
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', text, search);
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
  keyword('SONAR.internal');
  act(() => el.querySelector<HTMLButtonElement>('[aria-label="网格视图"]')!.click());
  expect(el.querySelector('.ext-grid article')?.textContent).toContain('飞书多维表格同步适配');
  keyword('no-results');
  expect(el.textContent).toContain('未找到匹配');
  await press('重置筛选');
  expect(el.querySelectorAll('.ext-grid article')).toHaveLength(6);
  act(() => el.querySelector<HTMLButtonElement>('[aria-label="列表视图"]')!.click());
  expect(el.querySelector('.ext-grid')).toBeNull();
  await press('插件目录1');
  expect(el.querySelector('.ext-catalog article')?.textContent).toContain('PagerDuty');
  await press('已安装插件6');
  await press('启动', 2);
  expect(writes).not.toHaveBeenCalled();
  const dismiss = document.querySelector<HTMLButtonElement>('button[aria-label="关闭配置与权限点"]')!;
  await act(async () => {
    dismiss.click();
    await Promise.resolve();
  });
  await press('启动');
  expect(writes).toHaveBeenCalledWith('POST', rootUrl + '/ext3/lifecycle', { action: 'start' });
  await press('插件目录1');
  await press('申请安装');
  expect(writes).toHaveBeenCalledWith('POST', rootUrl + '/requests', template);
  expect(el.textContent).toContain('前往收件箱审批');
  expect(tabs()[2]).toBe('申请与审批记录1');
  expect(el.querySelector('.ext-progress')?.textContent).toContain('独立安全审查');
  expect(el.querySelector('.ext-progress')?.textContent).toContain('组织批准');
  await press('已安装插件6');
  await press('配置与权限点', 3);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
  expect(document.body.textContent).toContain('前往系统集成管理网关凭据');
  const input = document.querySelector<HTMLInputElement>('[aria-label="apiTokenRef"]')!;
  const choices = document.querySelector<HTMLSelectElement>('[aria-label="apiTokenRef 已登记凭据"]')!;
  expect(choices.options[1]?.value).toBe('existing');
  act(() => {
    choices.value = 'existing';
    choices.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(input.value).toBe('existing');
  await press('+ 登记网关凭据');
  const fill = (selector: string, value: string) => {
    const control = document.querySelector<HTMLInputElement>(selector)!;
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', value, control);
      control.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  fill('[name="secretRef"]', 'new.key');
  fill('[name="label"]', '新凭据');
  fill('[name="secretValue"]', 'test-token');
  await press('保存凭据');
  expect(input.value).toBe('new.key');
  expect(writes).toHaveBeenCalledWith('POST', '/api/connect/v1/plugin-secrets', {
    secretRef: 'new.key',
    label: '新凭据',
    secretValue: 'test-token',
    allowedDomains: ['sonar.internal'],
  });
  expect(document.querySelector('[name="secretValue"]')).toBeNull();
  await press('测试连通性');
  expect(document.body.textContent).toContain('真实探测通过 · 57 ms');
  act(() => {
    Reflect.set(HTMLInputElement.prototype, 'value', 'gate.key', input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await press('保存配置');
  expect(writes).toHaveBeenCalledWith('PUT', rootUrl + '/ext3/config', {
    scopeType: 'organization',
    scopeRefId: 'org',
    values: { apiTokenRef: 'gate.key' },
  });
  const select = document.querySelector<HTMLSelectElement>('.ext-form select')!;
  act(() => {
    select.value = 'team';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 15));
  });
  await press('测试连通性');
  expect(document.body.textContent).toContain('质量评级 C 低于最低要求 B · 31 ms');
  expect(writes).toHaveBeenCalledWith('POST', rootUrl + '/ext3/test', { teamId: 'a' });
  fill('[aria-label="timeoutSeconds"]', '');
  await press('保存配置');
  expect(document.body.textContent).toContain('请输入有效的正整数');
  fill('[aria-label="timeoutSeconds"]', '40');
  await press('保存配置');
  expect(writes).toHaveBeenCalledWith('PUT', rootUrl + '/ext3/config', {
    scopeType: 'team',
    scopeRefId: 'a',
    values: { timeoutSeconds: 40 },
  });
});

it.each(['linear-ticket', 'feishu-bitable'])(
  'probes and syncs %s only when running with management permission',
  async (name) => {
    const { adminApi } = await import('./web/api/portal-api.js');
    const { AdminPluginsPage } = await import('@fasrun/plugin-governance-web');
    const base = { ...session('org_admin'), teamId: null };
    const feishu = name === 'feishu-bitable';
    const item = {
      id: 'plugin',
      orgId: 'org',
      pluginName: 'fasrun.builtin.' + name,
      status: 'running',
      version: '1.0.0',
      publisher: 'Fasrun 官方',
      grantedPermissions: [],
      manifest: {
        displayName: name,
        builtIn: true,
        runtimeMode: 'wasm_sandbox',
        permissions: { outboundDomains: [feishu ? 'open.feishu.cn' : 'api.linear.app'] },
        configSchema: [{ key: feishu ? 'credentialRef' : 'apiKeyRef', type: 'secret' }],
      },
    };
    let fail = false;
    const sync = vi.fn();
    vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
      const json = (value: object) => Promise.resolve(Response.json(value));
      if (url.endsWith('/me/scopes')) return json(base.scopes);
      if (url.endsWith('/me/profile')) return json({ member: { orgId: 'org', name: '成员' } });
      if (url.endsWith('/me/permissions'))
        return json({
          orgId: 'org',
          memberId: 'me',
          effective: { permissions: [{ permission: 'plugin.approve', allowed: true }] },
        });
      if (url.endsWith('/plugins')) return json({ items: [item] });
      if (url.endsWith('/plugin-secrets'))
        return json({
          items: [
            { secretRef: 'custom', label: '自定义', allowedDomains: ['open.feishu.cn'] },
            { secretRef: 'feishu:app', label: '复用账号集成 · 飞书', allowedDomains: ['open.feishu.cn'] },
          ],
        });
      if (url.includes('/config')) return json({ records: [], effectiveValues: {} });
      if (url.endsWith('/test'))
        return json({
          ok: true,
          summary: '连通',
          latencyMs: 24,
          ...(feishu ? { fieldNames: ['workKey', 'title'] } : { matchedTeam: { name: '研发', key: 'ENG' } }),
        });
      if (url.endsWith('/sync')) {
        sync(options.method, options.body);
        return json(
          fail
            ? { ok: false, summary: '服务不可用' }
            : { ok: true, summary: '已完成', ...(feishu ? { pushedCount: 4, pulledCount: 2 } : { syncedCount: 3 }) },
        );
      }
      return json({ items: [] });
    });
    const data = await adminApi(base).load(base, '/admin/plugins', null, new AbortController().signal);
    root = createRoot(el);
    const renderPage = async (canApprove: boolean) =>
      act(async () => {
        root.render(<AdminPluginsPage live canApprove={canApprove} {...data.admin.plugins} />);
        await Promise.resolve();
      });
    const buttons = (text: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent === text);
    const click = async (text: string) =>
      act(async () => {
        buttons(text).at(-1)!.click();
        await Promise.resolve();
      });
    await renderPage(false);
    expect(buttons('立即同步')).toHaveLength(0);
    act(() => {
      root.render(<AdminPluginsPage live {...data.admin.plugins} canApprove={false} syncTeams={[teams[0]!]} />);
    });
    await click('立即同步');
    expect(sync).toHaveBeenCalledWith('POST', JSON.stringify({ teamId: 'a' }));
    expect(buttons('启动')).toHaveLength(0);
    expect(buttons('停止')).toHaveLength(0);
    await renderPage(true);
    await click('立即同步');
    expect(sync).toHaveBeenCalledWith('POST', '{}');
    expect(el.textContent).toContain(feishu ? '已写回 4 条，新增线索 2 条' : '已同步 3 条 Linear 工单');
    await click('配置与权限点');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    if (feishu)
      expect(
        document.querySelector<HTMLSelectElement>('[aria-label="credentialRef 已登记凭据"]')?.options[1]?.value,
      ).toBe('feishu:app');
    await click('测试连通性');
    expect(document.body.textContent).toContain(feishu ? 'workKey · title' : 'ENG 研发');
    expect(buttons('立即同步')).toHaveLength(2);
    fail = true;
    await click('立即同步');
    expect(document.body.textContent).toContain('服务不可用');
  },
);
