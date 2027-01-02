import type { ReactNode, CSSProperties } from 'react';
import { Button, Drawer, type DrawerProps } from '../components.js';
import { Inline, Stack } from '../layout.js';
import { Empty } from '../Primitives.js';
import { Result } from '../Content.js';
import { createMessages, useFasrunLocale } from '../locale.js';
import { FASRUN_TONE_META, type FasrunTone } from '../variants.js';

export interface DetailDrawerProps extends DrawerProps {
  badges?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
}
export function DetailDrawer({
  title,
  subtitle,
  badges,
  actions,
  tabs,
  children,
  footer = null,
  extra,
  ...props
}: DetailDrawerProps) {
  return (
    <Drawer
      {...props}
      title={title}
      extra={actions ?? extra}
      footer={footer}
      heading={
        <Stack gap="1">
          <Inline gap="2" wrap>
            <strong className="fr-detail-title">{title}</strong>
            {badges}
          </Inline>
          {subtitle && <span className="fr-detail-subtitle">{subtitle}</span>}
        </Stack>
      }
    >
      {tabs && <div className="fr-detail-tabs">{tabs}</div>}
      {children}
    </Drawer>
  );
}
export interface SectionCardProps {
  testId?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
}
export function SectionCard({ testId, title, subtitle, actions, children, className }: SectionCardProps) {
  return (
    <section data-testid={testId} className={['fr-section-card', className].filter(Boolean).join(' ')}>
      {(title != null || subtitle != null || actions != null) && (
        <Inline wrap gap="2" justify="space-between">
          <Stack gap="1">
            {title != null && <h2>{title}</h2>}
            {subtitle && <div className="fr-detail-subtitle">{subtitle}</div>}
          </Stack>
          {actions}
        </Inline>
      )}
      {children}
    </section>
  );
}
export interface MetricCardProps {
  label: ReactNode;
  value: ReactNode;
  delta?: ReactNode;
  deltaTone?: FasrunTone;
  hint?: ReactNode;
  icon?: ReactNode;
  testId?: string;
  valueTestId?: string;
  onClick?: () => void;
  className?: string | undefined;
}
export function MetricCard({
  onClick,
  testId,
  label,
  value,
  delta,
  deltaTone = 'neutral',
  hint,
  icon,
  valueTestId,
  className,
}: MetricCardProps) {
  const classes = ['fr-metric-card', className].filter(Boolean).join(' ');
  const content = (
    <>
      <span className="fr-metric-label">
        {icon}
        <span>{label}</span>
      </span>
      <span className="fr-metric-figures">
        <strong className="fr-metric-value fasrun-tabular-nums" data-testid={valueTestId}>
          {value}
        </strong>
        {delta != null && (
          <span
            className="fr-metric-delta fasrun-tabular-nums"
            style={{ '--fr-metric-delta': FASRUN_TONE_META[deltaTone].text } as CSSProperties}
          >
            {delta}
          </span>
        )}
      </span>
      {hint != null && <span className="fr-detail-subtitle">{hint}</span>}
    </>
  );
  return onClick ? (
    <Button embedded variant="rimless" data-testid={testId} className={classes} onClick={onClick}>
      {content}
    </Button>
  ) : (
    <div className={classes} data-testid={testId}>
      {content}
    </div>
  );
}
export interface StatStripProps {
  children: ReactNode;
  className?: string | undefined;
  'aria-label'?: string;
}
export function StatStrip({ children, className, 'aria-label': label }: StatStripProps) {
  const Root = label ? 'section' : 'div';
  return (
    <Root aria-label={label} className={['fr-stat-strip', className].filter(Boolean).join(' ')}>
      {children}
    </Root>
  );
}
const messages = createMessages({
  暂无数据: ['No data', '暫無資料'],
  加载失败: ['Failed to load', '載入失敗'],
  无权访问: ['Access denied', '無權存取'],
});
export interface StateViewProps {
  variant: 'empty' | 'error' | 'forbidden';
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}
export function StateView({ variant, title, description, action, compact = false }: StateViewProps) {
  const t = messages(useFasrunLocale());
  if (variant === 'empty')
    return <Empty title={title ?? t('暂无数据')} description={description} action={action} compact={compact} />;
  return (
    <Result
      className={compact ? 'fr-state-compact' : ''}
      status={variant === 'error' ? 'error' : 'warning'}
      title={title ?? t(variant === 'error' ? '加载失败' : '无权访问')}
      subTitle={description}
      extra={action}
    />
  );
}
