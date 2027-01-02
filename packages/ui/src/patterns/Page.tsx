import type { ReactNode, CSSProperties } from 'react';
import { Button } from '../components.js';
import { Input } from '../Input.js';
import { Inline, Stack } from '../layout.js';
import { PageHeader, type PageHeaderProps } from '../Primitives.js';

import { createMessages, useFasrunLocale } from '../locale.js';
import { Tooltip, type TooltipProps } from '../Tooltip.js';
import { FASRUN_TONE_META, type FasrunTone } from '../variants.js';
const messages = createMessages({
  搜索: ['Search', '搜尋'],
  重置筛选: ['Reset filters', '重設篩選'],
  正在加载: ['Loading', '載入中'],
});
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
  searchPlaceholder,
  filters,
  actions,
  activeFilters,
  onClearFilters,
}: FilterBarProps) {
  const t = messages(useFasrunLocale());
  const placeholder = searchPlaceholder ?? t('搜索');
  return (
    <div className="fr-filterbar">
      <Inline wrap gap="2">
        {(onSearchChange || searchValue !== undefined) && (
          <Input
            type="search"
            aria-label={placeholder}
            placeholder={placeholder}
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
              {t('重置筛选')}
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
  tone: FasrunTone;
  tooltipProps?: Omit<TooltipProps, 'children'>;
  dot?: boolean;
  size?: 'sm' | 'md';
  children: ReactNode;
}
export function StatusBadge({ tone, dot, size = 'md', children, tooltipProps }: StatusBadgeProps) {
  const meta = FASRUN_TONE_META[tone];
  const badge = (
    <span
      className="fr-status-badge"
      style={
        { '--fr-status-bg': meta.bg, '--fr-status-text': meta.text, '--fr-status-icon': meta.base } as CSSProperties
      }
      data-tone={tone}
      data-size={size}
    >
      {dot && <i aria-hidden />}
      {children}
    </span>
  );
  return tooltipProps ? <Tooltip {...tooltipProps}>{badge}</Tooltip> : badge;
}
export interface PageSkeletonProps {
  variant: 'table' | 'cards' | 'detail' | 'form';
  rows?: number;
}
export function PageSkeleton({ variant, rows = 5 }: PageSkeletonProps) {
  return (
    <div
      role="status"
      aria-label={messages(useFasrunLocale())('正在加载')}
      className="fr-pattern-skeleton"
      data-layout={variant}
    >
      {Array.from({ length: Math.min(100, Math.max(1, rows)) }, (_, i) => (
        <div key={i}>
          <span className="fr-pulse-line" />
          {variant !== 'table' && <span className="fr-pulse-line" />}
        </div>
      ))}
    </div>
  );
}

export interface FormSectionProps {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}
function settingContent({ title, description, children }: FormSectionProps, section: boolean) {
  const Root = section ? 'section' : 'div';
  const Heading = section ? 'h2' : 'h3';
  return (
    <Root className={section ? 'fr-pattern-section' : 'fr-pattern-row'}>
      <div>
        <Heading>{title}</Heading>
        {description && <div className="fr-setting-description">{description}</div>}
      </div>
      <div className="fr-setting-fields">{children}</div>
    </Root>
  );
}
export function FormSection(props: FormSectionProps) {
  return settingContent(props, true);
}
export function SettingRow(props: FormSectionProps) {
  return settingContent(props, false);
}
