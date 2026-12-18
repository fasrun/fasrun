import { useCallback, useEffect, useRef, useState } from 'react';
import type { ShellToast } from '@fasrun/ui';
type Drawer = 'assistant' | 'quota' | 'profile' | 'notifications';
type Modal = { title: string; message: string; confirmLabel: string; word?: string; run: () => void };
export function useShell(initialAssistant: boolean, initialDirty: boolean) {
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
    (run: () => void) => {
      if (!dirtyRef.current) {
        run();
        return;
      }
      setDialog({
        title: '未保存草稿',
        message: '离开后将丢弃尚未保存的更改。',
        confirmLabel: '放弃并离开',
        run: () => {
          markDirty(false);
          run();
        },
      });
    },
    [markDirty],
  );
  const logout = useCallback(
    (run: () => void) =>
      setDialog({
        title: '退出登录',
        message: '仅退出当前浏览器会话，已签发的 PAT 与客户端不受影响。',
        word: '退出',
        confirmLabel: '确认退出',
        run,
      }),
    [],
  );
  const toast = useCallback(
    (item: ShellToast) => setToasts((old) => [...old.filter((t) => t.id !== item.id), item].slice(-4)),
    [],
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
    dirty,
    markDirty,
    guard,
    logout,
    progress,
    busy: tasks.length > 0,
    dismiss,
  };
}
