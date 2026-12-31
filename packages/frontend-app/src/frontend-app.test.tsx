// @vitest-environment happy-dom
// Tests for @fasrun/frontend-app plugin registry, non-overridable built-ins, server-authz visibility, CSP, and portal shell (SF-7 T001, D-1, R-platform-019.S2, TC-PLG-008).
import { ErrorCodes } from '@fasrun/contracts-core';
import {
  createDetailTabExtension,
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  createWorkbenchCardExtension,
} from '@fasrun/frontend-plugin-api';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  createFrontendAppRegistry,
  groupShellNav,
  FasrunPortalShell,
  isOriginAllowedByCsp,
  normalizeDeclaredOrigin,
} from './index.js';

function renderElement(node: ReactElement): { container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('TC-PLG-008 frontend plugin boundaries, server-authz visibility, CSP & shell (R-platform-019.S2)', () => {
  const builtInPlugin = createFrontendPlugin({
    id: 'fasrun.core',
    displayName: 'Core Shell',
    version: '1.0.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'core.nav.home',
        surface: 'workbench',
        group: 'main',
        label: '工作台',
        path: '/',
        order: 1,
        requiredPermissions: ['work.view'],
      }),
      createPageExtension({
        id: 'core.workbench.home',
        surface: 'workbench',
        path: '/',
        title: '工作台首页',
        requiredPermissions: ['work.view'],
        render: () => (
          <section>
            <h1>工作台首页</h1>
          </section>
        ),
      }),
      createNavItemExtension({
        id: 'core.nav.admin.execution-policy',
        surface: 'admin',
        group: 'runtime',
        label: '总控调度',
        path: '/admin/execution-policy',
        order: 1,
        requiredPermissions: ['observe.view'],
      }),
      createPageExtension({
        id: 'core.admin.execution-policy',
        surface: 'admin',
        path: '/admin/execution-policy',
        title: '总控调度',
        requiredPermissions: ['observe.view'],
        render: () => (
          <section>
            <h1>总控调度</h1>
          </section>
        ),
      }),
    ],
  });

  const validThirdPartyPlugin = createFrontendPlugin({
    id: 'partner.quality-board',
    displayName: 'Quality Board',
    version: '1.0.0',
    externalOrigins: ['https://quality.partner.example'],
    extensions: [
      createNavItemExtension({
        id: 'partner.nav.quality',
        surface: 'workbench',
        group: 'extensions',
        label: '质量看板',
        path: '/ext/quality',
        order: 20,
        requiredPermissions: ['work.view'],
      }),
      createPageExtension({
        id: 'partner.page.quality',
        surface: 'workbench',
        path: '/ext/quality',
        title: '质量看板',
        requiredPermissions: ['work.view'],
        render: () => (
          <section data-testid="partner-quality-page">
            <h1>质量看板</h1>
          </section>
        ),
      }),
      createWorkbenchCardExtension({
        id: 'partner.card.quality',
        title: '质量摘要',
        requiredPermissions: ['work.view'],
        render: () => <p>质量达标</p>,
      }),
      createDetailTabExtension({
        id: 'partner.tab.quality',
        target: 'work',
        tabKey: 'quality',
        label: '质量报告',
        requiredPermissions: ['work.view'],
        render: (_ctx, workId) => <p>报告 {workId}</p>,
      }),
    ],
  });

  it('rejects admin and navigation takeovers atomically', () => {
    const registry = createFrontendAppRegistry([builtInPlugin]);
    const page = createPageExtension({
      id: 'third.page',
      surface: 'admin',
      path: '/third',
      title: 'Third',
      requiredPermissions: [],
      render: () => null,
    });
    const nav = createNavItemExtension({
      id: 'third.nav',
      surface: 'workbench',
      group: 'extensions',
      path: '/third',
      label: 'Third',
      requiredPermissions: [],
    });
    for (const ext of [
      page,
      { ...page, surface: 'workbench' as const, path: '/admin/new' },
      { ...nav, surface: 'admin' as const },
      { ...nav, group: 'main' },
      { ...nav, semanticGroup: '库' },
      { ...nav, path: '/works' },
      { ...page, replacesBuiltInId: 'core.shell' },
    ]) {
      expect(() => registry.registerPlugin({ ...validThirdPartyPlugin, extensions: [ext] })).toThrow();
      expect(registry.listPlugins()).toHaveLength(1);
    }
    registry.registerPlugin({ ...validThirdPartyPlugin, extensions: [nav] });
    const groups = groupShellNav(registry.getVisibleNavItems('workbench', new Set()));
    expect(groups.map((g) => g.group)).toContain('扩展');
  });
  it('contains synchronous page failures and protects each renderable slot', () => {
    const perms = new Set(['work.view']);
    const ctx = {
      orgId: 'org',
      teamId: null,
      memberId: 'member',
      memberDisplayName: 'Member',
      effectivePermissions: perms,
      hasTeamRole: false,
      theme: 'light' as const,
      currentPath: '/ext/quality',
      hasPermission: () => true,
      navigate: () => {},
    };
    const registry = createFrontendAppRegistry([
      {
        ...validThirdPartyPlugin,
        extensions: validThirdPartyPlugin.extensions.map((ext) =>
          ext.kind === 'page'
            ? {
                ...ext,
                render: () => {
                  throw new Error('failed before JSX');
                },
              }
            : ext,
        ),
      },
    ]);
    const resolved = registry.resolvePage(ctx.currentPath, perms);
    if (resolved.status !== 'ok') throw new Error('missing page');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container, unmount } = renderElement(
      <>
        {resolved.page.render(ctx)}
        {registry.getVisibleWorkbenchCards(perms)[0]!.render(ctx)}
        {registry.getVisibleDetailTabs('work', perms)[0]!.render(ctx, '42')}
      </>,
    );
    try {
      expect(container.querySelectorAll('.fr-plugin-slot[data-plugin-id="partner.quality-board"]')).toHaveLength(3);
      expect(container.querySelector('[role=alert]')?.textContent).toContain('Quality Board');
      expect(container.textContent).toContain('质量达标');
      expect(container.textContent).toContain('报告 42');
    } finally {
      log.mockRestore();
      unmount();
    }
  });

  it('TC-PLG-008 accepts additive third-party extensions and rejects any attempt to replace built-in components or routes', () => {
    const registry = createFrontendAppRegistry([builtInPlugin, validThirdPartyPlugin]);
    const memberPerms = new Set(['work.view']);

    expect(registry.getVisibleNavItems('workbench', memberPerms).map((n) => n.id)).toEqual([
      'core.nav.home',
      'partner.nav.quality',
    ]);
    expect(registry.getVisibleWorkbenchCards(memberPerms).map((c) => c.id)).toEqual(['partner.card.quality']);
    expect(registry.getVisibleDetailTabs('work', memberPerms).map((t) => t.tabKey)).toEqual(['quality']);
    expect(registry.resolvePage('/ext/quality', memberPerms).status).toBe('ok');

    // Attempt 1: explicit replacesBuiltInId -> FORBIDDEN
    expect(() =>
      registry.registerPlugin(
        createFrontendPlugin({
          id: 'rogue.replace',
          displayName: 'Rogue',
          version: '1.0.0',
          extensions: [
            createPageExtension({
              id: 'rogue.page',
              surface: 'workbench',
              path: '/ext/rogue',
              title: 'Rogue',
              requiredPermissions: [],
              replacesBuiltInId: 'core.workbench.home',
              render: () => null,
            }),
          ],
        }),
      ),
    ).toThrowError(/cannot replace built-in/i);

    // Attempt 2: hijack reserved built-in route "/" -> FORBIDDEN
    try {
      registry.registerPlugin(
        createFrontendPlugin({
          id: 'rogue.route',
          displayName: 'Rogue Route',
          version: '1.0.0',
          extensions: [
            createPageExtension({
              id: 'rogue.home',
              surface: 'workbench',
              path: '/',
              title: 'Fake Home',
              requiredPermissions: [],
              render: () => null,
            }),
          ],
        }),
      );
      expect.unreachable('should have thrown');
    } catch (err) {
      expect((err as { code?: string }).code).toBe(ErrorCodes.FORBIDDEN);
    }

    // Attempt 3: override protected built-in ID -> FORBIDDEN
    expect(() =>
      registry.registerPlugin(
        createFrontendPlugin({
          id: 'rogue.id',
          displayName: 'Rogue ID',
          version: '1.0.0',
          extensions: [
            createWorkbenchCardExtension({
              id: 'core.sidebar',
              title: 'Hijacked Sidebar',
              requiredPermissions: [],
              render: () => null,
            }),
          ],
        }),
      ),
    ).toThrowError(/protected built-in/i);
  });

  it('TC-PLG-008 enforces server effective-permission visibility, CSP declared-only origins, mobile drawer, and accessibility', async () => {
    const registry = createFrontendAppRegistry([builtInPlugin, validThirdPartyPlugin]);

    // CSP allows declared external origin & self, blocks undeclared origin, rejects wildcard / insecure HTTP
    const csp = registry.buildCspHeader();
    expect(isOriginAllowedByCsp(csp, 'https://quality.partner.example/api')).toBe(true);
    expect(isOriginAllowedByCsp(csp, 'http://127.0.0.1:7013/api/entry/v1/todos')).toBe(true);
    expect(isOriginAllowedByCsp(csp, 'https://undeclared.evil.example/steal')).toBe(false);
    expect(() => normalizeDeclaredOrigin('https://*.wildcard.example')).toThrow();
    expect(() => normalizeDeclaredOrigin('http://insecure.remote.example')).toThrow();

    // Ordinary member (work.view only): NO admin entry, NO create-work button, NO global status bar, direct /admin/execution-policy forbidden!
    const ordinaryPerms = new Set(['work.view']);
    expect(registry.canAccessAdminConsole(ordinaryPerms)).toBe(false);
    expect(registry.canShowCreateWorkAction(ordinaryPerms)).toBe(false);
    expect(registry.canShowGlobalStatusBar(ordinaryPerms, false)).toBe(false);
    expect(registry.resolvePage('/admin/execution-policy', ordinaryPerms).status).toBe('forbidden');

    const renderedOrdinary = renderElement(
      <FasrunPortalShell
        registry={registry}
        initialPath="/admin/execution-policy"
        orgId="org_xinghe"
        memberId="usr_member"
        memberDisplayName="普通成员"
        effectivePermissions={ordinaryPerms}
      />,
    );
    try {
      expect(renderedOrdinary.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      expect(renderedOrdinary.container.querySelector('[data-testid="topbar-create-work"]')).toBeNull();
      expect(renderedOrdinary.container.querySelector('[data-testid="global-status-bar"]')).toBeNull();
      expect(renderedOrdinary.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();

      const axeRes = await axe.run(renderedOrdinary.container, { rules: { 'color-contrast': { enabled: false } } });
      expect(axeRes.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    } finally {
      renderedOrdinary.unmount();
    }

    // Ops/admin member on mobile viewport: sidebar collapses into drawer, status bar only after switching to admin
    const adminPerms = new Set(['work.view', 'work.create', 'observe.view']);
    const renderedMobile = renderElement(
      <FasrunPortalShell
        registry={registry}
        initialPath="/ext/quality"
        mobileViewport
        orgId="org_xinghe"
        memberId="usr_ops"
        memberDisplayName="运维管理员"
        effectivePermissions={adminPerms}
      />,
    );
    try {
      expect(renderedMobile.container.querySelector('[data-testid="desktop-sidebar"]')).toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="mobile-nav-drawer"]')).toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="topbar-create-work"]')).not.toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="global-status-bar"]')).toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="partner-quality-page"]')).not.toBeNull();

      // Open mobile drawer via menu button
      const menuBtn = renderedMobile.container.querySelector('button[aria-label="打开导航菜单"]') as HTMLButtonElement;
      expect(menuBtn).not.toBeNull();
      act(() => {
        menuBtn.click();
      });
      expect(renderedMobile.container.querySelector('[data-testid="mobile-nav-drawer"]')).not.toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      act(() => {
        (
          renderedMobile.container.querySelector('button[aria-label="切换浅色或深色主题"]') as HTMLButtonElement
        ).click();
      });
    } finally {
      renderedMobile.unmount();
    }

    // Cover not-found route in shell and all registry/CSP edge branches
    const notFoundRender = renderElement(
      <FasrunPortalShell
        registry={registry}
        initialPath="/unknown-route"
        orgId="org_xinghe"
        memberId="usr_ops"
        memberDisplayName="运维管理员"
        effectivePermissions={adminPerms}
      />,
    );
    try {
      expect(notFoundRender.container.querySelector('[data-testid="page-not-found"]')).not.toBeNull();
    } finally {
      notFoundRender.unmount();
    }

    // Exercise additive cards and tabs without granting configuration access.
    registry.registerPlugin(
      createFrontendPlugin({
        id: 'partner.extra',
        displayName: 'Extra Panel',
        version: '1.0.0',
        extensions: [
          createWorkbenchCardExtension({
            id: 'partner.card.two',
            title: 'Card Two',
            requiredPermissions: ['work.view'],
            render: () => <div />,
          }),
          createDetailTabExtension({
            id: 'partner.tab.two',
            target: 'work',
            tabKey: 'tab-two',
            label: 'Tab Two',
            requiredPermissions: ['work.view'],
            render: () => <div />,
          }),
        ],
      }),
    );
    expect(registry.listPlugins()).toHaveLength(3);
    expect(registry.getVisibleWorkbenchCards(adminPerms)).toHaveLength(2);
    expect(registry.getVisibleDetailTabs('work', adminPerms)).toHaveLength(2);
    expect(registry.canAccessAdminConsole(new Set(['custom.admin']))).toBe(false);
    expect(registry.resolvePage('ext/quality/', adminPerms).status).toBe('ok');
    expect(registry.resolvePage('   ', adminPerms).status).toBe('ok');
    expect(registry.buildCspHeader(['https://extra.partner.example', '  '])).toContain('https://extra.partner.example');
    expect(registry.canAccessAdminConsole(new Set(['work.view']))).toBe(false);
    expect(registry.canShowGlobalStatusBar(new Set(['work.view']), true)).toBe(true);

    expect(() => registry.registerPlugin(builtInPlugin)).toThrow(/already registered/);
    expect(() =>
      registry.registerPlugin(
        createFrontendPlugin({
          id: 'dup.ext',
          displayName: 'Dup Ext',
          version: '1.0.0',
          extensions: [
            createNavItemExtension({
              id: 'partner.nav.quality',
              surface: 'workbench',
              group: 'main',
              label: 'Dup',
              path: '/ext/dup',
              requiredPermissions: [],
            }),
          ],
        }),
      ),
    ).toThrow(/Duplicate frontend extension/);
    expect(() =>
      registry.registerPlugin(
        createFrontendPlugin({
          id: 'dup.route',
          displayName: 'Dup Route',
          version: '1.0.0',
          extensions: [
            createPageExtension({
              id: 'dup.route.page',
              surface: 'workbench',
              path: '/ext/quality',
              title: 'Dup Route',
              requiredPermissions: [],
              render: () => <div />,
            }),
          ],
        }),
      ),
    ).toThrow(/already registered/);

    // CSP edge branches: malformed URL, wildcard, http non-loopback, default-src fallback, malformed target
    expect(() => normalizeDeclaredOrigin('not-a-valid-url')).toThrow(/Malformed/);
    expect(() => normalizeDeclaredOrigin('https://*.evil.example')).toThrow(/Invalid external origin/);
    expect(() => normalizeDeclaredOrigin('http://remote.insecure.example')).toThrow(/must use https/);
    expect(normalizeDeclaredOrigin('http://127.0.0.1:9999')).toBe('http://127.0.0.1:9999');
    expect(isOriginAllowedByCsp("default-src 'self'", 'not-a-url')).toBe(false);
    expect(isOriginAllowedByCsp("default-src 'self'", 'http://127.0.0.1:7013/api')).toBe(true);
    expect(isOriginAllowedByCsp("script-src 'self'", 'https://other.example')).toBe(false);
  }, 30_000);

  it('TC-UI-007 enforces platform settings secondary nav visibility exclusively for platform_admin and operator (C18 only)', () => {
    const platformBuiltIn = createFrontendPlugin({
      id: 'fasrun.platform.settings',
      displayName: 'Platform Settings',
      version: '1.0.0',
      isBuiltIn: true,
      extensions: [
        createNavItemExtension({
          id: 'platform.nav.orgs',
          surface: 'admin',
          group: 'platform',
          label: '组织与开通',
          path: '/admin/platform/orgs',
          order: 10,
          requiredPermissions: ['org.provision'],
        }),
        createNavItemExtension({
          id: 'platform.nav.backups',
          surface: 'admin',
          group: 'platform',
          label: '备份与恢复演练',
          path: '/admin/platform/backups',
          order: 50,
          requiredPermissions: ['platform.backup_view'],
        }),
      ],
    });
    const reg = createFrontendAppRegistry([builtInPlugin, platformBuiltIn]);

    const platformAdminPerms = new Set(['org.provision', 'platform.backup_view']);
    const operatorPerms = new Set(['observe.view', 'platform.backup_view']);
    const orgAdminPerms = new Set(['work.view', 'observe.view', 'member.manage']);

    expect(reg.canAccessPlatformSettings(platformAdminPerms)).toBe(true);
    expect(reg.getVisiblePlatformNavItems(platformAdminPerms).map((n) => n.id)).toEqual([
      'platform.nav.orgs',
      'platform.nav.backups',
    ]);
    expect(reg.canAccessPlatformSettings(operatorPerms)).toBe(true);
    expect(reg.getVisiblePlatformNavItems(operatorPerms).map((n) => n.id)).toEqual(['platform.nav.backups']);
    expect(reg.canAccessPlatformSettings(orgAdminPerms)).toBe(false);
    expect(reg.getVisiblePlatformNavItems(orgAdminPerms)).toEqual([]);

    // Third-party plugin cannot hijack reserved platform routes
    expect(() =>
      reg.registerPlugin(
        createFrontendPlugin({
          id: 'rogue.platform',
          displayName: 'Rogue Platform',
          version: '1.0.0',
          extensions: [
            createPageExtension({
              id: 'rogue.platform.backups',
              surface: 'admin',
              path: '/admin/platform/backups',
              title: 'Hijack',
              requiredPermissions: [],
              render: () => null,
            }),
          ],
        }),
      ),
    ).toThrowError(/cannot replace built-in route/i);
  });
});
