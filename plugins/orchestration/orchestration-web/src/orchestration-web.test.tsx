import { readFileSync } from 'node:fs';
import { RuleRuns } from './RuleRuns.js';
import { AutomationPanel, type AutomationApi, type Catalog } from './AutomationPanel.js';
import type { ProactiveDryRun } from '@fasrun/plugin-orchestration-common';
import { AdminMergeRulesPage, XINGHE_MERGE_ASSESSMENTS } from './AdminMergeRulesPage.js';
import { RunInstructions, RunProgress } from './RunInspector.js';
import { TemplateAssignments } from './StepAssignments.js';
import { SpecContent } from './WorkDetailSections.js';
import { WorkPlan, type InspectorContext } from './WorkInspector.js';
import { WorkRuns } from './WorkRuns.js';
import { PlanSide } from './WorkControlFlow.js';
import { ReviewList, MergeConditions, ExecutionChecks } from './WorkReview.js';
// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-orchestration-web B3/B4/B5/C1 (SF-7 T009, D-8, TC-UI-003, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminDispatchPage,
  CreateWorkPage,
  createOrchestrationWebPlugin,
  ExecutionDetailPage,
  WorkDetailPage,
  WorkInspector,
  WorkListPage,
  XINGHE_DETAILED_WORKS,
  XINGHE_DISPATCH_QUEUE,
  XINGHE_ESCALATIONS,
  XINGHE_EXECUTIONS,
  XINGHE_TEAM_BACKLOGS,
  type ExecutionStreamEvent,
  type CreateWorkFormValues,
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

