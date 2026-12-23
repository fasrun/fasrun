import { Select } from '@fasrun/ui';
import { useEffect, useRef, useState } from 'react';
import { TODO_CHANNEL_LABELS, type TodoItem, type TodoStatus, type TodoKind } from '@fasrun/plugin-entry-common';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  MessageCircleQuestion,
  Search,
  Sparkles,
  X,
} from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot, WorkbenchWorkSummary } from './types.js';
import { todoInboxStyles } from './todo-inbox-styles.js';

type TodoWork = Pick<WorkbenchWorkSummary, 'id' | 'key' | 'teamName' | 'repository' | 'triggerMemberName'>;
export interface TodoInboxPageProps {
  readonly state: Pick<WorkbenchStateSnapshot, 'orgName' | 'teamName' | 'todos'> & { works: readonly TodoWork[] };
  readonly actions: Pick<WorkbenchActions, 'resolveTodo'>;
  readonly externalFeedback?: boolean;
  readonly memberId?: string;
  readonly canDecide?: boolean;
  readonly getExecution?: ((id: string) => string | undefined) | undefined;
  readonly onOpenWork?: ((id: string) => void) | undefined;
}

const tabs = { pending: '待处理', completed: '已处理', invalidated: '已失效' } as const;
const statuses = Object.keys(tabs) as TodoStatus[];
const labels: Record<TodoKind, string> = {
  needs_human: '需人处理',
  waiting_input: '等待输入',
  code_review: '待评审',
  spec_review: '待评审',
  plugin_review: '待评审',
  acceptance: '待验收',
  merge_approval: '合并审批',
  release_approval: '发布审批',
  policy_confirm: '策略确认',
  work_transfer: '工作转交',
};
const phrases = ['同意按推荐执行，请留意监控', '已同步相关方知悉', '优先保障稳定性，合入后回归观察 15 分钟'];
type Draft = { option?: string; note?: string };
function recommended(todo: TodoItem) {
  const { options, recommendedOptionId } = todo.decisionCard;
  return options.find((o) => o.id === recommendedOptionId) ?? options.find((o) => o.recommended);
}
function deadline(todo: TodoItem) {
  return todo.deadlineAt ? Date.parse(todo.deadlineAt) : Infinity;
}
function duration(ms: number) {
  const minutes = Math.floor(Math.max(0, ms) / 60000);
  if (minutes >= 1440) return Math.floor(minutes / 1440) + ' 天 ' + Math.floor((minutes % 1440) / 60) + ' 小时';
  if (minutes >= 60) return Math.floor(minutes / 60) + ' 小时 ' + (minutes % 60) + ' 分';
  return minutes ? minutes + ' 分' : '不到 1 分钟';
}
function Timing({ todo, now }: { todo: TodoItem; now: number }) {
  const remaining = deadline(todo) - now;
  const overdue = remaining < 0;
  return (
    <span className={'sla-pill' + (overdue ? ' overdue' : '')}>
      <Clock size={12} />
      {overdue
        ? '已超时 ' + duration(-remaining)
        : '等待 ' +
          duration(now - Date.parse(todo.createdAt)) +
          (Number.isFinite(remaining) ? ' · 剩余 ' + duration(remaining) : '')}
    </span>
  );
}

