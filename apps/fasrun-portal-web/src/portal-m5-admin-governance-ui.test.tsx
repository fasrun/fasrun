// @vitest-environment happy-dom
// TC-UI-009: Admin Console M5 Governance & Extensibility UI (C5 Plugins, C10 Proactive Work, C12 Risk-Tiered Merge Rules, C13 M5 Habits/Retention/Funnel/Attribution), role visibility matrix, and light/dark axe-core (SF-9 T009, D-8, R-entry-010, R-platform-023, R-orchestration-011, R-orchestration-012, R-insight-005).
import { AdminProactiveWorkPage } from '@fasrun/plugin-orchestration-web';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { PortalWorkbenchApp, type PortalRolePreset } from './web/PortalWorkbenchApp.js';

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

function getVisibleNavIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.config-center [data-nav-item-id]')).map(
    (el) => el.getAttribute('data-nav-item-id') ?? '',
  );
}

describe('TC-UI-009: Admin Console M5 UI (C5 Plugins, C10 Proactive Work, C12 Merge Rules, C13 M5 Insights)', () => {
  it('R-entry-010.S1 C5 renders installed plugins with deprecation notice, schema auto-config form, security-admin SoD review, and blocks org-admin approval until reviewed', () => {
    // 1. org_admin view: deprecation notice, schema auto-config form, approval blocked before security review
    const orgView = renderApp(<PortalWorkbenchApp initialPath="/admin/plugins" rolePreset="org_admin" />);
    try {
      expect(orgView.container.querySelector('[data-testid="page-admin-plugins"]')).not.toBeNull();
      expect(
        orgView.container.querySelector('[data-testid="c5-deprecation-notice-pli_01J0XINGHE0000000000000002"]')
          ?.textContent,
      ).toContain('v2.0.0');
      expect(orgView.container.querySelector('[data-testid="c5-auto-config-form-card"]')).not.toBeNull();

      act(() => {
        (orgView.container.querySelector('[data-testid="c5-save-config-btn"]') as HTMLButtonElement).click();
      });
      expect(orgView.container.querySelector('[data-testid="c5-status-banner"]')?.textContent).toContain('零明文');

      // Switch to requests tab
      const reqTab = Array.from(orgView.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((b) =>
        b.textContent?.includes('审批队列'),
      )!;
      act(() => {
        reqTab.click();
      });

      // plr_...0001 has new permissions & is NOT security_reviewed -> org_admin approve button MUST be disabled
      const blockedApproveBtn = orgView.container.querySelector(
        '[data-testid="c5-approve-btn-plr_01J0XINGHE0000000000000001"]',
      ) as HTMLButtonElement;
      expect(blockedApproveBtn.disabled).toBe(true);

      // plr_...0002 IS already security_reviewed -> org_admin CAN approve
      const readyApproveBtn = orgView.container.querySelector(
        '[data-testid="c5-approve-btn-plr_01J0XINGHE0000000000000002"]',
      ) as HTMLButtonElement;
      expect(readyApproveBtn.disabled).toBe(false);
      act(() => {
        readyApproveBtn.click();
      });
      expect(
        orgView.container.querySelector('[data-testid="c5-request-status-plr_01J0XINGHE0000000000000002"]')
          ?.textContent,
      ).toContain('已批准生效');
    } finally {
      orgView.unmount();
    }

    // 2. security_admin view: completes independent security review for plr_...0001
    const secView = renderApp(<PortalWorkbenchApp initialPath="/admin/plugins" rolePreset="security_admin" />);
    try {
      const reqTab = Array.from(secView.container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((b) =>
        b.textContent?.includes('审批队列'),
      )!;
      act(() => {
        reqTab.click();
      });
      const reviewBtn = secView.container.querySelector(
        '[data-testid="c5-security-review-btn-plr_01J0XINGHE0000000000000001"]',
      ) as HTMLButtonElement;
      expect(reviewBtn.disabled).toBe(false);
      act(() => {
        reviewBtn.click();
      });
      expect(
        secView.container.querySelector('[data-testid="c5-request-status-plr_01J0XINGHE0000000000000001"]')
          ?.textContent,
      ).toContain('已通过安全审查');
    } finally {
      secView.unmount();
    }
  });

  it('C10 requires admin, confirmation and reason before automatic reception and confirms emergency stop', async () => {
    const denied = renderApp(<AdminProactiveWorkPage governance />);
    expect(denied.container.querySelector('button')).toBeNull();
    denied.unmount();
    const changes: unknown[] = [];
    const notify = vi.fn();
    let ceiling: 'auto' | 'observe' = 'observe';
    const app = renderApp(
      <AdminProactiveWorkPage
        notify={notify}
        governance
        organization={{
          orgId: 'one',
          summary: () =>
            Promise.resolve({
              ceiling,
              confirmedBy: null,
              confirmedAt: null,
              teams: [
                {
                  calibration: {
                    observingDays: 9,
                    windowDays: 7,
                    totalMatched: 6,
                    pendingCount: 1,
                    convertedCount: 4,
                    ignoredCount: 1,
                    adoptionRate: 0.8,
                    ignoreReasonBreakdown: { 重复事件: 1 },
                    estimatedWeeklyCostUsd: 8.5,
                    readyForAuto: ceiling === 'auto',
                    recommendation: '已达到推荐标准，建议仅自动接收高置信度事件',
                  },
                  teamId: 'team & 2',
                  name: '研发团队',
                  mode: 'observe',
                  effectiveMode: 'observe',
                  enabledRules: 0,
                  pendingCount: 0,
                  maxPendingDecisions: 5,
                  hits: 0,
                  pending: 0,
                  converted: 0,
                  manual: 0,
                  ignored: 0,
                  adoptionRate: null,
                  ruleHits: {},
                },
              ],
            }),
          policy: (payload) => {
            changes.push(payload);
            ceiling = 'auto';
            return Promise.resolve();
          },
          stop: () => {
            ceiling = 'observe';
            changes.push('stop');
            return Promise.resolve();
          },
        }}
      />,
    );
    const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name)!;
    const click = (name: string) =>
      act(async () => {
        button(name).click();
        await Promise.resolve();
      });
    try {
      await act(async () => {
        await Promise.resolve();
      });
      expect(app.container.querySelector('.pw-org-policy > .pw-line + small')?.textContent).toContain(
        '最近自动接收确认',
      );
      expect(app.container.querySelectorAll('.config-data-list th[scope=col]')).toHaveLength(5);
      const team = app.container.querySelector('.pw-team-summary tbody td:first-child')!;
      expect(team.textContent).toBe('研发团队');
      expect(team.querySelector('a, button, [role="link"]')).toBeNull();
      expect(app.container.textContent).not.toContain('近 7 天运行概况');
      await click('自动');
      expect(button('确认启用').disabled).toBe(true);
      const input = document.querySelector<HTMLInputElement>('input[name=confirmReason]')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '授权日常巡检');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click('确认启用');
      expect(app.container.querySelector('.pw-team-summary tbody td:last-child')?.textContent).toBe('5');
      expect(app.container.textContent).not.toContain('$8.50');
      expect(changes).toEqual([
        {
          scopeType: 'organization',
          scopeRefId: 'one',
          mode: 'auto',
          orgAdminConfirmed: true,
          confirmReason: '授权日常巡检',
        },
      ]);
      await click('一键急停');
      expect(changes).toHaveLength(1);
      await click('确认急停');
      expect(changes.at(-1)).toBe('stop');
      expect(notify.mock.calls).toEqual([
        ['接收模式已更新', 'success'],
        ['已停止全组织自动接收', 'success'],
      ]);
      expect(app.container.textContent).not.toContain('已停止全组织自动接收');
    } finally {
      app.unmount();
    }
  });
  it('R-entry-010.S1 C12 blocks auto switch without observation records, allows with observations, and C13 renders M5 retention/funnel/intensity/attribution', () => {
    const c12 = renderApp(<PortalWorkbenchApp initialPath="/admin/merge-rules" rolePreset="org_admin" />);
    try {
      const page = c12.container.querySelector('[data-testid="page-admin-merge-rules"]');
      expect(page?.querySelector('h1')?.textContent).toBe('风险分级合并');
      expect(page?.querySelector('h1 svg')).toBeNull();
      expect(page?.querySelector('.ep-note')?.textContent).toContain('AI 评审意见永不计为人工批准');
      expect(c12.container.querySelector('[data-testid="c12-mandatory-guards-card"]')).not.toBeNull();
      expect(c12.container.querySelector('[data-testid="c12-assessment-row-204"]')?.textContent).toContain('自动放行');
      expect(c12.container.querySelector('[data-testid="c12-assessment-row-219"]')?.textContent).toContain('CI 配置');

      // mar_...0003 has 0 observations -> switching to auto is blocked (422)
      act(() => {
        (
          c12.container.querySelector(
            '[data-testid="c12-rule-mar_01J0XINGHE0000000000000003-mode-auto"]',
          ) as HTMLButtonElement
        ).click();
      });
      expect(c12.container.querySelector('[data-testid="c12-status-banner"]')?.textContent).toContain(
        'orchestration.merge_rule_observation_required',
      );

      // mar_...0002 has 6 observations -> switching to auto succeeds
      act(() => {
        (
          c12.container.querySelector(
            '[data-testid="c12-rule-mar_01J0XINGHE0000000000000002-mode-auto"]',
          ) as HTMLButtonElement
        ).click();
      });
      expect(c12.container.querySelector('[data-testid="c12-status-banner"]')?.textContent).toContain('自动合并');
    } finally {
      c12.unmount();
    }

    // C13 M5 Habits, 7/30-day Retention, 5-stage Funnel, Intensity & 5-dim Attribution
    const c13 = renderApp(<PortalWorkbenchApp initialPath="/admin/usage-insights" rolePreset="org_admin" />);
    try {
      expect(c13.container.querySelector('[data-testid="c13-m5-habits-section"]')).not.toBeNull();
      expect(c13.container.querySelector('[data-testid="c13-retention-7d"]')?.textContent).toContain('75.0%');
      expect(c13.container.querySelector('[data-testid="c13-retention-30d"]')?.textContent).toContain('66.7%');
      expect(c13.container.querySelector('[data-testid="c13-conversion-funnel"]')).not.toBeNull();
      expect(c13.container.querySelector('[data-testid="c13-intensity-tables"]')).not.toBeNull();
      expect(c13.container.querySelector('[data-testid="c13-m5-attribution-card"]')).not.toBeNull();
    } finally {
      c13.unmount();
    }
  });

  it('R-entry-010.S2 enforces M5 role visibility matrix and blocks unauthorized roles on C5/C10/C12', () => {
    // A team lead has no organization plugin controls.
    const lead = renderApp(<PortalWorkbenchApp initialPath="/admin/proactive" rolePreset="team_lead" />);
    try {
      const navIds = getVisibleNavIds(lead.container);
      expect(navIds).not.toContain('governance.nav.admin.plugins');
      expect(navIds).toContain('orchestration.nav.admin.proactive');
      expect(navIds).toContain('orchestration.nav.admin.merge_rules');
    } finally {
      lead.unmount();
    }

    // Unauthorized roles receive page-forbidden on C5/C10/C12
    const forbiddenCases: readonly { readonly role: PortalRolePreset; readonly path: string }[] = [
      { role: 'member', path: '/admin/plugins' },
      { role: 'member', path: '/admin/proactive' },
      { role: 'member', path: '/admin/merge-rules' },
      { role: 'budget_admin', path: '/admin/plugins' },
      { role: 'operator', path: '/admin/merge-rules' },
      { role: 'platform_admin', path: '/admin/proactive' },
      { role: 'security_admin', path: '/admin/merge-rules' },
    ];
    for (const c of forbiddenCases) {
      const r = renderApp(<PortalWorkbenchApp initialPath={c.path} rolePreset={c.role} />);
      try {
        expect(r.container.querySelector('[data-testid="page-forbidden"]'), `${c.role} on ${c.path}`).not.toBeNull();
      } finally {
        r.unmount();
      }
    }
  });

  it('R-entry-010.S2 passes axe-core with zero serious or critical violations across C5/C10/C12/C13 in light & dark themes', async () => {
    const scenarios: readonly { readonly path: string; readonly role: PortalRolePreset }[] = [
      { path: '/admin/plugins', role: 'org_admin' },
      { path: '/admin/proactive', role: 'org_admin' },
      { path: '/admin/merge-rules', role: 'org_admin' },
      { path: '/admin/usage-insights', role: 'org_admin' },
    ];

    for (const theme of ['light', 'dark'] as const) {
      for (const sc of scenarios) {
        const { container, unmount } = renderApp(
          <PortalWorkbenchApp initialPath={sc.path} initialTheme={theme} rolePreset={sc.role} />,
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
  }, 45_000);
});
