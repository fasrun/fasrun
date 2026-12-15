// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-insight-web C2 Observable Traces (SF-7 T009, D-7, D-8, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminTracesPage,
  createInsightWebPlugin,
  XINGHE_OBSERVABLE_TRACES,
  type InsightTracesStateSnapshot,
} from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const MAIN_ORG = 'org_01J0XINGHE0000000000000001';

describe('@fasrun/plugin-insight-web C2 Observable Traces', () => {
  it('filters traces, drills down into span tree & correlated logs, reconciles usage audit, and passes axe-core', async () => {
    const state: InsightTracesStateSnapshot = {
      orgId: MAIN_ORG,
      orgName: '星河科技',
      teamId: null,
      teamName: '全部团队',
      traces: XINGHE_OBSERVABLE_TRACES.filter((t) => t.orgId === MAIN_ORG),
    };
    const onOpenExecutionDetail = vi.fn();
    const plugin = createInsightWebPlugin({ getState: () => state, actions: { onOpenExecutionDetail } });
    expect(plugin.id).toBe('fasrun.plugin.insight');

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminTracesPage state={state} actions={{ onOpenExecutionDetail }} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      // Default SF-1051 trace is personal_subscription (no money)
      const reconCard = container.querySelector('[data-testid="trace-audit-reconciliation-card"]');
      expect(reconCard?.textContent).toContain('100% 核对一致');
      expect(reconCard?.textContent).not.toContain('¥');

      // Clicking a span filters correlated logs
      act(() => {
        (container.querySelector('[data-testid="trace-span-spn_1051_gate"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="trace-correlated-logs-card"]')?.textContent).toContain(
        'fasrun.gate.wait_duration',
      );

      // Filter to error traces -> shows SF-1052 (team_api ¥6.90)
      act(() => {
        (container.querySelector('[data-testid="traces-filter-error"]') as HTMLButtonElement).click();
      });
      expect(container.textContent).toContain('SF-1052');
      expect(container.textContent).toContain('¥6.90');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});
