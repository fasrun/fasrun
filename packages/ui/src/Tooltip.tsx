import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useFloatingPanel, type Placement } from './useFloatingPanel.js';

export interface TooltipProps {
  children: ReactNode;
  content?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  enterable?: boolean;
  placement?: Placement;
  delay?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
export function Tooltip({
  children,
  title,
  description,
  className,
  defaultOpen = false,
  enterable = true,
  content = title,
  placement = 'top',
  delay = 300,
  open,
  onOpenChange,
}: TooltipProps) {
  const id = useId();
  const [shown, setShown] = useState(defaultOpen);
  const visible = open ?? shown;
  const { anchor, panel } = useFloatingPanel(visible, placement);
  const timer = useRef<number | undefined>(undefined);
  const hovered = useRef(false),
    focused = useRef(false);
  function request(next: boolean, ms = 0) {
    window.clearTimeout(timer.current);
    const apply = () => {
      setShown(next);
      if (next !== visible) onOpenChange?.(next);
    };
    if (ms > 0) timer.current = window.setTimeout(apply, ms);
    else apply();
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!visible) return;
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        window.clearTimeout(timer.current);
        setShown(false);
        onOpenChange?.(false);
      }
    }
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [visible, onOpenChange]);
  const child = isValidElement<{ 'aria-describedby'?: string }>(children);
  return (
    <span
      className={['fr-tooltip-anchor', className].filter(Boolean).join(' ')}
      ref={anchor}
      tabIndex={child ? undefined : 0}
      aria-describedby={!child && visible ? id : undefined}
      onMouseEnter={() => {
        hovered.current = true;
        window.clearTimeout(timer.current);
        if (!visible) request(true, delay);
      }}
      onMouseLeave={() => {
        hovered.current = false;
        if (!focused.current) request(false, 80);
      }}
      onFocus={() => {
        focused.current = true;
        request(true, delay);
      }}
      onBlur={() => {
        focused.current = false;
        if (!hovered.current) request(false);
      }}
    >
      {child && visible
        ? cloneElement(children, {
            'aria-describedby': [children.props['aria-describedby'], id].filter(Boolean).join(' '),
          })
        : children}
      {visible && (
        <span
          className="fr-tooltip"
          data-enterable={enterable}
          ref={panel}
          role="tooltip"
          id={id}
          popover="manual"
          data-placement={placement}
        >
          {content}
          {description && <span className="fr-tooltip-description">{description}</span>}
        </span>
      )}
    </span>
  );
}
