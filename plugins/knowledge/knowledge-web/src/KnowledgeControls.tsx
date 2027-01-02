import {
  FormError,
  Button,
  Input,
  Dialog,
  Drawer,
  TablePagination,
  usePagedRows,
  Copy,
  Search,
  ArrowLeft,
  Eye,
  FileText,
} from '@fasrun/ui';
import { useId, useState, useLayoutEffect, type ReactNode } from 'react';

export function CopyText({ value, label = '复制' }: { value: string; label?: string }) {
  const [feedback, set] = useState('');
  return (
    <Button
      variant="rimless"
      embedded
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
    </Button>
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
      <Input
        variant="decorated"
        className="field-input"
        type="search"
        aria-keyshortcuts="/"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {!value && (
        <kbd className="kbd-cap" aria-hidden>
          /
        </kbd>
      )}
    </label>
  );
}

export function Sheet({
  title,
  badges,
  footerNote,
  lint,
  disabled = false,
  back,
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
  footerNote?: ReactNode;
  lint?: ReactNode;
  disabled?: boolean;
  back?: (() => void) | undefined;
  close: () => void;
  children: ReactNode;
  actions?: ReactNode;
  save?: () => Promise<void>;
  submit?: ReactNode;
  small?: boolean;
  dirty?: boolean;
  tabs?: ReactNode;
}) {
  const [discard, setDiscard] = useState<'close' | 'back'>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const form = useId();
  function cancel() {
    if (!busy) {
      if (dirty) setDiscard('close');
      else close();
    }
  }

  const content = (
    <>
      {tabs}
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
      {lint}
      {error && (
        <FormError className="k-error" as="div">
          {error}
        </FormError>
      )}

      {discard && (
        <Dialog
          className="k-modal"
          title="放弃未保存的修改？"
          onClose={() => setDiscard(undefined)}
          footer={
            <>
              <Button variant="rimless" embedded className="btn btn-secondary" onClick={() => setDiscard(undefined)}>
                继续编辑
              </Button>
              <Button
                variant="rimless"
                embedded
                className="btn btn-danger-soft"
                onClick={discard === 'back' ? back : close}
              >
                放弃修改
              </Button>
            </>
          }
        >
          未保存的修改将丢失。
        </Dialog>
      )}
    </>
  );
  const footer = (
    <>
      <span className="wf-sub">{footerNote ?? (save && !small ? '保存后保留历史记录' : '')}</span>
      <div className="k-row">
        <Button variant="rimless" embedded className="btn btn-secondary btn-sm" disabled={busy} onClick={cancel}>
          {save ? '取消' : '关闭'}
        </Button>
        {actions}
        {save && (
          <Button
            variant="primary"
            embedded
            className="btn btn-primary btn-sm"
            disabled={busy || disabled}
            type="submit"
            form={form}
          >
            {busy ? '提交中…' : submit}
          </Button>
        )}
      </div>
    </>
  );
  const props = {
    title,
    closeDisabled: busy,
    onClose: cancel,
    closeLabel: '关闭',
    actions: back && (
      <Button
        variant="rimless"
        embedded
        type="button"
        className="btn btn-ghost btn-sm drawer-back"
        disabled={busy}
        onClick={() => (dirty ? setDiscard('back') : back())}
      >
        <ArrowLeft size={13} />
        返回详情
      </Button>
    ),
  };
  return small ? (
    <Dialog {...props} className="k-modal" footer={footer}>
      {badges}
      {content}
    </Dialog>
  ) : (
    <Drawer
      mask
      footer={null}
      {...props}
      size="lg"
      layout="panel"
      className="k-drawer"
      heading={
        <>
          <div className="drawer-sub-row">{badges}</div>
          <h2 className="drawer-title">{title}</h2>
        </>
      }
    >
      {content}
      <footer className="drawer-footer">{footer}</footer>
    </Drawer>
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

export function useTablePage<T>(items: readonly T[], label: string, query: string, sort?: string, filter?: string) {
  const { rows, offset, scroll, reset, pagination } = usePagedRows(items);
  const { setPage } = pagination;
  useLayoutEffect(() => {
    setPage(0);
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [query, sort, filter, scroll, setPage]);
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

export function PreviewModes({
  label,
  source,
  showSource,
  format = 'YAML 源码',
}: {
  format?: string;
  label: string;
  source: boolean;
  showSource: (value: boolean) => void;
}) {
  return (
    <div className="process-modes" role="group" aria-label={label}>
      <Button variant="rimless" embedded type="button" aria-pressed={!source} onClick={() => showSource(false)}>
        <Eye size={14} />
        渲染视图
      </Button>
      <Button variant="rimless" embedded type="button" aria-pressed={source} onClick={() => showSource(true)}>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m9 6-6 6 6 6m6-12 6 6-6 6" />
        </svg>
        {format}
      </Button>
    </div>
  );
}
export function PreviewToolbar({
  path,
  label,
  source,
  showSource,
  format,
  value,
  copyLabel,
}: {
  path: string;
  label: string;
  source: boolean;
  showSource: (value: boolean) => void;
  format?: string;
  value: string;
  copyLabel?: string;
}) {
  return (
    <div className="source-preview-bar process-preview">
      <span className="mono">
        <FileText size={15} />
        <span className="process-path" title={path}>
          {path}
        </span>
      </span>
      <PreviewModes label={label} format={format ?? 'YAML 源码'} source={source} showSource={showSource} />
      <CopyText label={copyLabel ?? '复制'} value={value} />
    </div>
  );
}

export function NumberedSource({
  label,
  lines,
  version,
  path,
}: {
  label: string;
  lines: string[];
  version: string;
  path: string;
}) {
  return (
    <section className="process-source">
      <div className="process-source-bar">
        <span className="process-path" title={path}>
          {path}
        </span>
        <span>· {version}</span>
        <span>{lines.length} 行</span>
      </div>
      <div className="process-lines" role="region" aria-label={label} tabIndex={0}>
        {lines.map((line, i) => (
          <div key={i} className="process-line">
            <span aria-hidden="true">{i + 1}</span>
            <code>{line}</code>
          </div>
        ))}
      </div>
    </section>
  );
}
