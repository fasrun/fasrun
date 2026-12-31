import { downloadWorks } from './work-list-export.js';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Input,
  Select,
  ChevronDown,
  Inbox,
  Search,
  ExecutionSpinner,
  AlertTriangle,
  ChevronRight,
  ConfirmDialog,
  formatDurationChinese,
  WORK_STATUS_META,
  Dialog,
} from '@fasrun/ui';
import type { DetailedWorkModel, ExecutionDetailModel, OrchestrationActions } from './types.js';
import { Badge, Initiator, StatusGlyph, type Row } from './work-list-row.js';

type Popup = { work?: DetailedWorkModel; trigger: HTMLButtonElement; top: number; left: number };
export function useWorkListPopup(filterHeight: number) {
  const [popup, setPopup] = useState<Popup | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  function toggle(trigger: HTMLButtonElement, work?: DetailedWorkModel) {
    if (trigger === popup?.trigger) {
      setPopup(null);
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const height = work ? 258 : filterHeight;
    setPopup({
      trigger,
      ...(work ? { work } : {}),
      left: Math.max(8, rect.right - (work ? 152 : 260)),
      top: rect.bottom + height > window.innerHeight ? Math.max(4, rect.top - height) : rect.bottom + (work ? 4 : 5),
    });
  }
  useEffect(() => {
    if (!popup) return;
    const dismiss = () => setPopup(null);
    const outside = (e: Event) => {
      if (e.target instanceof Node && !panel.current?.contains(e.target) && !popup.trigger.contains(e.target))
        dismiss();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('resize', dismiss);
    document.addEventListener('scroll', outside, true);
    panel.current?.querySelector<HTMLElement>('button,select')?.focus();
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('scroll', outside, true);
    };
  }, [popup]);
  return { popup, setPopup, panel, toggle };
}

export function WorkListSearch({
  searchLabel,
  placeholder,
  query,
  onQuery,
  shortcut,
  testId,
  reset,
  inputRef,
}: {
  searchLabel: string;
  placeholder: string;
  query: string;
  onQuery: (value: string) => void;
  shortcut: string;
  testId: string;
  reset?: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <label className="wl-search field-frame field-search">
      <Search size={15} />
      <Input
        ref={inputRef}
        type="search"
        aria-label={searchLabel}
        data-testid={testId}
        placeholder={placeholder}
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          reset?.();
        }}
      />
      <kbd className="kbd-cap">{shortcut}</kbd>
    </label>
  );
}

export function WorkListOptions({
  grouped,
  onLayoutChange,
  sort,
  onSort,
  filterCount,
  filterOpen,
  toggleFilters,
  query,
  onQuery,
  reset,
  shortcut,
  searchLabel,
  placeholder,
  testId,
  children,
}: {
  grouped: boolean;
  onLayoutChange: (value: boolean) => void;
  sort: string;
  onSort: (value: string) => void;
  filterCount: number;
  filterOpen: boolean;
  toggleFilters: (trigger: HTMLButtonElement) => void;
  query: string;
  onQuery: (value: string) => void;
  reset: () => void;
  shortcut: string;
  searchLabel: string;
  placeholder: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div className="wl-flex wl-options">
      <label className="wl-view">
        <span>布局</span>
        <Select
          aria-label="列表布局"
          value={grouped ? 'grouped' : 'flat'}
          onValueChange={(value) => {
            onLayoutChange(value === 'grouped');
            reset();
          }}
        >
          <option value="grouped">分组</option>
          <option value="flat">平铺</option>
        </Select>
      </label>{' '}
      <label className="wl-sort">
        <span>排序</span>
        <Select
          aria-label="排序方式"
          value={sort}
          onValueChange={(selectedValue) => {
            onSort(selectedValue);
            reset();
          }}
        >
          <option value="default">默认顺序</option>
          {children}
        </Select>
      </label>
      <button className="wl-btn" aria-expanded={filterOpen} onClick={(e) => toggleFilters(e.currentTarget)}>
        筛选{filterCount > 0 && ` (${filterCount})`} <ChevronDown size={14} aria-hidden="true" />
      </button>
      <WorkListSearch {...{ searchLabel, placeholder, query, onQuery, shortcut, testId, reset }} />
    </div>
  );
}