it('applies stage presets using only online models permitted by the team', () => {
  const change = vi.fn();
  const nodes = (['agy', 'codex'] as const).map((executorKey) => ({
    id: executorKey,
    name: executorKey,
    owned: false,
    online: executorKey === 'codex',
    teamApi: true,
    personal: false,
    active: 0,
    capacity: 1,
    executors: [{ executorKey, personalSubscriptionLoggedIn: false, models: [{ id: 'available' }] }],
  }));
  const { container, unmount } = renderElement(
    <TemplateAssignments
      value={{ code_execute: { executor: 'codex', modelPolicy: 'explicit', modelId: 'removed' } }}
      change={change}
      options={{ nodes, branch: null, knowledge: [], references: [], allowedModels: ['available'] }}
    />,
  );
  try {
    expect(container.querySelector('[role=alert]')?.textContent).toContain('removed 在可用节点中未找到');
    expect(container.querySelectorAll('.stage-grid .two-col-fields')).toHaveLength(4);
    for (const [i, mapping] of [
      ['auto', 'codex', 'auto', 'codex'],
      ['auto', 'auto', 'auto', 'auto'],
      ['codex', 'codex', 'codex', 'codex'],
    ].entries()) {
      act(() => container.querySelectorAll<HTMLButtonElement>('.k-row button')[i]!.click());
      expect(change).toHaveBeenLastCalledWith(
        Object.fromEntries(
          ['spec_draft', 'code_execute', 'ai_review', 'ci_repair'].map((role, j) => [
            role,
            { executor: mapping[j], modelPolicy: 'auto' },
          ]),
        ),
      );
    }
  } finally {
    unmount();
  }
});
describe('@fasrun/plugin-orchestration-web B3/B4/B5/C1', () => {
  it('renders B3 work list and preview drawer with failed-execution hint distinct from work status', () => {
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
      expect(container.querySelector('.wl-heading')?.textContent).toBe('我的工作');
      expect(container.querySelector('.wl-view + .wl-sort')).toBeTruthy();
      expect(container.querySelector('.wl-view [role=combobox]')?.textContent).toBe('平铺');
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
      <WorkListPage
        state={state}
        actions={actions}
        memberName="苏晚晴"
        pendingIds={[pending.id]}
        canViewCost
        intervene={vi.fn()}
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click());
    try {
      expect(container.querySelector('aside,.wl-preview')).toBeNull();
      expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
      expect(container.querySelector('[data-testid="work-row-SF-1051"]')?.textContent).toContain('订阅');
      expect(container.querySelector('table')?.textContent).not.toContain('12.80');
      expect(container.querySelector('table')?.textContent).toContain('4.25');
      click('tbody input');
      expect(container.querySelector<HTMLInputElement>('.wl-batch input')?.indeterminate).toBe(true);
      expect(container.querySelector('.wl-batch')?.textContent).toContain('批量重试');
      click('.wl-batch input');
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

  it('keeps the list badge text-only and answers a waiting gate from the same preview', async () => {
    const base = buildState();
    const work = {
      ...base.works[0]!,
      phase: 'execution',
      status: 'waiting_input' as const,
      latestRun: { attemptNumber: 3, status: 'waiting_input' },
      lastExecutionFailed: false,
      launch: { specLevel: 'standard' },
    };
    const submit = vi.fn();
    const { container, unmount } = renderElement(
      <WorkListPage
        state={{ ...base, works: [work], executions: [] }}
        actions={buildActions()}
        loadContext={(id) =>
          Promise.resolve({
            id,
            intakeMs: 2000,
            intakeConfirmationMs: 252000,
            steps: [],
            layers: [
              {
                id: 'req',
                layer: 'requirements',
                status: 'approved',
                version: 1,
                prUrl: null,
                createdAt: '2026-10-01T00:00:00Z',
                approvedAt: '2026-10-01T00:18:30Z',
              },
            ],
            runs: [],
          })
        }
        getDecision={() => ({
          id: 'gate',
          kind: 'waiting_input',
          createdAt: new Date(Date.now() - 180000).toISOString(),
          prompt: '按哪个维度计数？',
          options: [
            { id: 'merchant', label: '按商户' },
            { id: 'channel', label: '按渠道', requireNote: true },
            { id: 'force', label: '强制切换', danger: true },
          ],
          recommended: 'merchant',
          custom: true,
          submit,
        })}
      />,
    );
    const click = (selector: string) =>
      act(async () => {
        container.querySelector<HTMLElement>(selector)!.click();
        await Promise.resolve();
      });
    try {
      expect(container.querySelector('.wl-grid .wl-badge svg')).toBeNull();
      expect(container.querySelector('.wl-spec')?.textContent).toBe('需求 + 设计 + 任务');
      await click('.wl-title');
      expect(container.querySelector('.wi-heading .wl-badge svg')).toBeTruthy();
      expect(container.querySelector('.wi-question')?.textContent).toContain('执行 #3 在等你回答');
      expect(
        Array.from(container.querySelectorAll('.wi-progress [data-state=completed] small'), (el) => el.textContent),
      ).toEqual(['2 秒', '4 分 12 秒', '18 分 30 秒']);
      expect(container.querySelector('.wi-progress [data-state=waiting]')?.textContent).toContain('已等待 3 分');
      await click('.wi-question .wi-brand');
      expect(container.querySelector('.wi-question input')).toBeTruthy();
      await click('.wi-question button:nth-child(2)');
      expect(container.querySelector('.wi-question form button:disabled')).toBeTruthy();
      expect(submit).not.toHaveBeenCalled();
      await click('.wi-question button:first-child');
      expect(submit).toHaveBeenCalledWith({ selectedOptionId: 'merchant' });
      await click('.wi-question button:nth-child(3)');
      expect(submit).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain('确认提交方案');
    } finally {
      unmount();
    }
  });

  it.each([
    ['queued', '排队'],
    ['preparing', '准备中'],
    ['running', '执行中'],
    ['waiting_input', '等待输入'],
    ['completed', '已完成'],
    ['failed', '失败'],
    ['cancelled', '已取消'],
    ['taken_over', '已接管'],
  ] as const)('uses the selected attempt for %s across badges and history', async (status, label) => {
    const { container, unmount } = renderElement(
      <WorkInspector
        work={{ ...buildState().works[0]!, phase: 'execution', status: 'needs_human', lastExecutionFailed: true }}
        initialRunId="old"
        close={() => {}}
        todos={undefined}
        decision={undefined}
        loadContext={(id) =>
          Promise.resolve({
            id,
            steps: [],
            layers: [],
            evidenceRunId: 'latest',
            deliverySummary: {
              branchName: 'test',
              commitSha: '3433df1',
              changedFiles: ['latest.ts'],
              diffStat: '1 insertion(+)',
              scopePassed: true,
              accepted: false,
            },
            runs: [
              { id: 'latest', attemptNumber: 2, status: 'failed' },
              {
                id: 'old',
                attemptNumber: 1,
                status,
                activity: {
                  state: 'running_subagent' as const,
                  lastActivity: '运行 Agent',
                  quietSeconds: 0,
                  inFlightTools: ['运行 Agent'],
                },
              },
            ].map((run) => ({
              ...run,
              updatedAt: '2026-12-24T12:40:07Z',
              branchName: 'test',
            })),
          })
        }
      />,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      expect(container.querySelector('.wr-body .wi-progress')).toBeNull();
      expect(container.querySelector('.wr-changes')?.textContent).toContain('本次执行暂无提交与改动记录');
      expect(container.querySelector('.wr-changes')?.textContent).not.toMatch(/3433df1|latest\.ts/);
      const assertBadge = (selector: string) => {
        const badge = container.querySelector(selector);
        expect(badge?.getAttribute('data-state')).toBe(status);
        expect(badge?.textContent).toBe(label);
        expect(badge?.querySelector('svg')).toBeTruthy();
      };
      if (status === 'running')
        expect(container.querySelector('.wr-heading')?.textContent).toContain('子 Agent 执行中 · 运行 Agent');
      assertBadge('.wr-heading .wi-status');
      assertBadge('.wr-topbar .wi-run-status');
      act(() => container.querySelector<HTMLElement>('.wr-heading .wr-crumb')!.click());
      assertBadge('.wi-run-table tbody tr:nth-child(2) .wi-run-status');
      expect(container.querySelectorAll('.wi-run-table tbody tr')).toHaveLength(2);
      expect(container.querySelector('.wi-run-table [aria-expanded], .wi-run-table [colspan]')).toBeNull();
    } finally {
      unmount();
    }
  });

  it.each([
    [[94000, 6000, 0], '本机订阅 · 100k tokens'],
    [[0, 0], '本机订阅 · 0 tokens'],
    [[999], '本机订阅 · 999 tokens'],
    [[386000, 111, undefined], '本机订阅 · 386k tokens'],
    [[999999], '本机订阅 · 1M tokens'],
    [[950000, 320000], '本机订阅 · 1.3M tokens'],
    [[undefined, 12000], '本机订阅 · 12k tokens'],
    [[undefined, undefined], '本机订阅 · — tokens'],
  ] as const)('sums reported subscription tokens across attempts %j', async (counts, expected) => {
    const { container, unmount } = renderElement(
      <WorkInspector
        work={{ ...buildState().works[0]!, phase: 'execution', callMode: 'personal_subscription' }}
        initialTab="executions"
        close={() => {}}
        todos={undefined}
        decision={undefined}
        loadContext={(id) =>
          Promise.resolve({
            id,
            steps: [],
            layers: [],
            runs: counts.map((tokens, i) => ({
              id: 'run_' + i,
              executionCode: 'EXE-1002-' + (5 - i),
              attemptNumber: 5 - i,
              updatedAt: '2026-12-24T12:40:07Z',
              branchName: 'test',
              status: i === 0 ? 'failed' : 'cancelled',
              ...(tokens == null ? {} : { tokens }),
            })),
          })
        }
      />,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      act(() => container.querySelector<HTMLElement>('.wr-heading .wr-crumb')!.click());
      const cards = container.querySelectorAll('.wi-run-stats dd');
      expect(cards[2]?.textContent).toBe(expected);
      expect(container.querySelector('.wi-heading dl div:last-child dt')?.textContent).toBe('累计用量 / 成本');
      if (counts.some((count) => count == null) && counts.some((count) => count != null))
        expect(cards[2]?.getAttribute('title')).toContain('仅统计已上报');
      if (counts.some((count) => count != null)) {
        const total = counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
        expect(cards[2]?.getAttribute('title')).toContain(total.toLocaleString() + ' tokens');
      }
      expect(container.querySelector('.wi-heading dl div:last-child dd')?.textContent).toBe(expected);
      expect(cards[3]?.textContent).toBe('EXE-1002-5 · 失败');
      expect(container.querySelectorAll('.wi-run-table tbody tr')).toHaveLength(counts.length);
    } finally {
      unmount();
    }
  });

  it('keeps the failure prompt in preview and uses tab-specific work details', async () => {
    const { container, unmount } = renderElement(
      <WorkInspector
        work={{
          ...buildState().works[0]!,
          triggerMemberName: '远洋',
          triggerMemberId: 'far',
          phase: 'execution',
          status: 'needs_human',
          lastExecutionFailed: true,
          reviewPrs: [],
          callMode: 'personal_subscription',
        }}
        startFull={false}
        close={() => {}}
        todos={undefined}
        decision={{
          id: 'gate',
          kind: 'needs_human',
          prompt: '执行链已耗尽，请检查日志后重试。',
          options: [{ id: 'retry', label: '重试' }],
          recommended: undefined,
          custom: false,
          submit: vi.fn(),
        }}
        loadContext={(id) =>
          Promise.resolve({
            id,
            steps: [
              { stepId: 'draft', catalogKey: 'spec.draft', status: 'completed', updatedAt: '2026-12-24T12:39:00Z' },
              { stepId: 'run', catalogKey: 'execution.run', status: 'failed', updatedAt: '2026-12-24T12:40:07Z' },
            ],
            auditEvents: [
              { id: 'aud_1', action: 'entry.todo_resolved', actorName: '小林', createdAt: '2026-12-24T12:39:01Z' },
            ],
            layers: [
              {
                id: 'req',
                layer: 'requirements',
                version: 1,
                status: 'approved',
                prUrl: null,
                reviewers: [{ memberId: 'far', name: '远洋', approved: true }],
              },
            ],
            goal: '真实受理目标',
            pullRequestsUrl: 'https://github.com/org/repo/pulls',
            runs: [
              {
                id: 'run_1',
                attemptNumber: 1,
                updatedAt: '2026-12-24T12:40:07Z',
                branchName: 'test',
                status: 'failed',
                tokens: 94000,
              },
            ],
          })
        }
      />,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      const click = (sel: string) => act(() => container.querySelector<HTMLElement>(sel)!.click());
      expect(container.querySelector('.wi-question.wi-error')?.textContent).toContain('执行链已耗尽');
      expect(container.querySelector('.wi-heading dl div:last-child dd')?.textContent).toBe('订阅 · 94K tokens');
      click('[data-testid=open-full-work-detail-btn]');
      expect(container.querySelector('.wi-notices:not([hidden]) .wi-question')?.textContent).toContain('重试');
      expect(container.querySelector('.wi-goal')?.textContent).toContain('真实受理目标');
      expect(container.querySelectorAll('.wi-person')).toHaveLength(1);
      expect(container.querySelector('.wi-person')?.textContent).toContain('成员 · 触发人 · 需求评审人');
      click('[role=tab]:nth-child(2)');
      expect(container.querySelector('.wi-side')).toBeNull();
      expect(container.querySelector('.wi-plan h3')?.textContent).toBe('实施计划与拆解');
      expect(container.querySelector('.wi-plan p')?.textContent).toBe('真实受理目标');
      expect(Array.from(container.querySelectorAll('.wi-plan li'), (item) => item.textContent)).toEqual([
        '1. 起草规格已完成',
        '2. 执行工作任务失败',
      ]);
      expect(container.querySelector('.wi-plan [data-state=failed]')?.textContent).toBe('失败');
      click('[role=tab]:nth-child(5)');
      expect(container.querySelector('.wi-side .wi-progress')).toBeTruthy();
      const activity = container.querySelector('[data-testid=work-tab-activity]')!;
      expect(activity.querySelectorAll('.wd-events .wi-card')).toHaveLength(5);
      expect(activity.textContent).toContain('处理待办');
      expect(activity.textContent).toContain('小林');
      expect(activity.querySelector('.wi-layer')).not.toBeNull();
      click('[role=tab]:nth-child(4)');
      expect(container.querySelector('.wi-no-pr')?.textContent).toContain('暂无同步的 PR 记录');
      expect(container.querySelector('.wi-review-head a svg')?.getAttribute('width')).toBe('12');
      expect(container.querySelector('.wi-review-head a')?.textContent).toBe('在托管平台查看全部');
      expect(container.querySelector('.wi-review-head a')?.getAttribute('href')).toBe(
        'https://github.com/org/repo/pulls',
      );
      expect(container.querySelector('.wi-conditions')?.textContent).toContain('规格已确认');
      expect(container.querySelector('.wi-people h3')?.textContent).toBe('评审人与审批人');
      expect(container.querySelector('.wi-progress')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('keeps the selected run usage and the answer draft scoped to the active question', async () => {
    const submit = vi.fn();
    const { container, unmount } = renderElement(
      <WorkInspector
        work={{ ...buildState().works[0]!, phase: 'execution', status: 'waiting_input' }}
        initialTab="executions"
        close={() => {}}
        todos={undefined}
        canViewCost
        decision={{
          id: 'gate',
          kind: 'waiting_input',
          prompt: '按哪个维度计数？',
          options: [{ id: 'channel', label: '按渠道', requireNote: true }],
          recommended: undefined,
          custom: true,
          submit,
        }}
        loadContext={(id) =>
          Promise.resolve({
            id,
            steps: [],
            layers: [],
            runs: [3, 2].map((attemptNumber) => ({
              id: 'run-' + attemptNumber,
              attemptNumber,
              branchName: 'branch-' + attemptNumber,
              updatedAt: '2026-10-01T00:00:00Z',
              status: attemptNumber === 3 ? 'waiting_input' : 'failed',
              tokens: attemptNumber === 3 ? 128000 : 45000,
              costCents: attemptNumber === 3 ? 482 : 137,
              callMode: 'team_api' as const,
            })),
          })
        }
      />,
    );
    const click = (selector: string) =>
      act(() => {
        container.querySelector<HTMLElement>(selector)!.click();
      });
    try {
      await act(async () => {
        await Promise.resolve();
      });
      expect(container.querySelector('.wr-usage')?.textContent).toBe('¥4.82 · 128k tokens');
      click('.wr-dialog');
      const input = container.querySelector<HTMLInputElement>('.wr-compose input')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', ' 按渠道计数 ', input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      click('.wr-modes button:first-child');
      expect(container.querySelector('.wr-compose')).toBeNull();
      click('.wr-dialog');
      click('.wr-compose .wi-brand');
      expect(submit).toHaveBeenCalledWith({ freeTextAnswer: '按渠道计数' });
      click('.wr-heading .wr-crumb');
      expect(container.querySelector('.wi-run-stats dd')?.textContent).toBe('2');
      expect(container.querySelectorAll('.wi-run-stats dd')).toHaveLength(4);
      expect(container.querySelectorAll('.wi-run-stats dd')[2]?.textContent).toContain(' · 173K tokens');
      expect(container.textContent).not.toContain('执行记录说明');
      expect(container.querySelector('.wi-content[data-runs=true] .wi-side')).toBeNull();
      expect(container.querySelector('.wi-run-table')?.textContent).toContain('¥1.37 · 45k tokens');
      expect(container.querySelector('.wi-run-table tbody tr:first-child td:last-child')?.textContent).toBe('去回答');
      click('.wi-run-table tbody tr:first-child td:last-child button');
      expect(container.querySelector('.wr-chat')).toBeTruthy();
      click('.wr-heading .wr-crumb');
      expect(
        container.querySelector('.wi-run-table tr:nth-child(2) td:last-child button')?.getAttribute('aria-label'),
      ).toBe('执行器');
      click('.wi-run-table tr:nth-child(2) td:last-child button');
      expect(container.querySelector('.wr-heading h2')?.textContent).toBe('执行 #2');
      expect(container.querySelector('.wr-heading .wi-status')?.textContent).toBe('失败');
      expect(container.querySelector('.wr-heading .wi-status[data-state=failed] svg')).toBeTruthy();
      expect(container.querySelector('.wr-usage')?.textContent).toBe('¥1.37 · 45k tokens');
      expect(container.querySelector('.wr-bottom')?.textContent).toContain('¥1.37 · 45k tokens');
      expect(container.querySelector('.wr-compose')).toBeNull();
      expect(submit).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
    }
  });

  it('navigates a continuous work list and clears selection on regrouping without exposing API costs', () => {
    const state = buildState();
    const work = state.works.find((w) => w.key === 'SF-1050')!;
    const works = [work, ...Array.from({ length: 10 }, (_, i) => ({ ...work, id: 'w' + i, key: 'T-' + i }))];
    const { container, unmount } = renderElement(
      <WorkListPage intervene={vi.fn()} state={{ ...state, works }} actions={buildActions()} />,
    );
    try {
      expect(container.querySelectorAll('tbody tr')).toHaveLength(11);
      expect(container.querySelector('footer nav')).toBeNull();
      expect(container.querySelector('table')?.textContent).not.toContain('4.25');
      const titles = container.querySelectorAll<HTMLButtonElement>('.wl-title');
      titles[9]!.focus();
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
      });
      expect(document.activeElement).toBe(titles[10]);
      act(() => container.querySelector<HTMLInputElement>('tbody input')!.click());
      act(() => container.querySelector<HTMLInputElement>('.wl-batch input')!.click());
      expect(container.querySelectorAll('tbody input:checked')).toHaveLength(11);
      act(() => container.querySelector<HTMLButtonElement>('.wl-view button')!.click());
      const options = container.querySelectorAll<HTMLElement>('.wl-view [role=option]');
      expect(Array.from(options, (option) => option.textContent)).toEqual(['分组', '平铺']);
      expect(options[1]?.getAttribute('aria-selected')).toBe('true');
      act(() => options[0]!.click());
      expect(container.querySelector('.wl-view button')?.textContent).toBe('分组');
      expect(container.querySelector('.wl-view [role=listbox]')).toBeNull();
      expect(container.querySelectorAll('.wl-title')).toHaveLength(11);
      expect(container.querySelector('tbody')?.textContent).toContain('T-9');
      const group = container.querySelector<HTMLButtonElement>('.wl-group button')!;
      act(() => group.click());
      expect(container.querySelector('.wl-title')).toBeNull();
      act(() => group.click());
      expect(container.querySelectorAll('.wl-title')).toHaveLength(11);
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

it('keeps the shared search frame and resets the empty list without a split view', () => {
  const state = buildState();
  const { container, unmount } = renderElement(<WorkListPage state={state} actions={buildActions()} />);
  try {
    expect(container.querySelector('.field-frame.field-search input[type=search]')).toBeTruthy();
    expect(container.textContent).not.toContain('分屏');
    const input = container.querySelector<HTMLInputElement>('.wl-search input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'no-match-987');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('.wl-empty')?.textContent).toContain('没有匹配的工作项');
    expect(container.querySelector('.wl-empty p')?.textContent).toContain('no-match-987');
    expect(container.querySelector('.wl-export-trigger:disabled')).toBeTruthy();
    expect(container.querySelector('.wl-grid footer nav')).toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('.wl-empty button')!.click());
    expect(input.value).toBe('');
    expect(container.querySelector('.wl-title')).toBeTruthy();
  } finally {
    unmount();
  }
});

it.each([true, false])('differentiates zero work from an empty personal scope (%s)', (empty) => {
  const state = buildState(),
    onCreateWork = vi.fn();
  const { container, unmount } = renderElement(
    <WorkListPage
      state={{ ...state, works: empty ? [] : state.works }}
      actions={buildActions()}
      memberId="missing"
      onCreateWork={onCreateWork}
    />,
  );
  const click = (s: string) => act(() => container.querySelector<HTMLButtonElement>(s)!.click());
  try {
    expect(container.querySelector('.wl-empty h2')?.textContent).toBe(
      empty ? '还没有任何工作项' : '分配给你的工作已全部清零',
    );
    expect(container.querySelector('.wl-grid footer')?.textContent).toContain('显示 0 项 · 口径「我的」');
    expect(container.querySelector('.wl-export-trigger:disabled')).toBeTruthy();
    expect(container.querySelector('.wl-create')?.textContent).toBe('新建工作');
    click('.wl-empty .wl-new');
    expect(onCreateWork).toHaveBeenCalledWith('');
    if (!empty) {
      click('.wl-empty button');
      expect(container.querySelector('.wl-title')).toBeTruthy();
      click('.wl-export-trigger');
      expect(container.querySelectorAll('.wl-export input[type=radio]')).toHaveLength(3);
      expect(container.querySelector('.wl-export-body strong')?.textContent).toBe(String(state.works.length));
      expect(container.querySelector<HTMLButtonElement>('.wl-export button.wl-new')?.disabled).toBe(false);
    }
  } finally {
    unmount();
  }
});

it('rejects a repeated form submission while a work creation request is pending', () => {
  const submit = vi.fn();
  const { container, unmount } = renderElement(
    <CreateWorkPage
      orgName="组织"
      teams={[{ teamId: 'team', teamName: '团队' }]}
      repos={[{ teamId: 'team', repo: 'org/orders', defaultProcessKey: '', defaultAutonomyLevel: 'L1' }]}
      initialTitle="修复结算"
      processOptions={[{ key: '', label: '自动匹配工作流' }]}
      busy
      onSubmit={submit}
      onCancel={vi.fn()}
    />,
  );
  try {
    const form = container.querySelector<HTMLFormElement>('[data-testid=create-work-form]')!;
    expect(container.querySelector<HTMLButtonElement>('[data-testid=create-work-submit]')!.disabled).toBe(true);
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(submit).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

it('creates a scoped launch only after a ticket is selected and retains the legacy work defaults', async () => {
  const submit = vi.fn();
  const load = vi.fn((teamId: string, repo: string, signal: AbortSignal) => {
    expect(teamId).toBe('a');
    expect(signal.aborted).toBe(false);
    return Promise.resolve({
      branch: repo === 'org/orders' ? 'release' : 'stable',
      references: [
        { kind: 'ticket' as const, id: 'issue', repo: 'org/ledger', label: 'org/ledger#7', title: '补齐对账记录' },
      ],
      nodes: [],
      knowledge: [{ id: 'g1', title: '对账规范' }],
    });
  });
  const { container, unmount } = renderElement(
    <CreateWorkPage
      inDrawer
      orgName="组织"
      teams={[{ teamId: 'a', teamName: '团队' }]}
      repos={['org/orders', 'org/ledger'].map((repo) => ({
        teamId: 'a',
        repo,
        defaultProcessKey: repo + '-flow',
        defaultAutonomyLevel: 'L2',
      }))}
      loadOptions={load}
      onSubmit={submit}
      onCancel={vi.fn()}
    />,
  );
  const click = (selector: string) =>
    act(() => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
    });
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const executors = container.querySelectorAll<HTMLButtonElement>('[aria-label="执行器"] button');
    expect(Array.from(executors, (button) => button.textContent?.trim())).toEqual([
      'Claude Code',
      'Codex',
      'Google Antigravity CLI',
      '按团队策略自动选择',
    ]);
    expect(
      Array.from(executors)
        .slice(0, 3)
        .map((button) => button.querySelector('img')?.getAttribute('src')),
    ).toEqual(['/brands/claude-code.svg', '/brands/codex.svg', '/brands/google-antigravity.svg']);
    expect(executors[2]?.disabled).toBe(true);
    expect(executors[3]?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector<HTMLInputElement>('#wc-title')?.value).toBe('');
    expect(container.querySelector<HTMLButtonElement>('[data-testid=create-work-callmode-personal]')?.disabled).toBe(
      true,
    );
    await act(async () => {
      container.querySelector<HTMLButtonElement>('.mini-chip')!.click();
      await Promise.resolve();
    });
    expect(load.mock.calls[0]![2].aborted).toBe(true);
    expect(load.mock.calls.at(-1)?.slice(0, 2)).toEqual(['a', 'org/ledger']);
    click('.knowledge-ref-btn');
    click('.knowledge-ref-btn');
    expect(container.querySelector('[aria-label="模型策略"]')).toBeNull();
    click('[aria-label="模型"][role="combobox"]');
    click('[role="option"]:last-child');
    const model = container.querySelector<HTMLInputElement>('[aria-label="模型 ID"]')!;
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', 'gpt-test', model);
      model.dispatchEvent(new Event('input', { bubbles: true }));
    });
    click('.step-card:last-child .choice-card:last-child');
    act(() => {
      for (let i = 0; i < 2; i++)
        container.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      teamId: 'a',
      repo: 'org/ledger',
      title: '补齐对账记录',
      goal: '关联工单 org/ledger#7 · 补齐对账记录\n参考规范：「对账规范」',
      callMode: 'team_api',
      maxReplans: 2,
      processTemplateKey: 'org/ledger-flow',
      launch: {
        modelSelection: { mode: 'explicit', model: 'gpt-test', reasoningEffort: 'medium' },
        placement: 'auto',
        reference: { kind: 'ticket', id: 'issue' },
        branch: 'stable',
        endMode: 'spec_only',
      },
    });
  } finally {
    unmount();
  }
  expect(load.mock.calls.at(-1)?.[2].aborted).toBe(true);
});

it('selects node models and supported efforts and resets on machine or executor changes', async () => {
  const submit = vi.fn<(data: CreateWorkFormValues) => void>();
  const base = { owned: true, online: true, teamApi: true, personal: true, active: 0, capacity: 1 };
  const { container, unmount } = renderElement(
    <CreateWorkPage
      inDrawer
      orgName="组织"
      initialTitle="实现筛选"
      teams={[{ teamId: 'team', teamName: '团队' }]}
      repos={[{ teamId: 'team', repo: 'org/app', defaultProcessKey: '', defaultAutonomyLevel: 'L2' }]}
      loadOptions={() =>
        Promise.resolve({
          branch: 'main',
          references: [],
          knowledge: [],
          nodes: [
            {
              ...base,
              id: 'first',
              name: '笔记本',
              executors: [
                {
                  executorKey: 'codex',
                  personalSubscriptionLoggedIn: true,
                  models: [
                    {
                      id: 'gpt-6.3-astra',
                      label: 'GPT-6.3-Astra',
                      supportedEfforts: ['low', 'xhigh'],
                      defaultEffort: 'xhigh',
                    },
                  ],
                },
                {
                  executorKey: 'agy',
                  personalSubscriptionLoggedIn: true,
                  models: [{ id: 'gemini-4-neon-high', label: 'Gemini Neon (High)' }],
                },
              ],
            },
            {
              ...base,
              id: 'second',
              name: '另一台',
              executors: [{ executorKey: 'codex', personalSubscriptionLoggedIn: true, models: [{ id: 'gpt-other' }] }],
            },
          ],
        })
      }
      onSubmit={submit}
      onCancel={vi.fn()}
    />,
  );
  const click = (el: Element | null) =>
    act(() => {
      (el as HTMLElement).click();
    });
  function select(label: string, value: string, excluded: string) {
    click(container.querySelector('[role="combobox"][aria-label="' + label + '"]'));
    const options = Array.from(container.querySelectorAll('[role="option"]'));
    expect(options.map((o) => o.textContent)).not.toContain(excluded);
    click(options.find((o) => o.textContent === value)!);
  }
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const [, codex, agy] = Array.from(container.querySelectorAll('[aria-label="执行器"] button'));
    click(agy!);
    select('模型', 'Gemini Neon (High) · gemini-4-neon-high', 'gemini-2.5-pro');
    expect(container.querySelector('[aria-label="模型 ID"]')).toBeNull();
    expect(container.querySelector('[aria-label="推理强度"]')).toBeNull();
    click(codex!);
    expect(container.textContent).toContain('自动按复杂度选择（推荐）');
    select('模型', 'GPT-6.3-Astra · gpt-6.3-astra', 'gpt-5-codex');
    expect(container.querySelector('[aria-label="推理强度"]')?.textContent).toContain('超高');
    await act(async () => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(submit.mock.calls.at(-1)?.[0].launch?.modelSelection).toEqual({
      mode: 'explicit',
      model: 'gpt-6.3-astra',
      reasoningEffort: 'xhigh',
    });
    select('推理强度', '低', '高');
    click(container.querySelector('[data-testid="create-work-node-second"]'));
    expect(container.querySelector('[aria-label="推理强度"]')).toBeNull();
    select('模型', 'gpt-other', 'GPT-6.3-Astra · gpt-6.3-astra');
  } finally {
    unmount();
  }
});

it('selects each installed executor, resets incompatible models and sends the displayed model policy', async () => {
  const submit = vi.fn<(data: CreateWorkFormValues) => void>();
  const { container, unmount } = renderElement(
    <CreateWorkPage
      inDrawer
      orgName="组织"
      initialTitle="实现筛选"
      teams={[{ teamId: 'team', teamName: '团队' }]}
      repos={[{ teamId: 'team', repo: 'org/app', defaultProcessKey: '', defaultAutonomyLevel: 'L2' }]}
      loadOptions={() =>
        Promise.resolve({
          branch: 'main',
          references: [],
          knowledge: [],
          executorKey: 'codex' as const,
          nodes: [
            {
              id: 'first',
              name: '笔记本',
              owned: true,
              online: true,
              teamApi: true,
              personal: true,
              active: 0,
              capacity: 1,
              executors: [
                { executorKey: 'claude-code' as const, personalSubscriptionLoggedIn: false },
                { executorKey: 'codex' as const, personalSubscriptionLoggedIn: true },
              ],
            },
            {
              id: 'second',
              name: '工作站',
              owned: true,
              online: true,
              teamApi: true,
              personal: true,
              active: 0,
              capacity: 1,
              executors: [{ executorKey: 'agy' as const, personalSubscriptionLoggedIn: true }],
            },
          ],
          modelPreviews: {
            codex: { balanced: 'gpt-5-codex' },
            agy: { balanced: 'gemini-2.5-pro' },
            'claude-code': { balanced: 'claude-sonnet-4-5' },
          },
          modelsByExecutor: {
            codex: ['gpt-5.4'],
            'claude-code': ['sonnet', 'opus'],
            agy: ['gemini-2.5-pro', 'gemini-2.5-flash'],
          },
          allowedModels: [
            'gpt-5.4',
            'sonnet',
            'gemini-2.5-pro',
            'gemini-2.5-flash',
            'gpt-5-codex',
            'claude-sonnet-4-5',
          ],
        })
      }
      onSubmit={submit}
      onCancel={vi.fn()}
    />,
  );
  const click = (el: Element | null) =>
    act(() => {
      (el as HTMLElement).click();
    });
  const select = (label: string, value: string, excluded: string) => {
    click(container.querySelector('[role="combobox"][aria-label="' + label + '"]'));
    const options = Array.from(container.querySelectorAll('[role="option"]'));
    expect(options.map((o) => o.textContent)).not.toContain(excluded);
    click(options.find((o) => o.textContent === value)!);
  };
  const send = async () => {
    const before = submit.mock.calls.length;
    await act(async () => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(submit).toHaveBeenCalledTimes(before + 1);
    return submit.mock.calls.at(-1)?.[0].launch;
  };
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const buttons = container.querySelectorAll<HTMLButtonElement>('[aria-label="执行器"] button');
    const [claude, codex, agy, auto] = Array.from(buttons);
    expect(Array.from(buttons, (b) => b.disabled)).toEqual([false, false, false, false]);
    expect(container.querySelectorAll('[aria-label="模型"]')).toHaveLength(1);
    click(codex!);
    select('模型', 'gpt-5.4', 'sonnet');
    select('推理强度', '高', '自动');
    expect(await send()).toMatchObject({
      executor: 'codex',
      modelSelection: { mode: 'explicit', model: 'gpt-5.4', reasoningEffort: 'high' },
    });
    click(claude!);
    expect(container.textContent).toContain('预计：Claude Code · 均衡档（claude-sonnet-4-5）');
    select('模型', 'sonnet', 'opus');
    expect(await send()).toMatchObject({
      executor: 'claude-code',
      modelSelection: { mode: 'explicit', model: 'sonnet', reasoningEffort: 'medium' },
    });
    click(agy!);
    expect(container.textContent).toContain('预计：Google Antigravity CLI · 均衡档（gemini-2.5-pro）');
    expect(await send()).toMatchObject({ executor: 'agy', modelSelection: { mode: 'auto' } });
    select('模型', 'gemini-2.5-flash', 'gpt-5.4');
    expect(container.querySelector('[aria-label="推理强度"]')).toBeNull();
    click(container.querySelector('[data-testid="create-work-callmode-personal"]'));
    expect(container.textContent).toContain('Google Antigravity CLI · 个人订阅');
    expect((await send())?.modelSelection).toEqual({ mode: 'explicit', model: 'gemini-2.5-flash' });
    expect(claude!.disabled).toBe(true);
    expect(claude!.title).toContain('未登录');
    click(container.querySelector('[data-testid="create-work-node-first"]'));
    expect(agy!.disabled).toBe(true);
    expect(agy!.title).toContain('所选机器未安装 Google Antigravity CLI');
    expect(auto!.getAttribute('aria-pressed')).toBe('true');
    expect(await send()).toMatchObject({ executor: 'auto', modelSelection: { mode: 'auto' } });
  } finally {
    unmount();
  }
});

it('selects a machine from a long list, supports switching back to auto and submits its id', async () => {
  const submit = vi.fn();
  const { container, unmount } = renderElement(
    <CreateWorkPage
      inDrawer
      orgName="组织"
      initialTitle="指定机器"
      teams={[{ teamId: 'a', teamName: '团队' }]}
      repos={[{ repo: 'org/orders', teamId: 'a', defaultProcessKey: 'flow', defaultAutonomyLevel: 'L2' }]}
      loadOptions={() =>
        Promise.resolve({
          branch: 'main',
          references: [],
          knowledge: [],
          nodes: Array.from({ length: 8 }, (_, i) => ({
            id: 'node-' + i,
            name: 'dev-' + i,
            owned: true,
            personal: i === 7,
            executors: [{ executorKey: 'codex' as const, personalSubscriptionLoggedIn: i === 7 }],
            teamApi: true,
            online: i !== 0,
            active: 0,
            capacity: 1,
          })),
        })
      }
      onSubmit={submit}
      onCancel={vi.fn()}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const cards = container.querySelectorAll<HTMLButtonElement>('.wc-machines button');
    expect(cards).toHaveLength(9);
    expect(cards[1]!.disabled).toBe(true);
    act(() => cards[8]!.click());
    expect(container.querySelector('.footer-summary')?.textContent).toContain('dev-7');
    act(() => cards[0]!.click());
    expect(cards[0]!.getAttribute('aria-pressed')).toBe('true');
    act(() => cards[8]!.click());
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=create-work-callmode-personal]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="模型"]')!.click());
    const local = Array.from(container.querySelectorAll<HTMLElement>('[role=option]')).find(
      (option) => option.textContent === '跟随本机 CLI 默认',
    );
    act(() => local!.click());
    act(() => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    });
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      callMode: 'personal_subscription',
      launch: { executor: 'auto', placement: { nodeId: 'node-7' }, modelSelection: { mode: 'cli_default' } },
    });
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=create-work-callmode-team]')!.click());
    expect(container.querySelector('[aria-label="模型"]')?.textContent).toContain('自动按复杂度选择');
  } finally {
    unmount();
  }
});

it('uses the latest process level and does not submit a PR for clarification', async () => {
  const submit = vi.fn();
  const { container, unmount } = renderElement(
    <CreateWorkPage
      inDrawer
      orgName="组织"
      initialTitle="澄清任务"
      teams={[{ teamId: 'a', teamName: '团队' }]}
      repos={[{ teamId: 'a', repo: 'org/orders', defaultProcessKey: 'old', defaultAutonomyLevel: 'L2' }]}
      loadOptions={() =>
        Promise.resolve({
          branch: 'main',
          knowledge: [],
          nodes: [],
          references: [
            { kind: 'schedule' as const, id: 'rule', repo: 'org/orders', label: '0 6 * * 1-5', title: '工作日报表' },
          ],
          processes: {
            defaultId: 'current',
            items: [
              {
                id: 'current',
                name: '开发',
                version: 2,
                allowed: ['small' as const, 'clarify' as const],
                defaultLevel: 'small' as const,
              },
            ],
          },
        })
      }
      onSubmit={submit}
      onCancel={vi.fn()}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid=create-work-level-small]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector<HTMLButtonElement>('[data-testid=create-work-level-standard]')?.disabled).toBe(true);
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=create-work-level-clarify]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('.seg-tab:nth-child(3)')!.click());
    expect(container.querySelector<HTMLInputElement>('#wc-source')!.value).toContain('0 6');
    expect(container.querySelector('[data-testid=create-work-clarify-end]')).toBeTruthy();
    act(() => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    });
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      processTemplateKey: 'current',
      launch: { specLevel: 'clarify', endMode: 'clarify_only', reference: { kind: 'schedule', id: 'rule' } },
    });
  } finally {
    unmount();
  }
});

