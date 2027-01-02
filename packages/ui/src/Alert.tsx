import { X } from 'lucide-react';
import { Button } from './components.js';
import { createMessages, useFasrunLocale } from './locale.js';
import { createElement, useState, type ComponentPropsWithRef, type ReactNode, type CSSProperties } from 'react';
import { FASRUN_TONE_META, type FasrunTone } from './variants.js';
const messages = createMessages({ 关闭: ['Close', '關閉'] });
export interface AlertProps extends Omit<ComponentPropsWithRef<'div'>, 'title'> {
  title?: ReactNode;
  action?: ReactNode;
  closable?: boolean;
  onClose?: () => void;
  density?: 'default' | 'compact';
  type?: 'info' | 'success' | 'warning' | 'error';
  style?: CSSProperties;
  tone?: FasrunTone;
  children?: ReactNode;
  className?: string;
}

export function Alert({
  type = 'info',
  style,
  tone = type === 'error' ? 'danger' : type,
  children,
  className,
  title,
  action,
  closable,
  onClose,
  density = 'default',
  role,
  ...rest
}: AlertProps) {
  const [closed, setClosed] = useState(false);
  const msg = messages(useFasrunLocale());
  if (closed) return null;
  const { icon: Icon, base, bg, border } = FASRUN_TONE_META[tone === 'info' ? 'primary' : tone];
  return (
    <div
      {...rest}
      data-density={density}
      className={['fr-alert', className].filter(Boolean).join(' ')}
      style={{ '--fr-alert-icon': base, '--fr-alert-bg': bg, '--fr-alert-border': border, ...style } as CSSProperties}
      data-tone={tone}
      role={role ?? (tone === 'danger' ? 'alert' : 'note')}
    >
      <Icon aria-hidden="true" size={16} strokeWidth={2.5} />
      <div>
        {title != null && <div className="fr-alert-title">{title}</div>}
        {children}
      </div>
      {action != null && <div className="fr-alert-action">{action}</div>}
      {closable && (
        <Button
          type="button"
          variant="rimless"
          aria-label={msg('关闭')}
          onClick={() => {
            setClosed(true);
            onClose?.();
          }}
        >
          <X size={14} />
        </Button>
      )}
    </div>
  );
}

export type FormErrorProps = React.HTMLAttributes<HTMLElement> & {
  as?: 'p' | 'span' | 'small' | 'div' | 'section' | 'aside';
  ref?: React.Ref<HTMLElement>;
};
export function FormError({ as = 'span', className, ...rest }: FormErrorProps) {
  return createElement(as, {
    ...rest,
    role: 'alert',
    className: ['fr-form-error', className].filter(Boolean).join(' '),
  });
}
