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
          expect(container.querySelector('.table-footer')?.textContent).toContain(
            '当前能力共 1 条需求（支付网关 · pay-gateway）',
          );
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
      expect(container.querySelector('.drift-strip, .header-status-pill')).toBeNull();
      act(() => container.querySelector<HTMLButtonElement>('.tree-trace button')!.click());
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
      expect(container.querySelector('.drift-strip, .header-status-pill, .tree-trace button')).toBeNull();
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
      click('.spec-modal > footer .btn-outline');
      expect(createDriftFixWork).not.toHaveBeenCalled();
      click('.dr-right button');
      const submit = container.querySelector('.spec-modal > footer .btn-primary') as HTMLButtonElement;
      act(() => {
        submit.click();
        submit.click();
      });
      expect(createDriftFixWork).toHaveBeenCalledTimes(1);
      expect(createDriftFixWork).toHaveBeenCalledWith(state.drifts[0], expect.objectContaining({ direction: 'code' }));
    } finally {
      unmount();
    }
  });
});

describe('多仓库现行规格', () => {
  it('TC-UI-005 实现漂移与用例缺失分色，原始证据默认收起，修正需要确认', () => {
    const base = XINGHE_CURRENT_REQUIREMENTS[0]!;
    const sc = base.scenarios[0]!;
    const createDriftFixWork = vi.fn();
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        canCreateFixWork
        actions={{ createDriftFixWork, submit: vi.fn() }}
        state={{
          orgId: 'org',
          orgName: 'org',
          repo: base.repo,
          branch: 'main',
          traceVerified: true,
          requirements: [
            { ...base, scenarios: [{ ...sc, traceStatus: 'covered', testFiles: ['tests/refund_test.go'] }] },
          ],
          drifts: [
            {
              ...XINGHE_SPEC_DRIFT_FINDINGS[0]!,
              repo: base.repo,
              capability: base.capability,
              requirementId: base.id,
              scenarioId: sc.id,
              status: 'open',
              sourceKind: 'periodic_agent_audit',
              evidence: { log: 'threshold mismatch' },
            },
          ],
        }}
      />,
    );
    try {
      const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
      expect(container.querySelector('.status-inline.fail')?.textContent).toBe('实现漂移');
      expect(container.querySelector('.req-icon-circle.fail')).toBeTruthy();
      click('.delta-fail-note');
      expect(container.querySelector('.fail-callout:not(.warn-type) .pill-red')?.textContent).toBe(sc.id);
      expect(container.querySelector('.fail-source')?.textContent).toContain('每周漂移核对');
      expect(container.querySelector('.fail-log-box')?.textContent).toContain('threshold mismatch');
      expect(container.querySelector<HTMLDetailsElement>('.fail-evidence')?.open).toBe(false);
      click('.fail-actions .btn-primary');
      expect(createDriftFixWork).not.toHaveBeenCalled();
      expect(container.querySelector('.confirm-box')).toBeTruthy();
    } finally {
      unmount();
    }
  });
  it('TC-UI-005 仓库 CI 不冒充场景报告，缺少追溯优先展示', () => {
    const base = XINGHE_CURRENT_REQUIREMENTS[0]!;
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        actions={{ createDriftFixWork: vi.fn() }}
        state={{
          repo: base.repo,
          orgId: 'org',
          orgName: 'org',
          drifts: [],
          traceVerified: true,
          mainline: { revision: 'abc', runAt: '2026-10-10T00:00:00Z', status: 'success', runId: 7 },
          requirements: (['covered', 'missing'] as const).map((traceStatus, n) => ({
            ...base,
            id: 'R-auth-00' + n,
            scenarios: [{ ...base.scenarios[0]!, traceStatus }],
          })),
        }}
      />,
    );
    try {
      const table = container.querySelector('.spec-table')!;
      expect(table.querySelector('.status-inline.ok')?.textContent).toBe('CI 通过');
      expect(table.querySelector('.status-inline.warn')?.textContent).toBe('缺少用例');
      expect(table.textContent).not.toContain('全部通过');
      const filters = container.querySelectorAll<HTMLButtonElement>('[aria-label="规格状态筛选"] button');
      expect(filters).toHaveLength(4);
      expect(filters[0]?.getAttribute('aria-pressed')).toBe('true');
      act(() => filters[1]!.click());
      expect(filters[0]?.getAttribute('aria-pressed')).toBe('false');
      expect(filters[1]?.getAttribute('aria-pressed')).toBe('true');
      const rows = () => container.querySelectorAll('.spec-table tbody tr');
      expect(rows()).toHaveLength(1);
      expect(rows()[0]?.textContent).toContain('缺少用例');
      act(() => filters[2]!.click());
      expect(filters[2]?.getAttribute('aria-pressed')).toBe('true');
      expect(rows()).toHaveLength(0);
      act(() => filters[0]!.click());
      expect(rows()).toHaveLength(2);
    } finally {
      unmount();
    }
  });
  it('规格编辑器只在有修改时确认放弃，取消和 Esc 保留场景与表单', () => {
    const spec = XINGHE_CURRENT_REQUIREMENTS[0]!;
    const submit = vi.fn();
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        canCreateFixWork
        actions={{ submit, createDriftFixWork: vi.fn() }}
        state={{
          orgId: XINGHE_ORG_MAIN_SPEC_ID,
          orgName: '星河科技',
          repo: spec.repo,
          requirements: [spec],
          drifts: [],
          lifecycle: { revision: 'abc', changes: [], reports: [] },
        }}
      />,
    );
    const get = (selector: string) => container.querySelector<HTMLElement>(selector)!;
    const click = (selector: string) => act(() => get(selector).click());
    const escape = (selector: string) =>
      act(() => {
        get(selector).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
    try {
      click('.page-header .btn-primary');
      click('.fr-drawer-close');
      expect(get('[role=dialog]')).toBeNull();
      click('.page-header .btn-primary');
      click('#spec-editor .btn-outline');
      click('.drawer-footer .btn-outline');
      expect(get('.spec-modal').textContent).toContain('放弃未提交的修改');
      click('.spec-modal .btn-secondary');
      expect(get('.spec-modal')).toBeNull();
      expect(container.querySelectorAll('.sc-edit-card')).toHaveLength(2);
      escape('.drawer');
      escape('.spec-modal');
      expect(get('.spec-modal')).toBeNull();
      expect(container.querySelectorAll('.sc-edit-card')).toHaveLength(2);
      click('.fr-drawer-close');
      click('.spec-modal .btn-danger-soft');
      expect(get('[role=dialog]')).toBeNull();
      expect(submit).not.toHaveBeenCalled();
    } finally {
      unmount();
    }
  });
  it('按能力建议编号、展示来源路径，并在确认后提交分步场景', async () => {
    const repo = 'org/refunds';
    const submit = vi.fn(async () => {
      await Promise.resolve();
    });
    const requirements = ['auth', 'pay-refund'].map((capability, i) => ({
      ...XINGHE_CURRENT_REQUIREMENTS[0]!,
      repo,
      capability,
      capabilityLabel: i ? '退款' : '认证',
      id: i ? 'R-refund-007' : 'R-auth-001',
      specPath: 'fasrun/specs/' + capability + '/spec.md',
    }));
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        canCreateFixWork
        actions={{ submit, createDriftFixWork: vi.fn() }}
        state={{
          repo,
          orgId: 'org',
          orgName: '组织',
          requirements,
          drifts: [],
          lifecycle: { revision: 'abc', changes: [], reports: [] },
        }}
      />,
    );
    const get = (q: string) => container.querySelector<HTMLInputElement>(q)!;
    function click(q: string) {
      act(() => get(q).click());
    }
    function fill(name: string, value: string) {
      const el = get('[name="' + name + '"]');
      act(() => {
        Reflect.set(Object.getPrototypeOf(el), 'value', value, el);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    try {
      expect(get('.table-footer').textContent).toContain('当前仓库共 2 条需求（refunds）');
      click('.page-header .btn-primary');
      expect(get('[name=id]').value).toBe('R-auth-002');
      click('[aria-label="仓库 / 能力"]');
      click('[role=option]:nth-child(2)');
      expect(get('[name=id]').value).toBe('R-refund-008');
      expect(get('.form-field.full input').value).toBe('fasrun/specs/pay-refund/spec.md');
      fill('id', 'R-refund-010');
      expect(get('.drawer-sub-row .mono').textContent).toBe('R-refund-010');
      click('#spec-editor .btn-outline');
      fill('title1', '一次退款');
      click('.sc-edit-card .btn-ghost');
      expect(get('[name=title0]').value).toBe('一次退款');
      expect(get('.sc-edit-card .btn-ghost').disabled).toBe(true);
      expect(get('.sc-edit-card .pill').textContent).toBe('R-refund-010.S2');
      fill('title', '退款');
      fill('body', '说明');
      fill('GIVEN0', '已支付');
      fill('WHEN0', '申请退款');
      fill('THEN0', '尽快退回原账户');
      expect(get('.spec-checks .warning')).toBeTruthy();
      click('.bdd-group .locate-link');
      fill('AND0', 'TODO');
      expect(get('.spec-checks .invalid')).toBeTruthy();
      fill('AND0', '订单已结算');
      click('.editor-tabs button:last-child');
      expect(get('.delta-preview').textContent).toContain('ADDED Requirements');
      expect(get('.delta-preview').textContent).toContain('AND 订单已结算');
      click('.editor-tabs button:first-child');
      click('.bdd-edit-row .locate-link');
      fill('THEN0', '退回原账户');
      fill('file0', '/tmp/bad');
      expect(get('[form=spec-editor]').disabled).toBe(true);
      fill('fn0', 'testRefund');
      expect(get('[form=spec-editor]').disabled).toBe(true);
      fill('file0', 'orders.test.ts');
      expect(get('[form=spec-editor]').disabled).toBe(false);
      fill('file0', '');
      fill('fn0', '');
      click('[form=spec-editor]');
      expect(submit).not.toHaveBeenCalled();
      await act(async () => {
        get('.spec-modal .btn-primary').click();
        await Promise.resolve();
      });
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'create',
          capability: 'pay-refund',
          repo,
          requirementId: 'R-refund-010',
          scenarios: [
            { id: 'R-refund-010.S2', title: '一次退款', body: '- GIVEN 已支付\n- WHEN 申请退款\n- THEN 退回原账户' },
          ],
        }),
      );
    } finally {
      unmount();
    }
  });
  it('TC-UI-005 主干通过仍展示漂移，场景缺失与对应扫描记录只计一次', () => {
    const base = XINGHE_CURRENT_REQUIREMENTS[0]!;
    const repo = base.repo;
    const capability = base.capability;
    const revision = 'abc';
    const time = '2026-10-10T00:00:00Z';
    const requirements = ['R-auth-001', 'R-auth-002'].map((id, i) => ({
      ...base,
      id,
      scenarios: [1, 2].map((n) => ({
        ...base.scenarios[0]!,
        id: id + '.S' + n,
        traceStatus: i === 1 && n === 2 ? ('missing' as const) : ('covered' as const),
        testFiles: ['tests/auth_test.go'],
      })),
    }));
    const changes = (['archived', 'in_review'] as const).map((status, i) => ({
      id: 'c' + i,
      status,
      workId: i ? 'wrk_B' : 'wrk_A',
      workKey: i ? 'WRK-1051' : 'WRK-1001',
      updatedAt: time,
      title: '登录处理',
      layers: [
        {
          layer: 'requirements' as const,
          layerVersion: 1,
          prNumber: 214,
          prUrl: 'https://github.com/org/login/pull/214',
          status: status === 'archived' ? ('approved' as const) : status,
          updatedAt: time,
        },
      ],
      changeDir: 'login',
      request: {
        operation: 'edit' as const,
        confirmed: true as const,
        repo,
        revision,
        capability,
        requirementId: requirements[0]!.id,
        title: '登录处理',
        body: '正文',
        scenarios: [],
      },
    }));
    const reports = [
      {
        repo,
        capability,
        revision,
        runAt: time,
        results: requirements[0]!.scenarios.map((sc) => ({ scenarioId: sc.id, passed: true })),
      },
    ];
    const openWork = vi.fn();
    const drifts = requirements.map((r, i) => ({
      ...XINGHE_SPEC_DRIFT_FINDINGS[0]!,
      repo,
      capability,
      id: 'd' + i,
      requirementId: r.id,
      scenarioId: r.scenarios[i]!.id,
      status: 'open' as const,
      sourceKind: i ? ('missing_test_trace' as const) : ('untracked_spec_change' as const),
    }));
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        onOpenWork={openWork}
        actions={{ createDriftFixWork: vi.fn() }}
        state={{
          repo,
          orgId: 'org',
          orgName: 'org',
          traceVerified: true,
          requirements,
          drifts,
          lifecycle: { changes, reports, revision },
        }}
      />,
    );
    try {
      const rows = container.querySelectorAll('.spec-table tbody tr');
      expect(rows).toHaveLength(2);
      expect(rows[0]!.querySelector('.req-icon-circle.fail')).toBeTruthy();
      expect(rows[0]!.querySelector('.status-inline.ok')?.textContent).toBe('全部通过');
      expect(rows[0]!.querySelector('.tag-changing')?.textContent).toBe('WRK-1051 MODIFIED');
      expect(rows[0]!.querySelector('.req-line-2')?.textContent).toBe('WRK-1001 · 已归档');
      expect(rows[1]!.querySelector('.req-line-2')?.textContent).toBe('暂无关联工作');
      expect(rows[1]!.querySelector('.req-icon-circle.warn')).toBeTruthy();
      expect(rows[1]!.querySelector('.status-inline.warn')?.textContent).toBe('缺少用例');
      expect(rows[1]!.querySelector('.scene-main')?.textContent).toBe('追溯 1/2 场景');
      expect(rows[1]!.querySelector('.scene-sub-pill')?.textContent).toBe('auth_test.go');
      for (const [i, row] of Array.from(rows).entries()) {
        expect(row.querySelector('.delta-fail-note')?.textContent).toContain('1 项失败/异常');
        expect(row.querySelector('.delta-scenario')?.textContent).toBe(drifts[i]!.scenarioId);
        expect(row.querySelector('.row-actions-cell')?.textContent).toContain('查看异常');
      }
      act(() => container.querySelector<HTMLButtonElement>('.spec-tabs button:nth-child(2)')!.click());
      expect(container.querySelector('.change-card a')?.getAttribute('href')).toBe('/works/detail?work=WRK-1051');
      const link = container.querySelector<HTMLAnchorElement>('.change-card a')!;
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { button: 1 }]) {
        const event = new MouseEvent('click', { ...init, bubbles: true, cancelable: true });
        link.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      expect(openWork).not.toHaveBeenCalled();
      link.click();
      expect(openWork).toHaveBeenCalledWith('WRK-1051');
      expect(container.querySelector('.spec-pipeline a')?.getAttribute('href')).toBe(
        'https://github.com/org/login/pull/214',
      );
      expect(container.querySelector('.spec-pipeline')?.textContent).toContain('需求 v1');
    } finally {
      unmount();
    }
  });
  for (const theme of ['light', 'dark'] as const)
    it(
      '概览、同名能力域、跨仓定位与确认修正 · ' + theme,
      async () => {
        const rows = Array.from({ length: 125 }, (_, n) => ({
          repo: 'org/app-' + String(n).padStart(3, '0'),
          teamId: n % 2 ? 'B' : 'A',
          highDriftCount: n === 124 ? 1 : 0,
          mainlineFailed: n === 99,
          capabilityCount: 1,
          requirementCount: 1,
          scenarioCount: 1,
          coveredScenarioCount: 0,
          traceVerified: false,
          openDriftCount: n === 124 ? 1 : 0,
          workCreatedDriftCount: 0,
          lastSyncedAt: null,
        }));
        const openRepo = vi.fn();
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
        const dismissDrift = vi.fn(() => Promise.resolve());
        const reopenDrift = vi.fn(() => Promise.resolve());
        const load = vi.fn((repo: string) => {
          const checked = scan.mock.calls.length > 0;
          const fixed = fix.mock.calls.length > 0;
          return Promise.resolve({
            catalog: {
              repo,
              branch: 'release',
              preConfirmCapabilities: ['auth'],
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
                    driftCode: 'DRF-1001',
                    fixWorkKey: fixed ? 'WRK-1001' : null,
                    status: fixed
                      ? ('work_created' as const)
                      : dismissDrift.mock.calls.length > reopenDrift.mock.calls.length
                        ? ('dismissed' as const)
                        : ('open' as const),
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
          dismissDrift,
          reopenDrift,
        };
        const { container, unmount } = renderElement(
          <FasrunThemeProvider theme={theme}>
            <main>
              <CurrentSpecsPage
                onOpenRepo={openRepo}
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
          expect(container.querySelectorAll('.health-cards article')).toHaveLength(4);
          expect(get('.health-cards').textContent).toContain('高危 1');
          await click('.repo-table tbody .muted .locate-link');
          expect(openRepo).toHaveBeenCalledWith(hit.repo);
          expect(load).not.toHaveBeenCalled();
          openRepo.mockClear();
          await click('[aria-label="所属团队"]');
          await click('[role=option]:last-child');
          expect(get('tbody tr td:nth-child(2)').textContent).toBe('乙');
          await click('[aria-label="所属团队"]');
          await click('[role=option]:first-child');
          await click('.fr-list-top .df-pill:last-child');
          expect(get('tbody button').textContent).toBe('org/app-099');
          await click('.fr-list-top .df-pill:first-child');
          expect(get('tbody button').textContent).toBe(hit.repo);
          expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
          expect(get('.pager-group').textContent).toContain('10 条/页');
          await click('.pager-btn:last-child');
          await click('[aria-label="每页条数"]');
          await click('[role=option]:last-child');
          expect(container.querySelectorAll('tbody tr')).toHaveLength(50);
          expect(get('tbody button').textContent).toBe(hit.repo);
          await accessible();
          await click('[aria-label="仓库排序"]');
          await click('[role=option]:last-child');
          expect(get('tbody button').textContent).toBe('org/app-000');
          await click('tbody tr');
          expect(load).toHaveBeenCalledTimes(1);
          expect(get('.sc-title-btn').textContent).toContain('org/app-000');
          expect(container.textContent).toContain('未核对（—）');
          expect(get('.kpi-grid').textContent).not.toContain('0%');
          act(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true, bubbles: true }));
          });
          expect(document.activeElement).toBe(get('input[aria-label="搜索规格"]'));
          await click('.sc-title-btn');
          expect(get('.drawer-sub-row').textContent).toContain('现行 · release');
          expect(get('.drawer-title').textContent).toContain('R-auth-001 ');
          expect(get('.spec-description').textContent).toContain('规格说明与来源');
          expect(get('.drawer-tab:nth-child(2) .pill').textContent).toBe('—');
          await click('.segmented-btn:last-child');
          expect(get('.code-view').textContent).toContain('R-auth-001');
          await click('.segmented-btn:first-child');
          await click('.scene-tools button');
          expect(get('.trace-summary').textContent).toContain('未核对');
          expect(get('.trace-card .bdd-grid').textContent).toContain('GIVEN');
          await click('.drawer-tab:last-child');
          expect(get('.inspector-empty').textContent).toContain('暂无进行中的变更目录或 PR');
          await click('.drawer-footer .btn-outline');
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
          expect(get('[role=dialog] .drawer-title').textContent).toContain(hit.requirementId);
          await click('.fr-drawer-close');
          expect(get('.sc-title-btn').textContent).toContain(hit.repo);
          expect(container.querySelectorAll('[data-testid=cap-filter-auth]')).toHaveLength(1);
          expect(container.querySelector('.drift-panel')).toBeNull();
          await accessible();
          expect(container.querySelectorAll('.spec-tabs button')).toHaveLength(3);
          await click('.repo-group .repo-header-row');
          expect(get('.repo-group .repo-header-row').getAttribute('aria-expanded')).toBe('false');
          expect(container.querySelector('.cap-nav-btn')).toBeNull();
          expect(get('.spec-table').textContent).toContain(hit.repo);
          await click('.repo-group .repo-header-row');
          expect(get('.cap-nav-btn')).toBeTruthy();
          expect(get('.tree-summary').textContent).toContain('125 仓 · 125 能力');
          expect(get('.kpi-grid').textContent).toContain('以能力划分 · 共 125 个仓库、125 个能力');
          expect(container.querySelector('.drift-strip, .header-status-pill')).toBeNull();
          expect(get('.pager-group').textContent).toContain('10 条/页');
          expect(get('.tree-trace button').textContent).toBe('执行漂移核对');
          scan.mockRejectedValueOnce(Object.assign(Error('conflict'), { code: 'spec.trace_unavailable' }));
          await click('.tree-trace button');
          expect(get('[role=alert]').textContent).toContain('前往仓库同步');
          await click('[role=alert] .locate-link');
          expect(openRepo).toHaveBeenCalledWith(hit.repo);
          await click('.tree-trace button');
          expect(scan).toHaveBeenCalledWith(hit.repo);
          expect(container.textContent).toContain('缺失用例追溯');
          expect(get('.spec-table')).toBeTruthy();
          await click('.drift-strip-head .btn');
          expect(get('.header-status-pill').textContent).toBe('漂移提示 1 条');
          expect(get('.dot-warn')).toBeTruthy();
          expect(get('.status-inline.fail').textContent).toBe('测试失败');
          expect(get('.delta-scenario').textContent).toBe('R-auth-001.S1');
          expect(get('.delta-fail-note').textContent).toContain('2 项失败/异常');
          await click('.delta-fail-note');
          expect(get('.fail-callout:not(.warn-type) .fail-log-box').textContent).toContain('登录断言失败');
          expect(get('.fail-callout.warn-type .pill-amber').textContent).toContain('R-auth-001.S1');
          await click('.warn-type .fail-actions button:nth-of-type(2)');
          expect(get('.trace-card').textContent).toContain('R-auth-001.S1');
          await click('.fr-drawer-close');
          await click('.header-status-pill');
          expect(get('.drift-strip-body').textContent).toContain('发起工作修正');
          expect(get('.drift-item-actions .btn-secondary').textContent).toBe('查看差异');
          await click('.drift-item-actions .btn-secondary');
          expect(get('[role=dialog]').textContent).toContain(hit.specPath);
          await click('.drawer-footer .btn-outline');
          await click('.dr-right .btn-outline');
          expect(get('.spec-modal > footer .btn-primary').hasAttribute('disabled')).toBe(true);
          const note = get('.confirm-box textarea');
          act(() => {
            Reflect.set(HTMLTextAreaElement.prototype, 'value', '由现有单元测试覆盖并经过核对', note);
            note.dispatchEvent(new Event('input', { bubbles: true }));
          });
          await click('.spec-modal > footer .btn-primary');
          expect(dismissDrift).toHaveBeenCalledWith(XINGHE_SPEC_DRIFT_FINDINGS[0]!.id, {
            category: '误报',
            reason: '由现有单元测试覆盖并经过核对',
          });
          await click('.page-header .df-pill');
          expect(get('.dr-right .btn-outline').textContent).toContain('重新激活');
          await click('.dr-right .btn-outline');
          expect(reopenDrift).toHaveBeenCalledWith(XINGHE_SPEC_DRIFT_FINDINGS[0]!.id);
          await click('.dp-head-right .df-pill');
          await click('.dr-right button');
          expect(fix).not.toHaveBeenCalled();
          await accessible();
          await click('.spec-modal > footer .btn-primary');
          expect(fix).toHaveBeenCalledWith(
            XINGHE_SPEC_DRIFT_FINDINGS[0]!.id,
            expect.objectContaining({ direction: 'code' }),
          );
          expect(container.querySelector('.drift-strip, .header-status-pill')).toBeNull();
          expect(get('.tree-trace button').textContent).toBe('查看记录');
          await click('.tree-trace button');
          expect(get('[role=dialog]').textContent).toContain('WRK-1001');
          expect(get('[role=dialog]').textContent).not.toContain('wrk_demo');
          await click('.fr-drawer-close');
          await click('.spec-tabs button:first-child');
          expect(get('.tree-pane-head').textContent).toContain('仓库能力树');
          await click('.delta-fail-note');
          expect(get('[role=dialog]').textContent).toContain('登录断言失败');
          await accessible();
          await click('.drawer-footer .btn-primary');
          await accessible();
          await click('.editor-tabs button:last-child');
          expect(get('.delta-preview').textContent).toContain('MODIFIED Requirements');
          await click('.editor-tabs button:first-child');
          await click('.drawer-footer .btn-danger-soft');
          expect(submit).not.toHaveBeenCalled();
          await click('.spec-modal .btn-outline');
          expect(get('#spec-editor')).toBeTruthy();
          await click('.drawer-footer .btn-danger-soft');
          expect(get('[name=GIVEN0]')).toBeTruthy();
          expect(get('.drawer .spec-notice').textContent).toContain('须事前确认领域');
          expect(get('.spec-modal .btn-primary').hasAttribute('disabled')).toBe(true);
          for (const name of ['removalReason', 'migrationPath']) {
            const input = get('[name=' + name + ']');
            act(() => {
              Reflect.set(HTMLTextAreaElement.prototype, 'value', '新版统一身份认证已经替代旧版认证功能', input);
              input.dispatchEvent(new Event('input', { bubbles: true }));
            });
          }
          await click('.spec-modal input[type=checkbox]');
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

it.each([true, false])(
  'shows mainline tasks and gates execution and archive on work.create (%s)',
  async (canCreate) => {
    const executeTask = vi.fn().mockResolvedValue(undefined);
    const archiveChange = vi.fn().mockResolvedValue({
      prNumber: 44,
      prUrl: 'https://github.com/acme/demo/pull/44',
      archivePath: 'fasrun/changes/archive/demo',
      indexed: true,
    });
    const task = { taskId: 'T001', text: '核对清单', done: false };
    const repoChanges = [false, true].map((done) => ({
      changeDir: done ? 'ready' : 'pending',
      title: done ? '已交付' : '待交付',
      tasks: [{ ...task, done }],
      doneCount: Number(done),
      totalCount: 1,
      readyToArchive: done,
    }));
    const state = {
      orgId: 'org',
      orgName: '组织',
      repo: 'acme/demo',
      requirements: [],
      drifts: [],
      lifecycle: { revision: 'a', reports: [], changes: [], repoChanges },
    };
    const { container, unmount } = renderElement(
      <CurrentSpecsPage
        state={state}
        canCreateFixWork={canCreate}
        actions={{ executeTask, archiveChange, createDriftFixWork: vi.fn() }}
      />,
    );
    const button = (text: string) =>
      [...container.querySelectorAll('button')].find((el) => el.textContent?.includes(text));
    try {
      act(() => button('进行中的变更')!.click());
      expect(container.querySelectorAll('.repo-change')).toHaveLength(2);
      expect(container.textContent).toContain('已完成 0 / 1 项');
      expect(container.textContent).toContain('已完成 1 / 1 项');
      expect(container.querySelectorAll('.repo-task input:checked')).toHaveLength(1);
      expect(!!button('发起执行工作')).toBe(canCreate);
      expect(!!button('一键发起归档 PR')).toBe(canCreate);
      if (canCreate) {
        await act(async () => {
          button('发起执行工作')!.click();
          await Promise.resolve();
        });
        expect(executeTask).toHaveBeenCalledWith('pending', task);
        await act(async () => {
          button('一键发起归档 PR')!.click();
          await Promise.resolve();
        });
        expect(archiveChange).toHaveBeenCalledWith('ready');
        expect(container.querySelector('.repo-change a')?.getAttribute('href')).toBe(
          'https://github.com/acme/demo/pull/44',
        );
      }
    } finally {
      unmount();
    }
  },
);
