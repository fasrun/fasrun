// @vitest-environment happy-dom
// TC-UI-002: Assembled Portal Workbench (B1/B2/B7/B16/B17/B18/B20) on canonical Xinghe Tech dataset (SF-7 T008, D-1, D-8, R-entry-006, R-platform-019).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { XINGHE_ORG_BRANCH_ID, XINGHE_ORG_MAIN_ID, XINGHE_TEAM_PRODUCT_ID } from '@fasrun/plugin-entry-web';
import { describe, expect, it } from 'vitest';
import { PortalWorkbenchApp } from './web/PortalWorkbenchApp.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderApp(node: ReactElement): { container: HTMLDivElement; unmount: () => void } {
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

describe('TC-UI-002 Assembled Portal Workbench (B1/B2/B7/B16/B17/B18/B20) on Xinghe Tech dataset', () => {
  it('maintains exact pending-todo count parity across sidebar, B2 home, B16 inbox, and global status bar before and after one-click resolve', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp rolePreset="team_lead" />);
    try {
      // Initial Xinghe Tech main org all-teams pending count MUST be 3 everywhere
      expect(container.querySelector('[data-testid="nav-badge-entry.nav.todos"]')?.textContent).toBe('3');
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('3');
      expect(container.querySelector('[data-testid="global-status-bar"]')).toBeNull();
      act(() => container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
      act(() => {
        container.querySelector<HTMLButtonElement>('[data-testid="toggle-surface-btn"]')!.click();
      });
      expect(container.querySelector('[data-testid="global-status-bar"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="status-bar-pending-count"]')?.textContent).toContain('3');
      act(() => container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
      act(() => {
        container.querySelector<HTMLButtonElement>('[data-testid="toggle-surface-btn"]')!.click();
      });
      expect(container.querySelectorAll('[data-testid^="home-adopt-"]').length).toBe(3);

      // Adopt recommended option on SF-1051 directly from B2 Home
      const adoptBtn = container.querySelector(
        '[data-testid="home-adopt-tod_01J0XINGHE0000000000001051"]',
      ) as HTMLButtonElement;
      act(() => {
        adoptBtn.click();
      });

      // Every counter drops atomically from 3 -> 2
      expect(container.querySelector('[data-testid="nav-badge-entry.nav.todos"]')?.textContent).toBe('2');
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('2');
      expect(container.querySelector('[data-testid="global-status-bar"]')).toBeNull();
      act(() => container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
      act(() => {
        container.querySelector<HTMLButtonElement>('[data-testid="toggle-surface-btn"]')!.click();
      });
      expect(container.querySelector('[data-testid="global-status-bar"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="status-bar-pending-count"]')?.textContent).toContain('2');
      act(() => container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click());
      act(() => {
        container.querySelector<HTMLButtonElement>('[data-testid="toggle-surface-btn"]')!.click();
      });
      expect(container.querySelectorAll('[data-testid^="home-adopt-"]').length).toBe(2);

      // Navigate to B16 Todo Inbox and verify pending tab shows 2 cards while completed tab includes SF-1051
      act(() => {
        (container.querySelector('[data-testid="nav-item-entry.nav.todos"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-todo-inbox"]')).not.toBeNull();
      expect(container.querySelectorAll('[data-testid^="todo-card-"]').length).toBe(2);
    } finally {
      unmount();
    }
  });

  it('switches organization & team scope via ScopeSwitcher and refreshes counts and visible items', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp rolePreset="team_lead" />);
    try {
      const scopeLabel = () => container.querySelector('[data-testid="workbench-count-definition"]')?.textContent;
      expect(scopeLabel()).toContain(' · 全部团队');
      expect(scopeLabel()).not.toContain('星河科技');
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('3');

      // Switch to 星河科技 / 业务研发组 (only 1 pending todo: SF-1051)
      act(() => {
        (container.querySelector('[data-testid="user-menu-trigger-sidebar"]') as HTMLButtonElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="scope-switcher-trigger"]') as HTMLButtonElement).click();
      });
      act(() => {
        (
          container.querySelector(
            `[data-testid="scope-option-${XINGHE_ORG_MAIN_ID}-${XINGHE_TEAM_PRODUCT_ID}"]`,
          ) as HTMLButtonElement
        ).click();
      });
      expect(scopeLabel()).toContain(' · 业务研发组');
      expect(scopeLabel()).not.toContain('星河科技');
      expect(container.querySelector('[data-testid="nav-badge-entry.nav.todos"]')?.textContent).toBe('1');
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('1');

      // Switch to 星河云研（分部） / 全部团队 (1 pending todo: CL-201)
      act(() => {
        (container.querySelector('[data-testid="user-menu-trigger-sidebar"]') as HTMLButtonElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="scope-switcher-trigger"]') as HTMLButtonElement).click();
      });
      act(() => {
        (
          container.querySelector(`[data-testid="scope-option-${XINGHE_ORG_BRANCH_ID}-all"]`) as HTMLButtonElement
        ).click();
      });
      expect(scopeLabel()).toContain(' · 全部团队');
      expect(scopeLabel()).not.toContain('星河云研（分部）');
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('1');
      expect(container.textContent).toContain('CL-201');
    } finally {
      unmount();
    }
  });

  it('enforces role-based visibility for create-work, admin console entry, and bottom global status bar', () => {
    // Ordinary team member: sees + 发起工作, hides admin console entry & global status bar
    const memberRender = renderApp(<PortalWorkbenchApp initialPath="/works" rolePreset="member" />);
    try {
      expect(memberRender.container.querySelector('[data-testid="topbar-create-work"]')).not.toBeNull();
      act(() =>
        memberRender.container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click(),
      );
      expect(memberRender.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      expect(memberRender.container.querySelector('[data-testid="global-status-bar"]')).toBeNull();
    } finally {
      memberRender.unmount();
    }

    // Read-only viewer: hides + 发起工作, admin console entry, and global status bar
    const viewerRender = renderApp(<PortalWorkbenchApp initialPath="/works" rolePreset="viewer" />);
    try {
      expect(viewerRender.container.querySelector('[data-testid="topbar-create-work"]')).toBeNull();
      act(() =>
        viewerRender.container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click(),
      );
      expect(viewerRender.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      expect(viewerRender.container.querySelector('[data-testid="global-status-bar"]')).toBeNull();
    } finally {
      viewerRender.unmount();
    }
  });

  it('supports light/dark toggle, mobile drawer, B7 assistant placeholder, B18 ⌘K search, and sidebar UserMenu B20 navigation', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp mobileViewport rolePreset="team_lead" />);
    try {
      const shell = container.querySelector('[data-testid="fasrun-portal-shell"]');
      expect(shell?.getAttribute('data-theme')).toBe('light');
      expect(shell?.getAttribute('data-mobile')).toBe('true');

      expect(container.querySelector('[data-testid="topbar-theme-toggle"]')).toBeNull();
      for (const key of ['mobile-menu-toggle', 'user-menu-trigger-sidebar', 'open-profile'])
        act(() => container.querySelector<HTMLButtonElement>('[data-testid="' + key + '"]')!.click());
      act(() => {
        (container.querySelector('[data-testid="profile-theme-toggle"]') as HTMLButtonElement).click();
      });
      expect(shell?.getAttribute('data-theme')).toBe('dark');
      expect(container.querySelector('[data-testid="mobile-nav-drawer"]')).toBeNull();

      expect(localStorage.getItem('fasrun.personal.offline.theme')).toBe('dark');
      localStorage.removeItem('fasrun.personal.offline.theme');
      act(() => container.querySelector<HTMLButtonElement>('[data-testid="profile-drawer"] .fr-drawer-close')!.click());
      // Open mobile drawer and navigate to B20 About via sidebar UserMenu
      act(() => {
        (container.querySelector('[data-testid="mobile-menu-toggle"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="mobile-nav-drawer"]')).not.toBeNull();

      act(() => {
        (container.querySelector('[data-testid="user-menu-trigger-sidebar"]') as HTMLButtonElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="user-menu-about-sidebar"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-about-fasrun"]')).not.toBeNull();

      // Open B7 real Context-Aware Assistant drawer (replaced M3 placeholder in SF-8 T010)
      act(() => {
        (container.querySelector('[data-testid="topbar-assistant-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="context-assistant-drawer"]')).not.toBeNull();
      expect(container.textContent).not.toContain('需要平台管理员接入模型网关');

      // Open B18 Command Palette via topbar trigger
      act(() => {
        (container.querySelector('[data-testid="topbar-search-trigger"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="command-palette-modal"]')).not.toBeNull();
    } finally {
      unmount();
    }
  });

  it('passes axe-core accessibility audit with 0 serious/critical violations across Light B2, B16, B17, B20 and Dark mode', async () => {
    const scenarios = [
      { initialPath: '/', initialTheme: 'light' as const },
      { initialPath: '/todos', initialTheme: 'light' as const },
      { initialPath: '/notifications', initialTheme: 'light' as const },
      { initialPath: '/about', initialTheme: 'light' as const },
      { initialPath: '/', initialTheme: 'dark' as const },
    ];

    for (const scenario of scenarios) {
      const { container, unmount } = renderApp(
        <PortalWorkbenchApp initialPath={scenario.initialPath} initialTheme={scenario.initialTheme} />,
      );
      try {
        const results = await axe.run(container);
        const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(seriousOrCritical, `axe violations on ${scenario.initialPath} (${scenario.initialTheme})`).toEqual([]);
      } finally {
        unmount();
      }
    }
  }, 90_000);
});
