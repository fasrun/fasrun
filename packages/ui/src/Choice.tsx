import {
  useState,
  createContext,
  useContext,
  useId,
  type ReactNode,
  type CSSProperties,
  type ComponentPropsWithRef,
  type ChangeEvent,
} from 'react';
import { Radio as RadioIcon, type LucideProps } from 'lucide-react';
type Value = string | number;
export type SegmentedOption =
  Value | { label?: ReactNode; value: Value; disabled?: boolean; icon?: ReactNode; title?: string };
type SelectEvent = ChangeEvent<HTMLInputElement>;
type Choice = { name: string; value: Value | undefined; disabled: boolean; select: (e: SelectEvent, v: Value) => void };
const Context = createContext<Choice | null>(null);
export interface RadioProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'value' | 'size'> {
  /** Set when an existing label already wraps the control. */
  labelled?: boolean;
  value?: Value;
}
function RadioInput({ labelled, children, style, className, onChange, value = '', ...rest }: RadioProps) {
  const group = useContext(Context);
  const inputControl = (
    <input
      className={labelled ? className : undefined}
      style={labelled ? style : undefined}
      {...rest}
      name={group?.name ?? rest.name}
      type="radio"
      value={value}
      checked={group ? value === group.value : rest.checked}
      disabled={group?.disabled || rest.disabled}
      onChange={(event) => {
        onChange?.(event);
        group?.select(event, value);
      }}
    />
  );
  if (labelled) return inputControl;
  return (
    <label className={['fr-radio', className].filter(Boolean).join(' ')} style={style}>
      {inputControl}
      {children}
    </label>
  );
}
type Common = {
  className?: string;
  style?: CSSProperties;
  name?: string;
  disabled?: boolean;
  defaultValue?: Value;
  value?: Value;
  'aria-label'?: string;
};
export interface RadioGroupProps extends Common {
  children?: ReactNode;
  options?: readonly SegmentedOption[];
  optionType?: 'default' | 'button';
  onChange?: (e: SelectEvent) => void;
  onValueChange?: (v: Value) => void;
}
function Group({
  options,
  children,
  defaultValue,
  value,
  disabled = false,
  name,
  optionType,
  className,
  style,
  onValueChange,
  onChange,
  'aria-label': label,
}: RadioGroupProps) {
  const uid = useId(),
    [state, set] = useState(defaultValue);
  return (
    <Context.Provider
      value={{
        name: name ?? uid,
        disabled,
        value: value ?? state,
        select: (e, v) => {
          if (value === undefined) set(v);
          onChange?.(e);
          onValueChange?.(v);
        },
      }}
    >
      <span
        className={['fr-radio-group', className].filter(Boolean).join(' ')}
        style={style}
        role="radiogroup"
        aria-label={label}
        data-buttons={optionType === 'button' || undefined}
      >
        {options?.map((opt) =>
          typeof opt === 'object' ? (
            <RadioInput key={opt.value} value={opt.value} disabled={opt.disabled} title={opt.title}>
              {opt.icon}
              {opt.label ?? opt.value}
            </RadioInput>
          ) : (
            <RadioInput key={opt} value={opt}>
              {opt}
            </RadioInput>
          ),
        ) ?? children}
      </span>
    </Context.Provider>
  );
}
// Preserve the original sized icon alongside Radio.Group and the input.
function RadioView(props: RadioProps | (LucideProps & { size: number | string })) {
  return 'size' in props ? <RadioIcon {...props} /> : <RadioInput {...props} />;
}
export const Radio = Object.assign(RadioView, {
  Group,
  Button: (props: RadioProps) => (
    <RadioInput {...props} className={['fr-radio-button', props.className].filter(Boolean).join(' ')} />
  ),
});
export interface SegmentedProps extends Common {
  options: readonly SegmentedOption[];
  block?: boolean;
  onChange?: (value: Value) => void;
}
export function Segmented({ options, block, className, onChange, defaultValue, ...props }: SegmentedProps) {
  const first = options.find((o) => typeof o !== 'object' || !o.disabled);
  return (
    <Group
      {...props}
      options={options}
      {...(onChange ? { onValueChange: onChange } : {})}
      defaultValue={defaultValue ?? (typeof first === 'object' ? first.value : first) ?? ''}
      optionType="button"
      className={['fr-segmented', block ? 'fr-block' : '', className].filter(Boolean).join(' ')}
    />
  );
}
