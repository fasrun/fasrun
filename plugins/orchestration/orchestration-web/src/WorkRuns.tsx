import { Fragment, useState } from 'react';
import { Check, ChevronDown, Info, Terminal, XCircle, formatDurationChinese } from '@fasrun/ui';
import { RunIds, RunLogs } from './RunDetails.js';
import { runElapsed, runSummary } from './RunInspector.js';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';

export function WorkRuns({
  work,
  context,
  stage,
  cost,
  canViewCost,
  openRun,
}: {
  work: DetailedWorkModel;
  context: InspectorContext;
  stage: string;
  cost: string;
  canViewCost: boolean;
  openRun: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState<string>();
  const now = Date.now();
  const rows = context.runs.map((run) => ({
    run,
    elapsed: runElapsed(run, now),
    ...runSummary({ work, run, canViewCost, planned: context.planned, loading: false, failed: false }),
  }));
  const latest = rows[0];
  if (!latest) return <section className="wi-card wi-empty">暂无执行记录</section>;
  return (
    <>
      <dl className="wi-run-stats">
        <div>
          <dt>执行次数</dt>
          <dd>{rows.length}</dd>
        </div>
        <div>
          <dt>累计耗时</dt>
          <dd>
            {rows.some((r) => r.elapsed != null)
              ? formatDurationChinese(rows.reduce((sum, r) => sum + (r.elapsed ?? 0), 0))
              : '—'}
          </dd>
        </div>
        <div>
          <dt>累计成本</dt>
          <dd>{cost}</dd>
        </div>
        <div>
          <dt>当前</dt>
          <dd title={latest.title}>{'执行 #' + latest.run.attemptNumber + ' · ' + latest.status}</dd>
        </div>
      </dl>
      <div className="wi-run-table">
        <table aria-label="执行记录">
          <thead>
            <tr>
              {['执行', '状态', '执行器 · 机器', '止于阶段', '耗时', '成本', '开始于', '操作'].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ run: r, agent, machine, mode, status, title, usage, elapsed }, index) => {
              const show = expanded === r.id;
              const started = Date.parse(r.startedAt ?? '');
              return (
                <Fragment key={r.id}>
                  <tr>
                    <td>
                      <button className="wi-run-link" title={r.id} onClick={() => openRun(r.id)}>
                        {title}
                      </button>
                    </td>
                    <td>
                      <span className="wi-run-status" data-state={r.status}>
                        {r.status === 'failed' ? (
                          <XCircle size={13} />
                        ) : r.status === 'completed' ? (
                          <Check size={13} />
                        ) : null}
                        {status}
                      </span>
                    </td>
                    <td>
                      {agent}
                      {machine && (
                        <>
                          {' '}
                          · <code title={r.nodeCode ?? undefined}>{machine}</code>
                        </>
                      )}{' '}
                      · {mode}
                    </td>
                    <td>{index === 0 && work.phase === 'execution' ? stage : '—'}</td>
                    <td>{elapsed == null ? '—' : formatDurationChinese(elapsed)}</td>
                    <td>{usage || '—'}</td>
                    <td title={r.startedAt ?? undefined}>
                      {Number.isFinite(started)
                        ? new Date(started).toLocaleTimeString('zh-CN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })
                        : '—'}
                    </td>
                    <td>
                      <div className="wi-run-buttons">
                        <button onClick={() => openRun(r.id)}>
                          <Terminal size={13} className="wi-terminal" />
                          查看终端
                        </button>
                        <button
                          aria-label={title + ' 编号与日志'}
                          title="编号与日志"
                          aria-expanded={show}
                          onClick={() => setExpanded(show ? undefined : r.id)}
                        >
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {(show || r.status === 'queued') && (
                    <tr>
                      <td colSpan={8}>
                        <RunIds run={r} context={context} />
                        {show && <RunLogs run={r} context={context} />}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="wi-run-note">
        <Info size={14} />
        每次执行是一次独立尝试，失败或取消后重新执行会生成新的执行编号。工作本身的状态取最新一次执行。
      </div>
    </>
  );
}
