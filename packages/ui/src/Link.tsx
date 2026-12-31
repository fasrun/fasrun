import type { AnchorHTMLAttributes } from 'react';
import { ExternalLink } from './icons.js';
export interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  inverse?: boolean;
  external?: boolean;
}
export function Link({ external, inverse, target, rel, className = '', children, ...props }: LinkProps) {
  const blank = external || target === '_blank';
  return (
    <a
      {...props}
      target={blank ? '_blank' : target}
      rel={blank ? [rel, 'noopener noreferrer'].filter(Boolean).join(' ') : rel}
      className={'fr-link ' + className}
      data-inverse={inverse}
    >
      <span>{children}</span>
      {blank && <ExternalLink size="1em" aria-hidden />}
    </a>
  );
}
