import {
  Children,
  isValidElement,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { ChevronDown } from './icons.js';

interface SelectProps {
  children: ReactNode;
  value?: string;
  defaultValue?: string | undefined;
  onValueChange?: (value: string) => void;
  name?: string;
  required?: boolean;
  hidden?: boolean;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'data-testid'?: string;
}
interface Option {
  value?: string;
  disabled?: boolean;
  children: ReactNode;
  lang?: string;
}

/** Select-only combobox. Option children describe the choices and are never mounted as native controls. */
export function Select({
  children,
  value,
  defaultValue,
  onValueChange,
  name,
  disabled,
  required,
  hidden,
  className,
  ...props
}: SelectProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLSpanElement>(null);
  const [draft, setDraft] = useState(defaultValue);
  const [active, setActive] = useState<number | null>(null);
  const search = useRef({ time: 0, text: '' });
  const options = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<Option>(child) || child.type !== 'option') return [];
    const text = Children.toArray(child.props.children)
      .filter((node) => typeof node === 'string' || typeof node === 'number')
      .join('');
    return [{ ...child.props, text, value: child.props.value ?? text }];
  });
  const first = options.findIndex((o) => !o.disabled);
  const index = options.findIndex((o) => o.value === (value ?? draft));
  const current = index < 0 ? first : index;
  const selected = options[current];
  const open = active !== null && !disabled && !hidden && first >= 0;
  const initial = selected?.disabled ? first : current;
  function choose(i: number) {
    const next = options[i];
    if (!next || next.disabled) return;
    setActive(null);
    if (current !== i) {
      setDraft(next.value);
      onValueChange?.(next.value);
    }
    button.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const el = button.current;
    if (!el?.form) return;
    const reset = () => {
      setDraft(defaultValue);
      setActive(null);
    };
    const form = el.form;
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [defaultValue]);
  useLayoutEffect(() => {
    const el = button.current,
      list = menu.current;
    if (!open || !el || !list) return;
    // The top layer keeps the list out of scrolling/overflow containers, including modal dialogs.
    list.showPopover?.();
    function position() {
      if (!el || !list) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 14,
        above = r.top - 14;
      const width = Math.min(window.innerWidth - 16, Math.max(r.width, 150));
      const flip = below < Math.min(list.scrollHeight, 288) && above > below;
      Object.assign(list.style, {
        width: width + 'px',
        maxHeight: Math.max(48, Math.min(288, flip ? above : below)) + 'px',
        left: Math.max(8, Math.min(r.left, window.innerWidth - 8 - width)) + 'px',
        top: flip ? 'auto' : r.bottom + 6 + 'px',
        bottom: flip ? window.innerHeight - r.top + 6 + 'px' : 'auto',
      });
    }
    function outside(e: Event) {
      if (e.target instanceof Node && !list?.contains(e.target) && !el?.contains(e.target)) setActive(null);
    }
    position();
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (list.isConnected) list.hidePopover?.();
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!open || active === null) return;
    const list = menu.current;
    const item = list?.children[active];
    if (!list || !(item instanceof HTMLElement)) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [open, active]);
  return (
    <>
      {name && <input type="hidden" name={name} disabled={disabled} value={selected?.value ?? ''} />}
      <button
        {...props}
        ref={button}
        type="button"
        hidden={hidden}
        className={'fr-select ' + (className ?? '')}
        role="combobox"
        aria-required={required}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        disabled={disabled || first < 0}
        onBlur={() => setActive(null)}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          setActive(open ? null : initial);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            setActive(null);
            return;
          }
          if (e.key === 'Escape' && !open) return;
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          const keys = ['Enter', ' ', 'Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
          if (!keys.includes(e.key) && e.key.length !== 1) return;
          e.stopPropagation();
          e.preventDefault();
          if (e.key === 'Escape') setActive(null);
          else if (e.key === 'Enter' || e.key === ' ') {
            if (open && active !== null) choose(active);
            else setActive(initial);
          } else if (e.key === 'Home') setActive(first);
          else if (e.key === 'End') setActive(options.findLastIndex((o) => !o.disabled));
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!open || active === null) {
              setActive(initial);
              return;
            }
            const delta = e.key === 'ArrowDown' ? 1 : -1;
            for (let i = active + delta; i >= 0 && i < options.length; i += delta)
              if (!options[i]?.disabled) {
                setActive(i);
                break;
              }
          } else {
            const now = Date.now();
            const text = (now - search.current.time < 650 ? search.current.text : '') + e.key.toLowerCase();
            search.current = { time: now, text };
            const i = options.findIndex((o) => !o.disabled && o.text.toLowerCase().startsWith(text));
            if (i >= 0) setActive(i);
          }
        }}
      >
        <span>{selected?.children ?? '—'}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <span
          ref={menu}
          id={id}
          popover="manual"
          className="fr-select-list"
          role="listbox"
          aria-label={props['aria-label'] ?? button.current?.labels?.[0]?.textContent ?? selected?.text}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {options.map((o, i) => (
            <span
              id={id + '-' + i}
              key={o.value}
              role="option"
              lang={o.lang}
              aria-selected={i === current}
              aria-disabled={o.disabled}
              data-active={active === i}
              onClick={() => choose(i)}
            >
              {o.children}
            </span>
          ))}
        </span>
      )}
    </>
  );
}
