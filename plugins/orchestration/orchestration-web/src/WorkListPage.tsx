import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
  WORK_STATUS_META,
  formatCostDisplay,
  formatDurationChinese,
} from '@fasrun/ui';
import type {
  DetailedWorkModel,
  ExecutionDetailModel,
  OrchestrationActions,
  OrchestrationStateSnapshot,
} from './types.js';
import { workListStyles } from './work-list-styles.js';

export interface WorkListPageProps {
  readonly state: OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
  readonly memberName?: string;
  readonly pendingIds?: readonly string[];
  readonly canViewCost?: boolean;
  readonly openTodos?: () => void;
}

const tabs = {
  action_needed: '待我处理',
  executing: '执行中',
  review: '待评审',
  completed: '已完成',
  failed: '最近执行失败',
  all: '全部',
};
type Tab = keyof typeof tabs;
const pageSize = 10;

function rowData(work: DetailedWorkModel, run: ExecutionDetailModel | undefined, allowed: boolean) {
  const cents = allowed && run?.callMode === 'team_api' ? run.costCents : undefined;
  const cost =
    run?.callMode === 'personal_subscription'
      ? '订阅'
      : cents === undefined
        ? '—'
        : formatCostDisplay({ callMode: 'team_api', costCents: cents }).displayText;
  const steps = run?.steps.length ? run.steps : work.planSteps;
  const active = steps.findIndex((s) => s.status !== 'completed');
  const stage = steps.length
    ? (active === -1 ? '已完成' : (steps[active]?.name ?? '—')) +
      ' ' +
      (active === -1 ? steps.length : active + 1) +
      '/' +
      steps.length
    : '—';
  const shortStage =
    active < 0
      ? stage
      : {
          running: '执行',
          waiting_input: '等待',
          failed: '失败',
          cancelled: '取消',
          queued: '排队',
          pending: '待执行',
          waiting: '等待',
          completed: '完成',
        }[steps[active]?.status ?? 'pending'] +
        ' ' +
        (active + 1) +
        '/' +
        steps.length;
  const checks = work.reviewPrs.flatMap((pr) => pr.externalChecks);
  const failed = checks.filter((c) => c.status === 'failed').length;
  const passed = checks.filter((c) => c.status === 'passed').length;
  const check = failed
    ? '× ' + failed + ' 项未通过'
    : checks.length
      ? (passed === checks.length ? '✓ ' : '') + passed + '/' + checks.length
      : '—';
  return {
    work,
    run,
    steps,
    stage,
    shortStage,
    cents,
    cost,
    check,
    checkTone: failed ? 'bad' : checks.length && passed === checks.length ? 'good' : '',
  };
}
type Row = ReturnType<typeof rowData>;
function Badge({ work }: { work: DetailedWorkModel }) {
  const info = WORK_STATUS_META[work.status];
  return (
    <span
      className="wl-badge"
      data-fasrun-status-layer="work"
      data-fasrun-status={work.status}
      data-tone={info.tone}
      title={info.description}
    >
      {info.label}
    </span>
  );
}
function Failure({ work }: { work: DetailedWorkModel }) {
  return work.lastExecutionFailed ? (
    <span className="wl-fail" data-testid={'work-failed-hint-' + work.key}>
      最近一次执行失败
    </span>
  ) : null;
}
function Preview({
  row,
  actions,
  close,
  todos,
}: {
  row: Row;
  actions: OrchestrationActions;
  close: () => void;
  todos: (() => void) | undefined;
}) {
  const { work, run, cost, stage, steps } = row;
  return (
    <section className="wl-preview" data-testid="work-list-right-preview" aria-label="工作预览">
      <div className="wl-flex">
        <code>{work.key}</code>
        <button
          className="wl-end"
          data-testid="open-full-work-detail-btn"
          onClick={() => actions.onOpenWorkDetail(work.id, 'spec')}
        >
          ↗ 打开完整工作详情
        </button>
        <button aria-label="关闭分屏" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <h2>
        {work.title} <Badge work={work} />
      </h2>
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
        <div className="wl-alert">
          <strong>最近一次执行失败</strong> {run?.failureReason}
        </div>
      )}
      <p>{work.summary}</p>
      {run?.waitingQuestion && <p className="wl-alert">{run.waitingQuestion.prompt}</p>}
      <div className="wl-flex wl-actions">
        {todos && (
          <button className="wl-primary" onClick={todos}>
            前往待我处理
          </button>
        )}
        {run && (
          <button data-testid="preview-open-execution-btn" onClick={() => actions.onOpenExecutionDetail(run.id)}>
            查看执行详情
          </button>
        )}
        <button onClick={() => actions.onOpenWorkDetail(work.id, 'plan')}>查看控制流计划</button>
        <button onClick={() => actions.onOpenWorkDetail(work.id, 'review')}>查看评审 PR 链</button>
      </div>
      <div className="wl-box wl-steps">
        <strong>{run?.steps.length ? '执行进度' : '计划进度'}</strong>
        {run && (
          <p>
            {run.code} · {run.agentDisplayName} · {run.nodeHostname} · {formatDurationChinese(run.durationMs)}
          </p>
        )}
        {steps.length ? (
          <ol>
            {steps.map((s) => (
              <li key={s.stepId} data-step={s.status}>
                <b>{s.name}</b>
                <small>
                  {
                    {
                      completed: '已完成',
                      running: '执行中',
                      waiting: '等待中',
                      waiting_input: '等待输入',
                      failed: '失败',
                      pending: '待执行',
                      cancelled: '已取消',
                      queued: '排队中',
                    }[s.status]
                  }{' '}
                  {'durationMs' in s && s.durationMs !== undefined && formatDurationChinese(s.durationMs)}
                </small>
              </li>
            ))}
          </ol>
        ) : (
          <p>暂无步骤</p>
        )}
      </div>
    </section>
  );
}

