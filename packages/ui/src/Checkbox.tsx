import {
  useState,
  useRef,
  useImperativeHandle,
  useLayoutEffect,
  type ComponentPropsWithRef,
  type ReactNode,
  type CSSProperties,
} from 'react';
export interface CheckboxProps extends Omit<ComponentPropsWithRef<'input'>, 'type'> {
  /** Set when an existing label already wraps the control. */
  labelled?: boolean;
  indeterminate?: boolean;
}
export type CheckboxInstance = HTMLInputElement;
function Check({ labelled, indeterminate = false, ref, style, className, children, ...props }: CheckboxProps) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  useLayoutEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate;
  });
  const inputControl = (
    <input
      className={labelled ? className : undefined}
      style={labelled ? style : undefined}
      {...props}
      ref={input}
      type="checkbox"
      aria-checked={indeterminate ? 'mixed' : undefined}
    />
  );
  if (labelled) return inputControl;
  return (
    <label className={['fr-check', className].filter(Boolean).join(' ')} style={style}>
      {inputControl}
      {children}
    </label>
  );
}
export interface CheckboxGroupProps {
  options: readonly (string | { label: ReactNode; value: string; disabled?: boolean })[];
  value?: readonly string[];
  defaultValue?: readonly string[];
  disabled?: boolean;
  name?: string;
  layout?: 'horizontal' | 'vertical';
  onChange?: (values: string[]) => void;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
}
function Group({
  options,
  value,
  defaultValue = [],
  disabled,
  name,
  layout = 'horizontal',
  onChange,
  className,
  style,
  'aria-label': label,
}: CheckboxGroupProps) {
  const [state, set] = useState(defaultValue);
  const selected = value ?? state;
  const list = options.map((o) => (typeof o === 'string' ? { label: o, value: o } : o));
  return (
    <span
      role="group"
      aria-label={label}
      className={['fr-check-group', className].filter(Boolean).join(' ')}
      data-layout={layout}
      style={style}
    >
      {list.map((o) => (
        <Check
          key={o.value}
          name={name}
          value={o.value}
          disabled={disabled || o.disabled}
          checked={selected.includes(o.value)}
          onChange={(e) => {
            const next = list
              .map((v) => v.value)
              .filter((v) => (v === o.value ? e.currentTarget.checked : selected.includes(v)));
            if (value === undefined) set(next);
            onChange?.(next);
          }}
        >
          {o.label}
        </Check>
      ))}
    </span>
  );
}
export const Checkbox = Object.assign(Check, { Group });
