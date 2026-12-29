// @vitest-environment happy-dom
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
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
it.each(['light', 'dark'] as const)(
  'TC-UI-011 hydrates real identity, ignores demo role overrides, confirms signout and passes axe (%s)',
  async (theme) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const logout = vi.fn();
    try {
      act(() =>
        root.render(
          <PortalWorkbenchApp
            authSession={session}
            initialTheme={theme}
            rolePreset="org_admin"
            onLogoutConfirmed={logout}
          />,
        ),
      );
      expect(el.textContent).toContain('陈月');
      expect(el.querySelector('[data-testid=config-trigger]')).toBeNull();
      const summary = el.querySelector('[data-testid="workbench-count-definition"]')?.textContent;
      expect(summary).toContain(' · 核心研发组');
      expect(summary).not.toContain('灵控智能');
      act(() => el.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
      expect(el.querySelector('[data-testid="scope-switcher-trigger"]')?.textContent).toContain('灵控智能');
      expect(el.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      const results = await axe.run(el);
      expect(results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
      expect(el.textContent).toContain('chen@example.org');
      act(() =>
        Array.from(el.querySelectorAll('button'))
          .find((b) => b.textContent?.includes('退出登录'))!
          .click(),
      );
      expect(logout).not.toHaveBeenCalled();
      expect(el.querySelector('.fr-logout')?.textContent).toContain('再次点击确认退出');
      act(() => el.querySelector<HTMLButtonElement>('.fr-logout')!.click());
      expect(logout).toHaveBeenCalledOnce();
    } finally {
      act(() => root.unmount());
      el.remove();
    }
  },
);
it('TC-UI-011 shows the admin console for a server-authorized organization administrator', () => {
  const el = document.createElement('div');
  const root = createRoot(el);
  try {
    act(() =>
      root.render(
        <PortalWorkbenchApp
          authSession={{
            ...session,
            roles: ['org_admin'],
            permissions: ['work.view', 'member.manage'],
            scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: ['org_admin'] }] },
          }}
        />,
      ),
    );
    act(() => el.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
    expect(el.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="config-trigger"]')).not.toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it('uses the preview member list for an OIDC session without Core', () => {
  const el = document.createElement('div');
  const root = createRoot(el);
  try {
    act(() =>
      root.render(
        <PortalWorkbenchApp
          initialPath="/admin/members"
          authSession={{
            ...session,
            apiBacked: false,
            roles: ['org_admin'],
            permissions: ['work.view', 'member.manage'],
            scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: ['org_admin'] }] },
          }}
        />,
      ),
    );
    expect(el.textContent).not.toContain('正在加载成员与团队');
    const directory = el.querySelector('[data-testid="page-admin-members"]')!;
    expect(directory.querySelector('[role=tablist]')).toBeTruthy();
    expect(Array.from(directory.querySelectorAll('[role=tab]'), (tab) => tab.firstChild?.textContent)).toEqual([
      '成员与部门',
      '团队管理',
      '角色与权限',
      '邀请、同步与服务账号',
    ]);
    expect(directory.querySelector('.tm-root')?.textContent).toContain(org.name);
    expect(directory.querySelector('[role=tabpanel]')?.textContent).toContain('陈明远');
  } finally {
    act(() => root.unmount());
  }
});

it.each(['/admin/platform/settings', '/about', '/admin/platform/backups', '/admin/platform/releases'])(
  'limits the live platform console to real data on %s',
  async (path) => {
    const { XINGHE_PLATFORM_SETTINGS } = await import('@fasrun/plugin-identity-web');
    const { XINGHE_ABOUT_DATA } = await import('@fasrun/plugin-entry-web');
    const platform = {
      ...org,
      orgId: PLATFORM_ORG_ID,
      orgRoles: ['platform_admin'] as const,
      teams: [],
      allTeamsOption: true,
    };
    const live: PortalAuthSession = {
      ...session,
      apiBacked: true,
      orgId: PLATFORM_ORG_ID,
      teamId: null,
      teamName: null,
      roles: ['platform_admin'],
      permissions: ['org.provision', 'platform.backup_view', 'platform.upgrade'],
      scopes: {
        currentOrgId: PLATFORM_ORG_ID,
        currentTeamId: null,
        adminScopes: [platform],
        workbenchScopes: [platform],
      },
    };
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url) === '/api/identity/v1/about')
          return Promise.resolve(Response.json({ ...XINGHE_ABOUT_DATA, productVersion: '9.7.5-real' }));
        if (String(url) === '/api/identity/v1/platform/settings')
          return Promise.resolve(
            Response.json({
              settings: {
                ...XINGHE_PLATFORM_SETTINGS,
                domainTls: {
                  ...XINGHE_PLATFORM_SETTINGS.domainTls,
                  primaryDomain: 'live.example.org',
                  certExpiresAt: null,
                  tlsAutoRenew: false,
                },
              },
            }),
          );
        return Promise.resolve(
          Response.json({
            preferences: {
              onboarding: { dismissed: true, completedStepIds: [], skippedStepIds: [], welcomedAt: '2026-01-01' },
            },
          }),
        );
      }),
    );
    try {
      await act(() => {
        root.render(<PortalWorkbenchApp authSession={live} initialPath={path} />);
        return Promise.resolve();
      });
      if (path === '/about' || path === '/admin/platform/settings') {
        expect(el.textContent).not.toContain('无权限访问');
        expect(el.textContent).toContain(path === '/about' ? '9.7.5-real' : 'live.example.org');
        if (path === '/admin/platform/settings') expect(el.textContent).toContain('尚无证书到期信息（自动续期未开启）');
      } else {
        expect(el.textContent).toContain('当前页面暂不可用');
        expect(
          el.querySelector('[data-testid="page-platform-backups"],[data-testid="page-platform-releases"]'),
        ).toBeNull();
      }
    } finally {
      act(() => root.unmount());
      el.remove();
      vi.unstubAllGlobals();
    }
  },
);

