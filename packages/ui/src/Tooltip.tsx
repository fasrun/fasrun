import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useFasrunConfig } from './ConfigProvider.js';
import { useFloatingPanel, type FloatingPlacement } from './useFloatingPanel.js';

type TooltipTrigger = 'hover' | 'focus' | 'click';
export interface TooltipProps {
  children?: ReactNode;
  /** External trigger for controlled, delegated hints in dense toolbars and lists. */
  anchorElement?: HTMLElement;
  content?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  className?: string;
  style?: CSSProperties;
  defaultOpen?: boolean;
  enterable?: boolean;
  placement?: FloatingPlacement;
  trigger?: TooltipTrigger | readonly TooltipTrigger[];
  /** Legacy delay in milliseconds. Mouse-specific delays are in seconds. */
  delay?: number;
  mouseEnterDelay?: number;
  mouseLeaveDelay?: number;
  arrowPointAtCenter?: boolean;
  autoAdjustOverflow?: boolean;
  overlayClassName?: string;
  overlayStyle?: CSSProperties;
  overlayInnerStyle?: CSSProperties;
  getPopupContainer?: (trigger: HTMLElement) => HTMLElement;
  zIndex?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
export function Tooltip({
  children,
  anchorElement,
  title,
  description,
  className,
  style,
  defaultOpen = false,
  enterable = true,
  content = title,
  placement = 'top',
  trigger = ['hover', 'focus'],
  delay = 100,
  mouseEnterDelay,
  mouseLeaveDelay = 0.1,
  autoAdjustOverflow = true,
  arrowPointAtCenter = false,
  overlayClassName,
  overlayStyle,
  overlayInnerStyle,
  zIndex,
  getPopupContainer,
  open,
  onOpenChange,
}: TooltipProps) {
  const id = useId();
  const config = useFasrunConfig();
  const [shown, setShown] = useState(defaultOpen);
  const label = typeof content === 'string' ? content.trim() : content;
  const hasContent = [label, description].some((v) => v != null && typeof v !== 'boolean' && v !== '');
  const visible = hasContent && (open ?? shown);
  const resolveContainer = getPopupContainer ?? config.getPopupContainer;
  const [container, setContainer] = useState<HTMLElement>();
  const ready = visible && (!resolveContainer || !!container);
  const { anchor, panel } = useFloatingPanel(
    ready,
    placement,
    false,
    autoAdjustOverflow,
    arrowPointAtCenter,
    anchorElement,
  );
  useLayoutEffect(() => {
    const target = anchorElement ?? anchor.current;
    setContainer(visible && target ? resolveContainer?.(target) : undefined);
  }, [visible, resolveContainer, anchor, anchorElement]);
  useLayoutEffect(() => {
    if (!ready || !anchorElement) return;
    const attr = 'aria-describedby';
    const previous = anchorElement.getAttribute(attr);
    anchorElement.setAttribute(attr, [previous, id].filter(Boolean).join(' '));
    return () => {
      const remaining = anchorElement
        .getAttribute(attr)
        ?.split(/\s+/)
        .filter((part) => part !== id)
        .join(' ');
      if (remaining) anchorElement.setAttribute(attr, remaining);
      else anchorElement.removeAttribute(attr);
    };
  }, [ready, anchorElement, id]);
  const timer = useRef<number | undefined>(undefined);
  const hovered = useRef(false),
    focused = useRef(false);
  const click = trigger.includes('click');
  function request(next: boolean, ms = 0) {
    window.clearTimeout(timer.current);
    if (!hasContent || next === visible) return;
    const apply = () => {
      if (open === undefined) setShown(next);
      onOpenChange?.(next);
    };
    if (ms > 0) timer.current = window.setTimeout(apply, ms);
    else apply();
  }
  useEffect(() => () => window.clearTimeout(timer.current), [open, hasContent]);
  useEffect(() => {
    if (!visible) return;
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') request(false);
    }
    function outside(e: Event) {
      if (!(anchorElement ?? anchor.current)?.contains(e.target as Node) && !panel.current?.contains(e.target as Node))
        request(false);
    }
    document.addEventListener('keydown', escape);
    if (click) {
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('focusin', outside, true);
    }
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [visible, open, onOpenChange, click, anchor, panel, anchorElement]);

  const child = isValidElement<{ 'aria-describedby'?: string; disabled?: boolean }>(children);
  const focusAnchor = !child || children.props.disabled;
  const hint = ready && (
    <span
      className={['fr-tooltip', overlayClassName].filter(Boolean).join(' ')}
      style={zIndex === undefined ? overlayStyle : ({ ...overlayStyle, '--fr-tooltip-depth': zIndex } as CSSProperties)}
      data-enterable={enterable}
      ref={panel}
      role="tooltip"
      id={id}
      popover="manual"
      data-placement={placement}
    >
      <span className="fr-tooltip-inner" style={overlayInnerStyle}>
        {label}
        {description != null && <span className="fr-tooltip-description">{description}</span>}
      </span>
    </span>
  );
  const popup = container ? createPortal(hint, container) : hint;
  if (anchorElement) return popup;
  return (
    <span
      className={['fr-tooltip-anchor', className].filter(Boolean).join(' ')}
      style={style}
      ref={anchor}
      tabIndex={focusAnchor && hasContent ? 0 : undefined}
      aria-describedby={focusAnchor && visible ? id : undefined}
      onClick={(event) => {
        if (click && !panel.current?.contains(event.target as Node)) request(!visible);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') window.clearTimeout(timer.current);
        if (click && event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
          event.preventDefault();
          request(!visible);
        }
      }}
      onMouseEnter={() => {
        if (!trigger.includes('hover')) return;
        hovered.current = true;
        request(true, mouseEnterDelay === undefined ? delay : mouseEnterDelay * 1000);
      }}
      onMouseLeave={() => {
        hovered.current = false;
        if (trigger.includes('hover') && !focused.current) request(false, mouseLeaveDelay * 1000);
      }}
      onFocus={() => {
        if (!trigger.includes('focus')) return;
        focused.current = true;
        request(true, delay);
      }}
      onBlur={() => {
        focused.current = false;
        if (trigger.includes('focus') && !hovered.current) request(false);
      }}
    >
      {child && visible && !focusAnchor
        ? cloneElement(children, {
            'aria-describedby': [children.props['aria-describedby'], id].filter(Boolean).join(' '),
          })
        : children}
      {popup}
    </span>
  );
}
