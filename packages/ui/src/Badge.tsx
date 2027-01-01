import type { CSSProperties, ReactNode } from 'react';
import type { TagColor } from './Tag.js';
export type Palette = TagColor | 'fuchsia';
export const swatch = (color: Palette) =>
  color === 'fuchsia'
    ? 'color-mix(in srgb,var(--fasrun-palette-magenta),var(--fasrun-palette-purple))'
    : 'var(--fasrun-palette-' + color + ')';
export interface BadgeProps {
  count?: number;
  color?: Palette;
  size?: 'small' | 'default' | 'large';
  max?: number;
  selected?: boolean;
  className?: string;
  testId?: string;
  style?: CSSProperties;
  dot?: boolean;
  offset?: readonly [number, number];
  overflowCount?: number;
  showZero?: boolean;
  children?: ReactNode;
}
function Counter({
  children,
  count,
  color = 'red',
  size = 'default',
  overflowCount,
  max = overflowCount ?? (color === 'gray' && !children ? 9999 : 99),
  selected = false,
  className,
  testId,
  style,
  dot,
  offset,
  showZero = children == null,
}: BadgeProps) {
  const overflow = count != null && count > max;
  const badge =
    dot || (count != null && (count !== 0 || showZero)) ? (
      <span
        className={['fr-badge', className].filter(Boolean).join(' ')}
        data-testid={testId}
        data-color={color}
        data-size={size}
        data-selected={selected}
        data-empty={count === 0}
        data-dot={dot || undefined}
        title={overflow ? String(count) : undefined}
        style={{
          backgroundColor: ['red', 'gray', 'blue'].includes(color) ? undefined : swatch(color),
          ...(offset ? { marginLeft: offset[0], marginTop: offset[1] } : {}),
          ...style,
        }}
      >
        {dot ? null : overflow ? max + '+' : count}
      </span>
    ) : null;
  return children == null ? (
    badge
  ) : (
    <span className="fr-badge-wrap">
      {children}
      {badge}
    </span>
  );
}
export type BadgeRibbonProps = Pick<BadgeProps, 'children' | 'style' | 'className' | 'overflowCount' | 'color'> & {
  count: number;
};
function Ribbon({ children, color = 'blue', count, overflowCount = 99, className, style }: BadgeRibbonProps) {
  return (
    <div className="fr-ribbon">
      {children}
      <span className={className} title={String(count)} style={{ background: swatch(color), ...style }}>
        {count > overflowCount ? overflowCount + '+' : count}
      </span>
    </div>
  );
}
export const Badge = Object.assign(Counter, { Ribbon });
