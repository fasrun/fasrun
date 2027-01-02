import type { ReactNode } from 'react';
import { Button } from '../components.js';
import { Input } from '../Input.js';
import { Inline, Stack } from '../layout.js';
import { PageHeader, type PageHeaderProps } from '../Primitives.js';

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: ReactNode;
  actions?: ReactNode;
  activeFilters?: readonly (string | { key: string; label: ReactNode; onRemove?: () => void })[];
  onClearFilters?: () => void;
}
export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = '搜索',
  filters,
  actions,
  activeFilters,
  onClearFilters,
}: FilterBarProps) {
  return (
    <div className="fr-filterbar">
      <Inline wrap gap="2">
        {(onSearchChange || searchValue !== undefined) && (
          <Input
            type="search"
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={searchValue ?? ''}
            onChange={(e) => onSearchChange?.(e.currentTarget.value)}
          />
        )}
        {filters}
        {actions && <div className="fr-filterbar-actions">{actions}</div>}
      </Inline>
      {!!activeFilters?.length && (
        <Inline wrap gap="1">
          {activeFilters.map((f) =>
            typeof f === 'string' ? (
              <StatusBadge key={f} tone="info">
                {f}
              </StatusBadge>
            ) : f.onRemove ? (
              <Button key={f.key} variant="subtle" onClick={f.onRemove}>
                {f.label} ×
              </Button>
            ) : (
              <StatusBadge key={f.key} tone="info">
                {f.label}
              </StatusBadge>
            ),
          )}
          {onClearFilters && (
            <Button variant="link" onClick={onClearFilters}>
              重置筛选
            </Button>
          )}
        </Inline>
      )}
    </div>
  );
}
export interface PageShellProps extends PageHeaderProps {
  tabs?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}
export function PageShell({ tabs, toolbar, children, ...header }: PageShellProps) {
  return (
    <section className="fr-pattern-page">
      <Stack gap="4">
        <PageHeader {...header} />
        {tabs}
        {toolbar}
        {children}
      </Stack>
    </section>
  );
}
export interface StatusBadgeProps {
  tone: 'neutral' | 'info' | 'primary' | 'success' | 'warning' | 'danger' | 'discovery';
  dot?: boolean;
  size?: 'sm' | 'md';
  children: ReactNode;
}
export function StatusBadge({ tone, dot, size = 'md', children }: StatusBadgeProps) {
  return (
    <span className="fr-status-badge" data-tone={tone} data-size={size}>
      {dot && <i aria-hidden />}
      {children}
    </span>
  );
}
export interface PageSkeletonProps {
  variant: 'table' | 'cards' | 'detail' | 'form';
  rows?: number;
}
export function PageSkeleton({ variant, rows = 5 }: PageSkeletonProps) {
  return (
    <div role="status" aria-label="正在加载" className="fr-pattern-skeleton" data-layout={variant}>
      {Array.from({ length: Math.min(100, Math.max(1, rows)) }, (_, i) => (
        <div key={i}>
          <span className="fr-pulse-line" />
          {variant !== 'table' && <span className="fr-pulse-line" />}
        </div>
      ))}
    </div>
  );
}
