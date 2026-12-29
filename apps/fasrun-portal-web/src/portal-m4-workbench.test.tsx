// @vitest-environment happy-dom
// TC-UI-005 (R-entry-009.S1, SF-8 T010, D-9): Personal Workbench M4 core frontend plugins
// (B6 Create Work, B7 Real Context-Aware Assistant Drawer, B8 Current Specs & 3-Source Drifts,
// B9 Knowledge/Processes & Read-Only Fasfile, B10 Repositories, B11 Member Machines, B19 Personal Settings 4 tabs)
// on canonical Xinghe Tech dataset with light/dark themes and zero serious/critical axe-core violations.
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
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

function setControlValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Reflect.set(proto, 'value', value, el);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('TC-UI-005 M4 Personal Workbench (B6, B7, B8-B11, B19) on Xinghe Tech dataset', () => {
  it('navigates topbar + 发起工作 to B6 form, enforces work.create role gate, and creates a live work item', () => {
    // Viewer without work.create cannot see button and gets 403 on direct /works/new navigation
    const viewer = renderApp(<PortalWorkbenchApp initialPath="/works/new" rolePreset="viewer" />);
    try {
      expect(viewer.container.querySelector('[data-testid="topbar-create-work"]')).toBeNull();
      expect(viewer.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();
    } finally {
      viewer.unmount();
    }

    // Team lead clicks + 发起工作 -> B6 CreateWorkPage -> submits new work -> appears in work list
    const lead = renderApp(<PortalWorkbenchApp initialPath="/works" rolePreset="team_lead" />);
    try {
      act(() => {
        (lead.container.querySelector('[data-testid="topbar-create-work"]') as HTMLButtonElement).click();
      });
      expect(lead.container.querySelector('[data-testid="page-create-work"]')).not.toBeNull();

      const titleInput = lead.container.querySelector('[data-testid="create-work-title"]') as HTMLInputElement;
      const goalInput = lead.container.querySelector('[data-testid="create-work-goal"]') as HTMLTextAreaElement;
      act(() => {
        setControlValue(titleInput, '星河清算对账幂等增强');
        setControlValue(goalInput, '补齐清算任务幂等键与自动化回归测试');
      });
      act(() => {
        (lead.container.querySelector('[data-testid="create-work-submit"]') as HTMLButtonElement).click();
      });

      expect(lead.container.querySelector('[data-testid="toast-stack"]')?.textContent).toContain(
        '星河清算对账幂等增强',
      );
      expect(lead.container.textContent).toContain('星河清算对账幂等增强');
    } finally {
      lead.unmount();
    }
  });

  it('replaces M3 placeholder with real B7 ContextAssistantDrawer supporting confirmation cards, dual-control draft proposals, and source links', async () => {
    const { container, unmount } = renderApp(
      <PortalWorkbenchApp initialPath="/specs" initialAssistantOpen rolePreset="org_admin" />,
    );
    try {
      expect(container.querySelector('[data-testid="context-assistant-drawer"]')).not.toBeNull();
      expect(container.textContent).not.toContain('需要平台管理员接入模型网关');
      expect(container.textContent).toContain('团队 API');

      // Ask to modify security policy as org_admin -> generates dual-control draft proposal card
      const quickBtns = [
        ...container.querySelectorAll('[data-testid="assistant-quick-prompt"]'),
      ] as HTMLButtonElement[];
      const policyBtn = quickBtns.find((b) => b.textContent?.includes('修改安全策略'));
      expect(policyBtn).toBeDefined();
      await act(async () => {
        policyBtn!.click();
        await Promise.resolve();
      });
      expect(container.querySelector('[data-testid="assistant-action-card-draft_proposal"]')).not.toBeNull();

      act(() => {
        (container.querySelector('[data-testid="assistant-card-confirm-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="assistant-card-status"]')?.textContent).toContain('陈明远 经助手');
    } finally {
      unmount();
    }
  });

  it('renders B8-B11 library navigation and B19 Personal Settings 4-tab flow including <= 90d one-time PAT creation', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp rolePreset="team_lead" />);
    try {
      // Sidebar Library section has B8, B9, B10, B11
      const libraryNav = container.querySelector('[data-testid="sidebar-library-nav"]');
      expect(libraryNav).not.toBeNull();
      expect(libraryNav?.textContent).toContain('规格管理');
      expect(libraryNav?.textContent).toContain('知识与工作流');
      expect(libraryNav?.textContent).toContain('代码仓库');
      expect(libraryNav?.textContent).toContain('执行节点');

      // B8 Current Specs
      act(() => {
        (container.querySelector('[data-testid="nav-item-spec.nav.current"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-current-specs"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="drift-card-missing_test_trace"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="drift-card-untracked_spec_change"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="drift-card-periodic_agent_audit"]')).not.toBeNull();

      // B9 Knowledge & Processes -> Read-only Fasfile
      act(() => {
        (container.querySelector('[data-testid="nav-item-knowledge.nav.library"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-knowledge-processes"]')).not.toBeNull();

      // B10 Repositories
      act(() => {
        (container.querySelector('[data-testid="nav-item-knowledge.nav.repos"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-repositories"]')).not.toBeNull();

      // B11 Member Machines (strictly owned by 周景行; hides 顾星辰 & 陈明远 machines!)
      act(() => {
        (container.querySelector('[data-testid="nav-item-environment.nav.machines"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-member-machines"]')).not.toBeNull();
      expect(container.textContent).toContain('zhou-mbp-m4.local');
      expect(container.textContent).not.toContain('gu-dev-mbp.local');
      expect(container.textContent).not.toContain('chen-admin-mac.local');

      // B19 Personal Settings opened from UserMenu -> test 4 tabs & PAT <= 90d validation + one-time plaintext
      act(() => {
        (container.querySelector('[data-testid="user-menu-trigger-sidebar"]') as HTMLButtonElement).click();
      });
      const menuButtons = [...container.querySelectorAll('[role="menuitem"]')] as HTMLButtonElement[];
      const settingsBtn = menuButtons.find((b) => b.textContent === '个人中心');
      expect(settingsBtn).toBeDefined();
      act(() => {
        settingsBtn!.click();
      });
      const full = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('展开全屏设置页'));
      act(() => {
        full!.click();
      });
      expect(container.querySelector('[data-testid="page-personal-settings"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="settings-tab-profile"]')).not.toBeNull();

      act(() => {
        (container.querySelector('#tab-roles') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="settings-tab-roles"]')).not.toBeNull();

      act(() => {
        (container.querySelector('#tab-preferences') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="settings-tab-preferences"]')).not.toBeNull();

      act(() => {
        (container.querySelector('#tab-connections') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="settings-tab-connections"]')).not.toBeNull();

      // Test > 90 days rejected and <= 90 days shows plaintext once with CLI command
      const patNameInput = container.querySelector('[data-testid="pat-name-input"]') as HTMLInputElement;
      const patDaysInput = container.querySelector('[data-testid="pat-days-input"]') as HTMLInputElement;
      act(() => {
        setControlValue(patNameInput, '自动化巡检令牌');
        setControlValue(patDaysInput, '120');
      });
      act(() => {
        (container.querySelector('[data-testid="pat-create-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="pat-error"]')?.textContent).toContain('90 天');

      act(() => {
        setControlValue(patDaysInput, '60');
      });
      act(() => {
        (container.querySelector('[data-testid="pat-create-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="pat-plaintext-once-box"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="pat-plaintext-value"]')?.textContent).toMatch(/^fasrun_pat_/);
    } finally {
      unmount();
    }
  });

  it('passes axe-core accessibility audit with 0 serious/critical violations across B6, B7, B8, B9, B10, B11, B19 in light and dark themes', async () => {
    const scenarios = [
      { initialPath: '/works/new', initialTheme: 'light' as const, initialAssistantOpen: false },
      { initialPath: '/works/new', initialTheme: 'dark' as const, initialAssistantOpen: false },
      { initialPath: '/', initialTheme: 'light' as const, initialAssistantOpen: true },
      { initialPath: '/specs', initialTheme: 'light' as const, initialAssistantOpen: false },
      { initialPath: '/specs', initialTheme: 'dark' as const, initialAssistantOpen: false },
      { initialPath: '/knowledge', initialTheme: 'light' as const, initialAssistantOpen: false },
      { initialPath: '/repos', initialTheme: 'light' as const, initialAssistantOpen: false },
      { initialPath: '/machines', initialTheme: 'light' as const, initialAssistantOpen: false },
      { initialPath: '/settings', initialTheme: 'light' as const, initialAssistantOpen: false },
      { initialPath: '/settings', initialTheme: 'dark' as const, initialAssistantOpen: false },
    ];

    for (const sc of scenarios) {
      const { container, unmount } = renderApp(
        <PortalWorkbenchApp
          initialPath={sc.initialPath}
          initialTheme={sc.initialTheme}
          initialAssistantOpen={sc.initialAssistantOpen}
          rolePreset="team_lead"
        />,
      );
      try {
        const results = await axe.run(container);
        const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(seriousOrCritical, `axe violations on ${sc.initialPath} (${sc.initialTheme})`).toEqual([]);
      } finally {
        unmount();
      }
    }
  }, 45_000);
});
