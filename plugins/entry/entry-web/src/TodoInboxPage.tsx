import { TicketBadge } from '@fasrun/ui';
import { useEffect, useRef, useState } from 'react';
import { TODO_CHANNEL_LABELS, type TodoItem, type TodoKind } from '@fasrun/plugin-entry-common';
import {
  ArrowDownUp,
  House,
  MessageSquare,
  GitBranch,
  Eye,
  UserCheck,
  CheckCircle2,
  RefreshCw,
  Check,
  ConfirmDialog,
  SlideOverDrawer,
  Button,
  ChevronDown,
  Clock,
  Search,
  Sparkles,
  X,
} from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot, WorkbenchWorkSummary } from './types.js';
import { InboxSplitter } from './InboxSplitter.js';
import { todoInboxStyles } from './todo-inbox-styles.js';

type TodoWork = Pick<WorkbenchWorkSummary, 'id' | 'key' | 'teamName' | 'repository' | 'triggerMemberName'> & {
  title?: string;
  latestExecutionCode?: string | null | undefined;
  latestRun?: { executionCode?: string; attemptNumber: number } | undefined;
  externalTicketKey?: string | null | undefined;
  externalTicketLabel?: string | null | undefined;
  externalTicketProvider?: string | null | undefined;
  externalUrl?: string | null | undefined;
};
export interface TodoInboxPageProps {
  readonly state: Pick<WorkbenchStateSnapshot, 'orgName' | 'teamName' | 'todos'> & { works: readonly TodoWork[] };
  readonly actions: Pick<WorkbenchActions, 'resolveTodo'>;
  readonly externalFeedback?: boolean;
  readonly memberId?: string;
  readonly canDecide?: boolean;
  readonly renderContext?: (id: string) => React.ReactNode;
  readonly onNotifications?: () => void;
  readonly onReload?: () => void;
  readonly getExecution?: ((id: string) => string | undefined) | undefined;
  readonly onOpenWork?: ((id: string, tab?: 'executions') => void) | undefined;
}

