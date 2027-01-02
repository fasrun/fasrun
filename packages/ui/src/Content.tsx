import {
  Children,
  Fragment,
  isValidElement,
  type CSSProperties,
  type ReactNode,
  type Key,
  type ComponentProps,
} from 'react';
import { List as ListIcon, CheckCircle2, TriangleAlert, CircleX, Info } from 'lucide-react';
import { Link, type LinkProps } from './Link.js';
import { Dialog } from './components.js';
import { Empty } from './Primitives.js';
import { useFasrunLocale } from './locale.js';
import { LoadingIndicator } from './Loading.js';
import { swatch, type Palette } from './Badge.js';
type Base = { children?: ReactNode; className?: string; style?: CSSProperties };
export interface SpaceProps extends Base {
  size?: 'xs' | 's' | 'm' | 'l' | 'xl';
  align?: 'center' | 'start' | 'end' | 'baseline';
  direction?: 'horizontal' | 'vertical';
  split?: ReactNode;
  wrap?: boolean;
}
function Spacing({ size = 'xs', align = 'center', direction, split, wrap, children, className, style }: SpaceProps) {
  return (
    <span
      className={['fr-space', className].filter(Boolean).join(' ')}
      style={{
        display: 'inline-flex',
        alignItems: align,
        flexDirection: direction === 'vertical' ? 'column' : 'row',
        flexWrap: direction !== 'vertical' && wrap ? 'wrap' : 'nowrap',
        gap: 'var(--fasrun-space-' + { xs: 1, s: 2, m: 3, l: 4, xl: 6 }[size] + ')',
        ...style,
      }}
    >
      {Children.toArray(children).map((c, i) => (
        <Fragment key={isValidElement(c) ? c.key : i}>
          {i > 0 && split}
          {c}
        </Fragment>
      ))}
    </span>
  );
}
export const Space = Object.assign(Spacing, {
  Compact: ({ children, className, style }: Base) => (
    <span className={['fr-compact', className].filter(Boolean).join(' ')} style={style}>
      {children}
    </span>
  ),
});
export interface SkeletonProps extends Base {
  loading?: boolean;
  size?: 'default' | 'middle' | 'large';
  avatar?: boolean | { size?: number; shape?: 'square' | 'circle' };
  title?: boolean | { width?: CSSProperties['width'] };
}
export function Skeleton({
  loading = true,
  children,
  size = 'default',
  avatar,
  title = true,
  className,
  style,
}: SkeletonProps) {
  const en = useFasrunLocale() === 'en';
  if (!loading) return children;
  return (
    <div
      className={['fr-skeleton', className].filter(Boolean).join(' ')}
      style={style}
      role="status"
      aria-label={en ? 'Loading' : '加载中'}
      data-size={size}
    >
      {avatar && (
        <i
          data-shape={typeof avatar === 'object' ? avatar.shape : undefined}
          style={typeof avatar === 'object' ? { width: avatar.size } : undefined}
        />
      )}
      {title && <span style={typeof title === 'object' ? { width: title.width } : undefined} />}
    </div>
  );
}
const symbols = { success: CheckCircle2, info: Info, error: CircleX, warning: TriangleAlert };
export interface ResultProps extends Base {
  status?: keyof typeof symbols | 'loading';
  title?: ReactNode;
  subTitle?: ReactNode;
  extra?: ReactNode;
  icon?: ReactNode;
}
function ResultView({ title, subTitle, extra, icon, children, status = 'success', className, style }: ResultProps) {
  const Icon = status === 'loading' ? null : symbols[status];
  return (
    <div
      className={['fr-result', className].filter(Boolean).join(' ')}
      data-tone={status}
      style={style}
      role={status === 'error' ? 'alert' : 'status'}
    >
      {icon ?? (Icon ? <Icon size={42} aria-hidden="true" /> : <LoadingIndicator size={48} />)}
      {title && <strong>{title}</strong>}
      {subTitle && <span>{subTitle}</span>}
      {children}
      {extra}
    </div>
  );
}
export const Result = Object.assign(ResultView, {
  Modal: ({
    modalTitle,
    open,
    onClose,
    ...props
  }: ResultProps & { modalTitle: string; open: boolean; onClose: () => void }) =>
    open ? (
      <Dialog title={modalTitle} onClose={onClose}>
        <ResultView {...props} />
      </Dialog>
    ) : null,
});
export interface PercentProps extends Base {
  dataSource: readonly { key: Key; name: string; count: number; color: Palette }[];
  height?: CSSProperties['height'];
  emptyText?: string;
  emptyColor?: Palette;
  effect?: 'fade' | 'zoom';
  tooltip?: boolean;
}
export function Percent({
  dataSource,
  height = 8,
  emptyText = '暂无数据',
  effect = 'fade',
  emptyColor = 'gray',
  tooltip = true,
  className,
  style,
}: PercentProps) {
  const parts = dataSource.filter((d) => Number.isFinite(d.count) && d.count > 0),
    total = parts.reduce((n, d) => n + d.count, 0);
  return (
    <span
      role="group"
      aria-label={total ? parts.map((d) => d.name + ' ' + d.count).join(' · ') : emptyText}
      className={['fr-percent', className].filter(Boolean).join(' ')}
      data-effect={effect}
      title={!total ? emptyText : undefined}
      style={{ height, '--fr-segments-empty-fill': total ? undefined : swatch(emptyColor), ...style } as CSSProperties}
    >
      {parts.map((d) => {
        const label = d.name + ' ' + d.count + ' (' + Number(((100 * d.count) / total).toFixed(2)) + '%)';
        return (
          <span
            key={d.key}
            role="img"
            aria-label={label}
            title={tooltip ? label : undefined}
            style={{ flex: d.count, '--fr-segments-part-fill': swatch(d.color) } as CSSProperties}
          />
        );
      })}
    </span>
  );
}
export interface TimelineItemProps extends Base {
  color?: Palette;
  label?: ReactNode;
  dot?: ReactNode;
}
function EventItem({ color = 'blue', label, children, dot, className, style }: TimelineItemProps) {
  return (
    <li className={className} style={style}>
      <span className="fr-timeline-dot" style={{ '--fr-timeline-dot-ink': swatch(color) } as CSSProperties}>
        {dot ?? <i />}
      </span>
      <div>
        {label && <small>{label}</small>}
        {children}
      </div>
    </li>
  );
}
export const Timeline = Object.assign(
  ({
    items,
    children,
    style,
    className,
    reverse,
  }: Base & { items?: readonly TimelineItemProps[]; reverse?: boolean }) => {
    const events = items?.map((item, i) => <EventItem key={i} {...item} />) ?? Children.toArray(children);
    return (
      <ol className={['fr-timeline', className].filter(Boolean).join(' ')} style={style}>
        {reverse ? events.reverse() : events}
      </ol>
    );
  },
  { Item: EventItem },
);
export interface ListProps<T> extends Base {
  dataSource?: readonly T[];
  rowKey?: keyof T | ((item: T) => Key);
  renderItem?: (item: T, index: number) => ReactNode;
  loading?: boolean;
  loaderCount?: number;
  loader?: ReactNode;
  split?: boolean;
  bordered?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  locale?: { emptyText?: ReactNode };
  scroll?: { y?: number };
  onScroll?: ComponentProps<'div'>['onScroll'];
}
function Rows<T>({
  children,
  className,
  style,
  dataSource,
  rowKey,
  renderItem,
  loading,
  loaderCount = 3,
  loader,
  split = true,
  bordered,
  header,
  footer,
  locale,
  scroll,
  onScroll,
}: ListProps<T>) {
  const rows = loading
    ? Array.from({ length: loaderCount }, (_, i) => <Skeleton key={i} avatar />)
    : (dataSource?.map((v, i) => (
        <Fragment key={typeof rowKey === 'function' ? rowKey(v) : rowKey ? String(v[rowKey]) : i}>
          {renderItem ? renderItem(v, i) : String(v)}
        </Fragment>
      )) ?? Children.toArray(children));
  return (
    <div
      className={['fr-list', className].filter(Boolean).join(' ')}
      data-split={split}
      data-bordered={bordered}
      style={style}
    >
      {header}
      <div onScroll={onScroll} style={scroll ? { maxHeight: scroll.y, overflow: 'auto' } : undefined}>
        {loading && loader ? (
          loader
        ) : rows.length ? (
          <ul>
            {rows.map((row, i) => (
              <li key={isValidElement(row) ? (row.key ?? i) : i}>{row}</li>
            ))}
          </ul>
        ) : (
          (locale?.emptyText ?? <Empty compact />)
        )}
      </div>
      {footer}
    </div>
  );
}
// Older pages use the Lucide List icon through the same public export.
function ListView<T>(props: ListProps<T> | (ComponentProps<typeof ListIcon> & { size: number | string })) {
  return 'size' in props ? <ListIcon {...props} /> : <Rows {...props} />;
}
export const List = Object.assign(ListView, {
  Item: ({ children, actions, extra, ...props }: Base & { actions?: ReactNode; extra?: ReactNode }) => (
    <div {...props}>
      {children}
      {extra}
      {actions}
    </div>
  ),
});
type TextProps = Base & { ellipsis?: boolean; strong?: boolean; type?: 'secondary' | 'danger' | 'success' | 'warning' };
function Text({ children, ellipsis, strong, type, style, className }: TextProps) {
  return (
    <span
      className={['fr-typography', className].filter(Boolean).join(' ')}
      data-ellipsis={ellipsis}
      data-tone={type}
      title={ellipsis && typeof children === 'string' ? children : undefined}
      data-strong={strong || undefined}
      style={style}
    >
      {children}
    </span>
  );
}
export const Typography = {
  Text,
  Paragraph: ({ children, ...props }: TextProps) => (
    <p>
      <Text {...props}>{children}</Text>
    </p>
  ),
  Title: ({ level = 3, ...props }: Base & { level?: 1 | 2 | 3 | 4 | 5 | 6 }) => {
    const Heading = (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const)[level - 1] ?? 'h3';
    return <Heading {...props} />;
  },
  Link: ({ type, ellipsis = true, children, ...props }: LinkProps & { ellipsis?: boolean }) => (
    <Link {...props} inverse={type === 'inverse' || !!props.inverse}>
      <Text ellipsis={ellipsis}>{children}</Text>
    </Link>
  ),
};
