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
      workKey: 'WRK-1001',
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
it('focuses activity search with slash and leaves editing and command search alone', () => {
  const ui = render(<PersonalActivityPage report={activity} />);
  try {
    const input = ui.div.querySelector<HTMLInputElement>('input[aria-label="搜索活动"]')!;
    const press = (key: string, metaKey = false) => {
      const event = new KeyboardEvent('keydown', { key, metaKey, cancelable: true, bubbles: true });
      act(() => {
        (document.activeElement ?? window).dispatchEvent(event);
      });
      return event.defaultPrevented;
    };
    expect(press('k', true)).toBe(false);
    expect(press('/')).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(press('/')).toBe(false);
    expect(ui.div.querySelector('.ip-search kbd')?.textContent).toBe('/');
  } finally {
    ui.close();
  }
});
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
    expect(ui.div.querySelector('.ip-scope .ip-popup small')?.textContent).toBe('/');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
    });
    const picker = ui.div.querySelector('input[aria-label="搜索选项"]');
    expect(picker).toBeTruthy();
    expect(document.activeElement).toBe(picker);
    ui.click('.ip-stat');
    expect(ui.div.querySelector('[role=dialog]')?.textContent).toContain('统一结算');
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
it('selects the activity period with the shared combobox and keeps the last report on failure', async () => {
  const loadReport = vi
    .fn()
    .mockResolvedValueOnce(activity)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(activity);
  const ui = render(<PersonalActivityPage report={activity} scopeLabel="示例团队" loadReport={loadReport} />);
  try {
    const header = ui.div.querySelector('.ip-head')!;
    const range = header.querySelector<HTMLButtonElement>('button[role=combobox]')!;
    const status = header.querySelector('[role=status]')!;
    const meta = ui.div.querySelector('.ip-tabs-meta')!;
    expect(header.querySelector('select')).toBeNull();
    expect(status.textContent).toBe('实时同步');
    expect(meta.textContent).not.toContain('示例团队');
    expect(meta.querySelector('strong')?.textContent).toBe('1 项待处理');
    ui.click('.ip-head [role=combobox]');
    const choices = header.querySelectorAll<HTMLElement>('[role=option]');
    expect([...choices].map((o) => o.textContent)).toEqual(['最近 2 天', '最近 7 天', '最近 30 天']);
    await act(async () => {
      await Promise.resolve();
      choices[1]!.click();
    });
    expect(loadReport).toHaveBeenCalledWith(7, expect.anything());
    expect(range.textContent).toBe('最近 7 天');
    expect(meta.textContent).toContain('最近 7 天');
    const refresh = header.querySelector<HTMLButtonElement>('button:not([role=combobox])')!;
    await act(async () => {
      await Promise.resolve();
      refresh.click();
    });
    expect(status.textContent).toBe('同步失败');
    expect(range.textContent).toBe('最近 7 天');
    await act(async () => {
      await Promise.resolve();
      refresh.click();
    });
    expect(status.textContent).toBe('实时同步');
    expect(loadReport).toHaveBeenLastCalledWith(7, expect.anything());
  } finally {
    ui.close();
  }
});
it('shows only the time range when there is no pending activity and supports switching the activity view', () => {
  const ui = render(<PersonalActivityPage report={computePersonalActivity(input)} />);
  try {
    expect(ui.div.querySelector('.ip-tabs-meta')?.textContent).toBe('最近 2 天');
    expect(ui.div.querySelector('.ip-live')).toBeNull();
    ui.click('[data-testid=b15-filter-personal]');
    expect(ui.div.querySelector('.ip-tabs [aria-pressed=true]')?.textContent).toContain('我的');
    ui.click('.ip-tools .ip-switch button:last-child');
    expect(ui.div.querySelector('.ip-tools [aria-pressed=true]')?.textContent).toBe('按工作聚合');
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
    const buttons = ui.div.querySelectorAll<HTMLButtonElement>('[role=dialog] button');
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
        <PersonalActivityPage key="a" report={activity} loadReport={() => Promise.resolve(activity)} />,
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

it('counts all five activity categories and keeps at least one selected until reset', () => {
  const ui = render(<PersonalActivityPage report={activity} />);
  try {
    const button = '.ip-type-picker>button';
    expect(ui.div.querySelector(button)?.textContent).toBe('类型：评审 · 执行 · 部署 · 规格');
    ui.click(button);
    const choices = ui.div.querySelectorAll<HTMLInputElement>('.ip-type-picker input');
    expect([...choices].map((c) => c.parentElement?.textContent)).toEqual([
      '执行3',
      '评审0',
      '部署1',
      '规格0',
      '规则放行0',
    ]);
    for (const choice of choices) if (choice.getAttribute('aria-label') !== '部署') act(() => choice.click());
    expect(ui.div.querySelector('.ip-feed-footer')?.textContent).toContain('显示 1 / 4 条动态');
    ui.click('.ip-type-picker input[aria-label=部署]');
    expect(ui.div.querySelector('.ip-type-picker [role=status]')?.textContent).toContain('至少保留');
    ui.click('.ip-type-picker .ip-menu button:first-child');
    ui.click('.ip-type-picker .ip-menu button:last-child');
    expect(ui.div.querySelector('.ip-type-picker .ip-menu')).toBeNull();
    expect(ui.div.querySelectorAll('.ip-event')).toHaveLength(4);
  } finally {
    ui.close();
  }
});
it('groups work with its title, repo, pending state and newest time, and opens the selected entry with Enter', () => {
  const ui = render(<PersonalActivityPage report={activity} />);
  try {
    expect(ui.div.querySelector('.ip-audit a')?.getAttribute('href')).toBe('/admin/audit');
    expect(ui.div.querySelector('.ip-day')?.textContent).toContain('12 月 14 日 · 周一');
    expect(ui.div.querySelector('.ip-quote')?.textContent).toBe('确认环境');
    expect(ui.div.querySelector('.ip-run')?.textContent).toBe('WRK-1001 · 执行 #2');
    ui.click('.ip-tools .ip-switch button:last-child');
    const header = ui.div.querySelector('.ip-work-head')!;
    for (const text of ['WRK-1001', '统一结算', 'pay', '有待响应项', '4 条动态 · 最新 06:00'])
      expect(header.textContent).toContain(text);
    const rows = ui.div.querySelectorAll<HTMLButtonElement>('.ip-event');
    act(() => rows[0]!.focus());
    const press = (key: string) =>
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      });
    press('ArrowDown');
    expect(document.activeElement).toBe(rows[1]);
    press('ArrowUp');
    expect(document.activeElement).toBe(rows[0]);
    press('Enter');
    expect(ui.div.querySelector('[role=dialog]')).toBeTruthy();
  } finally {
    ui.close();
  }
});
