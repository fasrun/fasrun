// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { RuleRuns } from './RuleRuns.js';
it('compares a historical decision against the current rule', async () => {
  const div = document.createElement('div'),
    root = createRoot(div);
  document.body.appendChild(div);
  const replay = vi.fn(() =>
    Promise.resolve({
      ruleRunId: 'run',
      ruleId: 'rule',
      originalDecision: 'observed' as const,
      replayedDecision: 'converted' as const,
      changed: true,
      originalSteps: [],
      replayedSteps: [],
      replayedAt: new Date().toISOString(),
    }),
  );
  try {
    await act(() => {
      root.render(
        <RuleRuns
          zone="UTC"
          close={vi.fn()}
          ruleId="rule"
          replay={replay}
          load={() =>
            Promise.resolve([
              {
                id: 'run',
                ruleId: 'rule',
                title: '历史信号',
                createdAt: new Date().toISOString(),
                decision: 'observed',
                steps: [],
              } as never,
            ])
          }
        />,
      );
      return Promise.resolve();
    });
    await act(() => {
      document.querySelector('summary')!.click();
      [...document.querySelectorAll('button')].find((b) => b.textContent === '用当前规则重放验证')!.click();
      return Promise.resolve();
    });
    expect(replay).toHaveBeenCalledWith('run');
    expect(document.body.textContent).toContain('当前规则已改变该历史信号的判定结果');
    expect(document.body.textContent).toContain('已转工作');
  } finally {
    act(() => root.unmount());
    div.remove();
  }
});
