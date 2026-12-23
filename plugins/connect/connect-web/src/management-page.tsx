import { useEffect, useRef, useState } from 'react';
import { Copy, KeyRound, ToastStack, X, Search, useFasrunLocale, type ShellToast } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import { connectorStyles } from './connector-styles.js';
export interface PageProps {
  orgId?: string;
  busy?: boolean;
  refresh?: () => void;
}
export const statusLabels = {
  healthy: '健康',
  degraded: '降级',
  disabled: '已停用',
  unknown: '未知',
  enabled: '已启用',
  all: '全部',
};
type Filter = keyof typeof statusLabels;

const connectorErrors = new Map([
  ['connect.name_taken', '该连接器名称已使用，请换一个名称。'],
  ['connect.conflict', '连接器已更新，请重新打开后再编辑。'],
  ['connect.invalid_scope', '授权范围格式不正确。'],
  ['connect.invalid_mapping', '请检查工单字段和团队状态映射。'],
  ['connect.invalid_settings', '请检查名称、授权范围和策略。'],
  ['connect.host_changed', '新增主机请单独登记连接器。'],
  ['connect.verification_failed', '验证未通过，请检查凭据和授权范围。'],
  ['connect.not_found', '连接器已停用或不存在，请刷新列表。'],
]);

export function connectorError(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  if ('code' in error && typeof error.code === 'string') {
    const reason = connectorErrors.get(error.code);
    if (reason) return reason;
  }
  if ('status' in error) {
    if (error.status === 404) return '连接器接口不可用，请确认 Core 已更新并重启。';
    if (error.status === 403) return '当前账号无权管理此连接器。';
    if (typeof error.status === 'number' && error.status >= 500) return '连接器服务暂时不可用，请稍后重试。';
  }
  return fallback;
}

export function useManagementPage<Overlay>(
  props: PageProps,
  placeholderKey: string,
  options: Filter[],
  failure?: string,
  counts?: Partial<Record<Filter, number>>,
  shortcut = false,
) {
  const locale = useFasrunLocale(),
    msg = repositoryMessages(locale);
  const placeholder = msg(placeholderKey);
  const [query, setQuery] = useState(''),
    [status, setStatus] = useState<Filter>('all');
  const [overlay, setOverlay] = useState<Overlay>();
  const [error, setError] = useState('');
  const [operation, setOperation] = useState('');
  const [toast, setToast] = useState<ShellToast>();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!shortcut || overlay) return;
    function focusSearch(e: KeyboardEvent) {
      const input = search.current;
      if (
        !input ||
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 'k' ||
        document.querySelector('[role="dialog"],[aria-modal="true"]')
      )
        return;
      e.preventDefault();
      input.focus();
      input.select();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, [shortcut, overlay]);
  const sequence = useRef(0);
  const busy = !!operation || !!props.busy;
  function notify(message: string, tone: ShellToast['tone'] = 'success') {
    setToast({ id: String(++sequence.current), tone, message });
  }
  function open(value?: Overlay) {
    if (!busy) {
      setError('');
      setOverlay(value);
    }
  }
  function reset() {
    setQuery('');
    setStatus('all');
  }
  function stamp(value: string | null) {
    if (!value || value === '—') return '—';
    const date = new Date(value);
    return Number.isNaN(date.valueOf())
      ? value
      : date.toLocaleString(locale, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        });
  }
  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify(msg('已复制'));
    } catch {
      notify(msg('无法复制，请选中文本手动复制。'), 'error');
    }
  }
  function copy(value: string, fingerprint = false) {
    if (!value || value === '—') return '—';
    return (
      <button type="button" className="fingerprint-pill" title={value} onClick={() => void copyText(value)}>
        {fingerprint && <KeyRound size={13} />}
        <span>{value}</span>
        <Copy size={12} />
      </button>
    );
  }
  async function save(task: () => void | Promise<void>, message: string, returnTo?: Overlay) {
    if (busy) return;
    setOperation('save');
    setError('');
    try {
      await task();
      setOverlay(returnTo);
      if (overlay === 'credential' || overlay === 'client') reset();
      notify(message);
      props.refresh?.();
    } catch (e) {
      const fallback = overlay === 'credential' ? '登记失败，请检查平台配置、权限和凭据后重试。' : failure;
      const reason = fallback
        ? msg(connectorError(e, fallback))
        : e instanceof Error
          ? e.message
          : msg('操作失败，请重试。');
      if (overlay) setError(reason);
      else notify(reason, 'error');
    } finally {
      setOperation('');
    }
  }
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());

  const chrome = (
    <>
      <style>{connectorStyles}</style>{' '}
      <ToastStack items={toast ? [toast] : []} onDismiss={(id) => setToast((t) => (t?.id === id ? undefined : t))} />
    </>
  );
  const toolbar = (
    <div className="workspace-header">
      {' '}
      <div className="workspace-toolbar">
        <div className="search-box" data-fasrun-form="">
          <Search size={15} />
          <input
            ref={search}
            className="field-input search-input"
            aria-label={placeholder}
            placeholder={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {shortcut && !query && (
            <kbd className="kbd-hint" aria-hidden="true">
              ⌘K
            </kbd>
          )}
          {query && (
            <button
              type="button"
              className="search-clear"
              aria-label={msg('清除搜索')}
              onClick={() => {
                setQuery('');
                search.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <div className="filter-pills">
          {options.map((key) => (
            <button
              key={key}
              type="button"
              className={'filter-pill' + (key === status ? ' active' : '')}
              aria-pressed={key === status}
              onClick={() => setStatus(key)}
            >
              {msg(statusLabels[key])}
              {counts && <span className="tab-count">{counts[key] ?? 0}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
  return {
    msg,
    toolbar,
    chrome,
    overlay,
    open,
    stamp,
    error,
    setError,
    copy,
    save,
    operation,
    setOperation,
    busy,
    status,
    query,
    setStatus,
    copyText,
    notify,
    matches,
    reset,
  };
}
