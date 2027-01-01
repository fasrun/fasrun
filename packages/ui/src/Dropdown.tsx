import { useEffect, useId, useLayoutEffect, useState, type MouseEventHandler, type ReactNode } from 'react';
import { ChevronDown } from './icons.js';
import { Button } from './components.js';
import { useFloatingPanel } from './useFloatingPanel.js';

export type DropdownItem =
  | { type: 'divider' }
  | {
      type?: 'item';
      key: string;
      'data-testid'?: string;
      label: ReactNode;
      icon?: ReactNode;
      disabled?: boolean;
      danger?: boolean;
      onSelect?: () => void;
      onClick?: MouseEventHandler<HTMLButtonElement> | undefined;
    };
export interface DropdownProps {
  children: ReactNode;
  compact?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  placement?: 'top' | 'bottom' | 'topLeft' | 'bottomLeft';
  className?: string;
  items: readonly DropdownItem[];
  description?: ReactNode;
  onSelect?: (key: string) => void;
  disabled?: boolean;
}
function DropdownRoot({
  children,
  items,
  onSelect,
  disabled,
  description,
  compact,
  open: controlled,
  onOpenChange,
  placement = 'bottomLeft',
  className,
}: DropdownProps) {
  const id = useId();
  const [internal, setInternal] = useState<'first' | 'last' | null>(null);
  const enabled = !disabled && items.some((item) => item.type !== 'divider' && !item.disabled);
  const open = enabled && (controlled ?? internal !== null);
  const start = open ? (internal ?? 'first') : null;
  function setStart(v: 'first' | 'last' | null) {
    setInternal(v);
    if (!!v !== open) onOpenChange?.(!!v);
  }
  const { anchor, panel } = useFloatingPanel(
    open,
    placement.startsWith('top') ? 'top' : 'bottom',
    placement.endsWith('Left'),
  );
  const trigger = () => anchor.current?.querySelector('button');
  const buttons = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
  const restore = () => {
    setStart(null);
    trigger()?.focus();
  };
  useLayoutEffect(() => {
    if (open)
      buttons()
        .at(start === 'last' ? -1 : 0)
        ?.focus();
  }, [open, start]);
  useEffect(() => {
    if (!enabled) setStart(null);
    if (!open) return;
    function outside(e: Event) {
      if (!anchor.current?.contains(e.target as Node)) setStart(null);
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [open, enabled, anchor]);
  return (
    <span
      className={['fr-dropdown', className].filter(Boolean).join(' ')}
      ref={anchor}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          e.preventDefault();
          restore();
          return;
        }
        if (e.key === 'Tab') {
          setStart(null);
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!open) {
          setStart(e.key === 'ArrowUp' || e.key === 'End' ? 'last' : 'first');
          return;
        }
        const list = buttons(),
          i = list.findIndex((b) => b === document.activeElement);
        list
          .at(e.key === 'Home' ? 0 : e.key === 'End' ? -1 : e.key === 'ArrowUp' ? i - 1 : (i + 1) % list.length)
          ?.focus();
      }}
    >
      <Button
        variant={compact ? 'rimless' : 'default'}
        {...(compact ? { iconOnly: true, size: 'sm' as const } : { endIcon: <ChevronDown size={14} /> })}
        id={id + '-trigger'}
        disabled={!enabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          if (compact) e.stopPropagation();
          setStart(open ? null : 'first');
        }}
      >
        {children}
      </Button>
      {open && (
        <span
          id={id}
          role="menu"
          ref={panel}
          aria-labelledby={id + '-trigger'}
          className="fr-dropdown-menu"
          popover="manual"
        >
          {items.map((item, i) =>
            item.type === 'divider' ? (
              <span key={'sep-' + i} role="separator" />
            ) : (
              <button
                type="button"
                role="menuitem"
                key={item.key}
                data-testid={item['data-testid']}
                tabIndex={-1}
                disabled={item.disabled}
                data-danger={item.danger}
                onClick={(event) => {
                  restore();
                  item.onClick?.(event);
                  item.onSelect?.();
                  onSelect?.(item.key);
                }}
              >
                {item.icon && <span aria-hidden="true">{item.icon}</span>}
                {item.label}
              </button>
            ),
          )}
          {description && <small role="presentation">{description}</small>}
        </span>
      )}
    </span>
  );
}
export const Dropdown = Object.assign(DropdownRoot, {
  Button: ({ children, onClick, ...props }: DropdownProps & { onClick?: () => void }) => (
    <span className="fr-compact">
      <Button onClick={onClick}>{children}</Button>
      <DropdownRoot {...props} compact>
        <ChevronDown size={14} role="img" aria-label="更多操作" />
      </DropdownRoot>
    </span>
  ),
});
export { Dropdown as DropdownMenu };