export function WorkGroupHeader({
  columns,
  label,
  count,
  collapsed,
  onToggle,
  status,
  children,
}: {
  columns: number;
  label: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  status: string;
  children?: React.ReactNode;
}) {
  return (
    <tr className="wl-group">
      <th colSpan={columns}>
        <div className="wl-flex">
          <button aria-expanded={!collapsed} onClick={onToggle}>
            <ChevronDown size={13} style={{ transform: collapsed ? 'rotate(-90deg)' : 'none' }} />{' '}
            <StatusGlyph status={status} />
            <span className="wl-group-title">{label}</span> <small>{count}</small>
          </button>
          {children}
        </div>
      </th>
    </tr>
  );
}

export function WorkListEmpty({
  variant,
  title,
  description,
  children,
}: {
  variant: 'initial' | 'cleared' | 'filtered';
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  const Icon = variant === 'initial' ? Inbox : variant === 'cleared' ? CheckCircle2 : Search;
  return (
    <div className="wl-empty" role="status">
      <span
        className="wl-emblem"
        data-tone={variant === 'initial' ? 'brand' : variant === 'cleared' ? 'success' : 'neutral'}
      >
        <Icon aria-hidden="true" strokeWidth={1.7} size={variant === 'filtered' ? 24 : 26} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}

export interface WorkDecision {
  readonly id: string;
  readonly kind: 'waiting_input' | 'needs_human' | 'spec_review' | 'acceptance' | 'merge_approval' | 'code_review';
  readonly createdAt?: string;
  readonly busy?: boolean;
  readonly prompt: string;
  readonly options: readonly { id: string; label: string; danger?: boolean; requireNote?: boolean }[];
  readonly recommended: string | undefined;
  readonly custom: boolean;
  readonly submit: (
    answer: { selectedOptionId: string; freeTextAnswer?: string; confirmedRisk?: boolean } | { freeTextAnswer: string },
  ) => void;
}

export function ExternalLinkIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
    </svg>
  );
}

