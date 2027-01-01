import type { ReactNode, CSSProperties } from 'react';
export interface DividerProps {
  children?: ReactNode;
  type?: 'vertical' | 'horizontal';
  orientation?: 'left' | 'center' | 'right';
  dashed?: boolean;
  plain?: boolean;
  bordered?: boolean;
  style?: CSSProperties;
  className?: string;
}
export function Divider({
  type = 'horizontal',
  orientation = 'center',
  dashed,
  children,
  plain,
  bordered,
  style,
  className,
}: DividerProps) {
  return (
    <span
      role="separator"
      aria-orientation={type}
      className={['fr-divider', className].filter(Boolean).join(' ')}
      data-dashed={dashed || undefined}
      data-orientation={orientation}
      data-plain={plain || undefined}
      data-bordered={bordered || undefined}
      style={style}
    >
      {type === 'horizontal' && children != null && <span>{children}</span>}
    </span>
  );
}