it.each([
  ['preparing', '', '等待节点回传日志…', 2],
  ['running', '  ', '等待节点回传日志…', 2],
  ['waiting_input', '', '等待节点回传日志…', 2],
  ['completed', '', '暂无执行日志', 1],
  ['failed', 'missing', '暂无匹配日志', 1],
] as const)('shows the empty log state and respects polling for %s', async (status, query, message, calls) => {
  vi.useFakeTimers();
  const run = {
    id: 'run_1',
    status,
    branchName: 'test',
    actualModel: 'gpt-real',
    resolvedModel: 'gpt-requested',
    modelRoutingReason: '手动指定',
    reasoningEffort: 'high',
    attemptNumber: 1,
    updatedAt: new Date().toISOString(),
  };
  const loadLogs = vi.fn(() => Promise.resolve([]));
  const work = { ...buildState().works[0]!, title: '补全 Fasfile 扩展字段校验及单元测试'.repeat(12) };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      initialRunId={run.id}
      close={() => {}}
      todos={undefined}
      decision={undefined}
      loadContext={(id) => Promise.resolve({ id, runs: [run], steps: [], layers: [], loadLogs })}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(loadLogs).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1499);
    });
    if (query) {
      const input = container.querySelector<HTMLInputElement>('.wr-search input')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', query, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    expect(container.textContent).toContain('实际 gpt-real（请求 gpt-requested）');
    expect(container.textContent).toContain('手动指定');
    if (container.querySelector('.wr-chat'))
      act(() => container.querySelector<HTMLButtonElement>('.wr-modes button:first-child')!.click());
    if (!query.trim()) {
      const prompt = container.querySelector('.wr-prompt');
      expect(prompt?.textContent).toBe(`${work.key} · ${work.title}`);
    }
    expect(container.querySelector('.wr-log')?.textContent).toBe(message);
    expect(loadLogs).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(loadLogs).toHaveBeenCalledTimes(calls);
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it.each(['light', 'dark'] as const)(
  'intervenes and shows accessible execution logs and trace links in %s mode',
  async (theme) => {
    const intervene = vi.fn(() => Promise.resolve());
    const openTrace = vi.fn();
    const loadLogs = vi.fn(() => Promise.resolve([{ seq: 1, stream: 'stdout', text: '测试分片' }]));
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme={theme}>
        <main>
          <WorkInspector
            work={{ ...buildState().works[0]!, phase: 'execution', status: 'executing' }}
            startFull
            initialTab="executions"
            close={() => {}}
            todos={undefined}
            decision={undefined}
            loadContext={(id) =>
              Promise.resolve({
                id,
                workKey: 'WRK-1001',
                teamId: 'team-1',
                steps: [],
                layers: [],
                runs: [
                  {
                    id: 'run_1',
                    executionCode: 'EXE-1001-1',
                    traceId: 'trace1',
                    executorKey: 'codex',
                    executorVersion: '0.1.2',
                    model: 'model-1',
                    callMode: 'personal_subscription',
                    tokens: 94000,
                    stageRole: 'code_execute',
                    promptTokens: 90000,
                    completionTokens: 4000,
                    nodeCode: 'NOD-001',
                    machine: 'lin-mbp',
                    machineOwner: '林夏',
                    attemptNumber: 1,
                    updatedAt: new Date().toISOString(),
                    status: 'running',
                    branchName: 'test',
                  },
                ],
                availableActions: ['pause', 'cancel'],
                intervene,
                loadLogs,
                canObserve: true,
                openTrace,
              })
            }
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      const panel = document.querySelector<HTMLElement>('[role=dialog]')!;
      expect(panel.textContent).toContain('测试分片');
      expect(loadLogs).toHaveBeenCalledTimes(1);
      expect(panel.querySelector('.wr-heading .wr-usage')).toBeNull();
      expect(panel.querySelector('.wr-usage')?.textContent).toBe('本机订阅 · 94k tokens');
      expect(panel.querySelector('.wr-body')?.textContent).not.toContain('¥0.00');
      expect(panel.querySelector('.wr-heading .wi-kind')?.textContent).toBe('编码');
      expect(panel.querySelector('.wr-heading .wr-branch')?.textContent).toBe('test');
      expect(panel.querySelector('.wr-counts')?.textContent).toContain('Prompt 90k');
      expect(panel.querySelector('progress')?.value).toBe(90000);
      expect(panel.querySelector('progress')?.max).toBe(94000);
      expect(panel.querySelector('.wr-bottom')?.textContent).toContain('本机订阅 · 94k tokens');
      expect(panel.querySelector('.wr-modes')?.textContent).toContain('结构化步骤 (1)');
      expect(panel.querySelector('.wr-stats [title="lin-mbp（林夏） · NOD-001"]')?.textContent).toBe('lin-mbp');
      expect(panel.querySelector('.wr-changes')?.textContent).toContain('本次执行暂无提交与改动记录');
      expect(panel.querySelector('.wr-heading h2')?.textContent).toBe('EXE-1001-1');
      expect(panel.querySelector('.wr-heading')?.textContent).not.toMatch(/执行 ID|Trace ID|第 1 次执行/);
      expect(panel.querySelector('.wr-heading .wi-top .wr-copy')?.textContent).toBe('EXE-1001-1');
      const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
      try {
        act(() => {
          panel.querySelector<HTMLButtonElement>('.wr-heading .wi-top .wr-copy')!.click();
          panel.querySelector<HTMLButtonElement>('.wr-heading h2 .wr-copy')!.click();
        });
        expect(clipboard).toHaveBeenCalledTimes(2);
        expect(clipboard).toHaveBeenCalledWith('EXE-1001-1');
      } finally {
        clipboard.mockRestore();
      }
      const click = async (label: string) =>
        act(async () => {
          Array.from(document.querySelectorAll('button'))
            .find((b) => b.textContent === label)!
            .click();
          await Promise.resolve();
        });
      expect(panel.querySelector('.wr-body .wr-log')?.textContent).toContain('测试分片');
      expect(panel.querySelector('.wr-intro span')?.textContent).toBe('v0.1.2');
      expect(panel.querySelector('.wr-intro code')?.textContent).toContain('model-1');
      expect(panel.querySelector('.wt-title strong')?.textContent).toBe('codex · model-1');
      expect(panel.querySelector('.wr-live')?.textContent).toContain('1 行');
      await click('实时终端日志');
      expect(panel.querySelector('.wt-raw')?.textContent).toContain('测试分片');
      await click('结构化步骤 (1)');
      expect(panel.querySelector('.wt-raw')).toBeNull();
      await click('刷新日志');
      expect(loadLogs.mock.calls.length).toBeGreaterThan(1);
      const result = await axe.run(panel);
      expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
      await click('暂停');
      expect(intervene).not.toHaveBeenCalled();
      await click('确认暂停');
      expect(intervene).toHaveBeenCalledWith('pause');
      expect(panel.querySelector('.wr-intro a')?.getAttribute('href')).toBe(
        '/works?tab=traces&work=' + buildState().works[0]!.id + '&trace=trace1&team=team-1',
      );
      act(() => panel.querySelector<HTMLAnchorElement>('.wr-intro a')!.click());
      expect(openTrace).toHaveBeenCalledWith(buildState().works[0]!.id, 'trace1');
      await click('执行列表');
      expect(panel.querySelectorAll('.wi-run-table tbody tr')).toHaveLength(1);
      expect(panel.querySelector('.wi-run-table [aria-expanded], .wi-run-table .wr-log')).toBeNull();
      const machine = panel.querySelector('.wi-run-machine code');
      expect(machine?.textContent).toBe('lin-mbp（林夏）');
      expect(machine?.getAttribute('title')).toBe('lin-mbp（林夏） · NOD-001');
      expect(panel.querySelector('.wi-run-machine')?.textContent).toContain('个人订阅');
      expect(panel.querySelector('.wi-run-table')?.textContent).not.toMatch(/原始执行 ID|Trace ID|执行日志|测试分片/);
      await act(async () => {
        panel.querySelector<HTMLButtonElement>('.wi-run-table [aria-label="执行器"]')!.click();
        await Promise.resolve();
      });
      expect(panel.querySelector('.wr-log')?.textContent).toContain('测试分片');

      expect(container.isConnected).toBe(true);
    } finally {
      unmount();
    }
  },
);

it.each(['light', 'dark'] as const)(
  'keeps the %s quick preview accessible, scoped and read-only after archival',
  async (theme) => {
    const copy = vi.fn();
    const edit = vi.fn();
    const work = {
      ...buildState().works[0]!,
      status: 'completed' as const,
      callMode: 'team_api' as const,
      externalUrl: 'javascript:alert(1)',
      externalTicketKey: 'org/project#77',
      externalTicketLabel: '#77',
      costCents: 123456,
      reviewPrs: [],
      lastExecutionFailed: false,
    };
    const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme={theme}>
        <main>
          <WorkInspector
            work={work}
            startFull={false}
            close={() => {}}
            todos={undefined}
            decision={undefined}
            onCopyWork={copy}
            onEditWork={edit}
            loadContext={(id) =>
              Promise.resolve({
                id,
                steps: [],
                layers: [],
                runs: [
                  {
                    id: 'r1',
                    branchName: 'feature/preview',
                    executionCode: 'EXE-22',
                    attemptNumber: 1,
                    updatedAt: new Date().toISOString(),
                    status: 'completed',
                    tokens: 567890,
                  },
                ],
                mergeConditions: [{ text: '审批', met: true }],
                prChain: [
                  {
                    order: 1,
                    kind: 'spec',
                    generatedByExecutionCode: 'EXE-22',
                    stageRole: 'spec_draft',
                    modelId: 'model-from-pr',
                    prNumber: 22,
                    prUrl: 'https://example.org/22',
                    title: '处理',
                    layerLabel: '规格',
                    reviewers: [],
                    status: 'merged',
                    ciSummary: { total: 3, passed: 3, failed: 0 },
                  },
                ],
              })
            }
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      const panel = container.querySelector<HTMLElement>('[role=dialog]')!;
      expect(panel.querySelector('.wi-ident a')).toBeNull();
      expect(panel.querySelector('.wi-ident')?.textContent).toContain('org/project#77');
      expect(panel.querySelector('.wi-latest .wi-pill')?.textContent).toBe('规格');
      expect(panel.querySelector('.wi-latest small')?.textContent).toContain('model-from-pr');
      expect(panel.querySelector('.wi-progress li:nth-child(3)')?.textContent).toContain('PR #22');
      expect(panel.querySelector('.wi-progress li:last-child .wi-pill')?.textContent).toBe('已封存');
      expect(panel.querySelector('dl')?.textContent).not.toMatch(/tokens|¥/);
      expect(panel.querySelector('.wi-delivery')?.textContent).toContain('规格 PR #22已合并CI 3/3');
      expect(panel.querySelector('.wi-delivery')?.textContent).toContain('合并条件已满足 1/1');
      expect(panel.querySelector('[data-testid=edit-work-btn]')).toBeNull();
      expect(panel.querySelector('.wi-latest')?.textContent).not.toContain('暂停');
      const result = await axe.run(panel);
      expect(result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
      await act(async () => {
        panel.querySelector<HTMLButtonElement>('.wi-source .wi-copy')!.click();
        await Promise.resolve();
      });
      expect(clipboard).toHaveBeenCalledWith('feature/preview');
      act(() => panel.querySelector<HTMLButtonElement>('[data-testid=copy-work-btn]')!.click());
      expect(copy).toHaveBeenCalledWith(work.id);
      expect(edit).not.toHaveBeenCalled();
    } finally {
      clipboard.mockRestore();
      unmount();
    }
  },
);

