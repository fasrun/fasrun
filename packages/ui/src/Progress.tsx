import { useFasrunLocale } from './locale.js';

export interface ProgressProps {
  value: number;
  'aria-label': string;
  shape?: 'line' | 'circle';
  size?: 'default' | 'large';
  status?: 'pending' | 'active' | 'success' | 'failed';
  display?: 'none' | 'percent' | 'icon';
  color?: 'blue' | 'green';
  className?: string;
}

export function Progress({
  value,
  shape = 'line',
  size = 'default',
  status,
  display = 'none',
  color = 'blue',
  className,
  'aria-label': label,
}: ProgressProps) {
  const locale = useFasrunLocale();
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
      aria-label={label}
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
          <circle cx="50" cy="50" r="46" stroke="var(--rail)" />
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
        <span className="fr-meter-number">{percent}</span>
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
    </span>
  );
}
