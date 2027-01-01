import type { ReactNode, CSSProperties } from 'react';
import { AlertTriangle, CircleAlert, Info } from './icons.js';

const icons = { info: Info, warning: AlertTriangle, danger: CircleAlert };
export interface AlertProps {
  type?: 'info' | 'warning' | 'error';
  style?: CSSProperties;
  tone?: keyof typeof icons;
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
  const Icon = icons[tone];
  return (
    <div
      className={['fr-alert', className].filter(Boolean).join(' ')}
      style={style}
      data-tone={tone}
      role={tone === 'danger' ? 'alert' : 'note'}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={2.5} />
      <div>{children}</div>
    </div>
  );
}