export function DownloadIcon() {
  return (
    <svg
      aria-hidden="true"
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </svg>
  );
}
const formats = [
  ['csv', 'CSV 表格 (.csv)', '适合在 Excel / 飞书多维表格中做统计'],
  ['json', 'JSON 结构化数据 (.json)', '包含当前阶段与检查摘要'],
  ['md', 'Markdown 周报摘要 (.md)', '按状态分组输出清单'],
] as const;
export function ExportDialog({ rows, close }: { rows: readonly Row[]; close: () => void }) {
  const [format, setFormat] = useState<(typeof formats)[number][0]>('csv');
  const [failed, setFailed] = useState(false);
  return (
    <Dialog
      title="导出工作列表"
      closeLabel="关闭导出"
      className="wl-export"
      onClose={close}
      footer={
        <>
          {failed && <small role="alert">下载失败，请重试</small>}
          <button className="wl-btn wl-end" onClick={close}>
            取消
          </button>
          <button
            className="wl-btn wl-new"
            onClick={() => {
              try {
                downloadWorks(rows, format);
                close();
              } catch {
                setFailed(true);
              }
            }}
          >
            <DownloadIcon />
            确认导出
          </button>
        </>
      }
    >
      {' '}
      <div className="wl-export-body modal-body">
        <div>
          将导出当前已加载且符合筛选条件的 <strong>{rows.length}</strong> 条工作记录。
        </div>
        <div className="wl-formats" role="radiogroup" aria-label="导出格式">
          {formats.map(([value, name, description]) => (
            <label key={value}>
              <input
                type="radio"
                name="format"
                value={value}
                checked={value === format}
                onChange={() => setFormat(value)}
              />
              <span>
                <strong>{name}</strong>
                <small>{description}</small>
              </span>
            </label>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

export function requiresConfirmation(label: string) {
  return /删除|清空|销毁|强制|永久|撤销授权/.test(label);
}

// Preview and execution views must enforce the same note and confirmation rules.
export function useWorkAnswer(d: WorkDecision | undefined) {
  const [editor, setEditor] = useState<string>();
  const [answer, setAnswer] = useState('');
  const [confirm, setConfirm] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const selected = d?.options.find((o) => o.id === editor);
  const open = (id: string) => {
    if (editor !== id) setAnswer('');
    setEditor(editor === id ? undefined : id);
  };
  useEffect(() => {
    if (editor !== undefined) input.current?.focus({ preventScroll: true });
  }, [editor]);
  const submit = (option?: WorkDecision['options'][number], confirmed = false) => {
    if (!d || d.busy || (!option && !d.custom)) return;
    const note = answer.trim();
    if ((!option || option.requireNote) && !note) return;
    if (
      !confirmed &&
      (option?.danger ||
        requiresConfirmation(option?.label ?? '') ||
        ((!option || option.requireNote) && requiresConfirmation(note)))
    ) {
      setEditor(option?.id ?? '');
      setConfirm(true);
      return;
    }
    setConfirm(false);
    if (option)
      d.submit({
        selectedOptionId: option.id,
        ...(option.requireNote ? { freeTextAnswer: note } : {}),
        ...(option.danger ? { confirmedRisk: true } : {}),
      });
    else d.submit({ freeTextAnswer: note });
  };
  const confirmation = confirm && (
    <ConfirmDialog
      title="确认提交方案"
      word="确认"
      onClose={() => setConfirm(false)}
      onConfirm={() => submit(selected, true)}
    >
      {selected?.label ?? answer}
    </ConfirmDialog>
  );
  return { answer, setAnswer, selected, input, editor, open, submit, confirmation };
}

export function DecisionCard({
  decision: d,
  todos,
  stage,
}: {
  stage?: string | undefined;
  decision: WorkDecision;
  todos: (() => void) | undefined;
}) {
  const [choice, setChoice] = useState(d.recommended);
  const [answer, setAnswer] = useState('');
  const [confirm, setConfirm] = useState(false);
  const selected = d.options.find((o) => o.id === choice);
  const custom = d.custom && choice === undefined;
  const letter = (i: number) => String.fromCharCode(65 + i);
  const submit = () => {
    setConfirm(false);
    if (selected)
      d.submit({
        selectedOptionId: selected.id,
        ...(selected.requireNote ? { freeTextAnswer: answer.trim() } : {}),
        ...(selected.danger ? { confirmedRisk: true } : {}),
      });
    else if (custom && answer.trim()) d.submit({ freeTextAnswer: answer.trim() });
  };
  const label = selected?.label ?? answer.trim();
  const risky = selected?.danger || requiresConfirmation(label);
  return (
    <section className="wl-focus" data-tone={d.kind}>
      <strong>
        {d.kind === 'waiting_input' ? (stage ? '需要你回答 · ' + stage : '等待你的澄清确认') : '需要人工干预'}
      </strong>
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
      {(custom || selected?.requireNote) && (
        <textarea
          aria-label="自定义回答"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="输入自定义澄清回答…"
          rows={2}
        />
      )}
      <div className="wl-flex wl-actions">
        <button
          className="wl-primary"
          disabled={!label || (selected?.requireNote && !answer.trim())}
          onClick={() => (risky ? setConfirm(true) : submit())}
        >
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
                    {statuses[s.status]}
                    {'durationMs' in s && s.durationMs !== undefined && ' · ' + formatDurationChinese(s.durationMs)}
                  </small>
                  {s.status !== 'completed' && <ChevronRight size={14} />}
                </button>
                {open && (
                  <pre>
                    {!canViewLogs
                      ? '当前无日志查看权限'
                      : logs.length
                        ? logs.map((log) => '[' + log.timestamp + '] ' + log.message).join('\n')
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

export function ReviewCard({ pr, open }: { pr: Row['work']['reviewPrs'][number]; open: () => void }) {
  const checks = pr.externalChecks;
  const passed = checks.filter((c) => c.status === 'passed').length;
  const allPassed = checks.length > 0 && passed === checks.length;
  const ai = pr.aiBlockingIssuesCount;
  const aiSignal = pr.riskSignals.find((s) => s.name === 'AI 评审意见');
  return (
    <section className="wl-focus" data-tone="review">
      <div className="wl-flex">
        <strong>
          {pr.independentReviewers.length ? '等待独立评审' : '等待评审'} · PR #{pr.prNumber}
        </strong>
        <b className={'wl-end ' + (allPassed ? 'good' : checks.some((c) => c.status === 'failed') ? 'bad' : '')}>
          {checks.length ? (allPassed ? '✓ ' : '') + '检查 ' + passed + '/' + checks.length + ' 通过' : '暂无检查结果'}
        </b>
      </div>
      <p>
        PR #{pr.prNumber}{' '}
        {checks.length ? '检查 ' + passed + '/' + checks.length + (allPassed ? ' 全部通过' : ' 通过') : '暂无检查结果'}
        ，
        {ai !== undefined
          ? ai === 0
            ? 'AI 预审无阻断问题，'
            : 'AI 预审有 ' + ai + ' 个阻断问题，'
          : aiSignal && 'AI 评审意见为 ' + aiSignal.value + '，'}
        {pr.independentReviewers.length ? '等待独立评审人确认' : '等待评审人确认'}。
      </p>
      <div className="wl-flex wl-actions">
        <button disabled title="请在评审详情中按权限处理">
          一键批准并合并
        </button>
        <button onClick={open}>查看评审详情</button>
      </div>
    </section>
  );
}

export function Preview({
  row,
  actions,
  todos,
  decision,
  canViewLogs,
  failedRun,
  context,
}: {
  context?: React.ReactNode;
  row: Row;
  actions: Pick<OrchestrationActions, 'onOpenWorkDetail'> &
    Partial<Pick<OrchestrationActions, 'onOpenExecutionDetail'>>;
  todos: (() => void) | undefined;
  decision: WorkDecision | undefined;
  canViewLogs: boolean;
  failedRun: ExecutionDetailModel | undefined;
}) {
  const { work, run, stage, cost } = row;
  const pendingPr = work.status === 'pending_review' && work.reviewPrs.find((pr) => pr.status === 'pending_review');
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
          <ExternalLinkIcon size={13} />
          打开完整工作详情
        </button>
      </div>
      <div className="wl-detail">
        <div className="wl-flex">
          <h2>{work.title}</h2>
          <Badge work={work} />
        </div>
        <p>{work.summary}</p>
        {context}
        <dl>
          <div>
            <dt>发起人</dt>
            <dd>
              <Initiator name={work.triggerMemberName} memberId={work.triggerMemberId} />
            </dd>
          </div>
          {[
            ['仓库', work.repository],
            [
              '当前阶段',
              row.steps.find((s) => s.status !== 'completed')?.name ?? (row.steps.length ? '已完成' : stage),
            ],
            [run ? '本次成本' : '累计成本', cost],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {work.lastExecutionFailed && (
          <div className="wl-alert wl-flex">
            <AlertTriangle size={14} />
            <span>
              <strong>上次执行失败</strong>
              {failedRun && (
                <>
                  ：{failedRun.code} {canViewLogs && failedRun.failureReason}
                </>
              )}
            </span>
            {!failedRun && <small>暂无关联的失败执行记录</small>}
            {failedRun && canViewLogs && (
              <button className="wl-end" onClick={() => actions.onOpenExecutionDetail?.(failedRun.id)}>
                查看失败日志 →
              </button>
            )}
          </div>
        )}
        {decision ? (
          <DecisionCard key={decision.id} decision={decision} todos={todos} />
        ) : pendingPr ? (
          <ReviewCard pr={pendingPr} open={() => actions.onOpenWorkDetail(work.id, 'review')} />
        ) : (
          <section className="wl-focus" data-tone={review ? 'review' : work.status}>
            <strong>
              {!review && work.status === 'executing' && <ExecutionSpinner inline />}
              {review ? '等待评审' : WORK_STATUS_META[work.status].label}
            </strong>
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
            disabled={!run || !actions.onOpenExecutionDetail}
            data-testid="preview-open-execution-btn"
            onClick={() => run && actions.onOpenExecutionDetail?.(run.id)}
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