it('reserves preview space and keeps the previous snapshot while polling a slow work', async () => {
  vi.useFakeTimers();
  const first = Promise.withResolvers<InspectorContext>();
  const next = Promise.withResolvers<InspectorContext>();
  const work = { ...buildState().works[0]!, status: 'executing' as const, lastExecutionFailed: false };
  const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValue(next.promise);
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      startFull={false}
      loadContext={load}
      decision={undefined}
      todos={undefined}
      close={() => {}}
    />,
  );
  try {
    const timeline = container.querySelector('.wi-progress');
    expect(timeline).toBeTruthy();
    expect(container.querySelectorAll('.wi-skeleton')).toHaveLength(2);
    expect(container.querySelector('.wi-workflow')?.getAttribute('aria-busy')).toBe('true');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      first.resolve({
        id: work.id,
        steps: [],
        layers: [],
        runs: [
          {
            id: 'r',
            executionCode: 'EXE-22',
            branchName: 'feature/test',
            attemptNumber: 1,
            status: 'running',
            updatedAt: new Date().toISOString(),
          },
        ],
      });
      await first.promise;
    });
    expect(container.querySelector('.wi-skeleton')).toBeNull();
    expect(container.querySelector('.wi-progress')).toBe(timeline);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.wi-latest')?.textContent).toContain('EXE-22');
    expect(container.querySelector('.wi-skeleton')).toBeNull();
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it('TC-UI-003 shares authorized editing and execution controls between preview and full details', async () => {
  const onEditWork = vi.fn();
  const intervene = vi.fn(() => Promise.resolve());
  const run = {
    id: 'run_2',
    attemptNumber: 2,
    updatedAt: new Date().toISOString(),
    status: 'running',
    branchName: 'main',
  };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={{ ...buildState().works[0]!, phase: 'execution', status: 'executing', lastExecutionFailed: false }}
      onEditWork={onEditWork}
      startFull={false}
      close={() => {}}
      todos={undefined}
      decision={undefined}
      loadContext={(id) =>
        Promise.resolve({
          id,
          steps: [],
          layers: [],
          runs: [run],
          availableActions: ['pause', 'cancel'],
          intervene,
        })
      }
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const click = (label: string) =>
      act(() => {
        Array.from(container.querySelectorAll('button'))
          .find((button) => button.textContent === label)!
          .click();
      });
    expect(container.querySelector('.wi-latest .fr-execution-spinner')).toBeTruthy();
    const checkStageMarker = () => {
      expect(container.querySelectorAll('.wi-heading .wl-badge .fr-execution-spinner')).toHaveLength(1);
      const current = container.querySelector('.wi-progress li[data-state=running]');
      expect(container.querySelectorAll('.wi-progress .wi-stage-spinner')).toHaveLength(1);
      expect(current?.querySelector('.wi-stage-spinner[aria-hidden=true]')).toBeTruthy();
      expect(current?.querySelector('i')).toBeNull();
      expect(container.querySelector('.wi-progress li:nth-child(5) i')?.textContent).toBe('5');
    };
    checkStageMarker();
    expect(container.querySelector('.wi-progress li[data-state=running] small')?.textContent).toBe('进行中');
    act(() => container.querySelector<HTMLButtonElement>('.wi-progress li:first-child button')!.click());
    checkStageMarker();
    expect(container.querySelector('.wi-progress li[data-state=running] small')?.textContent?.trim()).toBe('执行中');
    click('快捷预览');
    expect(
      container.querySelector(
        '.fr-drawer[data-layout=panel] .wi-heading[data-full=false] .wi-ident .wi-copy + .wl-badge',
      ),
    ).toBeTruthy();
    expect(container.querySelector('.wi-title .wl-badge')).toBeNull();
    expect(container.querySelector('.wi-title h2')?.textContent).toBe(buildState().works[0]!.title);
    expect(Array.from(container.querySelectorAll('.wi-foot button'), (button) => button.textContent)).toEqual([
      '规格 0',
      '执行 1',
      '评审 2',
      '编辑工作',
      '完整详情',
    ]);
    expect(container.querySelector('.wi-latest')?.textContent).toContain('暂停');
    expect(container.querySelector('.wi-latest')?.textContent).not.toContain('取消');
    const drawer = container.querySelector('.fr-drawer');
    click('执行 1');
    expect(container.querySelector('[data-testid=work-tab-executions]')).toBeTruthy();
    click('快捷预览');
    act(() => container.querySelector<HTMLButtonElement>('.wi-progress li:nth-child(5) button')!.click());
    expect(container.querySelector('[data-testid=work-tab-review]')).toBeTruthy();
    click('快捷预览');
    expect(container.querySelector('.fr-drawer')).toBe(drawer);
    click('完整详情');
    expect(container.querySelector('.fr-drawer[data-layout=panel] .wi-content[data-full=true]')).toBeTruthy();
    expect(container.querySelector('.wi-heading[data-full=true] .wi-title h2 + .wl-badge')).toBeTruthy();
    expect(container.querySelector('.wi-heading[data-full=true] .wi-title h2')?.textContent).toBe(
      buildState().works[0]!.title,
    );
    expect(container.querySelector('.wi-heading')?.textContent).not.toContain('工作操作');
    click('编辑工作');
    expect(onEditWork).toHaveBeenCalledWith(buildState().works[0]!.id);
    click('快捷预览');
    click('打开终端 >');
    expect(container.querySelector('.wr-heading .wi-run-status .fr-execution-spinner')).toBeTruthy();
    expect(container.querySelector('.wr-heading')?.textContent).toContain('暂停');
    expect(intervene).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

it('finds the work by key, earlier attempts, latest code or raw run ID', () => {
  const state = buildState();
  const work = {
    ...state.works[0]!,
    key: 'WRK-1001',
    externalTicketKey: 'fasrun/fasrun#214',
    externalTicketLabel: '#214',
    externalTicketProvider: 'github',
    latestExecutionCode: 'EXE-1001-2',
    executionCodes: ['EXE-1001-1', 'EXE-1001-2'],
    latestExecutionId: 'run_latest',
  };
  const { container, unmount } = renderElement(
    <WorkListPage state={{ ...state, works: [work] }} actions={buildActions()} />,
  );
  try {
    const input = container.querySelector('input[placeholder="搜索工作/执行编号、标题、仓库"]')!;
    for (const value of [
      'WRK-9999',
      'WRK-1001',
      'exe-1001-1',
      'EXE-1001-2',
      'run_latest',
      '#214',
      'fasrun/fasrun#214',
    ]) {
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', value, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(container.querySelector('tbody')?.textContent?.includes(work.title) ?? false).toBe(value !== 'WRK-9999');
    }
  } finally {
    unmount();
  }
});

it('previews Markdown in all three specification layers without counting fenced tasks or running HTML', () => {
  const layers = [
    {
      layer: 'requirements',
      content: '# 标题\n\n## 范围\n- **实现**\n  - 对齐 `config.ts`\n- 不做\n\n<img src=x onerror=alert(1)>',
    },
    {
      layer: 'design',
      content:
        '> 说明\n\n| 模式 | 值 |\n| --- | --- |\n| 标准 | 1 |\n\n[文档](https://example.org)\n[无效](javascript:alert(1))',
    },
    { layer: 'tasks', content: '## 发布\n- [x] 校验 `配置`\n- [ ] 发布\n\n```md\n- [x] 示例\n```\n\n保留补充说明' },
  ].map((item) => ({ ...item, id: item.layer, version: 1, status: 'approved', prUrl: null }));
  const context: InspectorContext = { id: 'work', steps: [], runs: [], layers };
  const { container, unmount } = renderElement(
    <SpecContent context={context} layers={layers}>
      {null}
    </SpecContent>,
  );
  try {
    const [requirements, design, tasks] = container.querySelectorAll('.wi-layer .md-preview');
    expect(requirements?.querySelector('h1')?.textContent).toBe('标题');
    expect(requirements?.querySelector('h2')?.textContent).toBe('范围');
    expect(requirements?.querySelector('li strong')?.textContent).toBe('实现');
    expect(requirements?.querySelector('li ul li code')?.textContent).toBe('config.ts');
    expect(requirements?.querySelector('img')).toBeNull();
    expect(design?.querySelector('blockquote')?.textContent).toBe('说明');
    expect(design?.querySelector('tbody td')?.textContent).toBe('标准');
    expect(design?.querySelectorAll('a')).toHaveLength(1);
    expect(design?.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
    expect(tasks?.querySelector('pre code')?.textContent).toBe('- [x] 示例');
    expect(tasks?.querySelectorAll('input:disabled')).toHaveLength(2);
    expect(tasks?.querySelector('li code')?.textContent).toBe('配置');
    expect(tasks?.textContent).toContain('保留补充说明');
    expect(container.querySelector('progress')?.max).toBe(2);
    expect(container.querySelector('progress')?.value).toBe(1);
  } finally {
    unmount();
  }
});

it('collapses each spec and clarification independently and reopens the directory target', () => {
  const layers = ['requirements', 'design', 'tasks'].map((layer) => ({
    id: layer,
    layer,
    version: 1,
    status: 'approved',
    prUrl: null,
    content: layer === 'tasks' ? '- [x] 校验' : '## 正文',
  }));
  const context: InspectorContext = {
    id: 'work',
    steps: [],
    runs: [],
    layers,
    conversations: [
      {
        id: 'c1',
        runId: 'run',
        question: '范围？',
        answer: '订单',
        createdAt: '2026-12-01T00:00:00Z',
        resolvedAt: null,
      },
    ],
  };
  const { container, unmount } = renderElement(
    <SpecContent context={context} layers={layers}>
      {null}
    </SpecContent>,
  );
  try {
    const sections = [...container.querySelectorAll<HTMLDetailsElement>('details.wi-card.step-card')];
    const links = container.querySelectorAll<HTMLButtonElement>('.wd-links button');
    expect(sections).toHaveLength(4);
    expect(sections.every((section) => section.open)).toBe(true);
    for (const section of sections) {
      act(() => section.querySelector('summary')!.click());
      expect(section.open).toBe(false);
    }
    expect(sections[2]?.querySelector('summary')?.textContent).toContain('已完成 1 / 1 项');
    expect(sections[3]?.querySelector('summary')?.textContent).toContain('澄清问答记录');
    for (const [i, section] of sections.entries()) {
      act(() => links[i]!.click());
      expect(section.open).toBe(true);
      expect(document.activeElement).toBe(section.querySelector('summary'));
      expect(sections.filter((entry) => entry.open)).toHaveLength(1);
      act(() => section.querySelector('summary')!.click());
    }
  } finally {
    unmount();
  }
});

it('keeps the specification directory and read-only task counts tied to supplied evidence', () => {
  const layers = ['requirements', 'design', 'tasks'].map((layer) => ({
    layer,
    id: layer,
    version: 3,
    status: 'approved',
    prUrl: null,
  }));
  const context: InspectorContext = {
    id: 'work',
    steps: [],
    runs: [],
    layers,
    goal: '场景 1\nGIVEN 输入\nWHEN 受理\nTHEN 输出',
    planTasks: ['- [x] T001 校验', '- [ ] T002 发布'],
  };
  const render = (data: InspectorContext) =>
    renderElement(
      <SpecContent context={data} layers={layers}>
        {null}
      </SpecContent>,
    );
  const view = render(context);
  try {
    expect(view.container.querySelectorAll('.wd-scenario code')).toHaveLength(3);
    expect(view.container.querySelector('.wd-design')).toBeNull();
    expect(view.container.textContent).toContain('设计正文暂未同步');
    const button = view.container.querySelector<HTMLButtonElement>('.wd-links button:nth-child(3)')!;
    expect(button.textContent).toContain('1/2');
    act(() => button.click());
    expect(button.getAttribute('aria-current')).toBe('location');
    expect(view.container.querySelector('progress')?.value).toBe(1);
    expect(view.container.querySelectorAll('.wd-task input:disabled')).toHaveLength(2);
  } finally {
    view.unmount();
  }
  const unknown = render({ ...context, planTasks: ['T001 状态未上报'] });
  try {
    expect(unknown.container.querySelector('progress')).toBeNull();
    expect(unknown.container.querySelector('.wd-task')?.textContent).toContain('状态未上报');
  } finally {
    unknown.unmount();
  }
});

it('renders the planner, actual model, local acceptance and synchronized PR gates', async () => {
  const work = { ...buildState().works[0]!, reviewPrs: [] };
  const layers = [{ id: 'spec', layer: 'requirements', version: 1, status: 'approved', prUrl: null }];
  const syncPr = vi.fn(() => Promise.resolve({ reviewPrs: [] }));
  const deliverySummary = {
    commitSha: 'abcde123',
    branchName: 'fasrun/WRK-1',
    changedFiles: ['README.md'],
    diffStat: '1 file',
    prSkippedReason: '只读连接器',
    aiReviewSummary: 'AI 评审通过',
    scopePassed: true,
    aiBlockingIssuesCount: 0,
    accepted: true,
  };
  const context: InspectorContext = {
    id: work.id,
    deliverySummary,
    layers,
    syncPr,
    planVersion: 2,
    planTasks: ['T001 修复'],
    runs: [
      {
        id: 'a',
        branchName: 'test',
        status: 'completed',
        attemptNumber: 1,
        updatedAt: '',
        actualModel: 'gpt-effective',
        reasoningEffort: 'high',
        modelRoutingReason: '重试升档',
      },
    ],
    steps: Array.from({ length: 6 }, (_, i) => ({
      stepId: '' + i,
      title: '阶段' + i,
      catalogKey: 'step',
      stepKind: i === 4 ? 'human_gate' : 'system',
      status: 'completed',
      updatedAt: '',
      summary: i === 2 ? 'AI 评审通过' : '',
    })),
  };
  const props = { context, layers, work };
  const local = renderElement(
    <>
      <WorkPlan {...props} />
      <ReviewList {...props} />
      <MergeConditions {...props} />
      <WorkRuns {...props} stage="执行" cost={{ text: '', title: '' }} canViewCost openRun={() => {}} />
    </>,
  );
  try {
    for (const text of [
      '执行计划 v2',
      '阶段5',
      'T001 修复',
      '人工关卡',
      '只读连接器',
      'README.md',
      '已满足 3 / 3',
      'gpt-effective',
      '推理强度 高',
      '重试升档',
    ])
      expect(local.container.textContent).toContain(text);
  } finally {
    local.unmount();
  }
  const pr = {
    ...deliverySummary,
    id: 'pr',
    order: 1,
    repository: 'repo',
    prNumber: 215,
    title: '交付',
    prUrl: 'https://example.test/215',
    status: 'approved' as const,
    triggerMemberName: 'A',
    independentReviewers: ['B'],
    mergeApprover: 'B',
    riskScore: 1,
    riskLevel: 'low' as const,
    riskSignals: [],
    ready: true,
    executionScopeCheck: { passed: true, changedFilesCount: 1, outOfScopeFilesCount: 0, summary: 'scope' },
    externalChecks: [{ name: 'unit-test', status: 'passed' as const }],
  };
  const remote = { ...props, work: { ...work, reviewPrs: [pr] } };
  const view = renderElement(
    <>
      <ReviewList {...remote} />
      <MergeConditions {...remote} />
    </>,
  );
  try {
    for (const text of ['#215', 'unit-test', '独立评审人 B', '已满足 4 / 4'])
      expect(view.container.textContent).toContain(text);
    await act(async () => {
      Array.from(view.container.querySelectorAll('button'))
        .find((x) => x.textContent === '同步 PR 状态')!
        .click();
      await Promise.resolve();
    });
    expect(syncPr).toHaveBeenCalledOnce();
  } finally {
    view.unmount();
  }
  const openRun = vi.fn();
  const expanded: InspectorContext = {
    ...context,
    deliverySummary: {
      ...deliverySummary,
      diffStat: '4\t2\tREADME.md\n1 file changed, 4 insertions(+), 2 deletions(-)',
    },
    runs: [{ ...context.runs[0]!, executionCode: 'EXE-1001-1' }],
    controlFlow: {
      versionNumber: 2,
      source: 'planner',
      cacheSummary: '未复用缓存的控制流',
      createdAt: '2026-12-25',
      changeReason: '已确认',
      history: [
        {
          versionNumber: 1,
          source: 'workflow',
          stepCount: 1,
          phase: 'front',
          changeReason: '初始',
          createdAt: '2026-12-24',
        },
      ],
      validation: {
        ok: true,
        checks: ['结构', '权限', '预算', '规格覆盖', '关卡'].map((label) => ({
          label,
          key: label,
          detail: '通过',
          passed: true,
        })),
      },
      steps: [
        {
          stepId: 'execute_work',
          title: '实现工作',
          catalogKey: 'execution.run',
          phase: 'execution',
          kind: 'agent',
          status: 'completed',
          inputRefs: ['ref://spec/req'],
          outputRefs: ['ref://run/diff'],
          dependsOn: [],
          dataScope: '工作分支（读写）',
          artifacts: [{ kind: 'execution', code: 'EXE-1001-1' }],
        },
      ],
    },
    mergeConditions: [
      { met: true, text: 'AI 评审无严重问题' },
      { met: false, text: '触发人不能单独批准' },
    ],
    prChain: [
      {
        kind: 'spec',
        layerLabel: '需求',
        order: 1,
        prUrl: 'https://example.test/1',
        prNumber: 1,
        title: '规格',
        status: 'approved',
        reviewers: [],
      },
      {
        kind: 'code',
        layerLabel: '代码',
        order: 2,
        prUrl: pr.prUrl,
        prNumber: 215,
        generatedByExecutionCode: 'EXE-1001-1',
        title: pr.title,
        status: 'pending_review',
        reviewers: [{ name: 'B', role: '独立评审人', status: '已批准' }],
      },
    ],
    aiReview: {
      reviewModel: 'gpt-real',
      countsAsHumanApproval: false,
      counts: { blocking: 0, warning: 1, info: 0 },
      matchedRules: ['CONVENTION'],
      findings: [{ file: 'README.md', line: 1, severity: 'warning', message: '增加示例' }],
    },
    riskAssessment: {
      decision: 'observed_candidate',
      reasons: ['high_risk_path_touched', 'ci_config_modified'],
      riskScore: 24,
      riskLevel: 'low',
      threshold: 25,
      autoMerged: false,
      ruleReleased: false,
      deterministicFloor: 20,
      aiReviewDelta: 4,
      signals: [{ name: '变更行数', value: '25', delta: 4, level: 'low' }],
    },
    executionChecks: {
      executionCode: 'EXE-1001-1',
      total: 1,
      passed: 1,
      failed: 0,
      items: [{ name: '范围核对', kind: 'scope_check', status: 'passed', summary: '已通过', durationMs: 2000 }],
    },
    e2eEvidence: {
      status: 'passed',
      stepCount: 1,
      testAccountMask: '••••',
      videoRef: 'ref://environment/evidence/report.mp4@sha256:' + 'b'.repeat(64),
      steps: [
        { index: 1, title: '首页', screenshotRef: 'ref://environment/evidence/test.png@sha256:' + 'a'.repeat(64) },
      ],
    },
  };
  const openRules = vi.fn();
  const viewer = renderElement(<ReviewList {...remote} context={expanded} />);
  expect(viewer.container.textContent).not.toContain('配置自动合并规则');
  viewer.unmount();
  const full = renderElement(
    <>
      <WorkPlan {...props} context={expanded} openRun={openRun} />
      <PlanSide flow={expanded.controlFlow!} />
      <ReviewList {...remote} context={expanded} onOpenMergeRules={openRules} openRun={openRun} />
      <MergeConditions {...remote} context={expanded} />
      <ExecutionChecks context={expanded} />
    </>,
  );
  try {
    for (const text of [
      '观察期命中：切为自动后将自动合入',
      '修改高风险路径',
      '修改 CI 配置',
      '本工作的控制流 v2',
      '5 / 5 通过',
      '未复用缓存',
      '工作分支（读写）',
      'ref://run/diff',
      'T001 修复',
      '合并后解锁',
      'AI 评审不计为批准',
      'README.md:1',
      'CONVENTION',
      '变更行数',
      '已满足 1 / 2',
      '触发人不能单独批准',
      '范围核对',
      '执行检查与 E2E 验收证据',
    ])
      expect(full.container.textContent).toContain(text);
    act(() =>
      [...full.container.querySelectorAll('button')].find((b) => b.textContent === '配置自动合并规则 ↗')!.click(),
    );
    expect(openRules).toHaveBeenCalledOnce();
    expect(full.container.querySelector('.wd-check')?.textContent).toContain('2s');
    expect(full.container.querySelector('.wd-evidence a')?.getAttribute('href')).toContain(
      '/evidence/' + 'b'.repeat(64),
    );
    expect(full.container.querySelector('.wd-shots img')?.getAttribute('src')).toContain('/evidence/' + 'a'.repeat(64));
    expect(full.container.querySelector('.wd-versions')?.textContent).toContain('历史版本仅提供摘要');
    expect(full.container.querySelector('.wd-files meter')?.getAttribute('max')).toBe('6');
    expect(full.container.querySelector('.wd-finding')?.textContent).toContain('增加示例');
    for (const selector of ['.wd-pr .wd-link', '.wd-step .wd-link']) {
      act(() => full.container.querySelector<HTMLButtonElement>(selector)!.click());
      expect(openRun).toHaveBeenLastCalledWith('a');
    }
    expect(openRun).toHaveBeenCalledTimes(2);
  } finally {
    full.unmount();
  }
});

it('TC-UI-014 switches workflow versions manually then returns to rule matching without changing the repository', async () => {
  const { container, unmount } = renderElement(
    <CreateWorkPage
      inDrawer
      orgName="组织"
      initialTitle="新工作"
      teams={[{ teamId: 'a', teamName: '团队' }]}
      repos={[{ teamId: 'a', repo: 'org/orders', defaultProcessKey: 'alt', defaultAutonomyLevel: 'L2' }]}
      onCancel={vi.fn()}
      onSubmit={vi.fn()}
      loadOptions={() =>
        Promise.resolve({
          branch: 'main',
          references: [],
          knowledge: [],
          nodes: [],
          processes: {
            defaultId: 'alt',
            repoFallbackWorkflowId: 'alt',
            items: [
              {
                id: 'regular',
                name: '需求交付',
                version: 1,
                conditions: [{ type: 'all' as const, rules: ['feature'] }],
                allowed: ['standard' as const],
                defaultLevel: 'standard' as const,
              },
              {
                id: 'alt',
                name: '团队交付',
                version: 2,
                conditions: [],
                allowed: ['standard' as const],
                defaultLevel: 'standard' as const,
                stepExecutors: { code_execute: { executor: 'codex' as const } },
              },
            ],
          },
        })
      }
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const select = (text: string) => {
      act(() => container.querySelector<HTMLButtonElement>('[data-testid=create-work-process]')!.click());
      const item = Array.from(container.querySelectorAll<HTMLElement>('[role=option]')).find((option) =>
        option.textContent?.includes(text),
      );
      act(() => item!.click());
    };
    expect(container.textContent).toContain('自动匹配工作流：需求交付');
    select('团队交付');
    expect(container.textContent).toContain('按工作流「团队交付」阶段分工执行');
    select('自动匹配');
    expect(container.textContent).toContain('自动匹配工作流：需求交付');
    expect(container.querySelector('[data-testid=workflow-stages]')).toBeNull();
  } finally {
    unmount();
  }
});

it('keeps archived configuration, linked issue and spec evidence visible for partial workflows', async () => {
  const ref = 'ref://spec/requirements/dat_test@' + 'f01b1874'.repeat(8);
  const work = {
    ...buildState().works[0]!,
    status: 'completed' as const,
    externalUrl: null,
    externalTicketKey: null,
    externalTicketLabel: null,
  };
  const context: InspectorContext = {
    id: work.id,
    steps: [],
    runs: [],
    externalTicketKey: 'org/project#42',
    externalTicketProvider: 'github',
    archivedConfiguration: { workType: 'feature', callMode: 'personal_subscription', maxReplans: 0 },
    layers: [{ id: 'req', layer: 'requirements', version: 1, status: 'approved', prUrl: null }],
    deliverySummary: {
      changedFiles: ['fasrun/changes/SF-example/requirements.md'],
      commitSha: '1234567',
      branchName: 'other',
      diffStat: '',
      scopePassed: true,
      accepted: true,
    },
    prChain: [
      {
        kind: 'spec',
        layerLabel: '需求',
        order: 1,
        prUrl: 'https://github.com/org/project/pull/7',
        prNumber: 7,
        title: '规格',
        status: 'merged',
        reviewers: [],
      },
    ],
    controlFlow: {
      versionNumber: 2,
      createdAt: '2026-12-24',
      source: 'planner',
      changeReason: '已确认',
      cacheSummary: '未复用缓存的控制流',
      processTemplate: { name: '小改动', version: 1, teamName: '研发组' },
      history: [
        {
          versionNumber: 1,
          phase: 'front',
          changeReason: 'initial_workbench_submission',
          source: 'workflow',
          stepCount: 1,
          createdAt: '2026-12-23',
        },
      ],
      validation: { ok: true, checks: [] },
      steps: [
        {
          stepId: 'execute_work',
          title: '执行',
          kind: 'agent',
          phase: 'execution',
          catalogKey: 'execution.run',
          status: 'completed',
          dependsOn: [],
          inputRefs: [ref, 'ref://knowledge/guide@123', 'ref://spec/R-test-001', 'ref://fasfile/DCO'],
          outputRefs: [],
          artifacts: [],
        },
      ],
    },
  };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      close={() => {}}
      loadContext={() => Promise.resolve(context)}
      todos={undefined}
      decision={undefined}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.wi-title .wi-ticket')?.getAttribute('href')).toBe(
      'https://github.com/org/project/issues/42',
    );
    expect(container.querySelector('.wi-section code')?.textContent).toBe('fasrun/changes/SF-example');
    expect(container.querySelector('.wd-spec-pr')?.textContent).toContain('规格 PR #7 · 已合并');
    expect(container.querySelector('.wi-section .wd-button')?.getAttribute('href')).toBe(
      'https://github.com/org/project/pull/7/files',
    );
    const bar = container.querySelector('.wd-spec-ref')!;
    expect(bar.querySelector('code')?.textContent).toBe('ref://spec/requirements/dat_test@f01b1874');
    expect(bar.querySelector('small')?.textContent).toContain('权限审计锁定');
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    try {
      await act(async () => {
        bar.querySelector<HTMLButtonElement>('button:last-child')!.click();
        await Promise.resolve();
      });
      expect(copy).toHaveBeenCalledWith(ref);
    } finally {
      copy.mockRestore();
    }
    expect(container.querySelectorAll('.wd-links button')).toHaveLength(4);
    expect(container.querySelectorAll('.wd-links button:disabled')).toHaveLength(3);
    expect(container.querySelectorAll('.wd-group button')).toHaveLength(3);
    expect(Array.from(container.querySelectorAll('.wd-config dd'), (item) => item.textContent)).toEqual([
      work.repository,
      '小改动 v1.0',
      '功能迭代',
      '本机个人订阅',
      '0 次',
    ]);
  } finally {
    unmount();
  }
  const side = renderElement(<PlanSide flow={context.controlFlow!} />);
  try {
    expect(side.container.querySelectorAll('.wd-no-checks .wi-line')).toHaveLength(5);
    expect(side.container.textContent).not.toContain('5 / 5 通过');
    expect(side.container.textContent).toContain('站内发起工作');
    expect(Array.from(side.container.querySelectorAll('.wd-history b'), (item) => item.textContent)).toEqual([
      'v2',
      'v1',
    ]);
  } finally {
    side.unmount();
  }
});

it('uses the authorized source link and shell toast when switching between detail and quick preview', async () => {
  const notify = vi.fn();
  const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  const work = {
    ...buildState().works[0]!,
    externalTicketKey: null,
    externalTicketLabel: null,
    externalUrl: 'https://github.com/org/repo/issues/214',
  };
  const load = vi.fn((id: string) => Promise.resolve({ id, steps: [], layers: [], runs: [] }));
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      notify={notify}
      close={() => {}}
      loadContext={load}
      todos={undefined}
      decision={undefined}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const ticket = container.querySelector('.wi-title .wl-badge + .wi-ticket');
    expect(ticket?.getAttribute('href')).toBe(work.externalUrl);
    expect(ticket?.textContent).toBe('org/repo#214');
    const copy = async () =>
      act(async () => {
        container.querySelector<HTMLButtonElement>('.wi-heading .wi-copy')!.click();
        await Promise.resolve();
      });
    await copy();
    expect(clipboard).toHaveBeenCalledWith(work.key);
    expect(notify).toHaveBeenCalledWith('已复制工作编号', 'success');
    expect(container.querySelector('.wi-heading .wi-copy [role=status]')).toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('.wi-heading .wi-preview')!.click());
    expect(container.querySelector('.wi-heading[data-full=false]')).toBeTruthy();
    clipboard.mockRejectedValueOnce(new Error('blocked'));
    await copy();
    expect(notify).toHaveBeenCalledWith('请手动复制工作编号', 'error');
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    clipboard.mockRestore();
    unmount();
  }
});

