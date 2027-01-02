import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { Eye, EyeOff, Search, X } from 'lucide-react';
import { useFasrunLocale } from './locale.js';
import { LoadingIndicator } from './Loading.js';
import { Textarea } from './Textarea.js';
import { TagInput } from './TagInput.js';
import { InputNumber } from './InputNumber.js';
import { normalizeSize, type SizeInput } from './variants.js';
import { useFormFieldContext } from './Form.js';

export interface InputRule {
  message: string;
  required?: boolean;
  min?: number;
  max?: number;
  pattern?: RegExp;
  validator?: (value: string) => boolean | Promise<boolean>;
}
export interface InputInstance {
  focus(options?: FocusOptions & { cursor?: 'start' | 'end' | 'all' }): void;
  blur(): void;
  validate(options?: { validateOnly?: boolean }): Promise<boolean>;
}
type Trigger = 'onChange' | 'onBlur' | 'onPressEnter';
export interface InputProps extends Omit<
  ComponentPropsWithRef<'input'>,
  'type' | 'value' | 'defaultValue' | 'size' | 'prefix' | 'onChange'
> {
  type?: 'text' | 'email' | 'tel' | 'url' | 'search' | 'password' | 'number' | 'time' | 'hidden';
  value?: string | number | undefined;
  defaultValue?: string | number | undefined;
  size?: number | SizeInput;
  /** Embedded fields share a surrounding control. Decorated fields reserve space for icons via page CSS. */
  variant?: 'default' | 'embedded' | 'decorated';
  showCount?: boolean;
  count?: { current: number; limit: number };
  prefix?: ReactNode;
  suffix?: ReactNode;
  showPrefixLine?: boolean;
  showSuffixLine?: boolean;
  addonBefore?: ReactNode;
  addonAfter?: ReactNode;
  allowClear?: boolean;
  bordered?: boolean;
  status?: 'error';
  rules?: readonly InputRule[];
  validateTrigger?: Trigger | readonly Trigger[] | false;
  /** Keep ref available for native input, form and selection APIs. */
  instanceRef?: Ref<InputInstance>;
  onChange?: ((event: ChangeEvent<HTMLInputElement>, trimmedValue: string) => void) | undefined;
  onPressEnter?: (event: KeyboardEvent<HTMLInputElement>, trimmedValue: string) => void;
}
export interface InputSearchProps extends Omit<InputProps, 'type'> {
  loading?: boolean;
  onSearch?: (value: string, event: KeyboardEvent<HTMLInputElement> | ChangeEvent<HTMLInputElement>) => void;
}
export interface InputPasswordProps extends Omit<InputProps, 'type'> {
  visibilityToggle?: boolean;
}

async function valid(rule: InputRule, text: string) {
  if (!text) return !rule.required;
  if ((rule.min !== undefined && text.length < rule.min) || (rule.max !== undefined && text.length > rule.max))
    return false;
  if (rule.pattern && !new RegExp(rule.pattern).test(text)) return false;
  return rule.validator ? rule.validator(text) : true;
}

