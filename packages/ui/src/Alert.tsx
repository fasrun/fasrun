import type { ReactNode, CSSProperties } from 'react';
import { FASRUN_TONE_META, type FasrunTone } from './variants.js';
export interface AlertProps {
  type?: 'info' | 'success' | 'warning' | 'error';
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
  const { icon: Icon, base, bg, border } = FASRUN_TONE_META[tone === 'info' ? 'primary' : tone];
  return (
    <div
      className={['fr-alert', className].filter(Boolean).join(' ')}
      style={{ '--fr-alert-icon': base, '--fr-alert-bg': bg, '--fr-alert-border': border, ...style } as CSSProperties}
      data-tone={tone}
      role={tone === 'danger' ? 'alert' : 'note'}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={2.5} />
      <div>{children}</div>
    </div>
  );
}