it.each(['light', 'dark'] as const)(
  'keeps the full work shell, activity search, checks and preview connected in %s mode',
  async (theme) => {
    const work = {
      ...buildState().works[0]!,
      activeDurationMs: 0,
      status: 'pending_review' as const,
      callMode: 'team_api' as const,
      specPrs: [],
      externalTicketKey: 'PAY-42',
      externalTicketProvider: 'jira',
      externalUrl: 'javascript:alert(1)',
    };
    const updatedAt = '2026-12-24T12:40:07Z';
    const syncPr = vi.fn(() => Promise.resolve({ reviewPrs: [] }));
    const context: InspectorContext = {
      id: work.id,
      steps: [],
      goal: '需求内容',
      planVersion: 2,
      canObserve: false,
      layers: [{ id: 'req', layer: 'requirements', version: 2, status: 'in_review', prUrl: null }],
      runs: [
        {
          id: 'r1',
          executionCode: 'EXE-42-1',
          status: 'failed',
          attemptNumber: 1,
          updatedAt,
          activeElapsedMs: 23000,
          traceId: 'private-trace',
          branchName: 'dev',
          tokens: 23800,
          costCents: 999,
        },
      ],
      conversations: [
        {
          id: 'qa1',
          runId: 'r1',
          createdAt: updatedAt,
          resolvedAt: updatedAt,
          question: '采用哪个渠道？',
          answer: '按渠道计数',
        },
      ],
      auditEvents: [{ id: 'e1', action: 'github.sync', createdAt: updatedAt }],
      prChain: [
        {
          order: 1,
          kind: 'code',
          layerLabel: '代码',
          prUrl: 'https://example.org/pull/5',
          prNumber: 5,
          title: '修订',
          status: 'open',
          reviewers: [],
          ciSummary: { passed: 1, total: 2, failed: 1 },
        },
      ],
      syncPr,
      evidenceRunId: 'r1',
      deliverySummary: {
        commitSha: 'abcdef1234567890',
        branchName: 'dev',
        changedFiles: ['src/example.ts'],
        diffStat: '1 file changed, 5 insertions(+), 2 deletions(-)',
        scopePassed: true,
        accepted: false,
      },
      executionChecks: {
        executionCode: 'EXE-42-1',
        total: 2,
        passed: 1,
        failed: 1,
        items: [
          { name: 'unit-test', kind: 'ci', status: 'failed', summary: '失败' },
          { name: 'typecheck', kind: 'ci', status: 'passed', summary: '通过' },
        ],
      },
    };
    const load = vi.fn(() => Promise.resolve(context));
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme={theme}>
        <main>
          <WorkInspector work={work} loadContext={load} close={() => {}} todos={undefined} decision={undefined} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      const panel = container.querySelector<HTMLElement>('[role=dialog]')!;
      const click = (selector: string) => act(() => panel.querySelector<HTMLElement>(selector)!.click());
      const tab = (index: number) => click('[role=tab]:nth-child(' + index + ')');
      const check = async () => {
        expect(panel.textContent).not.toMatch(/private-trace|¥9\.99|23\.8K/);
        expect(panel.querySelector('a[href^="javascript:"]')).toBeNull();
        expect(
          (await axe.run(panel)).violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => v.id),
        ).toEqual([]);
      };
      expect(panel.querySelectorAll('.wi-heading dl dt')).toHaveLength(7);
      expect(panel.querySelector('.wi-heading dl')?.textContent).toContain('23 秒');
      expect(panel.querySelector('.wi-heading dl')?.textContent).toContain('Jira');
      expect(panel.querySelector('.wi-goal')?.textContent).toBe('需求内容');
      expect(panel.querySelector('.wi-section button.wi-right')?.textContent).toBe('查看规格变更 Diff');
      expect(panel.querySelector('.wd-qa')?.textContent).toContain('按渠道计数');
      expect(panel.querySelector('.wd-banner')?.textContent).toContain('CI 检查失败');
      expect(panel.querySelector('.wd-actions .wi-shrink')).toBeTruthy();
      expect(panel.querySelector('.wi-heading .wi-preview')?.textContent).toBe('快捷预览');
      click('.wd-links button');
      expect(document.activeElement).toBe(panel.querySelector('.wi-layer > summary'));
      await check();
      click('.wi-shrink');
      expect(panel.querySelector('.wd-crumb')).toBeTruthy();
      expect(panel.querySelector('.wi-foot')).toBeNull();
      tab(2);
      expect(panel.querySelector('[aria-selected=true]')?.textContent).toContain('v2');
      tab(4);
      expect(panel.querySelector('.wd-pr')?.textContent).toContain('#5');
      click('.wd-checks input');
      expect(panel.querySelector('.wd-checks')?.textContent).toContain('unit-test');
      expect(panel.querySelector('.wd-checks')?.textContent).not.toContain('typecheck');
      expect(syncPr).not.toHaveBeenCalled();
      await check();
      tab(5);
      expect(panel.querySelector('.wi-progress')).toBeTruthy();
      expect(panel.querySelectorAll('.wd-events article')).toHaveLength(4);
      expect(panel.querySelector('.wd-trace')).toBeNull();
      click('.wd-filter button:nth-child(4)');
      expect(panel.querySelectorAll('.wd-events article')).toHaveLength(1);
      expect(panel.querySelector('.wd-events b')?.textContent).toBe('GitHub');
      click('.wd-filter button:first-child');
      const input = panel.querySelector<HTMLInputElement>('.wd-filter input')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', 'EXE-42', input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(panel.querySelectorAll('.wd-events article')).toHaveLength(1);
      await check();
      click('.wd-link');
      expect(panel.querySelector('.wr-heading h2')?.textContent).toBe('EXE-42-1');
      expect(panel.querySelector('[aria-selected=true]')?.textContent).toContain('执行');
      expect(panel.querySelector('.wr-usage')).toBeNull();
      expect(
        Array.from(panel.querySelectorAll('.wr-body .wi-side > *'), (card) => card.querySelector('h3')?.textContent),
      ).toEqual(['模型与用量', '运行环境', '提交与改动文件']);
      expect(panel.querySelector('.wr-changes')?.textContent).toContain('abcdef1');
      expect(panel.querySelector('.wr-changes')?.textContent).toContain('+5 / -2');
      expect(panel.querySelector('.wr-changes')?.textContent).toContain('src/example.ts');
      expect(panel.querySelector('.wr-body .wi-progress, .wr-body .wd-checks')).toBeNull();
      click('.wi-shrink');
      click('.wr-heading .wr-crumb');
      expect(panel.querySelector('.wi-run-table')?.textContent).toContain('阶段角色');
      expect(panel.querySelector('.wi-open-terminal')?.textContent).toBe('打开终端');
      await check();
      click('.wi-foot .wi-right');
      expect(panel.querySelector('[data-testid=work-list-right-preview]')).toBeTruthy();
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
    }
  },
  30000,
);

it('renders the actual draft with scoped references, planned executors and deferred validation', async () => {
  const work = buildState().works[0]!;
  const context: InspectorContext = {
    id: work.id,
    steps: [],
    runs: [],
    specDirectory: 'fasrun/changes/SF-14-draft',
    layers: ['requirements', 'design', 'tasks'].map((layer) => ({
      layer,
      id: layer,
      version: 1,
      prUrl: null,
      status: 'in_review',
      content: '正文 ' + layer + ' <script>unsafe</script>',
    })),
    referencedContext: {
      referencedGuidelines: ['安全规范'],
      referencedSpecs: ['R-web-001'],
      fasfileConstraints: ['Spec-First'],
    },
    controlFlow: {
      versionNumber: 1,
      source: 'workflow',
      createdAt: '2026-12-23',
      changeReason: '',
      cacheSummary: '',
      history: [],
      steps: [],
      validation: { ok: true, phase: 'front', checks: [] },
      processTemplate: {
        name: '一键发起',
        version: 1,
        teamName: null,
        stepExecutors: { code_execute: { executor: 'codex' }, spec_draft: { executor: 'agy' } },
      },
    },
  };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      startFull={false}
      loadContext={() => Promise.resolve(context)}
      todos={undefined}
      decision={undefined}
      close={() => {}}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.wi-workflow')?.textContent).toContain('规格 AGY → 编码 Codex');
    act(() => container.querySelector<HTMLElement>('.wi-expand')!.click());
    for (const text of [
      '正文 requirements',
      '正文 design',
      '正文 tasks',
      '安全规范',
      'R-web-001',
      'Spec-First',
      context.specDirectory!,
    ])
      expect(container.textContent).toContain(text);
    expect(container.querySelector('script')).toBeNull();
    act(() => container.querySelector<HTMLElement>('[role=tab]:nth-child(2)')!.click());
    expect(container.textContent).toContain('进入执行阶段前将运行五项确定性校验');
    expect(container.querySelector('.wd-no-checks .wi-line')).toBeNull();
  } finally {
    unmount();
  }
});

it('offers return without E2E evidence and sends a repair override only when expanded', async () => {
  const repairPr = vi.fn(async () => {}),
    returnForRepair = vi.fn(async () => {});
  const context: InspectorContext = {
    id: 'work',
    steps: [],
    layers: [],
    runs: [],
    repairPr,
    canReturn: true,
    returnForRepair,
    prChain: [
      {
        kind: 'code',
        order: 1,
        layerLabel: '代码',
        prNumber: 1,
        prUrl: '',
        title: '新增校验',
        status: 'changes_requested',
        reviewers: [],
      },
    ],
  };
  const { container, unmount } = renderElement(<ReviewList context={context} layers={[]} work={{ reviewPrs: [] }} />);
  const click = async (text: string) =>
    act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent === text)!
        .click();
      await Promise.resolve();
    });
  try {
    const reason = container.querySelector('textarea')!;
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, 'value', '请补充单测', reason);
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('打回');
    expect(returnForRepair).toHaveBeenCalledWith('请补充单测');
    await click('原分支续修');
    expect(repairPr).toHaveBeenCalledWith();
    await click('续修执行器/模型覆盖');
    const model = container.querySelector<HTMLInputElement>('[aria-label="续修模型 ID"]')!;
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', 'team-model', model);
      model.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('原分支续修');
    expect(repairPr).toHaveBeenLastCalledWith({ executor: 'auto', modelPolicy: 'explicit', modelId: 'team-model' });
  } finally {
    unmount();
  }
});

it('shows the merge queue label and withholds mutating actions while queued', () => {
  const context: InspectorContext = {
    id: 'queued',
    steps: [],
    layers: [],
    runs: [],
    repairPr: vi.fn(),
    reviewPr: vi.fn(),
    prChain: [
      {
        kind: 'code',
        order: 1,
        layerLabel: '代码',
        prNumber: 12,
        prUrl: '',
        title: '说明',
        status: 'merge_queued',
        reviewers: [],
      },
    ],
  };
  const { container, unmount } = renderElement(<ReviewList context={context} layers={[]} work={{ reviewPrs: [] }} />);
  try {
    expect(container.querySelector('[data-state="merge_queued"]')?.textContent).toBe('合并队列中');
    expect(container.textContent).not.toContain('原分支续修');
    expect(container.textContent).not.toContain('触发独立评审');
  } finally {
    unmount();
  }
});

