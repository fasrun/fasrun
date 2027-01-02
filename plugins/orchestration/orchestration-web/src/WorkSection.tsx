import type { ReactNode } from 'react';
import { ChevronDown } from '@fasrun/ui';

export function WorkSection({
  id,
  className,
  status,
  open = true,
  heading,
  children,
}: {
  id?: string;
  className?: string;
  status?: string;
  open?: boolean;
  heading: ReactNode;
  children: ReactNode;
}) {
  return (
    <details open={open} id={id} className={className ? 'step-card ' + className : 'step-card'} data-state={status}>
      <summary className="step-head">
        {heading}
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="wc-step-body">{children}</div>
    </details>
  );
}
