// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AutopilotConfigSchema } from '@fasrun/plugin-workflow-common';
import {
  AutopilotConfigSection,
  AutopilotRatchetView,
  type ExperimentViewRun,
  type ExperimentAttemptSummary,
} from './index.js';
const config = AutopilotConfigSchema.parse({
  enabled: true,
  acceptanceCriteria: '降低延迟',
  metricName: 'p99',
  metricUnit: 'ms',
  direction: 'minimize',
  verificationMode: 'ai_auto',
});
const now = new Date().toISOString();
const run: ExperimentViewRun = {
  id: 'run',
  orgId: 'org',
  teamId: 'team',
  workId: 'work',
  workKey: 'PY-20',
  workflowRunId: null,
  status: 'running',
  config,
  baselineMetric: 50,
  bestMetric: 38.2,
  bestAttemptNo: 1,
  keptAttempts: 1,
  totalAttempts: 1,
  discardedAttempts: 0,
  failedAttempts: 0,
  consecutiveNoImprove: 0,
  pendingOperation: null,
  stopReason: null,
  frozenSha256Map: { 'test.py': 'a'.repeat(64) },
  activeBranches: [{ branchSlot: 1, worktreeRef: 'tree1', status: 'running', guidance: null, parentAttemptNo: 0 }],
  createdAt: now,
  updatedAt: now,
};
const attempts = [50, 38.2].map((value, n): ExperimentAttemptSummary => ({
  id: String(n),
  experimentRunId: run.id,
  workId: run.workId,
  attemptNo: n,
  parentAttemptNo: null,
  branchSlot: 1,
  worktreeRef: null,
  gitArchiveRef: 'archive/' + n,
  executorModel: 'writer',
  reviewerModel: 'reader',
  hypothesis: 'idea ' + n,
  status: n ? 'kept' : 'baseline',
  discardReason: null,
  metricValue: value,
  metricDelta: null,
  bestMetricAfter: value,
  diffStat: null,
  changedFiles: [],
  reviewDecision: 'approved',
  reviewSummary: null,
  frozenChecksumOk: true,
  durationMs: 200,
  createdAt: now,
  completedAt: now,
}));
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name,
  )!;
const click = async (name: string) => {
  await act(async () => {
    button(name).click();
    await Promise.resolve();
  });
};
it('replays baseline to best in ten seconds, stops, and selects the same evidence in both views', async () => {
  vi.useFakeTimers();
  act(() => root.render(<AutopilotRatchetView run={run} attempts={attempts} />));
  const panel = () => container.querySelector('aside')?.textContent;
  expect(container.textContent).toContain('23.6%');
  expect(container.textContent).not.toMatch(/累计花费|本轮费用|NaN|undefined/);
  await click('第 0 轮 · 基线');
  expect(panel()).toContain('archive/0');
  await click('▷ 回放 (10s)');
  expect(panel()).toContain('archive/0');
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(panel()).toContain('archive/1');
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(container.querySelector('progress')).toBeNull();
  await click('▷ 回放 (10s)');
  await click('■ 停止回放');
  expect(panel()).toContain('archive/1');
  await click('百轮夜间热力矩阵');
  expect(container.querySelectorAll('.ar-heat button')).toHaveLength(2);
  await click('第 0 轮 · 基线');
  expect(panel()).toContain('archive/0');
});
it('loads evidence only on demand, posts per-worktree guidance and offers review', async () => {
  const load = vi.fn((n: number) =>
    Promise.resolve({ ...attempts[n]!, diffPatch: '+changed', verifyLog: 'passed 42' }),
  );
  const inject = vi.fn().mockResolvedValue(undefined);
  const promote = vi.fn().mockResolvedValue(undefined);
  act(() =>
    root.render(
      <AutopilotRatchetView
        canIntervene
        onPromoteReview={promote}
        onInjectGuidance={inject}
        onLoadAttemptDetail={load}
        run={{ ...run, accumulatedCostUsd: 2 }}
        attempts={attempts}
      />,
    ),
  );
  expect(container.textContent).toContain('$2.00');
  const input = container.querySelector<HTMLInputElement>('input[aria-label="槽位 1 思路"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '缓存');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('追加思路');
  expect(inject).toHaveBeenCalledWith(1, '缓存');
  await click('提交人工合入评审');
  await click('确认提交');
  expect(promote).toHaveBeenCalledWith('');
  expect(load).not.toHaveBeenCalled();
  await click('差异与验证日志');
  expect(load).toHaveBeenCalledWith(1);
  expect(document.body.textContent).toContain('+changed');
  expect(document.body.textContent).toContain('passed 42');
});
it('locks required switches, clamps the draft and previews the selected repository', async () => {
  const preview = vi.fn().mockResolvedValue({
    derivedCommand: 'pytest',
    dryRunPassed: true,
    durationMs: 21,
    baselineMetric: 50,
    testsPassedCount: 4,
    testsTotalCount: 4,
    suggestedFrozenPaths: ['test.py'],
    suggestedWritablePaths: [],
    frozenSha256Map: run.frozenSha256Map,
    warnings: ['仅供预览'],
  });
  act(() =>
    root.render(
      <AutopilotConfigSection
        value={{ ...config, independentReview: false, freezeEvalFiles: false }}
        policyCeiling={{ maxParallelBranchesCap: 1, forceFreezeEvalFiles: true, requireIndependentReview: true }}
        teamId="team"
        repoRef="org/repo"
        onPreviewVerification={preview}
      />,
    ),
  );
  for (const label of ['冻结评测文件', '独立代码审查'])
    expect(container.querySelector('input[aria-label="' + label + '"]')).toMatchObject({
      checked: true,
      disabled: true,
    });
  expect(container.textContent).not.toContain('单次预算');
  await click('试跑预览');
  expect(preview).toHaveBeenCalledWith(expect.objectContaining({ teamId: 'team', repoRef: 'org/repo' }));
  for (const text of ['试跑通过', 'pytest', 'test.py', '仅供预览', 'a'.repeat(64)])
    expect(container.textContent).toContain(text);
});
