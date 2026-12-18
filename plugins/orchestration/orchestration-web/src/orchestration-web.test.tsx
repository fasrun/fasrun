// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-orchestration-web B3/B4/B5/C1 (SF-7 T009, D-8, TC-UI-003, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminDispatchPage,
  createOrchestrationWebPlugin,
  ExecutionDetailPage,
  WorkDetailPage,
  WorkListPage,
  XINGHE_DETAILED_WORKS,
  XINGHE_DISPATCH_QUEUE,
  XINGHE_ESCALATIONS,
  XINGHE_EXECUTIONS,
  XINGHE_TEAM_BACKLOGS,
  type ExecutionStreamEvent,
  type OrchestrationActions,
  type OrchestrationStateSnapshot,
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

function buildState(): OrchestrationStateSnapshot {
  return {
    orgId: MAIN_ORG,
    orgName: '星河科技',
    teamId: null,
    teamName: '全部团队',
    works: XINGHE_DETAILED_WORKS.filter((w) => w.orgId === MAIN_ORG),
    executions: XINGHE_EXECUTIONS.filter((e) => e.orgId === MAIN_ORG),
    dispatchQueue: XINGHE_DISPATCH_QUEUE.filter((q) => q.orgId === MAIN_ORG),
    escalations: XINGHE_ESCALATIONS.filter((e) => e.orgId === MAIN_ORG),
    teamBacklogs: XINGHE_TEAM_BACKLOGS.filter((b) => b.orgId === MAIN_ORG),
  };
}

function buildActions(): OrchestrationActions {
  return {
    onOpenWorkDetail: vi.fn(),
    onOpenExecutionDetail: vi.fn(),
    onOpenTraceForWork: vi.fn(),
    onAnswerWaitingInput: vi.fn(),
    onInterveneExecution: vi.fn(),
    onReleaseQueueItem: vi.fn(),
    onAuditDataRefRead: vi.fn(),
  };
}

