import { useEffect, useState, useId, type CSSProperties, type ReactNode } from 'react';
export interface LoadingProps {
  label?: string;
  tip?: ReactNode;
  direction?: 'horizontal' | 'vertical';
  layout?: 'horizontal' | 'vertical';
  size?: 16 | 32 | 48 | 'default' | 'middle' | 'large';
  delay?: number;
  loading?: boolean;
  inverse?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}
/** Decorative indicator for controls that already expose their busy state. */
export function LoadingIndicator({ size = 16 }: { size?: 16 | 32 | 48 }) {
  const gradient = useId();
  const width = size === 16 ? 2 : 4;
  const radius = (size - width) / 2;
  const center = size / 2;
  return (
    <svg
      aria-hidden="true"
      className="fr-execution-spinner fr-loading-indicator"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="50%" x2="0" y2="100%">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`M ${center + radius} ${center} a ${radius} ${radius} 0 1 0 ${-radius} ${radius}`}
        stroke={`url(#${gradient})`}
        strokeWidth={width}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Loading({
  size = 'default',
  layout,
  direction = layout ?? 'horizontal',
  label = 'Loading',
  tip = label,
  className,
  delay = 0,
  loading = true,
  inverse,
  style,
  children,
}: LoadingProps) {
  const [ready, set] = useState(loading && delay <= 0);
  useEffect(() => {
    if (!loading || delay <= 0) {
      set(loading);
      return;
    }
    set(false);
    const t = setTimeout(() => set(true), delay);
    return () => clearTimeout(t);
  }, [delay, loading]);
  const px = typeof size === 'number' ? size : size === 'large' ? 48 : size === 'middle' ? 32 : 16;
  const visible = loading && (delay <= 0 || ready);
  const indicator = visible ? (
    <span
      role="status"
      className={['fr-loading', className].filter(Boolean).join(' ')}
      data-inverse={inverse || undefined}
      style={style}
      data-direction={direction}
      data-size={px}
    >
      <LoadingIndicator size={px} />
      {tip}
    </span>
  ) : null;
  return children == null ? (
    indicator
  ) : (
    <div className="fr-loading-wrap" aria-busy={visible}>
      <div inert={visible}>{children}</div>
      {indicator}
    </div>
  );
}
