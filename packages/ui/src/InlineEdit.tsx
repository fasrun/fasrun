import { useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { Input } from './Input.js';
import { Select } from './Select.js';
import { TimePicker } from './TimePicker.js';
import { DatePicker } from './DatePicker.js';
import { useFasrunLocale } from './locale.js';
export interface InlineEditProps {
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  placeholder?: string;
  onChange?: (value: string) => void;
  readView?: (value: string) => ReactNode;
  bordered?: boolean;
  className?: string;
  style?: CSSProperties;
  maxLength?: number;
  allowClear?: boolean;
  linkify?: boolean;
  options?: readonly { label: string; value: string }[];
  'aria-label'?: string;
}
function inline(Kind: 'Input' | 'TextArea' | 'Select' | 'DatePicker' | 'TimePicker') {
  return function Editor({
    value,
    defaultValue = '',
    disabled,
    placeholder,
    readView,
    onChange,
    bordered,
    className,
    style,
    maxLength,
    allowClear = false,
    options = [],
    linkify,
    'aria-label': label,
  }: InlineEditProps) {
    const [state, set] = useState(defaultValue),
      [draft, edit] = useState<string>();
    const en = useFasrunLocale() === 'en',
      text = value ?? state,
      name = label ?? (en ? 'Edit' : '编辑');
    const closing = useRef(false);
    function finish(next: string, cancel = false) {
      if (closing.current) return;
      closing.current = true;
      edit(undefined);
      if (next !== text && !cancel) {
        if (value === undefined) set(next);
        onChange?.(next);
      }
    }
    const links = linkify ? text.split(/(https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.\w+)/gi) : [];
    if (draft === undefined)
      return (
        <span className={['fr-inline', className].filter(Boolean).join(' ')} style={style} data-bordered={bordered}>
          {links.length > 1 &&
            !readView &&
            links.map((p, i) =>
              i % 2 ? (
                <a key={i} href={/^https?:/i.test(p) ? p : 'mailto:' + p}>
                  {p}
                </a>
              ) : (
                p
              ),
            )}
          <button
            type="button"
            disabled={disabled}
            aria-label={name}
            onClick={() => {
              closing.current = false;
              edit(text);
            }}
          >
            {readView
              ? readView(text)
              : links.length > 1
                ? name
                : (Kind === 'Select' ? options.find((o) => o.value === text)?.label : text) || placeholder || name}
          </button>
        </span>
      );
    const common = { value: draft, 'aria-label': name, autoFocus: true, onValueChange: (v: string) => finish(v) };
    return (
      <span
        className="fr-inline-editor"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) finish(draft);
        }}
        onKeyDownCapture={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            finish(text, true);
          }
          if (e.key === 'Enter' && (Kind === 'Input' || (Kind === 'TextArea' && (e.metaKey || e.ctrlKey)))) {
            e.preventDefault();
            finish(draft);
          }
        }}
      >
        {Kind === 'Select' ? (
          <Select {...common} options={options} />
        ) : Kind === 'DatePicker' ? (
          <DatePicker {...common} />
        ) : Kind === 'TimePicker' ? (
          <TimePicker {...common} />
        ) : Kind === 'TextArea' ? (
          <Input.TextArea
            value={draft}
            aria-label={name}
            autoFocus
            allowClear={allowClear}
            maxLength={maxLength}
            onChange={(e) => edit(e.target.value)}
          />
        ) : (
          <Input
            value={draft}
            aria-label={name}
            autoFocus
            allowClear={allowClear}
            maxLength={maxLength}
            onChange={(e) => edit(e.target.value)}
          />
        )}
      </span>
    );
  };
}
export const InlineEdit = {
  Input: inline('Input'),
  TextArea: inline('TextArea'),
  Select: inline('Select'),
  DatePicker: inline('DatePicker'),
  TimePicker: inline('TimePicker'),
};
