import { useFasrunLocale } from './locale.js';

export interface ProgressProps {
  value?: number;
  /** Display a measured quantity in its original units instead of a percentage. */
  max?: number;
  'data-risk'?: string;
  'data-tone'?: string | undefined;
  percent?: number;
  showInfo?: boolean;
  type?: 'line' | 'circle';
  format?: (percent: number) => React.ReactNode;
  extra?: React.ReactNode | ((percent: number) => React.ReactNode);
  style?: React.CSSProperties;
  strokeColor?: string;
  progressPosition?: 'top' | 'right' | 'left';
  'aria-label'?: string;
  shape?: 'line' | 'circle';
  size?: 'default' | 'large';
  status?: 'pending' | 'active' | 'success' | 'failed' | 'normal' | 'exception';
  display?: 'none' | 'percent' | 'icon';
  color?: 'blue' | 'green';
  className?: string;
}

export function Progress({
  max,
  'data-risk': risk,
  'data-tone': tone,
  percent: amountProp,
  value = amountProp ?? 0,
  type,
  shape = type ?? 'line',
  format,
  extra,
  style,
  strokeColor,
  progressPosition,
  showInfo,
  size = 'default',
  status: inputStatus,
  display = (showInfo ?? amountProp !== undefined) ? 'percent' : 'none',
  color = 'blue',
  className,
  'aria-label': label,
}: ProgressProps) {
  const locale = useFasrunLocale();
  if (max !== undefined) {
    const limit = Number.isFinite(max) && max > 0 ? max : 1;
    return (
      <progress
        className={['fr-quantity', className].filter(Boolean).join(' ')}
        aria-label={label ?? (locale === 'en' ? 'Progress' : '进度')}
        max={limit}
        value={Number.isFinite(value) ? Math.min(limit, Math.max(0, value)) : 0}
        data-risk={risk}
        data-tone={tone}
        style={style}
      />
    );
  }
  const status = inputStatus === 'exception' ? 'failed' : inputStatus;
  const amount = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  const state = status ?? (amount === 100 ? 'success' : amount === 0 ? 'pending' : 'active');
  const pct = state === 'success' ? 100 : state === 'pending' ? 0 : amount;
  const ring = shape === 'circle';
  const success = state === 'success';
  const failed = state === 'failed';
  const percent = String(Number(pct.toFixed(2))) + '%';
  const description = { en: 'Failed', 'zh-CN': '失败', 'zh-TW': '失敗' }[locale];
  return (
    <span
      className={['fr-meter', className].filter(Boolean).join(' ')}
      role="progressbar"
      aria-label={label ?? (locale === 'en' ? 'Progress' : '进度')}
      data-custom-stroke={!!strokeColor || undefined}
      style={{ '--fr-progress-stroke': strokeColor, ...style } as React.CSSProperties}
      data-position={progressPosition}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={failed ? description + ' ' + percent : percent}
      data-size={size}
      data-shape={shape}
      data-status={state}
      data-color={color}
    >
      {ring ? (
        <svg aria-hidden="true" viewBox="0 0 100 100" fill="none" strokeWidth="7" className="fr-meter-ring">
          <circle cx="50" cy="50" r="46" stroke="var(--fr-quantity-rail)" />
          {pct > 0 && (
            <circle
              cx="50"
              cy="50"
              r="46"
              pathLength="100"
              stroke="currentColor"
              strokeDasharray="100"
              strokeDashoffset={100 - pct}
              strokeLinecap="round"
              transform="rotate(-90 50 50)"
            />
          )}
        </svg>
      ) : (
        <span className="fr-meter-rail">
          <span style={{ width: percent }} />
        </span>
      )}
      {display === 'percent' ? (
        <span className="fr-meter-number">{format ? format(pct) : percent}</span>
      ) : (
        (display === 'icon' || ring) &&
        (success || failed) && (
          <svg className="fr-meter-mark" viewBox="0 0 20 20" aria-hidden="true">
            {!ring && <circle cx="10" cy="10" r="10" fill="currentColor" />}
            <path
              d={success ? 'M4 10l4 4 8-9' : 'M10 2v10m0 2v3'}
              fill="none"
              stroke={ring ? 'currentColor' : 'var(--fasrun-color-text-inverse)'}
              strokeWidth="3"
            />
          </svg>
        )
      )}
      {typeof extra === 'function' ? extra(pct) : extra}
    </span>
  );
}
