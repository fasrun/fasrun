import { useFormFieldContext } from './Form.js';
import {
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type KeyboardEvent,
  useEffect,
} from 'react';
import { ChevronDown } from './icons.js';
import { useFasrunLocale } from './locale.js';
import type { FormSize } from './forms.js';
type Decimal = number | string;
export type InputNumberRef = HTMLInputElement;
export interface InputNumberProps extends Omit<
  ComponentPropsWithRef<'input'>,
  'value' | 'defaultValue' | 'onChange' | 'type' | 'size' | 'prefix' | 'step'
> {
  value?: Decimal | null;
  defaultValue?: Decimal | null;
  step?: Decimal;
  controls?: boolean;
  handle?: boolean;
  stringMode?: boolean;
  precision?: number;
  autoFillZeros?: boolean;
  decimalSeparator?: string;
  parser?: (text: string) => Decimal;
  formatter?: (value: Decimal, info: { userTyping: boolean; input: string }) => string;
  onChange?: (value: Decimal | null) => void;
  onStep?: (value: Decimal, info: { offset: number; type: 'up' | 'down' }) => void;
  onPressEnter?: (e: KeyboardEvent<HTMLInputElement>) => void;
  status?: 'error';
  size?: FormSize;
  prefix?: ReactNode;
  addonBefore?: ReactNode;
  addonAfter?: ReactNode;
  bordered?: boolean;
  upTooltip?: { title?: string };
  downTooltip?: { title?: string };
}
// Align decimal places before stepping. String-mode values never pass through binary floating point.
function decimal(v: Decimal | null | undefined) {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(v ?? '').trim());
  if (!match || !(match[2] || match[3]) || Math.abs(Number(match[4] || 0)) > 400) return;
  const digits = (match[2] || '') + (match[3] || '');
  const point = match[2]!.length + Number(match[4] || 0);
  const whole = (point <= 0 ? '0' : digits.padEnd(point, '0').slice(0, point)).replace(/^0+(?=\d)/, '');
  const part = ('0'.repeat(Math.max(0, -point)) + digits.slice(Math.max(0, point))).replace(/0+$/, '');
  return (match[1] === '-' && (part || whole !== '0') ? '-' : '') + whole + (part ? '.' + part : '');
}
function places(n: string) {
  return n.split('.')[1]?.length ?? 0;
}
function scaled(n: string, scale: number) {
  return BigInt(n.replace('.', '') + '0'.repeat(scale - places(n)));
}
function unscale(n: bigint, scale: number) {
  const s = (n < 0n ? -n : n).toString().padStart(scale + 1, '0');
  return (n < 0n ? '-' : '') + (scale ? s.slice(0, -scale) + '.' + s.slice(-scale) : s);
}
export function InputNumber({
  ref,
  defaultValue,
  value,
  controls,
  handle,
  precision,
  step = 1,
  min,
  max,
  stringMode,
  autoFillZeros,
  decimalSeparator = '.',
  parser,
  formatter,
  onChange,
  onStep,
  onPressEnter,
  status,
  size,
  prefix,
  addonBefore,
  addonAfter,
  bordered = true,
  upTooltip,
  downTooltip,
  onKeyDown,
  onBlur,
  style,
  className,
  ...props
}: InputNumberProps) {
  const context = useFormFieldContext();
  const generated = useId(),
    id = props.id ?? context?.id ?? generated;
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const [state, set] = useState(decimal(defaultValue)),
    [draft, edit] = useState<string>();
  const current = value === undefined ? state : decimal(value);
  const unit = decimal(step) ?? '1',
    low = decimal(min),
    high = decimal(max);
  const digits = precision == null ? undefined : Math.max(0, Math.min(400, Math.floor(precision)));
  const enabled = !props.disabled && !props.readOnly;
  const en = useFasrunLocale() === 'en';
  useEffect(() => {
    const form = input.current?.form;
    function reset() {
      set(decimal(defaultValue));
      edit(undefined);
    }
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [defaultValue]);
  function parse(text: string) {
    return decimal(parser ? parser(text) : text.replace(decimalSeparator, '.'));
  }
  function calculate(n: string, dir = 0, limit = true) {
    const scale = Math.max(places(n), places(unit), places(low ?? ''), places(high ?? ''), digits ?? 0);
    let x = scaled(n, scale) + BigInt(dir) * scaled(unit, scale);
    if (digits !== undefined && scale > digits) {
      const divisor = 10n ** BigInt(scale - digits);
      x = (x < 0n ? -1n : 1n) * (((x < 0n ? -x : x) + divisor / 2n) / divisor) * divisor;
    }
    if (low && x < scaled(low, scale)) {
      if (!limit) return;
      x = scaled(low, scale);
    }
    if (high && x > scaled(high, scale)) {
      if (!limit) return;
      x = scaled(high, scale);
    }
    return decimal(unscale(x, scale));
  }
  function emit(n: string | undefined) {
    if (n === current || (!stringMode && n && !Number.isFinite(+n))) return;
    if (value === undefined) set(n);
    onChange?.(n == null ? null : stringMode ? n : Number(n));
  }
  function commit() {
    if (draft === undefined) return;
    const parsed = parse(draft);
    if (!draft.trim() || parsed) emit(parsed && calculate(parsed));
    edit(undefined);
  }
  function adjust(up: boolean) {
    const el = input.current;
    if (!enabled || !el || el.matches(':disabled') || Number(unit) <= 0) return;
    const next = calculate((draft !== undefined && parse(draft)) || current || '0', up ? 1 : -1);
    el.focus({ preventScroll: true });
    edit(undefined);
    if (next && next !== current) {
      emit(next);
      onStep?.(stringMode ? next : Number(next), { offset: (up ? 1 : -1) * Number(unit), type: up ? 'up' : 'down' });
    }
  }
  const base = current ? (calculate(current, 0, false) ?? current) : '';
  const fixed =
    base && autoFillZeros && digits !== undefined && digits >= places(base)
      ? unscale(scaled(base, digits), digits)
      : base;
  const shown =
    draft ??
    (base && formatter
      ? formatter(stringMode ? base : Number(base), { userTyping: false, input: base })
      : fixed.replace('.', decimalSeparator));
  return (
    <span
      className={['fr-input field-frame fr-number-input', className].filter(Boolean).join(' ')}
      style={style}
      data-fasrun-control-size={size}
      data-borderless={!bordered || undefined}
    >
      {addonBefore != null && <span className="fr-input-addon">{addonBefore}</span>}
      {prefix}
      <input
        {...props}
        disabled={context?.disabled || props.disabled}
        name={props.name ?? context?.name}
        aria-required={props['aria-required'] ?? context?.required}
        data-fr-input="embedded"
        id={id}
        ref={input}
        role="spinbutton"
        inputMode="decimal"
        aria-valuenow={current && Number.isFinite(+current) ? Number(current) : undefined}
        aria-valuetext={shown}
        aria-valuemin={min != null ? Number(min) : undefined}
        aria-valuemax={max != null ? Number(max) : undefined}
        aria-invalid={(status ?? context?.status) === 'error' || props['aria-invalid']}
        value={shown}
        onChange={(e) => {
          const raw = e.currentTarget.value;
          const n = parse(raw);
          edit(formatter && n ? formatter(n, { userTyping: true, input: raw }) : raw);
          if (!raw.trim()) emit(undefined);
          else if (n) {
            const next = calculate(n, 0, false);
            if (next) emit(next);
          }
        }}
        onBlur={(e) => {
          commit();
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (!enabled || e.defaultPrevented || e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            adjust(e.key === 'ArrowUp');
          } else if (e.key === 'Enter') {
            commit();
            onPressEnter?.(e);
          }
        }}
      />
      {(controls ?? handle ?? true) && (
        <span className="fr-number-steps">
          {[true, false].map((up) => (
            <button
              key={String(up)}
              type="button"
              tabIndex={-1}
              aria-controls={id}
              aria-label={up ? (en ? 'Increase' : '增加') : en ? 'Decrease' : '减少'}
              title={(up ? upTooltip : downTooltip)?.title}
              disabled={!enabled || Number(unit) <= 0 || (!!current && calculate(current, up ? 1 : -1) === current)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjust(up)}
            >
              <ChevronDown size={12} aria-hidden="true" />
            </button>
          ))}
        </span>
      )}
      {addonAfter != null && <span className="fr-input-addon">{addonAfter}</span>}
    </span>
  );
}
