// @vitest-environment happy-dom
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { it, expect, vi } from 'vitest';
import {
  computePersonalAnalytics,
  computePersonalActivity,
  computePersonalCosts,
  type PersonalDetails,
} from '@fasrun/plugin-insight-common';
import { PersonalActivityPage } from './PersonalActivityPage.js';
import { PersonalCostsPage } from './PersonalCostsPage.js';
import { PersonalAnalyticsPage } from './PersonalAnalyticsPage.js';
import { waitHours, metrics } from './personal-insight-metrics.js';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const input = {
  orgId: 'org',
  scope: { memberId: 'me', teamIds: ['t'], mode: 'member' as const, fromDate: '2026-12-14', toDate: '2026-12-20' },
  teamRows: [],
  teamFeedbacks: [],
};
const time = '2026-12-14T02:00:00Z',
  end = '2026-12-14T06:00:00Z';
const task = {
  id: 'q',
  title: '确认部署',
  kind: 'accept',
  status: 'pending',
  time,
  end: null,
  action: {
    reason: '确认环境',
    freeText: true,
    options: [{ id: 'ok', value: 'approve', label: '验收通过', danger: true, requireNote: true }],
  },
};
const details: PersonalDetails = {
  teams: [{ id: 't', name: '研发' }],
  budgets: [],
  works: [
    {
      id: 'SF-001',
      title: '统一结算',
      actor: '林夏',
      mine: true,
      team: 't',
      repo: 'pay',
      created: time,
      updated: end,
      status: 'completed',
      tasks: [task],
      steps: [{ key: 'check', status: 'completed', start: time, end }],
      runs: [
        {
          id: 'r',
          attempt: 2,
          status: 'completed',
          executor: 'codex',
          started: time,
          subscription: false,
          calls: [{ model: 'test-model', input: 12, output: 35, usd: 1.72, date: time }],
        },
      ],
    },
  ],
};
const activity = { ...computePersonalActivity(input), details };
function render(node: ReactElement) {
  const div = document.createElement('div');
  document.body.appendChild(div);
  const root = createRoot(div);
  act(() => root.render(node));
  return {
    div,
    click: (s: string) => act(() => div.querySelector<HTMLButtonElement>(s)!.click()),
    close: () => {
      act(() => root.unmount());
      div.remove();
    },
  };
}
it('merges overlapping waits and drills down by authorized team', () => {
  const w = details.works[0]!;
  expect(
    waitHours({
      ...w,
      tasks: [
        { ...task, end },
        { ...task, time: '2026-12-14T03:00:00Z', end },
      ],
    }),
  ).toBe(4);
  expect(metrics([w]).pass).toBe('100%');
  const ui = render(<PersonalAnalyticsPage report={{ ...computePersonalAnalytics(input), details }} />);
  try {
    ui.click('.ip-stat');
    expect(ui.div.querySelector('dialog')?.textContent).toContain('统一结算');
  } finally {
    ui.close();
  }
});
it('filters by model, opens an execution and rejects a refresh outside the active scope', async () => {
  const report = { ...computePersonalCosts(input), details };
  const ui = render(
    <PersonalCostsPage report={report} loadReport={() => Promise.resolve({ ...report, orgId: 'other' })} />,
  );
  try {
    ui.click('.ip-model');
    expect(ui.div.querySelector('.ip-model')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      await Promise.resolve();
      ui.div.querySelectorAll<HTMLButtonElement>('.ip-head button')[1]!.click();
    });
    expect(ui.div.querySelector('[role=alert]')).toBeTruthy();
    expect(ui.div.textContent).toContain('统一结算');
  } finally {
    ui.close();
  }
});
it('refreshes a conflicting cross-channel task instead of locally approving it', async () => {
  const onDecide = vi.fn().mockRejectedValue(new Error('conflict'));
  const ui = render(
    <PersonalActivityPage
      report={activity}
      loadReport={() => Promise.resolve({ ...activity, details: { ...details, works: [] } })}
      onDecide={onDecide}
    />,
  );
  try {
    ui.click('[data-testid="b15-filter-pending"]');
    ui.click('.ip-answer');
    const buttons = ui.div.querySelectorAll<HTMLButtonElement>('dialog button');
    const approve = [...buttons].find((b) => b.textContent === '验收通过')!;
    expect(approve.disabled).toBe(true);
    const text = ui.div.querySelector('textarea')!;
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, 'value', 'ok', text);
      text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      await Promise.resolve();
      [...buttons].find((b) => b.textContent === '发送回复')!.click();
    });
    expect(onDecide).toHaveBeenCalledWith('q', undefined, 'ok');
    expect(ui.div.textContent).toContain('该活动已更新');
  } finally {
    ui.close();
  }
});
for (const theme of ['light', 'dark'] as const)
  it(
    'checks all insight surfaces with axe in ' + theme,
    async () => {
      for (const node of [
        <PersonalActivityPage key="a" report={activity} />,
        <PersonalCostsPage key="c" report={{ ...computePersonalCosts(input), details }} />,
        <PersonalAnalyticsPage key="b" report={{ ...computePersonalAnalytics(input), details }} />,
      ]) {
        const ui = render(
          <FasrunThemeProvider theme={theme}>
            <main>{node}</main>
          </FasrunThemeProvider>,
        );
        try {
          const result = await axe.run(ui.div);
          expect(
            result.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious').map((v) => v.id),
          ).toEqual([]);
        } finally {
          ui.close();
        }
      }
    },
    30000,
  );
