import { sessionUrl } from './SessionGate.js';
import {
  FormError,
  Textarea,
  ExecutionSpinner,
  overflowTooltip,
  useFasrunLocale,
  Button,
  ConfirmDialog,
  Drawer,
  Inbox,
  Eye,
  MessageCircleQuestion,
  AlertTriangle,
  ArrowRight,
  Play,
  CheckCircle2,
  ChevronDown,
} from '@fasrun/ui';
import { messages } from './messages.js';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { TodoDecisionOption, TodoItem, TodoKind } from '@fasrun/plugin-entry-common';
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
  ci_release: { filter: '待评审', label: 'CI 放行' },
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
function letter(index: number) {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

function optionDescription(todo: TodoItem, option: TodoDecisionOption, msg: (text: string) => string) {
  if (option.description) return option.description;
  if (option.value === 'cancel')
    return msg('终止当前工作流并关闭{kind}').replace('{kind}', msg(kinds[todo.kind].label));
  if (option.value === 'approve' && ['merge_approval', 'spec_review'].includes(todo.kind)) {
    const pr = /PR\s*#\d+/i.exec(todo.decisionCard.blockingReason)?.[0];
    if (pr) return msg('确认合并 {pr}，继续执行后续工作流').replace('{pr}', pr);
  }
  return option.defaultNote;
}

function useOptionPanel(visible: boolean) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const anchor = trigger.current;
    const popup = panel.current;
    if (!visible || !anchor || !popup) return;
    popup.showPopover?.();
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        popup.hidePopover?.();
        return;
      }
      const below = window.innerHeight - rect.bottom - 14;
      const above = rect.top - 14;
      const flip = below < popup.scrollHeight && above > below;
      popup.style.maxHeight = Math.max(0, flip ? above : below) + 'px';
      popup.style.top = (flip ? rect.top - popup.offsetHeight - 6 : rect.bottom + 6) + 'px';
      popup.style.left = Math.max(8, Math.min(rect.right, window.innerWidth - 8) - popup.offsetWidth) + 'px';
    };
    position();
    popup.querySelector('button')?.focus({ preventScroll: true });
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [visible]);
  return { trigger, panel };
}

