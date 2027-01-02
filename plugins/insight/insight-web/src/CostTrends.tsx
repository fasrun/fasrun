import styles from './Reports.module.css';
import { Button, Zap } from '@fasrun/ui';
import { useState } from 'react';
import type { InsightRun, PersonalCostsResponse } from '@fasrun/plugin-insight-common';
import { Meter, Switcher } from './personal-insight-ui.js';
import { money, percentage, sum } from './cost-metrics.js';

const tones = [
  'var(--fasrun-chart-1)',
  'var(--fasrun-chart-5)',
  'var(--fasrun-chart-8)',
  'var(--fasrun-chart-3)',
  'var(--fasrun-chart-2)',
];
const parts = ['新输入 Input', '缓存命中 Cache', '输出 Output'];
function ceiling(value: number) {
  if (!value) return 100000;
  const power = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / power) * power;
}
export function CostTrends({
  api,
  scope,
  custom,
  currency,
  model,
  setModel,
  day,
  setDay,
}: {
  api: InsightRun[];
  scope: PersonalCostsResponse['scope'];
  custom: boolean;
  currency: string;
  model: string;
  setModel: (s: string) => void;
  day: string;
  setDay: (s: string) => void;
}) {
  const [metric, setMetric] = useState('Token 构成');
  const calls = api.flatMap((r) => r.calls);
  const models = [...new Set(calls.map((c) => c.model))];
  const total = sum(calls);
  const price = (n: number) => money(n, currency, true);
  const cost = metric === '日成本',
    byModel = metric === '模型分布';
  const labels = cost ? ['团队 API 成本'] : byModel ? models : parts;
  const start = Date.parse(scope.fromDate ?? '');
  const end = Date.parse(scope.toDate ?? '');
  const count = custom && Number.isFinite(start) && end >= start ? 1 + (end - start) / 86400000 : 7;
  const byDay = Map.groupBy(calls, (c) => c.date.slice(0, 10));
  // Large ranges plot populated dates rather than allocating empty columns for every day.
  const dates =
    count > 366
      ? [...byDay.keys()].sort()
      : Array.from({ length: count }, (_, i) =>
          new Date((Number.isFinite(start) ? start : Date.now()) + i * 86400000).toISOString().slice(0, 10),
        );
  const days = dates.map((date) => {
    const filtered = byDay.get(date) ?? [];
    const t = sum(filtered);
    const values = cost
      ? [t.usd]
      : byModel
        ? models.map((m) => sum(filtered.filter((c) => c.model === m)).tokens)
        : [t.input - t.cache, t.cache, t.output];
    return { date, values, n: cost ? t.usd : t.tokens };
  });
  const max = ceiling(Math.max(...days.map((d) => d.n), cost ? 1 : 0));
  const pct = (v: number) => percentage(v, total.tokens) + '%';
  const summary = [
    {
      label: '总消耗 Tokens',
      value: total.tokens,
      tag: api.length + ' 次执行',
      hint: '均耗 ' + Math.round(total.tokens / (api.length || 1)).toLocaleString() + ' / 次',
    },
    {
      label: parts[0],
      value: total.input - total.cache,
      tag: pct(total.input - total.cache),
      hint: '未命中缓存上下文',
    },
    { label: parts[1], value: total.cache, tag: '命中 ' + total.hit + '%', hint: '估算节省 ' + price(total.savings) },
    {
      label: parts[2],
      value: total.output,
      tag: pct(total.output),
      hint: '输入/输出比 ' + (total.output ? (total.input / total.output).toFixed(1) : '—') + ' : 1',
    },
  ];
  return (
    <div className="ip-pair ip-trends">
      <section className="ip-box">
        <div className="ip-between ip-panel-title">
          <div>
            <h3 className="ip-line">
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M3 14V9M8 14V3M13 14V6" />
              </svg>
              Token 消耗统计与趋势
            </h3>
            <small>点击任意日期柱可联动筛选下方工作明细（仅统计团队 API 执行）</small>
          </div>
          <Switcher items={['Token 构成', '模型分布', '日成本']} value={metric} change={setMetric} label="统计维度" />
        </div>
        <div className="ip-totals">
          {summary.map((s, i) => (
            <div key={s.label}>
              <small>
                {i > 0 && (
                  <i className={styles['segment']} style={{ '--chart-fill': tones[i - 1] } as React.CSSProperties} />
                )}
                {s.label}
              </small>
              <div>
                <b>{s.value.toLocaleString()}</b>
                <span>{s.tag}</span>
              </div>
              <small>{s.hint}</small>
            </div>
          ))}
        </div>
        <div className="ip-plot">
          <div className="ip-between">
            <div className="ip-line">
              {labels.map((l, i) => (
                <span key={l}>
                  <i
                    className={styles['segment']}
                    style={{ '--chart-fill': tones[i % tones.length] } as React.CSSProperties}
                  />
                  {l}
                </span>
              ))}
            </div>
            <small>{count > 366 ? '仅展示有调用记录的日期' : '悬停柱体查看当日精确拆分'}</small>
          </div>
          <div
            className="ip-chart"
            style={days.length > 7 ? { minWidth: days.length * (count > 366 ? 88 : 48) } : undefined}
          >
            {[max, max / 2, 0].map((v) => (
              <div key={v}>
                <span>{cost ? price(v) : v >= 1000 ? v / 1000 + 'k' : v}</span>
              </div>
            ))}
            <div>
              {days.map((d) => {
                const hint = [
                  d.date,
                  ...d.values.map((v, i) => labels[i] + ' ' + (cost ? price(v) : v.toLocaleString())),
                ].join(' · ');
                return (
                  <Button
                    variant="rimless"
                    embedded
                    key={d.date}
                    className="ip-bare"
                    disabled={!!scope.toDate && d.date > scope.toDate}
                    aria-pressed={day === d.date}
                    aria-label={hint}
                    title={hint}
                    onClick={() => setDay(day === d.date ? '' : d.date)}
                  >
                    <span className="ip-column" style={{ height: (d.n / max) * 100 + '%' }}>
                      {d.values.map(
                        (v, i) =>
                          v > 0 && (
                            <span
                              key={i}
                              className={styles['segment']}
                              style={{ flex: v, '--chart-fill': tones[i % tones.length] } as React.CSSProperties}
                            />
                          ),
                      )}
                    </span>
                    <small>{count > 366 ? d.date : d.date.slice(5)}</small>
                  </Button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
      <section className="ip-box ip-model-panel">
        <div className="ip-between ip-panel-title">
          <div>
            <h3 className="ip-line">
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                stroke="currentColor"
                strokeWidth="1.3"
                fill="none"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="10" height="10" rx="2" />
                <path d="M6 6h4v4H6zM6 1v2m4-2v2M6 13v2m4-2v2M1 6h2m-2 4h2m10-4h2m-2 4h2" />
              </svg>
              模型使用分布与效率
            </h3>
            <small>点击模型卡片筛选下方对应工作</small>
          </div>
          <span className="ip-tag">{models.length} 个模型</span>
        </div>
        <div className="ip-model-list">
          {models.map((m, i) => {
            const t = sum(calls.filter((c) => c.model === m));
            return (
              <Button
                variant="rimless"
                embedded
                className="ip-model"
                key={m}
                aria-pressed={model === m}
                onClick={() => setModel(model === m ? '' : m)}
              >
                <span className="ip-between">
                  <b>{m}</b>
                  {price(t.usd)}
                </span>
                <Meter ratio={t.tokens / (total.tokens || 1)} tone={tones[i % tones.length]} />
                <small>
                  {t.tokens.toLocaleString()} tokens · 输入 {t.input} · 输出 {t.output}
                </small>
              </Button>
            );
          })}
          {!models.length && <div className="ip-empty">当前周期暂无模型 Token 消耗</div>}
        </div>
        <div className="ip-efficiency">
          <div>
            <small>Prompt Cache 综合命中率</small>
            <div>
              <b>
                <Zap size={13} /> {total.hit}%
              </b>{' '}
              <small>（省 ~{price(total.savings)}）</small>
            </div>
          </div>
          <div>
            <small>单位 Token 均价</small>
            <div>
              <b>{price(total.tokens ? (total.usd * 1e6) / total.tokens : 0)}</b> <small>/ 1M</small>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
