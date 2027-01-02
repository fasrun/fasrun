import { Button, Select, DataTable, AlertTriangle, Layers, ShieldCheck } from '@fasrun/ui';
import { useState } from 'react';
import type { InsightWork, PersonalAnalyticsResponse } from '@fasrun/plugin-insight-common';
import { Meter } from './personal-insight-ui.js';
import { hours, metrics, pct, stage } from './personal-insight-metrics.js';

type Open = (value: { title: string; rows: InsightWork[] }) => void;
const dateKey = (d: Date) => d.toISOString().slice(0, 10);
function monday(date: string) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return dateKey(d);
}
export function WeeklyThroughput({
  range,
  works,
  done,
  to,
  open,
}: {
  works: InsightWork[];
  done: InsightWork[];
  range?: string | undefined;
  to: string;
  open: Open;
}) {
  const now = dateKey(new Date());
  const end = range ? to : to > now ? now : to;
  const count = range ? 1 + (Date.parse(monday(end)) - Date.parse(monday(range))) / 604800000 : 8;
  const completed = range ? done : works.filter((w) => w.status === 'completed' && w.updated.slice(0, 10) <= end);
  const byWeek = Map.groupBy(completed, (w) => monday(w.updated));
  const keys =
    count > 104
      ? [...byWeek.keys()].sort()
      : Array.from({ length: count }, (_, index) => {
          const d = new Date(monday(end));
          d.setUTCDate(d.getUTCDate() - 7 * (count - 1 - index));
          return dateKey(d);
        });
  const weeks = keys.map((key) => ({ key, active: key === monday(now), rows: byWeek.get(key) ?? [] }));
  const finished = weeks.filter((w) => w.key < monday(now));
  const mean = finished.reduce((n, w) => n + w.rows.length, 0) / (finished.length || 1);
  const max = Math.max(1, ...weeks.map((w) => w.rows.length));
  const month = weeks
    .map((w) => ({ key: w.key, count: w.rows.filter((r) => done.includes(r)).length }))
    .filter((w) => w.count);
  return (
    <section className="ip-box ip-pad ip-throughput">
      <div className="ip-between">
        <h3>
          每周吞吐量 <small>完成的工作数（按归档周统计）</small>
        </h3>
        <div className="ip-line ip-legend">
          <small>
            <i />
            已结束周
          </small>
          <small>
            <i className="ip-current" />
            进行中周
          </small>
        </div>
      </div>
      <div className="ip-bars" style={weeks.length > 8 ? { minWidth: weeks.length * 60 } : undefined}>
        {weeks.map(({ key, rows, active }) => (
          <Button
            variant="rimless"
            embedded
            className="ip-bare"
            data-active={active}
            key={key}
            onClick={() => open({ title: key + ' 所在周', rows })}
          >
            <b>{rows.length}</b>
            <i className={active && rows.length ? 'ip-current' : ''} style={{ height: (rows.length / max) * 140 }} />
            <small>{key.slice(5)}</small>
          </Button>
        ))}
        <span className="ip-mean" style={{ bottom: (mean / max) * 140 }}>
          <span>周均 {mean.toFixed(1)} 项</span>
        </span>
      </div>
      <div className="ip-note">
        {range ? '所选时段' : Number(end.slice(5, 7)) + ' 月'}共完成 {done.length} 项
        {count > 104 && '（仅展示有完成记录的周）'}
        {month.length > 0 && '，各周完成数 ' + month.map((w) => w.key.slice(5) + ' 周 ' + w.count + ' 项').join('、')}
        {weeks.at(-1)?.active && '，' + monday(now).slice(5) + ' 所在周尚未结束'}
      </div>
    </section>
  );
}

export function StageTimes({ done, open }: { done: InsightWork[]; open: Open }) {
  const stages = ['接收', '澄清分级', '规格', '执行', '检查', '评审验收', '合并', '归档'].map((label) => {
    const values = done.map((w) => ({
      w,
      n: w.steps
        .filter((s) => stage(s.key) === label && s.status === 'completed')
        .reduce((n, s) => n + hours(s.start, s.end), 0),
    }));
    return {
      label,
      rows: values.filter((x) => x.n > 0).map((x) => x.w),
      n: values.reduce((n, x) => n + x.n, 0) / (done.length || 1),
    };
  });
  const total = stages.reduce((n, x) => n + x.n, 0);
  const longest = stages.reduce((a, b) => (a.n >= b.n ? a : b));
  return (
    <section className="ip-box ip-pad ip-stack ip-stage-times">
      <h3>
        各阶段耗时分布{' '}
        <small>
          每项工作平均，单位小时
          {total > 0 && '；合计 ' + total.toFixed(1) + ' 小时 = 平均交付周期 ' + (total / 24).toFixed(1) + ' 天'}
        </small>
      </h3>
      <div className="ip-line ip-legend">
        <small>
          <i />
          系统 / 常规阶段
        </small>
        <small>
          <i />
          主要等待瓶颈
        </small>
      </div>
      {stages.map((x, i) => (
        <Button
          variant="rimless"
          embedded
          key={x.label}
          className="ip-bare ip-stage"
          data-peak={x === longest && total > 0}
          data-nonzero={x.n > 0}
          onClick={() => open({ title: x.label, rows: x.rows })}
        >
          <span>{x.label}</span>
          <Meter ratio={x.n / (longest.n || 1)} tone={i % 3 ? 'var(--fasrun-chart-2)' : 'var(--fasrun-chart-1)'} />
          <b>{x.n ? x.n.toFixed(1) : '—'}</b>
          <small>{pct(x.n, total)}</small>
        </Button>
      ))}
      {total > 0 && (
        <div className="ip-note ip-peak">
          <AlertTriangle size={14} />
          <span>
            {longest.label} {longest.n.toFixed(1)} 小时，{longest.label === '评审验收' && '主要在等评审与验收，'}
            是周期中最长的一段
          </span>
          <Button
            variant="rimless"
            embedded
            onClick={() => open({ title: longest.label + ' · 阻塞明细', rows: longest.rows })}
          >
            查看阻塞明细 →
          </Button>
        </div>
      )}
    </section>
  );
}

