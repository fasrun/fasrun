import { useFormFieldContext } from './Form.js';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
  type ComponentPropsWithRef,
} from 'react';
import { X } from './icons.js';
import { useFasrunLocale } from './locale.js';

export interface TextareaProps extends ComponentPropsWithRef<'textarea'> {
  /** Let a surrounding editor own the input frame when no counter or clear button is needed. */
  embedded?: boolean;
  clearable?: boolean;
  allowClear?: boolean;
  status?: 'error';
  bordered?: boolean;
  onPressEnter?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  autoSize?: boolean | { minRows?: number; maxRows?: number };
  showCount?:
    boolean | { formatter: (info: { value: string; count: number; maxLength: number | undefined }) => ReactNode };
}

export function Textarea({
  ref,
  embedded,
  allowClear,
  clearable = allowClear ?? false,
  autoSize,
  status,
  bordered = true,
  onPressEnter,
  onKeyDown,
  style,
  showCount = false,
  rows = 2,
  onChange,
  ...props
}: TextareaProps) {
  const context = useFormFieldContext();
  const locale = useFasrunLocale();
  const node = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => node.current!, []);
  const [draft, setDraft] = useState(String(props.defaultValue ?? ''));
  const text = props.value === undefined ? draft : String(props.value);
  useEffect(() => {
    const control = node.current;
    const form = control?.form;
    if (!form || !control) return;
    const reset = () => setDraft(control.defaultValue);
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, []);
  function clear() {
    const control = node.current;
    if (!control || control.matches(':disabled') || control.readOnly) return;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(control, '');
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.focus();
  }
  const control = (
    <textarea
      {...props}
      data-fr-embedded={embedded || undefined}
      disabled={context?.disabled || props.disabled}
      name={props.name ?? context?.name}
      aria-required={props['aria-required'] ?? context?.required}
      id={props.id ?? context?.id}
      ref={node}
      rows={rows}
      aria-invalid={(status ?? context?.status) === 'error' || props['aria-invalid']}
      data-borderless={!bordered || undefined}
      style={{
        ...(autoSize
          ? {
              fieldSizing: 'content',
              resize: 'none',
              minHeight: 'calc(' + (typeof autoSize === 'object' ? (autoSize.minRows ?? rows) : rows) + 'lh + 16px)',
              maxHeight:
                typeof autoSize === 'object' && autoSize.maxRows
                  ? 'calc(' + autoSize.maxRows + 'lh + 16px)'
                  : undefined,
            }
          : {}),
        ...style,
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === 'Enter' && !e.defaultPrevented && !e.nativeEvent.isComposing) onPressEnter?.(e);
      }}
      onChange={(e) => {
        if (props.value === undefined) setDraft(e.currentTarget.value);
        onChange?.(e);
      }}
    />
  );
  if (embedded && !showCount && !clearable) return control;
  return (
    <span className="fr-textarea" data-count={!!showCount || undefined} data-clearable={clearable || undefined}>
      {control}
      {clearable && text && !props.disabled && !props.readOnly && (
        <button
          type="button"
          aria-label={{ en: 'Clear', 'zh-CN': '清空', 'zh-TW': '清空' }[locale]}
          onMouseDown={(e) => e.preventDefault()}
          onClick={clear}
        >
          <X size={10} strokeWidth={3} aria-hidden="true" />
        </button>
      )}
      {showCount && (
        <small>
          {typeof showCount === 'object'
            ? showCount.formatter({ value: text, count: text.length, maxLength: props.maxLength })
            : text.length + (props.maxLength !== undefined ? '/' + props.maxLength : '')}
        </small>
      )}
    </span>
  );
}
