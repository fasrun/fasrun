import { useId, type ReactNode } from 'react';
import { X } from './icons.js';
import { useFasrunLocale } from './locale.js';

export interface GuidanceProps {
  title: string;
  children: ReactNode;
  /** Edge facing the target. The parent positions the bubble. */
  arrow?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
  onClose: () => void;
  progress?: { current: number; total: number };
  primary?: { label: string; onClick: () => void; disabled?: boolean };
  secondary?: { label: string; onClick: () => void; disabled?: boolean };
}

export function Guidance({
  title,
  children,
  arrow = 'top',
  className,
  onClose,
  progress,
  primary,
  secondary,
}: GuidanceProps) {
  const id = useId();
  const locale = useFasrunLocale();
  const closeLabel = { 'zh-CN': '关闭引导', 'zh-TW': '關閉引導', en: 'Close guide' }[locale];
  return (
    <section
      className={['fr-guidance', className].filter(Boolean).join(' ')}
      data-arrow={arrow}
      role="dialog"
      aria-labelledby={id}
      aria-describedby={id + '-body'}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header>
        <strong id={id}>{title}</strong>
        <button type="button" aria-label={closeLabel} className="fr-guidance-close" onClick={onClose}>
          <X size={16} strokeWidth={3} aria-hidden="true" />
        </button>
      </header>
      <div id={id + '-body'}>{children}</div>
      {(progress || primary || secondary) && (
        <footer>
          {progress && (
            <span aria-live="polite">
              {progress.current}/{progress.total}
            </span>
          )}
          {secondary && (
            <button type="button" disabled={secondary.disabled} onClick={secondary.onClick}>
              {secondary.label}
            </button>
          )}
          {primary && (
            <button type="button" className="fr-guidance-primary" disabled={primary.disabled} onClick={primary.onClick}>
              {primary.label}
            </button>
          )}
        </footer>
      )}
    </section>
  );
}
