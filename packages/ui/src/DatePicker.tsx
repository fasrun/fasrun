import { Input } from './Input.js';
import { useId, useRef, useState, useLayoutEffect, type KeyboardEvent } from 'react';
import { Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useFasrunLocale } from './locale.js';

export type DateRange = readonly [string, string];
type BaseProps = { disabled?: boolean; 'aria-label'?: string };
export type DatePickerProps = BaseProps & {
  min?: string | undefined;
  max?: string | undefined;
  placeholder?: string;
  value: string;
  onValueChange: (date: string) => void;
};
export type DateRangePickerProps = BaseProps & { value: DateRange; onValueChange: (dates: DateRange) => void };

export function DatePicker(props: DatePickerProps) {
  return <Picker {...props} range={false} />;
}
export function DateRangePicker(props: DateRangePickerProps) {
  return <Picker {...props} range />;
}

// Store calendar dates without a time zone. Use local noon for arithmetic across DST changes.
function format(d: Date) {
  return [
    String(d.getFullYear()).padStart(4, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}
function parse(day: string) {
  return new Date(day + 'T12:00:00');
}
function valid(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= '0001-01-01' && format(parse(day)) === day;
}
function shift(day: string, days: number, months = 0) {
  const d = parse(day);
  if (months) {
    const date = d.getDate();
    d.setMonth(d.getMonth() + months + 1, 0);
    d.setDate(Math.min(date, d.getDate()));
  }
  d.setDate(d.getDate() + days);
  return format(d);
}
function first(day: string) {
  return day.slice(0, 8) + '01';
}
function ordered(a: string, b: string): DateRange {
  return a > b ? [b, a] : [a, b];
}

function Picker(props: (DatePickerProps & { range: false }) | (DateRangePickerProps & { range: true })) {
  const id = useId(),
    locale = useFasrunLocale(),
    english = locale === 'en';
  const today = format(new Date());
  const [start, end] = props.range ? props.value : [props.value, ''];
  const root = useRef<HTMLDivElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const fields = useRef<(HTMLInputElement | null)[]>([]);
  const [active, setActive] = useState<0 | 1 | null>(null);
  const [anchor, setAnchor] = useState('');
  const [cursor, setCursor] = useState(today);
  const [month, setMonth] = useState(first(today));
  const [hover, setHover] = useState('');
  const [draft, setDraft] = useState<string>();
  const [narrow, setNarrow] = useState(false);
  const open = active !== null && !props.disabled;
  const dual = props.range && !narrow && month < '9999-12-01';
  const origin = anchor || (active === 1 && valid(start) ? start : '');
  const [low, high] = origin ? ordered(origin, hover || cursor) : [start, end || start];
  const labels = props.range
    ? english
      ? ['Start date', 'End date']
      : ['开始日期', '结束日期']
    : [props['aria-label'] ?? (english ? 'Date' : '日期')];
  const title = props['aria-label'] ?? (props.range ? (english ? 'Date range' : '日期范围') : labels[0]);
  const min = props.range ? undefined : props.min;
  const max = props.range ? undefined : props.max;
  function selectable(day: string) {
    return (!min || day >= min) && (!max || day <= max);
  }
  function close() {
    setActive(null);
    setAnchor('');
    setDraft(undefined);
    setHover('');
  }
  function show(index: 0 | 1) {
    const value = index ? end : start;
    const fallback = min && today < min ? min : max && today > max ? max : today;
    const day = valid(value) ? value : valid(start) ? start : fallback;
    const double = props.range && window.innerWidth >= 570;
    setNarrow(!double);
    setActive(index);
    setAnchor('');
    setCursor(day);
    setMonth(double && index && valid(start) && first(start) < first(day) ? shift(first(day), 0, -1) : first(day));
    setHover('');
    setDraft(undefined);
  }
  function choose(day: string) {
    if (!valid(day) || !selectable(day)) return;
    if (props.range && !origin) {
      setAnchor(day);
      setCursor(day);
      setHover('');
      setDraft(undefined);
      setActive(1);
      return;
    }
    if (props.range) props.onValueChange(ordered(origin, day));
    else props.onValueChange(day);
    fields.current[active ?? 0]?.focus();
    close();
  }
  useLayoutEffect(() => {
    if (open && active === 1 && anchor) {
      fields.current[1]?.focus();
      fields.current[1]?.select();
    }
  }, [active, anchor, open]);
  function move(day: string) {
    if (!valid(day) || !selectable(day)) return;
    setCursor(day);
    setHover('');
    setDraft(undefined);
    if (first(day) < month) setMonth(first(day));
    else if (first(day) > (dual ? shift(month, 0, 1) : month)) setMonth(dual ? shift(first(day), 0, -1) : first(day));
  }
  function canPage(delta: number) {
    const next = shift(month, 0, delta);
    return valid(next) && (!min || next >= first(min)) && (!max || next <= first(max));
  }
  function page(delta: number) {
    const next = shift(month, 0, delta);
    if (!canPage(delta)) return;
    setMonth(next);
    const nextCursor = shift(cursor, 0, delta);
    setCursor(min && nextCursor < min ? min : max && nextCursor > max ? max : valid(nextCursor) ? nextCursor : next);
    setDraft(undefined);
    setHover('');
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>, index: 0 | 1) {
    const { key } = event;
    if (!open) {
      if (key === 'Enter' || key === 'ArrowDown') {
        event.preventDefault();
        show(index);
      }
      return;
    }
    if (key === 'Enter') {
      event.preventDefault();
      choose(draft ?? cursor);
    } else if (key === 'PageUp' || key === 'PageDown') {
      event.preventDefault();
      page((key === 'PageDown' ? 1 : -1) * (event.shiftKey ? 12 : 1));
    } else if (draft === undefined) {
      const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (delta[key] !== undefined) {
        event.preventDefault();
        move(shift(cursor, delta[key]));
      }
    }
  }
  useLayoutEffect(() => {
    const frame = root.current,
      menu = panel.current;
    if (!open || !frame || !menu) return;
    menu.showPopover?.();
    function position() {
      if (!frame || !menu) return;
      const r = frame.getBoundingClientRect();
      const width = window.innerWidth;
      setNarrow(width < 570);
      const left = Math.max(8, Math.min(r.left, width - menu.offsetWidth - 8));
      const below = window.innerHeight - r.bottom - 18,
        above = r.top - 18;
      const flip = below < menu.scrollHeight && above > below;
      Object.assign(menu.style, {
        left: left + 'px',
        top: flip ? 'auto' : r.bottom + 10 + 'px',
        bottom: flip ? window.innerHeight - r.top + 10 + 'px' : 'auto',
        maxHeight: Math.max(60, flip ? above : below) + 'px',
      });
      menu.dataset.side = flip ? 'top' : 'bottom';
      menu.style.overflow = menu.scrollHeight > menu.clientHeight ? 'auto' : 'visible';
      menu.style.setProperty(
        '--calendar-pointer',
        Math.min(menu.offsetWidth - 16, r.left - left + r.width * 0.55) + 'px',
      );
    }
    function outside(e: Event) {
      if (e.target instanceof Node && !frame?.contains(e.target)) close();
    }
    position();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (menu.isConnected) menu.hidePopover?.();
    };
  }, [open, dual]);
  function field(index: 0 | 1) {
    const value = index ? end : start;
    const editing = open && active === index;
    return (
      <Input
        variant="embedded"
        ref={(el) => {
          fields.current[index] = el;
        }}
        aria-label={labels[index]}
        aria-describedby={editing ? id + '-cursor' : undefined}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        data-active={editing}
        autoComplete="off"
        placeholder={props.range ? 'YYYY-MM-DD' : (props.placeholder ?? 'YYYY-MM-DD')}
        disabled={props.disabled}
        maxLength={10}
        value={editing && draft !== undefined ? draft : anchor ? (index ? '' : anchor) : value}
        aria-invalid={editing && draft?.length === 10 && (!valid(draft) || !selectable(draft))}
        onClick={() => {
          if (!editing) show(index);
        }}
        onFocus={() => {
          if (open && !editing) show(index);
        }}
        onChange={(e) => {
          const text = e.target.value;
          if (!editing) show(index);
          if (valid(text)) move(text);
          setDraft(text);
        }}
        onKeyDown={(e) => keyDown(e, index)}
      />
    );
  }
  function navigation(forward: boolean) {
    const labels = english
      ? ['Previous year', 'Previous month', 'Next month', 'Next year']
      : ['上一年', '上个月', '下个月', '下一年'];
    return (
      <div className="fr-date-nav" data-forward={forward}>
        {(forward ? [1, 12] : [-12, -1]).map((delta) => {
          const Icon =
            delta === 1 ? ChevronRight : delta === 12 ? ChevronsRight : delta === -1 ? ChevronLeft : ChevronsLeft;
          return (
            <button
              key={delta}
              type="button"
              aria-label={labels[[-12, -1, 1, 12].indexOf(delta)]}
              disabled={!canPage(delta)}
              onClick={() => page(delta)}
            >
              <Icon size={15} strokeWidth={3} />
            </button>
          );
        })}
      </div>
    );
  }
  function renderMonth(base: string, right: boolean) {
    const date = parse(base);
    const offset = (date.getDay() + 6) % 7;
    const heading = english
      ? date.toLocaleString('en', { year: 'numeric', month: 'long' })
      : date.getFullYear() + '年 ' + (date.getMonth() + 1) + '月';
    return (
      <section aria-label={heading} className="fr-date-month">
        <div className="fr-date-heading">
          {!right && navigation(false)}
          <span aria-live="polite">{heading}</span>
          {(!dual || right) && navigation(true)}
        </div>
        <div className="fr-date-grid" onMouseLeave={() => setHover('')}>
          {(english ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] : [...'一二三四五六日']).map((name) => (
            <span key={name}>{name}</span>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const day = shift(base, i - offset);
            const num = Number(day.slice(-2));
            if (first(day) !== base)
              return (
                <span key={day} className="fr-date-other" aria-hidden="true">
                  {num}
                </span>
              );
            const inRange = !!low && day >= low && day <= high;
            const selected = day === low || day === high;
            return (
              <button
                type="button"
                key={day}
                tabIndex={-1}
                aria-label={day}
                disabled={!selectable(day)}
                aria-pressed={selected}
                aria-current={day === today ? 'date' : undefined}
                data-cursor={cursor === day && !hover}
                data-range={inRange}
                data-start={low === day}
                data-end={high === day}
                onMouseEnter={() => setHover(day)}
                onClick={() => choose(day)}
              >
                <span>{num}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }
  return (
    <div
      ref={root}
      className="fr-date-picker field-frame"
      data-range={props.range}
      data-open={open}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          fields.current[active]?.focus();
          close();
        }
      }}
    >
      {open && (
        <span id={id + '-cursor'} className="fr-date-live" aria-live="polite">
          {cursor}
        </span>
      )}
      {field(0)}
      {props.range && (
        <>
          <span>{english ? 'to' : '至'}</span>
          {field(1)}
        </>
      )}
      <button
        type="button"
        aria-label={english ? 'Choose date' : '选择日期'}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={props.disabled}
        onClick={() => {
          if (open) close();
          else {
            fields.current[0]?.focus();
            show(0);
          }
        }}
      >
        <Calendar size={16} strokeWidth={2.6} />
      </button>
      {open && (
        <div
          id={id}
          ref={panel}
          role="dialog"
          aria-label={title}
          popover="manual"
          className="fr-date-panel"
          onMouseDown={(e) => e.preventDefault()}
        >
          {renderMonth(month, false)}
          {dual && renderMonth(shift(month, 0, 1), true)}
        </div>
      )}
    </div>
  );
}
