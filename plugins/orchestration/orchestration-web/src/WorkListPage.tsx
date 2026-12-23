import { Select } from '@fasrun/ui';
import { Badge, Initiator, rowData } from './work-list-row.js';
import { Preview, ExportDialog, type WorkDecision } from './WorkListPanels.js';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, X, PanelLeft, List, Users, UserCheck } from '@fasrun/ui';
import type { DetailedWorkModel, OrchestrationActions, OrchestrationStateSnapshot } from './types.js';
import { workListStyles } from './work-list-styles.js';

export interface WorkListPageProps {
  readonly state: OrchestrationStateSnapshot;
  readonly actions: Pick<OrchestrationActions, 'onOpenWorkDetail'> &
    Partial<Pick<OrchestrationActions, 'onOpenExecutionDetail'>>;
  readonly headerAction?: React.ReactNode;
  readonly memberId?: string;
  readonly memberName?: string;
  readonly canViewLogs?: boolean;
  readonly getDecision?: (id: string) => WorkDecision | undefined;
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
  all: '全部状态',
};
type Tab = keyof typeof tabs;
const pageSize = 10;

function Failure({ work }: { work: DetailedWorkModel }) {
  return work.lastExecutionFailed ? (
    <span className="wl-fail" data-testid={'work-failed-hint-' + work.key}>
      最近一次执行失败
    </span>
  ) : null;
}
type Popup = { work?: DetailedWorkModel; trigger: HTMLButtonElement; top: number; left: number };
export function WorkListPage({
  state,
  actions,
  memberName,
  memberId,
  headerAction,
  pendingIds = [],
  getDecision,
  canViewLogs = false,
  canViewCost = false,
  openTodos,
}: WorkListPageProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [mine, setMine] = useState(Boolean(memberName && !memberId));
  const [showExport, setShowExport] = useState(false);
  const [level, setLevel] = useState('');
  const [onlyFailed, setOnlyFailed] = useState(false);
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
  const personal = state.works.filter(
    (w) => pending.has(w.id) || (memberId ? w.triggerMemberId === memberId : w.triggerMemberName === memberName),
  );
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
        (!level || w.autonomyLevel === level) &&
        (!onlyFailed || w.lastExecutionFailed) &&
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
  const split = !!preview;
  const active = split ? (rows.find((r) => r.work.id === preview) ?? rows[0]) : undefined;
  const failedRun = active?.work.lastExecutionFailed
    ? state.executions
        .filter((e) => e.workId === active.work.id && e.status === 'failed')
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
    : undefined;
  const filters = [
    { label: level && '分级：' + level, remove: () => setLevel('') },
    { label: repo && '仓库：' + repo, remove: () => setRepo('') },
    { label: onlyFailed ? '仅看最近一次执行失败' : '', remove: () => setOnlyFailed(false) },
    { label: sort === 'cost' ? '按成本排序' : '', remove: () => setSort('default') },
  ].filter((f) => f.label);
  function clearFilters() {
    setLevel('');
    setOnlyFailed(false);
    setSort('default');
    setRepo('');
    reset();
  }
  function restore() {
    clearFilters();
    setQuery('');
    setMine(Boolean(memberName && !memberId));
    setTab('all');
    setPreview('');
  }
  function choose(position: number) {
    const row = rows[position];
    if (!row) return;
    if (Math.floor(position / pageSize) !== index) setSelected([]);
    setPage(Math.floor(position / pageSize));
    setLastOpened(row.work.id);
    setPreview(row.work.id);
  }

  const checked = visible.filter((r) => selected.includes(r.work.id));
  const all = visible.length > 0 && checked.length === visible.length;
  function reset() {
    setPage(0);
    setSelected([]);
  }
  function open(id: string) {
    scroll.current = { top: root.current?.closest('main')?.scrollTop ?? 0, left: table.current?.scrollLeft ?? 0 };
    setPopup(null);
    setLastOpened(id);
    setPreview(id);
  }
  function close() {
    if (active) {
      setPage(Math.floor(rows.indexOf(active) / pageSize));
      setLastOpened(active.work.id);
    }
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
    const height = work ? 130 : 340;
    setPopup({
      trigger,
      ...(work ? { work } : {}),
      left: Math.max(8, rect.right - (work ? 220 : 260)),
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
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (split && !root.current?.contains(document.activeElement)) {
      root.current?.querySelector<HTMLElement>('.wl-preview button')?.focus({ preventScroll: true });
    }
  }, [split, active?.work.id]);
  useEffect(() => {
    if (split) root.current?.querySelector('.wl-compact[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [split, active?.work.id]);
  const menuWork = popup?.work;
  const scope = (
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
          {!split && (v ? <UserCheck size={14} /> : <Users size={14} />)}
          {v ? '我的' : '全部'}
        </button>
      ))}
    </div>
  );
  const controls = (
    <div className="wl-flex wl-controls">
      <div className="wl-tabs" role="group" aria-label={mine ? '我的工作状态' : '全部可见工作状态'}>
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
        {!split && scope}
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
          {!split && (
            <button className="wl-btn" aria-expanded={!!popup && !menuWork} onClick={(e) => toggle(e.currentTarget)}>
              <SlidersHorizontal size={14} />
              筛选{filters.length > 0 && ' ' + filters.length}
            </button>
          )}
        </>
      </div>
    </div>
  );
  return (
    <div
      className="wl"
      data-testid="page-work-list"
      ref={root}
      onKeyDown={(e) => {
        if (
          showExport ||
          (e.target instanceof Element && e.target.closest('[role=dialog]')) ||
          (e.target instanceof HTMLTextAreaElement && e.key !== 'Escape')
        )
          return;
        if (split && active && ['ArrowDown', 'ArrowUp'].includes(e.key) && !(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          choose((rows.indexOf(active) + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
          return;
        }
        if (e.key !== 'Escape') return;
        if (popup) {
          e.stopPropagation();
          setPopup(null);
          popup.trigger.focus();
        } else if (split) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <style>{workListStyles}</style>
      {showExport && <ExportDialog count={rows.length} total={state.works.length} close={() => setShowExport(false)} />}
      <div className={split ? 'wl-split' : ''} data-testid="work-list-split-pane">
        <div className="wl-left" data-testid="work-list-left-pane">
          <header className="wl-flex">
            <div>
              <div className="wl-flex">
                <h1 className="wl-heading">工作列表</h1>
                {!split && <span className="wl-team">{state.teamName}</span>}
              </div>
              <div className="wl-sub">
                可见工作 <b>{state.works.length}</b> 项 · 我的 <b>{personal.length}</b> 项{' '}
                {!split && (
                  <span className="wl-help">
                    <button
                      aria-label="哪些工作属于我的？"
                      aria-describedby="wl-scope-help"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          e.currentTarget.blur();
                        }
                      }}
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 11v6M12 7v2" />
                      </svg>
                    </button>
                    <span role="tooltip" id="wl-scope-help">
                      我发起或需要我处理的工作，都在「我的」里。
                    </span>
                  </span>
                )}
              </div>
            </div>
            {split ? (
              scope
            ) : (
              <span className="wl-end wl-flex">
                {headerAction}
                <span className="wl-view">
                  <button aria-pressed="true" onClick={() => setPreview('')}>
                    <List size={14} />
                    列表
                  </button>
                  <button aria-pressed="false" disabled={!rows.length} onClick={() => open(visible[0]?.work.id ?? '')}>
                    <PanelLeft size={14} />
                    分屏
                  </button>
                </span>
                <button className="wl-btn" onClick={() => setShowExport(true)}>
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
          {filters.length > 0 && (
            <div className="wl-flex wl-chips">
              {filters.map((f) => (
                <button
                  key={f.label}
                  onClick={() => {
                    f.remove();
                    reset();
                  }}
                >
                  {f.label}
                  <X size={12} />
                </button>
              ))}
              <button onClick={clearFilters}>清除全部筛选</button>
            </div>
          )}
          {split ? (
            <div className="wl-rail">
              {!rows.length && (
                <button className="wl-btn" onClick={restore}>
                  恢复默认视图
                </button>
              )}
              {rows.map(({ work, shortStage, check, cost }, position) => (
                <button
                  className="wl-compact"
                  aria-pressed={work.id === active?.work.id}
                  data-testid={'work-row-' + work.key}
                  key={work.id}
                  onClick={() => choose(position)}
                >
                  <span className="wl-flex">
                    <code>{work.key}</code>
                    <span className="wl-level">{work.autonomyLevel}</span>
                    <span className="wl-end">
                      <Badge work={work} />
                    </span>
                  </span>
                  <b>{work.title}</b>
                  <span className="wl-flex wl-sub">
                    {shortStage} · 检查 {check} · {cost}{' '}
                    {work.lastExecutionFailed && (
                      <span className="wl-fail wl-end" data-testid={'work-failed-hint-' + work.key}>
                        上次失败
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              {checked.length > 0 && (
                <div className="wl-flex wl-batch">
                  <b>已选 {checked.length} 项</b>
                  {['指派负责人', '批量重试', '加入评审队列', '暂停'].map((label) => (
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
                      {[42, undefined, 112, 146, 82, 86, 106, 92, 74].map((width, i) => (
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
                              </button>{' '}
                              <span className="wl-level">{work.autonomyLevel}</span>
                              <div className="wl-meta">
                                <button
                                  data-testid={i === 0 ? 'open-full-work-detail-btn' : undefined}
                                  title="打开完整工作详情"
                                  onClick={() => actions.onOpenWorkDetail(id, 'spec')}
                                >
                                  <code>{work.key}</code>
                                </button>{' '}
                                · {work.repository} <Failure work={work} />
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
                            <td>
                              <span className={cost === '订阅' ? 'wl-subscription' : undefined}>{cost}</span>
                            </td>
                            <td>
                              <Initiator name={work.triggerMemberName} />
                            </td>
                            <td title="暂无工作更新时间">—</td>
                            <td>
                              <div className="wl-row-actions">
                                <button
                                  title="分屏预览"
                                  aria-label={work.key + ' 分屏预览'}
                                  className="wl-dots wl-preview-btn"
                                  onClick={() => open(id)}
                                >
                                  <PanelLeft size={14} />
                                </button>
                                <button
                                  className="wl-dots"
                                  title="更多操作"
                                  aria-label={work.key + ' 更多操作'}
                                  aria-expanded={menuWork?.id === id}
                                  onClick={(e) => toggle(e.currentTarget, work)}
                                >
                                  <svg
                                    aria-hidden="true"
                                    width="15"
                                    height="15"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.75"
                                  >
                                    {[5, 12, 19].map((cx) => (
                                      <circle key={cx} cx={cx} cy="12" r="1" />
                                    ))}
                                  </svg>
                                </button>
                              </div>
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
                    <button className="wl-btn" onClick={restore}>
                      恢复默认视图{' '}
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
        {split && !active && (
          <div className="wl-empty" role="status">
            暂无匹配的工作 <button onClick={close}>关闭分屏</button>
          </div>
        )}
        {active && (
          <Preview
            key={active.work.id}
            row={active}
            decision={getDecision?.(active.work.id)}
            canViewLogs={canViewLogs}
            failedRun={failedRun}
            actions={actions}
            close={close}
            todos={pending.has(active.work.id) ? openTodos : undefined}
          />
        )}
      </div>
      {popup && (
        <div
          className="wl-box wl-pop"
          data-row-menu={!!menuWork}
          ref={panel}
          style={{ top: popup.top, left: popup.left, width: menuWork ? 220 : 260 }}
        >
          {menuWork ? (
            <>
              <button onClick={() => open(menuWork.id)}>分屏预览</button>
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
                分级
                <Select
                  value={level}
                  onValueChange={(selectedValue) => {
                    setLevel(selectedValue);
                    reset();
                  }}
                >
                  <option value="">全部分级</option>
                  {['L1', 'L2', 'L3'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </label>
              <label>
                仓库筛选
                <Select
                  value={repo}
                  onValueChange={(selectedValue) => {
                    setRepo(selectedValue);
                    reset();
                  }}
                >
                  <option value="">全部仓库</option>
                  {Array.from(new Set(scoped.map((w) => w.repository))).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </label>
              <label>
                排序方式
                <Select
                  value={sort}
                  onValueChange={(selectedValue) => {
                    setSort(selectedValue);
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
                </Select>
              </label>
              <label className="wl-only">
                <input
                  type="checkbox"
                  checked={onlyFailed}
                  onChange={(e) => {
                    setOnlyFailed(e.target.checked);
                    reset();
                  }}
                />
                仅看最近一次执行失败
              </label>
              <button onClick={clearFilters}>重置筛选 </button>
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