const sorts = { urgency: '按紧急', updated: '按最新', wait: '等待最久' } as const;
const week = 7 * 24 * 60 * 60 * 1000;
const emptyActionStyle = { height: 30, padding: '0 11px', fontSize: 12, borderRadius: 7 };
function resolvedTime(todo: TodoItem) {
  return Date.parse(todo.resolvedAt ?? todo.updatedAt);
}
function historyTime(todo: TodoItem, now: number) {
  const time = resolvedTime(todo);
  if (now - time < 60000) return '刚刚';
  const date = new Date(time);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    two(date.getMonth() + 1) + '-' + two(date.getDate()) + ' ' + two(date.getHours()) + ':' + two(date.getMinutes())
  );
}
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
  const minutes = Math.max(1, Math.floor(ms / 60000));
  if (minutes >= 1440) return Math.floor(minutes / 1440) + ' 天';
  if (minutes >= 60) return Math.floor(minutes / 60) + ' 小时';
  return minutes + ' 分钟';
}
function elapsed(todo: TodoItem, now: number) {
  const ms = now - Date.parse(todo.createdAt);
  return ms < 60000 ? '刚刚' : duration(ms) + '前';
}
function Timing({ todo, now, brief = false }: { todo: TodoItem; now: number; brief?: boolean }) {
  const remaining = deadline(todo) - now;
  const overdue = remaining <= 0;
  const soon = remaining <= 3 * 3600000;
  return (
    <span className={'sla-pill' + (overdue ? ' overdue' : soon ? ' soon' : '')}>
      {(!brief || soon) && <Clock size={12} />}
      {!brief && todo.remindedAt && '已提醒 · '}
      {overdue
        ? '已超时'
        : Number.isFinite(remaining)
          ? (brief ? '剩 ' : '剩余 ') + duration(remaining)
          : '等待 ' + duration(now - Date.parse(todo.createdAt))}
      {!brief && todo.escalationLevel > 0 && ' · L' + todo.escalationLevel + ' 升级待办'}
    </span>
  );
}
function Tag({ kind }: { kind: TodoKind }) {
  const Icon =
    kind === 'needs_human'
      ? UserCheck
      : kind === 'waiting_input'
        ? MessageSquare
        : kind === 'acceptance'
          ? CheckCircle2
          : Eye;
  return (
    <span className="ib-tag" data-kind={kind}>
      <Icon size={12} />
      {labels[kind]}
    </span>
  );
}
function shortRepo(w?: TodoWork) {
  return w?.repository?.split('/').at(-1) || '—';
}
function workNumber(t: TodoItem, w?: TodoWork) {
  const code = t.executionCode ?? w?.latestExecutionCode ?? w?.latestRun?.executionCode;
  const key = [t.workKey ?? w?.key ?? '—', t.todoCode].filter(Boolean).join(' · ');
  return code && ['waiting_input', 'needs_human', 'code_review', 'merge_approval', 'acceptance'].includes(t.kind)
    ? key + ' · ' + code
    : key;
}
function sourceName(t: TodoItem, w?: TodoWork) {
  if (t.kind === 'waiting_input' && w?.latestRun) return '执行 #' + w.latestRun.attemptNumber + ' 提问';
  return t.title.includes(' · ') ? t.title.split(' · ')[0] : t.title && t.title !== w?.title ? t.title : labels[t.kind];
}
export function TodoInboxPage({
  state,
  actions,
  externalFeedback,
  memberId,
  canDecide,
  getExecution,
  renderContext,
  onNotifications,
  onReload,
  onOpenWork,
}: TodoInboxPageProps) {
  const [historyOpen, setHistoryOpen] = useState(true);
  const [olderOpen, setOlderOpen] = useState(false);
  const [historyId, setHistoryId] = useState('');
  const [filter, setFilter] = useState('全部');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<keyof typeof sorts>('urgency');

  const [current, setCurrent] = useState(() => new URLSearchParams(window.location.search).get('todo') ?? '');
  const [context, setContext] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; action: 'submit' | 'replace' }>();
  const search = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const lastPosition = useRef(0);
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
  const pending = state.todos.filter((t) => t.status === 'pending');
  const filtered = filter !== '全部' || Boolean(query.trim());
  const cleared = pending.length === 0 && !filtered;
  const types = [
    ...new Set(['全部', '待评审', '待验收', '等待输入', '需人处理', ...pending.map((t) => labels[t.kind])]),
  ];
  const works = new Map(state.works.map((w) => [w.id, w]));
  const inExecutor = (item: TodoItem) =>
    !!onOpenWork &&
    item.status === 'pending' &&
    (item.kind === 'waiting_input' || item.kind === 'needs_human') &&
    !item.gateId?.startsWith('intake:') &&
    !!(works.get(item.workId)?.latestRun || item.executionCode || item.gateId?.startsWith('waiting_input:'));

  const keyword = query
    .trim()
    .toLowerCase()
    .replace(/^run-(?=\d)/, 'exe-');
  const matches = state.todos.filter((t) => {
    if (filter !== '全部' && labels[t.kind] !== filter) return false;
    const work = works.get(t.workId);
    return (
      !keyword ||
      [
        t.title,
        t.workId,
        t.workKey,
        t.executionCode,
        t.todoCode,
        t.externalTicketKey,
        t.externalTicketLabel,
        work?.externalTicketKey,
        work?.externalTicketLabel,
        t.decisionCard.blockingReason,
        work?.key,
        work?.latestExecutionCode,
        work?.latestRun?.executionCode,
        work?.title,
        work?.repository,
        work?.teamName,
      ].some((s) => s?.toLowerCase().includes(keyword))
    );
  });
  const history = matches.filter((t) => t.status !== 'pending').sort((a, b) => resolvedTime(b) - resolvedTime(a));
  const recent = history.filter((t) => resolvedTime(t) >= now - week);
  const visibleHistory = olderOpen ? history : recent;
  const historyIndex = historyOpen ? visibleHistory.findIndex((t) => t.id === historyId) : -1;
  const isPending = historyIndex < 0;
  const visible = matches
    .filter((t) => t.status === 'pending')
    .sort((a, b) => {
      if (sort === 'wait') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (sort === 'urgency') {
        const diff = b.escalationLevel - a.escalationLevel || deadline(a) - deadline(b);
        if (diff) return diff;
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  function resetSelection() {
    setHistoryId('');
    setCurrent('');
    lastPosition.current = 0;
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
      ...(todo.decisionCard.options.some((o) => o.id === option && o.danger) ? { confirmedRisk: true } : {}),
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

  const position = visible.findIndex((t) => t.id === current);
  const pendingIndex = position >= 0 ? position : Math.max(0, Math.min(visible.length - 1, lastPosition.current));
  const index = isPending ? pendingIndex : historyIndex;
  const activeList = isPending ? visible : visibleHistory;
  const todo = activeList[index];
  const work = todo && works.get(todo.workId);
  const routeToChat = todo && inExecutor(todo);
  const ticket = todo?.externalCardRefs?.find((ref) => ref.channel === 'github');
  const chat = todo?.externalCardRefs?.some((ref) => ref.channel === 'feishu');
  const issueLink =
    ticket?.issueNumber && ticket.repo && /^[\w.-]+\/[\w.-]+$/.test(ticket.repo)
      ? 'https://github.com/' + ticket.repo + '/issues/' + ticket.issueNumber
      : undefined;
  const ticketLink = issueLink ?? (work?.externalUrl?.startsWith('https://') ? work.externalUrl : undefined);
  const ticketKey = ticket?.externalObjectId?.match(/^[A-Z][A-Z0-9_]*-\d+$/i)?.[0];
  const issueNumber = ticket?.issueNumber ?? ticketLink?.match(/\/issues\/(\d+)(?:[/?#]|$)/)?.[1];
  const ticketLabel = ticketKey ? '工单 ' + ticketKey : issueNumber ? '工单 #' + issueNumber : '工单';
  const channels = [...(chat ? ['飞书消息'] : []), ...(ticket || ticketLink ? [ticketLabel] : [])];
  const draft = todo ? (drafts[todo.id] ?? {}) : {};
  const choice = todo?.decisionCard.options.find((o) => o.id === draft.option);
  const rec = todo && recommended(todo);
  const note = choice?.requireNote || todo?.decisionCard.allowFreeTextAnswer ? (draft.note?.trim() ?? '') : '';
  const update = (patch: Draft) => {
    if (todo) setDrafts((prev) => ({ ...prev, [todo.id]: { ...prev[todo.id], ...patch } }));
  };
  function adopt() {
    if (rec) update({ option: rec.id, ...(rec.defaultNote ? { note: rec.defaultNote } : {}) });
  }
  const canSubmit =
    todo && allowed(todo) && (choice ? !choice.requireNote || !!note : !!note && todo.decisionCard.allowFreeTextAnswer);
  function viewHistory(n: number) {
    const record = visibleHistory[n];
    if (!record) return;
    setHistoryOpen(true);
    setHistoryId(record.id);
    const item = list.current?.querySelectorAll<HTMLButtonElement>('.ib-history-row')[n];
    item?.focus({ preventScroll: true });
    item?.scrollIntoView?.({ block: 'nearest' });
  }
  const choose = (n: number) => {
    if (!isPending) return viewHistory(n);
    choosePending(n);
  };
  function choosePending(n: number) {
    const t = visible[n];
    if (!t) return;
    setHistoryId('');
    lastPosition.current = n;
    setCurrent(t.id);
    const item = list.current?.querySelectorAll<HTMLButtonElement>('.ib-row')[n];
    item?.focus({ preventScroll: true });
    item?.scrollIntoView?.({ block: 'nearest' });
  }
  useEffect(() => {
    if (!isPending) return;
    if (todo && todo.id !== current) setCurrent(todo.id);
    lastPosition.current = index;
  }, [todo, current, index, isPending]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        document.querySelector('dialog[open],[role=dialog],[role=listbox]')
      )
        return;
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'k') {
          e.preventDefault();
          search.current?.focus();
        }
        if (e.key === 'Enter' && list.current?.closest('.todo-inbox')?.contains(document.activeElement)) {
          e.preventDefault();
          submitRef.current?.click();
        }
        return;
      }
      if (document.activeElement?.closest('input,textarea,select,[contenteditable=true],[role=separator]')) return;
      const delta = ['j', 'ArrowDown'].includes(e.key) ? 1 : ['k', 'ArrowUp'].includes(e.key) ? -1 : 0;
      if (delta) {
        e.preventDefault();
        choose(index + delta);
      }
    }
    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  });
  const queue = (
    <div ref={list} className="ib-list">
      <div className="ib-pending">
        {visible.length > 0 && (
          <div className="ib-line ib-muted">
            <span>需要你行动</span>
            <span>{visible.length} 项</span>
          </div>
        )}
        {visible.map((t, n) => {
          const w = works.get(t.workId);
          return (
            <button
              className="ib-row"
              data-kind={t.kind}
              data-testid={'todo-row-' + t.id}
              key={t.id}
              aria-pressed={todo?.id === t.id}
              onClick={() => choosePending(n)}
            >
              <span className="ib-line">
                <span className="ib-clip">
                  <i data-alert={deadline(t) < now || t.escalationLevel > 0} />{' '}
                  <b title={t.workId}>{workNumber(t, w)}</b> <TicketBadge ticket={w?.externalTicketKey ? w : t} /> ·{' '}
                  {shortRepo(w)}
                </span>
                <span>{elapsed(t, now)}</span>
              </span>
              <strong className="ib-clip" data-testid={todo?.id === t.id ? undefined : 'todo-card-' + t.id}>
                {w?.title || t.title}
              </strong>
              <span className="ib-clip">{inExecutor(t) ? '在执行器对话中处理' : t.decisionCard.blockingReason}</span>
              <span className="ib-line">
                <Tag kind={t.kind} />
                {t.escalationLevel > 0 && <b>L{t.escalationLevel} 升级待办</b>}
                <Timing todo={t} now={now} brief />
              </span>
            </button>
          );
        })}
        {!visible.length && (
          <p role="status" className="ib-empty-list">
            {cleared ? '全部需要你行动的事项已处理完' : '当前筛选条件下没有待处理事项'}
          </p>
        )}
      </div>
      <InboxSplitter orientation="horizontal" />
      <div className="ib-history">
        <button
          type="button"
          className="ib-history-toggle"
          aria-expanded={historyOpen}
          onClick={() => {
            setHistoryOpen(!historyOpen);
            setHistoryId('');
          }}
        >
          <span>
            <ChevronDown size={13} />
            已处理（最近 7 天）<b>{recent.length}</b>
          </span>
          <small>系统自动完成</small>
        </button>
        {historyOpen && (
          <>
            {visibleHistory.map((record, n) => {
              const invalid = record.status === 'invalidated';
              const key = works.get(record.workId)?.key ?? '—';
              const who = memberId && record.resolvedBy === memberId ? '你' : (record.resolvedByName ?? '协作成员');
              const channel =
                record.resolvedChannel === 'workbench'
                  ? '收件箱'
                  : record.resolvedChannel && TODO_CHANNEL_LABELS[record.resolvedChannel];
              const summary = invalid
                ? key + ' ' + labels[record.kind] + ' · 待办失效'
                : key +
                  ' ' +
                  labels[record.kind] +
                  ' · 已由 ' +
                  who +
                  (channel ? ' 在 ' + channel + ' 中' : '') +
                  '处理';
              return (
                <button
                  type="button"
                  key={record.id}
                  className="ib-history-row"
                  aria-pressed={historyIndex === n}
                  onClick={() => viewHistory(n)}
                >
                  {invalid ? <X size={13} /> : <Check size={13} />}
                  <span className="ib-clip" title={summary}>
                    {summary}
                  </span>
                  <time dateTime={record.resolvedAt ?? record.updatedAt}>{historyTime(record, now)}</time>
                </button>
              );
            })}
            {history.length > recent.length && (
              <button
                type="button"
                className="ib-older"
                aria-expanded={olderOpen}
                onClick={() => {
                  if (historyIndex >= recent.length) setHistoryId('');
                  setOlderOpen(!olderOpen);
                }}
              >
                {olderOpen ? '收起更早记录' : '查看更早记录'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
  return (
    <div className="todo-inbox" data-testid="page-todo-inbox">
      <style>{todoInboxStyles}</style>
      <aside aria-label="收件箱">
        <div className="ib-tools">
          <div className="ib-line">
            <label className="ib-search field-frame field-search">
              <Search size={14} />
              <input
                ref={search}
                type="search"
                aria-label="搜索待办"
                placeholder="搜索编号、标题或仓库…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  resetSelection();
                }}
              />
              {query ? (
                <button
                  aria-label="清除搜索"
                  onClick={() => {
                    setQuery('');
                    resetSelection();
                  }}
                >
                  <X size={12} />
                </button>
              ) : (
                <kbd>⌘K</kbd>
              )}
            </label>
            <button
              className="ib-sort"
              type="button"
              aria-label={'待办排序，' + sorts[sort]}
              onClick={() => setSort(sort === 'urgency' ? 'updated' : sort === 'updated' ? 'wait' : 'urgency')}
            >
              <ArrowDownUp size={12} />
              {sorts[sort]}
            </button>
          </div>
          <div className="ib-filters">
            {types.map((type) => (
              <button
                key={type}
                aria-pressed={type === filter}
                onClick={() => {
                  setFilter(type);
                  resetSelection();
                }}
              >
                <span>{type}</span>{' '}
                <small>{pending.filter((t) => type === '全部' || labels[t.kind] === type).length}</small>
              </button>
            ))}
          </div>
        </div>
        {queue}
        <div className="ib-line ib-foot">
          <span>待办在对应事项处理后自动完成</span>
          {onNotifications && (
            <button type="button" onClick={onNotifications}>
              个人设置 → 连接与通知
            </button>
          )}
        </div>
      </aside>
      <InboxSplitter orientation="vertical" />
      <div className="ib-main">
        {feedback && (
          <div role="status" data-testid="todo-feedback-banner">
            {feedback}
          </div>
        )}
        {todo ? (
          <>
            <header className="ib-line">
              <span className="ib-crumb">
                <code className="ib-clip" title={work?.repository}>
                  {shortRepo(work)}
                </code>
                <span>/</span>
                <b className="ib-clip" title={todo.workId}>
                  {workNumber(todo, work)} <TicketBadge ticket={work?.externalTicketKey ? work : todo} />
                </b>
                <span>·</span>
                <span className="ib-clip">{sourceName(todo, work)}</span>
              </span>
              <div className="ib-buttons">
                <button onClick={() => setContext(true)} title="工作上下文">
                  <House size={12} />
                  工作台
                </button>
                {chat && (
                  <button onClick={() => setContext(true)} title="查看关联的飞书渠道">
                    <MessageSquare size={12} />
                    飞书
                  </button>
                )}
                {ticketLink ? (
                  <a href={ticketLink} target="_blank" rel="noreferrer">
                    <GitBranch size={12} />
                    {ticketLabel}
                  </a>
                ) : (
                  ticket && (
                    <button onClick={() => setContext(true)} title="查看关联工单">
                      <GitBranch size={12} />
                      {ticketLabel}
                    </button>
                  )
                )}
                <span className="ib-nav">
                  <button aria-label="上一项" disabled={!index} onClick={() => choose(index - 1)}>
                    <ChevronDown size={14} style={{ transform: 'rotate(180deg)' }} />
                  </button>
                  <button
                    aria-label="下一项"
                    disabled={index === activeList.length - 1}
                    onClick={() => choose(index + 1)}
                  >
                    <ChevronDown size={14} />
                  </button>
                </span>
              </div>
            </header>
            <div className="ib-scroll" key={todo.id}>
              <article data-testid={'todo-card-' + todo.id}>
                <div className="ib-line">
                  <h1>
                    {workNumber(todo, work)} · {work?.title || todo.title}
                  </h1>
                  <Tag kind={todo.kind} />
                </div>
                {isPending ? (
                  <div className="ib-time ib-line">
                    <Timing todo={todo} now={now} />
                    <span>
                      来源：{sourceName(todo, work)} · {shortRepo(work)} · {elapsed(todo, now)}
                    </span>
                  </div>
                ) : (
                  <Resolution todo={todo} />
                )}
                {routeToChat ? (
                  <section className="ib-block">
                    <Button onClick={() => onOpenWork?.(todo.workId, 'executions')}>
                      {todo.kind === 'waiting_input' ? '去回答' : '打开执行器对话'}
                    </Button>
                  </section>
                ) : (
                  <section className="ib-block">
                    <div className="ib-line">
                      <small>卡在哪里</small>
                      <small>{sourceName(todo, work)}</small>
                    </div>
                    <strong>{todo.decisionCard.blockingReason || todo.title}</strong>
                    {!!todo.changeSummarySinceLastView.length && (
                      <details>
                        <summary>自上次查看以来的变化摘要（{todo.changeSummarySinceLastView.length}）</summary>
                        {todo.changeSummarySinceLastView.map((item, n) => (
                          <p key={n}>
                            {item.actor} {item.summary}
                          </p>
                        ))}
                      </details>
                    )}
                  </section>
                )}
                {isPending && !routeToChat && rec && (
                  <section className="ib-rec ib-line">
                    <span className="ib-star">
                      <Sparkles size={14} />
                    </span>
                    <div>
                      <strong>推荐做法：{rec.label}</strong>
                      <div>{todo.decisionCard.recommendationReason}</div>
                    </div>
                    {allowed(todo) && (
                      <Button
                        size="xs"
                        data-testid={'todo-adopt-btn-' + todo.id}
                        onClick={() => {
                          if ((choice && choice !== rec) || (note && rec.defaultNote && note !== rec.defaultNote))
                            setConfirm({ id: todo.id, action: 'replace' });
                          else adopt();
                        }}
                      >
                        采纳推荐
                      </Button>
                    )}
                  </section>
                )}
                {isPending && !routeToChat && (
                  <section className="ib-choice">
                    <div className="ib-line">
                      <strong>你的决定</strong>
                      <small>快捷键：↑/↓ 切换待办 · ⌘↵ 提交当前决定</small>
                    </div>
                    <Choices
                      todo={todo}
                      draft={draft}
                      selected={choice?.id}
                      update={update}
                      editable={allowed(todo)}
                      inDrawer={false}
                    />
                    {allowed(todo) ? (
                      <div className="ib-decision-actions">
                        <button
                          ref={submitRef}
                          className="ib-submit"
                          disabled={!canSubmit}
                          data-testid={'todo-submit-btn-' + todo.id}
                          onClick={() => {
                            if (choice?.danger || /删除|清空|销毁|强制|永久|撤销授权/.test(choice?.label ?? note))
                              setConfirm({ id: todo.id, action: 'submit' });
                            else submit(todo, choice?.id, note);
                          }}
                        >
                          ↑ 提交回答并继续 <kbd>⌘↵</kbd>
                        </button>
                        {onOpenWork && work && (
                          <button
                            className="ib-detail-link"
                            onClick={() => (work.latestRun ? onOpenWork(work.id, 'executions') : onOpenWork(work.id))}
                          >
                            ↗ {work.latestRun ? '在执行详情中查看' : '查看工作详情'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <small>当前待办只读</small>
                    )}
                    {channels.length > 0 && (
                      <div className="ib-sync">
                        <RefreshCw size={14} />
                        可在{channels.join('或')}中查看关联事项，处理结果将同步到已连接的渠道。
                      </div>
                    )}
                  </section>
                )}
              </article>
            </div>
            {context && (
              <SlideOverDrawer title="工作上下文" onClose={() => setContext(false)}>
                <section className="ib-block">
                  <strong>{todo.title}</strong>
                  <p>
                    {work?.repository} · {work?.triggerMemberName}
                  </p>
                  {channels.length > 0 && <p>关联渠道 {channels.join(' · ')}</p>}
                  {getExecution?.(todo.workId)}
                  {renderContext?.(todo.workId)}
                  {onOpenWork && work && <Button onClick={() => onOpenWork(work.id)}>查看工作详情</Button>}
                </section>
              </SlideOverDrawer>
            )}
            {confirm?.id === todo.id && (
              <ConfirmDialog
                title={confirm.action === 'replace' ? '替换当前草稿？' : '确认提交决定？'}
                onClose={() => setConfirm(undefined)}
                onConfirm={() => {
                  if (confirm.action === 'replace') adopt();
                  else if (canSubmit) submit(todo, choice?.id, note);
                  setConfirm(undefined);
                }}
              >
                {confirm.action === 'replace' ? rec?.label : (choice?.label ?? note)}
              </ConfirmDialog>
            )}
          </>
        ) : (
          <div className="ib-blank">
            {cleared && (
              <span className="ib-clear-icon" aria-hidden="true">
                <Check size={12} />
              </span>
            )}
            <h1>{cleared ? '收件箱已清空' : '当前筛选条件下没有匹配事项'}</h1>
            {cleared && (
              <p>
                当前团队范围内需要你本人行动的评审、验收、澄清与异常事项均已处理完毕。系统会自动向关联渠道同步处理结果。
              </p>
            )}
            <div className="ib-blank-actions">
              {filtered && (
                <Button
                  size="sm"
                  style={emptyActionStyle}
                  onClick={() => {
                    setFilter('全部');
                    setQuery('');
                    resetSelection();
                  }}
                >
                  清除筛选
                </Button>
              )}
              {cleared && recent.length > 0 && (
                <Button size="sm" style={emptyActionStyle} onClick={() => viewHistory(0)}>
                  查看最近已处理记录
                </Button>
              )}
              {cleared && onReload && (
                <Button
                  size="sm"
                  style={{ ...emptyActionStyle, backgroundColor: 'var(--fasrun-brand-500)' }}
                  variant="primary"
                  onClick={onReload}
                >
                  重新加载待办
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
function Resolution({ todo, drawer = false }: { todo: TodoItem; drawer?: boolean }) {
  const payload = todo.resolutionPayload;
  const answer = payload?.answerText ?? payload?.freeTextAnswer;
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
      {typeof answer === 'string' && <div>补充说明 {answer}</div>}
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
  update: (patch: Draft) => void;
  editable: boolean;
  selected: string | undefined;
  inDrawer: boolean;
}) {
  const card = todo.decisionCard;
  const rec = recommended(todo);
  const input = useRef<HTMLTextAreaElement>(null);
  // Keep the footer in place between pointerdown and click when the input loses focus.
  const [showPhrases, setShowPhrases] = useState(false);
  return (
    <>
      {card.options.length > 0 && (
        <div role="radiogroup" aria-label="可选处理方案" className="opt-group">
          {card.options.map((option, n) => (
            <label key={option.id} className={'opt-card' + (option.id === selected ? ' selected' : '')}>
              <input
                type="radio"
                name={(inDrawer ? 'drawer-opt-' : 'todo-opt-') + todo.id}
                value={option.id}
                checked={option.id === selected}
                disabled={!editable}
                onChange={() => update({ option: option.id })}
              />
              <span className="ib-letter" aria-hidden="true">
                {String.fromCharCode(65 + n)}
              </span>
              <span className="opt-body">
                <span className="opt-top">
                  <span className="opt-label">{option.label}</span>
                  {option.id === rec?.id && (
                    <span className="rec-badge" aria-label="Agent 推荐">
                      ● 推荐
                    </span>
                  )}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
      {editable && (card.allowFreeTextAnswer || card.options.find((o) => o.id === selected)?.requireNote) && (
        <div className="note-wrap">
          <textarea
            rows={3}
            ref={input}
            onFocus={() => setShowPhrases(true)}
            className="note-input"
            aria-label="补充说明或自由回答"
            placeholder={
              card.options.find((o) => o.id === selected)?.requireNote ? '请填写说明（必填）' : '补充说明或自由回答'
            }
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
