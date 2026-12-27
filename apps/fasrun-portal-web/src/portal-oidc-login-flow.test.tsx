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
      expect(el.textContent).toContain('灵控智能');
      act(() => el.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-topbar"]')!.click());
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
    act(() => el.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-topbar"]')!.click());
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
    expect(el.textContent).toContain('在职成员');
  } finally {
    act(() => root.unmount());
  }
});
