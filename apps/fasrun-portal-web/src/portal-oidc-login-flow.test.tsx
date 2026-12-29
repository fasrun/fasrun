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
            scopes: { ...session.scopes, adminScopes: [org] },
          }}
        />,
      ),
    );
    act(() => el.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
    expect(el.querySelector('[data-testid="toggle-surface-btn"]')).not.toBeNull();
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
            scopes: { ...session.scopes, adminScopes: [org] },
          }}
        />,
      ),
    );
    expect(el.textContent).not.toContain('正在加载成员与团队');
    const directory = el.querySelector('[data-testid="page-admin-members"]')!;
    const toolbar = el.querySelector('[data-testid="members-toolbar"]')!;
    expect(toolbar.querySelector('strong')?.textContent).toBe('组织');
    expect(toolbar.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('成员与部门');
    expect(directory.querySelector('[role=tablist]')).toBeNull();
    expect(Array.from(toolbar.querySelectorAll('[role=tab]'), (tab) => tab.textContent)).toEqual([
      '成员与部门',
      '团队管理',
      '角色与权限',
      '邀请、同步与服务账号',
    ]);
    expect(directory.querySelector('.tm-root')?.textContent).toContain(session.teamName);
    expect(directory.querySelector('[role=tabpanel]')?.textContent).not.toContain('陈明远');
    act(() => directory.querySelector<HTMLButtonElement>('.tm-tools button')!.click());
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
    const platform = { ...org, orgRoles: ['platform_admin'] as const, teams: [], allTeamsOption: true };
    const live: PortalAuthSession = {
      ...session,
      apiBacked: true,
      teamId: null,
      teamName: null,
      roles: ['platform_admin'],
      permissions: ['org.provision', 'platform.backup_view', 'platform.upgrade'],
      scopes: { currentOrgId: org.orgId, currentTeamId: null, adminScopes: [platform], workbenchScopes: [platform] },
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
        expect(el.textContent).toContain('无权限访问');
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
