// @vitest-environment happy-dom
import axe from 'axe-core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { PortalAuthSession } from './auth.js';
import { PortalWorkbenchApp } from './web/PortalWorkbenchApp.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const org = {
  orgId: 'org-a',
  memberId: 'member-a',
  name: '灵控智能',
  slug: 'lingkong-ai',
  orgRoles: [],
  allTeamsOption: false,
  teams: [{ teamId: 'team-a', name: '核心研发组', slug: 'core-engineering', roles: ['viewer'] }],
} as const;
const session: PortalAuthSession = {
  authMode: 'oidc',
  provider: 'feishu',
  user: { sub: 'ou_a', name: '陈月', memberId: org.memberId, email: 'chen@example.org' },
  orgId: org.orgId,
  orgName: org.name,
  teamId: 'team-a',
  teamName: '核心研发组',
  roles: ['viewer'],
  permissions: ['work.view'],
  scopes: { currentOrgId: org.orgId, currentTeamId: 'team-a', adminScopes: [], workbenchScopes: [org] },
};
const permissions = [
  'work.view',
  'work.create',
  'work.answer',
  'repo.settings',
  'integration.manage',
  'insight.usage_view',
];
const tenant = { ...session, apiBacked: true, permissions };
it.each(['light', 'dark'] as const)(
  'TC-UI-012 · R-orchestration-013.S1/S2 renders only the active tenant and persists intake through API reloads (%s)',
  async (theme) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    let active = tenant,
      revision = 0;
    let pending = true;
    const called: string[] = [];
    const connections: object[] = [];
    const repos: { id: string; repo: string; teamId: string }[] = [],
      works: { id: string; title: string }[] = [];
    const repo = 'owner/orders';
    const respond = (value: unknown) =>
      Promise.resolve(new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, options: RequestInit) => {
        called.push(url);
        const body = JSON.parse(typeof options.body === 'string' ? options.body : '{}') as Record<string, string>;
        const path = url.split('?')[0]!;
        if (path.endsWith('/me/scopes')) return respond(active.scopes);
        if (path.endsWith('/me/profile')) return respond({ member: { name: active.user.name, orgId: active.orgId } });
        if (path.endsWith('/me/permissions'))
          return respond({
            orgId: active.orgId,
            memberId: active.user.memberId,
            effective: { permissions: permissions.map((permission) => ({ permission, allowed: true })) },
          });
        if (path.endsWith('/about'))
          return respond({
            memberNodes:
              active.orgId === org.orgId && works.length
                ? [{ nodeId: 'node-1', name: 'runner-orders', status: 'online', version: '1.2.0' }]
                : [],
          });
        if (path.endsWith('/me/costs'))
          return respond({
            byRepository: active.orgId === org.orgId && works.length ? [{ key: repo, teamApiCostUsd: 3.25 }] : [],
          });
        if (active.orgId !== org.orgId) return respond({ items: [] });
        if (path.endsWith('/todos'))
          return respond({
            items:
              works.length && pending
                ? [
                    {
                      id: 'td1',
                      workId: 'wrk_2',
                      status: 'pending',
                      kind: 'waiting_input',
                      title: '确认订单受理',
                      changeSummarySinceLastView: [],
                      decisionCard: {
                        blockingReason: '请核对受理信息',
                        options: [{ id: 'confirm', label: '确认', value: 'confirmed', recommended: true }],
                      },
                    },
                  ]
                : [],
          });
        if (path.endsWith('/todos/td1/resolve')) {
          expect(body.selectedOptionId).toBe('confirm');
          pending = false;
          return respond({});
        }
        if (path.endsWith('/integrations/github')) {
          expect(body.repo).toBe(repo);
          expect(body.token).toBe('offline-test');
          connections.push({
            id: 'int_1',
            name: 'GitHub · ' + repo,
            provider: 'github',
            scope: [repo],
            healthStatus: 'healthy',
          });
          return respond({ id: 'int_1' });
        }
        if (path.endsWith('/integrations')) return respond({ items: connections });
        if (path.endsWith('/repo-settings'))
          return respond({
            items: repos,
            integrations: { [repo]: 'int_1' },
            environments: [{ id: 'env', name: 'Node 24 标准沙箱' }],
          });
        if (path.endsWith('/repos/connect')) {
          expect(body.repo).toBe(repo);
          repos.push({ id: 'repo', repo, teamId: 'team-a' });
          return respond({ specCount: 1 });
        }
        if (path.endsWith('/repos/sync')) return respond({ specCount: 1 });
        if (path.endsWith('/sync-issues')) {
          const issue = {
            id: 'wrk_2',
            title: '修复订单校验',
            repo,
            status: 'executing',
            externalUrl: 'https://github.com/owner/orders/issues/1',
          };
          works.push(issue);
          return respond({ accepted: 1, pending: 0, duplicates: 0 });
        }
        if (path.endsWith('/current'))
          return respond({
            repo,
            capabilities: [
              {
                capability: 'orders',
                specPath: 'fasrun/specs/orders/spec.md',
                requirements: [{ id: 'R-orders-001', title: '订单校验', scenarios: [] }],
              },
            ],
          });
        if (path.endsWith('/works') && options.method === 'POST') {
          const work = {
            id: 'wrk_1',
            title: body.title!,
            repo,
            authorizationRecordId: 'auth_1',
            source: 'workbench',
            status: 'front_running',
          };
          works.push(work);
          return respond({ work });
        }
        if (path.endsWith('/works')) return respond({ items: works });
        if (path.endsWith('/works/wrk_1')) return respond(works.find((w) => w.id === 'wrk_1'));
        return respond({ items: [] });
      }),
    );
    const render = async (path: string) => {
      await act(async () => {
        await Promise.resolve();
        root.render(
          <PortalWorkbenchApp key={++revision} initialPath={path} initialTheme={theme} authSession={active} />,
        );
      });
      expect(el.textContent).not.toMatch(/星河|xinghe|billing-api/i);
    };
    const submit = async (name: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', value, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        await Promise.resolve();
        input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    };
    const click = async (text: string) => {
      const button = [...el.querySelectorAll<HTMLButtonElement>('.tenant-page button, .hb-home button')].find(
        (b) => b.textContent === text,
      );
      expect(button, text).toBeDefined();
      await act(async () => {
        button!.click();
        await Promise.resolve();
      });
    };
    const accessible = async () =>
      expect((await axe.run(el)).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual(
        [],
      );
    try {
      await render('/');
      const get = (testId: string) => el.querySelector<HTMLElement>('[data-testid="' + testId + '"]');
      expect(get('page-workbench-home')).toBeTruthy();
      expect(get('home-todos-empty')?.textContent).toContain('接入第一个开发仓库');
      expect(get('kpi-running-value')?.textContent).toBe('0');
      expect(get('workbench-card-machines')).toBeTruthy();
      expect(get('workbench-card-cost')).toBeTruthy();
      await click('编辑卡片');
      expect(get('workbench-edit-panel')).toBeTruthy();
      await click('完成编辑');
      await accessible();
      await render('/admin/integrations');
      el.querySelector<HTMLInputElement>('input[name="token"]')!.value = 'offline-test';
      await submit('repo', repo);
      expect(el.textContent).toContain('GitHub · ' + repo);
      await click('验证连接');
      expect(called).toContain('/api/connect/v1/integrations/int_1/verify');
      await accessible();
      await render('/');
      await click('接入第一个开发仓库');
      await submit('repo', repo);
      expect(el.textContent).toContain(repo);
      await click('同步 Fasfile 与规格');
      await click('同步仓库 Issue');
      expect(el.textContent).toContain('新增 1 项工作');
      await accessible();
      await render('/specs');
      expect(el.textContent).toContain('R-orders-001');
      await render('/knowledge');
      await render('/todos');
      await render('/notifications');
      await render('/admin/integrations');
      await render('/works');
      expect(el.textContent).toContain('修复订单校验');
      await click('发起工作');
      await submit('title', '确认订单状态');
      expect(el.textContent).toContain('auth_1');
      await render('/works');
      expect(el.textContent).toContain('确认订单状态');
      expect(called).toContain('/api/connect/v1/integrations/int_1/sync-issues');
      await render('/');
      expect(get('kpi-running-value')?.textContent).toBe('1');
      expect(get('workbench-card-running')?.textContent).toContain('修复订单校验');
      expect(get('workbench-card-machines')?.textContent).toContain('runner-orders');
      expect(get('workbench-card-cost')?.textContent).toContain('$3.25');
      expect(get('kpi-pending-todos-value')?.textContent).toBe('1');
      await accessible();
      await click('采用推荐');
      expect(get('kpi-pending-todos-value')?.textContent).toBe('0');
      await click('刷新');
      expect(get('home-todo-item-td1')).toBeNull();
      const other = { ...org, orgId: 'org-b', name: '第二组织', memberId: 'member-b', teams: [], allTeamsOption: true };
      active = {
        ...tenant,
        user: { ...tenant.user, memberId: other.memberId },
        orgId: other.orgId,
        orgName: other.name,
        teamId: null,
        teamName: null,
        scopes: { ...tenant.scopes, currentOrgId: other.orgId, currentTeamId: null, workbenchScopes: [other] },
      };
      await render('/');
      expect(el.textContent).toContain('第二组织');
      expect(el.textContent).not.toMatch(/灵控智能|runner-orders|修复订单校验|确认订单状态|owner\/orders/);
    } finally {
      act(() => root.unmount());
      el.remove();
      vi.unstubAllGlobals();
    }
  },
);
