import { warnDeprecated } from './variants.js';
import { useId, useRef, type ComponentPropsWithoutRef } from 'react';
import { ChevronDown } from './icons.js';

export interface NumberInputProps extends Omit<
  ComponentPropsWithoutRef<'input'>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
> {
  value: number | null;
  onValueChange: (value: number | null) => void;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
}

/** @deprecated Use Input.Number. */
export function NumberInput({
  id,
  value,
  onValueChange,
  min,
  max,
  step = 1,
  disabled,
  readOnly,
  ...props
}: NumberInputProps) {
  warnDeprecated('NumberInput', '请使用 Input.Number 替代 NumberInput。');
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const input = useRef<HTMLInputElement>(null);

  // Use the browser's step grid for both the spinbutton and its pointer controls.
  function adjust(up: boolean) {
    const field = input.current;
    if (!field || field.matches(':disabled') || field.readOnly) return;
    field.focus({ preventScroll: true });
    if (up) field.stepUp();
    else field.stepDown();
    if (field.value !== '' && field.valueAsNumber !== value) onValueChange(field.valueAsNumber);
  }

  return (
    <span className="fr-input field-frame fr-number-input">
      <input
        {...props}
        ref={input}
        id={fieldId}
        data-fr-input="embedded"
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        readOnly={readOnly}
        value={value ?? ''}
        onChange={(event) => onValueChange(event.target.value === '' ? null : event.target.valueAsNumber)}
      />
      <span className="fr-number-steps">
        {[true, false].map((up) => (
          <button
            key={up ? 'up' : 'down'}
            type="button"
            tabIndex={-1}
            aria-controls={fieldId}
            aria-label={up ? '增加' : '减少'}
            disabled={
              disabled ||
              readOnly ||
              (value !== null && (up ? max !== undefined && value >= max : min !== undefined && value <= min))
            }
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => adjust(up)}
          >
            <ChevronDown size={12} strokeWidth={2.5} aria-hidden="true" />
          </button>
        ))}
      </span>
    </span>
  );
}