function TextInput({
  ref,
  instanceRef,
  variant = 'default',
  size,
  showCount,
  count,
  prefix,
  suffix,
  showPrefixLine,
  showSuffixLine,
  addonBefore,
  addonAfter,
  allowClear,
  bordered = true,
  status,
  rules,
  validateTrigger = 'onBlur',
  onPressEnter,
  onInput,
  onChange,
  onBlur,
  onKeyDown,
  'aria-describedby': description,
  ...props
}: InputProps) {
  const locale = useFasrunLocale();
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const [draft, setDraft] = useState(String(props.defaultValue ?? ''));
  const [error, setError] = useState('');
  const revision = useRef(0);
  const text = props.value === undefined ? draft : String(props.value);
  const limit = count?.limit ?? props.maxLength;
  const counter =
    variant === 'default' && (showCount ?? (props.type !== 'password' && limit !== undefined && limit >= 0));
  const framed =
    variant === 'default' &&
    (counter || allowClear || prefix != null || suffix != null || addonBefore != null || addonAfter != null);
  const context = useFormFieldContext();
  const controlSize = typeof size === 'number' || size === undefined ? undefined : normalizeSize(size, 'Input');
  const hasRules = !!rules;
  const track = props.value === undefined && !!(allowClear || counter || hasRules);
  const invalid = (status ?? context?.status) === 'error' || !!error;
  const describedBy =
    [description, counter && id + '-count', error && id + '-error'].filter(Boolean).join(' ') || undefined;
  useImperativeHandle(ref, () => field.current!, [framed, hasRules]);
  async function validate({ validateOnly = false } = {}) {
    const input = field.current;
    if (!input || input.matches(':disabled')) return true;
    const raw = input.value;
    const version = validateOnly ? revision.current : ++revision.current;
    let reason = '';
    for (const rule of rules ?? []) {
      if (!(await valid(rule, raw.trim()).catch(() => false))) {
        reason = rule.message;
        break;
      }
    }
    if (!validateOnly && version === revision.current && field.current === input && input.value === raw) {
      setError(reason);
      if (rules) input.setCustomValidity(reason);
    }
    return !reason;
  }
  useImperativeHandle(instanceRef, () => ({
    blur() {
      field.current?.blur();
    },
    focus({ cursor, ...options } = {}) {
      const el = field.current;
      if (!el) return;
      el.focus(options);
      if (cursor && el.selectionStart !== null)
        el.setSelectionRange(cursor === 'end' ? el.value.length : 0, cursor === 'start' ? 0 : el.value.length);
    },
    validate,
  }));
  useEffect(() => {
    const el = field.current;
    if (!el || (!track && !rules)) return;
    if (track) setDraft(el.value);
    const form = el.form;
    const reset = () =>
      queueMicrotask(() => {
        if (el !== field.current) return;
        revision.current++;
        setDraft(el.value);
        if (rules) {
          setError('');
          el.setCustomValidity('');
        }
      });
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [track, props.form, framed, hasRules]);
  function trigger(name: Trigger) {
    if (rules && (validateTrigger === name || (Array.isArray(validateTrigger) && validateTrigger.includes(name))))
      void validate();
  }
  function clear() {
    const el = field.current;
    if (!el || el.matches(':disabled') || el.readOnly) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
  }
  const input = (
    <input
      {...props}
      id={props.id ?? (props.type === 'hidden' ? undefined : context?.id)}
      name={props.name ?? context?.name}
      disabled={context?.disabled || props.disabled}
      aria-required={props['aria-required'] ?? context?.required}
      ref={field}
      size={typeof size === 'number' ? size : undefined}
      data-fr-input={framed || props.type === 'hidden' ? undefined : variant}
      data-fasrun-control-size={!framed ? controlSize : undefined}
      data-borderless={(!framed && !bordered) || undefined}
      aria-invalid={invalid || props['aria-invalid']}
      aria-describedby={describedBy}
      onInput={(e) => {
        onInput?.(e);
        if (track) setDraft(e.currentTarget.value);
        if (rules) {
          revision.current++;
          e.currentTarget.setCustomValidity('');
          setError('');
          if (!e.nativeEvent.isComposing) trigger('onChange');
        }
      }}
      onChange={onChange ? (e) => onChange(e, e.currentTarget.value.trim()) : undefined}
      onBlur={(e) => {
        onBlur?.(e);
        trigger('onBlur');
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === 'Enter' && !e.defaultPrevented && !e.nativeEvent.isComposing && e.keyCode !== 229) {
          trigger('onPressEnter');
          onPressEnter?.(e, e.currentTarget.value.trim());
        }
      }}
    />
  );
  const control = framed ? (
    <span
      className="fr-input field-frame"
      data-fasrun-control-size={controlSize}
      data-borderless={!bordered || undefined}
      data-clearable={allowClear || undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) field.current?.focus();
      }}
    >
      {addonBefore != null && <span className="fr-input-addon">{addonBefore}</span>}
      {prefix != null && (
        <span className="fr-input-leading" data-divider={showPrefixLine || undefined}>
          {prefix}
        </span>
      )}
      {input}
      {allowClear && text && !props.disabled && !props.readOnly && (
        <button
          type="button"
          className="fr-input-action fr-input-clear"
          aria-label={locale === 'en' ? 'Clear' : '清空'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={clear}
        >
          <X size={11} strokeWidth={3} aria-hidden="true" />
        </button>
      )}
      {counter && (
        <span id={id + '-count'} className="fr-input-count">
          {count?.current ?? text.length}
          {limit !== undefined && '/' + limit}
        </span>
      )}
      {suffix != null && (
        <span className="fr-input-suffix" data-divider={showSuffixLine || undefined}>
          {suffix}
        </span>
      )}
      {addonAfter != null && <span className="fr-input-addon">{addonAfter}</span>}
    </span>
  ) : (
    input
  );
  return rules ? (
    <span className="fr-input-validated">
      {control}
      {error && (
        <span id={id + '-error'} role="alert">
          {error}
        </span>
      )}
    </span>
  ) : (
    control
  );
}

function Password({ visibilityToggle = true, suffix, ...props }: InputPasswordProps) {
  const [visible, setVisible] = useState(false);
  const locale = useFasrunLocale();
  const reveal = visibilityToggle && visible;
  const Icon = reveal ? Eye : EyeOff;
  const label =
    locale === 'en'
      ? reveal
        ? 'Hide password'
        : 'Show password'
      : locale === 'zh-TW'
        ? reveal
          ? '隱藏密碼'
          : '顯示密碼'
        : reveal
          ? '隐藏密码'
          : '显示密码';
  return (
    <TextInput
      {...props}
      type={reveal ? 'text' : 'password'}
      showCount={props.showCount ?? false}
      suffix={
        visibilityToggle ? (
          <>
            {suffix}
            <button
              type="button"
              className="fr-input-action"
              disabled={props.disabled}
              aria-label={label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setVisible(!visible)}
            >
              <Icon size={16} aria-hidden="true" />
            </button>
          </>
        ) : (
          suffix
        )
      }
    />
  );
}
function SearchInput({
  loading,
  onSearch,
  onPressEnter,
  onChange,
  prefix,
  allowClear = true,
  ...props
}: InputSearchProps) {
  return (
    <TextInput
      {...props}
      type="search"
      aria-busy={loading || undefined}
      allowClear={allowClear}
      prefix={loading ? <LoadingIndicator /> : (prefix ?? <Search size={16} aria-hidden="true" />)}
      onChange={(e, v) => {
        onChange?.(e, v);
        if (!e.currentTarget.value && !loading) onSearch?.('', e);
      }}
      onPressEnter={(e, v) => {
        onPressEnter?.(e, v);
        if (onSearch && !e.defaultPrevented) {
          e.preventDefault();
          if (!loading) onSearch(v, e);
        }
      }}
    />
  );
}

export const Input = Object.assign(TextInput, {
  Password,
  Search: SearchInput,
  TextArea: Textarea,
  Number: InputNumber,
  Tag: TagInput,
});
