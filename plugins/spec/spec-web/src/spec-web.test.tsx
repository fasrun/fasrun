// @vitest-environment happy-dom
// Unit & accessibility tests for @fasrun/plugin-spec-web B8 CurrentSpecsPage (SF-8 T010, R-spec-009, TC-UI-005).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  createSpecWebPlugin,
  CurrentSpecsPage,
  XINGHE_CURRENT_REQUIREMENTS,
  XINGHE_ORG_MAIN_SPEC_ID,
  XINGHE_SPEC_DRIFT_FINDINGS,
} from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderElement(node: ReactElement) {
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

describe('@fasrun/plugin-spec-web B8 CurrentSpecsPage', () => {
  it('TC-UI-005 renders capability tree, traceability, all 3 drift sources, human-confirmed fix action, and passes axe-core in light/dark', async () => {
    const createDriftFixWork = vi.fn();
    const state = {
      orgId: XINGHE_ORG_MAIN_SPEC_ID,
      orgName: '星河科技',
      requirements: XINGHE_CURRENT_REQUIREMENTS,
      drifts: XINGHE_SPEC_DRIFT_FINDINGS,
    };
    const plugin = createSpecWebPlugin({ getState: () => state, actions: { createDriftFixWork } });
    expect(plugin.id).toBe('fasrun.plugin.spec');
    expect(plugin.isBuiltIn).toBe(true);

    for (const theme of ['light', 'dark'] as const) {
      const { container, unmount } = renderElement(
        <FasrunThemeProvider theme={theme}>
          <main>
            <CurrentSpecsPage state={state} actions={{ createDriftFixWork }} canCreateFixWork />
          </main>
        </FasrunThemeProvider>,
      );
      try {
        expect(container.querySelector('[data-testid="drift-card-missing_test_trace"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="drift-card-untracked_spec_change"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="drift-card-periodic_agent_audit"]')).not.toBeNull();

        if (theme === 'light') {
          // Click "发起工作修正" -> requires explicit confirmation -> calls createDriftFixWork
          act(() => {
            (
              container.querySelector(
                '[data-testid="drift-start-fix-drf_01J0XINGHE0000000000000001"]',
              ) as HTMLButtonElement
            ).click();
          });
          expect(createDriftFixWork).not.toHaveBeenCalled();
          act(() => {
            (
              container.querySelector(
                '[data-testid="drift-confirm-submit-drf_01J0XINGHE0000000000000001"]',
              ) as HTMLButtonElement
            ).click();
          });
          expect(createDriftFixWork).toHaveBeenCalledTimes(1);

          // Capability filter narrows requirements
          act(() => {
            (container.querySelector('[data-testid="cap-filter-payment-gateway"]') as HTMLButtonElement).click();
          });
          expect(container.querySelector('[data-testid="spec-req-R-pay-002"]')).not.toBeNull();
          expect(container.querySelector('[data-testid="spec-req-R-trade-001"]')).toBeNull();
        }

        const axeResults = await axe.run(container);
        expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
      } finally {
        unmount();
      }
    }
  }, 30_000);
});

describe('现行规格筛选与修正确认', () => {
  const state = {
    orgId: XINGHE_ORG_MAIN_SPEC_ID,
    orgName: '星河科技',
    requirements: XINGHE_CURRENT_REQUIREMENTS,
    drifts: XINGHE_SPEC_DRIFT_FINDINGS,
  };
  it('keeps read-only access and distinguishes resolved, dismissed and work created', () => {
    const drifts = state.drifts.map((d, i) => ({
      ...d,
      status: (['resolved', 'dismissed', 'work_created'] as const)[i] ?? d.status,
    }));
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        state={{ ...state, drifts }}
        actions={{ createDriftFixWork: vi.fn() }}
        canCreateFixWork={false}
      />,
    );
    try {
      expect(container.querySelector('[data-testid^="drift-start-fix-"]')).toBeNull();
      expect(container.textContent).toContain('已解决');
      expect(container.textContent).toContain('已忽略');
      expect(container.textContent).toContain('修正工作进行中');
      expect(container.querySelectorAll('.bar-ok')).toHaveLength(1);
    } finally {
      unmount();
    }
  });
  it('shows empty states without invalid coverage or write actions', () => {
    const { container, unmount } = renderElement(
      <CurrentSpecsPage state={{ ...state, drifts: [], requirements: [] }} actions={{ createDriftFixWork: vi.fn() }} />,
    );
    try {
      expect(container.textContent).toContain('暂无现行规格');
      expect(container.textContent).toContain('暂无漂移记录');
      expect(container.textContent).not.toContain('NaN');
    } finally {
      unmount();
    }
  });
  it('supports cancellation and ignores double submit', () => {
    const createDriftFixWork = vi.fn();
    const { container, unmount } = renderElement(<CurrentSpecsPage state={state} actions={{ createDriftFixWork }} />);
    const click = (selector: string) =>
      act(() => {
        (container.querySelector(selector) as HTMLButtonElement).click();
      });
    try {
      click('.dr-right button');
      click('.confirm-box .btn-outline');
      expect(createDriftFixWork).not.toHaveBeenCalled();
      click('.dr-right button');
      const submit = container.querySelector('.confirm-box .btn-primary') as HTMLButtonElement;
      act(() => {
        submit.click();
        submit.click();
      });
      expect(createDriftFixWork).toHaveBeenCalledTimes(1);
      expect(createDriftFixWork).toHaveBeenCalledWith(state.drifts[0]);
    } finally {
      unmount();
    }
  });
});
