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
