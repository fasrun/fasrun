import { useEffect, useRef, useState } from 'react';
import { ChevronRight, ConfirmDialog, formatDurationChinese, WORK_STATUS_META, X } from '@fasrun/ui';
import type { ExecutionDetailModel, OrchestrationActions } from './types.js';
import { Badge, type Row } from './work-list-row.js';

export interface WorkDecision {
  readonly id: string;
  readonly kind: 'waiting_input' | 'needs_human';
  readonly prompt: string;
  readonly options: readonly { id: string; label: string }[];
  readonly recommended: string | undefined;
  readonly custom: boolean;
  readonly submit: (answer: { selectedOptionId: string } | { freeTextAnswer: string }) => void;
}

export function ExportDialog({ count, total, close }: { count: number; total: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="wl-export-title"
      className="wl-export"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <header className="wl-flex">
          <strong id="wl-export-title">导出工作列表</strong>
          <button className="wl-end" aria-label="关闭导出" onClick={close}>
            <X size={16} />
          </button>
        </header>
        <label>
          导出格式
          <select>
            <option>CSV 表格（.csv）</option>
            <option>JSON 数据（.json）</option>
          </select>
        </label>
        <label>
          导出范围
          <select>
            <option>当前筛选结果（{count} 项）</option>
            <option>当前可见工作（{total} 项）</option>
          </select>
        </label>
        <footer className="wl-flex">
          <small>当前没有工作列表导出授权</small>
          <button className="wl-btn wl-end" onClick={close}>
            取消
          </button>
          <button className="wl-btn" disabled>
            确认导出
          </button>
        </footer>
      </div>
    </dialog>
  );
}

function DecisionCard({ decision: d, todos }: { decision: WorkDecision; todos: (() => void) | undefined }) {
  const [choice, setChoice] = useState(d.recommended ?? d.options[0]?.id);
  const [answer, setAnswer] = useState('');
  const [confirm, setConfirm] = useState(false);
  const selected = d.options.find((o) => o.id === choice);
  const custom = d.custom && choice === undefined;
  const letter = (i: number) => String.fromCharCode(65 + i);
  const submit = () => {
    setConfirm(false);
    if (selected) d.submit({ selectedOptionId: selected.id });
    else if (custom && answer.trim()) d.submit({ freeTextAnswer: answer.trim() });
  };
  const label = selected?.label ?? answer.trim();
  const risky = /删除|清空|销毁|强制|永久|撤销授权/.test(label);
  return (
    <section className="wl-focus" data-tone={d.kind}>
      <strong>{d.kind === 'waiting_input' ? '等待你的澄清确认' : '需要人工处理'}</strong>
      <p>{d.prompt}</p>
      {d.options.map((option, i) => (
        <button
          className="wl-option"
          key={option.id}
          aria-pressed={choice === option.id}
          onClick={() => setChoice(option.id)}
        >
          <b>{letter(i)}</b>
          {option.label}
          {option.id === d.recommended && <small className="wl-end">推荐</small>}
        </button>
      ))}
      {d.custom && (
        <button className="wl-option" aria-pressed={custom} onClick={() => setChoice(undefined)}>
          <b>{letter(d.options.length)}</b>自定义输入回答
        </button>
      )}
      {custom && (
        <textarea
          aria-label="自定义回答"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="输入自定义澄清回答…"
          rows={2}
        />
      )}
      <div className="wl-flex wl-actions">
        <button className="wl-primary" disabled={!label} onClick={() => (risky ? setConfirm(true) : submit())}>
          {custom ? '提交回答' : '提交方案 ' + (selected ? letter(d.options.indexOf(selected)) : '')}
        </button>
        {todos && <button onClick={todos}>前往待我处理</button>}
      </div>
      {confirm && (
        <ConfirmDialog title="确认提交方案" word="确认" onClose={() => setConfirm(false)} onConfirm={submit}>
          {label}
        </ConfirmDialog>
      )}
    </section>
  );
}

