import { useEffect, useId, useImperativeHandle, useRef, useState, type ComponentPropsWithRef } from 'react';

export interface InputProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'value' | 'defaultValue'> {
  type?: 'text' | 'email' | 'tel' | 'url' | 'search' | 'password' | 'number' | 'time';
  value?: string | number | undefined;
  defaultValue?: string | number | undefined;
  /** Embedded fields share a surrounding control. Decorated fields reserve space for icons via page CSS. */
  variant?: 'default' | 'embedded' | 'decorated';
  showCount?: boolean;
  /** For controlled fields whose domain limit differs from the browser's UTF-16 maxLength. */
  count?: { current: number; limit: number };
}

export function Input({ variant = 'default', showCount, count, ...props }: InputProps) {
  const { type, maxLength } = props;
  const limit = count?.limit ?? maxLength;
  if (variant !== 'default' || !(showCount ?? type !== 'password') || limit === undefined || limit < 0) {
    return <input {...props} data-fr-input={variant} />;
  }
  return <CountedInput {...props} limit={limit} current={count?.current} />;
}

function CountedInput({
  ref,
  value,
  defaultValue,
  current,
  limit,
  onInput,
  'aria-describedby': description,
  ...props
}: InputProps & { limit: number; current: number | undefined }) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const countId = useId();
  const [length, setLength] = useState(String(defaultValue ?? '').length);
  const trackLength = value === undefined && current === undefined;

  useEffect(() => {
    const field = input.current;
    if (!trackLength || !field) return;
    setLength(field.value.length);
    const form = field.form;
    // The browser restores the default value after dispatching reset.
    const reset = () => queueMicrotask(() => setLength(field.value.length));
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [trackLength, props.form]);

  return (
    <span
      className="fr-input field-frame"
      onClick={(event) => {
        if (event.target === event.currentTarget) input.current?.focus();
      }}
    >
      <input
        {...props}
        ref={input}
        value={value}
        defaultValue={defaultValue}
        aria-describedby={[description, countId].filter(Boolean).join(' ')}
        onInput={(event) => {
          onInput?.(event);
          if (trackLength) setLength(event.currentTarget.value.length);
        }}
      />
      <span id={countId} className="fr-input-count">
        {current ?? (value === undefined ? length : String(value).length)}/{limit}
      </span>
    </span>
  );
}
