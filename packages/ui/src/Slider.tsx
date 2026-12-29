/** The range input handles keyboard, touch and pointer interactions. The rail and thumb share its value. */
export function Slider({
  min = 0,
  max = 100,
  step = 1,
  value,
  onValueChange,
  disabled,
  ...labels
}: {
  min?: number;
  max?: number;
  step?: number;
  value: number;
  disabled?: boolean;
  'aria-label': string;
  'aria-valuetext'?: string;
  onValueChange: (value: number) => void;
}) {
  const position = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  return (
    <span className="fr-slider">
      <input
        {...labels}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onValueChange(event.currentTarget.valueAsNumber)}
      />
      <span aria-hidden="true" className="fr-slider-track">
        <span style={{ width: position * 100 + '%' }} />
      </span>
    </span>
  );
}