const statuses = {
  completed: '已完成',
  running: '执行中',
  waiting: '等待中',
  waiting_input: '等待输入',
  failed: '失败',
  pending: '待执行',
  cancelled: '已取消',
  queued: '排队中',
};
function Timeline({ row, canViewLogs }: { row: Row; canViewLogs: boolean }) {
  const { steps, run, work } = row;
  const [expanded, setExpanded] = useState('');
  return (
    <section className="wl-box wl-steps">
      <div className="wl-flex">
        <strong>{run?.steps.length ? '执行进度' : '计划进度'}</strong>
        {run && (
          <code>
            {run.code} · {run.agentDisplayName} · {run.nodeHostname}
          </code>
        )}
        <small className="wl-end">累计 {formatDurationChinese(work.activeDurationMs)}</small>
      </div>
      {steps.length ? (
        <ol>
          {steps.map((s) => {
            const open = expanded === s.stepId;
            const logs = canViewLogs && run?.steps.length ? run.logs.filter((log) => log.stepName === s.name) : [];
            return (
              <li key={s.stepId} data-step={s.status}>
                <button aria-expanded={open} onClick={() => setExpanded(open ? '' : s.stepId)}>
                  <b>{s.name}</b>
                  <small className="wl-end">
                    {statuses[s.status]}{' '}
                    {'durationMs' in s && s.durationMs !== undefined && formatDurationChinese(s.durationMs)}
                  </small>
                  <ChevronRight size={14} />
                </button>
                {open && (
                  <pre>
                    {!canViewLogs
                      ? '当前无日志查看权限'
                      : logs.length
                        ? logs.map((log) => log.timestamp + ' ' + log.message).join('\n')
                        : '暂无该步骤的日志'}
                  </pre>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p>暂无步骤</p>
      )}
    </section>
  );
}

export function Preview({
  row,
  actions,
  close,
  todos,
  decision,
  canViewLogs,
  failedRun,
}: {
  row: Row;
  actions: OrchestrationActions;
  close: () => void;
  todos: (() => void) | undefined;
  decision: WorkDecision | undefined;
  canViewLogs: boolean;
  failedRun: ExecutionDetailModel | undefined;
}) {
  const { work, run, stage, cost } = row;
  const review = work.status === 'pending_review' || work.status === 'pending_merge' || work.status === 'spec_review';
  return (
    <section className="wl-preview" data-testid="work-list-right-preview" aria-label="工作预览">
      <div className="wl-flex wl-sticky">
        <code>{work.key}</code>
        <span className="wl-level">{work.autonomyLevel}</span>
        <code className="wl-repo">{work.repository}</code>
        <button
          className="wl-btn wl-end"
          data-testid="open-full-work-detail-btn"
          onClick={() => actions.onOpenWorkDetail(work.id, 'spec')}
        >
          ↗ 打开完整工作详情
        </button>
        <button aria-label="关闭分屏" title="关闭分屏 (Esc)" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="wl-detail">
        <div className="wl-flex">
          <h2>{work.title}</h2>
          <Badge work={work} />
        </div>
        <p>{work.summary}</p>
        <dl>
          {[
            ['发起人', work.triggerMemberName],
            ['仓库', work.repository],
            ['当前阶段', stage],
            ['本次成本', cost],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {work.lastExecutionFailed && (
          <div className="wl-alert wl-flex">
            <strong>上次执行失败</strong>
            {failedRun?.code} {canViewLogs && failedRun?.failureReason}
            {!failedRun && <small>暂无关联的失败执行记录</small>}
            {failedRun && canViewLogs && (
              <button className="wl-end" onClick={() => actions.onOpenExecutionDetail(failedRun.id)}>
                查看失败日志 →
              </button>
            )}
          </div>
        )}
        {decision ? (
          <DecisionCard key={decision.id} decision={decision} todos={todos} />
        ) : (
          <section className="wl-focus" data-tone={review ? 'review' : work.status}>
            <strong>{review ? '等待评审' : WORK_STATUS_META[work.status].label}</strong>
            <p>{run?.waitingQuestion?.prompt ?? WORK_STATUS_META[work.status].description}</p>
            <div className="wl-flex wl-actions">
              {review && (
                <>
                  <button disabled title="请在评审详情中按权限处理">
                    一键批准并合并
                  </button>
                  <button onClick={() => actions.onOpenWorkDetail(work.id, 'review')}>查看评审详情</button>
                </>
              )}
              {todos && <button onClick={todos}>前往待我处理</button>}
            </div>
          </section>
        )}
        <div className="wl-jumps">
          <button
            disabled={!run}
            data-testid="preview-open-execution-btn"
            onClick={() => run && actions.onOpenExecutionDetail(run.id)}
          >
            <span>
              执行详情<small>{run?.code ?? '暂无执行'}</small>
            </span>
            <ChevronRight size={14} />
          </button>
          <button onClick={() => actions.onOpenWorkDetail(work.id, 'plan')}>
            <span>
              控制流计划<small>{work.planSteps.length} 步</small>
            </span>
            <ChevronRight size={14} />
          </button>
          <button onClick={() => actions.onOpenWorkDetail(work.id, 'review')}>
            <span>
              评审 PR 链<small>{work.reviewPrs.length} 个 PR</small>
            </span>
            <ChevronRight size={14} />
          </button>
        </div>
        <Timeline row={row} canViewLogs={canViewLogs} />
      </div>
    </section>
  );
}
