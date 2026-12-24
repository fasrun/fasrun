import { useId, useRef, useState, useLayoutEffect, type ReactNode } from 'react';
import { animateDrawerExit, TablePagination, usePagedRows, Copy, Search, X } from '@fasrun/ui';

export function CopyText({ value, label = '复制' }: { value: string; label?: string }) {
  const [feedback, set] = useState('');
  return (
    <button
      type="button"
      className="btn btn-secondary btn-xs"
      aria-live="polite"
      onClick={() => {
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(value))
          .then(
            () => set('已复制'),
            () => set('复制失败，请手动复制'),
          );
      }}
      onBlur={() => set('')}
    >
      <Copy size={13} />
      {feedback || label}
    </button>
  );
}

export function Find({
  placeholder,
  value,
  change,
}: {
  placeholder: string;
  value: string;
  change: (next: string) => void;
}) {
  return (
    <label className="search-wrap field-search">
      <Search size={14} />
      <input
        className="input field-input"
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      <span className="kbd" aria-hidden>
        ⌘K
      </span>
    </label>
  );
}

function Layer({
  title,
  small,
  children,
  close,
}: {
  title: string;
  small: boolean;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => {
      if (el.classList.contains('fr-drawer-motion')) animateDrawerExit(el);
      el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={small ? 'k-modal' : 'k-drawer fr-drawer-motion'}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) close();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      }}
    >
      {children}
    </dialog>
  );
}

export function Sheet({
  title,
  badges,
  close,
  children,
  actions,
  save,
  submit,
  small = false,
  dirty = false,
  tabs,
}: {
  title: string;
  badges?: ReactNode;
  close: () => void;
  children: ReactNode;
  actions?: ReactNode;
  save?: () => Promise<void>;
  submit?: string;
  small?: boolean;
  dirty?: boolean;
  tabs?: ReactNode;
}) {
  const [discard, setDiscard] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const form = useId();
  function cancel() {
    if (!busy) {
      if (dirty) setDiscard(true);
      else close();
    }
  }
  return (
    <Layer title={title} small={small} close={cancel}>
      <header className="drawer-header">
        <div className="drawer-header-top">
          <div>
            <div className="drawer-sub-row">{badges}</div>
            <h2 className="drawer-title">{title}</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost fr-drawer-close"
            aria-label="关闭"
            disabled={busy}
            onClick={cancel}
          >
            <X size={16} />
          </button>
        </div>
        {tabs}
      </header>
      {save ? (
        <form
          className="drawer-body"
          id={form}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            setError('');
            void save().then(close, (err: unknown) => {
              setError(err instanceof Error ? err.message : '保存失败，请重试');
              setBusy(false);
            });
          }}
        >
          <fieldset disabled={busy}>{children}</fieldset>
        </form>
      ) : (
        <div className="drawer-body">{children}</div>
      )}
      {error && (
        <div className="k-error" role="alert">
          {error}
        </div>
      )}
      <footer className="drawer-footer">
        <span className="wf-sub">{save && !small ? '保存后保留历史记录' : ''}</span>
        <div className="k-row">
          <button className="btn btn-secondary btn-sm" disabled={busy} onClick={cancel}>
            {save ? '取消' : '关闭'}
          </button>
          {actions}
          {save && (
            <button className="btn btn-primary btn-sm" disabled={busy} type="submit" form={form}>
              {busy ? '提交中…' : submit}
            </button>
          )}
        </div>
      </footer>
      {discard && (
        <Layer small title="放弃未保存的修改？" close={() => setDiscard(false)}>
          <h2 className="drawer-header">放弃未保存的修改？</h2>
          <footer className="drawer-footer">
            <button className="btn btn-secondary" onClick={() => setDiscard(false)}>
              继续编辑
            </button>
            <button className="btn btn-danger-soft" onClick={close}>
              放弃修改
            </button>
          </footer>
        </Layer>
      )}
    </Layer>
  );
}
export function Source({ title, value }: { title: string; value: string }) {
  return (
    <>
      <div className="source-preview-bar">
        <strong className="mono">{title}</strong>
        <CopyText key={value} value={value} />
      </div>
      <pre className="k-code">{value}</pre>
    </>
  );
}

export function useTablePage<T>(items: readonly T[], label: string) {
  const { rows, offset, scroll, reset, pagination } = usePagedRows(items);
  return {
    rows,
    scroll,
    reset,
    footer: (
      <div className="table-footer">
        <span aria-live="polite">
          显示 {rows.length ? offset + 1 : 0}–{offset + rows.length} / 共 {items.length} 条{label}
        </span>
        <TablePagination {...pagination} label={label + '分页'} />
      </div>
    ),
  };
}
