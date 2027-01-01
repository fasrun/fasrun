import { useState, type ReactNode } from 'react';
import { Input } from './Input.js';
import { useFasrunLocale } from './locale.js';

export type SliderRange = readonly [number, number];
type SliderBase = {
  className?: string;
  style?: React.CSSProperties;
  dotsVisible?: boolean;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  showBounds?: boolean;
  ticks?: number;
  marks?: readonly { value: number; label: string }[];
  startIcon?: ReactNode;
  endIcon?: ReactNode;
  inputPosition?: 'left' | 'right';
  'aria-label': string;
  'aria-valuetext'?: string;
};
type Controlled = SliderBase &
  (
    | { range?: false; value: number; onValueChange: (value: number) => void }
    | { range: true; value: SliderRange; onValueChange: (value: SliderRange) => void }
  );

/** Native ranges preserve keyboard/touch interaction. Clip the two hit areas at their midpoint. */
export type SliderProps = SliderBase &
  (
    | {
        range?: false;
        value?: number;
        defaultValue?: number;
        onValueChange?: (value: number) => void;
        onChange?: (value: number) => void;
      }
    | {
        range: true;
        value?: SliderRange;
        defaultValue?: SliderRange;
        onValueChange?: (value: SliderRange) => void;
        onChange?: (value: SliderRange) => void;
      }
  );
export function Slider(props: SliderProps) {
  const min = props.min ?? 0;
  const [one, setOne] = useState(props.range ? min : (props.defaultValue ?? min)),
    [two, setTwo] = useState<SliderRange>(props.range ? (props.defaultValue ?? [min, min]) : [min, min]);
  return props.range ? (
    <SliderControl
      {...props}
      value={props.value ?? two}
      onValueChange={(v: SliderRange) => {
        setTwo(v);
        props.onValueChange?.(v);
        props.onChange?.(v);
      }}
    />
  ) : (
    <SliderControl
      {...props}
      value={props.value ?? one}
      onValueChange={(v) => {
        setOne(v);
        props.onValueChange?.(v);
        props.onChange?.(v);
      }}
    />
  );
}
function SliderControl(props: Controlled) {
  const { min = 0, max = 100, step = 1, showBounds, ticks, marks = [], startIcon, endIcon, inputPosition } = props;
  const locale = useFasrunLocale();
  const disabled = props.disabled || min >= max || step <= 0;
  const [editing, edit] = useState<{ index: number; text: string }>();
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const pct = (v: number) => (max > min ? (100 * (clamp(v) - min)) / (max - min) : 0);
  const values = props.range ? props.value : [props.value];
  const [start, end] = props.range ? [pct(props.value[0]), pct(props.value[1])] : [0, pct(props.value)];
  const labels = props.range
    ? { en: ['Minimum', 'Maximum'], 'zh-CN': ['最小值', '最大值'], 'zh-TW': ['最小值', '最大值'] }[locale].map(
        (s) => props['aria-label'] + ' ' + s,
      )
    : [props['aria-label']];
  const change = (i: number, v: number) => {
    if (disabled || !Number.isFinite(v)) return;
    const n = clamp(Number((min + Math.round((v - min) / step) * step).toPrecision(14)));
    if (!props.range) props.onValueChange(n);
    else if (i === 0) props.onValueChange([Math.min(n, props.value[1]), props.value[1]]);
    else props.onValueChange([props.value[0], Math.max(n, props.value[0])]);
  };
  const mid = (start + end) / 2;
  const inputs = inputPosition && (
    <span className="fr-slider-inputs">
      {values.map((v, i) => (
        <Input
          key={i}
          aria-label={labels[i]}
          type="number"
          min={i === 1 ? values[0] : min}
          max={props.range && i === 0 ? values[1] : max}
          value={editing?.index === i ? editing.text : v}
          step={step}
          disabled={disabled}
          onChange={(e) => {
            const text = e.currentTarget.value;
            edit({ index: i, text });
            if (text) change(i, Number(text));
          }}
          onBlur={() => edit(undefined)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
      ))}
    </span>
  );
  const intervals = Math.min(100, Math.max(0, Math.floor(ticks ?? 0)));
  const stops =
    intervals > 0
      ? Array.from({ length: intervals + 1 }, (_, i) => Number((min + ((max - min) * i) / intervals).toPrecision(12)))
      : showBounds
        ? [min, max]
        : [];
  return (
    <span
      className={['fr-slider', props.className].filter(Boolean).join(' ')}
      style={props.style}
      data-dots={props.dotsVisible}
      data-disabled={disabled || undefined}
    >
      {inputPosition === 'left' && inputs}
      {startIcon}
      <span className="fr-slider-control" data-labels={!!(stops.length || marks.length)}>
        <span className="fr-slider-track" aria-hidden="true">
          <span className="fr-slider-fill" style={{ left: start + '%', right: 100 - end + '%' }} />
          {stops.map((v) => (
            <span key={v} className="fr-slider-stop" data-tick={!!intervals} style={{ left: pct(v) + '%' }}>
              {v}
            </span>
          ))}
          {marks
            .filter((m) => m.value >= min && m.value <= max)
            .map((m) => (
              <span
                key={m.value}
                className="fr-slider-mark"
                data-active={pct(m.value) >= start && pct(m.value) <= end}
                style={{ left: pct(m.value) + '%' }}
              >
                {m.label}
              </span>
            ))}
        </span>
        {values.map((v, i) => (
          <input
            key={i}
            type="range"
            aria-label={labels[i]}
            aria-valuetext={props['aria-valuetext']}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            aria-valuemin={i === 1 ? values[0] : min}
            aria-valuemax={props.range && i === 0 ? values[1] : max}
            style={
              props.range ? { clipPath: i === 0 ? `inset(0 ${100 - mid}% 0 0)` : `inset(0 0 0 ${mid}%)` } : undefined
            }
            value={v}
            onChange={(e) => {
              edit(undefined);
              change(i, e.currentTarget.valueAsNumber);
            }}
          />
        ))}
      </span>
      {endIcon}
      {inputPosition === 'right' && inputs}
    </span>
  );
}
