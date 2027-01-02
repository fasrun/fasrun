import {
  Button,
  Checkbox,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  GitPullRequest,
  MessageSquare,
  overflowTooltip,
  Play,
  ShieldCheck,
  User,
  X,
} from '@fasrun/ui';
import { useEffect, useRef, useState } from 'react';
import { ACTIVITY_TYPES, type ActivityType, type InsightTask } from '@fasrun/plugin-insight-common';

export interface EventRow {
  id: string;
  work: string;
  title: string;
  key: string;
  time: string;
  actor: string;
  repo: string;
  mine: boolean;
  summary: string;
  type: ActivityType;
  team: string;
  task?: InsightTask;
  attempt?: number;
  representative?: string;
  quote?: string;
  tone?: 'failed' | 'cancelled' | 'completed' | 'question' | 'started';
}

export function ActivityTypes({
  events,
  selected,
  change,
}: {
  events: EventRow[];
  selected: readonly ActivityType[];
  change: (ids: ActivityType[]) => void;
}) {
  const [open, toggle] = useState(false);
  const [warning, warn] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const all = selected.length === ACTIVITY_TYPES.length;
  const summary = all ? '评审 · 执行 · 部署 · 规格' : ACTIVITY_TYPES.filter((t) => selected.includes(t)).join(' · ');
  const counts = Map.groupBy(events, (e) => e.type);
  function close() {
    toggle(false);
    root.current?.querySelector('button')?.focus();
  }
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) toggle(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('click', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div ref={root} className="ip-popup ip-type-picker">
      <Button
        variant="rimless"
        embedded
        type="button"
        aria-expanded={open}
        data-filtered={!all}
        title={summary}
        onClick={() => {
          warn(false);
          toggle(!open);
        }}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 4h18l-7 9v7l-4-2v-5z" />
        </svg>
        <span>类型：{summary}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </Button>
      {open && (
        <div role="group" aria-label="动态类型" className="ip-menu">
          {ACTIVITY_TYPES.map((type) => (
            <label key={type}>
              <Checkbox
                labelled

                aria-label={type}
                checked={selected.includes(type)}
                onChange={(e) => {
                  const next = e.target.checked ? [...selected, type] : selected.filter((t) => t !== type);
                  warn(next.length === 0);
                  if (next.length) change(next);
                }}
              />
              {type}
              <small>{counts.get(type)?.length ?? 0}</small>
            </label>
          ))}
          {warning && <small role="status">至少保留 1 种动态类型</small>}
          <div className="ip-between">
            <Button
              variant="rimless"
              embedded
              className="ip-bare"
              onClick={() => {
                warn(false);
                change([...ACTIVITY_TYPES]);
              }}
            >
              全选
            </Button>
            <Button variant="rimless" embedded onClick={close}>
              完成
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const icons = {
  评审: GitPullRequest,
  执行: User,
  部署: Check,
  规格: FileText,
  规则放行: ShieldCheck,
  started: Play,
  failed: X,
  cancelled: X,
  completed: Check,
  question: MessageSquare,
};
function ActivityRow({
  event: e,
  last,
  active,
  choose,
  open,
}: {
  event: EventRow;
  last: boolean;
  active: boolean;
  choose: () => void;
  open: () => void;
}) {
  const Icon = icons[e.tone ?? e.type];
  const label = e.attempt !== undefined ? e.key + ' · 执行 #' + e.attempt : [e.key, e.title].filter(Boolean).join(' ');
  return (
    <Button
      variant="rimless"
      embedded
      type="button"
      className="ip-bare ip-event ip-event-main"
      data-testid={'b15-item-' + e.id}
      data-is-personal={e.mine}
      data-last={last}
      data-pending={!!e.task?.action}
      data-tone={e.tone ?? e.type}
      data-active={active}
      onFocus={choose}
      onClick={() => {
        choose();
        open();
      }}
    >
      <span className="ip-dot">
        <Icon size={14} aria-hidden="true" />
      </span>
      <span className="ip-description">
        <span className="ip-headline">
          <b>{e.actor}</b>{' '}
          {e.tone === 'started' ? (
            <>
              开始执行 <b className="ip-run">{label}</b> <small>（代表 {e.representative}）</small>
            </>
          ) : (
            e.summary
          )}
        </span>
        {e.quote && <span className="ip-quote">{e.quote}</span>}
        <span className="ip-line ip-event-meta">
          <span className="ip-kind" data-kind={e.type}>
            {e.type}
          </span>
          <span className="ip-event-work" ref={overflowTooltip}>
            {label}
          </span>
          {e.repo && <span className="ip-repo">{e.repo.split('/').pop()}</span>}
        </span>
      </span>
      <span className="ip-event-end">
        {e.task?.action && (
          <span className="ip-answer">
            {e.type === '部署' ? '待验收' : e.type === '评审' ? '待评审' : '待回答'}{' '}
            <ArrowRight aria-hidden="true" size={11} />
          </span>
        )}
        <time dateTime={e.time} title={e.time}>
          {e.time.slice(11, 16)}
        </time>
        <ChevronRight size={14} aria-hidden="true" />
      </span>
    </Button>
  );
}

function dayLabel(key: string) {
  const day = new Date(key + 'T00:00:00Z');
  return (
    day.getUTCMonth() +
    1 +
    ' 月 ' +
    day.getUTCDate() +
    ' 日 · ' +
    day.toLocaleDateString('zh-CN', { weekday: 'short', timeZone: 'UTC' })
  );
}

export function ActivityFeed({
  rows,
  selected,
  grouped,
  open,
}: {
  rows: EventRow[];
  selected: string;
  grouped: boolean;
  open: (id: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [cursor, choose] = useState('');
  const active = selected || cursor;
  const groups = Map.groupBy(rows, (e) => (grouped ? e.work : e.time.slice(0, 10)));
  useEffect(() => {
    function move(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.isComposing ||
        !['ArrowDown', 'ArrowUp', 'j', 'k', 'Enter'].includes(e.key)
      )
        return;
      const feed = root.current;
      if (!feed || document.querySelector('.ins-activity [aria-expanded=true]')) return;
      const focused = document.activeElement;
      const drawer = feed.closest('.ins-activity')?.querySelector('.fr-drawer[aria-modal=true]');
      if (drawer) {
        if (
          !drawer.contains(focused) ||
          focused?.matches('input,textarea,select,[contenteditable=true]') ||
          e.key === 'Enter'
        )
          return;
      } else if (focused !== document.body && !feed.contains(focused)) return;
      const current = feed.querySelector<HTMLButtonElement>('[data-active=true]');
      if (e.key === 'Enter') {
        if (current) {
          e.preventDefault();
          current.click();
        }
        return;
      }
      const buttons = [...feed.querySelectorAll<HTMLButtonElement>('.ip-event')];
      const index = current ? buttons.indexOf(current) : -1;
      const next = buttons[Math.max(0, index + (['ArrowDown', 'j'].includes(e.key) ? 1 : -1))];
      if (!next) return;
      e.preventDefault();
      if (drawer) next.click();
      else next.focus({ preventScroll: true });
      next.scrollIntoView?.({ block: 'nearest' });
    }
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  }, []);
  return (
    <div ref={root} className="ip-feed-scroll" data-grouped={grouped}>
      {!rows.length && <div className="ip-empty">当前范围暂无活动</div>}
      {[...groups].map(([key, entries]) => {
        const first = entries[0]!;
        return (
          <div className="ip-group" key={key}>
            {grouped ? (
              <div className="ip-between ip-work-head">
                <div className="ip-line">
                  <span className="ip-work-key">{first.key}</span>
                  {first.title && <b>{first.title}</b>}
                  {first.repo && <span className="ip-repo">{first.repo}</span>}
                  {entries.some((r) => r.task?.action) && <span className="ip-answer">有待响应项</span>}
                </div>
                <small>
                  {entries.length} 条动态 · 最新 {first.time.slice(11, 16)}
                </small>
              </div>
            ) : (
              <div className="ip-between ip-day">
                <span>{dayLabel(key)}</span>
                <span>{entries.length} 条</span>
              </div>
            )}
            {entries.map((e, i) => (
              <ActivityRow
                key={e.id}
                event={e}
                last={i === entries.length - 1}
                active={active === e.id}
                choose={() => choose(e.id)}
                open={() => open(e.id)}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