it.each(['approved', 'auto_released'] as const)(
  'repairs an open %s PR using reported node models and can re-run review',
  async (status) => {
    const repairPr = vi.fn(async () => {}),
      reviewPr = vi.fn(async () => {});
    const context: InspectorContext = {
      id: 'green',
      steps: [],
      layers: [],
      runs: [],
      repairPr,
      reviewPr,
      loadRepairNodes: () =>
        Promise.resolve([
          {
            id: 'node',
            name: 'test',
            owned: true,
            online: true,
            teamApi: true,
            personal: false,
            capacity: 1,
            active: 0,
            executors: [
              { executorKey: 'codex', personalSubscriptionLoggedIn: false, models: [{ id: 'gpt-reported' }] },
            ],
          },
        ]),
      prChain: [
        {
          kind: 'code',
          order: 1,
          layerLabel: '代码',
          prNumber: 12,
          prUrl: '',
          title: '说明',
          status,
          ciSummary: { passed: 3, total: 3, failed: 0 },
          reviewers: [],
        },
      ],
    };
    const { container, unmount } = renderElement(<ReviewList context={context} layers={[]} work={{ reviewPrs: [] }} />);
    const click = async (label: string) =>
      act(async () => {
        Array.from(container.querySelectorAll('button'))
          .find((b) => b.textContent === label)!
          .click();
        await Promise.resolve();
      });
    try {
      await click('续修执行器/模型覆盖');
      const select = container.querySelector<HTMLSelectElement>('[aria-label="节点上报模型"]')!;
      expect(select.textContent).toContain('gpt-reported');
      act(() => {
        select.value = 'gpt-reported';
        select.dispatchEvent(new Event('change', { bubbles: true }));
        const reason = container.querySelector<HTMLInputElement>('[aria-label="续修说明"]')!;
        Reflect.set(HTMLInputElement.prototype, 'value', '请完善文档', reason);
        reason.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click('原分支续修');
      expect(repairPr).toHaveBeenCalledWith(
        { executor: 'codex', modelPolicy: 'explicit', modelId: 'gpt-reported' },
        '请完善文档',
      );
      await click('触发独立评审');
      expect(reviewPr).toHaveBeenCalledOnce();
    } finally {
      unmount();
    }
  },
);

it('supports j/k and arrow navigation only while in quick preview', async () => {
  const state = buildState();
  const { container, unmount } = renderElement(
    <WorkListPage
      state={state}
      actions={buildActions()}
      loadContext={(id) => Promise.resolve({ id, steps: [], layers: [], runs: [] })}
    />,
  );
  const key = async (key: string) =>
    act(async () => {
      container
        .querySelector('[role=dialog]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
  const current = () => container.querySelector('.wi-top code')?.textContent;
  try {
    await act(async () => {
      container.querySelector<HTMLElement>('.wl-title')!.click();
      await Promise.resolve();
    });
    const first = current();
    expect(first).toBeTruthy();
    for (const [forward, back] of [
      ['j', 'k'],
      ['ArrowDown', 'ArrowUp'],
    ] as const) {
      await key(forward);
      expect(current()).not.toBe(first);
      await key(back);
      expect(current()).toBe(first);
    }
    act(() => container.querySelector<HTMLElement>('.wi-expand')!.click());
    await key('j');
    expect(current()).toBe(first);
  } finally {
    unmount();
  }
});

it('ticks cumulative time and opens only the requested historical delivery without log access', async () => {
  vi.useFakeTimers();
  const now = new Date('2026-12-25T05:00:00Z');
  vi.setSystemTime(now);
  const work = { ...buildState().works[0]!, phase: 'execution', status: 'executing' as const, activeDurationMs: 0 };
  const base = { updatedAt: now.toISOString(), branchName: 'branch', startedAt: now.toISOString() };
  const context: InspectorContext = {
    id: work.id,
    layers: [],
    steps: [],
    canObserve: false,
    evidenceRunId: 'new',
    deliverySummary: {
      branchName: 'branch',
      commitSha: 'bbbbbbb',
      scopePassed: true,
      accepted: true,
      diffStat: '',
      changedFiles: ['new.ts'],
    },
    runs: [
      { ...base, id: 'new', status: 'running', attemptNumber: 2, activeElapsedMs: 4000 },
      {
        ...base,
        id: 'old',
        status: 'completed',
        attemptNumber: 1,
        activeElapsedMs: 10000,
        sandboxMode: 'macOS Seatbelt',
        delivery: { commitSha: 'aaaaaaa', changedFiles: ['old.ts'], diffStat: '1 insertion(+)' },
      },
    ],
  };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      initialRunId="old"
      todos={undefined}
      decision={undefined}
      close={() => {}}
      loadContext={() => Promise.resolve(context)}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.wr-changes')?.textContent).toContain('old.ts');
    expect(container.querySelector('.wr-changes')?.textContent).not.toContain('new.ts');
    expect(container.textContent).toContain('macOS Seatbelt');
    expect(container.textContent).toContain('当前无权查看执行日志');
    const clock = () => container.querySelector('.wi-heading .wr-clock')?.textContent;
    expect(clock()).toContain('14 秒');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(clock()).toContain('15 秒');
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

describe('work list filters and actions', () => {
  it('restores filters, searches with slash and keeps the shell command shortcut free', () => {
    const old = location.href;
    history.replaceState(
      null,
      '',
      '/works?scope=all&tab=executing&q=ship&repo=team%2Forders&source=Jira&level=L2&mode=team_api&sort=recent&view=flat&initiator=author',
    );
    const state = buildState();
    const first = {
      ...state.works[0]!,
      title: 'ship',
      triggerMemberId: 'author',
      status: 'executing' as const,
      repository: 'team/orders',
      sourceChannel: 'Jira',
      autonomyLevel: 'L2' as const,
      callMode: 'team_api' as const,
    };
    const { container, unmount } = renderElement(
      <WorkListPage
        memberId="someone"
        state={{ ...state, executions: [], works: [first, { ...first, id: 'excluded', sourceChannel: '飞书' }] }}
        actions={buildActions()}
        shellShortcuts
        syncListUrl
      />,
    );
    try {
      expect(container.querySelectorAll('.wl-title')).toHaveLength(1);
      expect(container.querySelector('.wl-pick')).toBeNull();
      expect(container.querySelector('.wl-search kbd.kbd-cap')?.textContent).toBe('/');
      expect(container.querySelector('.wl-views .wl-export-trigger')).toBeTruthy();
      expect(container.querySelector('.wl-controls .wl-total')?.textContent).toBe('共 1 项');
      expect(container.querySelector('.wl-controls .wl-sort button')?.textContent).toBe('最近更新');
      expect(container.querySelector('.wl-controls .wl-create button')).toBeNull();
      const search = container.querySelector<HTMLInputElement>('.wl-search input')!;
      expect(search.value).toBe('ship');
      const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, cancelable: true });
      document.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
      });
      expect(document.activeElement).toBe(search);
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '新需求', search);
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const params = new URLSearchParams(location.search);
      expect(params.get('q')).toBe('新需求');
      expect(params.get('repo')).toBe(first.repository);
      expect(params.get('source')).toBe('Jira');
      expect(params.get('tab')).toBe('executing');
      expect(params.get('initiator')).toBe('author');
      act(() => container.querySelector<HTMLButtonElement>('.wl-scope button')!.click());
      const mine = new URLSearchParams(location.search);
      expect(mine.has('scope')).toBe(false);
      expect(mine.has('initiator')).toBe(false);
      expect(mine.get('sort')).toBe('recent');
      act(() => container.querySelectorAll<HTMLButtonElement>('.wl-scope button')[1]!.click());
      expect(new URLSearchParams(location.search).has('initiator')).toBe(false);
    } finally {
      unmount();
      history.replaceState(null, '', old);
    }
  });
  it('removes redundant defaults and stale initiators without deleting unrelated URL state', () => {
    const old = location.href;
    for (const [start, end] of [
      ['/works', '/works'],
      ['/works?scope=mine&tab=all&sort=default&view=grouped&initiator=other&extra=1', '/works?extra=1'],
    ] as const) {
      history.replaceState(null, '', start);
      const { unmount } = renderElement(
        <WorkListPage syncListUrl memberId="me" state={buildState()} actions={buildActions()} />,
      );
      try {
        expect(location.pathname + location.search).toBe(end);
      } finally {
        unmount();
        history.replaceState(null, '', old);
      }
    }
  });
  it('exports only filtered list fields and neutralizes spreadsheet formulas and secrets', async () => {
    const state = buildState();
    const first = {
      ...state.works[0]!,
      title: '\t =CMD("x") token=topsecret',
      callMode: 'personal_subscription' as const,
      costCents: 123456,
      authorizationRecordId: 'private-auth',
      summary: 'sensitive body',
      status: 'executing' as const,
    };
    const { container, unmount } = renderElement(
      <WorkListPage
        state={{
          ...state,
          executions: [],
          works: [first, { ...first, id: 'second', status: 'completed', title: 'excluded' }],
        }}
        actions={buildActions()}
        canViewCost
      />,
    );
    const blobs: Blob[] = [];
    const urls = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:works';
    });
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const click = (sel: string) => act(() => container.querySelector<HTMLElement>(sel)!.click());
    try {
      click('[data-testid=work-filter-executing]');
      for (const format of ['csv', 'json', 'md']) {
        click('.wl-export-trigger');
        click('.wl-export input[value="' + format + '"]');
        click('.wl-export footer .wl-new');
      }
      expect(download).toHaveBeenCalledTimes(3);
      const [csv, json, md] = await Promise.all(blobs.map((blob) => blob.text()));
      expect([...new Uint8Array(await blobs[0]!.arrayBuffer()).slice(0, 3)]).toEqual([239, 187, 191]);
      expect(csv).toContain('"\'=CMD(""x"")');
      expect(JSON.parse(json!)).toMatchObject([{ 调用方式: '个人订阅', 成本: '—' }]);
      expect(md).toContain('## 执行中');
      expect([csv, json, md].join('')).not.toMatch(
        /excluded|topsecret|123456|1234\.56|private-auth|sensitive body|[¥￥$]/,
      );
    } finally {
      download.mockRestore();
      urls.mockRestore();
      unmount();
    }
  });
  it('limits batch actions to eligible rows, reports partial failure and copies work keys', async () => {
    const state = buildState();
    const work = {
      ...state.works[0]!,
      status: 'executing' as const,
      lastExecutionFailed: false,
      latestRun: { status: 'running', attemptNumber: 1 },
      sourceBadge: '定时规则',
    };
    const retry = { ...work, id: 'retry', key: 'WRK-RETRY', status: 'needs_human' as const, lastExecutionFailed: true };
    const intervene = vi.fn((id: string) => (id === 'bad' ? Promise.reject(Error('failed')) : Promise.resolve()));
    const notify = vi.fn(),
      refresh = vi.fn();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { container, unmount } = renderElement(
      <WorkListPage
        notify={notify}
        intervene={intervene}
        onRefresh={refresh}
        state={{
          ...state,
          works: [
            work,
            retry,
            { ...work, id: 'bad', key: 'WRK-BAD' },
            { ...retry, id: 'archived', key: 'WRK-CLOSED', status: 'cancelled' },
          ],
        }}
        actions={buildActions()}
      />,
    );
    const click = (sel: string) => act(() => container.querySelector<HTMLElement>(sel)!.click());
    const press = async (label: string) =>
      act(async () => {
        Array.from(container.querySelectorAll('button'))
          .find((b) => b.textContent === label)!
          .click();
        await Promise.resolve();
      });
    try {
      expect(container.querySelector('.wl-source')?.textContent).toBe('定时规则');
      click('tbody input');
      click('.wl-batch input');
      await press('批量暂停');
      expect(intervene).not.toHaveBeenCalled();
      expect(container.textContent).toContain('暂停将停止当前执行，恢复时会重新派工');
      await press('取消');
      expect(intervene).not.toHaveBeenCalled();
      await press('批量暂停');
      await press('确认暂停');
      expect(intervene).toHaveBeenCalledTimes(2);
      expect(intervene).toHaveBeenCalledWith(work.id, 'pause');
      expect(notify).toHaveBeenCalledWith('暂停成功 1 项，跳过 2 项，失败 1 项', 'error');
      expect(refresh).toHaveBeenCalledTimes(1);
      click('tbody input');
      click('.wl-batch input');
      await press('批量重试');
      expect(intervene).toHaveBeenCalledTimes(3);
      expect(intervene).toHaveBeenCalledWith('retry', 'retry');
      click('[data-testid=work-row-WRK-RETRY] .wl-dots');
      expect(container.querySelector('.wl-pop')?.textContent).toContain('重试');
      await press('复制工作编号');
      expect(copy).toHaveBeenCalledWith(retry.key);
      click('[data-testid=work-row-WRK-BAD] .wl-dots');
      await press('暂停');
      expect(intervene).toHaveBeenCalledTimes(3);
      await press('取消');
      click('[data-testid=work-row-' + work.key + '] .wl-dots');
      await press('暂停');
      expect(intervene).toHaveBeenCalledTimes(3);
      await press('确认暂停');
      expect(notify).toHaveBeenCalledWith('已暂停 ' + work.key, 'success');
    } finally {
      copy.mockRestore();
      unmount();
    }
  });
  it('resumes paused work and retries human intervention without a failed run', async () => {
    const state = buildState();
    const work = { ...state.works[0]!, lastExecutionFailed: false };
    const intervene = vi.fn(async () => {});
    const notify = vi.fn();
    const { container, unmount } = renderElement(
      <WorkListPage
        notify={notify}
        intervene={intervene}
        state={{
          ...state,
          works: [
            { ...work, id: 'paused', key: 'WRK-1001', status: 'paused' },
            { ...work, id: 'human', key: 'WRK-1002', status: 'needs_human' },
          ],
        }}
        actions={buildActions()}
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click());
    try {
      for (const [key, label, id, action] of [
        ['WRK-1001', '恢复', 'paused', 'resume'],
        ['WRK-1002', '重试', 'human', 'retry'],
      ]) {
        click('[data-testid=work-row-' + key + '] .wl-dots');
        await act(async () => {
          Array.from(container.querySelectorAll('button'))
            .find((b) => b.textContent === label)!
            .click();
          await Promise.resolve();
        });
        expect(intervene).toHaveBeenLastCalledWith(id, action);
        expect(notify).toHaveBeenLastCalledWith('已' + label + ' ' + key, 'success');
      }
      click('[data-testid=work-row-WRK-1001] input');
      await act(async () => {
        Array.from(container.querySelectorAll('button'))
          .find((b) => b.textContent === '批量恢复')!
          .click();
        await Promise.resolve();
      });
      expect(intervene).toHaveBeenLastCalledWith('paused', 'resume');
      expect(notify).toHaveBeenLastCalledWith('恢复成功 1 项，跳过 0 项，失败 0 项', 'success');
    } finally {
      unmount();
    }
  });
});

it.each([
  ['front', 'spec_review', 3],
  ['execution', 'merge_approval', 7],
] as const)('renders queued %s approval after the todo closes', async (phase, gateKind, stage) => {
  const at = '2026-12-28T09:15:00Z';
  const { container, unmount } = renderElement(
    <WorkInspector
      work={{
        ...buildState().works[0]!,
        triggerMemberName: '—',
        phase,
        status: 'waiting_input',
        lastExecutionFailed: false,
      }}
      startFull={false}
      close={() => {}}
      todos={undefined}
      decision={undefined}
      loadContext={(id) =>
        Promise.resolve({
          id,
          progress: { gateKind, mergeQueued: true, mergeQueuePosition: 2 },
          steps: [
            {
              stepId: 'approval',
              catalogKey: 'gate.' + gateKind,
              stepKind: 'human_gate',
              status: 'waiting_gate',
              updatedAt: at,
            },
          ],
          layers: [{ id: 'spec', prUrl: null, layer: 'tasks' as const, version: 1, status: 'in_review' as const }],
          runs: [],
          auditEvents: [
            'orchestration.pr.merge_queued',
            'orchestration.pr.review_requested',
            'entry.digest_failed',
            'connect.model_gateway.revoke_failed',
          ].map((action) => ({ id: action, action, createdAt: at })),
        })
      }
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.wl-badge')?.textContent).toContain('合并队列中');
    const current = container.querySelector('.wi-progress li:nth-child(' + stage + ')');
    expect(current?.getAttribute('data-state')).toBe('running');
    expect(current?.textContent).toContain('合并队列中 · 队列第 2 位');
    if (gateKind === 'spec_review') expect(container.textContent).not.toContain('待决定');
    expect(container.textContent).not.toMatch(/等待处理|等待输入|— · 触发人/);
    act(() => container.querySelector<HTMLButtonElement>('.wi-progress li:first-child button')!.click());
    expect(container.textContent).toContain('已加入合并队列');
    const events = container.querySelector('.wd-events')?.textContent;
    expect(events).toContain('合并队列中');
    expect(events).not.toContain('waiting_gate');
    expect(events).toContain('触发独立评审');
    expect(events).toContain('待办摘要投递失败');
    expect(events).toContain('回收模型网关凭据失败');
  } finally {
    unmount();
  }
});

it('uses recorded review time rather than step creation or a later metadata update', async () => {
  const { container, unmount } = renderElement(
    <WorkInspector
      work={{ ...buildState().works[0]!, phase: 'execution', status: 'completed' }}
      startFull={false}
      close={() => {}}
      todos={undefined}
      decision={undefined}
      loadContext={(id) =>
        Promise.resolve({
          id,
          steps: [
            {
              stepId: 'ai_review',
              catalogKey: 'review.ai_review',
              status: 'completed',
              createdAt: '2026-12-28T03:00:00Z',
              startedAt: '2026-12-28T04:00:00Z',
              finishedAt: '2026-12-28T04:00:17Z',
              updatedAt: '2026-12-28T10:00:00Z',
            },
          ],
          layers: [],
          runs: [],
          intakeMs: 0,
        })
      }
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.wi-progress li:nth-child(6) small')?.textContent).toContain('17 秒');
    expect(container.querySelector('.wi-progress li:first-child small')?.textContent).toContain('0 秒');
  } finally {
    unmount();
  }
});

it('links merged task PRs and only lets pending tasks continue or split', () => {
  const layers = [
    {
      id: 'tasks',
      layer: 'tasks',
      version: 2,
      status: 'approved',
      prUrl: null,
      content: '- [x] T001 校验\n- [ ] T002 发布',
    },
  ];
  const continueTask = vi.fn(),
    splitTask = vi.fn();
  const context: InspectorContext = {
    id: 'work',
    steps: [],
    runs: [],
    layers,
    specDirectory: 'fasrun/changes/SF-12-test',
    taskContinuation: { taskId: 'T002', summary: '下一待办任务 T002' },
    continueTask,
    splitTask,
    prChain: [
      {
        kind: 'code',
        taskId: 'T001',
        layerLabel: '代码',
        prNumber: 220,
        prUrl: 'https://github.com/a/b/pull/220',
        order: 1,
        title: '交付',
        status: 'merged',
        reviewers: [],
      },
    ],
  };
  const { container, unmount } = renderElement(
    <SpecContent context={context} layers={layers}>
      {null}
    </SpecContent>,
  );
  try {
    expect(container.textContent).toContain('已完成 1 / 2 项');
    expect(container.querySelector('a[href$="/pull/220"]')?.textContent).toBe('PR #220');
    expect(container.querySelector('a[href$="/pull/220"] svg[aria-hidden="true"]')).toBeTruthy();
    const actions = container.querySelectorAll<HTMLButtonElement>('.wd-task-actions button');
    expect([...actions].map((b) => b.textContent)).toEqual(['继续执行', '拆为子工作']);
    act(() => actions.forEach((b) => b.click()));
    expect(continueTask).toHaveBeenCalledWith('T002');
    expect(splitTask).toHaveBeenCalledWith('T002', '发布');
  } finally {
    unmount();
  }
});

it('includes pending tasks in action needed with warning styles even without an assigned todo', () => {
  const state = buildState();
  const work = { ...state.works[0]!, id: 'waiting-task', key: 'WRK-1007', status: 'task_pending' as const };
  const { container, unmount } = renderElement(
    <WorkListPage state={{ ...state, works: [work] }} actions={buildActions()} />,
  );
  try {
    const button = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.startsWith('待我处理'));
    act(() => button!.click());
    expect(container.querySelector('[data-testid=work-row-WRK-1007]')?.textContent).toContain('任务待续');
    expect(container.querySelector('style')).toBeNull();
    const css = readFileSync(import.meta.dirname + '/WorkList.module.css', 'utf8').replace(/["']/g, '');
    expect(css).toContain('[data-state=task_pending]');
    expect(css).toContain('[data-fasrun-status=task_pending]');
  } finally {
    unmount();
  }
});

it('renders the archive result even for a legacy task layer without checkboxes', () => {
  const layers = [{ id: 'tasks', layer: 'tasks', version: 1, status: 'approved', prUrl: null, content: '旧任务' }];
  const { container, unmount } = renderElement(
    <SpecContent
      context={{ id: 'work', runs: [], steps: [], layers, archiveSummary: '归档 PR #300 待合入' }}
      layers={layers}
    >
      {null}
    </SpecContent>,
  );
  try {
    expect(container.textContent).toContain('归档 PR #300 待合入');
    expect(container.querySelector('progress')).toBeNull();
  } finally {
    unmount();
  }
});
it('shows permission-scoped steering, server receipts and structured plan items', async () => {
  const sentAt = '2026-12-28T00:00:00Z';
  const steer = vi.fn(() => Promise.resolve({ messageId: 'a', sentAt, status: 'sent' as const }));
  const run = { id: 'r', branchName: 'test', updatedAt: sentAt, attemptNumber: 1, status: 'running', canSteer: true };
  const { container, unmount } = renderElement(<RunInstructions run={run} steer={steer} />);
  try {
    const input = container.querySelector('input')!;
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', '补充单测', input);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container.querySelector('button')!.click();
      await Promise.resolve();
    });
    expect(steer).toHaveBeenCalledWith('r', '补充单测');
    expect(container.textContent).toContain('已发送');
  } finally {
    unmount();
  }
  const view = renderElement(
    <>
      <RunProgress
        progress={{
          planItems: [
            { text: '构建', status: 'completed' },
            { text: '补测', status: 'in_progress' },
          ],
          currentStep: '补测',
          activeTool: 'Bash',
        }}
      />
      <RunInstructions
        steer={steer}
        run={{
          ...run,
          canSteer: false,
          instructions: (['delivered', 'acknowledged', 'applied', 'deferred'] as const).map((status) => ({
            status,
            messageId: status,
            sentAt,
            text: '验证',
          })),
        }}
      />
    </>,
  );
  try {
    expect(view.container.querySelector('input')).toBeNull();
    for (const label of ['已送达节点', '执行器已接收', '已响应', '下一轮生效', '1 / 2', '补测', 'Bash'])
      expect(view.container.textContent).toContain(label);
  } finally {
    view.unmount();
  }
});

