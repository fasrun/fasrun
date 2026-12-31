// @vitest-environment happy-dom
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { it, expect, vi } from 'vitest';
import {
  computeUsageInsightReport,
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
      ui.div.querySelectorAll<HTMLButtonElement>('.ip-head .ip-tabs button')[1]!.click();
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
    expect(header.querySelector('.ip-tabs [aria-pressed=true]')).not.toBeNull();
    expect(ui.div.querySelector('.ip-feed > .ip-tools')).not.toBeNull();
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
    const refresh = header.querySelector<HTMLButtonElement>('.ip-actions .ip-refresh')!;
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

it('keeps work options number-only and shows the full clipped activity title on hover', () => {
  const ui = render(<PersonalActivityPage report={activity} />);
  vi.useFakeTimers();
  try {
    ui.click('.ip-work-picker > button');
    const menu = ui.div.querySelector('.ip-work-picker .ip-menu')!;
    const search = menu.querySelector<HTMLInputElement>('input[aria-label="搜索选项"]')!;
    for (const term of ['WRK-1001', '统一结算']) {
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', term, search);
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(menu.querySelector('label')?.textContent).toBe('WRK-1001');
    }
    ui.click('.ip-work-picker .ip-bare');
    expect(ui.div.querySelector('.ip-work-picker > button')?.textContent).toBe('工作 · WRK-1001');
    const title = [...ui.div.querySelectorAll<HTMLElement>('.ip-event-work')].find(
      (n) => n.textContent === 'WRK-1001 统一结算',
    )!;
    Object.defineProperties(title, { clientWidth: { value: 100 }, scrollWidth: { value: 200 } });
    title.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(400);
    expect(document.querySelector('[role=tooltip]')?.textContent).toBe(title.textContent);
    title.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(200);
    expect(document.querySelector('[role=tooltip]')).toBeNull();
  } finally {
    ui.close();
    vi.useRealTimers();
  }
});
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
    expect(ui.div.querySelector('.ip-audit a')).toBeNull();
    expect(ui.div.querySelector('.ip-audit')?.textContent).toContain('组织配置中心');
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

it('keeps empty executor bars, trend axes, reset and subscription costs separate', () => {
  const ui = render(<PersonalCostsPage report={computePersonalCosts(input)} />);
  try {
    expect([...ui.div.querySelectorAll('.ip-executor')].map((x) => x.textContent)).toEqual([
      'Claude Code¥0.000%',
      'Codex¥0.000%',
    ]);
    expect(ui.div.querySelector('.ip-subscription')?.textContent).toContain('本时段暂无使用个人订阅的执行');
    expect(ui.div.querySelectorAll('.ip-chart button')).toHaveLength(7);
    expect(ui.div.querySelector('.ip-model-list')?.textContent).toContain('当前周期暂无模型 Token 消耗');
    ui.click('.ip-executor');
    expect(ui.div.querySelector('.ip-tools [aria-pressed=true]')?.textContent).toContain('Claude Code');
    ui.click('.ip-work-costs .ip-empty button');
    expect(ui.div.querySelector('.ip-tools [aria-pressed=true]')?.textContent).toContain('全部计费工作');
    ui.click('.ip-tools .ip-switch button:last-child');
    expect(ui.div.querySelector('.ip-work-total')?.textContent).not.toMatch(/[$¥]/);
  } finally {
    ui.close();
  }
});

it('keeps budget quotas read-only even when a team budget can be managed', () => {
  const policy = {
    scopeType: 'team' as const,
    scopeRefId: 't',
    currency: 'USD',
    monthlyLimit: 2000,
    mode: 'warn_only' as const,
    warnThresholdPct: 80,
    hardThresholdPct: 100,
    parentPolicyId: null,
    downgradeModelProfile: null,
  };
  for (const editable of [false, true]) {
    const save = vi.fn(async () => Promise.resolve());
    const report = {
      ...computePersonalCosts(input),
      details: { ...details, budgets: [{ policy, editable, spend: 200 }] },
    };
    const ui = render(<PersonalCostsPage report={report} onOpenBudgetConfig={editable ? save : () => {}} />);
    try {
      expect(ui.div.querySelector('.ip-team-budget')?.textContent).toContain('只读');
      expect(ui.div.textContent).not.toContain('调整预算');
      expect(ui.div.querySelector('input[name=limit0]')).toBeNull();
      expect(ui.div.textContent).toContain('团队汇总');
    } finally {
      ui.close();
    }
  }
});

it('shows eight archive weeks, the longest stage, scoped funnel and process checks', () => {
  const item = { ...details.works[0]!, processName: '标准流程 v2' };
  const report = { ...computePersonalAnalytics(input), details: { ...details, works: [item] } };
  const ui = render(<PersonalAnalyticsPage report={report} />);
  try {
    expect(ui.div.querySelectorAll('.ip-bars button')).toHaveLength(8);
    expect(ui.div.querySelector('.ip-stage[data-peak=true]')?.textContent).toContain('检查');
    expect(ui.div.querySelectorAll('.ip-funnel button')).toHaveLength(5);
    expect(ui.div.querySelector('.ip-pass-table tbody')?.textContent).toContain('100%');
    ui.click('.ip-pass-table tbody button');
    expect(ui.div.querySelector('[role=dialog]')?.textContent).toContain('标准流程 v2');
    expect(ui.div.querySelector('[role=dialog]')?.textContent).toContain('第 1 次检查通过');
  } finally {
    ui.close();
  }
});

it('keeps a custom reporting interval on refresh and links the single-day cost filter to the chart', async ({
  onTestFinished,
}) => {
  // Open the single-day picker in the fixture's December, regardless of the current month.
  vi.useFakeTimers({ toFake: ['Date'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  vi.setSystemTime(new Date(2026, 11, 20, 12));
  const range = ['2026-12-14', '2027-01-03'] as const;
  const scope = { ...input.scope, fromDate: range[0], toDate: range[1] };
  const report = { ...computePersonalCosts(input), details };
  const loadReport = vi.fn().mockResolvedValue({ ...report, scope });
  const ui = render(<PersonalCostsPage report={report} loadReport={loadReport} />);
  try {
    ui.click('[aria-label="开始日期"]');
    ui.click('[aria-label="2026-12-14"]');
    expect(loadReport).not.toHaveBeenCalled();
    await act(async () => {
      ui.div.querySelector<HTMLButtonElement>('[aria-label="2027-01-03"]')!.click();
      await Promise.resolve();
    });
    expect(loadReport).toHaveBeenCalledWith(range, expect.anything());
    expect(ui.div.querySelectorAll('.ip-chart button')).toHaveLength(21);
    ui.click('[aria-label="工作明细日期"]');
    expect(ui.div.querySelector<HTMLButtonElement>('[aria-label="2026-12-13"]')?.disabled).toBe(true);
    ui.click('[aria-label="2026-12-15"]');
    expect(ui.div.querySelector('.ip-chart button[aria-pressed=true]')?.getAttribute('aria-label')).toContain(
      '2026-12-15',
    );
    expect(loadReport).toHaveBeenCalledTimes(1);
  } finally {
    ui.close();
  }
  const refresh = vi.fn().mockResolvedValue({ ...activity, scope });
  const feed = render(<PersonalActivityPage report={activity} loadReport={refresh} />);
  try {
    feed.click('[aria-label="开始日期"]');
    feed.click('[aria-label="2026-12-14"]');
    await act(async () => {
      feed.div.querySelector<HTMLButtonElement>('[aria-label="2027-01-03"]')!.click();
      await Promise.resolve();
    });
    await act(async () => {
      feed.div.querySelector<HTMLButtonElement>('.ip-refresh')!.click();
      await Promise.resolve();
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenLastCalledWith(range, expect.anything());
    expect(feed.div.querySelector('.ip-tabs-meta')?.textContent).toContain('2026-12-14 至 2027-01-03');
  } finally {
    feed.close();
  }
});

it('only shows permitted governance links in delivery and cost controls', () => {
  const budget = vi.fn(),
    usage = vi.fn();
  const ui = render(
    <>
      <PersonalCostsPage report={computePersonalCosts(input)} />
      <PersonalAnalyticsPage report={computePersonalAnalytics(input)} />
      <PersonalCostsPage report={computePersonalCosts(input)} onOpenBudgetConfig={budget} />
      <PersonalAnalyticsPage
        report={computePersonalAnalytics(input)}
        usage={{ initial: false, teamId: null, onChange: usage }}
      />
    </>,
  );
  try {
    for (const label of ['预算策略配置', '使用洞察']) {
      const matching = [...ui.div.querySelectorAll('button')].filter((b) => b.textContent?.includes(label));
      expect(matching).toHaveLength(1);
      act(() => matching[0]!.click());
    }
    expect(budget).toHaveBeenCalledOnce();
    expect(usage).toHaveBeenCalledOnce();
  } finally {
    ui.close();
  }
});

it('loads scoped usage and exports the server CSV without sample habits', async () => {
  const load = vi.fn(() =>
    Promise.resolve(
      computeUsageInsightReport({
        orgId: 'org',
        scope: { mode: 'team', teamIds: ['t'], fromDate: null, toDate: null, projectId: null },
        rollups: [],
      }),
    ),
  );
  const exportCsv = vi.fn(() => Promise.resolve({ filename: 'team.csv', csv: 'unique-server-csv', rowCount: 1 }));
  const ui = render(
    <PersonalAnalyticsPage
      orgId="org"
      report={computePersonalAnalytics(input)}
      usage={{ initial: false, teamId: 't', load, exportCsv }}
    />,
  );
  try {
    expect(load).not.toHaveBeenCalled();
    await act(async () => {
      [...ui.div.querySelectorAll('button')].find((b) => b.textContent === '使用洞察')!.click();
      await Promise.resolve();
    });
    expect(load).toHaveBeenCalledWith('t', expect.anything());
    expect(ui.div.querySelector('[data-testid=c13-m5-habits-section]')).toBeNull();
    await act(async () => {
      ui.div.querySelector<HTMLButtonElement>('[data-testid=c13-export-csv-btn]')!.click();
      await Promise.resolve();
    });
    expect(exportCsv).toHaveBeenCalledWith('t');
    expect(ui.div.textContent).toContain('unique-server-csv');
  } finally {
    ui.close();
  }
});
it('includes authorized peer work only in the team cost view', () => {
  const works = [
    ...details.works,
    { ...details.works[0]!, mine: false, id: 'w2', workKey: 'WRK-1002', title: '团队用量测试' },
  ];
  const ui = render(<PersonalCostsPage report={{ ...computePersonalCosts(input), details: { ...details, works } }} />);
  try {
    expect(ui.div.textContent).not.toContain('WRK-1002');
    act(() => [...ui.div.querySelectorAll('button')].find((b) => b.textContent === '团队汇总')!.click());
    expect(ui.div.textContent).toContain('WRK-1002');
  } finally {
    ui.close();
  }
});

it.each([false, true])('gates the organization audit link by scope and permission (%s)', (canViewAudit) => {
  const ui = render(<PersonalActivityPage report={activity} canViewAudit={canViewAudit} />);
  try {
    expect(!!ui.div.querySelector('.ip-audit a[href="/admin/audit"]')).toBe(canViewAudit);
  } finally {
    ui.close();
  }
});
