import { useFasrunLocale } from '@fasrun/ui';
import { messages } from '../messages.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ShellToast } from '@fasrun/ui';
type Drawer = 'assistant' | 'quota' | 'profile' | 'notifications';
type Modal = { title: string; message: string; confirmLabel: string; word?: string; run: () => void };
export function useShell(initialAssistant: boolean, initialDirty: boolean) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [collapsed, setCollapsed] = useState(false);
  const [panel, setPanel] = useState<Drawer | null>(initialAssistant ? 'assistant' : null);
  const [popup, setPopup] = useState('');
  const [dialog, setDialog] = useState<Modal | null>(null);
  const [shortcuts, setShortcuts] = useState(false);
  const [toasts, setToasts] = useState<ShellToast[]>([]);
  const [dirty, setDirty] = useState(initialDirty);
  const [tasks, setTasks] = useState<string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const dirtyRef = useRef(initialDirty);
  const markDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);
  const guard = useCallback(
    (run: () => void, additionalDirty = false) => {
      if (!dirtyRef.current && !additionalDirty) {
        run();
        return;
      }
      setDialog({
        title: msg('未保存草稿'),
        message: msg('离开后将丢弃尚未保存的更改。'),
        confirmLabel: msg('放弃并离开'),
        run: () => {
          markDirty(false);
          run();
        },
      });
    },
    [markDirty, msg],
  );
  const logout = useCallback(
    (run: () => void) =>
      setDialog({
        title: msg('退出登录'),
        message: msg('仅退出当前浏览器会话，已签发的 PAT 与客户端不受影响。'),
        word: msg('退出'),
        confirmLabel: msg('确认退出'),
        run,
      }),
    [msg],
  );
  const toast = useCallback(
    (item: ShellToast) => setToasts((old) => [...old.filter((t) => t.id !== item.id), item].slice(-4)),
    [],
  );
  // Transient feedback belongs to the toast stack. SystemBanner is reserved for ongoing conditions.
  const sequence = useRef(0);
  const notify = useCallback(
    (message: string, tone: ShellToast['tone'] = 'success', action?: ShellToast['action']) => {
      toast({ id: 'notice-' + ++sequence.current, tone, message, ...(action ? { action } : {}) });
    },
    [toast],
  );
  const progress = useCallback((id: string, ms: number, done?: () => void) => {
    clearTimeout(timers.current.get(id));
    setTasks((old) => [...old.filter((t) => t !== id), id]);
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        setTasks((old) => old.filter((t) => t !== id));
        done?.();
      }, ms),
    );
  }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (!popup) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-popup="' + popup + '"]')) setPopup('');
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [popup]);
  const dismiss = useCallback(() => {
    setPanel(null);
    setPopup('');
  }, []);
  const open = (next: Drawer) => {
    setPopup('');
    setPanel(next);
  };
  const toggle = (next: string) => setPopup((before) => (before === next ? '' : next));
  return {
    collapsed,
    setCollapsed,
    panel,
    setPanel,
    open,
    popup,
    setPopup,
    toggle,
    dialog,
    setDialog,
    shortcuts,
    setShortcuts,
    toasts,
    setToasts,
    toast,
    notify,
    dirty,
    markDirty,
    guard,
    logout,
    progress,
    busy: tasks.length > 0,
    dismiss,
  };
}
