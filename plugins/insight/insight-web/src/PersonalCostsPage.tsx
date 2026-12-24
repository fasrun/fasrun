// B14 Personal Workbench Costs Page: personal & own-team API costs, per-PR cost, and strictly count-only personal subscription usage (NEVER displays monetary amount for personal subscriptions) (SF-9 T008, D-8, R-entry-010, R-insight-005, TC-UI-008).
import { useMemo, useState } from 'react';
import { computePersonalCosts, type UsageAttributionDailyRecord } from '@fasrun/plugin-insight-common';
import type { InsightBudget, InsightRun } from '@fasrun/plugin-insight-common';
import {
  Surface,
  Drawer,
  Meter,
  Empty,
  Switcher,
  spanLabel,
  useReport,
  useFindShortcut,
  type LoadReport,
} from './personal-insight-ui.js';
import { Card, Wallet, Users, ChartNoAxesCombined, TabBar, TabularNumber } from '@fasrun/ui';
import {
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_PORTAL_MEMBER_IDS,
  XINGHE_PROJECT_DISPLAY_NAMES,
} from './xinghe-personal-insights-data.js';
import { XINGHE_USAGE_ORG_ID, XINGHE_USAGE_TEAM_IDS } from './xinghe-usage-data.js';

export interface PersonalCostsPageProps {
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

  const initial = useMemo(() => {
    if (report) return report;
    const teamRows = attributionRows.filter(
      (r) => r.orgId === orgId && (allowedTeamIds === null || allowedTeamIds.includes(r.teamId)),
    );
    return computePersonalCosts({
      orgId,
      scope: {
        mode: scopeMode,
        memberId,
        teamIds: allowedTeamIds ? [...allowedTeamIds] : null,
        fromDate: '2026-12-13',
        toDate: '2026-12-15',
      },
      teamRows,
    });
  }, [report, orgId, memberId, scopeMode, allowedTeamIds, attributionRows]);

  const state = useReport(initial, loadReport);
  const costs = state.value;
  const breakdownRows = breakdownTab === 'byProject' ? costs.byProject : costs.byRepository;

