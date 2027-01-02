import inspector from './Inspector.module.css';
import { DataTable, Alert, Button, ExecutionSpinner, Terminal, formatDurationChinese } from '@fasrun/ui';
import { AutopilotRatchetView } from '@fasrun/plugin-workflow-react';
import { runModel, stageLabel, sourceLabel } from './run-model.js';
import { RunStatusBadge } from './RunStatus.js';
import { formatRunTokens, runElapsed, runSummary } from './RunInspector.js';
import type { InspectorContext } from './WorkInspector.js';
import type { DetailedWorkModel } from './types.js';

export function cumulativeCost(
  work: DetailedWorkModel,
  runs: InspectorContext['runs'],
  cost: string,
  canViewCost: boolean,
  full = false,
) {
  const visible = runs.filter((run) => canViewCost || (run.callMode ?? work.callMode) === 'personal_subscription');
  const local = full && work.callMode === 'personal_subscription';
  const billing = local ? '本机订阅' : cost;
  if (!visible.length) return { text: billing, title: billing };
  const reported = visible.flatMap(({ tokens }) => (tokens == null ? [] : [tokens]));
  const total = reported.length ? reported.reduce((sum, tokens) => sum + tokens, 0) : undefined;
  const partial = reported.length > 0 && reported.length < runs.length;
  const usage =
    local && total != null && total >= 1000 && total < 999500
      ? Math.round(total / 1000) + 'k tokens'
      : formatRunTokens(total);
  const text = billing + ' · ' + usage + (partial && !local ? '*' : '');
  const exact = total == null ? text : billing + ' · ' + total.toLocaleString() + ' tokens';
  return {
    text,
    title: partial ? exact + '（仅统计已上报用量的 ' + reported.length + ' / ' + runs.length + ' 次执行）' : exact,
  };
}

export function WorkRuns({
  work,
  context,
  stage,
  cost,
  canViewCost,
  openRun,
  onReview,
  onRefresh,
}: {
  onReview?: () => void;
  onRefresh?: () => void;
  work: DetailedWorkModel;
  context: InspectorContext;
  stage: string;
  cost: ReturnType<typeof cumulativeCost>;
  canViewCost: boolean;
  openRun: (id: string) => void;
}) {
  const now = Date.now();
  const rows = context.runs.map((run) => ({
    run,
    elapsed: runElapsed(run, now),
    ...runSummary({ work, run, canViewCost, planned: context.planned, loading: false, failed: false }),
  }));
  const latest = rows[0];
  const experiment = context.experiment;
  const actions = context.experimentActions;
  const panel = experiment ? (
    <AutopilotRatchetView {...experiment} {...actions} {...(onReview ? { onOpenReviewTab: onReview } : {})} />
  ) : context.experimentError ? (
    <Alert tone="warning">
      自动探索记录暂时不可用 <Button onClick={onRefresh}>重试</Button>
    </Alert>
  ) : null;
  if (!latest && panel) return panel;
  if (!latest) return <section className="wi-card wi-empty">暂无执行记录</section>;
  const latestCode = latest.run.executionCode ?? context.latestExecutionCode ?? work.latestExecutionCode ?? '—';
  return (
    <>
      {panel}
      <div className="wi-run-stats">
        <div>
          <dl>
            <dt>执行次数</dt>
            <dd>{rows.length}</dd>
          </dl>
          <small>
            含 {context.repairAttempts ?? rows.filter(({ run }) => run.stageRole === 'ci_repair').length} 次原分支续修
          </small>
        </div>
        <div>
          <dl>
            <dt>累计活跃耗时</dt>
            <dd>
              {work.activeDurationMs > 0
                ? formatDurationChinese(work.activeDurationMs)
                : rows.some((r) => r.elapsed != null)
                  ? formatDurationChinese(rows.reduce((sum, r) => sum + (r.elapsed ?? 0), 0))
                  : '—'}
            </dd>
          </dl>
          <small>{work.activeDurationMs > 0 ? '工作累计活跃时间' : '按已上报执行耗时累计'}</small>
        </div>
        <div>
          <dl>
            <dt>累计用量 / 成本</dt>
            <dd title={cost.title}>{cost.text}</dd>
          </dl>
          <small>{work.callMode === 'personal_subscription' ? '个人订阅 · 不计团队预算' : '团队 API 用量'}</small>
        </div>
        <div>
          <dl>
            <dt>最新执行状态</dt>
            <dd title={latest.run.id}>
              {latestCode}
              <small>
                <span className="wd-sr"> · </span>
                {latest.run.status === 'running' && <ExecutionSpinner inline />}
                {latest.status}
              </small>
            </dd>
          </dl>
        </div>
      </div>
      <div className="wi-run-table">
        <DataTable aria-label="执行记录">
          <thead>
            <tr>
              {[
                '执行编号',
                '阶段角色',
                '状态',
                '执行器 · 节点机器 · 调用方式',
                '止于阶段',
                '耗时',
                '用量 / 成本',
                '开始时间',
                '操作',
              ].map((h) => (
                <th key={h} scope="col" aria-label={h === '操作' ? h : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ run: r, agent, machine, machineTitle, mode, title, usage, usageTitle, elapsed }, index) => {
              const waiting = index === 0 && r.status === 'waiting_input';
              const started = Date.parse(r.startedAt ?? '');
              return (
                <tr key={r.id}>
                  <td>
                    <Button
                      variant="rimless"
                      embedded
                      className="wi-run-link"
                      title={r.id}
                      onClick={() => openRun(r.id)}
                    >
                      {title}
                    </Button>
                  </td>
                  <td>
                    <span className="wi-kind" title={sourceLabel(r.modelSource)}>
                      {r.stageRole ? stageLabel(r.stageRole) : '—'}
                    </span>
                  </td>
                  <td>
                    <RunStatusBadge state={r.status} />
                  </td>
                  <td className="wi-run-machine">
                    <div>
                      <span title={agent}>{r.executorKey === 'agy' ? 'AGY' : agent} ·</span>
                      <code title={machineTitle || machine}>{machine}</code>
                      <span className="wi-run-mode">· {mode}</span>
                    </div>
                    <small className={inspector['truncated']} title={runModel(r).description}>
                      {[runModel(r).description, r.modelSource && sourceLabel(r.modelSource)]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </td>
                  <td>{index === 0 ? stage : r.stageRole ? stageLabel(r.stageRole) : '—'}</td>
                  <td>{elapsed == null ? '—' : formatDurationChinese(elapsed)}</td>
                  <td title={usageTitle}>{usage || '—'}</td>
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
                    <Button
                      variant="rimless"
                      embedded
                      className="wi-open-terminal"
                      title={title + (waiting ? ' 去回答' : ' 执行器')}
                      aria-label={waiting ? '去回答' : '执行器'}
                      onClick={() => openRun(r.id)}
                    >
                      {waiting ? (
                        '去回答'
                      ) : (
                        <>
                          <Terminal size={13} className="wi-terminal" />
                          打开终端
                        </>
                      )}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      </div>
    </>
  );
}
