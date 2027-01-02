import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import { ToastStack, type ShellToast } from './components.js';
import { useFasrunLocale } from './locale.js';

type Tone = Exclude<ShellToast['tone'], 'loading'>;
export interface NotificationArgs {
  key?: string;
  message: string;
  description?: ReactNode;
  className?: string;
  style?: CSSProperties;
  duration?: number;
  closeable?: boolean;
  maxCount?: number;
  placement?: 'top' | 'topLeft' | 'topRight' | 'bottom' | 'bottomLeft' | 'bottomRight';
  top?: number;
  bottom?: number;
  btn?: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
  onClose?: () => void;
  getContainer?: () => HTMLElement;
}
export interface ToastArgs {
  key?: string;
  title: string;
  duration?: number;
  closable?: boolean;
  description?: string;
  onClose?: () => void;
}
let counter = 0;
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
const refresh = () => listeners.forEach((fn) => fn());
const channel = <T extends { onClose?: () => void }>() => {
  let items: Map<string, T> = new Map();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  function close(key: string) {
    const old = items.get(key);
    if (!old) return;
    clearTimeout(timers.get(key));
    timers.delete(key);
    items = new Map(items);
    items.delete(key);
    refresh();
    old.onClose?.();
  }
  function destroy(key?: string) {
    if (key !== undefined) close(key);
    else [...items.keys()].forEach(close);
  }
  function add(id: string, item: T, duration = 0) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    items = new Map(items).set(id, item);
    if (duration > 0)
      timers.set(
        id,
        setTimeout(() => close(id), duration),
      );
    refresh();
    return id;
  }
  return { add, destroy, close, get: () => items };
};
type Notice = NotificationArgs & { tone: Tone };
const notices = channel<Notice>(),
  toasts = channel<ShellToast & { onClose?: () => void }>();
function send(tone: Tone) {
  return (config: NotificationArgs) => {
    const id = config.key ?? 'message-' + ++counter;
    notices.add(id, { ...config, tone }, config.closeable ? 0 : (config.duration ?? 3) * 1000);
    const limit = Math.max(1, config.maxCount ?? 5);
    for (const key of [...notices.get().keys()].slice(0, -limit)) notices.close(key);
    return id;
  };
}
export const notification = {
  open: send('info'),
  info: send('info'),
  success: send('success'),
  warning: send('warning'),
  error: send('error'),
  close: notices.close,
  destroy: notices.destroy,
};
function showToast(item: ShellToast & { onClose?: () => void }) {
  const entries = toasts.get();
  if (entries.has(item.id)) toasts.close(item.id);
  if (toasts.get().size >= 4) toasts.close(toasts.get().keys().next().value!);
  return toasts.add(item.id, item);
}
function feedback(tone: ShellToast['tone']) {
  return (arg: ToastArgs | string, duration = 3000, closable = false) => {
    const { key, title, ...props } = typeof arg === 'string' ? { title: arg, key: undefined } : arg;
    const id = key ?? 'toast-' + ++counter;
    return showToast({ id, tone, message: title, duration, closable, ...props });
  };
}
export const toast = {
  show: showToast,
  success: feedback('success'),
  info: feedback('info'),
  error: feedback('error'),
  warning: feedback('warning'),
  loading: feedback('loading'),
  destroy: toasts.destroy,
};
const icons = { success: CircleCheck, error: CircleAlert, info: Info, warning: TriangleAlert };
export function MessageHost() {
  const list = useSyncExternalStore(subscribe, notices.get, notices.get);
  const messages = useSyncExternalStore(subscribe, toasts.get, toasts.get);
  const en = useFasrunLocale() === 'en';
  const groups = new Map<string, [string, Notice][]>();
  for (const entry of list) {
    const placement = entry[1].placement ?? 'topRight';
    const group = groups.get(placement);
    if (group) group.push(entry);
    else groups.set(placement, [entry]);
  }
  return (
    <>
      {messages.size > 0 && <ToastStack items={[...messages.values()]} onDismiss={toasts.close} />}
      {[...groups].map(([placement, entries]) => {
        const origin = entries[0]![1],
          bottom = placement.startsWith('bottom');
        const stack = (
          <div
            key={placement}
            className="fr-notifications"
            data-position={placement}
            style={bottom ? { bottom: origin.bottom ?? 20 } : { top: origin.top ?? 20 }}
          >
            {entries.map(([id, v]) => {
              const Icon = icons[v.tone];
              return (
                <div
                  key={id}
                  className={['fr-notice', v.className].filter(Boolean).join(' ')}
                  role={v.tone === 'error' ? 'alert' : 'status'}
                  data-tone={v.tone}
                  style={v.style}
                  onClick={v.onClick}
                >
                  {v.icon ?? <Icon size={20} aria-hidden="true" />}
                  <div>
                    <strong>{v.message}</strong>
                    {v.description && <div>{v.description}</div>}
                    {v.btn}
                  </div>
                  {(v.closeable || v.duration === 0) && (
                    <button
                      type="button"
                      aria-label={en ? 'Close' : '关闭'}
                      onClick={(e) => {
                        e.stopPropagation();
                        notices.close(id);
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
        return origin.getContainer ? createPortal(stack, origin.getContainer(), placement) : stack;
      })}
    </>
  );
}
