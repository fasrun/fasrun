import {
  PageHeader,
  FormError,
  TabBar,
  StateView,
  Button,
  Checkbox,
  Input,
  DateRangePicker,
  type DateRange,
  isSearchShortcut,
  ChevronDown,
  RefreshCw,
  DetailDrawer,
} from '@fasrun/ui';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import styles from './Reports.module.css';
type Period = number | DateRange;
export type LoadReport<T> = (offset: Period, signal: AbortSignal) => Promise<T>;
export function useReport<
  T extends {
    orgId: string;
    scope: { memberId: string; teamIds: readonly string[] | null; fromDate: string | null; toDate: string | null };
  },
>(report: T | undefined, load: LoadReport<T> | undefined, preview: (period?: Period) => T, poll = false) {
  const [selected, setPeriod] = useState<Period>();
  const [result, setValue] = useState<T | null>(null);
  const initial = useMemo(() => report ?? preview(selected), [report, preview, selected]);
  const value = result ?? initial;
  // Demo data spans a fixed interval that need not match a live shortcut.
  const from = initial.scope?.fromDate;
  const to = initial.scope?.toDate;
  const period: Period = selected ?? (!report && !load && from && to ? [from, to] : 0);
  const available = !!load || !report;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  async function refresh(next = period) {
    if (!load) {
      if (!report) setPeriod(next);
      return;
    }
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    setBusy(true);
    try {
      const fresh = await load(next, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (
        !initial.scope ||
        !fresh.scope ||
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
    setPeriod(undefined);
    setBusy(false);
    setError('');
    return () => request.current?.abort();
  }, [report, initial.orgId, initial.scope?.memberId, JSON.stringify(initial.scope?.teamIds)]);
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
    available,
    custom: typeof period !== 'number',
    calendar(label: string, reset?: () => void) {
      return (
        <DateRangePicker
          aria-label={label}
          disabled={!available}
          value={[value.scope?.fromDate ?? '', value.scope?.toDate ?? '']}
          onValueChange={(dates) => {
            reset?.();
            void refresh(dates);
          }}
        />
      );
    },
    refresh,
    error,
    busy,
    button: (
      <Button
        variant="rimless"
        embedded
        className="ip-refresh"
        type="button"
        disabled={!available || busy}
        onClick={() => void refresh()}
      >
        <RefreshCw size={13} />
        {busy ? '刷新中' : '刷新'}
      </Button>
    ),
  };
}
export function Surface({
  page,
  tabs,
  title,
  subtitle,
  controls,
  error,
  children,
}: {
  page: 'analytics' | 'costs' | 'activity';
  tabs?: ReactNode;
  title: string;
  subtitle: string;
  controls: ReactNode;
  error: string;
  children: ReactNode;
}) {
  return (
    <div
      data-testid={'page-personal-' + page}
      className={['ins-page', 'ins-' + page, styles['page'], styles[page]].join(' ')}
    >
      <PageHeader
        className="ip-head"
        title={title}
        srOnlyTitle={!!tabs}
        subtitle={tabs ? null : subtitle}
        badge={
          tabs ? (
            <>
              <TabBar label={title} className="ip-tabs" variant="page" selectionMode="toggle">
                {tabs}
              </TabBar>
              <span className="ip-sr">{subtitle}</span>
            </>
          ) : null
        }
        actions={
          <div className="ip-line ip-actions" data-fasrun-page-actions="">
            {controls}
          </div>
        }
      />
      {error && <FormError as="div">{error}</FormError>}
      {children}
    </div>
  );
}
export function Drawer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <DetailDrawer open mask title={title} onClose={close} className="ip-drawer">
      <section>{children}</section>
    </DetailDrawer>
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
        <Button variant="rimless" embedded type="button" key={i} aria-pressed={value === i} onClick={() => change(i)}>
          {icons?.[i]}
          {i}
        </Button>
      ))}
    </div>
  );
}
export function Meter({ ratio, tone }: { ratio: number; tone?: string | undefined }) {
  return (
    <span className="ip-meter">
      <i
        className={styles['segment']}
        style={{ width: Math.max(0, Math.min(100, ratio * 100)) + '%', '--chart-fill': tone } as React.CSSProperties}
      />
    </span>
  );
}
export function Empty({ children = '当前范围暂无数据' }: { children?: ReactNode }) {
  return (
    <div className="ip-empty">
      <StateView compact variant="empty" title={children} />
    </div>
  );
}
export function useFindShortcut() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (isSearchShortcut(e)) {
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
  options: { id: string; name: string; searchText?: string }[];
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
      if (shortcut && isSearchShortcut(e)) {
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
      <Button variant="rimless" embedded type="button" aria-expanded={open} onClick={() => toggle(!open)}>
        <span>{label}</span>
        {shortcut && <small>/</small>}
        <ChevronDown size={13} aria-hidden="true" />
      </Button>
      {open && (
        <div className="ip-menu ip-stack">
          <Input
            autoFocus
            aria-label="搜索选项"
            placeholder="搜索…"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <Button variant="rimless" embedded onClick={() => change([])}>
            全部
          </Button>
          {options
            .filter((x) => x.name.includes(search) || x.searchText?.includes(search))
            .map((x) => (
              <div className="ip-between" key={x.id}>
                <label>
                  <Checkbox
                    labelled

                    checked={!selected.length || selected.includes(x.id)}
                    onChange={(e) => {
                      const ids = selected.length ? selected : options.map((y) => y.id);
                      change(e.target.checked ? [...ids, x.id] : ids.filter((k) => k !== x.id));
                    }}
                  />
                  {x.name}
                </label>
                <Button
                  variant="rimless"
                  embedded
                  className="ip-bare"
                  onClick={() => {
                    change([x.id]);
                    toggle(false);
                  }}
                >
                  仅此项
                </Button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
