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

export const workSectionStyles = `
 & details.step-card{display:block;padding:0;border-radius:10px}
 & .step-head{display:flex;align-items:center;list-style:none;cursor:pointer;padding:11px 16px;min-height:46px;gap:7px;justify-content:flex-start;flex-wrap:nowrap;border:0}
 & .step-head::-webkit-details-marker{display:none}
 & .step-head>svg{flex:none;color:var(--muted)}
 & .step-head:hover{background:var(--fasrun-bg-canvas);border-radius:10px}
 & .step-head:focus-visible{outline:2px solid var(--fasrun-color-accent);outline-offset:-2px;border-radius:10px}
 & details:not([open])>.step-head>svg{transform:rotate(-90deg)}
 & .wc-step-body{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;border-top:1px solid var(--line);padding:16px}
 & .wc-step-body>*{min-width:0}
 @media(max-width:720px){
    & .step-head{padding:10px}
    & .wc-step-body{padding:12px}
 }
`;
