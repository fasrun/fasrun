// @vitest-environment happy-dom
// TC-UI-003 & TC-UI-004: Assembled Portal Domain Workbench (B3/B4/B5) & Admin Console (C1/C2/C3) with SSE, role visibility & axe-core (SF-7 T009, D-8, R-entry-006).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { ExecutionStreamEvent } from '@fasrun/plugin-orchestration-web';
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

describe('TC-UI-003 B3 Work List, B4 5-Tab Work Detail & B5 Live SSE Execution Detail', () => {
  it('TC-UI-003 distinguishes visible works from scoped statuses and expands only the selected step log', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp initialPath="/works" rolePreset="team_lead" />);
    const find = (selector: string) => container.querySelector<HTMLElement>(selector);
    const click = (selector: string) => act(() => find(selector)!.click());
    try {
      expect(find('.wl-sub')?.textContent).toMatch(/活跃工作 4 项.*「我的」.*待我处理（3 项）.*「全部」.*工作（5 项）/);
      const count = () => find('[data-testid="work-filter-all"] span')?.textContent;
      expect(count()).toBe('3');
      expect(find('.wl-views .wl-tabs button:first-child')?.textContent).toContain('我的工作');
      expect(find('.wl-controls .wl-create button')?.textContent).toBe('新建工作');
      expect(find('.wl-controls .wl-total')?.textContent).toBe('共 3 项');
      click('.wl-scope button:last-child');
      expect(count()).toBe('5');
      expect(find('.wl-views .wl-tabs button:first-child')?.textContent).toContain('全部工作');
      expect(find('.wl-controls .wl-total')?.textContent).toBe('共 5 项');
      expect(container.querySelectorAll('.wl tbody tr')).toHaveLength(5);
      click('[data-testid="work-row-SF-1049"]');
      click('.wl-steps li:first-child button');
      expect(find('.wl-steps pre')?.textContent).toBe('暂无该步骤的日志');
      click('.wl-steps li:last-child button');
      expect(find('.wl-steps pre')?.textContent).toContain('[16:16:20] PR #214');
      expect(container.querySelectorAll('.wl-steps pre')).toHaveLength(1);
      click('.wl-steps li:last-child button');
      expect(find('.wl-steps pre')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('TC-UI-003 keeps a searchable work list and preview drawer, switches by arrow keys and submits the assigned decision only once', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp initialPath="/works" rolePreset="team_lead" />);
    const find = (selector: string) => container.querySelector<HTMLElement>(selector);
    const click = (selector: string) => act(() => find(selector)!.click());
    const arrow = (key: string) =>
      act(() => {
        find('.wl-preview button')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    try {
      click('[data-testid="work-row-SF-1051"] .wl-title');
      expect(find('.wl-search input')).toBeTruthy();
      expect(find('.wl-option[aria-pressed=true]')?.textContent).toContain('推荐');
      arrow('ArrowDown');
      expect(find('.wl-preview')?.textContent).toContain('SF-1052');
      expect(find('.wl-alert button')?.textContent).toContain('查看失败日志');
      arrow('ArrowDown');
      expect(find('.wl-preview')?.textContent).toContain('SF-1049');
      expect(find('.wl-focus button:disabled')?.textContent).toContain('一键批准并合并');
      arrow('ArrowDown');
      click('.wl-steps li button');
      expect(find('.wl-steps pre')).toBeTruthy();
      click('.wl-option:last-of-type');
      expect(find('.wl-primary:disabled')).toBeTruthy();
      click('.wl-option');
      click('.wl-primary');
      expect(find('[data-testid="toast-stack"]')?.textContent).toContain('已采纳推荐项');
      expect(find('[data-testid="work-row-SF-1051"]')).toBeNull();
      expect(find('.wl-steps pre')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('TC-UI-003 keeps viewer decisions and execution logs restricted', () => {
    const { container, unmount } = renderApp(<PortalWorkbenchApp initialPath="/works" rolePreset="viewer" />);
    const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click());
    try {
      click('.wl-scope button:last-child');
      click('[data-testid="work-row-SF-1051"]');
      expect(container.querySelector('.wl-option')).toBeNull();
      click('.wl-steps li button');
      expect(container.querySelector('.wl-steps pre')?.textContent).toContain('无日志查看权限');
      expect(container.querySelector('.wl-preview')?.textContent).not.toMatch(/[¥￥$]/);
    } finally {
      unmount();
    }
  });
  it('TC-UI-003 handles assigned decisions from overview and navigates five tabs by keyboard', () => {
    const { container, unmount } = renderApp(
      <PortalWorkbenchApp
        initialPath="/works/detail"
        initialWorkId="wrk_01J0XINGHE0000000000001051"
        rolePreset="team_lead"
      />,
    );
    const find = (sel: string) => container.querySelector<HTMLElement>(sel);
    try {
      expect(container.querySelectorAll('.wd-tabs button')).toHaveLength(5);
      expect(find('.wd-focus .wl-option[aria-pressed=true]')?.textContent).toContain('推荐');
      act(() => find('.wd-focus .wl-primary')!.click());
      expect(find('[data-testid="toast-stack"]')?.textContent).toContain('已采纳推荐项');
      expect(find('.wd-focus .wl-primary')).toBeNull();
      act(() => {
        find('.wd-tabs button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      });
      expect(find('.wd-tabs button:last-child')).toBe(document.activeElement);
      expect(find('[data-testid="work-tab-activity"]')).not.toBeNull();
    } finally {
      unmount();
    }
  });
  it('TC-UI-003 keeps work detail decisions, traces, logs and team charges restricted for viewers', () => {
    const { container, unmount } = renderApp(
      <PortalWorkbenchApp
        initialPath="/works/detail"
        initialWorkId="wrk_01J0XINGHE0000000000001052"
        rolePreset="viewer"
      />,
    );
    try {
      expect(container.querySelector('.wd-focus .wl-primary')).toBeNull();
      act(() => container.querySelector<HTMLElement>('.wd-tabs button:nth-child(3)')!.click());
      const panel = container.querySelector('[data-testid="work-tab-executions"]')!;
      expect(panel.textContent).toContain('EXE-1052');
      expect(panel.textContent).not.toMatch(/[¥￥$]/);
      expect(panel.querySelector('pre, [data-testid="work-detail-open-trace-btn"]')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('TC-UI-003 navigates B3 preview drawer -> B4 five tabs (spec/plan+audit/executions/review/activity) -> B5 SSE live stream & interventions with personal subscription hiding money', () => {
    let emitSse: ((evt: ExecutionStreamEvent) => void) | null = null;
    const subscribeExecutionEvents = (listener: (evt: ExecutionStreamEvent) => void) => {
      emitSse = listener;
      return () => {
        emitSse = null;
      };
    };

    const { container, unmount } = renderApp(
      <PortalWorkbenchApp
        initialPath="/works"
        rolePreset="team_lead"
        subscribeExecutionEvents={subscribeExecutionEvents}
      />,
    );
    try {
      // B3 work list
      expect(container.querySelector('[data-testid="page-work-list"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="work-failed-hint-SF-1051"]')).not.toBeNull();

      act(() => container.querySelector<HTMLButtonElement>('[data-testid="work-row-SF-1051"] .wl-title')!.click());
      // Open B4 Work Detail for SF-1051
      act(() => {
        (container.querySelector('[data-testid="open-full-work-detail-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-work-detail"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="work-tab-spec"]')?.textContent).toContain('PR #209');

      // Switch to 计划 tab and trigger audited data-ref read
      const findTab = (label: string) =>
        Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((el) =>
          el.textContent?.includes(label),
        );
      act(() => {
        findTab('计划')?.click();
      });
      act(() => {
        (container.querySelector('[data-testid="inspect-data-ref-ref_spec_1051"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="toast-stack"]')?.textContent).toContain('ref_spec_1051');

      // Switch to 评审 tab and verify dependency-ordered PR chain + separation of duties
      act(() => {
        findTab('评审')?.click();
      });
      expect(container.querySelector('[data-testid="review-pr-215"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="review-pr-216"]')?.textContent).toContain('依赖 PR #215');

      act(() => findTab('活动时间线')?.click());
      expect(container.querySelector('[data-testid="work-tab-activity"]')?.textContent).toContain('EXE-1051-3');
      act(() => findTab('执行记录')?.click());
      expect(container.querySelector('[data-testid="work-tab-executions"]')?.textContent).toContain('个人订阅');
      // Jump to B5 Execution Detail (EXE-1051-3, personal_subscription, waiting_input)
      act(() => {
        (container.querySelector('[data-testid="work-detail-open-latest-exec-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="page-execution-detail"]')).not.toBeNull();
      const costText = container.querySelector('[data-testid="execution-cost-display"]')?.textContent ?? '';
      expect(costText).toContain('个人订阅');
      expect(costText).not.toContain('¥');
      expect(costText).not.toContain('$');

      // Live SSE update arrives in < 3s (synchronous deterministic push)
      const before = Date.now();
      act(() => {
        emitSse?.({
          executionId: 'exe_01J0XINGHE000000000010513',
          type: 'log',
          timestamp: '10:34:59',
          stepName: 'SSE 推送',
          message: '实时状态同步：等待人工回答已确认',
        });
      });
      expect(Date.now() - before).toBeLessThan(3000);
      expect(container.querySelector('[data-testid="execution-logs-stream"]')?.textContent).toContain(
        '实时状态同步：等待人工回答已确认',
      );

      // Submit waiting-input answer -> execution resumes running
      act(() => {
        (container.querySelector('[data-testid="waiting-input-submit-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="execution-waiting-input-card"]')).toBeNull();

      // Pause / takeover / cancel interventions work and cancel hides retry
      act(() => {
        (container.querySelector('[data-testid="btn-intervene-pause-resume"]') as HTMLButtonElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="btn-intervene-takeover"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('.fr-dialog[aria-modal=true]')).not.toBeNull();
      expect(container.querySelector('[data-testid="execution-cancelled-banner"]')).toBeNull();
      act(() => (container.querySelector('[data-testid="confirm-intervention"]') as HTMLButtonElement).click());
      act(() => {
        (container.querySelector('[data-testid="btn-intervene-cancel"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('.fr-dialog[aria-modal=true]')).not.toBeNull();
      expect(container.querySelector('[data-testid="execution-cancelled-banner"]')).toBeNull();
      act(() => (container.querySelector('[data-testid="confirm-intervention"]') as HTMLButtonElement).click());
      expect(container.querySelector('[data-testid="execution-cancelled-banner"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="btn-intervene-pause-resume"]')).toBeNull();
    } finally {
      unmount();
    }
  });
});

describe('TC-UI-004 Admin Console (C1 Dispatch, C2 Traces, C3 Nodes), Role Visibility & Accessibility', () => {
  it('TC-UI-004 renders C1/C2/C3 for operator/org_admin and blocks member/viewer with role-based visibility & forbidden guards', () => {
    // Operator accesses C1 -> C2 -> C3 seamlessly
    const opRender = renderApp(<PortalWorkbenchApp initialPath="/admin/dispatch" rolePreset="operator" />);
    try {
      expect(opRender.container.querySelector('[data-testid="page-admin-dispatch"]')).not.toBeNull();
      expect(opRender.container.querySelector('[data-testid="dispatch-team-backlog-card"]')?.textContent).toContain(
        '主动/定时已暂停',
      );

      // Navigate to C2 Observable Traces
      act(() => {
        (
          opRender.container.querySelector('[data-testid="nav-item-insight.nav.admin.traces"]') as HTMLButtonElement
        ).click();
      });
      expect(opRender.container.querySelector('[data-testid="page-admin-traces"]')).not.toBeNull();
      expect(
        opRender.container.querySelector('[data-testid="trace-audit-reconciliation-card"]')?.textContent,
      ).toContain('100% 核对一致');

      // Navigate to C3 Machine & Execution Nodes
      act(() => {
        (
          opRender.container.querySelector('[data-testid="nav-item-environment.nav.admin.nodes"]') as HTMLButtonElement
        ).click();
      });
      expect(opRender.container.querySelector('[data-testid="page-admin-nodes"]')).not.toBeNull();
      expect(opRender.container.textContent).toContain('legacy-dev-box.local');
      expect(opRender.container.textContent).toContain('不兼容需升级');
    } finally {
      opRender.unmount();
    }

    // Ordinary member navigating directly to /admin/traces receives forbidden page and sees NO admin entry
    const memberRender = renderApp(<PortalWorkbenchApp initialPath="/admin/traces" rolePreset="member" />);
    try {
      expect(memberRender.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();
      expect(memberRender.container.querySelector('.sidebar')).not.toBeNull();
      expect(memberRender.container.querySelector('[data-testid=config-trigger]')).toBeNull();
      expect(memberRender.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
    } finally {
      memberRender.unmount();
    }

    // Security admin does NOT hold dispatch/observe/node permissions -> /admin/nodes forbidden
    const secRender = renderApp(<PortalWorkbenchApp initialPath="/admin/nodes" rolePreset="security_admin" />);
    try {
      expect(secRender.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();
    } finally {
      secRender.unmount();
    }
  });

  it('TC-UI-003 & TC-UI-004 pass axe-core accessibility audit with 0 serious/critical violations across B3, B4, B5, C1, C2, C3 (Light & Dark)', async () => {
    const scenarios = [
      { initialPath: '/works', initialTheme: 'light' as const },
      { initialPath: '/works/detail', initialTheme: 'light' as const },
      { initialPath: '/executions/detail', initialTheme: 'light' as const },
      { initialPath: '/admin/dispatch', initialTheme: 'light' as const },
      { initialPath: '/admin/traces', initialTheme: 'dark' as const },
      { initialPath: '/admin/nodes', initialTheme: 'light' as const },
    ];

    for (const scenario of scenarios) {
      const { container, unmount } = renderApp(
        <PortalWorkbenchApp
          initialPath={scenario.initialPath}
          initialTheme={scenario.initialTheme}
          rolePreset="org_admin"
        />,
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
