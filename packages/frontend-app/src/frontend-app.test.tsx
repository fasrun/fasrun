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
import { describe, expect, it } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  createFrontendAppRegistry,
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
        id: 'core.nav.admin.dispatch',
        surface: 'admin',
        group: 'runtime',
        label: '总控调度',
        path: '/admin/dispatch',
        order: 1,
        requiredPermissions: ['observe.view'],
      }),
      createPageExtension({
        id: 'core.admin.dispatch',
        surface: 'admin',
        path: '/admin/dispatch',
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

    // Ordinary member (work.view only): NO admin entry, NO create-work button, NO global status bar, direct /admin/dispatch forbidden!
    const ordinaryPerms = new Set(['work.view']);
    expect(registry.canAccessAdminConsole(ordinaryPerms)).toBe(false);
    expect(registry.canShowCreateWorkAction(ordinaryPerms)).toBe(false);
    expect(registry.canShowGlobalStatusBar(ordinaryPerms, false)).toBe(false);
    expect(registry.resolvePage('/admin/dispatch', ordinaryPerms).status).toBe('forbidden');

    const renderedOrdinary = renderElement(
      <FasrunPortalShell
        registry={registry}
        initialPath="/admin/dispatch"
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

    // Ops/admin member on mobile viewport: sidebar collapses into drawer, create-work & status bar visible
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
      expect(renderedMobile.container.querySelector('[data-testid="global-status-bar"]')).not.toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="partner-quality-page"]')).not.toBeNull();

      // Open mobile drawer via menu button
      const menuBtn = renderedMobile.container.querySelector('button[aria-label="打开导航菜单"]') as HTMLButtonElement;
      expect(menuBtn).not.toBeNull();
      act(() => {
        menuBtn.click();
      });
      expect(renderedMobile.container.querySelector('[data-testid="mobile-nav-drawer"]')).not.toBeNull();
      expect(renderedMobile.container.querySelector('[data-testid="toggle-surface-btn"]')).not.toBeNull();
    } finally {
      renderedMobile.unmount();
    }
  });
});
