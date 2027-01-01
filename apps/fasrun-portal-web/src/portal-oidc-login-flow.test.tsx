// @vitest-environment happy-dom
import { createAssistantClient, workflowStudioApi } from './web/api/portal-api.js';
import { workflowStreamHeaders, proxyScope } from './config-scope.js';
import { ScreenWatermark } from './web/shell/ScreenWatermark.js';
import { configWindow as resolveConfig } from './web/config-window.js';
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
  timezone: 'Asia/Shanghai',
  memberName: '陈月',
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
            roles: ['budget_admin', 'security_admin', 'org_admin', 'env_template_admin'],
            permissions: ['work.view', 'member.manage'],
            scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: ['org_admin'] }] },
          }}
        />,
      ),
    );
    act(() => el.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
    expect(el.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
    expect(el.querySelector('.fr-id-role')?.textContent).toBe('组织管理员');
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
    expect(directory.querySelector('.om-list')?.textContent).toContain('陈明远');
    expect(directory.querySelector('[aria-label="更多管理"],[role=tablist]')).toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it.each(['/admin/platform/settings', '/about', '/admin/platform/backups', '/admin/platform/releases'])(
  'limits the live platform console to real data on %s',
  async (path) => {
    const { XINGHE_PLATFORM_SETTINGS } = await import('@fasrun/plugin-identity-web');
    const { XINGHE_ABOUT_DATA } = await import('@fasrun/plugin-entry-web');
    const live = platformSession();
    const el = document.createElement('div');
    document.body.appendChild(el);
    let release!: () => void;
    const loading = new Promise<void>((resolve) => {
      release = resolve;
    });
    const root = createRoot(el);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url) === '/api/identity/v1/about')
          return Promise.resolve(Response.json({ ...XINGHE_ABOUT_DATA, productVersion: '9.7.5-real' }));
        if (String(url) === '/api/identity/v1/platform/settings')
          return loading.then(() =>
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
      if (path === '/admin/platform/settings') expect(el.querySelector('[data-testid=config-skeleton]')).toBeTruthy();
      await act(async () => {
        release();
        await loading;
      });
      expect(el.querySelector('[data-testid=config-skeleton]')).toBeNull();
      if (path === '/about' || path === '/admin/platform/settings') {
        expect(el.textContent).not.toContain('无权限访问');
        if (path === '/about') expect(el.textContent).toContain('9.7.5-real');
        else {
          act(() => el.querySelector<HTMLButtonElement>('#tab-domainTls')!.click());
          expect(el.querySelector<HTMLInputElement>('input[name=primaryDomain]')?.value).toBe('live.example.org');
          expect(el.querySelector<HTMLInputElement>('input[name=tlsAutoRenew]')?.checked).toBe(false);
          expect(el.textContent).toContain('到期时间 · 暂无');
        }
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

it('opens organization settings separately and keeps platform and team navigation in the workbench', async () => {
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
    expect(links.map((a) => a.textContent)).toEqual(['平台配置', '组织配置', '团队配置', '账号与成员', '团队治理']);
    expect(Array.from(el.querySelectorAll('.config-links small'), (node) => node.textContent)).toEqual([
      '平台管理员',
      '组织管理员',
      '团队管理员',
    ]);
    expect(links.map((link) => link.target)).toEqual(['', '_blank', '', '', '']);
    expect(links[1]?.pathname).toBe('/admin/organization');
    expect(links[1]?.rel).toBe('noopener noreferrer');
    expect(links[1]?.querySelector('.config-external')).toBeTruthy();
    expect(el.querySelector('.config-links > :last-child')?.textContent).toBe('配置中心');
    expect(links[2]?.search).toContain('team=team-a');
    let shell = el.querySelector('.fr-shell');
    const nav = () => Array.from(el.querySelectorAll('.config-center nav [data-nav-item-id]'), (b) => b.textContent);
    for (const [index, labels] of [
      ['组织与租户管理', '平台基础设置', '遥测', '版本与升级放行', '备份与恢复演练'],
      [
        '组织信息',
        '组织权限',
        '时区',
        '团队管理',
        '组织成员管理',
        '账号集成',
        '成员安全设置',
        '安全策略',
        '系统集成',
        'API 凭据',
        '开放接入',
        '扩展插件',
        '执行策略',
        '环境模板',
        '工作流中心',
        '主动工作',
        '预算策略',
        '变量与密钥库',
        '通知路由与外发日志',
        'AI 专职助手',
        '配置迁移包',
        '审计日志',
        '安全水印',
        '邮件设置',
        '短信设置',
      ],
      [
        '团队信息',
        '团队权限',
        '成员管理',
        '用户组',
        '安全边界',
        '风险分级合并',
        '扩展插件',
        '执行策略',
        '团队工作流中心',
        '主动工作',
        '预算策略',
        '团队变量覆写',
        '团队通知值班路由',
        '团队 AI 助手知识绑定',
        '团队审计日志',
      ],
    ].entries()) {
      if (index) act(() => el.querySelector<HTMLButtonElement>('[data-testid=config-trigger]')!.click());
      const link = el.querySelectorAll<HTMLAnchorElement>('.config-links a')[index]!;
      if (index === 1) {
        const before = el.querySelector('.config-center');
        link.addEventListener('click', (e) => e.preventDefault(), { once: true });
        act(() => link.click());
        expect(el.querySelector('.config-center')).toBe(before);
        act(() =>
          root.render(<PortalWorkbenchApp key="organization" initialPath={link.pathname} authSession={user} />),
        );
        shell = el.querySelector('.fr-shell');
      } else act(() => link.click());
      expect(el.querySelector('.fr-shell')).toBe(shell);
      expect(el.querySelector('.sidebar')).toBeTruthy();
      expect(el.querySelector('.config-links')).toBeNull();
      expect(nav()).toEqual(labels);
      const menu = el.querySelector<HTMLElement>('.config-center > nav > .config-menu-list')!;
      expect(menu.previousElementSibling?.matches(index === 2 ? '.team-config-tools' : '.config-context')).toBe(true);
      expect(menu.querySelectorAll('[data-nav-item-id]')).toHaveLength(labels.length);
      const groups = Array.from(menu.querySelectorAll('section'), (section) => [
        section.querySelector('.team-config-group, h2')?.textContent,
        ...Array.from(section.querySelectorAll('[data-nav-item-id]'), (item) => item.textContent),
      ]);
      if (index === 1) {
        expect(groups.slice(2, 7)).toEqual([
          ['自动化管理', '安全策略'],
          ['系统扩展', '系统集成', 'API 凭据', '开放接入', '扩展插件'],
          ['执行管理', '执行策略', '环境模板', '工作流中心'],
          ['主动管理', '主动工作'],
          ['预算管理', '预算策略'],
        ]);
      }
      if (index === 2) {
        expect(groups.slice(2)).toEqual([
          ['自动化管理', '安全边界', '风险分级合并'],
          ['系统扩展', '扩展插件'],
          ['执行管理', '执行策略', '团队工作流中心'],
          ['主动管理', '主动工作'],
          ['预算管理', '预算策略'],
          ['系统安全', '团队变量覆写', '团队通知值班路由', '团队 AI 助手知识绑定', '团队审计日志'],
        ]);
      }
    }
    for (const [title, path, page] of [
      ['账号与成员', 'members', '成员管理'],
      ['团队治理', 'proactive', '主动工作'],
    ] as const) {
      act(() => el.querySelector<HTMLButtonElement>('[data-testid=config-trigger]')!.click());
      const shortcut = Array.from(el.querySelectorAll<HTMLAnchorElement>('.config-links a')).find(
        (a) => a.textContent === title,
      )!;
      expect(shortcut.getAttribute('href')).toBe('/admin/team/' + path + '?team=team-a');
      act(() => shortcut.click());
      expect(el.querySelector('.config-links')).toBeNull();
      expect(el.querySelector('.team-config-nav [aria-current=page]')?.textContent).toBe(page);
    }
    act(() => el.querySelector<HTMLButtonElement>('.sidebar [data-nav-item-id]')!.click());
    expect(el.querySelector('.config-center')).toBeNull();
    const lead = { ...user, scopes: { ...user.scopes, adminScopes: [{ ...managed, orgRoles: [] }] } };
    const operator = { ...platform, orgRoles: ['operator'] as const };
    const auditor = { ...platform, orgRoles: ['platform_auditor'] as const };
    for (const [scope, href] of [
      [operator, '/admin/platform/backups'],
      [auditor, '/admin/platform/audit'],
    ] as const) {
      const result = configWindow({ ...user, scopes: { ...user.scopes, adminScopes: [scope] } }, '/');
      expect(result.entries.find((e) => e.kind === 'platform')?.href).toBe(href);
    }
    for (const role of ['operator', 'budget_admin'] as const) {
      const scope = { ...org, orgRoles: [role] };
      expect(
        configWindow({ ...user, scopes: { ...user.scopes, adminScopes: [scope] } }, '/admin/organization').route,
      ).toBe(role === 'operator' ? '/admin/execution-governance' : '/admin/budgets');
      const limited = configWindow({ ...user, scopes: { ...user.scopes, adminScopes: [scope] } }, '/');
      expect(limited.entries.filter((e) => e.group === '团队管理员').map((e) => e.title)).toEqual(['团队配置']);
    }
    const projected = configWindow(lead, '/admin/members');
    expect(projected.route).toBe('/admin/team/members');
    expect(projected.chooseTeam).toBe(true);
    expect(configWindow(user, '/admin/members').session?.teamId).toBeNull();
    expect(configWindow(user, '/admin/team/members', org.orgId, 'team-a').valid).toBe(true);
    expect(
      configWindow({ ...user, scopes: { ...user.scopes, workbenchScopes: [platform], adminScopes: [platform] } }, '/')
        .route,
    ).toBe('/admin/platform/orgs');
    act(() => root.render(<PortalWorkbenchApp key="teams" authSession={lead} initialPath="/admin/members" />));
    expect(el.textContent).toContain('请选择可管理团队');
    expect(el.querySelectorAll('.config-team-picker button')).toHaveLength(2);
    expect(el.querySelector('[aria-label="切换团队"]')).toBeNull();
    expect(el.querySelector('.sidebar')).not.toBeNull();
    act(() =>
      root.render(
        <PortalWorkbenchApp
          key="authorized"
          authSession={{ ...lead, teamId: 'team-b' }}
          initialPath="/admin/team/members"
        />,
      ),
    );
    expect(el.querySelectorAll('.config-center [data-nav-item-id]')).toHaveLength(15);
    expect(el.querySelector('[data-nav-item-id="governance.nav.admin.plugins"]')).toBeTruthy();
    expect(el.querySelector('.config-center')?.textContent).not.toContain('团队使用洞察');
    expect(el.querySelector('.tm-tree')?.textContent).not.toContain('全组织角色');
    expect(user.teamId).toBe('team-a');
    const previousUrl = window.location.href;
    try {
      window.history.replaceState(null, '', '/admin/traces?work=wrk-1&execution=exe-1&trace=span-1');
      act(() =>
        root.render(<PortalWorkbenchApp key="legacy" syncBrowserUrl initialPath="/admin/traces" authSession={user} />),
      );
      expect(window.location.pathname).toBe('/works');
      expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
        tab: 'traces',
        work: 'wrk-1',
        execution: 'exe-1',
        trace: 'span-1',
      });
      window.history.replaceState(null, '', window.location.href + '&observation=obs-1');
      act(() => el.querySelector<HTMLButtonElement>('.sidebar [data-nav-item-id]')!.click());
      expect(window.location.search).not.toMatch(/work=|trace=|execution=|observation=/);
    } finally {
      window.history.replaceState(null, '', previousUrl);
    }
  } finally {
    act(() => root.unmount());
    el.remove();
  }
});

it('keeps organization lists and runtime independent of the workbench team and limits team schedule credentials', async () => {
  const { configWindow } = await import('./web/config-window.js');
  const { bindPortalScope, portalApi, adminApi } = await import('./web/api/portal-api.js');
  const { adminData } = await import('./web/api/admin.js');
  const { orgId } = session;
  const managed = {
    ...org,
    memberName: '陈月',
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
    bindPortalScope(user);
    await adminApi(orgView).runtime(orgView, signal);
    await adminApi(orgView).adminLists(orgView, signal);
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
    expect((await load(orgView, '/admin/proactive')).proactive).toBeUndefined();
    expect(calls).toContain('/api/identity/v1/members');
    expect(calls.some((url) => url.includes('teamId='))).toBe(false);
    await adminApi(teamView).runtime(teamView, signal);
    expect(headers.at(-1)?.get('x-fasrun-admin-team-id')).toBe('team-b');
    expect(headers.at(-1)?.get('x-fasrun-surface')).toBe('team-admin');
    await portalApi.quota(user, signal);
    expect(headers.at(-1)?.get('x-fasrun-surface')).toBe('workbench');
    expect(headers.at(-1)?.get('x-fasrun-expected-team-id')).toBe('team-a');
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
  const data = await loadOrganizationDirectory(get);
  expect(data.members).toEqual([{ id: 'real' }]);
  expect(data.unavailable?.sort()).toEqual(['sync']);
  await expect(
    loadOrganizationDirectory(<T,>(url: string) =>
      url.endsWith('directory-sync/runs') ? Promise.reject(new ScopeChanged()) : get<T>(url),
    ),
  ).rejects.toBeInstanceOf(ScopeChanged);
});

it('filters team settings, edits the active team and refreshes its scope label', async () => {
  const team = { ...org.teams[0], roles: ['team_lead'] as const };
  const managed = { ...org, teams: [team] };
  const user = {
    ...session,
    apiBacked: true,
    scopes: { ...session.scopes, adminScopes: [managed], workbenchScopes: [managed] },
  };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const writes: unknown[] = [];
  let release!: () => void;
  const loading = new Promise<void>((resolve) => {
    release = resolve;
  });
  let saved: string = team.name;
  const calls: Headers[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const reply = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value)));
    if (url.endsWith('/scopes')) return reply(user.scopes);
    if (url.endsWith('/profile')) return reply({ member: { orgId: org.orgId, name: user.user.name } });
    if (url.includes('/permissions?'))
      return reply({
        orgId: org.orgId,
        memberId: org.memberId,
        effective: { permissions: [{ permission: 'work.view', allowed: true }] },
      });
    if (url.startsWith('/api/identity/v1/teams/team-a')) {
      calls.push(new Headers(init?.headers));
      if (url.endsWith('/directory'))
        return reply({
          orgId: org.orgId,
          teamId: team.teamId,
          canAdmin: false,
          teams: [{ id: team.teamId, name: team.name }],
          departments: [],
          invitations: [],
          members: [
            {
              id: 'member-b',
              name: '周一',
              email: '***@example.org',
              status: 'active',
              teams: [{ id: team.teamId, name: team.name }],
              roles: [{ scopeType: 'team', scopeRefId: team.teamId, roleCode: 'viewer', assignmentId: 'a' }],
            },
          ],
        });
      if (url.endsWith('/user-groups')) return reply({ orgId: org.orgId, teamId: team.teamId, items: [] });
      if (init?.method === 'PATCH') {
        const data = JSON.parse(init.body as string) as { name: string };
        writes.push(data);
        saved = data.name;
        return reply({ team: { name: saved } });
      }
      return loading.then(() => reply({ name: saved, logoPng: null, version: 3, slug: 'core', syncSource: 'scim' }));
    }
    if (url === '/auth/scopes/refresh') {
      const updated = { ...managed, teams: [{ ...team, name: saved }] };
      return reply({ reload: false, scopes: { ...user.scopes, adminScopes: [updated], workbenchScopes: [updated] } });
    }
    return reply({ items: [] });
  });
  const input = (selector: string, text: string) => {
    const field = el.querySelector<HTMLInputElement>(selector)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  try {
    await act(async () => {
      root.render(<PortalWorkbenchApp initialPath="/admin/team/info" authSession={user} />);
      await Promise.resolve();
    });
    expect(el.querySelector('.config-center h1')?.textContent).toBe('配置中心');
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeTruthy();
    await act(async () => {
      release();
      await loading;
    });
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeNull();
    expect(el.querySelector('.team-config-tools small')?.textContent).toBe('灵控智能 / 核心研发组');
    const nav = () => Array.from(el.querySelectorAll('.team-config-nav [data-nav-item-id]'), (n) => n.textContent);
    expect(el.querySelector('[data-testid^=page-admin-variables]')).toBeNull();
    expect(el.textContent).not.toContain('通知渠道路由规则');
    expect(nav()).toContain('团队信息');
    act(() => el.querySelector<HTMLButtonElement>('[aria-label="全部展开"]')!.click());
    expect(el.querySelectorAll('.team-config-group[aria-expanded=false]')).toHaveLength(0);
    act(() => input('[aria-label="搜索配置项"]', '策略'));
    expect(nav()).toEqual(['执行策略', '预算策略']);
    act(() => input('[aria-label="搜索配置项"]', '节点'));
    expect(nav()).toEqual([]);
    act(() => input('[aria-label="搜索配置项"]', ''));
    const submit = el.querySelector<HTMLButtonElement>('.team-info [type=submit]')!;
    expect(submit.disabled).toBe(true);
    act(() => input('#team-name', '研发 A'));
    expect(submit.disabled).toBe(false);
    await act(async () => {
      submit.click();
      await Promise.resolve();
    });
    expect(el.querySelector('.team-info [type=submit]')).toBe(submit);
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeNull();
    expect(writes).toEqual([{ name: '研发 A', expectedVersion: 3 }]);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(
      calls.every(
        (headers) =>
          headers.get('x-fasrun-surface') === 'team-admin' && headers.get('x-fasrun-admin-team-id') === 'team-a',
      ),
    ).toBe(true);
    expect(el.querySelector('.team-config-tools small')?.textContent).toBe('灵控智能 / 研发 A');

    expect(nav().slice(0, 2)).toEqual(['团队信息', '团队权限']);
    await act(async () => {
      el.querySelector<HTMLButtonElement>('[data-nav-item-id="identity.nav.admin.team-permissions"]')!.click();
      await Promise.resolve();
    });
    expect(el.querySelector('.team-permissions h2')?.textContent).toBe('团队权限');
    expect(el.querySelectorAll('.team-permissions .org-grant')).toHaveLength(6);
    expect(el.querySelector('.team-permissions')?.textContent).toContain('周一');
    expect(el.querySelector('[aria-label="添加团队负责人"]')).toBeNull();
    expect(el.querySelector('[aria-label="添加合并审批人"]')).not.toBeNull();
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it('edits organization details and timezone without the workbench team scope', async () => {
  const managed = { ...org, orgRoles: ['org_admin'] as const };
  const user = {
    ...session,
    apiBacked: true,
    scopes: { ...session.scopes, adminScopes: [managed], workbenchScopes: [managed] },
  };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const calls: Headers[] = [];
  const writes: unknown[] = [];
  let release!: () => void;
  const loading = new Promise<void>((resolve) => {
    release = resolve;
  });
  let profile = {
    name: String(org.name),
    logoPng: null,
    timezone: 'Asia/Shanghai',
    notificationMailEnabled: true,
    smsSignature: null,
    smsTemplateId: null,
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const reply = (data: unknown) => Promise.resolve(new Response(JSON.stringify(data)));
    if (url.startsWith('/api/identity/v1/organization')) {
      calls.push(new Headers(init?.headers));
      if (init?.method === 'PUT') {
        writes.push(JSON.parse(init.body as string));
        return reply({ id: org.orgId });
      }
      if (init?.method === 'PATCH') {
        const payload = JSON.parse(init.body as string) as Partial<typeof profile>;
        writes.push(payload);
        profile = { ...profile, ...payload };
        return reply({ id: org.orgId });
      }
      return loading.then(() => reply(profile));
    }
    if (url === '/auth/scopes/refresh') {
      const refreshed = { ...managed, name: profile.name };
      return reply({
        reload: false,
        scopes: { ...user.scopes, adminScopes: [refreshed], workbenchScopes: [refreshed] },
      });
    }
    return reply({ items: [] });
  });
  try {
    await act(async () => {
      root.render(<PortalWorkbenchApp initialPath="/admin/organization" authSession={user} />);
      await Promise.resolve();
    });
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeTruthy();
    await act(async () => {
      release();
      await loading;
    });
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeNull();
    const id = el.querySelector<HTMLInputElement>('#org-id')!;
    expect(el.querySelector('[data-testid^=page-admin-variables]')).toBeNull();
    expect(el.textContent).not.toContain('通知渠道路由规则');
    expect(id.readOnly).toBe(true);
    expect(id.value).toBe(org.orgId);
    const field = el.querySelector<HTMLInputElement>('#org-name')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '星河智能');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      el.querySelector<HTMLButtonElement>('.team-info [type=submit]')!.click();
      await Promise.resolve();
    });
    expect(el.querySelector('#org-name')).toBe(field);
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeNull();
    expect(writes).toEqual([{ name: '星河智能' }]);
    expect(el.querySelector('.config-context small')?.textContent).toBe('星河智能');
    await act(async () => {
      el.querySelector<HTMLButtonElement>('[data-nav-item-id="identity.nav.admin.timezone"]')!.click();
      await Promise.resolve();
    });
    expect(el.querySelector('.config-center select')).toBeNull();
    const zone = el.querySelector<HTMLInputElement>('#org-timezone')!;
    expect(zone.value).toBe('(UTC+08:00) 北京、上海');
    expect(el.textContent).toContain('当前组织时间实时预览');
    expect(el.textContent).not.toContain('作为未单独设置个人时区成员的默认时区');
    act(() => zone.focus());
    const selectedZone = el.querySelector('[role=option][aria-selected=true]');
    expect(selectedZone?.textContent).toBe(zone.value || zone.placeholder);
    expect(selectedZone?.querySelector('.fr-select-check')).toBeTruthy();
    expect(el.querySelectorAll('.fr-select-check')).toHaveLength(1);
    for (const text of ['+08', 'UTC+8', 'Asia/Shanghai', '北京', '东京', '纽约']) {
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', text, zone);
        zone.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(el.querySelector('[role=option]:not([aria-disabled=true])')?.textContent, text).toMatch(
        /^\(UTC[+-]\d{2}:\d{2}\) [^/]+$/,
      );
    }
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(zone, 'taipei');
      zone.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => el.querySelector<HTMLElement>('[role=option]')!.click());
    await act(async () => {
      el.querySelector<HTMLButtonElement>('.team-info button')!.click();
      await Promise.resolve();
    });
    expect(writes.at(-1)).toEqual({ timezone: 'Asia/Taipei' });
    expect(zone.closest('.field-frame')).toBeTruthy();
    const openSettings = async (page: string) =>
      act(async () => {
        el.querySelector<HTMLButtonElement>('[data-nav-item-id="identity.nav.admin.' + page + '"]')!.click();
        await Promise.resolve();
      });
    const saveSettings = async () =>
      act(async () => {
        el.querySelector<HTMLButtonElement>('.org-preferences [type=submit]')!.click();
        await Promise.resolve();
      });
    const fill = (selector: string, value: string) =>
      act(() => {
        const input = el.querySelector<HTMLInputElement>(selector)!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await openSettings('mail');
    fill('input[aria-label=主题]', '星河通知');
    expect(el.querySelector('.os-mail-preview')?.textContent).toContain('[星河通知]');
    await saveSettings();
    expect(writes.at(-1)).toMatchObject({ mailSubject: '星河通知' });
    act(() => el.querySelector<HTMLButtonElement>('.os-form [role=switch]')!.click());
    await act(async () => {
      Array.from(document.querySelectorAll<HTMLButtonElement>('[role=dialog] button,[role=alertdialog] button'))
        .find((b) => b.textContent === '确定')!
        .click();
      await Promise.resolve();
    });
    expect(writes.at(-1)).toEqual({ notificationMailEnabled: false });
    await openSettings('sms');
    expect(el.querySelector('.org-preferences')?.textContent).toContain('不会发送短信');
    expect(el.querySelector('.os-sms')).toBeNull();
    act(() => el.querySelector<HTMLInputElement>('.os-choice input')!.click());
    fill('.os-sms input[type=url]', 'https://example.org/sms');
    fill('.os-sms input[type=password]', 'test-token');
    await saveSettings();
    expect(writes.at(-1)).toEqual({
      binding: true,
      notifications: false,
      endpoint: 'https://example.org/sms',
      token: 'test-token',
    });
    expect(el.querySelector<HTMLInputElement>('.os-sms input[type=password]')!.value).toBe('');
    await openSettings('mail');
    expect(el.querySelector('.os-form [role=switch]')!.getAttribute('aria-checked')).toBe('false');
    await openSettings('watermark');
    act(() => el.querySelector<HTMLButtonElement>('.os-form [role=switch]')!.click());
    const custom = Array.from(el.querySelectorAll('.os-watermark label'))
      .find((l) => l.textContent?.includes('自定义内容'))!
      .querySelector('input')!;
    act(() => custom.click());
    expect(el.querySelector('.org-preferences [role=alert]')).toBeNull();
    act(() => custom.click());
    expect(el.querySelector('.os-mark-preview')?.textContent).not.toContain('团队工作概览');
    expect(el.querySelector('.os-watermark [type=submit]')).toBeTruthy();
    act(() => el.querySelector<HTMLButtonElement>('.os-mark-content')!.click());
    expect(el.querySelector('.os-choice')?.textContent).toContain('当前时间');
    fill('.os-form .fr-slider input[type=range]', '21');
    expect(el.querySelector('.fr-slider input')?.getAttribute('aria-valuetext')).toBe('21%');
    expect(el.querySelector<HTMLElement>('.os-mark-preview span')!.style.opacity).toEqual('0.21');
    await saveSettings();
    expect(writes.at(-1)).toMatchObject({ watermarkEnabled: true, watermark: { opacity: 21 } });
    expect(calls.every((h) => h.get('x-fasrun-surface') === 'org-admin' && !h.has('x-fasrun-admin-team-id'))).toBe(
      true,
    );
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it('creates team user groups separately from permission roles and adds a member', async () => {
  const team = { ...org.teams[0], roles: ['team_lead'] as const };
  const managed = { ...org, teams: [team] };
  const user = {
    ...session,
    apiBacked: true,
    scopes: { ...session.scopes, adminScopes: [managed], workbenchScopes: [managed] },
  };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const groups: { id: string; name: string; memberIds: string[] }[] = [];
  const requests: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const reply = (data: unknown) => Promise.resolve(new Response(JSON.stringify(data)));
    if (!url.startsWith('/api/identity/v1/teams/team-a/user-groups')) return reply({ items: [] });
    if (init?.body) {
      const payload = JSON.parse(init.body as string) as { name: string; add: string[] };
      requests.push([url, init.method, payload]);
      if (init.method === 'POST') groups.push({ id: 'tug_a', name: payload.name, memberIds: [] });
      if (init.method === 'PATCH') {
        if (payload.add) groups[0]!.memberIds.push(...payload.add);
        else Object.assign(groups[0]!, { roleCodes: (payload as { roles?: string[] }).roles });
      }
      return reply({ id: 'tug_a' });
    }
    return reply({
      teamId: 'team-a',
      items: groups,
      departments: [{ id: 'd', name: '研发' }],
      people: [{ id: 'mem_1', name: '林夏', email: 'lin@example.org', department: '研发', departmentId: 'd' }],
    });
  });
  const click = async (selector: string, text: string) => {
    await act(async () => {
      Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
        .find((b) => b.textContent === text)!
        .click();
      await Promise.resolve();
    });
  };
  try {
    await act(async () => {
      root.render(<PortalWorkbenchApp initialPath="/admin/team/user-groups" authSession={user} />);
      await Promise.resolve();
    });
    await click('.team-group-empty button', '创建用户组');
    const input = document.querySelector<HTMLInputElement>('[role=dialog] input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '外包');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('[role=dialog] button', '确定');
    await click('.team-user-groups button', '添加成员');
    act(() => document.querySelector<HTMLInputElement>('.team-picker [aria-label=选择研发]')!.click());
    await click('[role=dialog] button', '确定');
    expect(el.querySelector('.team-user-groups')?.textContent).not.toMatch(/绑定角色|未绑定|删除用户组/);
    act(() => el.querySelector<HTMLButtonElement>('.team-group-row .directory-more')!.click());
    expect([...el.querySelectorAll('.team-group-row [role=menuitem]')].map((b) => b.textContent)).toEqual([
      '重命名',
      '删除',
    ]);
    expect(el.querySelector('.team-user-groups tbody')?.textContent).toContain('lin@example.org');
    expect(requests).toEqual([
      ['/api/identity/v1/teams/team-a/user-groups', 'POST', { name: '外包' }],
      ['/api/identity/v1/teams/team-a/user-groups/tug_a', 'PATCH', { add: ['mem_1'] }],
    ]);
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it('restores the timestamped watermark after DOM removal or style tampering', async () => {
  const root = createRoot(document.createElement('div'));
  const node = () => document.querySelector<HTMLElement>('.org-screen-watermark')!;
  const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
  try {
    act(() =>
      root.render(
        <ScreenWatermark
          name="Alice"
          email=""
          timezone="UTC"
          dark={false}
          mark={{ name: true, timestamp: true, custom: '', email: false, opacity: 21 }}
        />,
      ),
    );
    expect(node().style.backgroundImage).toBeTruthy();
    expect(decodeURIComponent(node().style.backgroundImage)).toMatch(/Alice.*\d{4}-\d\d-\d\d \d\d:\d\d/);
    node().style.display = 'none';
    node().hidden = true;
    node().className = 'removed';
    await flush();
    expect(node().style.display).toBe('block');
    expect(node().hidden).toBe(false);
    node().remove();
    await flush();
    expect(node().style.opacity).toBe('0.21');
  } finally {
    act(() => root.unmount());
  }
  expect(node()).toBeNull();
});

it('redirects operator team information and organization information to authorized pages', () => {
  const entry = { ...org, orgRoles: ['operator'] as const, teams: [{ ...org.teams[0], roles: ['operator'] as const }] };
  const user = { ...session, scopes: { ...session.scopes, adminScopes: [entry] } };
  expect(resolveConfig(user, '/admin/team/info', org.orgId, 'team-a').route).toBe('/admin/team/execution-policy');
  expect(resolveConfig(user, '/admin/organization').route).not.toBe('/admin/organization');
});

it('checks idle sessions without interaction and refreshes workbench watermark on a remote scope signal', async () => {
  const { defaultMemberSecurity, defaultWatermark } = await import('@fasrun/plugin-identity-common');
  const entry = { ...org, memberSecurity: { ...defaultMemberSecurity, idleMinutes: 1, searchOnly: true } };
  const user = { ...session, apiBacked: true, scopes: { ...session.scopes, workbenchScopes: [entry] } };
  const el = document.createElement('div');
  const root = createRoot(el);
  const { XINGHE_ABOUT_DATA } = await import('@fasrun/plugin-entry-web');
  const timers = vi.spyOn(window, 'setTimeout');
  const requests: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    if (url === '/api/identity/v1/about') return Promise.resolve(Response.json(XINGHE_ABOUT_DATA));
    requests.push(url);
    return Promise.resolve(
      Response.json(
        url === '/auth/scopes/refresh'
          ? {
              reload: false,
              scopes: {
                ...user.scopes,
                workbenchScopes: [
                  { ...entry, memberName: '远洋', watermarkEnabled: true, watermark: defaultWatermark },
                ],
              },
            }
          : { items: [] },
      ),
    );
  });
  try {
    await act(async () => {
      root.render(<PortalWorkbenchApp initialPath="/about" authSession={user} />);
      await Promise.resolve();
    });
    const timer = timers.mock.calls.find((call) => call[1] === 60000)?.[0];
    expect(timer).toBeTypeOf('function');
    requests.length = 0;
    if (typeof timer === 'function') timer();
    expect(requests).toContain('/auth/session');
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'fasrun:scopes', newValue: JSON.stringify({ orgId: org.orgId }) }),
      );
      await Promise.resolve();
    });
    expect(requests.filter((u) => u === '/auth/scopes/refresh')).toHaveLength(1);
    expect(el.querySelector('.sidebar-profile')?.textContent).toContain('远洋');
    expect(document.querySelector('.org-screen-watermark')).not.toBeNull();
  } finally {
    act(() => root.unmount());
    timers.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('binds tenant invite rotation, platform roles, settings and trusted publishers to the platform proxy', async () => {
  const { organizationApi, platformApi, bindPortalScope } = await import('./web/api/portal-api.js');
  const publisher = { publisher: '@partner', signingKeyRef: 'kms://plugin' };
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    expect(headers.get('x-fasrun-surface')).toBe('platform-admin');
    expect(headers.get('x-fasrun-expected-org-id')).toBe(PLATFORM_ORG_ID);
    expect(headers.get('x-fasrun-expected-team-id')).toBe('');
    calls.push({
      url,
      method: options.method ?? 'GET',
      body: typeof options.body === 'string' ? (JSON.parse(options.body) as unknown) : null,
    });
    return Promise.resolve(Response.json({ settings: {}, items: [publisher] }));
  });
  try {
    bindPortalScope(session);
    const invitation = { name: '林夏', email: 'lin@example.org', roleCode: 'operator' as const };
    const settings = { domainTls: { primaryDomain: 'console.example.org' } };
    await organizationApi.inviteMember(invitation);
    await organizationApi.resendAdmin('org_a');
    await platformApi.save(settings);
    await platformApi.registerPublisher(publisher);
    expect(await platformApi.listPublishers()).toEqual([publisher]);
    expect(calls).toEqual([
      { method: 'POST', url: '/api/identity/v1/platform/members/invite', body: invitation },
      { method: 'POST', url: '/api/identity/v1/platform/organizations/org_a/resend-admin-invite', body: {} },
      { method: 'PUT', url: '/api/identity/v1/platform/settings', body: settings },
      { method: 'POST', url: '/api/governance/v1/platform/trusted-publishers', body: publisher },
      { method: 'GET', url: '/api/governance/v1/platform/trusted-publishers', body: null },
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

function platformSession(): PortalAuthSession {
  const platform = {
    ...org,
    orgId: PLATFORM_ORG_ID,
    memberName: '陈月',
    orgRoles: ['platform_admin'] as const,
    teams: [],
    allTeamsOption: true,
  };
  return {
    ...session,
    apiBacked: true,
    orgId: PLATFORM_ORG_ID,
    teamId: null,
    teamName: null,
    roles: ['platform_admin'],
    permissions: ['org.provision', 'platform.backup_view', 'platform.upgrade', 'telemetry.manage'],
    scopes: {
      currentOrgId: PLATFORM_ORG_ID,
      currentTeamId: null,
      adminScopes: [platform],
      workbenchScopes: [platform],
    },
  };
}
it.each(['viewer', 'team_lead', 'org_admin', 'platform_admin'] as const)(
  'renders /specimen with an independent theme for live %s sessions',
  async (role) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const scope = {
      ...org,
      orgRoles: role === 'org_admin' ? [role] : [],
      teams: [{ ...org.teams[0], roles: role === 'team_lead' ? [role] : org.teams[0].roles }],
    };
    const auth: PortalAuthSession =
      role === 'platform_admin'
        ? platformSession()
        : {
            ...session,
            apiBacked: true,
            roles: [role],
            scopes: {
              ...session.scopes,
              currentOrgId: org.orgId,
              currentTeamId: 'team-a',
              workbenchScopes: [scope],
              adminScopes: role === 'viewer' ? [] : [scope],
            },
          };
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        Response.json({
          items: [],
          preferences: { onboarding: { dismissed: true, completedStepIds: [], skippedStepIds: [] } },
        }),
      ),
    );
    try {
      await act(async () => {
        root.render(<PortalWorkbenchApp authSession={auth} initialTheme="dark" initialPath="/specimen" />);
        await Promise.resolve();
      });
      const specimen = el.querySelector('[data-testid=ui-specimen-page]');
      expect(specimen?.tagName).toBe('SECTION');
      expect(el.querySelector('main main, .config-center')).toBeNull();
      expect(el.textContent).not.toContain('当前页面暂不可用');
      const preview = specimen!.closest('[data-theme]');
      expect(preview?.getAttribute('data-theme')).toBe('dark');
      act(() => specimen!.querySelector<HTMLButtonElement>('[aria-label="切换主题模式"]')!.click());
      expect(preview?.getAttribute('data-theme')).toBe('light');
      expect(preview?.parentElement?.closest('[data-theme]')?.getAttribute('data-theme')).toBe('dark');
    } finally {
      act(() => root.unmount());
      el.remove();
      vi.unstubAllGlobals();
    }
  },
);
it('shares one authenticated backup check across the platform console and clears the banner after saving', async () => {
  const { XINGHE_PLATFORM_BACKUP_REPORT: report } = await import('@fasrun/plugin-identity-web');
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const requests: string[] = [];
  vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
    if (url === '/api/identity/v1/platform/backups') {
      expect(new Headers(options.headers).get('x-fasrun-surface')).toBe('platform-admin');
      requests.push(options.method ?? 'GET');
      if (options.method === 'PUT') {
        expect(JSON.parse(options.body as string)).toMatchObject({ walArchiveHealthy: true });
        return Promise.resolve(
          Response.json({
            ...report,
            alerts: [],
            alertLevel: 'ok',
            status: { ...report.status, walArchiveHealthy: true },
          }),
        );
      }
      return Promise.resolve(Response.json({ ...report, alerts: ['实连 WAL 告警'] }));
    }
    if (url === '/api/identity/v1/platform/releases')
      return Promise.resolve(Response.json({ items: [], incompatibleMachines: [] }));
    return Promise.resolve(
      Response.json({ preferences: { onboarding: { dismissed: true, completedStepIds: [], skippedStepIds: [] } } }),
    );
  });
  try {
    await act(async () => {
      root.render(<PortalWorkbenchApp authSession={platformSession()} initialPath="/admin/platform/releases" />);
      await Promise.resolve();
    });
    expect(el.querySelector('[data-testid=global-backup-alert-banner]')?.textContent).toContain('实连 WAL 告警');
    await act(async () => {
      el.querySelector<HTMLButtonElement>('[data-testid=global-backup-alert-goto]')!.click();
      await Promise.resolve();
    });
    expect(el.querySelector('[data-testid=page-platform-releases]')).toBeNull();
    expect(el.querySelector('[data-testid=c18-backup-alert-banner]')).toBeTruthy();
    const click = async (label: string) =>
      act(async () => {
        [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
        await Promise.resolve();
      });
    await click('更新备份巡检状态');
    act(() => document.querySelector<HTMLInputElement>('[name=walArchiveHealthy]')!.click());
    await click('保存巡检状态');
    expect(requests).toEqual(['GET', 'PUT']);
    expect(el.querySelector('[data-testid=c18-backup-ok-banner]')).toBeTruthy();
    expect(el.querySelector('[data-testid=global-backup-alert-banner]')).toBeNull();
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});
it('refreshes release impact after registering a candidate, clears the old page while loading telemetry, and calls the live report endpoints', async () => {
  const { LivePlatformPage } = await import('./web/LivePlatformPage.js');
  const { XINGHE_PLATFORM_RELEASES } = await import('@fasrun/plugin-identity-web');
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  let loaded!: () => void;
  const pending = new Promise<void>((resolve) => {
    loaded = resolve;
  });
  const history: string[] = [];
  const urlBase = '/api/insight/v1/platform/telemetry';
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    expect(new Headers(options.headers).get('x-fasrun-expected-org-id')).toBe(PLATFORM_ORG_ID);
    const call = (options.method ?? 'GET') + ' ' + url;
    history.push(call);
    if (url.endsWith('/releases')) {
      if (options.method === 'POST') {
        expect(JSON.parse(options.body as string)).toMatchObject({
          componentVersion: '1.0.0',
          minNodeVersion: '0.4.1',
        });
        return Response.json({ release: XINGHE_PLATFORM_RELEASES[0] });
      }
      return Response.json({
        items: XINGHE_PLATFORM_RELEASES,
        incompatibleMachines:
          history.length === 1 ? [] : [{ nodeId: 'n1', orgId: 'o1', name: '新增受影响节点', version: '0.1.0' }],
      });
    }
    if (url === urlBase) {
      await pending;
      return Response.json({ level: 1, dataAgreementRef: null });
    }
    if (url.endsWith('/preview')) {
      expect(JSON.parse(options.body as string)).toEqual({ level: 1 });
      return Response.json({ payload: { productVersion: '1.0.0' }, suppressedGroupCount: 2 });
    }
    if (url.endsWith('/send')) return Response.json({ status: 'dropped_unreachable' });
    return Response.json({ items: [] });
  });
  try {
    const click = async (label: string) =>
      act(async () => {
        [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
        await Promise.resolve();
      });
    await act(async () => {
      root.render(<LivePlatformPage path="/admin/platform/releases" />);
      await Promise.resolve();
    });
    await click('登记发布候选');
    document.querySelector<HTMLInputElement>('input[name=componentVersion]')!.value = '1.0.0';
    document.querySelector<HTMLInputElement>('input[name=minNodeVersion]')!.value = '0.4.1';
    await click('提交发布候选');
    expect(el.textContent).toContain('新增受影响节点');
    await act(async () => {
      root.render(<LivePlatformPage path="/admin/platform/telemetry" />);
      await Promise.resolve();
    });
    expect(el.textContent).not.toContain('新增受影响节点');
    expect(el.querySelector('[data-testid=config-skeleton]')).toBeTruthy();
    await act(async () => {
      loaded();
      await pending;
    });
    await click('预览 Level 1 脱敏报文');
    await click('立即测试上报');
    expect(el.textContent).toContain('端点不可达');
    expect(history.slice(3)).toEqual([
      'GET ' + urlBase,
      'GET ' + urlBase + '/reports',
      'POST ' + urlBase + '/preview',
      'GET ' + urlBase + '/reports',
      'POST ' + urlBase + '/send',
      'GET ' + urlBase + '/reports',
    ]);
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it.each([
  'variables',
  'notifications',
  'ai-employees',
  'config-migration',
  'roles',
  'auditor-roles',
  'team/variables',
  'team/notifications',
  'team/ai-employees',
  'workflows',
  'team/workflows',
  'team/audit',
  'audit',
  'auditor',
  'org-auditor',
  'mixed-auditor',
])('loads independent configuration page %s with only its selected scope', async (page) => {
  const readOnlyRoles = page === 'auditor-roles';
  if (readOnlyRoles) page = 'roles';
  const mixed = page === 'mixed-auditor';
  const auditor = mixed || page === 'auditor' || page === 'org-auditor';
  const roles = mixed ? (['org_auditor', 'budget_admin'] as const) : (['org_auditor'] as const);
  if (auditor) page = page === 'org-auditor' ? 'audit' : 'team/audit';
  const team = page.startsWith('team/');
  const managed =
    auditor || readOnlyRoles
      ? { ...org, orgRoles: roles, teams: [{ ...org.teams[0], roles }] }
      : { ...org, orgRoles: ['org_admin'] as const };
  const user = {
    ...session,
    apiBacked: true,
    scopes: {
      ...session.scopes,
      adminScopes: [managed],
      workbenchScopes: [auditor ? { ...managed, teams: [] } : managed],
    },
  };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const calls: { url: string; headers: Headers }[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, headers: new Headers(init?.headers) });
    const reply = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value)));
    if (url.endsWith('/scopes')) return reply(user.scopes);
    if (url.endsWith('/profile')) return reply({ member: { orgId: org.orgId, name: user.user.name } });
    if (url.includes('/permissions'))
      return reply({
        orgId: org.orgId,
        memberId: org.memberId,
        effective: {
          permissions: [
            'audit.view',
            'integration.manage',
            'member.manage',
            'work.view',
            ...(page.endsWith('workflows') ? ['automation.manage'] : []),
          ].map((permission) => ({
            permission,
            allowed: true,
          })),
        },
      });
    if (url.includes('/audit'))
      return reply({ items: [], chainOrgId: org.orgId, nextCursorSeq: null, teams: managed.teams });
    if (url.endsWith('/permission-rules')) return reply({ canAdmin: !readOnlyRoles, items: [] });
    if (url.endsWith('/workflow/v1/definitions'))
      return reply({
        items: [
          {
            id: 'wfd_' + '1'.repeat(26),
            teamId: 'team-a',
            name: '编排回归',
            status: 'draft',
            version: 0,
            published: null,
            graph: {
              nodes: [
                {
                  id: 'start',
                  kind: 'step',
                  catalogKey: 'workflow.human',
                  catalogVersion: '1.0.0',
                  waitKind: 'human',
                  dependsOn: [],
                  inputs: {},
                },
              ],
            },
          },
        ],
      });
    if (url.endsWith('/workflow/v1/catalog/steps'))
      return reply({ items: [{ key: 'workflow.human', version: '1.0.0', resumable: true }] });
    if (url.includes('/saved-views') && auditor && url.includes('teamId='))
      return Promise.resolve(new Response(null, { status: 403 }));
    return reply({ items: [] });
  });
  try {
    await act(async () => {
      await Promise.resolve();
      root.render(<PortalWorkbenchApp initialPath={'/admin/' + page} authSession={user} />);
    });
    const content = el.querySelector('[data-testid="page-admin-' + page.split('/').at(-1) + '"]');
    expect(content, el.querySelector('.config-content')?.textContent ?? '').toBeTruthy();
    if (page === 'roles') {
      expect(content?.textContent).toContain('权限矩阵');
      expect(content?.textContent?.includes('只读模式')).toBe(readOnlyRoles);
      expect(calls.find((c) => c.url.endsWith('/permission-rules'))?.headers.get('x-fasrun-surface')).toBe('org-admin');
      expect(el.querySelector('[aria-label="任务进度"]')).toBeTruthy();
    }
    if (page.endsWith('workflows')) {
      expect(content?.textContent).toContain('定义与编排');
      const defs = calls.find((c) => c.url.endsWith('/workflow/v1/definitions'));
      expect(defs?.headers.get('x-fasrun-surface')).toBe(team ? 'team-admin' : 'org-admin');
      expect(defs?.headers.get('x-fasrun-admin-team-id')).toBe(team ? 'team-a' : null);
      const requestCount = () => calls.filter((c) => c.url.endsWith('/workflow/v1/definitions')).length;
      const count = requestCount();
      act(() =>
        [...content!.querySelectorAll('button')].find((btn) => btn.textContent?.includes('添加审批字段'))!.click(),
      );
      await act(async () => {
        root.render(
          <PortalWorkbenchApp initialPath={'/admin/' + page} authSession={{ ...user, scopes: { ...user.scopes } }} />,
        );
        await Promise.resolve();
      });
      expect(el.textContent).toContain('人工审批表单 · 1/16');
      expect(requestCount()).toBe(count);
    }
    if (!page.endsWith('audit'))
      expect(calls.filter((c) => /\/(admin-runtime|admin-templates|traces)\b/.test(c.url))).toEqual([]);
    if (page.endsWith('audit')) {
      const url = team ? '/api/governance/v1/teams/team-a/audit/events?' : '/api/governance/v1/audit?';
      expect(calls.some((c) => c.url.startsWith(url))).toBe(true);
      if (auditor && team && !mixed) {
        expect(calls.find((c) => c.url.startsWith(url))?.headers.get('x-fasrun-surface')).toBe('org-admin');
        expect(el.querySelectorAll('.config-center [data-nav-item-id]')).toHaveLength(1);
      }
      if (!team) {
        act(() => content!.querySelector<HTMLElement>('[aria-label="所属团队"]')!.click());
        await act(async () => {
          Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
            .find((n) => n.textContent === org.teams[0].name)!
            .click();
          await Promise.resolve();
        });
        expect(calls.some((c) => c.url.startsWith(url) && c.url.includes('teamId=team-a'))).toBe(true);
      }
      const saved = calls.filter((c) => c.url.startsWith('/api/entry/v1/saved-views?'));
      expect(saved.length).toBeGreaterThan(0);
      if (auditor) expect(saved.every((c) => !c.headers.has('x-fasrun-admin-team-id'))).toBe(true);
      expect(saved.some((c) => c.url.includes('teamId='))).toBe(!auditor);
      expect(content?.textContent).not.toContain('视图加载失败');
      if (team) {
        expect(content?.textContent).toContain('团队审计日志');
        expect(content?.querySelector('[aria-label="所属团队"]')).toBeNull();
        expect(content?.textContent).not.toContain('域事件死信队列');
      } else {
        await act(async () => {
          await Promise.resolve();
          Array.from(content!.querySelectorAll('button'))
            .find((node) => node.textContent === '域事件死信队列')!
            .click();
        });
        const event = calls.find((c) => c.url.includes('/domain-events/dead-letters'));
        expect(event?.headers.get('x-fasrun-surface')).toBe('org-admin');
        expect(event?.headers.has('x-fasrun-admin-team-id')).toBe(false);
        expect(event?.headers.has('x-fasrun-team-id')).toBe(false);
      }
    }
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it('limits workflow event streams to the approved configuration scope', () => {
  const team = { ...org.teams[0], roles: ['team_lead'] as const };
  const scoped = {
    ...session,
    scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: [] as const, teams: [team] }] },
  };
  const close = vi.fn();
  let url = '';
  vi.stubGlobal(
    'EventSource',
    class {
      close = close;
      constructor(path: string) {
        url = path;
      }
    },
  );
  try {
    const unsubscribe = workflowStudioApi(scoped).subscribe('wfr_' + '1'.repeat(26), vi.fn());
    const target = new URL(url);
    expect(proxyScope(scoped, workflowStreamHeaders(target)!)).toEqual({ orgId: org.orgId, teamId: 'team-a' });
    target.searchParams.set('_expectedTeam', 'other');
    expect(proxyScope(scoped, workflowStreamHeaders(target)!)).toBeNull();
    target.searchParams.set('_expectedTeam', '');
    expect(proxyScope(scoped, workflowStreamHeaders(target)!)).toBeNull();
    unsubscribe();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
it('sends an employee without a conflicting persona and never overrides external tool cards', async () => {
  const requests: unknown[] = [];
  vi.stubGlobal('fetch', (_url: string, opts: RequestInit) => {
    requests.push(JSON.parse(opts.body as string));
    const common = { orgId: session.orgId, ownerMemberId: session.user.memberId };
    const msg = { ...common, conversationId: 'chat' };
    return Promise.resolve(
      new Response(
        JSON.stringify(
          _url.endsWith('/messages')
            ? {
                conversation: { ...common, id: 'chat', surface: 'workbench', contextRef: { teamId: session.teamId } },
                assistantMessage: msg,
                userMessage: msg,
              }
            : { actionId: 'action', kind: 'confirm_action', status: 'confirmed' },
        ),
      ),
    );
  });
  try {
    const client = createAssistantClient(session, 'workbench');
    const employeeId = 'aem_' + '1'.repeat(26);
    await client.send(
      '分析',
      '/works',
      undefined,
      'wrk_a',
      { provider: 'custom', modelId: 'alpha' },
      undefined,
      undefined,
      'workbench',
      'spec_reviewer',
      employeeId,
    );
    expect(requests[0]).toMatchObject({ employeeId, contextRef: { teamId: 'team-a', workId: 'wrk_a' } });
    expect(requests[0]).not.toHaveProperty('personaId');
    for (const source of ['plugin', 'workflow', 'mcp'] as const) {
      await client.decide(
        {
          id: 'action',
          source,
          kind: 'confirm_action',
          toolName: 'submit',
          actionLabel: '提交',
          targetObject: 'wrk_current',
          parameters: {},
          estimatedCostUsd: 0,
          confirmationToken: 'confirm',
          requiresSecondApprover: false,
          status: 'pending',
        },
        'confirm',
        { workId: 'wrk_b' },
      );
      expect(requests.at(-1)).toEqual({ decision: 'confirm', confirmationToken: 'confirm' });
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  'tab=library',
  'tab=guidelines',
  'document=ogl_01J0XINGHE0000000000000002',
  'tab=guidelines&document=ogl_01J0XINGHE0000000000000002',
])('opens knowledge citations in guidelines for %s', async (query) => {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => {
      root.render(<PortalWorkbenchApp initialPath={'/knowledge?' + query} rolePreset="org_admin" />);
      await Promise.resolve();
    });
    expect(el.querySelector('#tab-guidelines')?.getAttribute('aria-selected')).toBe('true');
    if (query.includes('document='))
      expect(document.querySelector('[role=dialog]')?.textContent).toContain('凭据隔离与数据库多租户红线');
  } finally {
    act(() => root.unmount());
    el.remove();
  }
});
it.each([0, 2])(
  'refreshes only on SSE messages and stops after repeated errors or authorization loss (readyState %i)',
  (state) => {
    const streams: Stream[] = [];
    class Stream {
      static CLOSED = 2;
      readyState = state;
      onopen?: () => void;
      onmessage?: () => void;
      onerror?: () => void;
      close = vi.fn();
      constructor() {
        streams.push(this);
      }
    }
    vi.stubGlobal('EventSource', Stream);
    try {
      const refresh = vi.fn(),
        fail = vi.fn();
      const unsubscribe = workflowStudioApi(session).subscribe('run', refresh, fail);
      const stream = streams[0]!;
      stream.onopen?.();
      expect(refresh).not.toHaveBeenCalled();
      stream.onmessage?.();
      expect(refresh).toHaveBeenCalledOnce();
      if (!state) {
        stream.onerror?.();
        stream.onerror?.();
        expect(fail).not.toHaveBeenCalled();
      }
      stream.onerror?.();
      expect(fail).toHaveBeenCalledOnce();
      expect(stream.close).toHaveBeenCalledOnce();
      unsubscribe();
    } finally {
      vi.unstubAllGlobals();
    }
  },
);
