import { Button } from '@fasrun/ui';
import { useId } from 'react';
import type { ExperimentRun, ExperimentAttempt } from '@fasrun/plugin-workflow-common';

export type AttemptDetail = Omit<ExperimentAttempt, 'costUsd'> & { costUsd?: number };
export type ExperimentAttemptSummary = Omit<AttemptDetail, 'diffPatch' | 'verifyLog'>;
type Config = ExperimentRun['config'];
export type ExperimentViewRun = Omit<ExperimentRun, 'accumulatedCostUsd' | 'config'> & {
  accumulatedCostUsd?: number;
  config: Omit<Config, 'stopLimits'> & {
    stopLimits: Omit<Config['stopLimits'], 'maxRunCostUsd'> & { maxRunCostUsd?: number };
  };
};
export const states = {
  baseline: '基线',
  running: '尝试中',
  kept: '已保留',
  failed: '失败',
  crashed: '崩溃',
  discarded: '已撤销',
};
export function metric(value: number | null | undefined, unit = '') {
  return typeof value === 'number' && Number.isFinite(value) ? String(Number(value.toPrecision(10))) + unit : '—';
}
export function gain(base: number | null, best: number | null, direction: Config['direction']) {
  if (base === null || best === null || !base) return null;
  return ((direction === 'maximize' ? best - base : base - best) * 100) / Math.abs(base);
}
type Props = {
  rows: readonly ExperimentAttemptSummary[];
  run: ExperimentViewRun;
  selected: number;
  choose: (n: number) => void;
  heat: boolean;
};
export function RatchetChart({ rows, selected, run, choose, heat }: Props) {
  const uid = useId();
  const { direction, targetValue: target, metricUnit: unit } = run.config;
  const values = [...rows.flatMap((a) => [a.metricValue, a.bestMetricAfter]), target].filter(
    (v): v is number => typeof v === 'number',
  );
  const min = values.length ? Math.min(...values) : 0,
    max = values.length ? Math.max(...values) : 1;
  const x = (i: number) => 70 + (578 * i) / Math.max(1, rows.length - 1);
  const y = (v: number) => (max === min ? 112 : 198 - (164 * (v - min)) / (max - min));
  let path = '',
    origin = 0;
  const bars = rows.map((a) => Math.max(0, gain(run.baselineMetric, a.bestMetricAfter, direction) ?? 0));
  const peak = Math.max(...bars, 0);
  rows.forEach((a, i) => {
    if (a.bestMetricAfter === null) return;
    if (!path) origin = x(i);
    path += (path ? ' H' + x(i) + ' V' : 'M' + x(i) + ' ') + y(a.bestMetricAfter);
  });
  const width = 600 / Math.max(1, rows.length);
  return (
    <div className="ar-plot">
      <div className="ar-line ar-legend">
        <span data-result="kept">● 已保留</span>
        <span data-result="discarded">● 已撤销</span>
        <span data-result="failed">● 失败或拦截</span>
      </div>
      <div className={heat ? 'ar-heat' : 'ar-pills'} aria-label={heat ? '百轮夜间热力矩阵' : '尝试轮次'}>
        {rows.map((a) => (
          <Button
            variant="rimless"
            embedded
            type="button"
            key={a.id}
            title={'#' + a.attemptNo + ' · ' + states[a.status] + ' · ' + metric(a.metricValue, unit)}
            data-result={a.status}
            aria-label={'第 ' + a.attemptNo + ' 轮 · ' + states[a.status]}
            aria-pressed={a.attemptNo === selected}
            onClick={() => choose(a.attemptNo)}
          >
            {heat ? '' : '#' + a.attemptNo}
          </Button>
        ))}
        {!heat &&
          run.activeBranches
            .filter((b) => b.status === 'running')
            .map((b) => <i className="ar-pulse" key={b.branchSlot} title={'分支 ' + b.branchSlot + ' 尝试中'} />)}
      </div>
      {heat ? (
        <>
          <small>逐轮累计改善 · 最高 {metric(Number(peak.toFixed(2)), '%')}</small>
          <svg viewBox="0 0 600 108" role="img" aria-label="逐轮累计改善柱图">
            {bars.map((v, i) => (
              <rect
                key={i}
                className={rows[i]?.attemptNo === selected ? 'ar-marker' : 'ar-bar'}
                x={i * width}
                y={104 - (100 * v) / (peak || 1)}
                width={width * 0.82}
                height={(100 * v) / (peak || 1) + 2}
              >
                <title>{'#' + rows[i]?.attemptNo + ' · ' + v.toFixed(2) + '%'}</title>
              </rect>
            ))}
          </svg>
        </>
      ) : (
        <svg viewBox="0 0 680 234" aria-label="单调棘轮阶梯图" role="group">
          <defs>
            <linearGradient id={uid} x2="0" y2="1">
              <stop className="ar-fill" stopOpacity=".22" />
              <stop className="ar-fill" offset="100%" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {(max === min ? [max] : [max, (max + min) / 2, min]).map((v, i) => (
            <g key={i}>
              <line className="ar-gridline" x1="70" x2="654" y1={y(v)} y2={y(v)} />
              <text x="64" y={y(v) + 4} textAnchor="end">
                {Number(v.toPrecision(4))}
              </text>
            </g>
          ))}
          {path && (
            <>
              <path d={path + ' V210 H' + origin + ' Z'} fill={'url(#' + uid + ')'} />
              <path d={path} className="ar-stair" />
            </>
          )}
          {target !== undefined && (
            <g>
              <line className="ar-target" x1="70" x2="654" y1={y(target)} y2={y(target)} />
              <text x="646" textAnchor="end" y={y(target) - 10}>
                目标 {metric(target, unit)}
              </text>
            </g>
          )}
          {rows.map((a, i) => (
            <g key={a.id}>
              {(i === 0 || i === rows.length - 1 || i % Math.ceil(rows.length / 7) === 0) && (
                <text x={x(i)} textAnchor="middle" y={228}>
                  #{a.attemptNo}
                </text>
              )}
              <circle
                role="button"
                tabIndex={0}
                aria-label={'查看 #' + a.attemptNo}
                aria-pressed={selected === a.attemptNo}
                data-result={a.status}
                cx={x(i)}
                cy={a.metricValue === null ? 205 : y(a.metricValue)}
                r={selected === a.attemptNo ? 7 : 4}
                onClick={() => choose(a.attemptNo)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    choose(a.attemptNo);
                  }
                }}
              >
                <title>{'#' + a.attemptNo + ' · ' + states[a.status] + ' · ' + metric(a.metricValue, unit)}</title>
              </circle>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
