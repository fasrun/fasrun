import { useFasrunConfig, wallClock } from './ConfigProvider.js';
import { useEffect, useId, useRef, useState, useLayoutEffect } from 'react';
import { Input } from './Input.js';
import { Clock, X } from './icons.js';
import { useFasrunLocale } from './locale.js';

type BaseProps = {
  className?: string;
  style?: React.CSSProperties;
  status?: 'error';
  allowClear?: boolean;
  bordered?: boolean;
  autoFocus?: boolean;
  inputReadOnly?: boolean;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  seconds?: boolean;
  format?: 'HH:mm' | 'HH:mm:ss';
  'aria-label'?: string;
};
export type TimeRange = readonly [string, string];
export type TimePickerProps = BaseProps & {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onValueChange?: (v: string) => void;
  placeholder?: string;
};
export type TimeRangePickerProps = BaseProps & {
  value?: TimeRange;
  defaultValue?: TimeRange;
  onChange?: (value: TimeRange) => void;
  onValueChange?: (value: TimeRange) => void;
  placeholder?: TimeRange;
};

function SingleTimePicker(props: TimePickerProps) {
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
export function TimeRangePicker(props: TimeRangePickerProps) {
  const [state, set] = useState<TimeRange>(props.defaultValue ?? ['', '']);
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

function two(n: number) {
  return String(n).padStart(2, '0');
}
function Picker(
  props:
    | (TimePickerProps & { value: string; onValueChange: (value: string) => void; range: false })
    | (TimeRangePickerProps & { range: true; value: TimeRange; onValueChange: (v: TimeRange) => void }),
) {
  const { locale, timeZone } = useFasrunConfig();
  const en = locale === 'en';
  const tw = locale === 'zh-TW';
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const fields = useRef<(HTMLInputElement | null)[]>([]);
  const [active, activate] = useState<0 | 1>(0);
  const [draft, setDraft] = useState<TimeRange>();
  const [above, setAbove] = useState(false);
  const open = !!draft && !props.disabled;
  const committed: TimeRange = props.range ? props.value : [props.value, ''];
  const values = draft ?? committed;
  const { seconds = props.format ? props.format === 'HH:mm:ss' : props.range, clearable = true } = props;
  const pattern = seconds ? '(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]' : '(?:[01][0-9]|2[0-3]):[0-5][0-9]';
  const valid = (v: string) => new RegExp('^' + pattern + '$').test(v);
  const error = values.some((v) => v !== '' && !valid(v));
  const canSave = !error && (!props.range || !!values[0] === !!values[1]) && (!props.required || !!values[0]);
  const title = props['aria-label'] ?? (en ? 'Time' : tw ? '時間' : '时间');
  const labels = en ? ['Start time', 'End time'] : tw ? ['開始時間', '結束時間'] : ['开始时间', '结束时间'];

  function begin(i: 0 | 1) {
    if (props.disabled) return;
    activate(i);
    setDraft((d) => d ?? committed);
  }
  function update(text: string) {
    setDraft(active === 0 ? [text, values[1]] : [values[0], text]);
  }
  function save(v: TimeRange) {
    if (props.range) props.onValueChange(v);
    else props.onValueChange(v[0]);
    setDraft(undefined);
  }
  function confirm() {
    if (props.range && active === 0 && valid(values[0]) && !values[1]) {
      fields.current[1]?.focus();
      return;
    }
    if (canSave) save(values);
  }
  const time = values[active];
  const selected = valid(time) ? time.split(':') : [];
  function choose(col: number, n: number) {
    const next = Array.from({ length: seconds ? 3 : 2 }, (_, i) => (i === col ? two(n) : (selected[i] ?? '00')));
    update(next.join(':'));
  }
  useLayoutEffect(() => {
    if (!open) return;
    const el = root.current!;
    const rect = el.getBoundingClientRect();
    setAbove(window.innerHeight - rect.bottom < 290 && rect.top > rect.height + 290);
    const outside = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) setDraft(undefined);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  function input(index: 0 | 1) {
    const placeholder = props.range
      ? (props.placeholder?.[index] ?? labels[index])
      : (props.placeholder ?? (en ? 'Please select time' : tw ? '請選擇時間' : '请选择时间'));
    return (
      <Input
        autoFocus={!index && props.autoFocus}
        readOnly={props.inputReadOnly}
        key={index}
        ref={(el) => {
          fields.current[index] = el;
        }}
        variant="embedded"
        role="combobox"
        autoComplete="off"
        aria-label={props.range ? labels[index] : title}
        aria-haspopup="dialog"
        aria-expanded={open && index === active}
        aria-controls={open ? id : undefined}
        aria-invalid={props.invalid || (!!values[index] && !valid(values[index]))}
        placeholder={placeholder}
        value={values[index]}
        disabled={props.disabled}
        required={props.required}
        pattern={pattern}
        maxLength={seconds ? 8 : 5}
        onFocus={() => begin(index)}
        onClick={() => begin(index)}
        onChange={(e) => {
          activate(index);
          setDraft(index === 0 ? [e.target.value, values[1]] : [values[0], e.target.value]);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (open) confirm();
            else begin(index);
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            begin(index);
            const col = Math.min(seconds ? 2 : 1, Math.floor((e.currentTarget.selectionStart ?? 0) / 3));
            const modulus = col === 0 ? 24 : 60;
            choose(col, (Number(selected[col] ?? 0) + (e.key === 'ArrowDown' ? 1 : -1) + modulus) % modulus);
          }
        }}
      />
    );
  }
  return (
    <span
      className={['fr-time', props.className].filter(Boolean).join(' ')}
      style={props.style}
      data-borderless={props.bordered === false || undefined}
      ref={root}
      data-disabled={props.disabled || undefined}
      data-range={props.range || undefined}
      data-invalid={props.invalid || error || undefined}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDraft(undefined);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          fields.current[active]?.focus();
          setDraft(undefined);
        }
      }}
    >
      {input(0)}
      {props.range && (
        <>
          <span className="fr-time-sep">{en ? 'To' : '至'}</span>
          {input(1)}
        </>
      )}
      {clearable && !props.disabled && values.some(Boolean) && (
        <button
          type="button"
          className="fr-time-clear"
          aria-label={en ? 'Clear' : '清空'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => save(['', ''])}
        >
          <X size={10} strokeWidth={3} aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="fr-time-clock"
        aria-label={en ? 'Choose time' : tw ? '選擇時間' : '选择时间'}
        disabled={props.disabled}
        onClick={() => {
          fields.current[active]?.focus();
          begin(active);
        }}
      >
        <Clock size={16} aria-hidden="true" />
      </button>
      {open && (
        <span
          role="dialog"
          aria-label={title}
          className="fr-time-panel"
          id={id}
          data-above={above}
          onMouseDown={(e) => e.preventDefault()}
        >
          <TimeColumns seconds={seconds} selected={selected} choose={choose} />
          <span className="fr-time-actions">
            <button
              type="button"
              onClick={() => {
                update(wallClock(timeZone).time.slice(0, seconds ? 8 : 5));
              }}
            >
              {en ? 'Now' : tw ? '現在' : '现在'}
            </button>
            <button
              type="button"
              disabled={!canSave && !(props.range && active === 0 && valid(values[0]) && !values[1])}
              onClick={confirm}
            >
              {en ? 'OK' : tw ? '確定' : '确定'}
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

export function TimeColumns({
  seconds,
  selected,
  choose,
}: {
  seconds: boolean;
  selected: string[];
  choose: (column: number, n: number) => void;
}) {
  const locale = useFasrunLocale(),
    en = locale === 'en',
    tw = locale === 'zh-TW';
  const columns = useRef<HTMLSpanElement>(null);
  const selection = selected.join(':');
  useEffect(() => {
    columns.current?.querySelectorAll<HTMLElement>('[aria-pressed=true]').forEach((item) => {
      const list = item.parentElement!;
      if (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = item.offsetTop;
    });
  }, [selection]);
  const parts = en ? ['Hours', 'Minutes', 'Seconds'] : tw ? ['時', '分', '秒'] : ['时', '分', '秒'];
  return (
    <span ref={columns} className="fr-time-columns">
      {parts.slice(0, seconds ? 3 : 2).map((part, i) => (
        <span key={part} role="group" aria-label={part}>
          {Array.from({ length: i === 0 ? 24 : 60 }, (_, n) => (
            <button
              type="button"
              key={n}
              aria-pressed={selected[i] === two(n)}
              aria-label={part + ' ' + two(n)}
              tabIndex={Number(selected[i] ?? 0) === n ? 0 : -1}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
                e.preventDefault();
                const b =
                  e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
                if (b instanceof HTMLButtonElement) {
                  b.focus();
                  b.click();
                }
              }}
              onClick={() => choose(i, n)}
            >
              {two(n)}
            </button>
          ))}
        </span>
      ))}
    </span>
  );
}
export const TimePicker = Object.assign(SingleTimePicker, { RangePicker: TimeRangePicker });
