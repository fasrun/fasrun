// @vitest-environment happy-dom
// TC-UI-008: Personal Workbench M5 Insights (B13 Analytics, B14 Costs with zero-money personal subscriptions, B15 Activity) & Work Detail M5 Risk Score/External Checks/Completed-Work Feedback, role visibility, and light/dark axe-core (SF-9 T008, D-8, R-entry-010, R-insight-005, R-orchestration-012, R-connect-009).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { PortalWorkbenchApp } from './web/PortalWorkbenchApp.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderApp(node: ReactElement): {
  container: HTMLDivElement;
  unmount: () => void;
  rerender: (next: ReactElement) => void;
} {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    rerender: (next) => {
      act(() => root.render(next));
    },
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function getInsightsNavIds(container: HTMLElement): string[] {
  const nav = container.querySelector('[data-testid="sidebar-insights-nav"]');
  if (!nav) return [];
  return Array.from(nav.querySelectorAll('[data-nav-item-id]')).map((el) => el.getAttribute('data-nav-item-id') ?? '');
}

describe('TC-UI-008: Personal Workbench B13–B15 Insights & Work Detail M5 Risk/Checks/Feedback', () => {
  it('switches the cost preview from a team lead to a read-only member', () => {
    const ui = renderApp(<PortalWorkbenchApp initialPath="/insights/costs" rolePreset="team_lead" />);
    try {
      expect(ui.container.textContent).not.toContain('调整预算');
      expect(ui.container.textContent).not.toContain('预算策略配置');
      ui.rerender(<PortalWorkbenchApp initialPath="/insights/costs" rolePreset="member" />);
      expect(ui.container.querySelector('.ip-team-budget')?.textContent).toContain('只读');
      expect(ui.container.querySelector('[data-testid="toast-stack"]')?.textContent).toContain(
        '已切换为「普通成员」（团队预算只读）',
      );
    } finally {
      ui.unmount();
    }
  });

  it('R-entry-010.S1 renders B13 Analytics, B14 Costs (personal subscription never shows currency), and B15 Activity on Xinghe Tech data for ordinary member', () => {
    // B13 Analytics as ordinary member (Gu Xingchen, product team only)
    const b13 = renderApp(<PortalWorkbenchApp initialPath="/insights/analytics" rolePreset="member" />);
    try {
      expect(getInsightsNavIds(b13.container)).toEqual([
        'insight.nav.workbench.analytics',
        'insight.nav.workbench.costs',
        'insight.nav.workbench.activity',
      ]);
      // Ordinary member MUST NOT see Admin Console entry
      expect(b13.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      expect(b13.container.querySelector('[data-testid="page-personal-analytics"]')).not.toBeNull();
      expect(b13.container.querySelector('[data-testid="b13-personal-completed"]')?.textContent).toContain('3');
      expect(b13.container.querySelector('[data-testid="b13-personal-saved-hours"]')?.textContent).toContain('10');
      expect(b13.container.querySelector('[data-testid="b13-team-funnel-card"]')).not.toBeNull();
      expect(b13.container.querySelector('[data-testid="b13-entry-habits-card"]')).not.toBeNull();
    } finally {
      b13.unmount();
    }

    // B14 Costs: personal subscription card & team subscription card MUST NEVER display money symbols
    const b14 = renderApp(<PortalWorkbenchApp initialPath="/insights/costs" rolePreset="member" />);
    try {
      expect(b14.container.querySelector('[data-testid="page-personal-costs"]')).not.toBeNull();
      expect(b14.container.querySelector('[data-testid="b14-personal-api-cost"]')?.textContent).toContain('$5.00');
      expect(b14.container.querySelector('[data-testid="b14-team-api-cost"]')?.textContent).toContain('$10.40');

      const personalSubCard = b14.container.querySelector('[data-testid="b14-personal-sub-card"]')!;
      expect(personalSubCard.textContent).toContain('9 次');
      expect(personalSubCard.textContent).not.toMatch(/[$¥€£]/);

      const teamSubCard = b14.container.querySelector('[data-testid="b14-team-sub-card"]')!;
      expect(teamSubCard.textContent).toContain('15 次');
      expect(teamSubCard.textContent).not.toMatch(/[$¥€£]/);
    } finally {
      b14.unmount();
    }

    // B15 Activity: shows only own team activity & supports personal/feedback filter
    const b15 = renderApp(<PortalWorkbenchApp initialPath="/insights/activity" rolePreset="member" />);
    try {
      expect(b15.container.querySelector('[data-testid="page-personal-activity"]')).not.toBeNull();
      // Member in product team should NOT see security team SF-1049
      expect(b15.container.textContent).not.toContain('SF-1049');
      expect(b15.container.textContent).toContain('SF-1048');

      act(() => {
        (b15.container.querySelector('[data-testid="b15-filter-personal"]') as HTMLButtonElement).click();
      });
      const personalItems = b15.container.querySelectorAll('[data-is-personal="true"]');
      const nonPersonalItems = b15.container.querySelectorAll('[data-is-personal="false"]');
      expect(personalItems.length).toBeGreaterThan(0);
      expect(nonPersonalItems.length).toBe(0);
    } finally {
      b15.unmount();
    }
  });

  it('R-entry-010.S1 renders Work Detail M5 risk breakdown, external check links, and completes post-completion feedback loop into B13/B15', () => {
    const app = renderApp(
      <PortalWorkbenchApp
        initialPath="/works/detail"
        initialWorkId="wrk_01J0XINGHE0000000000001048"
        initialWorkTab="review"
        rolePreset="member"
      />,
    );
    try {
      // M5 Risk Score Breakdown + External Checks with external URLs on PR #204
      expect(app.container.querySelector('[data-testid="work-tab-review"]')).not.toBeNull();
      const breakdown = app.container.querySelector('[data-testid="review-risk-breakdown-204"]')!;
      expect(breakdown.textContent).toContain('确定性信号下限');
      expect(breakdown.textContent).toContain('14');
      expect(breakdown.textContent).toContain('AI 评审补充分');
      expect(breakdown.textContent).toContain('4');
      expect(breakdown.textContent).toContain('AI 评审意见不计为人工批准');
      expect(breakdown.textContent).toContain('billing-precision-check');
      expect(app.container.textContent).toContain('SonarQube 质量门禁');
      expect(app.container.querySelector('a[href*="sonar.xinghe.internal"]')).not.toBeNull();

      // Completed-work lightweight feedback card
      expect(app.container.querySelector('[data-testid="work-feedback-card"]')).not.toBeNull();
      const commentInput = app.container.querySelector(
        '[data-testid="work-feedback-comment-input"]',
      ) as HTMLInputElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '低风险自动合并体验流畅，测试覆盖很稳', commentInput);
        commentInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        (app.container.querySelector('[data-testid="work-feedback-submit-btn"]') as HTMLButtonElement).click();
      });
      const submitted = app.container.querySelector('[data-testid="work-feedback-submitted-banner"]')!;
      expect(submitted.textContent).toContain('满意');
      expect(submitted.textContent).toContain('仅枚举评分已写入');
      expect(app.container.querySelector('[data-testid="toast-stack"]')?.textContent).toContain('product_event');

      // Navigate to B15 Activity and verify new feedback appears in live timeline
      act(() => {
        (
          app.container.querySelector('[data-testid="nav-item-insight.nav.workbench.activity"]') as HTMLButtonElement
        ).click();
      });
      act(() => {
        app.container.querySelector<HTMLButtonElement>('.ip-type-picker>button')!.click();
      });
      for (const option of app.container.querySelectorAll<HTMLInputElement>('.ip-type-picker input')) {
        if (option.getAttribute('aria-label') !== '评审') act(() => option.click());
      }
      act(() => {
        app.container.querySelector<HTMLButtonElement>('.ip-type-picker .ip-menu button:last-child')!.click();
      });
      const feedbackRows = app.container.querySelectorAll('[data-testid^="b15-item-wfb_"]');
      expect(feedbackRows.length).toBeGreaterThanOrEqual(3);
    } finally {
      app.unmount();
    }
  });

  it('R-entry-010.S2 blocks pure platform_admin from B13–B15 personal workbench routes', () => {
    for (const path of ['/insights/analytics', '/insights/costs', '/insights/activity']) {
      const blocked = renderApp(<PortalWorkbenchApp initialPath={path} rolePreset="platform_admin" />);
      try {
        expect(blocked.container.querySelector('[data-testid="sidebar-insights-nav"]')).toBeNull();
        expect(blocked.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();
      } finally {
        blocked.unmount();
      }
    }
  });

  it('R-entry-010.S2 passes axe-core with zero serious or critical violations across B13/B14/B15 and Work Detail in light & dark themes', async () => {
    const scenarios = [
      { path: '/insights/analytics', workId: null, tab: 'spec' as const },
      { path: '/insights/costs', workId: null, tab: 'spec' as const },
      { path: '/insights/activity', workId: null, tab: 'spec' as const },
      { path: '/works/detail', workId: 'wrk_01J0XINGHE0000000000001048', tab: 'review' as const },
    ];

    for (const theme of ['light', 'dark'] as const) {
      for (const sc of scenarios) {
        const { container, unmount } = renderApp(
          <PortalWorkbenchApp
            initialPath={sc.path}
            initialTheme={theme}
            initialWorkId={sc.workId}
            initialWorkTab={sc.tab}
            rolePreset="member"
          />,
        );
        try {
          const results = await axe.run(container, {
            rules: { 'color-contrast': { enabled: false } },
          });
          const severe = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
          expect(severe, `${theme} ${sc.path} axe-core severe violations`).toEqual([]);
        } finally {
          unmount();
        }
      }
    }
  }, 90_000);
});