it('opens isolated config windows only for authenticated management scopes', async () => {
  const { configWindow } = await import('./web/config-window.js');
  const leads = [
    { ...org.teams[0], teamId: 'team-b', roles: ['team_lead'] as const },
    { ...org.teams[0], teamId: 'team-c', roles: ['team_lead'] as const },
  ];
  const managed = { ...org, orgRoles: ['org_admin'] as const, teams: [...org.teams, ...leads] };
  const platform = { ...org, orgId: PLATFORM_ORG_ID, orgRoles: ['platform_admin'] as const, teams: [] };
  const user = { ...session, scopes: { ...session.scopes, adminScopes: [managed, platform] } };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  try {
    act(() => root.render(<PortalWorkbenchApp authSession={user} />));
    const trigger = el.querySelector<HTMLButtonElement>('[data-testid=config-trigger]')!;
    expect(
      trigger.compareDocumentPosition(el.querySelector('[data-testid=help-trigger]')!) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();
    act(() => trigger.click());
    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('.config-links a'));
    expect(links.map((a) => a.textContent)).toEqual(['平台配置', '组织配置', '团队配置']);
    expect(Array.from(el.querySelectorAll('.config-links small'), (node) => node.textContent)).toEqual([
      '平台管理员',
      '组织管理员',
      '团队管理员',
    ]);
    expect(links.every((link) => link.querySelector('svg:first-child + span + .config-external:last-child'))).toBe(
      true,
    );
    expect(el.querySelector('.config-links > :last-child')?.textContent).toBe('配置中心');
    expect(links.every((a) => a.target === '_blank' && a.rel === 'noopener noreferrer')).toBe(true);
    expect(links[2]?.search).toContain('team=team-b');
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(el.querySelector('.config-links')).toBeNull();
    const lead = { ...user, scopes: { ...user.scopes, adminScopes: [{ ...managed, orgRoles: [] }] } };
    const projected = configWindow(lead, '/admin/members');
    expect(projected.route).toBe('/admin/team/members');
    expect(projected.session?.teamId).toBe('team-b');
    expect(configWindow(user, '/admin/members').session?.teamId).toBeNull();
    expect(configWindow(user, '/admin/team/members', org.orgId, 'team-a').valid).toBe(false);
    expect(
      configWindow({ ...user, scopes: { ...user.scopes, workbenchScopes: [platform], adminScopes: [platform] } }, '/')
        .route,
    ).toBe('/admin/platform/orgs');
    act(() => root.render(<PortalWorkbenchApp key="teams" authSession={lead} initialPath="/admin/members" />));
    const selector = el.querySelector<HTMLSelectElement>('[aria-label="切换团队"]')!;
    expect(Array.from(selector.options, (o) => o.value)).toEqual(['team-b', 'team-c']);
    expect(el.querySelector('.sidebar')).toBeNull();
    expect(el.querySelectorAll('[data-nav-item-id]')).toHaveLength(8);
    expect(el.querySelector('.tm-tree')?.textContent).not.toContain('全组织角色');
    expect(user.teamId).toBe('team-a');
  } finally {
    act(() => root.unmount());
    el.remove();
  }
});