it.each([
  [null, undefined],
  ['REVIEW_REQUIRED', undefined],
  ['APPROVED', undefined],
  ['REVIEW_REQUIRED', true],
  ['REVIEW_REQUIRED', false],
] as const)('shows GitHub merge conditions before approval (%s, authorized %s)', async (reviewDecision, authorized) => {
  const start = vi.fn(async () => {});
  const submit = vi.fn();
  const required = reviewDecision === 'REVIEW_REQUIRED';
  const pr = {
    reviewDecision,
    gateBlocker: required ? '该仓库开启了 GitHub 分支保护' : null,
    id: 'pr',
    order: 1,
    repository: 'example/demo',
    prNumber: 15,
    title: '交付',
    prUrl: 'https://github.com/example/demo/pull/15',
    status: 'pending_review' as const,
    triggerMemberName: 'A',
    independentReviewers: reviewDecision === 'APPROVED' ? ['B'] : [],
    mergeApprover: 'B',
    riskScore: 1,
    riskLevel: 'low' as const,
    riskSignals: [],
    ready: !required,
    executionScopeCheck: { passed: true, changedFilesCount: 1, outOfScopeFilesCount: 0, summary: 'scope' },
    externalChecks: [{ name: 'unit-test', status: 'passed' as const }],
  };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={{ ...buildState().works[0]!, status: 'pending_merge', phase: 'execution', reviewPrs: [pr] }}
      loadContext={(id) =>
        Promise.resolve({
          id,
          steps: [],
          runs: [],
          layers: [],
          ...(authorized === undefined ? {} : { githubOAuth: { authorized, start } }),
        })
      }
      startFull={false}
      close={() => {}}
      todos={undefined}
      decision={{
        kind: 'merge_approval',
        prompt: '合并确认',
        id: 'gate',
        recommended: 'approve',
        options: [{ id: 'approve', label: '批准合并' }],
        custom: false,
        submit,
      }}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const card = container.querySelector('.wi-question')!;
    expect(card.textContent).toContain('CI 检查 · 已通过');
    expect(card.textContent).toContain('修改请求 · 无');
    expect(card.textContent).toContain(
      'GitHub 评审状态 · ' + (required ? '待独立评审' : reviewDecision ? '已批准' : '仓库未强制'),
    );
    if (authorized !== undefined) {
      const button = card.querySelector('button')!;
      expect(button.textContent).toBe(authorized ? '一键批准并合并' : '授权 GitHub 以站内一键批准');
      expect(card.textContent).toContain('去 GitHub 评审');
      act(() => button.click());
      if (authorized) expect(submit).toHaveBeenCalledWith({ selectedOptionId: 'approve' });
      else expect(start).toHaveBeenCalledOnce();
      return;
    }
    expect(card.querySelector('button')?.disabled).toBe(required);
    if (required) {
      expect(card.textContent).toContain('在 GitHub 批准后将自动合入，无需返回再点');
      expect(card.querySelector('a')?.getAttribute('href')).toBe(pr.prUrl + '/files');
    }
  } finally {
    unmount();
  }
});

describe('工作管理 · 主动发现', () => {
  const record = {
    id: 'obs1',
    title: '修复主干构建',
    orgId: MAIN_ORG,
    teamId: 'team',
    ruleId: 'rule',
    ruleName: '构建失败',
    sourceSystem: 'github',
    externalEventId: 'event',
    repo: 'demo/api',
    predictedProcessTemplateId: null,
    confidence: 'high',
    status: 'pending',
    decidedBy: null,
    decidedAt: null,
    decisionReason: null,
    convertedWorkId: null,
    payload: {},
    createdAt: '2026-12-31T00:00:00Z',
    updatedAt: '2026-12-31T00:00:00Z',
    createdBy: 'bot',
    version: 1,
  } as const;
  const observations = [
    record,
    { ...record, id: 'obs2', title: '已处理的工单', sourceSystem: 'jira', status: 'ignored' as const },
  ];
  it('shows an unnumbered discovery tab, filters by status and source, and handles row and drawer actions', () => {
    const old = location.href;
    history.replaceState(null, '', '/works');
    const onConvertObservation = vi.fn(),
      onIgnoreObservation = vi.fn(),
      onOpenProactiveRules = vi.fn();
    const { container, unmount } = renderElement(
      <WorkListPage
        syncListUrl
        state={buildState()}
        actions={buildActions()}
        proactive={{
          observations,
          canManageProactive: true,
          onConvertObservation,
          onIgnoreObservation,
          onOpenProactiveRules,
        }}
      />,
    );
    try {
      const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
      const tab = container.querySelector<HTMLButtonElement>('[data-testid=work-filter-proactive]')!;
      expect(tab.textContent).toBe('主动发现');
      act(() => tab.click());
      expect(location.search).toContain('tab=proactive');
      expect(container.querySelectorAll('.pw-discovery .wl-table tbody tr')).toHaveLength(1);
      const header = container.querySelector('.pw-discovery .wl-header')!;
      expect(header.querySelector('.wl-tabs [aria-pressed=true]')?.textContent).toBe('观察记录2');
      expect(header.querySelector('.wl-tools button svg')).toBeTruthy();
      expect(header.querySelector('.wl-tools button')?.textContent).toBe('主动规则配置');
      expect(container.querySelector('.pw-discovery footer')?.textContent).toContain('显示 1 项');
      act(() => container.querySelector<HTMLButtonElement>('.pw-stats h2 button')!.click());
      const expand = header.querySelector<HTMLButtonElement>('.wl-tools button:last-child')!;
      expect(expand.getAttribute('aria-label')).toBe('展开近 7 天统计');
      expect(expand.previousElementSibling?.textContent).toBe('主动规则配置');
      act(() => expand.click());
      act(() => button('主动规则配置').click());
      expect(onOpenProactiveRules).toHaveBeenCalledOnce();
      act(() => button('转为工作').click());
      expect(onConvertObservation).toHaveBeenCalledWith('obs1');
      expect(document.querySelector('[role=dialog]')).toBeNull();
      act(() => container.querySelector<HTMLElement>('.wl-observation-table tbody td')!.click());
      expect(document.querySelector('[role=dialog]')?.textContent).toContain(record.title);
      const ignore = [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')].find(
        (b) => b.textContent === '忽略',
      )!;
      act(() => ignore.click());
      expect(onIgnoreObservation).toHaveBeenCalledWith('obs1');
      const choose = (label: string, option: string) => {
        act(() => button(label).click());
        act(() =>
          [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === option)!.click(),
        );
      };
      const filterButton = header.querySelector<HTMLButtonElement>('.wl-options > .wl-btn')!;
      act(() => filterButton.click());
      choose('待研判', '全部');
      act(() => filterButton.click());
      expect(container.querySelectorAll('.pw-discovery .wl-table tbody tr')).toHaveLength(2);
      choose('平铺', '分组');
      expect(location.search).toContain('view=grouped');
      expect([...container.querySelectorAll('.pw-discovery .wl-group-title')].map((el) => el.textContent)).toEqual([
        '待研判',
        '已忽略',
      ]);
      const group = container.querySelector<HTMLButtonElement>('.pw-discovery .wl-group button')!;
      act(() => group.click());
      expect(group.getAttribute('aria-expanded')).toBe('false');
      expect(container.querySelector('#observation-obs1')).toBeNull();
      expect(container.querySelector('#observation-obs2')).toBeTruthy();
      act(() => group.click());
      expect(container.querySelector('#observation-obs1')).toBeTruthy();
      act(() => filterButton.click());
      choose('全部来源', 'Jira');
      act(() => filterButton.click());
      expect(container.querySelectorAll('.pw-discovery .wl-group')).toHaveLength(1);
      expect(container.querySelector('.pw-discovery .wl-group-title')?.textContent).toBe('已忽略');
      choose('分组', '平铺');
      expect(location.search).not.toContain('view=grouped');
      expect(container.querySelector('.pw-discovery .wl-group')).toBeNull();
      expect(container.querySelectorAll('.pw-discovery .wl-table tbody tr')).toHaveLength(1);
      expect(container.querySelector('.pw-discovery .wl-table')?.textContent).toContain('已处理的工单');
    } finally {
      unmount();
      history.replaceState(null, '', old);
    }
  });
  it('filters by team statistics, counting old pending records but excluding automatic conversions from adoption', () => {
    const createdAt = new Date().toISOString();
    const current = { ...record, createdAt };
    const { container, unmount } = renderElement(
      <WorkListPage
        state={buildState()}
        actions={buildActions()}
        destinationQuery="tab=proactive"
        renderWorkTabs={() => null}
        proactive={{
          canManageProactive: false,
          observations: [
            { ...record, createdAt: '2000-01-01T00:00:00Z' },
            { ...current, id: 'manual', status: 'converted', decidedBy: 'user' },
            { ...current, id: 'automatic', status: 'converted', decidedBy: 'system:proactive' },
            { ...current, id: 'ignored', status: 'ignored' },
          ],
        }}
      />,
    );
    try {
      const stats = container.querySelector('.pw-discovery > .pw-stats')!;
      expect(stats.previousElementSibling?.matches('.wl-left')).toBe(true);
      expect(stats.previousElementSibling?.querySelector('.wl-records footer')).toBeTruthy();
      expect(stats.querySelector('h2')?.textContent).toBe('近 7 天统计');
      expect(Array.from(stats.querySelectorAll('thead th'), (el) => el.textContent)).toEqual(['统计项', '数值']);
      const ids = () => Array.from(container.querySelectorAll('.wl-observation-table tbody tr[id]'), (r) => r.id);
      const choose = (name: string) =>
        act(() => stats.querySelector<HTMLButtonElement>('[data-metric=' + name + ']')!.click());
      expect(Array.from(stats.querySelectorAll('tbody tr'), (r) => r.textContent)).toEqual([
        '本来会接3',
        '待研判1',
        '已转为工作2',
        '已忽略1',
        '人工采纳率50%',
      ]);
      choose('hits');
      expect(ids()).toHaveLength(3);
      choose('converted');
      expect(ids()).toEqual(['observation-manual', 'observation-automatic']);
      const toggle = stats.querySelector<HTMLButtonElement>('h2 button')!;
      expect(toggle.querySelector('.pw-stats-toggle svg')?.getAttribute('width')).toBe('15');
      const contents = document.getElementById(toggle.getAttribute('aria-controls')!)!;
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      act(() => toggle.click());
      const expand = container.querySelector<HTMLButtonElement>('.pw-discovery .wl-tools button[aria-expanded=false]')!;
      expect(stats.hasAttribute('hidden')).toBe(true);
      expect(expand.getAttribute('aria-controls')).toBe(contents.id);
      expect(document.activeElement).toBe(expand);
      expect(ids()).toEqual(['observation-manual', 'observation-automatic']);
      act(() => expand.click());
      expect(stats.hasAttribute('hidden')).toBe(false);
      expect(document.activeElement).toBe(stats.querySelector('h2 button'));
      expect(stats.querySelector('[data-metric=converted]')?.getAttribute('aria-pressed')).toBe('true');
      choose('adoption');
      expect(ids()).toEqual(['observation-manual', 'observation-ignored']);
      choose('ignored');
      expect(ids()).toEqual(['observation-ignored']);
      choose('pending');
      expect(ids()).toEqual(['observation-obs1']);
    } finally {
      unmount();
    }
  });
  it('sorts discoveries and searches by observation code, title and repo with the shared toolbar', () => {
    const { container, unmount } = renderElement(
      <WorkListPage
        state={buildState()}
        actions={buildActions()}
        destinationQuery="tab=proactive"
        renderWorkTabs={() => null}
        proactive={{
          canManageProactive: false,
          observations: [
            { ...record, confidence: 'low', observationCode: 'OBS-001' },
            {
              ...record,
              id: 'obs3',
              title: '验证依赖',
              observationCode: 'OBS-003',
              repo: 'APP/WEB',
              createdAt: '2026-12-30T00:00:00Z',
            },
          ],
        }}
      />,
    );
    try {
      const input = container.querySelector<HTMLInputElement>('[data-testid=observation-list-search]')!;
      const ids = () => [...container.querySelectorAll('.wl-observation-table tbody tr[id]')].map((r) => r.id);
      const sort = (label: string) => {
        act(() => container.querySelector<HTMLButtonElement>('.wl-sort button')!.click());
        act(() =>
          [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === label)!.click(),
        );
      };
      expect(ids()[0]).toBe('observation-obs1');
      sort('置信度降序');
      expect(ids()[0]).toBe('observation-obs3');
      sort('最新观察');
      expect(ids()[0]).toBe('observation-obs1');
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
      });
      expect(document.activeElement).toBe(input);
      for (const q of ['obs-003', '验证', 'app/web', 'no-results']) {
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', q, input);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(ids()).toEqual(q === 'no-results' ? [] : ['observation-obs3']);
      }
      act(() => container.querySelector<HTMLButtonElement>('.wl-empty button')!.click());
      expect(input.value).toBe('');
      expect(ids()).toHaveLength(2);
    } finally {
      unmount();
    }
  });
  it('keeps the observation columns and lets viewers reveal previous records from an empty pending list', () => {
    const { container, unmount } = renderElement(
      <WorkListPage
        state={buildState()}
        actions={buildActions()}
        destinationQuery="tab=proactive"
        renderWorkTabs={() => null}
        proactive={{ observations: observations.slice(1), canManageProactive: false }}
      />,
    );
    try {
      const table = container.querySelector('.wl-observation-table')!;
      expect(table.querySelectorAll('thead th')).toHaveLength(6);
      expect(table.querySelectorAll('tbody tr')).toHaveLength(0);
      expect(table.querySelector('.wl-emblem[data-tone=success]')).toBeTruthy();
      expect(table.querySelector('[role=status] h2')?.textContent).toBe('暂无待研判线索');
      const viewAll = table.querySelector<HTMLButtonElement>('.wl-empty-actions button')!;
      expect(viewAll.textContent).toBe('查看全部记录');
      act(() => viewAll.click());
      expect(table.querySelector('.wl-empty')).toBeNull();
      expect(table.querySelector('tbody')?.textContent).toContain('已处理的工单');
      expect(container.querySelector('.wl-records footer')?.textContent).toContain('显示 1 项');
    } finally {
      unmount();
    }
  });
  it('checks the linked observation team before offering its rule settings', () => {
    const governanceForTeam = vi.fn(() => ({}));
    const { container, unmount } = renderElement(
      <WorkListPage
        state={buildState()}
        actions={buildActions()}
        destinationQuery="tab=proactive&observation=obs1"
        governanceForTeam={governanceForTeam}
        proactive={{ observations, canManageProactive: true, onOpenProactiveRules: vi.fn() }}
      />,
    );
    try {
      expect(governanceForTeam).toHaveBeenCalledWith(record.teamId);
      expect(container.textContent).not.toContain('主动规则配置');
    } finally {
      unmount();
    }
  });
  it('exits discovery on normal navigation and reopens the same target after a local tab change', () => {
    const previous = location.href;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host),
      scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    const link = 'tab=proactive&observation=obs2';
    const render = (query: string, revision: number, enabled = true) =>
      act(() =>
        root.render(
          <WorkListPage
            state={buildState()}
            actions={buildActions()}
            syncListUrl
            destinationQuery={query}
            destinationRevision={revision}
            proactive={enabled ? { observations, canManageProactive: false } : undefined}
          />,
        ),
      );
    try {
      history.replaceState(null, '', '/works?' + link);
      render(link, 1);
      expect(host.querySelector('tr[data-target=true]')).toBeTruthy();
      render('tab=executing', 2);
      expect(host.querySelector('[data-testid=work-filter-executing]')?.getAttribute('aria-pressed')).toBe('true');
      expect(location.search).not.toContain('observation');
      render(link, 3);
      act(() => host.querySelector<HTMLButtonElement>('[data-testid=work-filter-all]')!.click());
      expect(host.querySelector('tr[data-target=true]')).toBeNull();
      scroll.mockClear();
      render(link, 4);
      expect(host.querySelector('tr[data-target=true]')?.textContent).toContain('已处理的工单');
      expect(scroll).toHaveBeenCalledWith({ block: 'center' });
      render(link, 5, false);
      expect(location.search).not.toMatch(/proactive|observation/);
    } finally {
      act(() => root.unmount());
      host.remove();
      scroll.mockRestore();
      history.replaceState(null, '', previous);
    }
  });
  it('locates an already decided record and keeps viewers read only', () => {
    const old = location.href;
    history.replaceState(null, '', '/works?tab=proactive&observation=obs2');
    const { container, unmount } = renderElement(
      <WorkListPage
        syncListUrl
        state={buildState()}
        actions={buildActions()}
        proactive={{
          observations,
          canManageProactive: false,
          onConvertObservation: vi.fn(),
          onIgnoreObservation: vi.fn(),
          onOpenProactiveRules: vi.fn(),
        }}
      />,
    );
    try {
      expect(container.querySelector('tr[data-target=true]')?.textContent).toContain('已处理的工单');
      expect(container.textContent).toContain('仅团队负责人或组织管理员可转工作或忽略');
      expect([...container.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('忽略');
      expect(container.textContent).not.toContain('主动规则配置');
      expect(container.querySelector('.pw-actions')).toBeNull();
      act(() => container.querySelector<HTMLButtonElement>('[data-testid=work-filter-all]')!.click());
      expect(location.search).not.toMatch(/observation|proactive/);
    } finally {
      unmount();
      history.replaceState(null, '', old);
    }
  });
});

