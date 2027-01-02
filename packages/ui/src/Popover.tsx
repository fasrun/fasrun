import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './components.js';
import { useFloatingPanel, type Placement } from './useFloatingPanel.js';
import { useFasrunConfig } from './ConfigProvider.js';
import { Input } from './Input.js';
import { Segmented } from './Choice.js';
import { Empty } from './Primitives.js';
export interface PopoverProps {
  children: ReactNode;
  content: ReactNode;
  title?: ReactNode;
  /** Controlled manual flyouts can keep their panel inline with the trigger. */
  placementMode?: 'floating' | 'inline';
  ariaLabel?: string;
  testId?: string;
  trigger?: 'hover' | 'click' | 'manual';
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  placement?: Placement | 'bottomLeft' | 'topLeft';
  overlayClassName?: string;
  overlayStyle?: CSSProperties;
  arrow?: boolean;
  footer?: ReactNode;
  okText?: ReactNode;
  cancelText?: ReactNode;
  okLoading?: boolean;
  onOk?: () => void;
  onCancel?: () => void;
  getPopupContainer?: (el: HTMLElement) => HTMLElement;
}
export function Popover({
  children,
  content,
  title,
  placementMode,
  ariaLabel,
  testId,
  trigger = 'click',
  open,
  defaultOpen = false,
  disabled,
  onOpenChange,
  className,
  placement = 'bottom',
  overlayClassName,
  overlayStyle,
  footer,
  okText,
  cancelText,
  okLoading,
  onOk,
  onCancel,
  getPopupContainer,
  arrow = true,
}: PopoverProps) {
  const config = useFasrunConfig(),
    en = config.locale === 'en';
  const [shown, show] = useState(defaultOpen);
  const visible = !disabled && (open ?? shown);
  const inline = placementMode === 'inline' && trigger === 'manual';
  const id = useId();
  const { anchor, panel } = useFloatingPanel(
    visible && !inline,
    placement === 'bottomLeft' ? 'bottom' : placement === 'topLeft' ? 'top' : placement,
    placement.endsWith('Left'),
  );
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), [visible]);
  function toggle(next: boolean) {
    clearTimeout(leaveTimer.current);
    if (disabled || visible === next) return;
    if (open === undefined) show(next);
    onOpenChange?.(next);
  }
  function close() {
    toggle(false);
    anchor.current?.querySelector<HTMLElement>('button,a,input,[tabindex]')?.focus();
  }
  useEffect(() => {
    if (!visible || inline) return;
    const outside = (e: Event) => {
      if (!anchor.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node)) toggle(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [visible, onOpenChange, anchor, panel, inline]);
  const container =
    visible && anchor.current ? (getPopupContainer ?? config.getPopupContainer)?.(anchor.current) : undefined;
  const label = ariaLabel ?? (typeof title === 'string' ? title : en ? 'Options' : '选项');
  if (inline)
    return (
      <>
        {children}
        {visible && (
          <div
            id={id}
            role="dialog"
            aria-label={label}
            data-testid={testId}
            className={overlayClassName}
            style={overlayStyle}
          >
            {content}
          </div>
        )}
      </>
    );
  const floating = visible ? (
    <span
      id={id}
      popover="manual"
      role="dialog"
      aria-label={label}
      data-testid={testId}
      ref={panel}
      className={['fr-popover', overlayClassName].filter(Boolean).join(' ')}
      data-arrow={arrow ? placement : undefined}
      style={overlayStyle}
    >
      <span className="fr-popover-body">
        {title && <strong>{title}</strong>}
        {content}
        {footer === true ? (
          <span className="fr-popover-footer">
            <Button
              size="sm"
              onClick={() => {
                close();
                onCancel?.();
              }}
            >
              {cancelText ?? (en ? 'Cancel' : '取消')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={!!okLoading}
              onClick={() => {
                onOk?.();
                close();
              }}
            >
              {okText ?? (en ? 'OK' : '确定')}
            </Button>
          </span>
        ) : (
          footer
        )}
      </span>
    </span>
  ) : null;
  return (
    <span
      ref={anchor}
      className={['fr-popover-anchor', className].filter(Boolean).join(' ')}
      onMouseEnter={() => {
        if (trigger === 'hover') toggle(true);
      }}
      onMouseLeave={() => {
        if (trigger === 'hover') leaveTimer.current = setTimeout(() => toggle(false), 120);
      }}
    >
      <span
        onFocus={() => {
          if (trigger === 'hover') toggle(true);
        }}
        onClick={() => {
          if (trigger === 'click') toggle(!visible);
        }}
      >
        {children}
      </span>
      {container ? createPortal(floating, container) : floating}
    </span>
  );
}
export type IconPickerValue = { panelKey: string; icon: ReactNode; name: string };
export interface IconPickerProps extends Pick<
  PopoverProps,
  'trigger' | 'placement' | 'overlayStyle' | 'className' | 'disabled'
> {
  options: readonly {
    panelKey?: string;
    name?: string;
    type: 'emoji' | 'icon';
    showSearch?: boolean;
    icons?: readonly (string | { name: string; icon: ReactNode })[];
  }[];
  value?: IconPickerValue;
  defaultValue?: IconPickerValue;
  children: ReactNode | ((v: IconPickerValue | undefined) => ReactNode);
  onChange?: (v: IconPickerValue) => void;
  maxHeight?: CSSProperties['maxHeight'];
}
const emoji = [
  '👍',
  '🎉',
  '🚀',
  '⭐',
  '🏁',
  '🔔',
  '🧩',
  '💡',
  '📎',
  '🔍',
  '📌',
  '📅',
  '📊',
  '✅',
  '⚡',
  '🛠️',
  '📚',
  '🌱',
  '🎯',
  '😄',
];
export function IconPicker({
  options,
  value,
  defaultValue,
  children,
  onChange,
  maxHeight = 260,
  ...props
}: IconPickerProps) {
  const [active, set] = useState(0),
    [picked, pick] = useState(defaultValue),
    [query, search] = useState(''),
    [open, show] = useState(false);
  const current = options[active] ?? options[0],
    en = useFasrunConfig().locale === 'en';
  const items = (current?.icons ?? (current?.type === 'emoji' ? emoji : []))
    .map((v) => (typeof v === 'string' ? { name: v, icon: v } : v))
    .filter((v) => v.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <Popover
      {...props}
      open={open}
      onOpenChange={show}
      content={
        <span className="fr-icon-picker">
          {options.length > 1 && (
            <Segmented
              options={options.map((o, i) => ({
                label: o.name ?? (en ? o.type : o.type === 'emoji' ? '表情' : '图标'),
                value: i,
              }))}
              value={active}
              onChange={(i) => {
                set(Number(i));
                search('');
              }}
            />
          )}
          {(current?.showSearch ?? current?.type === 'emoji') && (
            <Input.Search
              aria-label={en ? 'Find icon' : '搜索图标'}
              placeholder={en ? 'Search' : '搜索'}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          )}
          {items.length && current ? (
            <span style={{ maxHeight }}>
              {items.map((o) => (
                <Button
                  key={o.name}
                  iconOnly
                  aria-label={o.name}
                  title={o.name}
                  variant="rimless"
                  onClick={() => {
                    const next = { ...o, panelKey: current.panelKey ?? current.type };
                    pick(next);
                    onChange?.(next);
                    show(false);
                  }}
                >
                  {o.icon}
                </Button>
              ))}
            </span>
          ) : (
            <Empty compact />
          )}
        </span>
      }
    >
      {typeof children === 'function' ? children(value ?? picked) : children}
    </Popover>
  );
}
