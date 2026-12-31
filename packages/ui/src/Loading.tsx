import { useId } from 'react';

export type LoadingProps = {
  readonly label?: string;
  readonly className?: string;
} & (
  | { readonly direction?: 'horizontal'; readonly size?: 16 | 32 }
  | { readonly direction: 'vertical'; readonly size?: 16 | 32 | 48 }
);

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

export function Loading({ size = 16, direction = 'horizontal', label = 'Loading', className }: LoadingProps) {
  return (
    <span
      role="status"
      className={['fr-loading', className].filter(Boolean).join(' ')}
      data-direction={direction}
      data-size={size}
    >
      <LoadingIndicator size={size} />
      {label}
    </span>
  );
}