it('opens review from a real assessment and resolves queue and escalation work IDs', () => {
  const state = buildState(),
    actions = buildActions(),
    navigate = vi.fn();
  const assessment = { ...XINGHE_MERGE_ASSESSMENTS[0]!, workId: 'w/a' };
  const queue = state.dispatchQueue[0]!,
    alert = { ...state.escalations[0]!, workId: 'wrk_alert' };
  const { container, unmount } = renderElement(
    <>
      <AdminMergeRulesPage initialRules={[]} initialAssessments={[assessment]} readOnly onNavigate={navigate} />
      <AdminDispatchPage state={{ ...state, dispatchQueue: [queue], escalations: [alert] }} actions={actions} />
    </>,
  );
  try {
    const groups = container.querySelectorAll('[data-testid="page-admin-merge-rules"] section');
    expect([...groups].map((group) => group.querySelector('h2')?.textContent)).toEqual([
      '强制人工审批',
      '风险分级合并规则（0）',
      '风险评估与放行追踪',
    ]);
    expect(groups[1]?.textContent).toContain('暂无合并规则');
    act(() => container.querySelector<HTMLButtonElement>('[data-testid^=c12-assessment-row-] button')!.click());
    expect(navigate).toHaveBeenCalledWith('/works/detail?work=w%2Fa&tab=review');
    for (const [row, key] of [
      ['dispatch-queue-item-', queue.workKey],
      ['escalation-item-', alert.workKey],
    ] as const) {
      act(() =>
        [...container.querySelectorAll<HTMLButtonElement>('[data-testid="' + row + key + '"] button')]
          .find((b) => b.textContent === key)!
          .click(),
      );
    }
    expect(actions.onOpenWorkDetail).toHaveBeenNthCalledWith(1, queue.workId);
    expect(actions.onOpenWorkDetail).toHaveBeenNthCalledWith(2, alert.workId);
  } finally {
    unmount();
  }
});

it('only offers the complete trace from execution records when an action is available', async () => {
  const work = buildState().works[0]!;
  for (const allowed of [false, true]) {
    const open = vi.fn();
    const { container, unmount } = renderElement(
      <WorkInspector
        work={work}
        initialTab="executions"
        onOpenTraces={allowed ? open : undefined}
        close={vi.fn()}
        todos={undefined}
        decision={undefined}
        loadContext={(id) => Promise.resolve({ id, steps: [], layers: [], runs: [] })}
      />,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('查看完整执行链路'));
      expect(!!button).toBe(allowed);
      if (allowed) {
        act(() => button!.click());
        expect(open).toHaveBeenCalledWith(work.id);
      }
    } finally {
      unmount();
    }
  }
});

it('shows a rule trace, escapes the work link and filters blocked outcomes', async () => {
  const load = vi.fn().mockResolvedValue([
    {
      id: 'prr_1',
      title: '依赖更新',
      decision: 'converted',
      createdAt: '2026-12-20T00:00:00Z',
      workId: 'work&id=other',
      steps: [{ kind: 'action', label: '最终动作', outcome: 'executed', summary: '转为工作', durationMs: 9 }],
    },
  ]);
  const { unmount } = renderElement(<RuleRuns ruleId="rule1" load={load} close={vi.fn()} zone="UTC" />);
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(load).toHaveBeenCalledWith('rule1', undefined);
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!;
    act(() => dialog.querySelector('summary')!.click());
    expect(dialog.textContent).toContain('规则触发溯源链');
    expect(dialog.textContent).toContain('9 ms');
    expect(dialog.querySelector('a')?.getAttribute('href')).toBe('/works?work=work%26id%3Dother');
    load.mockResolvedValue([]);
    act(() => dialog.querySelector<HTMLButtonElement>('[aria-label=决策结果]')!.click());
    await act(async () => {
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((o) => o.textContent?.includes('被拦截或未命中'))!
        .click();
      await Promise.resolve();
    });
    for (const decision of ['paused_by_pending_limit', 'ignored_disabled', 'ignored_unmatched'])
      expect(load).toHaveBeenCalledWith('rule1', decision);
    expect(dialog.textContent).toContain('暂无触发记录');
  } finally {
    unmount();
  }
});

it('shows a bound repo once and lets an unbound rule switch to all team repositories before saving', async () => {
  const rule = {
    id: 'rule1',
    orgId: 'org',
    teamId: 'team',
    projectId: 'api',
    sourceSystem: 'github',
    name: '接口告警',
    repoPattern: 'acme/api',
    matchLabels: [],
    matchFields: {},
    processTemplateId: null,
    priority: 70,
    enabled: true,
    preAuthorizedBy: 'admin',
    preAuthorizationRecordId: 'auth',
    createdBy: 'admin',
    version: 1,
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  };
  const data: Catalog = {
    rules: [
      rule,
      { ...rule, id: 'rule2', name: '旧仓库告警', projectId: 'old', repoPattern: 'acme/old' },
      { ...rule, id: 'rule3', name: '接口事件', repoPattern: 'acme/*' },
    ],
    repos: [{ id: 'api', teamId: 'team', repo: 'acme/api' }],
    sources: { github: true, jira: false },
    capacity: { pendingCount: 0, maxPendingDecisions: 5 },
    schedules: [],
    accounts: [],
    flows: [],
    policies: [],
  };
  const update = vi.fn().mockResolvedValue({});
  const preview = Promise.withResolvers<ProactiveDryRun>();
  const api: AutomationApi = { ...automationApi(data), update, dryRun: () => preview.promise };
  const { container, unmount } = renderElement(<AutomationPanel api={api} zone="UTC" />);
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const rows = container.querySelectorAll('.pw-rule-list tbody tr');
    expect(rows[0]?.querySelector('td:nth-child(2) small')?.textContent).toBe('acme/api');
    expect(rows[2]?.querySelector('td:nth-child(2) small')?.textContent).toBe('acme/api · acme/*');
    act(() => rows[1]!.querySelector<HTMLButtonElement>('.pw-actions button')!.click());
    const dialog = container.querySelector<HTMLElement>('.pw-editor')!;
    const project = dialog.querySelector<HTMLButtonElement>('[aria-label=项目仓库]')!;
    const save = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!;
    expect(project.textContent).toContain('已解绑仓库（old）');
    expect(save.disabled).toBe(true);
    act(() => project.click());
    const choices = Array.from(document.querySelectorAll<HTMLElement>('[role=option]'));
    expect(choices.find((o) => o.textContent?.includes('已解绑仓库'))?.getAttribute('aria-disabled')).toBe('true');
    act(() => choices.find((o) => o.textContent?.includes('全部团队仓库'))!.click());
    expect(save.disabled).toBe(false);
    expect(dialog.querySelector<HTMLInputElement>('input[name=repoPattern]')!.value).toBe('*');
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('footer button'));
    act(() => buttons.find((b) => b.textContent?.includes('Dry-Run'))!.click());
    expect(buttons.find((b) => b.textContent === '取消')?.disabled).toBe(true);
    expect(dialog.querySelector<HTMLButtonElement>('.fr-dialog-close')?.disabled).toBe(true);
    act(() => {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(dialog.isConnected).toBe(true);
    await act(async () => {
      preview.resolve({
        sampleCount: 0,
        matchCount: 0,
        autoCount: 0,
        observationCount: 0,
        dedupedCount: 0,
        details: [],
      });
      await preview.promise;
    });
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent === '返回编辑')!
        .click(),
    );
    await act(async () => {
      save.click();
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalledWith(
      'proactive/rules',
      'rule2',
      expect.objectContaining({ projectId: '*', repoPattern: '*' }),
    );
  } finally {
    unmount();
  }
});

function automationApi(data: Catalog) {
  const api: AutomationApi = {
    teamId: 'team',
    orgId: 'org',
    scope: 'org/team',
    admin: true,
    canCreate: true,
    label: (id) => id,
    load: () => Promise.resolve(data),
    update: vi.fn(),

    remove: vi.fn(),
    setLimit: vi.fn(),
    createAccount: vi.fn(),
    createSchedule: vi.fn(),
    importPresets: vi.fn(),
    createRule: vi.fn(),
    toggle: vi.fn(),
    trigger: vi.fn(),
    evaluate: vi.fn(),
    policy: vi.fn(),
  };

  return api;
}

it('keeps alert registration in organization integrations and Feishu routing in team signals', async () => {
  const api = automationApi({
    rules: [],
    repos: [{ id: 'api', repo: 'acme/api', teamId: 'team' }],
    sources: {
      github: false,
      jira: false,
      feishu: false,
      alert: false,
      details: { feishu: { ready: false, appConnected: true, groups: [] } },
    },
    capacity: { pendingCount: 0, maxPendingDecisions: 5 },
    schedules: [],
    accounts: [],
    flows: [],
    policies: [],
  });
  api.canManageIntegrations = true;
  api.updateFeishuGroup = vi.fn();
  const navigate = vi.fn();
  for (const label of ['飞书群', '告警 Webhook']) {
    const { container, unmount } = renderElement(<AutomationPanel api={api} zone="UTC" onNavigate={navigate} />);
    try {
      await act(async () => {
        await Promise.resolve();
      });
      expect(container.textContent).toContain('已接入信号');
      act(() =>
        [...container.querySelectorAll<HTMLButtonElement>('.pw-sources button')]
          .find((b) => b.textContent?.includes(label))!
          .click(),
      );
      expect(container.textContent).not.toContain('随机生成密钥');
      if (label === '飞书群') {
        expect(container.querySelector('input[name=chatId]')).toBeTruthy();
        expect(container.textContent).toContain('不会自动建单');
      } else {
        expect(container.textContent).not.toContain('新增告警 Webhook');
        expect(container.querySelector('a[href^="/admin/"]')).toBeNull();
        expect(container.textContent).toContain('为本团队的仓库注册告警 Webhook');
        expect(navigate).not.toHaveBeenCalled();
      }
    } finally {
      unmount();
    }
  }
});
it('initializes an observation rule and preserves validation failures for correction', async () => {
  const save = vi.fn(() => Promise.reject(Error('观察记录尚未达到自动放行门槛')));
  const { container, unmount } = renderElement(
    <AdminMergeRulesPage initialRules={[]} initialAssessments={[]} saveRule={save} />,
  );
  try {
    await act(async () => {
      container.querySelector('form')!.requestSubmit();
      await Promise.resolve();
    });
    expect(save).toHaveBeenCalledWith({ mode: 'observe', maxRiskScore: 25, extraHighRiskPaths: [] });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('观察记录');
  } finally {
    unmount();
  }
});

import { AutopilotConfigSchema } from '@fasrun/plugin-workflow-common';
import {
  DEFAULT_TEAM_EXECUTION_POLICY,
  DEFAULT_ORGANIZATION_EXECUTION_POLICY,
} from '@fasrun/plugin-orchestration-common';
import { OrgExecutionPolicyPage } from './OrgExecutionPolicyPage.js';
import { TeamExecutionPolicyPage } from './TeamExecutionPolicyPage.js';

it('filters work by exploration mode, preserving the team selection and opening the execution tab', () => {
  const state = buildState(),
    actions = buildActions();
  const work = {
    ...state.works[0]!,
    autopilotSummary: {
      experimentRunId: 'run',
      status: 'waiting_human_merge' as const,
      metricName: 'p99',
      metricUnit: 'ms',
      baselineMetric: 50,
      bestMetric: 38.2,
      totalAttempts: 8,
      keptAttempts: 4,
      pendingHumanMerge: true,
    },
  };
  const initial = location.href;
  history.replaceState({}, '', '/works?team=abc&executionMode=autopilot');
  const { container, unmount } = renderElement(
    <WorkListPage syncListUrl state={{ ...state, works: [work, state.works[1]!] }} actions={actions} />,
  );
  try {
    const buttons = () => [...container.querySelectorAll('button')];
    const badge = buttons().find((el) => el.textContent?.includes('4/8 保留'))!;
    expect(badge?.textContent).toContain('38.2ms');
    expect(badge.textContent).toContain('待拍板合入');
    expect(container.textContent).not.toContain(state.works[1]!.title);
    act(() => badge.click());
    expect(actions.onOpenWorkDetail).toHaveBeenCalledWith(work.id, 'executions');
    act(() =>
      buttons()
        .find((el) => el.textContent === '自动探索')!
        .click(),
    );
    expect(location.search).not.toContain('executionMode');
    expect(location.search).toContain('team=abc');
    expect(container.textContent).toContain(state.works[1]!.title);
  } finally {
    unmount();
    history.replaceState({}, '', initial);
  }
});
it('keeps the execution list visible while the experiment loads and on lookup failure', async () => {
  const work = {
    ...buildState().works[0]!,
    autopilotSummary: {
      experimentRunId: 'ex',
      status: 'running' as const,
      metricName: 'p99',
      metricUnit: 'ms',
      baselineMetric: 50,
      bestMetric: 42,
      totalAttempts: 1,
      keptAttempts: 1,
      pendingHumanMerge: false,
    },
  };
  const pending = Promise.withResolvers<{ experimentError: boolean }>();
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      initialTab="executions"
      loadContext={() =>
        Promise.resolve({ id: work.id, steps: [], runs: [], layers: [], experimentReady: pending.promise })
      }
      todos={undefined}
      decision={undefined}
      close={vi.fn()}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('[data-in-run="false"]')).toBeTruthy();
    await act(async () => {
      pending.resolve({ experimentError: true });
      await pending.promise;
    });
    expect(container.textContent).toContain('自动探索记录暂时不可用');
  } finally {
    unmount();
  }
});
it('opens the ratchet inside the execution inspector without a conventional run', async () => {
  const work = buildState().works[0]!;
  const openExperimentTodo = vi.fn();
  const run = {
    id: 'experiment',
    orgId: MAIN_ORG,
    teamId: 'team',
    workId: work.id,
    workKey: 'PY-20',
    workflowRunId: null,
    status: 'running' as const,
    config: AutopilotConfigSchema.parse({
      enabled: true,
      acceptanceCriteria: '压测',
      metricName: 'p99',
      direction: 'minimize',
      verificationMode: 'ai_auto',
    }),
    baselineMetric: 50,
    bestMetric: 50,
    bestAttemptNo: 0,
    keptAttempts: 0,
    totalAttempts: 0,
    discardedAttempts: 0,
    failedAttempts: 0,
    consecutiveNoImprove: 0,
    pendingOperation: { kind: 'review' as const, gateId: 'experiment-review:test', requestedBy: 'me' },
    stopReason: null,
    frozenSha256Map: {},
    activeBranches: [],
    createdAt: '',
    updatedAt: '',
  };
  const { container, unmount } = renderElement(
    <WorkInspector
      work={work}
      initialTab="executions"
      loadContext={() =>
        Promise.resolve({
          id: work.id,
          steps: [],
          layers: [],
          runs: [],
          openExperimentTodo,
          experimentReady: Promise.resolve({ experiment: { run, attempts: [] } }),
        })
      }
      todos={undefined}
      decision={undefined}
      close={vi.fn()}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).toContain('回放 (10s)');
    const choose = (text: string) =>
      act(() => [...container.querySelectorAll('button')].find((el) => el.textContent === text)!.click());
    choose('待人工核验');
    expect(container.textContent).toContain('自动探索人工合入核验');
    choose('前往待办核验');
    expect(openExperimentTodo).toHaveBeenCalledOnce();
    act(() => container.querySelector<HTMLButtonElement>('[role="tab"][id$="plan"]')!.click());
    const graph = container.querySelector('[aria-label="工作流拓扑"]');
    expect(graph?.textContent).toContain('有限循环');
    expect(graph?.textContent).toContain('并行');
    expect(container.textContent).not.toContain('累计花费');
  } finally {
    unmount();
  }
});
it('saves organization limits, enforces them in teams and restores inheritance', async () => {
  const nodeVersionPolicy = { minSupportedVersion: '1.0.0' };
  const policy = {
    ...DEFAULT_ORGANIZATION_EXECUTION_POLICY,
    autopilot: { enabled: true, forceFreezeEvalFiles: true, requireIndependentReview: true, maxIterationsCap: 8 },
  };
  const org = { policy, platformBaseline: { platformMaxConcurrency: 100, nodeVersionPolicy }, canEdit: true };
  const saveOrgExecutionPolicy = vi.fn().mockResolvedValue(org);
  const admin = renderElement(
    <OrgExecutionPolicyPage
      navigate={vi.fn()}
      api={{ loadOrgExecutionPolicy: () => Promise.resolve(org), saveOrgExecutionPolicy }}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(admin.container.textContent).not.toContain('单次探索预算上限');
    const editLimit = (field: string, raw: string, invalid = false) => {
      const input = admin.container.querySelector<HTMLInputElement>('#ep-' + field)!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', raw, input);
        if (invalid) Object.defineProperty(input, 'valueAsNumber', { value: NaN, configurable: true });
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (invalid) Reflect.deleteProperty(input, 'valueAsNumber');
      });
      return input.value;
    };
    expect(editLimit('maxIterationsCap', '10.6')).toBe('11');
    expect(editLimit('maxIterationsCap', '13', true)).toBe('11');
    expect(editLimit('maxParallelBranchesCap', '2.6')).toBe('3');
    expect(editLimit('maxPerIterationTimeoutSecCap', '29.2')).toBe('30');
    act(() => admin.container.querySelector<HTMLInputElement>('#ep-enabled')!.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 450));
    });
    expect(saveOrgExecutionPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        autopilot: {
          enabled: false,
          maxIterationsCap: 11,
          maxParallelBranchesCap: 3,
          maxPerIterationTimeoutSecCap: 30,
        },
      }),
    );
  } finally {
    admin.unmount();
  }
  const team = {
    policy: {
      ...DEFAULT_TEAM_EXECUTION_POLICY,
      autopilot: policy.autopilot,
      inheritsTeamMaxConcurrency: true,
      effectiveTeamMaxConcurrency: 2,
    },
    autopilotOverrides: { maxIterationsCap: 12 },
    hasHiddenBudgetOverride: true,
    orgBaseline: { ...policy, envTemplates: [], nodeVersionPolicy },
    pendingDecisionLimit: { memberCount: 1, defaultMaxPendingDecisions: 5, maxPendingDecisions: 5 },
    canEditPendingLimit: true,
    canEdit: true,
  };
  const saveExecutionPolicy = vi.fn().mockResolvedValue({ ...team, autopilotOverrides: {} });
  const { container, unmount } = renderElement(
    <TeamExecutionPolicyPage
      teamId="team"
      navigate={vi.fn()}
      api={{ loadExecutionPolicy: () => Promise.resolve(team), saveExecutionPolicy }}
    />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('#ep-forceFreezeEvalFiles')).toMatchObject({ checked: true, disabled: true });
    expect(container.textContent).toContain('钳制为 8');
    act(() => container.querySelector<HTMLInputElement>('#ep-inherit')!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(saveExecutionPolicy).toHaveBeenCalledWith('team', { autopilot: {} });
    expect(container.querySelector('#ep-inherit')).toMatchObject({ checked: true });
    expect(container.textContent).toContain('另有预算上限覆写');
    expect(container.querySelector('#ep-maxRunCostUsdCap')).toBeNull();
    act(() => container.querySelector<HTMLInputElement>('#ep-inherit')!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(saveExecutionPolicy).toHaveBeenLastCalledWith('team', { autopilot: { enabled: true } });
  } finally {
    unmount();
  }
});