export function TodoInboxPage({
  state,
  actions,
  externalFeedback,
  memberId,
  canDecide,
  getExecution,
  onOpenWork,
}: TodoInboxPageProps) {
  const [tab, setTab] = useState<TodoStatus>('pending');
  const [filter, setFilter] = useState('全部');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('urgency');
  const [compact, setCompact] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [feedback, setFeedback] = useState('');
  const [now, setNow] = useState(Date.now);
  const list = useRef<HTMLDivElement>(null);
  const submitted = useRef(new Set<string>());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);
  useEffect(() => {
    function navigate(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing ||
        !['j', 'k'].includes(event.key.toLowerCase())
      )
        return;
      if (
        document.querySelector('dialog[open],[role="dialog"],[aria-modal="true"]') ||
        document.activeElement?.closest('input,textarea,select,[contenteditable=true]')
      )
        return;
      const cards = Array.from(list.current?.querySelectorAll<HTMLElement>('article') ?? []);
      if (!cards.length) return;
      const i = cards.findIndex((card) => card.contains(document.activeElement));
      const next =
        event.key.toLowerCase() === 'j'
          ? Math.min(i + 1, cards.length - 1)
          : i < 0
            ? cards.length - 1
            : Math.max(i - 1, 0);
      event.preventDefault();
      cards[next]?.focus({ preventScroll: true });
      cards[next]?.scrollIntoView({ block: 'nearest' });
    }
    document.addEventListener('keydown', navigate);
    return () => document.removeEventListener('keydown', navigate);
  }, []);
  const pending = state.todos.filter((t) => t.status === 'pending');
  const isPending = tab === 'pending';
  const types = [...new Set(['全部', '需人处理', '等待输入', '待评审', ...pending.map((t) => labels[t.kind])])];
  const works = new Map(state.works.map((w) => [w.id, w]));
  const keyword = query.trim().toLowerCase();
  const visible = state.todos
    .filter((t) => {
      if (t.status !== tab || (isPending && filter !== '全部' && labels[t.kind] !== filter)) return false;
      const work = works.get(t.workId);
      return (
        !keyword ||
        [t.title, work?.key, work?.repository, work?.teamName].some((s) => s?.toLowerCase().includes(keyword))
      );
    })
    .sort((a, b) => {
      if (isPending && sort === 'wait') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (sort === 'urgency' && isPending) {
        const diff = b.escalationLevel - a.escalationLevel || deadline(a) - deadline(b);
        if (diff) return diff;
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  function switchTab(status: TodoStatus) {
    setTab(status);
    setFilter('全部');
    setQuery('');
  }
  function allowed(todo: TodoItem) {
    return todo.status === 'pending' && !!canDecide && !!memberId && todo.assigneeMemberIds.includes(memberId);
  }
  function submit(todo: TodoItem, option: string | undefined, note: string) {
    if (!allowed(todo) || submitted.current.has(todo.id) || (!option && !note)) return;
    const input = {
      todoId: todo.id,
      ...(option ? { selectedOptionId: option } : {}),
      ...(note ? { freeTextAnswer: note } : {}),
      adoptedRecommendation: !!option && option === recommended(todo)?.id,
    };
    if (externalFeedback) return actions.resolveTodo(input);
    submitted.current.add(todo.id);
    try {
      actions.resolveTodo(input);
      setFeedback('已提交「' + todo.title + '」');
    } catch {
      submitted.current.delete(todo.id);
      setFeedback('提交失败，请稍后重试。');
    }
  }
  const filtered = !!keyword || filter !== '全部';
  return (
    <div className="todo-inbox" data-testid="page-todo-inbox">
      <style>{todoInboxStyles}</style>
      <header className="page-header">
        <div>
          <div className="ph-title-row">
            <h1 className="ph-h1">待我处理</h1>
          </div>
          <div className="ph-sub">
            {state.orgName} · {state.teamName} · 等待你决定的事项和审批（按 J / K 切换）
          </div>
        </div>
      </header>
      <div className="toolbar">
        <div className="tb-left">
          <div role="tablist" aria-label="待办状态" className="seg-group">
            {statuses.map((status, index) => (
              <button
                key={status}
                role="tab"
                aria-selected={tab === status}
                tabIndex={tab === status ? 0 : -1}
                aria-controls="todo-items"
                id={'todo-tab-' + status}
                className={'seg-tab' + (tab === status ? ' active' : '')}
                onClick={() => switchTab(status)}
                onKeyDown={(event) => {
                  const keys: Record<string, number> = {
                    ArrowLeft: (index + 2) % 3,
                    ArrowRight: (index + 1) % 3,
                    Home: 0,
                    End: 2,
                  };
                  const next = statuses[keys[event.key] ?? -1];
                  if (next) {
                    event.preventDefault();
                    switchTab(next);
                    document.getElementById('todo-tab-' + next)?.focus();
                  }
                }}
              >
                {tabs[status]} <span className="seg-cnt">{state.todos.filter((t) => t.status === status).length}</span>
              </button>
            ))}
          </div>
          {isPending && (
            <>
              <span className="tb-sep" />
              <div className="type-filters">
                {types.map((type) => (
                  <button
                    key={type}
                    className={'tf-pill' + (filter === type ? ' active' : '')}
                    aria-pressed={filter === type}
                    onClick={() => setFilter(type)}
                  >
                    {type}{' '}
                    <span>
                      {type === '全部' ? pending.length : pending.filter((t) => labels[t.kind] === type).length}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="tb-right">
          <div className="search-box">
            <Search size={14} />
            <input
              aria-label="搜索待办"
              placeholder="搜索编号、标题、仓库…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="清除搜索" onClick={() => setQuery('')}>
                <X size={13} />
              </button>
            )}
          </div>
          <Select
            className="sort-select"
            aria-label="待办排序"
            value={isPending ? sort : 'updated'}
            onValueChange={(selectedValue) => setSort(selectedValue)}
            hidden={!isPending}
          >
            <option value="urgency">紧迫度优先</option>
            <option value="wait">等待最久</option>
            <option value="updated">最近更新</option>
          </Select>
          {isPending && (
            <div className="seg-group density">
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  className={'seg-tab' + (value === compact ? ' active' : '')}
                  aria-pressed={value === compact}
                  onClick={() => {
                    setCompact(value);
                    setExpanded({});
                  }}
                >
                  {value ? '紧凑' : '展开'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {feedback && (
        <div className="ev-box" role="status" data-testid="todo-feedback-banner">
          {feedback}
        </div>
      )}
      <div className="card-stack" role="tabpanel" id="todo-items" aria-labelledby={'todo-tab-' + tab} ref={list}>
        {!visible.length && (
          <div className="inbox-zero">
            <span className="iz-icon">{filtered ? <Search /> : <CheckCircle2 />}</span>
            <strong>{filtered ? '没有符合条件的事项' : '暂无' + tabs[tab] + '事项'}</strong>
            {filtered && (
              <button className="btn btn-outline btn-sm" onClick={() => switchTab(tab)}>
                清除筛选条件
              </button>
            )}
          </div>
        )}
        {visible.map((todo) => (
          <TodoCard
            key={todo.id}
            todo={todo}
            work={works.get(todo.workId)}
            execution={getExecution?.(todo.workId)}
            now={now}
            onOpenWork={onOpenWork}
            compact={compact && isPending}
            expanded={!!expanded[todo.id]}
            toggle={() => setExpanded((prev) => ({ ...prev, [todo.id]: !prev[todo.id] }))}
            editable={allowed(todo)}
            draft={drafts[todo.id] ?? {}}
            update={(patch) => setDrafts((prev) => ({ ...prev, [todo.id]: { ...prev[todo.id], ...patch } }))}
            submit={submit}
          />
        ))}
      </div>
    </div>
  );
}

interface CardProps {
  todo: TodoItem;
  work: TodoWork | undefined;
  execution: string | undefined;
  now: number;
  onOpenWork: TodoInboxPageProps['onOpenWork'];
  compact: boolean;
  expanded: boolean;
  toggle: () => void;
  editable: boolean;
  draft: Draft;
  update: (patch: Draft) => void;
  submit: (todo: TodoItem, option: string | undefined, note: string) => void;
}

function Resolution({ todo, drawer = false }: { todo: TodoItem; drawer?: boolean }) {
  const payload = todo.resolutionPayload;
  const decision =
    payload?.selectedLabel ?? todo.decisionCard.options.find((opt) => opt.id === payload?.selectedOptionId)?.label;
  const when = todo.resolvedAt ? new Date(todo.resolvedAt).toLocaleString('zh-CN', { hour12: false }) : '';
  if (todo.status === 'invalidated')
    return (
      <div className="blocker-strip" data-testid={drawer ? undefined : 'todo-invalidated-info-' + todo.id}>
        <strong>失效原因</strong>
        {todo.decisionCard.blockingReason || '待办已失效，无需操作。'} {when}
      </div>
    );
  return (
    <div className="blocker-strip resolution" data-testid={drawer ? undefined : 'todo-resolved-info-' + todo.id}>
      <div>
        <strong>处理结论 </strong>
        已由 {todo.resolvedByName ?? '协作成员'}
        {todo.resolvedChannel ? ' 在 ' + TODO_CHANNEL_LABELS[todo.resolvedChannel] : ''} 处理{when && ' · ' + when}
      </div>
      {typeof decision === 'string' && <strong>{decision}</strong>}
      {typeof payload?.freeTextAnswer === 'string' && <div>补充说明 {payload.freeTextAnswer}</div>}
    </div>
  );
}

function Choices({
  todo,
  draft,
  update,
  editable,
  selected,
  inDrawer,
}: {
  todo: TodoItem;
  draft: Draft;
  update: CardProps['update'];
  editable: boolean;
  selected: string | undefined;
  inDrawer: boolean;
}) {
  const card = todo.decisionCard;
  const rec = recommended(todo);
  const input = useRef<HTMLInputElement>(null);
  // Keep the footer in place between pointerdown and click when the input loses focus.
  const [showPhrases, setShowPhrases] = useState(false);
  return (
    <>
      {card.options.length > 0 && (
        <div role="radiogroup" aria-label="可选处理方案" className="opt-group">
          {card.options.map((option) => (
            <label key={option.id} className={'opt-card' + (option.id === selected ? ' selected' : '')}>
              <input
                type="radio"
                name={(inDrawer ? 'drawer-opt-' : 'todo-opt-') + todo.id}
                value={option.id}
                checked={option.id === selected}
                disabled={!editable}
                onChange={() => update({ option: option.id })}
              />
              <span className="opt-body">
                <span className="opt-top">
                  <span className="opt-label">{option.label}</span>
                  {option.id === rec?.id && <span className="rec-badge">Agent 推荐</span>}
                </span>
                {option.id === rec?.id && card.recommendationReason && (
                  <span className="opt-reason">{card.recommendationReason}</span>
                )}
              </span>
            </label>
          ))}
        </div>
      )}
      {editable && card.allowFreeTextAnswer && (
        <div className="note-wrap">
          <input
            ref={input}
            onFocus={() => setShowPhrases(true)}
            className="note-input"
            aria-label="补充说明或自由回答"
            placeholder="补充说明或自由回答（可选）"
            data-testid={(inDrawer ? 'drawer-reply-' : 'todo-reply-input-') + todo.id}
            value={draft.note ?? ''}
            onChange={(event) => update({ note: event.target.value })}
          />
          {showPhrases && (
            <div className="quick-phrases">
              {phrases.map((text) => (
                <button
                  key={text}
                  className="qp-chip"
                  onClick={() => {
                    update({ note: [draft.note?.trim(), text].filter(Boolean).join(' ') });
                    input.current?.focus();
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function TodoCard({
  todo,
  work,
  execution,
  now,
  compact,
  expanded,
  toggle,
  editable,
  draft,
  update,
  submit,
  onOpenWork,
}: CardProps) {
  const [changesOpen, setChangesOpen] = useState(true);
  const [context, setContext] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = todo.status === 'pending';
  const changes = todo.changeSummarySinceLastView;
  const rec = recommended(todo);
  const selected = draft.option ?? rec?.id ?? todo.decisionCard.options[0]?.id;
  const note = todo.decisionCard.allowFreeTextAnswer ? (draft.note?.trim() ?? '') : '';
  const adopt = !!selected && selected === rec?.id;
  const tone = todo.kind === 'needs_human' ? 'human' : todo.kind === 'waiting_input' ? 'wait' : 'review';
  const bar = !pending ? (todo.status === 'completed' ? 'done' : 'void') : todo.escalationLevel ? 'l1' : tone;
  const key = work?.key ?? todo.title.match(/^[A-Za-z]+-\d+/)?.[0];
  const summary = key && todo.title.startsWith(key + ' · ') ? todo.title.slice(key.length + 3) : todo.title;
  const title = summary.replace(/^(需人处理|澄清确认|独立评审)：/, '');
  const channels = Array.from(new Set(['工作台', ...todo.externalCardRefs.map((r) => TODO_CHANNEL_LABELS[r.channel])]));
  function open() {
    setContext(true);
    dialog.current?.showModal();
  }
  const heading = (
    <div className="dc-title-wrap">
      {key && <span className="id-chip">{key}</span>}
      <button className="dc-title-btn" onClick={open}>
        {title}
      </button>
      {compact && !expanded && pending && todo.escalationLevel > 0 && (
        <span className="pill pill-danger">L{todo.escalationLevel} 升级</span>
      )}
    </div>
  );
  const meta = work && (
    <div className="dc-head-meta">
      {work.teamName} · <span className="repo">{work.repository}</span> ·{' '}
      <span className="mini-av" aria-hidden>
        {work.triggerMemberName[0]}
      </span>
      触发人 {work.triggerMemberName}
      {execution && (
        <button className="exec-link" title="查看最新执行上下文" onClick={open}>
          {execution}
        </button>
      )}
    </div>
  );
  const category = <span className={'pill pill-' + tone}>{labels[todo.kind]}</span>;
  const badges = pending ? (
    <>
      {category}
      {todo.escalationLevel > 0 && (
        <span className="pill pill-danger">
          <AlertTriangle size={12} />L{todo.escalationLevel} 升级待办
        </span>
      )}
      <Timing todo={todo} now={now} />
    </>
  ) : (
    <span className={'pill ' + (todo.status === 'completed' ? 'pill-ok' : 'pill-muted')}>{tabs[todo.status]}</span>
  );
  const blocker = (
    <div className={'blocker-strip ' + (tone === 'wait' ? 'tone-wait' : tone === 'human' ? 'tone-danger' : '')}>
      {tone === 'wait' ? (
        <MessageCircleQuestion size={15} />
      ) : tone === 'human' ? (
        <AlertTriangle size={15} />
      ) : (
        <Eye size={15} />
      )}
      <span>
        <strong>阻塞原因：</strong>
        {todo.decisionCard.blockingReason}
      </span>
    </div>
  );
  function choices(inDrawer: boolean) {
    return (
      <Choices todo={todo} draft={draft} update={update} editable={editable} selected={selected} inDrawer={inDrawer} />
    );
  }
  function submitButton(inDrawer: boolean) {
    return editable ? (
      <button
        className="btn btn-primary"
        disabled={!selected && !note}
        data-testid={(inDrawer ? 'drawer-submit-' : adopt ? 'todo-adopt-btn-' : 'todo-submit-btn-') + todo.id}
        onClick={() => {
          if (inDrawer) dialog.current?.close();
          submit(todo, selected, note);
        }}
      >
        {adopt ? <Sparkles size={14} /> : <CheckCircle2 size={14} />}
        {adopt ? '采纳推荐并继续' : selected ? '提交所选方案' : '提交回答'}
      </button>
    ) : (
      <span>仅供查看</span>
    );
  }
  const link = work && onOpenWork && (
    <button className="btn btn-outline btn-sm" onClick={() => onOpenWork(work.id)}>
      查看关联工作
    </button>
  );
  return (
    <article
      className={'dec-card bar-' + bar}
      data-testid={'todo-card-' + todo.id}
      tabIndex={-1}
      aria-label={todo.title}
    >
      {!pending ? (
        <div className="dc-inner">
          <div className="dc-head-top">
            {heading}
            <div className="dc-head-right">
              {badges}
              {todo.status === 'invalidated' && link ? (
                link
              ) : (
                <button className="btn btn-outline btn-xs" onClick={open}>
                  查看关联上下文
                </button>
              )}
            </div>
          </div>
          {meta}
          <Resolution todo={todo} />
        </div>
      ) : compact && !expanded ? (
        <div className="compact-row">
          <div className="cr-left">
            {heading}
            <div className="dc-head-meta">
              {work && (
                <>
                  {work.teamName} · <span className="repo">{work.repository}</span> ·{' '}
                </>
              )}
              <Timing todo={todo} now={now} />
            </div>
          </div>
          <div className="cr-right">
            {category}
            {rec && (
              <span className="rec-summary-pill" title={rec.label}>
                ✦ {rec.label}
              </span>
            )}
            {editable && rec && (
              <button
                className="btn btn-primary btn-xs"
                data-testid={'todo-adopt-btn-' + todo.id}
                onClick={() => submit(todo, rec.id, note)}
              >
                采纳推荐
              </button>
            )}
            <button className="btn btn-outline btn-xs" onClick={toggle}>
              展开详情 <ChevronDown size={12} />
            </button>
          </div>
        </div>
      ) : (
        <div className="dc-inner">
          <div className="dc-head-top">
            {heading}
            <div className="dc-head-right">
              {badges}
              {compact && (
                <button className="btn btn-ghost btn-xs" onClick={toggle}>
                  收起
                </button>
              )}
              <button className="btn btn-ghost btn-xs" onClick={open}>
                <Eye size={13} />
                查看上下文
              </button>
            </div>
          </div>
          {meta}
          {blocker}
          {changes.length > 0 && (
            <div className="delta-card">
              <button className="delta-head" aria-expanded={changesOpen} onClick={() => setChangesOpen(!changesOpen)}>
                <span>
                  <span className="new-tag">NEW</span> 自上次查看以来的变化摘要（{changes.length} 条）
                </span>
                <span>{changesOpen ? '收起' : '展开'}</span>
              </button>
              {changesOpen && (
                <ul className="delta-list">
                  {changes.map((c, i) => (
                    <li key={i}>{c.summary}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {choices(false)}
          <div className="dc-footer">
            <div className="dc-foot-left">
              {submitButton(false)}
              <button className="btn btn-ghost" onClick={open}>
                查看上下文
              </button>
            </div>
            <span className="channels">{channels.join(' · ')}</span>
          </div>
        </div>
      )}
      <dialog
        className="todo-context fr-drawer-motion"
        aria-label="待办上下文"
        ref={dialog}
        onClose={() => {
          if (!dialog.current?.open) setContext(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        {context && (
          <div className="drawer-panel">
            <div className="drawer-head">
              <div className="dc-title-wrap">
                {key && <span className="id-chip">{key}</span>}
                <strong>决策上下文</strong>
              </div>
              <button className="icon-btn" aria-label="关闭上下文" onClick={() => dialog.current?.close()}>
                <X size={16} />
              </button>
            </div>
            <div className="drawer-body">
              <h2>{title}</h2>
              <div className="dc-title-wrap">{badges}</div>
              {work && (
                <div className="ev-box">
                  {work.teamName} · {work.repository}
                  <br />
                  触发人 {work.triggerMemberName}
                  {execution && ' · 最新执行 ' + execution}
                </div>
              )}
              {pending ? blocker : <Resolution drawer todo={todo} />}
              {changes.length > 0 && (
                <div className="ev-box">
                  <strong>变化记录</strong>
                  {changes.map((change, i) => (
                    <p key={i}>
                      {new Date(change.timestamp).toLocaleString('zh-CN')} · {change.summary}
                    </p>
                  ))}
                </div>
              )}
              {pending && choices(true)}
              <div className="ev-box">
                <strong>关联渠道</strong>
                <p>{channels.join(' · ')}</p>
                {todo.externalCardRefs.map(
                  (r, i) =>
                    r.repo && (
                      <div key={i}>
                        {r.repo}
                        {r.issueNumber && ' #' + r.issueNumber}
                      </div>
                    ),
                )}
              </div>
            </div>
            <div className="drawer-foot">
              {link}
              {pending && submitButton(true)}
            </div>
          </div>
        )}
      </dialog>
    </article>
  );
}
