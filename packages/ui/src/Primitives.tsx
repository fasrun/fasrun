import { Children, isValidElement, type CSSProperties, useState, type ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { Button } from './components.js';
import { useFasrunConfig } from './ConfigProvider.js';
import { createMessages, useFasrunLocale } from './locale.js';

const messages = createMessages({
  暂无数据: ['No data', '暫無資料'],
  复制: ['Copy', '複製'],
  已复制: ['Copied', '已複製'],
  复制失败: ['Copy failed', '複製失敗'],
});

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: ReactNode;
  meta?: ReactNode;
  tabs?: ReactNode;
  layout?: 'default' | 'list' | 'toolbar';
  children?: ReactNode;
  srOnlyTitle?: boolean;
  density?: 'default' | 'compact';
  level?: 1 | 2 | 3;
  className?: string;
}

function PageTitle({ level = 1, className, ...rest }: React.ComponentPropsWithRef<'h1'> & { level?: 1 | 2 | 3 }) {
  const Heading = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
  return <Heading {...rest} className={['fr-page-heading', className].filter(Boolean).join(' ')} />;
}
export function PageHeader({
  title,
  subtitle,
  badge,
  actions,
  breadcrumb,
  meta,
  tabs,
  srOnlyTitle,
  density = 'default',
  level = 1,
  className,
  layout = 'default',
  children,
}: PageHeaderProps) {
  if (layout === 'list' || layout === 'toolbar') {
    const list = layout === 'list';
    return (
      <header
        className={[list ? 'fr-list-head' : 'fr-page-toolbar', className].filter(Boolean).join(' ')}
        data-density={density}
      >
        {title != null && <div className={list ? 'fr-list-caption fr-page-title' : 'fr-page-hidden'}>{title}</div>}
        {list ? (
          <div className="fr-list-top">
            {tabs}
            <div className="fr-page-actions fr-list-tools page-header-right">{actions}</div>
          </div>
        ) : (
          <>
            {tabs}
            {actions}
          </>
        )}
        {children}
      </header>
    );
  }
  return (
    <header className={['fr-page-header', className].filter(Boolean).join(' ')} data-density={density}>
      {breadcrumb && <div className="fr-page-crumb">{breadcrumb}</div>}
      <div className="fr-page-intro">
        <div className="fr-page-title">
          <PageTitle level={level} className={srOnlyTitle ? 'fr-page-hidden' : ''}>
            {title}
          </PageTitle>
          {badge}
        </div>
        {subtitle && <div className="fr-page-subtitle">{subtitle}</div>}
        {meta && <div className="fr-page-meta">{meta}</div>}
      </div>
      {actions && <div className="fr-page-actions">{actions}</div>}
      {tabs && <div className="fr-page-tabs">{tabs}</div>}
      {children}
    </header>
  );
}
PageHeader.Title = PageTitle;

export interface EmptyProps {
  titleLevel?: 1 | 2 | 3 | 4 | 5;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  context?: string;
}
export function Empty({
  children,
  className,
  style,
  titleLevel = 3,
  title,
  description,
  action,
  icon,
  compact,
  context,
}: EmptyProps) {
  const { renderEmpty, locale, density, icons } = useFasrunConfig();
  return (
    <div
      className={['fr-empty', className].filter(Boolean).join(' ')}
      style={style}
      data-compact={compact ?? density === 'compact'}
    >
      {(icon ?? icons.empty) && <span aria-hidden="true">{icon ?? icons.empty}</span>}
      <div role={title ? 'heading' : undefined} aria-level={title ? titleLevel : undefined} className="fr-empty-title">
        {title ?? renderEmpty?.(context) ?? (description == null ? messages(locale)('暂无数据') : null)}
      </div>
      {children}
      {description && <div>{description}</div>}
      {action}
    </div>
  );
}

export interface DescriptionsProps {
  title?: ReactNode;
  children?: ReactNode;
  column?: number;
  className?: string;
  style?: CSSProperties;
  extra?: ReactNode;
  columns?: number;
  bordered?: boolean;
  items?: readonly { label: ReactNode; value: ReactNode; span?: number; copyable?: boolean | string }[];
}
function CopyValue({ value }: { value: string }) {
  const msg = messages(useFasrunLocale());
  const [result, setResult] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult('已复制');
    } catch {
      setResult('复制失败');
    }
  }
  return (
    <>
      <Button iconOnly size="xs" variant="rimless" aria-label={msg('复制')} onClick={() => void copy()}>
        <Copy size={14} aria-hidden="true" />
      </Button>
      <span role="status">{msg(result)}</span>
    </>
  );
}
export interface DescriptionsItemProps {
  label: ReactNode;
  children?: ReactNode;
  span?: number;
  copyable?: boolean | string;
}
function DescriptionItem({ children }: DescriptionsItemProps) {
  return <>{children}</>;
}
function DescriptionList({
  column,
  columns = column ?? 2,
  bordered,
  title,
  extra,
  children,
  className,
  style,
  items,
}: DescriptionsProps) {
  const rows =
    items ??
    Children.toArray(children).flatMap((child) =>
      isValidElement<DescriptionsItemProps>(child) ? [{ ...child.props, value: child.props.children }] : [],
    );
  const count = Number.isInteger(columns) && columns > 0 ? columns : 2;
  return (
    <div className={['fr-description-wrap', className].filter(Boolean).join(' ')} style={style}>
      {(title || extra) && (
        <div className="fr-section-title">
          <strong>{title}</strong>
          {extra}
        </div>
      )}
      <dl
        className="fr-descriptions"
        data-bordered={bordered}
        style={{ gridTemplateColumns: 'repeat(' + count + ',minmax(0,1fr))' }}
      >
        {rows.map(({ label, value, span = 1, copyable }, i) => {
          const copy =
            typeof copyable === 'string'
              ? copyable
              : copyable && (typeof value === 'string' || typeof value === 'number')
                ? String(value)
                : undefined;
          return (
            <div
              key={i}
              style={{
                gridColumn:
                  'var(--fr-description-column, span ' +
                  (Number.isInteger(span) ? Math.min(count, Math.max(1, span)) : 1) +
                  ')',
              }}
            >
              <dt>{label}</dt>
              <dd>
                {value}
                {copy !== undefined && <CopyValue key={copy} value={copy} />}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export const Descriptions = Object.assign(DescriptionList, { Item: DescriptionItem });
