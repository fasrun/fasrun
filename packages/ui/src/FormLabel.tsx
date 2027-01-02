import { useFloatingPanel } from './useFloatingPanel.js';
import { useId, useState, type ReactNode } from 'react';
import { CircleHelp } from './icons.js';
import { useFasrunLocale } from './locale.js';

export interface FormLabelProps {
  children: ReactNode;
  /** Use htmlFor with a single control, or id as the aria-labelledby target of a group. */
  htmlFor?: string;
  id?: string;
  required?: boolean;
  optional?: boolean | string;
  help?: string;
}

export function FormLabel({ children, htmlFor, id, required, optional, help }: FormLabelProps) {
  const locale = useFasrunLocale();
  const tip = useId();
  const [open, setOpen] = useState(false);
  const { anchor, panel } = useFloatingPanel(open && !!help, 'top');
  const Label = htmlFor ? 'label' : 'span';
  const suffix =
    typeof optional === 'string' ? optional : { 'zh-CN': '（选填）', 'zh-TW': '（選填）', en: '(optional)' }[locale];
  return (
    <span className="fr-form-label">
      <Label id={id} htmlFor={htmlFor} className="fr-form-caption">
        {children}
        {required && (
          <span className="fr-form-star" aria-hidden="true">
            *
          </span>
        )}
        {optional && <span className="fr-form-optional">{suffix}</span>}
      </Label>
      {help && (
        <span
          ref={anchor}
          className="fr-form-help"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          <button
            type="button"
            aria-label={{ 'zh-CN': '查看说明', 'zh-TW': '檢視說明', en: 'Help' }[locale]}
            aria-describedby={tip}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onClick={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && open) {
                e.stopPropagation();
                e.preventDefault();
                setOpen(false);
              }
            }}
          >
            <CircleHelp size={16} aria-hidden="true" />
          </button>
          {open && (
            <span id={tip} ref={panel} popover="manual" role="tooltip">
              {help}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
