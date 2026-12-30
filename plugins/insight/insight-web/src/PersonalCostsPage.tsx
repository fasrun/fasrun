// B14 Personal Workbench Costs Page: personal & own-team API costs, per-PR cost, and strictly count-only personal subscription usage (NEVER displays monetary amount for personal subscriptions) (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { sampleInputs } from './insight-dates.js';
import type { DateRange } from '@fasrun/ui';
import { useCallback, useState } from 'react';
import { computePersonalCosts, type UsageAttributionDailyRecord } from '@fasrun/plugin-insight-common';
import type { InsightBudget } from '@fasrun/plugin-insight-common';
import { Surface, Drawer, spanLabel, useReport, useFindShortcut, type LoadReport } from './personal-insight-ui.js';
import { Button, Input, DatePicker, Card, Settings, Search, overflowTooltip, TabBar, TabularNumber } from '@fasrun/ui';
import {
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_PORTAL_MEMBER_IDS,
  XINGHE_PROJECT_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

import { CostOverview } from './CostOverview.js';
import { CostTrends } from './CostTrends.js';
import { executorName, money, sum } from './cost-metrics.js';

export interface PersonalCostsPageProps {
  readonly onOpenBudgetConfig?: () => void;
  loadReport?: LoadReport<ReturnType<typeof computePersonalCosts>>;
  onOpenWorkDetail?: (id: string) => void;
  onSaveBudget?: (policy: InsightBudget) => Promise<void>;
  readonly report?: ReturnType<typeof computePersonalCosts>;
  readonly orgId?: string;
  readonly orgName?: string;
  readonly memberId?: string;
  readonly memberDisplayName?: string;
  readonly scopeMode?: 'member' | 'team' | 'organization';
  readonly allowedTeamIds?: readonly string[] | null;
  readonly scopeLabel?: string;
  readonly attributionRows?: readonly UsageAttributionDailyRecord[];
}

type CostBreakdownTab = 'byProject' | 'byRepository';

function fmtUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

export function PersonalCostsPage({
  onOpenBudgetConfig,
  loadReport,
  onOpenWorkDetail,
  onSaveBudget,
  report,
  orgId = XINGHE_USAGE_ORG_ID,
  orgName = '星河科技',
  memberId = XINGHE_PORTAL_MEMBER_IDS.guXingchen,
  memberDisplayName = '顾星辰',
  scopeMode = 'member',
  allowedTeamIds = [XINGHE_USAGE_TEAM_IDS.product],
  scopeLabel = '业务研发组',
  attributionRows = XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
}: PersonalCostsPageProps) {
  const [breakdownTab, setBreakdownTab] = useState<CostBreakdownTab>('byProject');

  const sample = useCallback(
    (period?: number | DateRange) =>
      computePersonalCosts(
        sampleInputs('costs', period, { orgId, memberId, scopeMode, allowedTeamIds, attributionRows }),
      ),
    [orgId, memberId, scopeMode, allowedTeamIds, attributionRows],
  );
  const state = useReport(report, loadReport, sample);
  const costs = state.value;
  const period = state.custom ? '所选时段' : state.period ? '上周' : '本周';
  const breakdownRows = breakdownTab === 'byProject' ? costs.byProject : costs.byRepository;

  const [model, setModel] = useState(''),
    [day, setDay] = useState('');
  const [filter, setFilter] = useState('全部计费工作'),
    [query, search] = useState(''),
    [sort, order] = useState('按金额从高到低');
  const [drawer, open] = useState('');
  const searchRef = useFindShortcut();
  const works = (costs.details?.works.filter((w) => w.mine) ?? []).map((w) => ({
    ...w,
    runs: w.runs.map((r) => ({ ...r, executor: executorName(r.executor) })),
  }));
  const api = works.flatMap((w) => w.runs).filter((r) => !r.subscription);
  const executors = [...new Set(['Claude Code', 'Codex', ...api.map((r) => r.executor)])];
  const currency =
    costs.personal.teamApiCostUsd ||
    costs.teamSummary.totalTeamApiCostUsd ||
    api.some((r) => r.calls.some((c) => c.usd)) ||
    costs.details?.budgets.length
      ? 'USD'
      : 'CNY';
  const price = (n: number) => money(n, currency, true);
  function reset() {
    setDay('');
    setModel('');
    setFilter('全部计费工作');
    search('');
  }
  const categories = ['全部计费工作', ...executors, '执行中', '个人订阅'];
  const matches = works
    .map((w) => ({
      w,
      list: w.runs
        .map((r) => ({
          ...r,
          calls: r.calls.filter((c) => (!day || c.date.startsWith(day)) && (!model || model === c.model)),
        }))
        .filter((r) => r.calls.length || (!day && !model)),
    }))
    .filter(({ w, list }) =>
      [
        w.id,
        w.workKey,
        w.title,
        ...list.flatMap((r) => [r.id, r.executionCode, r.executor, ...r.calls.map((c) => c.model)]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
  const grouped = categories.map((category) => {
    const items = matches.flatMap(({ w, list }) => {
      const selected = list.filter((r) =>
        category === '个人订阅'
          ? r.subscription
          : !r.subscription &&
            (category === '全部计费工作' || (category === '执行中' ? r.status === 'running' : r.executor === category)),
      );
      return selected.length ? [{ w, list: selected }] : [];
    });
    return { category, items };
  });
  const rows = (grouped.find((g) => g.category === filter)?.items ?? [])
    .map(({ w, list }) => ({ w, list, ...sum(list.flatMap((r) => r.calls)) }))
    .sort((a, b) =>
      sort === '按 Token 从高到低'
        ? b.tokens - a.tokens
        : sort === '按执行次数'
          ? b.list.length - a.list.length
          : b.usd - a.usd,
    );
  const target = works.find((w) => w.id === drawer);
  function exportRows() {
    const lines = [
      ['工作编号', '标题', '执行编号', '执行器', '调用方式', '模型', '输入 Token', '输出 Token', 'USD'],
      ...rows.flatMap(({ w, list }) =>
        list.flatMap((r) =>
          (r.calls.length ? r.calls : [null]).map((c) => [
            w.workKey,
            w.title,
            r.executionCode,
            r.executor,
            r.subscription ? '个人订阅' : '团队 API',
            c?.model,
            c?.input,
            c?.output,
            r.subscription ? '' : c?.usd,
          ]),
        ),
      ),
    ];
    const csv = lines
      .map((line) =>
        line
          .map((v) => {
            const value = String(v ?? '');
            return '"' + (/^[\s]*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
          })
          .join(','),
      )
      .join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'costs-' + costs.scope.fromDate + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const visibleRuns = rows.flatMap((row) => row.list);
  const totals = sum(visibleRuns.flatMap((r) => r.calls));
  const subscription = filter === '个人订阅';
  function choose(value: string) {
    setFilter(value);
    if (value === '个人订阅') {
      setDay('');
      setModel('');
    }
  }
  function selectDay(value: string) {
    setDay(value);
    if (subscription) setFilter('全部计费工作');
  }
  function selectModel(value: string) {
    setModel(value);
    if (subscription) setFilter('全部计费工作');
  }

  const adjacentWeek = (delta: number) => {
    if (!costs.scope.fromDate) return '';
    const start = new Date(costs.scope.fromDate);
    start.setUTCDate(start.getUTCDate() + delta * 7);
    const end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
    return spanLabel({ fromDate: start.toISOString().slice(0, 10), toDate: end.toISOString().slice(0, 10) });
  };
  return (
    <Surface
      page="costs"
      title="成本管理"
      subtitle="你的执行花了多少：团队 API 按 token 计量金额，个人订阅只记录订阅用量，不计入金额"
      error={state.error}
      tabs={['本周', '上周'].map((v, i) => (
        <button
          key={v}
          disabled={!state.available || state.busy}
          aria-pressed={period === v}
          onClick={() => {
            reset();
            void state.refresh(-i);
          }}
        >
          {v} {!state.custom && <small>{period === v ? spanLabel(costs.scope) : adjacentWeek(i ? -1 : 1)}</small>}
        </button>
      ))}
      controls={
        <>
          {onOpenBudgetConfig && (
            <Button variant="ghost" onClick={onOpenBudgetConfig}>
              配置预算红线 ↗
            </Button>
          )}
          {state.calendar('成本日期范围', reset)}
          <span className="ip-tag">{scopeLabel}</span>
          <button onClick={() => open('budget')}>
            <Settings size={14} /> 预算设置
          </button>
          <button onClick={exportRows} disabled={!rows.length}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              stroke="currentColor"
              fill="none"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M12 3v13m-6-6 6 6 6-6M4 20h16" />
            </svg>{' '}
            导出明细
          </button>
        </>
      }
    >
      <div className="ip-cost-content">
        <CostOverview
          costs={costs}
          custom={state.custom}
          period={period}
          scopeLabel={scopeLabel}
          works={works}
          api={api}
          executors={executors}
          currency={currency}
          open={open}
          filter={choose}
          managePreview={!report && !loadReport && scopeMode !== 'member'}
          editing={drawer === 'budget'}
          save={
            onSaveBudget
              ? async (p) => {
                  await onSaveBudget(p);
                  await state.refresh();
                }
              : undefined
          }
        />
        <CostTrends
          api={api}
          custom={state.custom}
          scope={costs.scope}
          currency={currency}
          model={model}
          setModel={selectModel}
          day={day}
          setDay={selectDay}
        />
        <section className="ip-box ip-work-costs">
          <div className="ip-panel-title">
            <h3>按工作列出的成本与 Token</h3>
            <small>
              {period} · {rows.length} 项工作
              {subscription ? (
                '使用个人订阅，不计入金额'
              ) : (
                <>
                  计入金额，合计 <b>{price(totals.usd)}</b>（{totals.tokens.toLocaleString()}{' '}
                  tokens）；个人订阅单列在上方
                </>
              )}{' '}
              {model} {day}
            </small>
          </div>
          <div className="ip-between ip-tools">
            <div className="ip-switch" role="group" aria-label="执行分类">
              {grouped.map(({ category, items }) => (
                <button key={category} aria-pressed={category === filter} onClick={() => choose(category)}>
                  {category === '个人订阅' ? '个人订阅 (不计金额)' : category}
                  <small>{items.length}</small>
                </button>
              ))}
            </div>
            <div className="ip-line">
              <DatePicker
                aria-label="工作明细日期"
                placeholder="全部日期"
                value={day}
                min={costs.scope.fromDate ?? undefined}
                max={costs.scope.toDate ?? undefined}
                onValueChange={selectDay}
              />
              {day && (
                <button type="button" onClick={() => setDay('')}>
                  清除日期
                </button>
              )}
              <label className="ip-search field-frame">
                <Search size={13} />
                <Input
                  variant="embedded"
                  ref={searchRef}
                  type="search"
                  aria-label="搜索工作"
                  placeholder="搜索工作编号、标题、执行器或模型"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <kbd>/</kbd>
              </label>
              <select aria-label="排序方式" value={sort} onChange={(e) => order(e.target.value)}>
                {['按金额从高到低', '按 Token 从高到低', '按执行次数'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              {(model || day || query || filter !== '全部计费工作') && <button onClick={reset}>重置</button>}
            </div>
          </div>
          <div className="ip-scroll">
            <table>
              <thead>
                <tr>
                  {['工作', '执行', '执行器', '模型调用', 'Token 消耗与缓存', '金额'].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ w, list, tokens, hit, usd }) => (
                  <tr key={w.id}>
                    <td>
                      <button className="ip-bare" onClick={() => open(w.id)}>
                        <span ref={overflowTooltip}>
                          {w.workKey ?? '—'} · {w.title}
                        </span>
                      </button>
                    </td>
                    <td>
                      <button className="ip-bare" onClick={() => open(w.id)}>
                        {list.length} 次 · 明细
                      </button>
                    </td>
                    <td>{[...new Set(list.map((r) => r.executor))].join('、')}</td>
                    <td>{[...new Set(list.flatMap((r) => r.calls.map((c) => c.model)))].join('、') || '—'}</td>
                    <td>
                      {tokens.toLocaleString()} <small>（缓存 {hit}%）</small>
                    </td>
                    <td>{subscription || !list.some((r) => r.calls.some((c) => c.usd !== null)) ? '—' : price(usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <div className="ip-empty">
              <h3>暂无匹配的成本与 Token 记录</h3>
              <small>可尝试清除日期、模型或搜索筛选条件。</small>
              <button onClick={reset}>重置全部筛选</button>
            </div>
          )}
          <div className="ip-work-total">
            <b>合计 ({rows.length} 项)</b>
            <span>
              {!subscription &&
                executors
                  .map(
                    (name) =>
                      name +
                      ' ' +
                      price(sum(visibleRuns.filter((r) => r.executor === name).flatMap((r) => r.calls)).usd),
                  )
                  .join(' · ')}
            </span>
            <b>
              {totals.tokens.toLocaleString()}
              <small>（缓存 {totals.hit}%）</small>
            </b>
            <b>{subscription ? '—' : price(totals.usd)}</b>
          </div>
        </section>
        <details>
          <summary>
            {memberDisplayName} · {orgName} 按日、项目与仓库归因
          </summary>
          <Card title="按日 API 成本与个人订阅调用趋势" testId="b14-daily-cost-table">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>日期</th>
                    <th style={{ padding: '8px 10px' }}>本人团队 API</th>
                    <th style={{ padding: '8px 10px' }}>团队 API 合计</th>
                    <th style={{ padding: '8px 10px' }}>本人个人订阅</th>
                    <th style={{ padding: '8px 10px' }}>团队个人订阅</th>
                  </tr>
                </thead>
                <tbody>
                  {costs.dailySeries.map((row) => (
                    <tr key={row.metricDate} style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}>
                      <td style={{ padding: '8px 10px' }}>
                        <TabularNumber value={row.metricDate} />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <TabularNumber value={fmtUsd(row.personalTeamApiCostUsd)} />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <TabularNumber value={fmtUsd(row.teamApiCostUsd)} />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <TabularNumber value={`${row.personalSubscriptionCalls} 次`} />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <TabularNumber value={`${row.teamPersonalSubscriptionCalls} 次`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Breakdown by Project / Repository */}
          <Card title="按项目与仓库归因明细" testId="b14-breakdown-card">
            <div style={{ display: 'grid', gap: '12px' }}>
              <TabBar
                label="成本归因维度"
                activeKey={breakdownTab}
                onSelect={(k) => setBreakdownTab(k as CostBreakdownTab)}
                tabs={[
                  { key: 'byProject', label: '按项目', badgeCount: costs.byProject.length },
                  { key: 'byRepository', label: '按仓库', badgeCount: costs.byRepository.length },
                ]}
              />
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px' }}>{breakdownTab === 'byProject' ? '项目' : '仓库'}</th>
                      <th style={{ padding: '8px 10px' }}>完成工作</th>
                      <th style={{ padding: '8px 10px' }}>合并 PR</th>
                      <th style={{ padding: '8px 10px' }}>团队 API 费用</th>
                      <th style={{ padding: '8px 10px' }}>个人订阅调用（不显金额）</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdownRows.map((item) => (
                      <tr key={item.key} style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>
                          {!report && breakdownTab === 'byProject'
                            ? (XINGHE_PROJECT_DISPLAY_NAMES[item.key] ?? item.key)
                            : item.key}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <TabularNumber value={item.completedWorkCount} />
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <TabularNumber value={item.mergedPrCount} />
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <TabularNumber value={fmtUsd(item.teamApiCostUsd)} />
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <TabularNumber value={`${item.personalSubscriptionCalls} 次`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
        </details>
      </div>
      {target && (
        <Drawer title={(target.workKey ?? '—') + ' · ' + target.title} close={() => open('')}>
          {target.runs.map((r) => (
            <div className="ip-box ip-pad ip-stack" key={r.id}>
              <h3>
                {r.executionCode ?? '执行 #' + r.attempt} · {r.executor} · {r.subscription ? '个人订阅' : '团队 API'}
              </h3>
              <small>
                {r.started} · {r.status}
              </small>
              {r.calls.map((c, i) => (
                <div key={i} className="ip-between">
                  {c.model}
                  <span>
                    输入 {c.input} · 输出 {c.output}
                  </span>
                  {!r.subscription && c.usd !== null && fmtUsd(c.usd)}
                </div>
              ))}
              {!r.calls.length && <small>暂无调用明细</small>}
            </div>
          ))}
          {onOpenWorkDetail && <button onClick={() => onOpenWorkDetail(target.id)}>查看工作</button>}
        </Drawer>
      )}
    </Surface>
  );
}
