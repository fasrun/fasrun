import { showLayer } from './top-layer.js';
import { useFasrunConfig, wallClock } from './ConfigProvider.js';
import { TimeColumns } from './TimePicker.js';
import { DatePeriods, type Period } from './DatePeriods.js';
import { CircleX } from 'lucide-react';
import { Input } from './Input.js';
import { useId, useRef, useState, useLayoutEffect, type KeyboardEvent } from 'react';
import { Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useFasrunLocale } from './locale.js';

export type DateRange = readonly [string, string];
type BaseProps = {
  className?: string;
  style?: React.CSSProperties;
  status?: 'error';
  allowClear?: boolean;
  bordered?: boolean;
  autoFocus?: boolean;
  inputReadOnly?: boolean;
  id?: string;
  required?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  'aria-describedby'?: string;
  disabled?: boolean;
  'aria-label'?: string;
};
export type DatePickerProps = BaseProps & {
  /** Date, ISO week (YYYY-Www), month (YYYY-MM) or year. */
  disabledDate?: (date: string) => boolean;
  picker?: 'date' | 'week' | 'month' | 'year';
  showNow?: boolean;
  mode?: 'date' | 'week' | 'month' | 'year';
  showTime?: boolean | 'seconds';
  min?: string | undefined;
  max?: string | undefined;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onValueChange?: (date: string) => void;
};
export type DateRangePickerProps = BaseProps & {
  presets?: boolean;
  placeholder?: DateRange;
  value?: DateRange;
  defaultValue?: DateRange;
  onChange?: (value: DateRange) => void;
  onValueChange?: (value: DateRange) => void;
};

