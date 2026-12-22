import { useState } from 'react';
import type { TodoItem, TodoKind } from '@fasrun/plugin-entry-common';
import {
  ConfirmDialog,
  SlideOverDrawer,
  Inbox,
  Eye,
  Check,
  MessageCircleQuestion,
  AlertTriangle,
  ChevronRight,
  CheckCircle2,
} from '@fasrun/ui';
import type { WorkbenchHomePageProps } from './WorkbenchHomePage.js';

const filters = ['全部', '需人处理', '等待输入', '待评审', '待验收'] as const;
const groups: Partial<Record<TodoKind, (typeof filters)[number]>> = {
  needs_human: '需人处理',
  waiting_input: '等待输入',
  acceptance: '待验收',
  code_review: '待评审',
  spec_review: '待评审',
  plugin_review: '待评审',
};
const letters = (i: number) => String.fromCharCode(65 + i);

function resolution(todo: TodoItem) {
  const answer = todo.resolutionPayload?.selectedLabel ?? todo.resolutionPayload?.freeTextAnswer;
  return typeof answer === 'string' ? answer : '';
}

function Decision({
  todo,
  repository,
  compact,
  actions,
  open,
  submitted,
}: {
  todo: TodoItem;
  repository: string | undefined;
  compact: boolean;
  actions: WorkbenchHomePageProps['actions'];
  open: () => void;
  submitted: () => void;
}) {
  const card = todo.decisionCard;
  const recommended =
    card.options.find((o) => o.id === card.recommendedOptionId) ?? card.options.find((o) => o.recommended);
  const [choice, setChoice] = useState(recommended?.id);
  const [confirm, setConfirm] = useState(false);
  const selected = card.options.find((o) => o.id === choice);
  const adopt = selected === recommended;
  const submit = () => {
    if (!selected || todo.status !== 'pending') return;
    setConfirm(false);
    submitted();
    actions.resolveTodo?.({ todoId: todo.id, selectedOptionId: selected.id, adoptedRecommendation: adopt });
  };
  const risk =
    ['release_approval', 'merge_approval', 'work_transfer'].includes(todo.kind) ||
    /删除|清空|销毁|强制|永久|撤销授权/.test(selected?.label ?? '');
  const done = todo.status === 'completed';

  const Icon = done
    ? CheckCircle2
    : todo.kind === 'waiting_input'
      ? MessageCircleQuestion
      : todo.kind === 'needs_human'
        ? AlertTriangle
        : todo.kind === 'acceptance'
          ? Check
          : Eye;
  const label = (
    <span className="hb-tag">
      <Icon size={13} />
      {done ? '已处理' : (groups[todo.kind] ?? '待处理')}
    </span>
  );
  const meta = (
    <small className="hb-end">
      {repository}
      {todo.deadlineAt && !done && ' · 截止 ' + new Date(todo.deadlineAt).toLocaleString('zh-CN')}
    </small>
  );
  const workKey = /^[A-Z]+-\d+\b/.exec(todo.title)?.[0];
  const title = (
    <strong>
      {workKey && <span style={{ fontFamily: 'var(--fasrun-font-mono)' }}>{workKey}</span>}
      {todo.title.slice(workKey?.length ?? 0)}
      {todo.escalationLevel > 0 && <small> · L{todo.escalationLevel} 已升级</small>}
    </strong>
  );
  return (
    <article className="hb-decision" data-compact={compact} data-testid={`home-todo-item-${todo.id}`}>
      {compact ? (
        <>
          <span className="hb-kind">
            <Icon size={16} />
          </span>
          <div className="hb-brief">
            {title}
            <div className="hb-row">
              <span className="hb-summary">{done ? resolution(todo) : card.blockingReason}</span>
              {meta}
            </div>
          </div>
          {label}
        </>
      ) : (
        <>
          <div className="hb-row">
            {label}
            {title}
            {meta}
          </div>
          {done ? (
            <div role="status">
              已处理 · {todo.resolvedByName} {resolution(todo)}
            </div>
          ) : (
            <>
              <div className="hb-field">
                <small>卡在哪里</small>
                {card.blockingReason}
              </div>
              {card.options.length > 0 && (
                <div className="hb-field">
                  <small>可选做法</small>
                  <div className="hb-options">
                    {card.options.map((o, i) => (
                      <button type="button" key={o.id} aria-pressed={choice === o.id} onClick={() => setChoice(o.id)}>
                        <b>{letters(i)}</b>
                        {o.label}
                        {o === recommended && <span className="hb-end">● 推荐</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {card.recommendationReason && (
                <div className="hb-field">
                  <small>推荐理由</small>
                  {card.recommendationReason}
                </div>
              )}
            </>
          )}
        </>
      )}
      <div className="hb-row hb-actions">
        {selected && !done && !compact && (
          <small>
            当前已选方案 <b>{letters(card.options.indexOf(selected))}</b>
          </small>
        )}
        <button type="button" className="hb-end" onClick={open}>
          查看详情
        </button>
        {!done && selected && actions.resolveTodo && (
          <button
            type="button"
            className="hb-primary"
            data-testid={`home-adopt-${todo.id}`}
            onClick={() => (risk ? setConfirm(true) : submit())}
          >
            {adopt ? '采用推荐' : '提交方案 ' + letters(card.options.indexOf(selected))}
          </button>
        )}
      </div>
      {confirm && selected && (
        <ConfirmDialog title="确认提交方案" word="确认" onClose={() => setConfirm(false)} onConfirm={submit}>
          {todo.title} · {selected.label}
        </ConfirmDialog>
      )}
    </article>
  );
}

export function HomeInbox({
  state,
  actions,
  onNavigate,
  editing,
  inboxEmptyAction,
}: WorkbenchHomePageProps & { editing: boolean }) {
  const [filter, setFilter] = useState<string>('全部');
  const [compact, setCompact] = useState(false);
  const [detail, setDetail] = useState('');
  const [processed, setProcessed] = useState<string[]>([]);
  const current = state.todos.find((t) => t.id === detail);
  const pending = state.todos.filter((t) => t.status === 'pending');
  const matches = (t: TodoItem, f: string) => f === '全部' || groups[t.kind] === f;
  const visible = state.todos.filter(
    (t) => matches(t, filter) && (t.status === 'pending' || (t.status === 'completed' && processed.includes(t.id))),
  );
  return (
    <section className="hb-inbox" aria-label="需要你处理">
      <div className="hb-row hb-tools">
        <strong className="hb-row">
          <Inbox size={16} />
          需要你处理 <span>{pending.length}</span>
        </strong>
        <div className="hb-row hb-filters">
          {filters.map((f) => (
            <button type="button" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f} {pending.filter((t) => matches(t, f)).length}
            </button>
          ))}
        </div>
        <div className="hb-row hb-end">
          {editing ? (
            <small>固定区域，不可移除</small>
          ) : (
            <>
              <div className="hb-density">
                {['展开', '紧凑'].map((label, i) => (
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
                查看全部待办 <ChevronRight size={13} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="hb-list" data-testid="home-needs-you-list">
        {visible.map((t) => (
          <Decision
            key={t.id}
            todo={t}
            actions={actions}
            repository={state.works.find((w) => w.id === t.workId)?.repository}
            compact={compact || editing}
            open={() => setDetail(t.id)}
            submitted={() => setProcessed((ids) => [...ids, t.id])}
          />
        ))}
        {!visible.some((t) => t.status === 'pending') && (
          <div data-testid="home-todos-empty" className="hb-row">
            当前没有{filter === '全部' ? '待处理' : filter}事项
            {!pending.length && !editing && filter === '全部' && inboxEmptyAction}
          </div>
        )}
      </div>
      {current && (
        <SlideOverDrawer title="待办详情" onClose={() => setDetail('')}>
          <h2>{current.title}</h2>
          <p>{current.decisionCard.blockingReason}</p>
          {current.decisionCard.options.map((o) => (
            <p key={o.id}>{o.label}</p>
          ))}
          <p>{current.decisionCard.recommendationReason}</p>
          {current.changeSummarySinceLastView.map((c) => (
            <p key={c.timestamp + c.summary}>
              {c.actor} {c.summary}
            </p>
          ))}
          {current.resolvedAt && (
            <p>
              处理记录 · {current.resolvedByName} · {new Date(current.resolvedAt).toLocaleString('zh-CN')} ·{' '}
              {resolution(current)}
            </p>
          )}
          <button type="button" className="hb-primary" onClick={() => onNavigate('/todos')}>
            查看全部待办
          </button>
        </SlideOverDrawer>
      )}
    </section>
  );
}