function Decision({
  todo,
  work,
  compact,
  actions,
  busy,
  error,
  onOpenWork,
  onNavigate,
  submitted,
  focused,
  onFocusRow,
}: Pick<WorkbenchHomePageProps, 'actions' | 'busy' | 'onOpenWork' | 'onNavigate'> & {
  todo: TodoItem;
  work: Work | undefined;
  compact: boolean;
  error: string | undefined;
  submitted: () => void;
  focused: boolean;
  onFocusRow: (id: string | undefined) => void;
}) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const card = todo.decisionCard;
  const recommended =
    card.options.find((o) => o.id === card.recommendedOptionId) ?? card.options.find((o) => o.recommended);
  const [choice, setChoice] = useState(recommended?.id);
  const [detail, setDetail] = useState(false);
  const [answer, setAnswer] = useState('');
  const [confirm, setConfirm] = useState<{ option: TodoDecisionOption | undefined; note: string }>();
  const [expanded, setExpanded] = useState(false);
  const menuId = useId();
  const selected = card.options.find((o) => o.id === choice);
  const note = card.allowFreeTextAnswer || selected?.requireNote ? answer.trim() : '';
  const free = !!note && !selected?.requireNote;
  const done = todo.status !== 'pending';
  const canChoose = !done && !!actions.resolveTodo && card.options.length > 0;
  const hasMenu = canChoose && (card.options.length > 1 || !recommended);
  const menuOpen = expanded && hasMenu;
  const { trigger, panel } = useOptionPanel(menuOpen);
  const keys = card.options.slice(0, 26).map((_, i) => letter(i));
  const open = () => {
    setExpanded(false);
    setDetail(true);
  };
  const submit = (option: TodoDecisionOption | undefined, text: string) => {
    if (done || busy || !actions.resolveTodo || (!option && !text)) return;
    setConfirm(undefined);
    submitted();
    actions.resolveTodo({
      todoId: todo.id,
      ...(option ? { selectedOptionId: option.id } : {}),
      ...(text ? { freeTextAnswer: text } : {}),
      ...(option?.danger ? { confirmedRisk: true } : {}),
      adoptedRecommendation: !!option && option === recommended,
    });
  };
  const decide = (option: TodoDecisionOption | undefined, text = '') => {
    if (busy || done || !actions.resolveTodo) return;
    setExpanded(false);
    if (option?.requireNote && !text) {
      setChoice(option.id);
      setAnswer(option.defaultNote ?? '');
      open();
      return;
    }
    if (
      option?.danger ||
      ['release_approval', 'merge_approval', 'work_transfer'].includes(todo.kind) ||
      /删除|清空|销毁|强制|永久|撤销授权/.test((option?.label ?? '') + text)
    ) {
      setConfirm({ option, note: text });
    } else submit(option, text);
  };
  const toggle = () => {
    onFocusRow(todo.id);
    setExpanded(!menuOpen);
  };
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Element &&
        (panel.current?.contains(event.target) ||
          event.target.closest('[aria-controls]')?.getAttribute('aria-controls') === menuId)
      )
        return;
      setExpanded(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [menuId, menuOpen, panel]);
  useEffect(() => {
    if ((!focused && !menuOpen) || !canChoose || detail || confirm) return;
    const handle = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        e.shiftKey ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        document.querySelector('[role=dialog], [role=alertdialog], .hb-editor') ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],[role=textbox]'))
      )
        return;
      if (e.key === 'Escape' && menuOpen) {
        e.preventDefault();
        setExpanded(false);
        trigger.current?.focus();
        return;
      }
      if (busy || (!menuOpen && document.querySelector('.hb-option-panel'))) return;
      const option = card.options[keys.indexOf(e.key.toUpperCase())];
      if (option) {
        e.preventDefault();
        decide(option);
      }
    };
    window.addEventListener('keydown', handle, true);
    return () => window.removeEventListener('keydown', handle, true);
  });
  const recommendedKey = recommended ? letter(card.options.indexOf(recommended)) : '';
  const options = (
    <div className="hb-options">
      {card.options.map((o, i) => (
        <Button
          variant="rimless"
          embedded
          type="button"
          key={o.id}
          disabled={busy || done}
          aria-pressed={!free && choice === o.id}
          onClick={() => {
            setChoice(o.id);
            setAnswer(o.requireNote ? (o.defaultNote ?? '') : '');
          }}
        >
          <b>{letter(i)}</b>
          {o.label}
          {o === recommended && <span className="hb-end">{msg('● 推荐')}</span>}
        </Button>
      ))}
    </div>
  );
  const key = /^[A-Z]+-\d+\b/.exec(todo.title)?.[0];
  const title = todo.title.slice(key?.length ?? 0).trim() || todo.title;
  const stamp = todo.createdAt && new Date(todo.createdAt);
  return (
    <>
      <article
        className="hb-decision"
        data-compact={compact}
        data-focused={focused || menuOpen}
        onMouseEnter={() => {
          if (!document.querySelector('.hb-option-panel')) onFocusRow(todo.id);
        }}
        onMouseLeave={(event) => {
          if (!event.currentTarget.contains(document.activeElement)) onFocusRow(undefined);
        }}
        onFocus={() => onFocusRow(todo.id)}
        onBlur={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
            onFocusRow(undefined);
        }}
        data-testid={'home-todo-item-' + todo.id}
        onClick={(event) => {
          if (event.target instanceof Element && !event.target.closest('button,.hb-option-panel')) open();
        }}
      >
        <div className="hb-decision-heading">
          <div className="hb-row hb-meta">
            {key ? <b>{key}</b> : work?.key.startsWith('#') && <b>{work.key}</b>}
            <span className="hb-tag">{done ? msg('已处理') : msg(kinds[todo.kind].label)}</span>
            {todo.escalationLevel > 0 && (
              <small>
                L{todo.escalationLevel} {msg('已升级')}
              </small>
            )}
          </div>
          <Button
            variant="rimless"
            embedded
            type="button"
            className="hb-card-title"
            ref={overflowTooltip}
            onClick={open}
          >
            {msg(title)}
          </Button>
          {stamp && (
            <time dateTime={todo.createdAt}>
              {stamp.toLocaleString(locale, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
            </time>
          )}
        </div>
        {done ? (
          <div role="status">
            {msg('已处理 ·')} {todo.resolvedByName} {resolution(todo)}
          </div>
        ) : (
          <div className="hb-reason">{card.blockingReason}</div>
        )}
        <div className="hb-row hb-context">
          {work?.repository && <code>{work.repository}</code>}
          {work?.teamName && <small>{work.teamName}</small>}
          {todo.deadlineAt && !done && (
            <small>
              {msg('截止')} {new Date(todo.deadlineAt).toLocaleString(locale)}
            </small>
          )}
          {hasMenu && recommended && (
            <Button
              variant="rimless"
              embedded
              type="button"
              className="hb-recommendation"
              onClick={toggle}
              aria-controls={menuOpen ? menuId : undefined}
              aria-expanded={menuOpen}
              disabled={busy}
            >
              <strong>
                {msg('推荐 {key}：').replace('{key}', recommendedKey)}
                {recommended.label}
              </strong>
              <span>· {msg('另有 {count} 项').replace('{count}', String(card.options.length - 1))}</span>
            </Button>
          )}
          {canChoose && (
            <span className="hb-key-hint">
              {msg('当前聚焦 · 可直接按 {keys} 键执行').replace('{keys}', keys.join(' / '))}
            </span>
          )}
        </div>
        <div className="hb-row hb-actions">
          {canChoose && (
            <div className="hb-split">
              {recommended && (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  disabled={busy}
                  className="hb-submit"
                  data-testid={'home-adopt-' + todo.id}
                  onClick={() => decide(recommended)}
                >
                  {busy ? msg('提交中…') : msg('采用推荐')}
                  <span className="hb-option-letter"> {recommendedKey}</span>
                </Button>
              )}
              {hasMenu && (
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  ref={trigger}
                  className="hb-toggle"
                  disabled={busy}
                  aria-label={msg('可选做法 ·') + ' ' + card.options.length}
                  aria-expanded={menuOpen}
                  aria-controls={menuOpen ? menuId : undefined}
                  onClick={toggle}
                >
                  {!recommended && msg('可选做法')}
                  <ChevronDown size={13} />
                </Button>
              )}
            </div>
          )}
          {todo.workId && !todo.gateId?.startsWith('workflow-wait:') && (
            <Button size="xs" variant="link" onClick={() => onNavigate(sessionUrl(todo))}>
              进入工作会话
            </Button>
          )}
          <Button variant="rimless" embedded type="button" className="hb-end hb-link" onClick={open}>
            {card.allowFreeTextAnswer && !done && actions.resolveTodo ? msg('回复与详情') : msg('查看详情')}
          </Button>
        </div>
        {menuOpen && (
          <div
            ref={panel}
            popover="manual"
            onToggle={(event) => {
              if (event.newState === 'closed') setExpanded(false);
            }}
            id={menuId}
            className="hb-option-panel"
            role="group"
            aria-label={msg('可选做法')}
          >
            <div className="hb-row hb-panel-heading">
              <strong>
                {msg('可选做法 ·')} {card.options.length}
              </strong>
              <span className="hb-end">{msg('按 {keys} 快捷键').replace('{keys}', keys.join('/'))}</span>
            </div>
            <div className="hb-options">
              {card.options.map((option, i) => {
                const description =
                  optionDescription(todo, option, msg) || (option === recommended && card.recommendationReason);
                return (
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    key={option.id}
                    disabled={busy}
                    data-recommended={option === recommended}
                    onClick={() => decide(option)}
                  >
                    <kbd>{letter(i)}</kbd>
                    <span className="hb-option-copy">
                      <span className="hb-row">
                        <strong>{option.label}</strong>
                        {option === recommended && <span className="hb-end">{msg('● 推荐')}</span>}
                      </span>
                      {description && <small>{description}</small>}
                    </span>
                  </Button>
                );
              })}
            </div>
            <Button variant="rimless" embedded type="button" className="hb-panel-footer" onClick={open}>
              {card.allowFreeTextAnswer || card.options.some((o) => o.requireNote)
                ? msg('在工作快览中补充意见…')
                : msg('查看详情')}
            </Button>
          </div>
        )}
      </article>
      {detail && (
        <Drawer
          mask
          footer={null}
          size="preview"
          title={msg('待办详情')}
          testId="home-decision-drawer"
          onClose={() => setDetail(false)}
        >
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
              {!done && (card.allowFreeTextAnswer || selected?.requireNote) && actions.resolveTodo && (
                <label className="field-group">
                  <span className="field-label">{msg('补充回复')}</span>
                  <Textarea
                    embedded
                    className="field-input"
                    rows={4}
                    value={answer}
                    disabled={busy}
                    onChange={(event) => setAnswer(event.target.value)}
                    required={selected?.requireNote}
                    placeholder={selected?.requireNote ? msg('请填写说明（必填）') : msg('填写后将单独提交文字回复')}
                  />
                </label>
              )}
              {error && <FormError as="p">{error}</FormError>}
            </div>
            <div className="hb-row fr-form-footer">
              {!done && actions.resolveTodo && (selected || free) && (
                <Button
                  variant="primary"
                  data-testid="drawer-submit"
                  disabled={busy || (!!selected?.requireNote && !note)}
                  onClick={() => decide(free ? undefined : selected, note)}
                >
                  {busy
                    ? msg('提交中…')
                    : free
                      ? msg('提交回复')
                      : selected === recommended
                        ? msg('采用推荐')
                        : msg('提交方案 ') + letter(card.options.indexOf(selected!))}
                </Button>
              )}
              {work && onOpenWork && <Button onClick={() => onOpenWork(work.id)}>{msg('查看工作')}</Button>}
              <Button variant="ghost" onClick={() => onNavigate('/todos')}>
                {msg('查看全部待办')}
              </Button>
            </div>
          </div>
        </Drawer>
      )}
      {confirm && (
        <ConfirmDialog
          title={msg('确认提交方案')}
          word={msg('确认')}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => submit(confirm.option, confirm.note)}
        >
          {todo.title} · {[confirm.option?.label, confirm.note].filter(Boolean).join(' · ')}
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
  const [focusedId, setFocusedId] = useState<string>();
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
            <Button
              variant="rimless"
              embedded
              type="button"
              key={f}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {msg(f)} <span>{pending.filter((t) => matches(t, f)).length}</span>
            </Button>
          ))}
        </div>
        <div className="hb-row hb-end">
          {editing ? (
            <small>{msg('固定区域，不可移除')}</small>
          ) : (
            <>
              <Button
                variant="rimless"
                embedded
                type="button"
                className="hb-running-toggle"
                aria-pressed={includeRunning}
                onClick={() => setIncludeRunning(!includeRunning)}
              >
                {msg('含在跑列')} {running.length}
              </Button>
              <div className="hb-density hb-view">
                {[msg('列表'), msg('看板')].map((label, i) => (
                  <Button
                    variant="rimless"
                    embedded
                    key={label}
                    type="button"
                    aria-pressed={board === Boolean(i)}
                    onClick={() => setBoard(Boolean(i))}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="hb-density">
                {[msg('展开'), msg('紧凑')].map((label, i) => (
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    key={label}
                    aria-pressed={compact === Boolean(i)}
                    onClick={() => setCompact(Boolean(i))}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <Button variant="rimless" embedded type="button" className="hb-link" onClick={() => onNavigate('/todos')}>
                {msg('查看全部待办')} <ArrowRight size={13} />
              </Button>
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
                  focused={!editing && t.status === 'pending' && focusedId === t.id}
                  onFocusRow={setFocusedId}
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
                <small>
                  <ExecutionSpinner inline />
                  {w.key}
                </small>
                <strong ref={overflowTooltip}>{w.title}</strong>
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
