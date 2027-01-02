import type { ReactNode, CSSProperties } from 'react';
import { FASRUN_TONE_META, type FasrunTone } from './variants.js';
export interface AlertProps {
  type?: 'info' | 'warning' | 'error';
  style?: CSSProperties;
  tone?: FasrunTone;
  children: ReactNode;
  className?: string;
}

export function Alert({
  type = 'info',
  style,
  tone = type === 'error' ? 'danger' : type,
  children,
  className,
}: AlertProps) {
  const { icon: Icon, base } = FASRUN_TONE_META[tone];
  return (
    <div
      className={['fr-alert', className].filter(Boolean).join(' ')}
      style={{ '--stripe': base, ...style } as CSSProperties}
      data-tone={tone}
      role={tone === 'danger' ? 'alert' : 'note'}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={2.5} />
      <div>{children}</div>
    </div>
  );
}
