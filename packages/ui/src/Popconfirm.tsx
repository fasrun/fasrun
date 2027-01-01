import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './components.js';
import { Info, CircleAlert, AlertTriangle } from './icons.js';
import { useFasrunLocale } from './locale.js';
export interface PopconfirmProps {
  title: ReactNode | (() => ReactNode);
  type?: 'warning' | 'error' | 'info';
  okText?: string;
  cancelText?: string;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
  arrow?: 'top' | 'bottom' | 'left' | 'right';
  danger?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  disabled?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}
/** Wrap a focusable trigger. Arrow describes the edge of the bubble facing the trigger. */
export function Popconfirm({
  title,
  children,
  placement,
  type = 'warning',
  okText,
  cancelText,
  arrow = placement ? ({ top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const)[placement] : 'top',
  onConfirm,
  onCancel,
  confirmLabel = okText,
  cancelLabel = cancelText,
  disabled,
  danger = type === 'error',
}: PopconfirmProps) {
  const Icon = type === 'info' ? Info : type === 'error' ? CircleAlert : AlertTriangle;
  const en = useFasrunLocale() === 'en';
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const id = useId(),
    root = useRef<HTMLSpanElement>(null),
    panel = useRef<HTMLSpanElement>(null);
  function close(cancel: boolean, focus = true) {
    setOpen(false);
    setError('');
    if (focus) root.current?.querySelector<HTMLElement>('button,a,[tabindex]')?.focus();
    if (cancel) onCancel?.();
  }
  useLayoutEffect(() => {
    const trigger = root.current,
      menu = panel.current;
    if (!open || !trigger || !menu) return;
    menu.showPopover?.();
    const position = () => {
      const box = trigger.getBoundingClientRect(),
        w = menu.offsetWidth,
        h = menu.offsetHeight;
      const x = box.left + box.width / 2,
        y = box.top + box.height / 2;
      const gaps = { top: innerHeight - box.bottom, bottom: box.top, left: innerWidth - box.right, right: box.left };
      const other = ({ top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const)[arrow];
      let side = arrow;
      if (gaps[arrow] < (arrow === 'top' || arrow === 'bottom' ? h : w) + 16 && gaps[other] > gaps[arrow]) side = other;
      if ((side === 'left' || side === 'right') && gaps[side] < w + 16)
        side = gaps.top >= gaps.bottom ? 'top' : 'bottom';
      const left = Math.max(
        8,
        Math.min(
          innerWidth - w - 8,
          side === 'left' ? box.right + 10 : side === 'right' ? box.left - w - 10 : x - w / 2,
        ),
      );
      const top = Math.max(
        8,
        Math.min(
          innerHeight - h - 8,
          side === 'top' ? box.bottom + 10 : side === 'bottom' ? box.top - h - 10 : y - h / 2,
        ),
      );
      menu.dataset.arrow = side;
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
      menu.style.setProperty('--pointer-x', Math.min(w - 16, Math.max(16, x - left)) + 'px');
      menu.style.setProperty('--pointer-y', Math.min(h - 16, Math.max(16, y - top)) + 'px');
    };
    const outside = (e: Event) => {
      if (!busy && !trigger.contains(e.target as Node)) close(true, false);
    };
    position();
    menu.querySelector('button')?.focus();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, arrow, busy, error, onCancel]);
  async function confirm() {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onConfirm();
      close(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : en ? 'Action failed' : '操作失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <span
      ref={root}
      style={{ display: 'inline-flex' }}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!busy) close(true);
        }
      }}
    >
      <span
        style={{ display: 'inline-flex' }}
        onClick={(e) => {
          e.preventDefault();
          if (!disabled && !busy) {
            if (open) close(true);
            else setOpen(true);
          }
        }}
      >
        {children}
      </span>
      {open && (
        <span ref={panel} className="fr-popconfirm" popover="manual" role="dialog" aria-labelledby={id}>
          <span id={id}>
            <Icon
              aria-hidden
              size={16}
              style={{
                color:
                  type === 'error'
                    ? 'var(--fasrun-color-danger)'
                    : type === 'info'
                      ? 'var(--fasrun-color-info)'
                      : 'var(--fasrun-color-warning)',
              }}
            />
            {typeof title === 'function' ? title() : title}
          </span>
          {error && <span role="alert">{error}</span>}
          <span>
            <Button size="sm" disabled={busy} onClick={() => close(true)}>
              {cancelLabel ?? (en ? 'Cancel' : '取消')}
            </Button>
            <Button
              size="sm"
              variant={danger ? 'danger' : 'primary'}
              disabled={busy || disabled}
              onClick={() => void confirm()}
            >
              {confirmLabel ?? (en ? 'Confirm' : '确认')}
            </Button>
          </span>
        </span>
      )}
    </span>
  );
}
