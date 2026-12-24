import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { X, ChevronDown, RefreshCw, animateDrawerExit } from '@fasrun/ui';
import { insightStyles } from './personal-insight-styles.js';
export type LoadReport<T> = (offset: number, signal: AbortSignal) => Promise<T>;
export function useReport<T extends { orgId: string; scope: { memberId: string; teamIds: readonly string[] | null } }>(
  initial: T,
  load?: LoadReport<T>,
  poll = false,
) {
  const [period, setPeriod] = useState(0);
  const [result, setValue] = useState<T | null>(null);
  const value = result ?? initial;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  async function refresh(next = period) {
    if (!load) return;
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    setBusy(true);
    try {
      const fresh = await load(next, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (
        fresh.orgId !== initial.orgId ||
        fresh.scope.memberId !== initial.scope.memberId ||
        JSON.stringify(fresh.scope.teamIds?.slice().sort()) !== JSON.stringify(initial.scope.teamIds?.slice().sort())
      )
        throw Error();
      setValue(fresh);
      setPeriod(next);
      setError('');
    } catch {
      if (!ctrl.signal.aborted) setError('更新失败，已保留上次结果，请刷新重试。');
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    setValue(null);
    setPeriod(0);
    setBusy(false);
    setError('');
    return () => request.current?.abort();
  }, [load ? initial : undefined]);
  useEffect(() => {
    if (!poll || !load || busy) return;
    const id = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    return () => clearInterval(id);
  });
  return {
    value,
    period,
    refresh,
    error,
    busy,
    button: (
      <button type="button" disabled={!load || busy} onClick={() => void refresh()}>
        <RefreshCw size={13} />
        {busy ? '刷新中' : '刷新'}
      </button>
    ),
  };
}
export function Surface({
  page,
  icon,
  title,
  subtitle,
  controls,
  error,
  children,
}: {
  page: string;
  icon: ReactNode;
  title: ReactNode;
  subtitle: string;
  controls: ReactNode;
  error: string;
  children: ReactNode;
}) {
  return (
    <div data-testid={'page-personal-' + page} className={'ins-page ins-' + page}>
      <style>{insightStyles}</style>
      <header className="ip-head">
        <div className="ip-line">
          <span className="ip-badge">{icon}</span>
          <div>
            <h1>{title}</h1>
            <div className="ip-sub">{subtitle}</div>
          </div>
        </div>
        <div className="ip-line" data-fasrun-page-actions="">
          {controls}
        </div>
      </header>
      {error && <div role="alert">{error}</div>}
      {children}
    </div>
  );
}
export function Drawer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = el.current!;
    d.showModal?.();
    return () => {
      if (d.open) {
        animateDrawerExit(d);
        d.close();
      }
    };
  }, []);
  return (
    <dialog
      ref={el}
      aria-label={title}
      className="ip-drawer fr-drawer-motion"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === el.current && e.clientX < el.current.getBoundingClientRect().left) close();
      }}
    >
      <div className="ip-between fr-drawer-header">
        <h2>{title}</h2>
        <button type="button" aria-label="关闭" className="fr-drawer-close" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <section className="fr-form-body">{children}</section>
    </dialog>
  );
}
export function Switcher({
  icons,
  items,
  value,
  change,
  label,
}: {
  icons?: Record<string, ReactNode>;
  items: string[];
  value: string;
  change: (item: string) => void;
  label: string;
}) {
  return (
    <div className="ip-switch" role="group" aria-label={label}>
      {items.map((i) => (
        <button type="button" key={i} aria-pressed={value === i} onClick={() => change(i)}>
          {icons?.[i]}
          {i}
        </button>
      ))}
    </div>
  );
}
export function Meter({ ratio, tone }: { ratio: number; tone?: string | undefined }) {
  return (
    <span className="ip-meter">
      <i style={{ width: Math.max(0, Math.min(100, ratio * 100)) + '%', background: tone }} />
    </span>
  );
}
export function Empty({ children = '当前范围暂无数据' }: { children?: ReactNode }) {
  return <div className="ip-empty">{children}</div>;
}
export function useFindShortcut() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        e.stopPropagation();
        ref.current?.focus();
      }
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return ref;
}
export const shortId = (id: string) => (id.startsWith('wrk_') ? id.slice(-8) : id);
export const dateLabel = (d: string | null) => d?.slice(5) ?? '—';
export const spanLabel = (s: { fromDate: string | null; toDate: string | null }) =>
  dateLabel(s.fromDate) + ' – ' + dateLabel(s.toDate);
export function Picker({
  className,
  label,
  options,
  selected,
  change,
  shortcut = false,
}: {
  label: string;
  className?: string;
  options: { id: string; name: string }[];
  selected: string[];
  change: (ids: string[]) => void;
  shortcut?: boolean;
}) {
  const [open, toggle] = useState(false),
    [search, find] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function outside(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) toggle(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) {
        toggle(false);
        ref.current?.querySelector('button')?.focus();
      }
      if (
        shortcut &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        e.stopPropagation();
        toggle(true);
      }
    }
    window.addEventListener('keydown', key, true);
    document.addEventListener('click', outside);
    return () => {
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('click', outside);
    };
  }, [open, shortcut]);
  return (
    <div ref={ref} className={className ? 'ip-popup ' + className : 'ip-popup'}>
      <button type="button" aria-expanded={open} onClick={() => toggle(!open)}>
        <span>{label}</span>
        {shortcut && <small>⌘K</small>}
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="ip-menu ip-stack">
          <input
            autoFocus
            aria-label="搜索选项"
            placeholder="搜索…"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <button onClick={() => change([])}>全部</button>
          {options
            .filter((x) => x.name.includes(search))
            .map((x) => (
              <div className="ip-between" key={x.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={!selected.length || selected.includes(x.id)}
                    onChange={(e) => {
                      const ids = selected.length ? selected : options.map((y) => y.id);
                      change(e.target.checked ? [...ids, x.id] : ids.filter((k) => k !== x.id));
                    }}
                  />
                  {x.name}
                </label>
                <button
                  className="ip-bare"
                  onClick={() => {
                    change([x.id]);
                    toggle(false);
                  }}
                >
                  仅此项
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