  const [model, setModel] = useState(''),
    [day, setDay] = useState(''),
    [metric, setMetric] = useState('Token 构成');
  const [filter, setFilter] = useState('全部计费工作'),
    [query, search] = useState(''),
    [sort, order] = useState('按金额从高到低');
  const [drawer, open] = useState('');
  const searchRef = useFindShortcut();
  const budgets = costs.details?.budgets ?? [];
  const team = budgets.filter((b) => b.policy.scopeType === 'team');
  const member = budgets.find((b) => b.policy.scopeType === 'member');
  const works = costs.details?.works.filter((w) => w.mine) ?? [];
  const runs = works.flatMap((w) => w.runs);
  const api = runs.filter((r) => !r.subscription);
  const calls = api.flatMap((r) => r.calls);
  const models = [...new Set(calls.map((c) => c.model))];
  const executors = [...new Set(api.map((r) => r.executor))];
  const sub = works.filter((w) => w.runs.some((r) => r.subscription));
  const period = state.period ? '上周' : '本周';
  const total = sum(calls);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(costs.scope.fromDate ?? new Date());
    d.setUTCDate(d.getUTCDate() + i);
    const date = d.toISOString().slice(0, 10);
    const filtered = calls.filter((c) => c.date.startsWith(date));
    const { tokens, usd, input } = sum(filtered);
    return { date, tokens, input, usd, n: metric === '日成本' ? usd : tokens, filtered };
  });
  function reset() {
    setDay('');
    setModel('');
    setFilter('全部计费工作');
    search('');
  }
  const rows = works
    .map((w) => {
      const list = w.runs
        .filter(
          (r) =>
            r.subscription === (filter === '个人订阅') &&
            (filter !== '执行中' || r.status === 'running') &&
            (!executors.includes(filter) || r.executor === filter),
        )
        .map((r) => ({
          ...r,
          calls: r.calls.filter((c) => (!day || c.date.startsWith(day)) && (!model || model === c.model)),
        }))
        .filter((r) => r.calls.length || (!day && !model));
      return { w, list, ...sum(list.flatMap((r) => r.calls)) };
    })
    .filter(
      ({ w, list }) =>
        list.length &&
        [
          w.id,
          w.workKey,
          w.title,
          ...list.flatMap((r) => [r.id, r.executionCode, r.executor, ...r.calls.map((c) => c.model)]),
        ]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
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
  const amount = costs.personal.teamApiCostUsd;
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
      icon={<Wallet size={19} />}
      title={
        <>
          成本 <span className="ip-tag">{scopeLabel}</span>
        </>
      }
      subtitle="你的执行花了多少：团队 API 按 token 计量金额，个人订阅只记录订阅用量，不计入金额"
      error={state.error}
      controls={
        <>
          <div className="ip-switch">
            {['本周', '上周'].map((v, i) => (
              <button
                key={v}
                disabled={!loadReport || state.busy}
                aria-pressed={period === v}
                onClick={() => {
                  reset();
                  void state.refresh(-i);
                }}
              >
                {v} <small>{period === v ? spanLabel(costs.scope) : adjacentWeek(i ? -1 : 1)}</small>
              </button>
            ))}
          </div>
          <button onClick={() => open('budget')}>☷ 预算设置</button>
          <button onClick={exportRows} disabled={!rows.length}>
            ↓ 导出明细
          </button>
        </>
      }
    >
      <div className="ip-trio ip-overview">
        <section className="ip-box ip-pad ip-stack" data-testid="b14-personal-api-cost-card">
          <div className="ip-between">
            <b className="ip-line">
              <Wallet size={14} />
              {period}成本 <small>{spanLabel(costs.scope)}</small>
            </b>
            <span className="ip-tag">只含团队 API</span>
          </div>
          <div>
            <span className="ip-number" data-testid="b14-personal-api-cost">
              {fmtUsd(amount)}
            </span>{' '}
            {member && (
              <small>
                个人月预算 {member.policy.currency} {member.policy.monthlyLimit}
              </small>
            )}
          </div>
          <Meter ratio={member ? member.spend / member.policy.monthlyLimit : 0} />
          {executors.map((e) => {
            const usd = sum(api.filter((r) => r.executor === e).flatMap((r) => r.calls)).usd;
            return (
              <button className="ip-bare ip-line" key={e} onClick={() => setFilter(e)}>
                {e}
                <Meter ratio={usd / (total.usd || 1)} />
                {fmtUsd(usd)}
              </button>
            );
          })}
          {!executors.length && <small>暂无按执行器统计的记录</small>}
        </section>
        <section className="ip-box ip-pad ip-stack ip-subscription" data-testid="b14-personal-sub-card">
          <div className="ip-between">
            <b>个人订阅用量</b>
            <span className="ip-tag">不计入金额</span>
          </div>
          <div className="ip-number" data-testid="b14-personal-sub-calls">
            {costs.personal.personalSubscriptionCalls} 次
          </div>
          {sub.map((w) => (
            <button key={w.id} onClick={() => open(w.id)}>
              {w.workKey ?? '—'} · 订阅执行明细 →
            </button>
          ))}
          <div data-testid="b14-team-sub-card">
            <small data-testid="b14-team-sub-calls">所在团队 {costs.teamSummary.personalSubscriptionCalls} 次</small>
          </div>
          <small data-testid="b14-personal-sub-policy-note">
            仅记录用量，不折算费用，不计入个人、团队、项目与组织的金额预算。
          </small>
        </section>
        <section className="ip-box ip-pad ip-stack" data-testid="b14-team-api-cost-card">
          <div className="ip-between">
            <b className="ip-line">
              <Users size={14} />
              团队预算
            </b>
            <button className="ip-bare" onClick={() => open('budget')}>
              {team.some((b) => b.editable) ? '管理' : '只读'}
            </button>
          </div>
          <div>
            <span className="ip-number" data-testid="b14-team-api-cost">
              {fmtUsd(costs.teamSummary.totalTeamApiCostUsd)}
            </span>{' '}
            <small>团队 API {period}</small>
          </div>
          {team.map(({ policy: p, spend }) => (
            <div key={p.scopeRefId} className="ip-stack">
              <Meter ratio={spend / p.monthlyLimit} />
              <small>
                {costs.details?.teams.find((t) => t.id === p.scopeRefId)?.name} 本月 {p.currency} {spend.toFixed(2)} /{' '}
                {p.monthlyLimit} · 预警 {p.warnThresholdPct}%
              </small>
            </div>
          ))}
          {!team.length && <small>暂无可见的团队预算策略</small>}
        </section>
      </div>
      <div className="ip-pair ip-trends">
        <section className="ip-box">
          <div className="ip-between ip-pad">
            <div>
              <h3 className="ip-line">
                <ChartNoAxesCombined size={15} />
                Token 消耗统计与趋势
              </h3>
              <small>点击日期柱可联动筛选下方工作明细（仅统计团队 API 执行）</small>
            </div>
            <Switcher items={['Token 构成', '模型分布', '日成本']} value={metric} change={setMetric} label="统计维度" />
          </div>
          <div className="ip-totals">
            {[
              ['总消耗 Tokens', total.tokens],
              ['输入 Input', total.input],
              ['输出 Output', total.output],
              ['执行次数', api.length],
            ].map(([label, n]) => (
              <div key={label}>
                <small>{label}</small>
                <h2>{n?.toLocaleString()}</h2>
              </div>
            ))}
          </div>
          <div className="ip-pad">
            <small>
              {metric === '模型分布'
                ? models.join(' · ')
                : metric === '日成本'
                  ? '每日 API 费用（USD）'
                  : '输入 / 输出 · 悬停查看明细'}
            </small>
            <div className="ip-bars">
              {days.map((d) => (
                <button
                  className="ip-bare"
                  key={d.date}
                  aria-pressed={day === d.date}
                  title={d.date + ' · ' + d.tokens + ' tokens · ' + fmtUsd(d.usd)}
                  onClick={() => setDay(day === d.date ? '' : d.date)}
                >
                  <small>{metric === '日成本' ? fmtUsd(d.n) : d.n.toLocaleString()}</small>
                  <span
                    className="ip-column"
                    style={{ height: (d.n / Math.max(...days.map((x) => x.n), 0.001)) * 140 }}
                  >
                    {(metric === '模型分布'
                      ? models.map((m) => sum(d.filtered.filter((c) => c.model === m)).tokens)
                      : metric === '日成本'
                        ? [d.n]
                        : [d.input, d.tokens - d.input]
                    ).map((n, i) => (
                      <span
                        key={i}
                        style={{ flex: n, background: ['var(--blue)', '#059669', '#ea580c', '#7c3aed'][i % 4] }}
                      />
                    ))}
                  </span>
                  <small>{d.date.slice(5)}</small>
                </button>
              ))}
            </div>
          </div>
        </section>
        <section className="ip-box ip-pad ip-stack">
          <h3>
            模型使用分布与效率 <small>{models.length} 个模型</small>
          </h3>
          <small>点击模型卡片筛选下方对应工作</small>
          {models.map((m) => {
            const t = sum(calls.filter((c) => c.model === m));
            return (
              <button
                className="ip-model"
                key={m}
                aria-pressed={model === m}
                onClick={() => setModel(model === m ? '' : m)}
              >
                <span className="ip-between">
                  <b>{m}</b>
                  {fmtUsd(t.usd)}
                </span>
                <Meter ratio={t.tokens / (total.tokens || 1)} />
                <small>
                  {t.tokens.toLocaleString()} tokens · 输入 {t.input} · 输出 {t.output}
                </small>
              </button>
            );
          })}
          {!models.length && <Empty />}
          <small>单位 Token 均价 {total.tokens ? fmtUsd((total.usd * 1e6) / total.tokens) + ' / 1M' : '—'}</small>
        </section>
      </div>
      <section className="ip-box ip-scroll">
        <div className="ip-pad">
          <h3>按工作列出的成本与 Token</h3>
          <small>
            {period} · {rows.length} 项工作 · 合计 {fmtUsd(rows.reduce((n, r) => n + r.usd, 0))} {model} {day}
          </small>
        </div>
        <div className="ip-between ip-tools">
          <Switcher
            items={['全部计费工作', ...executors, '执行中', '个人订阅']}
            label="执行分类"
            value={filter}
            change={(v) => {
              setFilter(v);
              if (v === '个人订阅') {
                setDay('');
                setModel('');
              }
            }}
          />
          <div className="ip-line">
            <input
              ref={searchRef}
              aria-label="搜索工作"
              placeholder="搜索编号、标题、执行器或模型…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select aria-label="排序方式" value={sort} onChange={(e) => order(e.target.value)}>
              {['按金额从高到低', '按 Token 从高到低', '按执行次数'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            {(model || day || query || filter !== '全部计费工作') && <button onClick={reset}>重置</button>}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              {['工作', '执行', '执行器', '模型调用', 'Token 消耗', '金额', '明细'].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ w, list, tokens, usd }) => (
              <tr key={w.id}>
                <td>
                  <button className="ip-bare" onClick={() => open(w.id)}>
                    {w.workKey ?? '—'} · {w.title}
                  </button>
                </td>
                <td>{list.length} 次</td>
                <td>{[...new Set(list.map((r) => r.executor))].join('、')}</td>
                <td>{list[0]?.subscription ? '个人订阅' : '团队 API'}</td>
                <td>{tokens.toLocaleString()}</td>
                <td>
                  {list[0]?.subscription || !list.some((r) => r.calls.some((c) => c.usd !== null)) ? '—' : fmtUsd(usd)}
                </td>
                <td>
                  <button onClick={() => open(w.id)}>明细</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty />}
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
      {drawer === 'budget' && (
        <Drawer title="预算设置" close={() => open('')}>
          {!budgets.length && <Empty>暂无可见预算，需由预算管理员配置。</Empty>}
          {budgets.map(({ policy: p, editable }) => (
            <BudgetForm
              key={p.scopeRefId}
              policy={p}
              label={
                p.scopeType === 'member'
                  ? '个人'
                  : (costs.details?.teams.find((t) => t.id === p.scopeRefId)?.name ?? '团队')
              }
              save={
                editable && onSaveBudget
                  ? async (value) => {
                      await onSaveBudget(value);
                      await state.refresh();
                    }
                  : undefined
              }
            />
          ))}
        </Drawer>
      )}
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
function sum(calls: InsightRun['calls']) {
  const input = calls.reduce((n, c) => n + c.input, 0),
    output = calls.reduce((n, c) => n + c.output, 0);
  return { tokens: input + output, input, output, usd: calls.reduce((n, c) => n + (c.usd ?? 0), 0) };
}
function BudgetForm({
  policy,
  label,
  save,
}: {
  policy: InsightBudget;
  label: string;
  save: ((p: InsightBudget) => Promise<void>) | undefined;
}) {
  const [limit, amount] = useState(String(policy.monthlyLimit)),
    [pct, warn] = useState(String(policy.warnThresholdPct));
  const [pending, lock] = useState(false),
    [message, status] = useState('');
  return (
    <form
      className="ip-box ip-pad ip-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!save || pending) return;
        lock(true);
        void (async () => {
          try {
            await save({ ...policy, monthlyLimit: Number(limit), warnThresholdPct: Number(pct) });
            status('预算已保存');
          } catch {
            status('保存失败，请检查预算上限和权限。');
          } finally {
            lock(false);
          }
        })();
      }}
    >
      <h3>
        {label}预算 · {policy.currency} {!save && '（只读）'}
      </h3>
      <label>
        月度限额
        <input
          type="number"
          min="0.01"
          step="any"
          required
          disabled={!save || pending}
          value={limit}
          onChange={(e) => amount(e.target.value)}
        />
      </label>
      <label>
        预警百分比
        <input
          type="number"
          min="1"
          max={policy.hardThresholdPct}
          required
          disabled={!save || pending}
          value={pct}
          onChange={(e) => warn(e.target.value)}
        />
      </label>
      {save && <button disabled={pending}>保存预算</button>}
      <div role="status">{message}</div>
    </form>
  );
}
