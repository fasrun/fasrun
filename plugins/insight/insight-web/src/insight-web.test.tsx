// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-insight-web C2 Observable Traces (SF-7 T009, D-7, D-8, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminTracesPage,
  AdminUsageInsightsPage,
  createInsightWebPlugin,
  PlatformTelemetryPage,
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
  it('updates an already mounted trace and never renders a personal charge', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const traces = XINGHE_OBSERVABLE_TRACES.slice(0, 2).map((t) => ({ ...t, usageReconciliation: null }));
    const state = { orgId: MAIN_ORG, orgName: '组织', teamId: null, teamName: '全部', traces };
    let legacyResponse = false;
    const loadTrace = vi.fn((traceId: string) => {
      const trace = traces.find((t) => t.traceId === traceId)!;
      const result = {
        traceId,
        workId: trace.workId,
        executionId: trace.executionId,
        orgId: trace.orgId,
        teamId: trace.teamId,
        auditEvents: [],
        rootSpans: [],
        spans: [],
        logs: [],
        source: 'postgres' as const,
        usage: {
          inputTokens: 11,
          outputTokens: 7,
          totalTokens: 18,
          personalSubscriptionCalls: 1,
          teamApiCalls: trace === traces[0] ? 0 : 1,
          byModel: [],
        },
        reconciliation: {
          otelInputTokens: 11,
          otelOutputTokens: 7,
          auditInputTokens: 11,
          auditOutputTokens: 7,
          personalSubscriptionCalls: 1,
          teamApiCalls: 0,
          teamApiCostUsd: trace === traces[0] ? 0 : 0.42,
          matched: trace === traces[0],
        },
      };
      const { reconciliation, ...legacy } = result;
      return Promise.resolve(legacyResponse ? legacy : { ...legacy, reconciliation });
    });
    try {
      for (const [index, trace] of [...traces, traces[0]!].entries()) {
        legacyResponse = index === 2;
        await act(async () => {
          root.render(
            <AdminTracesPage
              state={state}
              actions={{ loadTrace }}
              initialWorkFilter={trace.workId}
              initialTraceId={trace.traceId}
            />,
          );
          await Promise.resolve();
        });
        expect(loadTrace.mock.calls.at(-1)?.[0]).toBe(trace.traceId);
        const card = container.querySelector('[data-testid="trace-audit-reconciliation-card"]');
        expect(card?.textContent).toContain('个人订阅 1 次');
        expect(card?.textContent).toContain('11 / 7');
        if (legacyResponse) expect(card?.textContent).toContain('暂无治理审计数据');
        if (trace === traces[0]) expect(card?.textContent).not.toMatch(/[¥$]/);
        else {
          expect(card?.textContent).toContain('团队 API $0.42');
          expect(card?.textContent).toContain('用量与审计记录不一致');
        }
      }
    } finally {
      act(() => root.unmount());
    }
  });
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

  it('C13 renders all 4 usage insight groups, exports CSV, hides money for personal subscription, and passes axe-core', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminUsageInsightsPage />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[data-testid="c13-group-value"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-reliance"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-adoption"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-cost"]')).not.toBeNull();

      expect(container.textContent).toContain('合并审批人');
      expect(container.textContent).not.toContain('merge_approver');
      const personalBox = container.querySelector('[data-testid="c13-personal-sub-box"]')!;
      expect(personalBox.textContent).toContain('个人订阅额度');
      expect(personalBox.textContent).not.toMatch(/[$¥€£]/);

      act(() => {
        (container.querySelector('[data-testid="c13-export-csv-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c13-csv-preview"]')?.textContent).toContain(
        'personal_subscription_cost_usd',
      );

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);

  it('C16 previews Level 1 payload suppressing <5 member groups, blocks Level 2 without dataAgreementRef, and passes dark axe-core', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="dark">
        <main>
          <PlatformTelemetryPage />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      act(() => {
        (container.querySelector('[data-testid="c16-preview-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c16-level1-preview"]')?.textContent).toContain(
        '"suppressedGroupCount": 1',
      );

      // Select level 2 without data agreement -> blocked
      act(() => {
        (container.querySelector('[data-testid="c16-level-radio-2"]') as HTMLInputElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="c16-save-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c16-error"]')?.textContent).toContain('数据协议编号');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});

it('loads a trace outside the first page and correlates the execution step, log and receipt', async () => {
  const traceId = 'c'.repeat(32),
    workId = 'wrk_test',
    executionId = 'run_test',
    teamId = 'team_test';
  const ids = { traceId, workId, executionId, teamId, orgId: MAIN_ORG };
  const row = {
    ...XINGHE_OBSERVABLE_TRACES[0]!,
    ...ids,
    workKey: 'WRK-1001',
    executionCode: 'EXE-1001-1',
    spans: [],
    logs: [],
    usageReconciliation: null,
  };
  const span = {
    ...ids,
    kind: 'step_run' as const,
    name: 'execute',
    status: 'ok' as const,
    parentSpanId: null,
    spanId: 'span_test',
    controlFlowVersion: 'cfv_test',
    stepId: 'execute_work',
    startTimeMs: 1,
    endTimeMs: 3,
    durationMs: 2,
    events: [],
    attributes: { stepRunId: 'stp_test' },
  };
  const searchTraces = vi.fn(() => Promise.resolve([row]));
  const loadTrace = vi.fn(() =>
    Promise.resolve({
      ...ids,
      source: 'postgres' as const,
      rootSpans: [{ span, children: [] }],
      spans: [span],
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        personalSubscriptionCalls: 0,
        teamApiCalls: 0,
        byModel: [],
      },
      logs: [
        {
          ...ids,
          spanId: span.spanId,
          stepId: span.stepId,
          component: 'node',
          plugin: 'environment',
          timestamp: '2026-01-01',
          message: '执行日志分片',
          level: 'info' as const,
          attributes: { seq: 9, stream: 'stdout', length: 20 },
        },
      ],
      auditEvents: [
        {
          id: 'evt_test',
          actorId: 'user',
          requestId: 'receipt_test',
          action: 'orchestration.execution.dispatched',
          createdAt: '2026-01-01',
          payload: {},
        },
      ],
    }),
  );
  const { container, unmount } = renderElement(
    <AdminTracesPage
      state={{ orgId: MAIN_ORG, orgName: '测试', teamId, teamName: '测试组', traces: [] }}
      actions={{ searchTraces, loadTrace }}
      initialWorkFilter={workId}
      initialTraceId={traceId}
    />,
  );
  try {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 320));
    });
    expect(searchTraces).toHaveBeenCalledWith({ key: 'traceId', value: traceId }, expect.anything());
    expect(loadTrace).toHaveBeenCalledWith(traceId, expect.anything());
    act(() => container.querySelector<HTMLButtonElement>('[data-testid="trace-span-span_test"]')!.click());
    for (const id of ['cfv_test', 'stp_test', '执行日志分片 #9', 'receipt_test'])
      expect(container.textContent).toContain(id);
    const input = container.querySelector('input')!;
    for (const value of ['wrk-1001', 'EXE-1001-1', 'RUN-1001-1', 'NOD-001', 'PAY-456', '#214', 'fasrun/fasrun#214']) {
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', value, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 320));
      });
      expect(searchTraces).toHaveBeenCalledWith({ key: 'q', value }, expect.anything());
      expect(container.querySelector('[data-testid="trace-row-WRK-1001"]')).toBeTruthy();
    }
  } finally {
    unmount();
  }
});

it('returns to analytics and uses the selected trace work ID for execution details', () => {
  const analytics = vi.fn(),
    open = vi.fn();
  const trace = XINGHE_OBSERVABLE_TRACES[0]!;
  const { container, unmount } = renderElement(
    <>
      <AdminUsageInsightsPage onOpenAnalytics={analytics} />
      <AdminTracesPage
        state={{ orgId: MAIN_ORG, orgName: '团队', teamId: null, teamName: '全部团队', traces: [trace] }}
        initialWorkFilter={trace.workId}
        onOpenWork={open}
      />
    </>,
  );
  try {
    for (const label of ['前往工作台组织效能', '查看工作详情'])
      act(() => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click());
    expect(analytics).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith(trace.workId);
  } finally {
    unmount();
  }
});

it('previews server aggregates even at level zero and reports delivery outcomes and history', async () => {
  const preview = vi.fn().mockResolvedValue({
    payload: { level: 1, productVersion: '1.2.3' },
    suppressedGroupCount: 4,
    createdBy: 'private',
  });
  const send = vi.fn().mockResolvedValue({ status: 'dropped_unreachable' });
  const refresh = vi.fn().mockResolvedValue(undefined);
  const save = vi.fn().mockResolvedValue(undefined);
  const { XINGHE_TELEMETRY_CONFIG } = await import('./xinghe-usage-data.js');
  const time = new Date().toISOString();
  const { container, unmount } = renderElement(
    <main>
      <PlatformTelemetryPage
        initialConfig={XINGHE_TELEMETRY_CONFIG}
        groupSnapshots={[]}
        onPreviewTelemetry={preview}
        onSendTelemetry={send}
        onRefreshReports={refresh}
        onSaveTelemetryConfig={save}
        reports={[
          {
            id: 'report1',
            status: 'sent',
            endpoint: XINGHE_TELEMETRY_CONFIG.endpoint,
            level: 1,
            periodStart: time,
            periodEnd: time,
            createdAt: time,
            updatedAt: time,
            sentAt: time,
            createdBy: 'private',
            version: 1,
            eventCount: 0,
            errorCode: null,
            payload: null,
            suppressedGroupCount: 8,
          },
        ]}
      />
    </main>,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    expect(container.textContent).not.toContain('立即测试上报');
    expect(container.querySelector('tbody')?.textContent).toContain('上报成功');
    await click('[data-testid=c16-preview-btn]');
    expect(preview).toHaveBeenCalledOnce();
    expect(container.textContent).toContain('"suppressedGroupCount": 4');
    expect(container.textContent).toContain('1.2.3');
    expect(container.textContent).not.toContain('private');
    await click('[data-testid=c16-level-radio-1]');
    await click('[data-testid=c16-save-btn]');
    expect(save).toHaveBeenCalledWith({ level: 1, dataAgreementRef: null });
    await act(async () => {
      [...container.querySelectorAll('button')].find((b) => b.textContent === '立即测试上报')!.click();
      await Promise.resolve();
    });
    expect(send).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('端点不可达，已按零积压策略丢弃');
    expect((await axe.run(container)).violations.map((v) => v.id)).toEqual([]);
  } finally {
    unmount();
  }
});