it('keeps organization lists and runtime independent of the workbench team and limits team schedule credentials', async () => {
  const { configWindow } = await import('./web/config-window.js');
  const { bindPortalScope, portalApi } = await import('./web/api/portal-api.js');
  const { adminData } = await import('./web/api/admin.js');
  const { orgId } = session;
  const managed = {
    ...org,
    orgRoles: ['org_admin'] as const,
    teams: [...org.teams, { ...org.teams[0], teamId: 'team-b', roles: ['team_lead'] as const }],
  };
  const user = { ...session, scopes: { ...session.scopes, workbenchScopes: [managed], adminScopes: [managed] } };
  const orgView = configWindow(user, '/admin/members').session!;
  const teamView = configWindow(user, '/admin/team/members', orgId, 'team-b').session!;
  const signal = new AbortController().signal;
  const calls: string[] = [];
  const rows = [orgId, 'team-a', 'team-b'].map((scopeRefId) => ({
    policy: { scopeRefId, orgId, scopeType: scopeRefId === orgId ? 'organization' : 'team' },
  }));
  const get = <T,>(url: string) => {
    calls.push(url);
    return Promise.resolve({ items: url.endsWith('/budgets') ? rows : [] } as T);
  };
  const headers: Headers[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const h = new Headers(init.headers);
      headers.push(h);
      return Promise.resolve(
        Response.json(
          url.endsWith('admin-runtime')
            ? { orgId, teamId: h.get('x-fasrun-admin-team-id'), memberId: session.user.memberId }
            : { items: [] },
        ),
      );
    }),
  );
  try {
    bindPortalScope(orgView, 'org-admin');
    await portalApi.runtime(orgView, signal);
    await portalApi.adminLists(orgView, signal);
    expect(headers.length).toBeGreaterThan(1);
    for (const h of headers) {
      expect(h.get('x-fasrun-surface')).toBe('org-admin');
      expect(h.has('x-fasrun-admin-team-id')).toBe(false);
      expect(h.get('x-fasrun-expected-team-id')).toBe('');
    }
    const load = (view: PortalAuthSession, path: string) =>
      adminData(view, path, new Set(view.permissions), get, vi.fn());
    expect((await load(orgView, '/admin/budgets')).budgets).toHaveLength(3);
    await load(orgView, '/admin/members');
    await (await load(orgView, '/admin/proactive')).proactive!.automation!.load(signal);
    expect(calls).toContain('/api/identity/v1/members');
    expect(calls.some((url) => url.includes('teamId='))).toBe(false);
    bindPortalScope(teamView, 'team-admin');
    await portalApi.runtime(teamView, signal);
    expect(headers.at(-1)?.get('x-fasrun-admin-team-id')).toBe('team-b');
    expect(headers.at(-1)?.get('x-fasrun-surface')).toBe('team-admin');
    expect((await load(teamView, '/admin/budgets')).budgets).toHaveLength(1);
    await (await load(teamView, '/admin/proactive')).proactive!.automation!.load(signal);
    expect(calls).toContain('/api/identity/v1/service-accounts?scopeType=team&scopeRefId=team-b');
    expect(user.teamId).toBe('team-a');
  } finally {
    bindPortalScope(session);
    vi.unstubAllGlobals();
  }
});

it('shows one scope warning instead of stacking errors for parallel organization requests', () => {
  const el = document.createElement('div');
  const root = createRoot(el);
  const admin = { ...org, orgRoles: ['org_admin'] as const };
  const user = { ...session, scopes: { ...session.scopes, adminScopes: [admin] } };
  try {
    act(() => root.render(<PortalWorkbenchApp authSession={user} initialPath="/admin/members" />));
    act(() => {
      for (let i = 0; i < 4; i++) window.dispatchEvent(new Event('fasrun:scope-changed'));
    });
    expect(el.querySelectorAll('[data-testid=config-scope-conflict]')).toHaveLength(1);
    expect(el.querySelector('[data-testid=toast-stack]')?.textContent ?? '').not.toContain(
      '工作空间已在其他标签页切换',
    );
  } finally {
    act(() => root.unmount());
  }
});
it('keeps the directory when optional tools fail, but never accepts a scope conflict', async () => {
  const { loadOrganizationDirectory } = await import('./web/api/admin.js');
  const { ScopeChanged } = await import('./web/api/login.js');
  const get = <T,>(url: string) => {
    if (url.endsWith('service-accounts') || url.endsWith('directory-sync/runs'))
      return Promise.reject(new Error('unavailable'));
    return Promise.resolve({ canAdmin: true, items: url.endsWith('members') ? [{ id: 'real' }] : [] } as T);
  };
  const data = await loadOrganizationDirectory(get, true);
  expect(data.members).toEqual([{ id: 'real' }]);
  expect(data.unavailable?.sort()).toEqual(['service-accounts', 'sync']);
  await expect(
    loadOrganizationDirectory(
      <T,>(url: string) => (url.endsWith('service-accounts') ? Promise.reject(new ScopeChanged()) : get<T>(url)),
      true,
    ),
  ).rejects.toBeInstanceOf(ScopeChanged);
});