describe('@fasrun/plugin-orchestration-web B3/B4/B5/C1', () => {
  it('renders B3 split-pane work list with failed-execution hint distinct from work status', () => {
    const state = buildState();
    const actions = buildActions();
    const plugin = createOrchestrationWebPlugin({ getState: () => state, actions });
    expect(plugin.id).toBe('fasrun.plugin.orchestration');
    expect(plugin.isBuiltIn).toBe(true);

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <WorkListPage state={state} actions={actions} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[data-testid="work-list-split-pane"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="work-failed-hint-SF-1051"]')?.textContent).toBe('最近一次执行失败');
      act(() => {
        (container.querySelector('[data-testid="work-row-SF-1050"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="work-list-right-preview"]')?.textContent).toContain('SF-1050');
    } finally {
      unmount();
    }
  });

  it('starts in table mode, scopes mine to pending or initiated work, and clears selection on filtering', () => {
    const state = buildState();
    const pending = state.works.find((w) => w.key === 'SF-1051')!;
    const actions = buildActions();
    const { container, unmount } = renderElement(
      <WorkListPage state={state} actions={actions} memberName="苏晚晴" pendingIds={[pending.id]} canViewCost />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click());
    try {
      expect(container.querySelector('aside,.wl-preview')).toBeNull();
      expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
      expect(container.querySelector('[data-testid="work-row-SF-1051"]')?.textContent).toContain('订阅');
      expect(container.querySelector('table')?.textContent).not.toContain('12.80');
      expect(container.querySelector('table')?.textContent).toContain('4.25');
      click('tbody input');
      expect(container.querySelector<HTMLInputElement>('thead input')?.indeterminate).toBe(true);
      expect(container.querySelectorAll('.wl-batch button:disabled')).toHaveLength(4);
      click('thead input');
      expect(container.querySelectorAll('tbody input:checked')).toHaveLength(2);
      click('.wl-scope button:last-child');
      expect(container.querySelectorAll('tbody tr')).toHaveLength(state.works.length);
      expect(container.querySelector('.wl-batch')).toBeNull();
      click('[data-testid="work-filter-failed"]');
      expect(container.querySelectorAll('tbody tr')).toHaveLength(
        state.works.filter((w) => w.lastExecutionFailed).length,
      );
      click('[data-testid="work-row-SF-1051"]');
      click('[data-testid="preview-open-execution-btn"]');
      expect(actions.onOpenExecutionDetail).toHaveBeenCalledWith(pending.latestExecutionId);
      click('[data-testid="open-full-work-detail-btn"]');
      expect(actions.onOpenWorkDetail).toHaveBeenCalledWith(pending.id, 'spec');
    } finally {
      unmount();
    }
  });

  it('paginates visible work without leaking selections or unauthorized API costs', () => {
    const state = buildState();
    const work = state.works.find((w) => w.key === 'SF-1050')!;
    const works = [work, ...Array.from({ length: 10 }, (_, i) => ({ ...work, id: 'w' + i, key: 'T-' + i }))];
    const { container, unmount } = renderElement(<WorkListPage state={{ ...state, works }} actions={buildActions()} />);
    try {
      expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
      expect(container.querySelector('table')?.textContent).not.toContain('4.25');
      act(() => container.querySelector<HTMLInputElement>('thead input')!.click());
      expect(container.querySelectorAll('tbody input:checked')).toHaveLength(10);
      act(() => container.querySelector<HTMLButtonElement>('footer button:last-child')!.click());
      expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
      expect(container.querySelector('tbody')?.textContent).toContain('T-9');
      expect(container.querySelector('.wl-batch')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('renders B4 four tabs (spec, plan with data-ref audit, executions, review PR chain)', () => {
    const state = buildState();
    const actions = buildActions();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <WorkDetailPage
            state={state}
            actions={actions}
            workId="wrk_01J0XINGHE0000000000001051"
            onBackToList={vi.fn()}
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[data-testid="work-tab-spec"]')?.textContent).toContain('在 PR 中评审');

      const getTab = (label: string) =>
        Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((b) =>
          b.textContent?.includes(label),
        );

      act(() => {
        getTab('计划')?.click();
      });
      act(() => {
        (container.querySelector('[data-testid="inspect-data-ref-ref_spec_1051"]') as HTMLButtonElement).click();
      });
      expect(actions.onAuditDataRefRead).toHaveBeenCalledWith('wrk_01J0XINGHE0000000000001051', 'ref_spec_1051');
      expect(container.querySelector('[data-testid="data-ref-content-ref_spec_1051"]')?.textContent).toContain(
        '写入数据引用访问审计',
      );

      act(() => {
        getTab('评审')?.click();
      });
      const reviewText = container.querySelector('[data-testid="work-tab-review"]')?.textContent ?? '';
      expect(reviewText).toContain('触发人 顾星辰 不可单独批准');
      expect(reviewText).toContain('依赖 PR #215');
      expect(reviewText).toContain('范围核对通过');
    } finally {
      unmount();
    }
  });

  it('renders B5 execution detail with live SSE updates, waiting-input reply, no money for personal subscription, and no retry for cancelled', () => {
    const state = buildState();
    const actions = buildActions();
    let emit: ((evt: ExecutionStreamEvent) => void) | null = null;
    const subscribeEvents = (listener: (evt: ExecutionStreamEvent) => void) => {
      emit = listener;
      return () => {
        emit = null;
      };
    };

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <ExecutionDetailPage
            state={state}
            actions={actions}
            executionId="exe_01J0XINGHE000000000010513"
            canViewLogs
            canIntervene
            subscribeEvents={subscribeEvents}
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      // Personal subscription MUST NEVER show monetary symbols
      const costText = container.querySelector('[data-testid="execution-cost-display"]')?.textContent ?? '';
      expect(costText).toContain('个人订阅');
      expect(costText).not.toContain('¥');
      expect(costText).not.toContain('$');

      // Live SSE push updates log stream immediately
      act(() => {
        emit?.({
          executionId: 'exe_01J0XINGHE000000000010513',
          type: 'log',
          timestamp: '10:34:05',
          stepName: '实时推送',
          message: 'SSE 心跳与增量日志已送达',
        });
      });
      expect(container.querySelector('[data-testid="execution-logs-stream"]')?.textContent).toContain(
        'SSE 心跳与增量日志已送达',
      );

      const step = container.querySelector<HTMLButtonElement>('[data-testid="exec-step-s1"]')!;
      act(() => step.click());
      expect(container.querySelector('[data-testid="execution-logs-stream"]')?.textContent).not.toContain('SSE 心跳');
      expect(step.getAttribute('aria-pressed')).toBe('true');
      act(() => step.click());
      expect(container.querySelector('[data-testid="execution-logs-stream"]')?.textContent).toContain('SSE 心跳');
      // Submit waiting-input answer
      act(() => {
        (container.querySelector('[data-testid="waiting-input-submit-btn"]') as HTMLButtonElement).click();
      });
      act(() => (container.querySelector('[data-testid="waiting-input-submit-btn"]') as HTMLButtonElement).click());
      expect(actions.onAnswerWaitingInput).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
    }

    // Cancelled execution MUST NOT show retry
    const cancelledRender = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <ExecutionDetailPage state={state} actions={actions} executionId="exe_01J0XINGHE000000000010511" />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(cancelledRender.container.querySelector('[data-testid="execution-cancelled-banner"]')).not.toBeNull();
      expect(cancelledRender.container.querySelector('[data-testid="btn-intervene-pause-resume"]')).toBeNull();
    } finally {
      cancelledRender.unmount();
    }
  });

  it('does not fall back to another execution or expose privileged controls in read-only mode', () => {
    const actions = buildActions();
    const state = buildState();
    const missing = renderElement(<ExecutionDetailPage actions={actions} state={state} executionId="unknown" />);
    try {
      expect(missing.container.querySelector('[data-testid="page-execution-detail-empty"]')).not.toBeNull();
      expect(missing.container.querySelector('button')).toBeNull();
    } finally {
      missing.unmount();
    }
    const limited = renderElement(
      <ExecutionDetailPage actions={actions} state={state} executionId="exe_01J0XINGHE000000000010513" />,
    );
    try {
      expect(limited.container.textContent).toContain('等待澄清输入');
      for (const id of [
        'execution-logs-stream',
        'exec-open-trace-btn',
        'execution-intervention-controls',
        'waiting-input-submit-btn',
      ]) {
        expect(limited.container.querySelector('[data-testid="' + id + '"]')).toBeNull();
      }
    } finally {
      limited.unmount();
    }
  });

  it('renders C1 AdminDispatchPage and passes axe-core with 0 serious/critical violations', async () => {
    const state = buildState();
    const actions = buildActions();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminDispatchPage state={state} actions={actions} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('主动/定时已暂停');
      act(() => {
        (container.querySelector('[data-testid="release-queue-SF-1051"]') as HTMLButtonElement).click();
      });
      expect(actions.onReleaseQueueItem).toHaveBeenCalledTimes(1);

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});
