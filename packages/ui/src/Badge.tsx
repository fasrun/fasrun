export interface BadgeProps {
  count: number;
  color?: 'red' | 'blue' | 'gray';
  size?: 'default' | 'large';
  max?: number;
  selected?: boolean;
  className?: string;
  testId?: string;
}

export function Badge({
  count,
  color = 'red',
  size = 'default',
  max = color === 'gray' ? 9999 : 99,
  selected = false,
  className,
  testId,
}: BadgeProps) {
  const overflow = count > max;
  return (
    <span
      className={['fr-badge', className].filter(Boolean).join(' ')}
      data-testid={testId}
      data-color={color}
      data-size={size}
      data-selected={selected}
      data-empty={count === 0}
      title={overflow ? String(count) : undefined}
    >
      {overflow ? String(max) + '+' : count}
    </span>
  );
}
