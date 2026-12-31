import type { ReactNode } from 'react';
import { AlertTriangle, CircleAlert, Info } from './icons.js';

const icons = { info: Info, warning: AlertTriangle, danger: CircleAlert };
export interface AlertProps {
  tone?: keyof typeof icons;
  children: ReactNode;
  className?: string;
}

export function Alert({ tone = 'info', children, className }: AlertProps) {
  const Icon = icons[tone];
  return (
    <div
      className={['fr-alert', className].filter(Boolean).join(' ')}
      data-tone={tone}
      role={tone === 'danger' ? 'alert' : 'note'}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={2.5} />
      <div>{children}</div>
    </div>
  );
}
