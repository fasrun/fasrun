import {
  Children,
  Fragment,
  isValidElement,
  type ComponentPropsWithoutRef,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { Ellipsis } from 'lucide-react';
import { Dropdown, type DropdownProps } from './Dropdown.js';
import { Tooltip, type TooltipProps } from './Tooltip.js';
import { LoadingIndicator } from './Loading.js';
import { useFasrunLocale } from './locale.js';
export interface ActionProps extends Omit<ComponentPropsWithoutRef<'button'>, 'type'> {
  type?: 'primary' | 'text';
  icon?: ReactNode;
  danger?: boolean;
  loading?: boolean;
  stopPropagation?: boolean;
  tooltipProps?: Omit<TooltipProps, 'children'>;
}
function Item({
  type = 'primary',
  children,
  icon,
  danger,
  loading,
  disabled,
  stopPropagation = true,
  onClick,
  className,
  tooltipProps,
  ...rest
}: ActionProps) {
  const item = (
    <button
      {...rest}
      type="button"
      data-kind={type}
      data-danger={danger || undefined}
      className={['fr-action', className].filter(Boolean).join(' ')}
      disabled={loading || disabled}
      aria-busy={loading || undefined}
      onClick={(e) => {
        if (stopPropagation) e.stopPropagation();
        onClick?.(e);
      }}
    >
      {loading ? <LoadingIndicator /> : icon}
      {children}
    </button>
  );
  return tooltipProps ? <Tooltip {...tooltipProps}>{item}</Tooltip> : item;
}
export interface ActionGroupProps {
  items?: readonly (ActionProps & { key?: string })[];
  children?: ReactNode;
  maxCount?: number;
  type?: ActionProps['type'];
  size?: 'xs' | 's' | 'm' | 'l' | 'xl';
  split?: ReactNode;
  dropdownProps?: Omit<DropdownProps, 'items' | 'children'>;
  className?: string;
  style?: CSSProperties;
}
function Group({
  items,
  children,
  maxCount = 3,
  type = 'primary',
  split,
  size = 'l',
  dropdownProps,
  className,
  style,
}: ActionGroupProps) {
  const locale = useFasrunLocale();
  const entries =
    items ??
    Children.toArray(children).flatMap((c) =>
      isValidElement<ActionProps>(c) ? [{ ...c.props, key: String(c.key) }] : [],
    );
  const count = Math.min(5, Math.max(0, Math.floor(maxCount)));
  const overflow = entries.slice(count);
  return (
    <span className={['fr-action-group', className].filter(Boolean).join(' ')} data-gap={size} style={style}>
      {entries.slice(0, count).map(({ key, ...item }, i) => (
        <Fragment key={key ?? i}>
          {i > 0 && split}
          <Item type={type} {...item} />
        </Fragment>
      ))}
      {!!overflow.length && (
        <>
          {count > 0 && split}
          <Dropdown
            {...dropdownProps}
            compact
            items={overflow.map((item, i) => ({
              key: item.key ?? String(i),
              label: item.children ?? item['aria-label'],
              icon: item.loading ? <LoadingIndicator /> : item.icon,
              danger: !!item.danger,
              disabled: !!(item.loading || item.disabled),
              onClick: (e) => {
                if (item.stopPropagation !== false) e.stopPropagation();
                item.onClick?.(e);
              },
            }))}
          >
            <Ellipsis size={16} role="img" aria-label={locale === 'en' ? 'More actions' : '更多操作'} />
          </Dropdown>
        </>
      )}
    </span>
  );
}
export const Action = Object.assign(Item, { Group });