export function DeliveryFunnel({
  works,
  from,
  to,
  summary,
  open,
}: {
  works: InsightWork[];
  from: string;
  to: string;
  summary: PersonalAnalyticsResponse['teamSummary']['funnel'] | undefined;
  open: Open;
}) {
  const received = works.filter((w) => w.created.slice(0, 10) >= from && w.created.slice(0, 10) <= to);
  const counts = summary && [
    summary.receivedCount,
    summary.specConfirmedCount,
    summary.executionCompletedCount,
    summary.acceptedCount,
    summary.mergedCount,
  ];
  const stages = ['接收工作', '需求层确认', '执行完成', '验收通过', '合并交付'].map((name, i) => {
    const rows = received.filter(
      (w) =>
        i === 0 ||
        (i === 2 && w.runs.some((r) => ['completed', 'succeeded'].includes(r.status))) ||
        w.steps.some((s) => stage(s.key) === ['', '规格', '执行', '评审验收', '合并'][i] && s.status === 'completed'),
    );
    return { name, rows, count: counts?.[0] ? counts[i]! : rows.length };
  });
  const first = stages[0]!.count,
    last = stages[4]!.count;
  const rate = (n: number) => (first ? (n / first) * 100 : 0).toFixed(1) + '%';
  return (
    <section className="ip-box ip-pad ip-funnel" data-testid="b13-team-funnel-card">
      <div className="ip-between">
        <h3>团队交付五阶段转化漏斗</h3>
        <span className="ip-tag">
          {last} / {first} 已合并交付
        </span>
      </div>
      <small>
        端到端合并转化率 <b>{rate(last)}</b>
      </small>
      {stages.map((x, i) => {
        const diff = (stages[i - 1]?.count ?? 0) - x.count;
        return (
          <Button
            variant="rimless"
            embedded
            className="ip-bare"
            key={x.name}
            onClick={() => open({ title: x.name, rows: x.rows })}
          >
            <span>
              <Layers size={14} />
              {i + 1}. {x.name}
              {diff > 0 && <em>待推进 -{diff}</em>}
              <b>{x.count}</b>
              <small>({rate(x.count)})</small>
            </span>
            <Meter ratio={first ? x.count / first : 0} />
          </Button>
        );
      })}
      <div className="ip-note">
        <ShieldCheck size={14} />
        仅展示本人与授权团队汇总数据，不包含其他团队或跨组织指标。
      </div>
    </section>
  );
}

export function ProcessPassRates({ done, open }: { done: InsightWork[]; open: Open }) {
  const [sort, order] = useState('按完成数降序');
  const groups = Array.from(
    Map.groupBy(done, (w) => w.processName ?? '未指定流程'),
    ([name, rows]) => ({ name, ...metrics(rows) }),
  );
  const rank = (g: ReturnType<typeof metrics>) =>
    sort === '按完成数降序'
      ? g.done.length
      : sort === '按平均续修降序'
        ? (g.repairs ?? -1)
        : g.first.length / (g.checked.length || 1);
  groups.sort((a, b) => rank(b) - rank(a));
  function cells(g: ReturnType<typeof metrics>) {
    const ratio = g.first.length / (g.checked.length || 1);
    return (
      <>
        <td>{g.done.length}</td>
        <td>{g.first.length}</td>
        <td>
          <div
            className="ip-pass"
            data-level={!g.checked.length ? 'none' : ratio === 1 ? 'high' : ratio < 0.5 ? 'low' : 'normal'}
          >
            <Meter ratio={ratio} />
            <b>{g.pass}</b>
          </div>
        </td>
        <td>{g.repairs === null ? '—' : g.repairs.toFixed(1) + ' 次'}</td>
      </>
    );
  }
  return (
    <section className="ip-box ip-pass-table">
      <div className="ip-between">
        <div>
          <h3>按处理流程统计的一次通过率</h3>
          <small>点击任意流程行查看对应工作的检查通过与续修记录</small>
        </div>
        <Select native aria-label="流程排序" value={sort} onChange={(e) => order(e.target.value)}>
          {['按完成数降序', '按一次通过率降序', '按平均续修降序'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
      </div>
      <div className="ip-scroll">
        <DataTable>
          <thead>
            <tr>
              {['处理流程', '完成', '一次通过', '一次通过率', '平均续修'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.name} onClick={() => open({ title: g.name + ' · 检查与续修', rows: g.done })}>
                <td>
                  <Button variant="rimless" embedded className="ip-bare">
                    {g.name}
                  </Button>
                </td>
                {cells(g)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>合计</td>
              {cells(metrics(done))}
            </tr>
          </tfoot>
        </DataTable>
      </div>
    </section>
  );
}
