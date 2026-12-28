import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
import { useState } from 'react';
import type { TodoItem, TodoKind } from '@fasrun/plugin-entry-common';
import {
  Button,
  ConfirmDialog,
  SlideOverDrawer,
  Inbox,
  Eye,
  MessageCircleQuestion,
  AlertTriangle,
  ArrowRight,
  Play,
  CheckCircle2,
} from '@fasrun/ui';
import type { WorkbenchHomePageProps } from './WorkbenchHomePage.js';

const filters = ['全部', '等待输入', '待评审', '待验收', '需人处理'] as const;
const kinds: Record<TodoKind, { filter: Exclude<(typeof filters)[number], '全部'>; label: string }> = {
  waiting_input: { filter: '等待输入', label: '等待输入' },
  acceptance: { filter: '待验收', label: '待验收' },
  needs_human: { filter: '需人处理', label: '需人处理' },
  spec_review: { filter: '待评审', label: '规格评审' },
  code_review: { filter: '待评审', label: '代码评审' },
  plugin_review: { filter: '待评审', label: '插件评审' },
  merge_approval: { filter: '待评审', label: '合并审批' },
  release_approval: { filter: '待评审', label: '发布审批' },
  policy_confirm: { filter: '待评审', label: '策略确认' },
  work_transfer: { filter: '待评审', label: '工作转交' },
};
const lanes = [
  {
    title: '等你回复',
    hint: '等待输入',
    icon: MessageCircleQuestion,
    tone: 'warning',
    empty: '暂无等待澄清的问题',
    help: '需要你补充的信息会显示在这里',
  },
  {
    title: '待评审 · 验收',
    hint: '方案 / PR',
    icon: Eye,
    tone: 'review',
    empty: '暂无待评审或待验收项',
    help: '评审、审批和验收请求会显示在这里',
  },
  {
    title: '需人处理',
    hint: '人工介入',
    icon: AlertTriangle,
    tone: 'danger',
    empty: '暂无需人工处理的事项',
    help: '需要介入的异常会在这里提示',
  },
];
function laneOf(t: TodoItem) {
  return t.kind === 'waiting_input' ? 0 : t.kind === 'needs_human' ? 2 : 1;
}
function resolution(todo: TodoItem) {
  const answer =
    todo.resolutionPayload?.selectedLabel ??
    todo.resolutionPayload?.freeTextAnswer ??
    todo.resolutionPayload?.answerText;
  return typeof answer === 'string' ? answer : '';
}
type Work = WorkbenchHomePageProps['state']['works'][number];
function Decision({
  todo,
  work,
  compact,
  board,
  actions,
  busy,
  error,
  onOpenWork,
  onNavigate,
  submitted,
}: Pick<WorkbenchHomePageProps, 'actions' | 'busy' | 'onOpenWork' | 'onNavigate'> & {
  todo: TodoItem;
  work: Work | undefined;
  compact: boolean;
  board: boolean;
  error: string | undefined;
  submitted: () => void;
}) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const card = todo.decisionCard;
  const recommended =
    card.options.find((o) => o.id === card.recommendedOptionId) ?? card.options.find((o) => o.recommended);
  const [choice, setChoice] = useState(recommended?.id);
  const [detail, setDetail] = useState(false);
  const [answer, setAnswer] = useState('');
  const [confirm, setConfirm] = useState(false);
  const selected = card.options.find((o) => o.id === choice);
  const free = card.allowFreeTextAnswer && detail ? answer.trim() : '';
  const done = todo.status !== 'pending';
  const risk =
    ['release_approval', 'merge_approval', 'work_transfer'].includes(todo.kind) ||
    /删除|清空|销毁|强制|永久|撤销授权/.test(free || selected?.label || '');
  const submit = () => {
    if (done || busy || !actions.resolveTodo || (!selected && !free)) return;
    setConfirm(false);
    submitted();
    actions.resolveTodo({
      todoId: todo.id,
      ...(free ? { freeTextAnswer: free } : { selectedOptionId: selected!.id }),
      adoptedRecommendation: !free && selected === recommended,
    });
  };
  const adopting = !detail && !busy && !!recommended && selected === recommended;
  const decide = !done && actions.resolveTodo && (selected || free) && (
    <Button
      size={detail ? 'md' : 'xs'}
      variant={detail || selected === recommended ? 'primary' : 'secondary'}
      disabled={busy}
      className="hb-submit"
      style={
        detail
          ? undefined
          : {
              height: 26,
              minHeight: 26,
              borderRadius: 6,
              gap: 6,
              padding: '0 10px',
              fontSize: 11.5,
              ...(adopting ? { backgroundColor: 'var(--fasrun-brand-500)' } : {}),
            }
      }
      data-testid={detail ? 'drawer-submit' : 'home-adopt-' + todo.id}
      onClick={() => (risk ? setConfirm(true) : submit())}
    >
      {busy
        ? msg('提交中…')
        : free
          ? msg('提交回复')
          : selected === recommended
            ? msg('采用推荐')
            : msg('提交方案 ') + String.fromCharCode(65 + card.options.indexOf(selected!))}
      {adopting && (
        <span className="hb-option-letter"> {String.fromCharCode(65 + card.options.indexOf(recommended))}</span>
      )}
    </Button>
  );
  const options = (
    <div className="hb-options">
      {card.options.map((o, i) => (
        <button
          type="button"
          key={o.id}
          disabled={busy || done}
          aria-pressed={!free && choice === o.id}
          onClick={() => {
            setChoice(o.id);
            setAnswer('');
          }}
        >
          <b>{String.fromCharCode(65 + i)}</b>
          {o.label}
          {o === recommended && <span className="hb-end">{msg('● 推荐')}</span>}
        </button>
      ))}
    </div>
  );
  const key = /^[A-Z]+-\d+\b/.exec(todo.title)?.[0];
  const title = todo.title.slice(key?.length ?? 0).trim() || todo.title;
  const stamp = todo.createdAt && new Date(todo.createdAt);
  const open = () => setDetail(true);
  return (
    <>
      <article
        className="hb-decision"
        data-compact={compact}
        data-testid={'home-todo-item-' + todo.id}
        onClick={(event) => {
          if (event.target instanceof Element && !event.target.closest('button,details')) open();
        }}
      >
        <div className="hb-decision-heading">
          <div className="hb-row hb-meta">
            {key ? <b>{key}</b> : work?.key.startsWith('#') && <b>{work.key}</b>}
            {board && work?.repository && !done ? (
              <code>{work.repository}</code>
            ) : (
              <span className="hb-tag">{done ? msg('已处理') : msg(kinds[todo.kind].label)}</span>
            )}
            {todo.escalationLevel > 0 && (
              <small>
                L{todo.escalationLevel} {msg('已升级')}
              </small>
            )}
            {stamp && (
              <time className="hb-end" dateTime={todo.createdAt}>
                {stamp.toLocaleString('zh-CN', {
                  month: 'numeric',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            )}
          </div>
          <button type="button" className="hb-card-title" onClick={open}>
            {msg(title)}
          </button>
        </div>
        {done ? (
          <div role="status">
            {msg('已处理 ·')} {todo.resolvedByName} {resolution(todo)}
          </div>
        ) : (
          <div className="hb-reason">{card.blockingReason}</div>
        )}
        {!compact && (!board || todo.deadlineAt) && (
          <div className="hb-row hb-context">
            {!board && work?.repository && <code>{work.repository}</code>}
            {!board && work?.teamName && <small>{work.teamName}</small>}
            {todo.deadlineAt && !done && (
              <small>
                {msg('截止')} {new Date(todo.deadlineAt).toLocaleString(locale)}
              </small>
            )}
          </div>
        )}
        {!compact && !done && card.options.length > 1 && (
          <details>
            <summary>
              {msg('可选做法 ·')} {card.options.length}
            </summary>
            {options}
          </details>
        )}
        <div className="hb-row hb-actions">
          {!detail && decide}
          <button type="button" className="hb-end hb-link" onClick={open}>
            {board
              ? msg('详情 →')
              : card.allowFreeTextAnswer && !done && actions.resolveTodo
                ? msg('回复与详情')
                : msg('查看详情')}
          </button>
        </div>
      </article>
      {detail && (
        <SlideOverDrawer title={msg('待办详情')} testId="home-decision-drawer" onClose={() => setDetail(false)}>
          <div className="hb-detail fr-drawer-form" data-fasrun-form="">
            <div className="hb-list fr-form-body">
              <div>
                <h2>{todo.title}</h2>
                <small>
                  {msg(kinds[todo.kind].label)}
                  {todo.updatedAt && msg(' · 更新于 ') + new Date(todo.updatedAt).toLocaleString(locale)}
                </small>
              </div>
              {work && (
                <dl className="hb-facts">
                  {work.repository && (
                    <div>
                      <dt>{msg('目标仓库')}</dt>
                      <dd>
                        <code>{work.repository}</code>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>{msg('所属范围')}</dt>
                    <dd>{work.teamName}</dd>
                  </div>
                </dl>
              )}
              <div>
                <strong>{msg('待确认内容')}</strong>
                <p className="hb-reason">{card.blockingReason}</p>
              </div>
              {options}
              {card.recommendationReason && (
                <p>
                  {msg('推荐理由 ·')} {card.recommendationReason}
                </p>
              )}
              {todo.changeSummarySinceLastView.map((c) => (
                <p key={c.timestamp + c.summary}>
                  {c.actor} {c.summary}
                </p>
              ))}
              {todo.resolvedAt && (
                <p>
                  {msg('处理记录 ·')} {todo.resolvedByName} · {new Date(todo.resolvedAt).toLocaleString(locale)} ·{' '}
                  {resolution(todo)}
                </p>
              )}
              {!done && card.allowFreeTextAnswer && actions.resolveTodo && (
                <label className="field-group">
                  <span className="field-label">{msg('补充回复')}</span>
                  <textarea
                    className="field-input"
                    rows={4}
                    value={answer}
                    disabled={busy}
                    onChange={(event) => setAnswer(event.target.value)}
                    placeholder={msg('填写后将单独提交文字回复')}
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
            <div className="hb-row fr-form-footer">
              {decide}
              {work && onOpenWork && <Button onClick={() => onOpenWork(work.id)}>{msg('查看工作')}</Button>}
              <Button variant="ghost" onClick={() => onNavigate('/todos')}>
                {msg('查看全部待办')}
              </Button>
            </div>
          </div>
        </SlideOverDrawer>
      )}
      {confirm && (
        <ConfirmDialog
          title={msg('确认提交方案')}
          word={msg('确认')}
          onClose={() => setConfirm(false)}
          onConfirm={submit}
        >
          {todo.title} · {free || selected?.label}
        </ConfirmDialog>
      )}
    </>
  );
}

function useDisplayOption(key: string) {
  const [value, set] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  return [
    value,
    (next: boolean) => {
      set(next);
      try {
        localStorage.setItem(key, next ? '1' : '0');
      } catch {
        /* Restricted browser storage. Keep the current view usable. */
      }
    },
  ] as const;
}

export function HomeInbox({
  memberId,
  state,
  actions,
  onNavigate,
  onOpenWork,
  editing,
  busy,
  decisionError,
}: WorkbenchHomePageProps & { editing: boolean }) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [filter, setFilter] = useState<(typeof filters)[number]>('全部');
  const key = 'fasrun.home.inbox:' + JSON.stringify([state.orgId, memberId]);
  const [board, setBoard] = useDisplayOption(key + ':board');
  const [compact, setCompact] = useDisplayOption(key + ':compact');
  const [includeRunning, setIncludeRunning] = useState(false);
  const [processed, setProcessed] = useState<string[]>([]);
  const pending = state.todos.filter((t) => t.status === 'pending');
  const running = state.works.filter((w) => w.status === 'executing');
  const works = new Map(state.works.map((w) => [w.id, w]));
  const matches = (t: TodoItem, f: string) => f === '全部' || kinds[t.kind].filter === f;
  const visible = state.todos.filter(
    (t) => matches(t, filter) && (t.status === 'pending' || (t.status === 'completed' && processed.includes(t.id))),
  );
  const empty = !visible.some((t) => t.status === 'pending');
  return (
    <section className="hb-inbox" aria-label={msg('需要你处理')}>
      <div className="hb-row hb-tools">
        <strong className="hb-row">
          <Inbox size={15} />
          {msg('需要你处理')}{' '}
          <span data-testid={!pending.length ? 'home-todos-empty' : undefined}>
            {pending.length || msg('0 · 已清零')}
          </span>
        </strong>
        <div className="hb-row hb-filters">
          {filters.map((f) => (
            <button type="button" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {msg(f)} <span>{pending.filter((t) => matches(t, f)).length}</span>
            </button>
          ))}
        </div>
        <div className="hb-row hb-end">
          {editing ? (
            <small>{msg('固定区域，不可移除')}</small>
          ) : (
            <>
              <button
                type="button"
                className="hb-running-toggle"
                aria-pressed={includeRunning}
                onClick={() => setIncludeRunning(!includeRunning)}
              >
                {msg('含在跑列')} {running.length}
              </button>
              <div className="hb-density hb-view">
                {[msg('列表'), msg('看板')].map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={board === Boolean(i)}
                    onClick={() => setBoard(Boolean(i))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="hb-density">
                {[msg('展开'), msg('紧凑')].map((label, i) => (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={compact === Boolean(i)}
                    onClick={() => setCompact(Boolean(i))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" className="hb-link" onClick={() => onNavigate('/todos')}>
                {msg('查看全部待办')} <ArrowRight size={13} />
              </button>
            </>
          )}
        </div>
      </div>
      {empty && pending.length > 0 && (
        <div data-testid="home-todos-empty" role="status">
          {msg('当前没有')}
          {msg(filter)}
          {msg('事项')}
        </div>
      )}
      <div className="hb-board" data-list={!board} data-four={includeRunning} data-testid="home-needs-you-list">
        {lanes.map(({ title, icon: Icon, hint, tone, empty }, idx) => {
          const items = visible.filter((t) => laneOf(t) === idx);
          if (!board && !items.length && (filter !== '全部' || idx === 0)) return null;
          return (
            <section className="hb-lane" key={title} data-tone={tone} aria-label={msg(title)}>
              <h3>
                <Icon size={14} />
                {msg(title)}
                {!board && items.length > 0 && <i aria-hidden="true">·</i>}
                <span>{items.filter((t) => t.status === 'pending').length}</span>
                {!board && !items.length && <small>— {msg(empty)}</small>}
                <small className="hb-end">{msg(hint)}</small>
              </h3>
              {items.map((t) => (
                <Decision
                  key={t.id}
                  todo={t}
                  actions={actions}
                  work={works.get(t.workId)}
                  board={board}
                  compact={compact || editing}
                  onNavigate={onNavigate}
                  onOpenWork={onOpenWork}
                  busy={busy}
                  error={decisionError}
                  submitted={() => setProcessed((ids) => [...ids, t.id])}
                />
              ))}
              {board && !items.length && (
                <div className="hb-quiet">{locale === 'zh-CN' ? '暂无' + title + '事项' : msg(empty)}</div>
              )}
            </section>
          );
        })}
        {includeRunning && (
          <section className="hb-lane" aria-label={msg('在跑')}>
            <h3>
              <Play size={14} />
              {msg('在跑')} {!board && <i aria-hidden="true">·</i>}
              <span>{running.length}</span>
              <small className="hb-end">{msg('执行中')}</small>
            </h3>
            {running.map((w) => (
              <article className="hb-decision" key={w.id}>
                <small>{w.key}</small>
                <strong>{w.title}</strong>
                {!compact && <code>{w.repository}</code>}
                <Button size="xs" onClick={() => (onOpenWork ? onOpenWork(w.id) : onNavigate('/works'))}>
                  {msg('查看工作')}
                </Button>
              </article>
            ))}
            {!running.length && (
              <div className="hb-quiet">
                <CheckCircle2 size={16} />
                {msg('暂无执行中的工作')}
              </div>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