function SingleDatePicker(props: DatePickerProps) {
  const [state, set] = useState(props.defaultValue ?? '');
  return (
    <Picker
      {...props}
      invalid={props.invalid || props.status === 'error'}
      clearable={props.allowClear ?? props.clearable ?? true}
      value={props.value ?? state}
      onValueChange={(v) => {
        if (props.value === undefined) set(v);
        props.onValueChange?.(v);
        props.onChange?.(v);
      }}
      range={false}
    />
  );
}
export function DateRangePicker(props: DateRangePickerProps) {
  const [state, set] = useState<DateRange>(props.defaultValue ?? ['', '']);
  return (
    <Picker
      {...props}
      invalid={props.invalid || props.status === 'error'}
      clearable={props.allowClear ?? props.clearable ?? true}
      value={props.value ?? state}
      onValueChange={(next) => {
        if (props.value === undefined) set(next);
        props.onValueChange?.(next);
        props.onChange?.(next);
      }}
      range
    />
  );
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

function monday(day: string) {
  return shift(day, -((parse(day).getDay() + 6) % 7));
}
function isoWeek(day: string) {
  const start = monday(day),
    year = shift(start, 3).slice(0, 4);
  const week = 1 + Math.round((parse(start).getTime() - parse(monday(year + '-01-04')).getTime()) / 604800000);
  return year + '-W' + String(week).padStart(2, '0');
}
function normalDate(value: string, mode: string) {
  if (mode === 'week' && /^\d{4}-W\d{2}$/.test(value)) {
    const day = shift(monday(value.slice(0, 4) + '-01-04'), (Number(value.slice(-2)) - 1) * 7);
    return isoWeek(day) === value ? day : '';
  }
  return mode === 'year' ? value + '-01-01' : mode === 'month' ? value + '-01' : value.slice(0, 10);
}
function shortcuts(today: string, en: boolean): [string, DateRange][] {
  const quarter = today.slice(0, 5) + String(1 + 3 * Math.floor(parse(today).getMonth() / 3)).padStart(2, '0') + '-01';
  const yesterday = shift(today, -1),
    week = monday(today);
  return [
    ...[7, 14, 30].map((n): [string, DateRange] => [
      en ? 'Last ' + n + ' days' : '近 ' + n + ' 天',
      [shift(today, 1 - n), today],
    ]),
    [en ? 'Yesterday' : '昨天', [yesterday, yesterday]],
    [en ? 'Today' : '今天', [today, today]],
    [en ? 'This week' : '本周', [week, shift(week, 6)]],
    [en ? 'This month' : '本月', [first(today), shift(first(today), -1, 1)]],
    [en ? 'This quarter' : '本季度', [quarter, shift(quarter, -1, 3)]],
  ];
}
function Picker(
  props:
    | (DatePickerProps & { value: string; onValueChange: (value: string) => void; range: false })
    | (DateRangePickerProps & { range: true; value: DateRange; onValueChange: (v: DateRange) => void }),
) {
  const id = useId(),
    locale = useFasrunLocale(),
    english = locale === 'en';
  const { timeZone } = useFasrunConfig();
  const today = wallClock(timeZone).date;
  const mode = props.range ? 'date' : (props.picker ?? props.mode ?? 'date');
  const timed = !props.range && mode === 'date' && props.showTime;
  const seconds = timed === 'seconds';
  const midnight = seconds ? '00:00:00' : '00:00';
  const [clock, setClock] = useState('');
  const [chosen, setChosen] = useState('');
  const [view, setView] = useState<Period | 'day'>('day');
  const [raw, end] = props.range ? props.value : [props.value, ''];
  const start = raw ? normalDate(raw, mode) : '';
  const week = mode === 'week';
  const [period, setPeriod] = useState('');
  function commit(value: string) {
    if (!props.range) props.onValueChange(value);
    fields.current[0]?.focus();
    close();
  }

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
  const mark = chosen || start;
  const [low, high] =
    week && valid(hover || mark)
      ? [monday(hover || mark), shift(monday(hover || mark), 6)]
      : timed
        ? [mark, mark]
        : origin
          ? ordered(origin, hover || cursor)
          : [start, end || start];
  const labels = props.range
    ? english
      ? ['Start date', 'End date']
      : ['开始日期', '结束日期']
    : [props['aria-label'] ?? (english ? 'Date' : '日期')];
  const title = props['aria-label'] ?? (props.range ? (english ? 'Date range' : '日期范围') : labels[0]);
  const min = props.range ? undefined : props.min;
  const max = props.range ? undefined : props.max;
  function selectable(day: string) {
    return (props.range || !props.disabledDate?.(day)) && (!min || day >= min) && (!max || day <= max);
  }
  const confirmation = draft ?? (timed ? (chosen || start) + ' ' + (clock || midnight) : period || raw);
  const confirmDay = normalDate(confirmation, mode);
  const timePattern = seconds ? /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/ : /^([01]\d|2[0-3]):[0-5]\d$/;
  const canConfirm =
    valid(confirmDay) &&
    selectable(confirmDay) &&
    (!timed || (confirmation[10] === ' ' && timePattern.test(confirmation.slice(11))));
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
    setClock(timed ? raw.slice(11) : '');
    setChosen('');
    setPeriod('');
    setView(mode === 'month' || mode === 'year' ? mode : 'day');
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
    if (week) return commit(isoWeek(day));
    if (timed) {
      setCursor(day);
      setChosen(day);
      setDraft(undefined);
      if (!clock) setClock(midnight);
      return;
    }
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
      if (draft !== undefined && !draft && props.clearable !== false && !props.required) {
        clear();
        return;
      }
      if (draft !== undefined && (timed || mode === 'year' || mode === 'month')) {
        if (canConfirm) commit(confirmation);
        return;
      }
      const day = draft === undefined ? cursor : normalDate(draft, mode);
      if (!valid(day) || !selectable(day)) return;
      if (timed) {
        if (timePattern.test(clock || midnight)) commit(day + ' ' + (clock || midnight));
      } else if (mode === 'year' || mode === 'month') commit(period || day.slice(0, mode === 'year' ? 4 : 7));
      else choose(day);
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
    showLayer(menu);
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
        '--fr-date-pointer',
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
  }, [open, dual, view]);
  function clear() {
    if (props.range) props.onValueChange(['', '']);
    else props.onValueChange('');
    close();
  }

  function field(index: 0 | 1) {
    const value = index ? end : raw;
    const editing = open && active === index;
    return (
      <Input
        autoFocus={!index && props.autoFocus}
        readOnly={props.inputReadOnly}
        variant="embedded"
        ref={(el) => {
          fields.current[index] = el;
        }}
        id={index ? undefined : props.id}
        required={props.required}
        aria-label={labels[index]}
        aria-describedby={
          [props['aria-describedby'], editing ? id + '-cursor' : ''].filter(Boolean).join(' ') || undefined
        }
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        data-active={editing}
        autoComplete="off"
        placeholder={
          props.range
            ? (props.placeholder?.[index] ?? labels[index])
            : (props.placeholder ?? (english ? 'Please select date' : '请选择日期'))
        }
        disabled={props.disabled}
        maxLength={timed ? 11 + midnight.length : mode === 'year' ? 4 : mode === 'month' ? 7 : week ? 8 : 10}
        value={
          editing && draft !== undefined
            ? draft
            : anchor
              ? index
                ? ''
                : anchor
              : editing && period
                ? period
                : editing && timed && (chosen || start)
                  ? (chosen || start) + ' ' + (clock || midnight)
                  : value
        }
        aria-invalid={
          props.invalid || (editing && draft?.length === 10 && mode === 'date' && (!valid(draft) || !selectable(draft)))
        }
        onClick={() => {
          if (!editing) show(index);
        }}
        onFocus={() => {
          if (open && !editing) show(index);
        }}
        onChange={(e) => {
          const text = e.target.value;
          if (!editing) show(index);
          const day = normalDate(text, mode);
          if (valid(day) && selectable(day)) {
            move(day);
            if (timed) {
              setChosen(day);
              if (timePattern.test(text.slice(11))) setClock(text.slice(11));
            }
          }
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
          <button
            type="button"
            aria-live="polite"
            onClick={() => {
              setCursor(base);
              setView('month');
            }}
          >
            {heading}
          </button>
          {(!dual || right) && navigation(true)}
        </div>
        <div className="fr-date-grid" data-week={week} onMouseLeave={() => setHover('')}>
          {week && <span />}
          {(english ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] : [...'一二三四五六日']).map((name) => (
            <span key={name}>{name}</span>
          ))}
          {Array.from({ length: week ? 48 : 42 }, (_, cell) => {
            const i = week ? cell - Math.floor(cell / 8) - 1 : cell;
            if (week && cell % 8 === 0) {
              const day = shift(base, i + 1 - offset);
              return (
                <button
                  type="button"
                  className="fr-date-week"
                  key={'w' + day}
                  aria-pressed={low === day}
                  aria-label={isoWeek(day)}
                  onClick={() => choose(day)}
                >
                  {isoWeek(day).slice(-2)}
                </button>
              );
            }
            const day = shift(base, i - offset);
            const num = Number(day.slice(-2));
            if (first(day) !== base)
              return (
                <span key={day} className="fr-date-other" aria-hidden="true">
                  {num}
                </span>
              );
            const inRange = !!low && day >= low && day <= high;
            const selected = !week && (day === low || day === high);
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
      className={['fr-date-picker field-frame', props.className].filter(Boolean).join(' ')}
      style={props.style}
      data-borderless={props.bordered === false || undefined}
      data-range={props.range}
      data-open={open}
      data-invalid={props.invalid}
      data-timed={!!timed}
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
      {!!raw && !props.disabled && props.clearable !== false && (
        <button
          type="button"
          className="fr-date-clear"
          aria-label={english ? 'Clear date' : '清空日期'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={clear}
        >
          <CircleX size={14} />
        </button>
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
          <div className="fr-date-body">
            {props.range && props.presets && view === 'day' && (
              <div className="fr-date-presets">
                {shortcuts(today, english).map(([label, value]) => (
                  <button
                    type="button"
                    key={label}
                    onClick={() => {
                      props.onValueChange(value);
                      close();
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {view === 'day' ? (
              <>
                {renderMonth(month, false)}
                {dual && renderMonth(shift(month, 0, 1), true)}
              </>
            ) : (
              <DatePeriods
                view={view}
                day={cursor}
                setDay={setCursor}
                setView={setView}
                select={(day) => {
                  setCursor(day);
                  setDraft(undefined);
                  if (view === mode) {
                    setPeriod(day.slice(0, mode === 'year' ? 4 : 7));
                    return;
                  }
                  if (view === 'month') {
                    setMonth(day);
                    setView('day');
                  } else setView(view === 'year' ? 'month' : 'year');
                }}
              />
            )}
            {timed && (
              <div className="fr-date-clock">
                <div className="fr-date-heading">{clock || (english ? 'Select time' : '选择时间')}</div>
                <TimeColumns
                  seconds={seconds}
                  selected={clock.split(':').filter(Boolean)}
                  choose={(col, n) => {
                    setClock(
                      (clock || midnight)
                        .split(':')
                        .map((s, i) => (i === col ? String(n).padStart(2, '0') : s))
                        .join(':'),
                    );
                    setDraft(undefined);
                  }}
                />
              </div>
            )}
          </div>
          {!props.range && (
            <div className="fr-date-footer">
              {(!timed || props.showNow !== false) && mode !== 'month' && mode !== 'year' && (
                <button
                  type="button"
                  disabled={!selectable(today)}
                  onClick={() => {
                    if (timed) commit(today + ' ' + wallClock(timeZone).time.slice(0, midnight.length));
                    else choose(today);
                  }}
                >
                  {timed ? (english ? 'Now' : '现在') : english ? 'Today' : '今天'}
                </button>
              )}
              {(!!timed || mode === 'month' || mode === 'year') && (
                <button
                  type="button"
                  className="fr-date-confirm"
                  disabled={!canConfirm}
                  onClick={() => commit(confirmation)}
                >
                  {english ? 'Confirm' : '确定'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export const DatePicker = Object.assign(SingleDatePicker, { RangePicker: DateRangePicker });
