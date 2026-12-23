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

describe('多仓库现行规格', () => {
  for (const theme of ['light', 'dark'] as const)
    it(
      '概览、同名能力域、跨仓定位与确认修正 · ' + theme,
      async () => {
        const rows = Array.from({ length: 125 }, (_, n) => ({
          repo: 'org/app-' + String(n).padStart(3, '0'),
          teamId: n % 2 ? 'B' : 'A',
          capabilityCount: 1,
          requirementCount: 1,
          scenarioCount: 1,
          coveredScenarioCount: 0,
          traceVerified: false,
          openDriftCount: n === 124 ? 1 : 0,
          workCreatedDriftCount: 0,
          lastSyncedAt: null,
        }));
        const scan = vi.fn(async () => {
          await Promise.resolve();
        });
        const fix = vi.fn(async () => {
          await Promise.resolve();
        });
        const hit = {
          repo: 'org/app-124',
          requirementId: 'R-auth-001',
          title: '登录',
          capability: 'auth',
          specPath: 'fasrun/specs/auth/spec.md',
          snippet: '登录',
        };
        const search = vi.fn(() => Promise.resolve({ items: [hit], total: 1 }));
        const load = vi.fn((repo: string) => {
          const checked = scan.mock.calls.length > 0;
          const fixed = fix.mock.calls.length > 0;
          return Promise.resolve({
            catalog: {
              repo,
              lifecycle: {
                revision: 'abc',
                changes: [],
                reports: [
                  {
                    repo,
                    revision: 'abc',
                    capability: 'auth',
                    runAt: '2026-10-10T00:00:00Z',
                    results: [{ scenarioId: 'R-auth-001.S1', passed: false, diagnostic: '登录断言失败' }],
                  },
                ],
              },
              traceVerified: checked,
              totalRequirements: 1,
              totalScenarios: 1,
              coveredScenarios: 0,
              openDriftCount: 0,
              capabilities: [
                {
                  capability: 'auth',
                  specPath: hit.specPath,
                  coveredPaths: [],
                  totalScenarioCount: 1,
                  coveredScenarioCount: 0,
                  openDriftCount: 0,
                  requirements: [
                    {
                      id: hit.requirementId,
                      title: repo + ' 登录',
                      body: '登录',
                      scenarios: [
                        {
                          id: 'R-auth-001.S1',
                          title: '登录',
                          body: 'GIVEN 登录',
                          testFiles: [],
                          testCaseIds: [],
                          traceStatus: 'missing' as const,
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            drifts: checked
              ? [
                  {
                    ...XINGHE_SPEC_DRIFT_FINDINGS[0]!,
                    repo,
                    capability: 'auth',
                    requirementId: hit.requirementId,
                    scenarioId: 'R-auth-001.S1',
                    linkedWorkId: fixed ? 'wrk_demo' : null,
                    status: fixed ? ('work_created' as const) : ('open' as const),
                    evidence: { specPath: hit.specPath },
                    resolvedAt: null,
                    createdAt: '',
                    updatedAt: '',
                    createdBy: 'me',
                    version: 1,
                  },
                ]
              : [],
          });
        });
        const submit = vi.fn(() => Promise.resolve({ workId: 'work-change' }));
        const source = {
          submit,
          load,
          search,
          summary: () => Promise.resolve({ items: rows, totalRepos: rows.length }),
          scan,
          createDriftFixWork: fix,
        };
        const { container, unmount } = renderElement(
          <FasrunThemeProvider theme={theme}>
            <main>
              <CurrentSpecsPage
                orgId="org"
                orgName="组织"
                teamNames={
                  new Map([
                    ['A', '甲'],
                    ['B', '乙'],
                  ])
                }
                summaries={rows}
                source={source}
                canCreateFixWork
              />
            </main>
          </FasrunThemeProvider>,
        );
        const get = (selector: string) => container.querySelector<HTMLElement>(selector)!;
        async function click(selector: string) {
          await act(async () => {
            get(selector).click();
            await Promise.resolve();
          });
        }
        function type(label: string, value: string) {
          const el = get('input[aria-label="' + label + '"]');
          act(() => {
            Reflect.set(HTMLInputElement.prototype, 'value', value, el);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          });
        }
        async function accessible() {
          const { violations } = await axe.run(container);
          expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
        }
        try {
          expect(load).not.toHaveBeenCalled();
          expect(get('tbody button').textContent).toBe(hit.repo);
          expect(container.querySelectorAll('tbody tr')).toHaveLength(25);
          await accessible();
          await click('[aria-label="仓库排序"]');
          await click('[role=option]:last-child');
          expect(get('tbody button').textContent).toBe('org/app-000');
          await click('tbody tr');
          expect(load).toHaveBeenCalledTimes(1);
          expect(get('.sc-title-btn').textContent).toContain('org/app-000');
          expect(container.textContent).toContain('未核对（—）');
          expect(get('.kpi-grid').textContent).not.toContain('0%');
          await click('.repo-switch button');
          type('搜索并切换仓库', '088');
          await click('.repo-options button:last-child');
          expect(get('.sc-title-btn').textContent).toContain('org/app-088');
          await click('.seg-density button:last-child');
          type('搜索规格', 'R');
          expect(document.activeElement).toBe(get('input[aria-label="搜索规格"]'));
          type('搜索规格', 'R-auth-001');
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 320));
          });
          expect(search).toHaveBeenCalledTimes(1);
          await click('.spec-hit');
          expect(get('.sc-title-btn').textContent).toContain(hit.repo);
          expect(container.querySelectorAll('[data-testid=cap-filter-auth]')).toHaveLength(1);
          expect(container.querySelector('.drift-panel')).toBeNull();
          await accessible();
          await click('.spec-tabs button:last-child');
          expect(container.querySelector('.spec-card')).toBeNull();
          await click('.dp-head-right .btn-primary');
          expect(scan).toHaveBeenCalledWith(hit.repo);
          expect(container.textContent).toContain('缺失用例追溯');
          await click('.dr-right button');
          expect(fix).not.toHaveBeenCalled();
          await accessible();
          await click('.confirm-box .btn-primary');
          expect(fix).toHaveBeenCalledWith(XINGHE_SPEC_DRIFT_FINDINGS[0]!.id);
          expect(container.textContent).toContain('wrk_demo');
          await click('.spec-tabs button:first-child');
          expect(get('.tree-pane-head').textContent).toContain('仓库能力树');
          await click('.delta-fail-note');
          expect(get('dialog').textContent).toContain('登录断言失败');
          await accessible();
          await click('.drawer-footer .btn-primary');
          await accessible();
          await click('.drawer-footer .btn-danger-soft');
          expect(submit).not.toHaveBeenCalled();
          await click('.spec-modal .btn-outline');
          expect(get('#spec-editor')).toBeTruthy();
          await click('.drawer-footer .btn-danger-soft');
          await click('.spec-modal .btn-primary');
          expect(submit).toHaveBeenCalledWith(
            expect.objectContaining({
              repo: hit.repo,
              revision: 'abc',
              operation: 'delete',
              confirmed: true,
              requirementId: hit.requirementId,
            }),
          );
          expect(get('.spec-tabs [aria-selected="true"]').textContent).toContain('进行中的变更');
        } finally {
          unmount();
        }
      },
      30000,
    );
});
