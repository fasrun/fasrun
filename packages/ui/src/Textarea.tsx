import { useEffect, useImperativeHandle, useRef, useState, type ComponentPropsWithRef } from 'react';
import { X } from './icons.js';
import { useFasrunLocale } from './locale.js';

export interface TextareaProps extends ComponentPropsWithRef<'textarea'> {
  clearable?: boolean;
  showCount?: boolean;
}

export function Textarea({ ref, clearable = false, showCount = false, rows = 2, onChange, ...props }: TextareaProps) {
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
  return (
    <span className="fr-textarea" data-clearable={clearable || undefined}>
      <textarea
        {...props}
        ref={node}
        rows={rows}
        onChange={(e) => {
          if (props.value === undefined) setDraft(e.currentTarget.value);
          onChange?.(e);
        }}
      />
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
          {text.length}
          {props.maxLength !== undefined ? '/' + props.maxLength : ''}
        </small>
      )}
    </span>
  );
}
