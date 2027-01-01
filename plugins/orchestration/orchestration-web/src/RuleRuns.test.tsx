// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { RuleRuns } from './RuleRuns.js';
it.each([true, false])('compares a historical decision against the current rule (changed: %s)', async (changed) => {
  const div = document.createElement('div'),
    root = createRoot(div);
  document.body.appendChild(div);
  const steps = [
    { kind: 'rule_match' as const, outcome: 'passed' as const, summary: '已匹配', label: '规则匹配', durationMs: 1 },
  ];
  const replay = vi.fn(() =>
    Promise.resolve({
      ruleRunId: 'run',
      ruleId: 'rule',
      originalDecision: 'observed' as const,
      replayedDecision: changed ? ('converted' as const) : ('observed' as const),
      changed,
      originalSteps: steps,
      replayedSteps: steps,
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
    expect(document.body.textContent).toContain(changed ? '当前规则已改变该历史信号的判定结果' : '判定未变');
    expect(document.body.textContent).toContain(changed ? '已转工作' : '仅观察');
    expect(document.body.textContent).toContain('历史溯源链');
    expect(document.body.textContent).toContain('当前规则重放溯源链');
    expect(document.body.querySelector('time')?.dateTime).toBeTruthy();
  } finally {
    act(() => root.unmount());
    div.remove();
  }
});