type Popup = { work?: DetailedWorkModel; trigger: HTMLButtonElement; top: number; left: number };
export function WorkListPage({
  state,
  actions,
  memberName,
  pendingIds = [],
  canViewCost = false,
  openTodos,
}: WorkListPageProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [mine, setMine] = useState(Boolean(memberName));
  const [repo, setRepo] = useState('');
  const [sort, setSort] = useState('default');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState('');
  const [lastOpened, setLastOpened] = useState('');
  const [popup, setPopup] = useState<Popup | null>(null);
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef({ top: 0, left: 0 });
  const table = useRef<HTMLDivElement>(null);
  const pending = new Set(pendingIds);
  const personal = state.works.filter((w) => pending.has(w.id) || w.triggerMemberName === memberName);
  const scoped = mine ? personal : state.works;
  const matches = (w: DetailedWorkModel, t: Tab) =>
    ({
      all: true,
      action_needed: pending.has(w.id) || w.status === 'waiting_input' || w.status === 'needs_human',
      executing: w.status === 'executing' || w.status === 'checking',
      review: ['spec_review', 'pending_review', 'pending_merge'].includes(w.status),
      completed: w.status === 'completed',
      failed: w.lastExecutionFailed,
    })[t];
  const runs = new Map(state.executions.map((r) => [r.id, r]));
  const search = query.trim().toLowerCase();
  const rows = scoped
    .filter(
      (w) =>
        matches(w, tab) &&
        (!repo || repo === w.repository) &&
        [w.key, w.title, w.repository, w.triggerMemberName].some((v) => v.toLowerCase().includes(search)),
    )
    .map((w) => {
      const run = runs.get(w.latestExecutionId);
      return rowData(w, run?.workId === w.id ? run : undefined, canViewCost);
    });
  if (sort === 'cost' && canViewCost) rows.sort((a, b) => (b.cents ?? -1) - (a.cents ?? -1));
  const index = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  const offset = index * pageSize;
  const visible = rows.slice(offset, offset + pageSize);
  const active = rows.find((r) => r.work.id === preview);
  const checked = visible.filter((r) => selected.includes(r.work.id));
  const all = visible.length > 0 && checked.length === visible.length;
  function reset() {
    setPage(0);
    setSelected([]);
    setPreview('');
  }
  function open(id: string) {
    scroll.current = { top: root.current?.closest('main')?.scrollTop ?? 0, left: table.current?.scrollLeft ?? 0 };
    setPopup(null);
    setLastOpened(id);
    setPreview(id);
  }
  function close() {
    setPreview('');
    requestAnimationFrame(() => {
      const main = root.current?.closest('main');
      if (main) main.scrollTop = scroll.current.top;
      if (table.current) table.current.scrollLeft = scroll.current.left;
      root.current?.querySelector<HTMLElement>('[data-return="true"]')?.focus({ preventScroll: true });
    });
  }
  function toggle(trigger: HTMLButtonElement, work?: DetailedWorkModel) {
    if (trigger === popup?.trigger) {
      setPopup(null);
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const height = work ? 130 : 225;
    setPopup({
      trigger,
      ...(work ? { work } : {}),
      left: Math.max(8, rect.right - (work ? 194 : 260)),
      top: rect.bottom + height > window.innerHeight ? Math.max(4, rect.top - height) : rect.bottom + 5,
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
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (preview) {
      root.current?.querySelector<HTMLElement>('.wl-preview button')?.focus();
    }
  }, [preview]);
  const menuWork = popup?.work;
  const controls = (
    <div className="wl-flex wl-controls">
      <div className="wl-tabs">
        {(Object.keys(tabs) as Tab[]).map((t) => (
          <button
            key={t}
            data-testid={'work-filter-' + t}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              reset();
            }}
          >
            {tabs[t]}
            <span>{scoped.filter((w) => matches(w, t)).length}</span>
          </button>
        ))}
      </div>
      <div className="wl-flex">
        <div className="wl-scope">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              disabled={v && !memberName}
              aria-pressed={mine === v}
              onClick={() => {
                setMine(v);
                setRepo('');
                reset();
              }}
            >
              {v ? '我的' : '全部'}
            </button>
          ))}
        </div>
        {!active && (
          <>
            <label className="wl-search">
              <Search size={15} />
              <input
                type="search"
                aria-label="搜索工作"
                data-testid="work-list-search"
                placeholder="搜索编号、标题、仓库"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  reset();
                }}
              />
            </label>
            <button className="wl-btn" aria-expanded={!!popup && !menuWork} onClick={(e) => toggle(e.currentTarget)}>
              <SlidersHorizontal size={14} />
              筛选{(repo || sort !== 'default') && ' ·'}
            </button>
          </>
        )}
      </div>
    </div>
  );
  return (
    <div
      className="wl"
      data-testid="page-work-list"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (popup) {
          e.stopPropagation();
          setPopup(null);
          popup.trigger.focus();
        } else if (active) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <style>{workListStyles}</style>
      <div className={active ? 'wl-split' : ''} data-testid="work-list-split-pane">
        <div className="wl-left" data-testid="work-list-left-pane">
          <header className="wl-flex">
            <div>
              <h1 className="wl-heading">工作列表</h1>
              <div className="wl-sub" title="我的包含我发起的工作和分派给我的待办">
                {!active && <>统计口径 · {state.teamName} · </>}我的 {personal.length} 项 · 全部 {state.works.length} 项
              </div>
            </div>
            {!active && (
              <span className="wl-end" title="当前没有工作列表导出授权">
                <button disabled className="wl-btn" aria-label="导出（当前没有工作列表导出授权）">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    aria-hidden="true"
                  >
                    <path d="M8 1v9m-4-4 4 4 4-4M2 10v4h12v-4" />
                  </svg>
                  导出
                </button>
              </span>
            )}
          </header>
          {controls}
          {active ? (
            <div className="wl-box">
              {rows.map(({ work, stage, check, cost }, position) => (
                <button
                  className="wl-compact"
                  aria-pressed={work.id === preview}
                  data-testid={'work-row-' + work.key}
                  key={work.id}
                  onClick={() => {
                    if (Math.floor(position / pageSize) !== index) setSelected([]);
                    setPage(Math.floor(position / pageSize));
                    setLastOpened(work.id);
                    setPreview(work.id);
                  }}
                >
                  <span className="wl-flex">
                    <code>{work.key}</code>
                    <b>{work.title}</b>
                    <span className="wl-end">
                      <Badge work={work} />
                    </span>
                  </span>
                  <span className="wl-sub">
                    {stage} · {check} · {cost} <Failure work={work} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              {checked.length > 0 && (
                <div className="wl-flex wl-batch">
                  <b>已选 {checked.length} 项</b>
                  {['指派给…', '批量重试', '加入评审队列', '暂停'].map((label) => (
                    <button disabled key={label}>
                      {label}
                    </button>
                  ))}
                  <button onClick={() => setSelected([])}>
                    <X size={13} />
                    取消选择
                  </button>
                  <small>暂不支持批量操作，暂停请进入执行详情</small>
                </div>
              )}
              <div className="wl-box">
                <div className="wl-table" ref={table} role="region" aria-label="工作清单" tabIndex={0}>
                  <table>
                    <colgroup>
                      {[42, undefined, 110, 168, 118, 76, 94, 88, 42].map((width, i) => (
                        <col key={i} style={{ width }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <th>
                          <input
                            type="checkbox"
                            aria-label="全选本页"
                            disabled={!visible.length}
                            checked={all}
                            ref={(el) => {
                              if (el) el.indeterminate = checked.length > 0 && !all;
                            }}
                            onChange={() => setSelected(all ? [] : visible.map((r) => r.work.id))}
                          />
                        </th>
                        {['工作', '状态', '阶段', '检查', '成本', '发起人', '更新', '操作'].map((label) => (
                          <th key={label}>{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map(({ work, stage, shortStage, steps, cost, check, checkTone }, i) => {
                        const id = work.id;
                        const picked = selected.includes(id);
                        return (
                          <tr
                            key={id}
                            data-testid={'work-row-' + work.key}
                            data-picked={picked}
                            onClick={(e) => {
                              if (e.target instanceof Element && !e.target.closest('button,input')) open(id);
                            }}
                          >
                            <td>
                              <input
                                type="checkbox"
                                aria-label={'选择 ' + work.key}
                                checked={picked}
                                onChange={() =>
                                  setSelected(picked ? selected.filter((v) => v !== id) : [...selected, id])
                                }
                              />
                            </td>
                            <td>
                              <button className="wl-title" data-return={id === lastOpened} onClick={() => open(id)}>
                                {work.title}
                              </button>
                              <div className="wl-meta">
                                <button
                                  data-testid={i === 0 ? 'open-full-work-detail-btn' : undefined}
                                  title="打开完整工作详情"
                                  onClick={() => actions.onOpenWorkDetail(id, 'spec')}
                                >
                                  <code>{work.key}</code>
                                </button>{' '}
                                · {work.repository} · {work.autonomyLevel} <Failure work={work} />
                              </div>
                            </td>
                            <td>
                              <Badge work={work} />
                            </td>
                            <td>
                              <div className="wl-stage">
                                <span>
                                  {steps.map((step) => (
                                    <i key={step.stepId} data-step={step.status} title={step.name} />
                                  ))}
                                </span>
                                <small title={stage}>{shortStage}</small>
                              </div>
                            </td>
                            <td className={checkTone}>{check}</td>
                            <td>{cost}</td>
                            <td>
                              <span className="wl-avatar">{work.triggerMemberName.slice(0, 1)}</span>
                              {work.triggerMemberName}
                            </td>
                            <td title="暂无工作更新时间">—</td>
                            <td>
                              <button
                                className="wl-dots"
                                aria-label={work.key + ' 更多操作'}
                                aria-expanded={menuWork?.id === id}
                                onClick={(e) => toggle(e.currentTarget, work)}
                              >
                                •••
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!visible.length && (
                  <p role="status" className="wl-empty">
                    当前范围暂无匹配的工作{' '}
                    <button
                      onClick={() => {
                        setQuery('');
                        setRepo('');
                        setSort('default');
                        setTab('all');
                        setMine(false);
                        reset();
                      }}
                    >
                      查看全部
                    </button>
                  </p>
                )}
                <footer className="wl-flex">
                  第 {rows.length ? offset + 1 : 0}–{offset + visible.length} 项，共 {rows.length} 项 · 点击行打开分屏
                  <button
                    className="wl-btn wl-end"
                    disabled={!index}
                    onClick={() => {
                      setPage(index - 1);
                      setSelected([]);
                    }}
                  >
                    <ChevronLeft size={13} />
                    上一页
                  </button>
                  <button
                    className="wl-btn"
                    disabled={offset + pageSize >= rows.length}
                    onClick={() => {
                      setPage(index + 1);
                      setSelected([]);
                    }}
                  >
                    下一页
                    <ChevronRight size={13} />
                  </button>
                </footer>
              </div>
            </>
          )}
        </div>
        {active && (
          <Preview
            key={active.work.id}
            row={active}
            actions={actions}
            close={close}
            todos={pending.has(active.work.id) ? openTodos : undefined}
          />
        )}
      </div>
      {popup && (
        <div
          className="wl-box wl-pop"
          ref={panel}
          style={{ top: popup.top, left: popup.left, width: menuWork ? 194 : 260 }}
        >
          {menuWork ? (
            <>
              <button onClick={() => open(menuWork.id)}>打开分屏预览</button>
              <button
                onClick={() => {
                  setPopup(null);
                  actions.onOpenWorkDetail(menuWork.id, 'spec');
                }}
              >
                打开完整工作详情
              </button>
              <button
                onClick={() => {
                  setPopup(null);
                  popup.trigger.focus();
                  if (!navigator.clipboard) {
                    setNotice('请手动复制编号 ' + menuWork.key);
                    return;
                  }
                  void navigator.clipboard.writeText(menuWork.key).then(
                    () => setNotice('已复制 ' + menuWork.key),
                    () => setNotice('请手动复制编号 ' + menuWork.key),
                  );
                }}
              >
                复制编号 {menuWork.key}
              </button>
            </>
          ) : (
            <>
              <label>
                仓库筛选
                <select
                  value={repo}
                  onChange={(e) => {
                    setRepo(e.target.value);
                    reset();
                  }}
                >
                  <option value="">全部仓库</option>
                  {Array.from(new Set(scoped.map((w) => w.repository))).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                排序方式
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    reset();
                  }}
                >
                  <option value="default">默认顺序</option>
                  <option disabled>优先级（暂无数据）</option>
                  <option disabled>等待时长（暂无数据）</option>
                  <option disabled>更新时间（暂无数据）</option>
                  <option value="cost" disabled={!canViewCost}>
                    团队 API 成本从高到低
                  </option>
                </select>
              </label>
              <button
                onClick={() => {
                  setSort('default');
                  setRepo('');
                  reset();
                }}
              >
                重置筛选
              </button>
            </>
          )}
        </div>
      )}
      {notice && (
        <div className="wl-notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
