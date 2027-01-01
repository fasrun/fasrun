import {
  Children,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type MouseEventHandler,
} from 'react';
import { ChevronRight, Ellipsis } from 'lucide-react';
import { Dropdown, type DropdownItem } from './Dropdown.js';
import { useFasrunLocale } from './locale.js';
export interface BreadcrumbItemProps {
  children?: ReactNode;
  href?: string;
  onClick?: MouseEventHandler<HTMLElement>;
  menu?: { items: readonly DropdownItem[] };
  className?: string;
  style?: CSSProperties;
  ellipsisTitle?: string;
}
type Route = { path: string; breadcrumbName: string };
export interface BreadcrumbProps {
  children?: ReactNode;
  routes?: readonly Route[];
  params?: Record<string, string>;
  itemRender?: (route: Route, params: Record<string, string>, routes: readonly Route[], paths: string[]) => ReactNode;
  size?: 'default' | 'medium' | 'large';
  suffix?: ReactNode;
  separator?: ReactNode;
  ellipsis?: boolean;
  className?: string;
  style?: CSSProperties;
}
function Item({ children }: BreadcrumbItemProps) {
  return <>{children}</>;
}
function Trail({
  children,
  routes,
  params = {},
  itemRender,
  separator = <ChevronRight size={14} />,
  ellipsis = true,
  suffix,
  className,
  style,
  size = 'default',
}: BreadcrumbProps) {
  const en = useFasrunLocale() === 'en';
  const node = useRef<HTMLElement>(null),
    [width, measure] = useState(Infinity);
  useLayoutEffect(() => {
    const n = node.current;
    if (!n || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure(n.clientWidth || Infinity));
    observer.observe(n);
    return () => observer.disconnect();
  }, []);
  const rows: BreadcrumbItemProps[] =
    routes?.map((r, i) => {
      const paths = routes.slice(0, i + 1).map((v) => v.path.replace(/:(\w+)/g, (m, key: string) => params[key] ?? m));
      return itemRender
        ? { children: itemRender(r, params, routes, paths) }
        : { children: r.breadcrumbName, ...(i < routes.length - 1 ? { href: '#/' + paths.join('/') } : {}) };
    }) ?? Children.toArray(children).flatMap((c) => (isValidElement<BreadcrumbItemProps>(c) ? [c.props] : []));
  const hidden =
    ellipsis && rows.length > 2 && width < rows.length * 108
      ? Math.min(rows.length - 2, Math.ceil((rows.length * 108 - width) / 108))
      : 0;
  const more = rows.slice(1, hidden + 1).flatMap((o, i): DropdownItem[] => [
    {
      key: String(i),
      label: o.children,
      onClick: (e) => {
        o.onClick?.(e);
        if (o.href && !e.defaultPrevented) window.location.assign(o.href);
      },
    },
    ...(o.menu?.items ?? []),
  ]);
  return (
    <nav
      ref={node}
      aria-label={en ? 'Breadcrumb' : '面包屑'}
      className={['fr-breadcrumb', className].filter(Boolean).join(' ')}
      style={style}
      data-size={size}
      data-ellipsis={ellipsis}
    >
      {rows.map((o, i) => {
        const last = i === rows.length - 1;
        if (i > 1 && i <= hidden) return null;
        return (
          <span key={i} aria-current={last ? 'page' : undefined}>
            {i > 0 && <span aria-hidden="true">{separator}</span>}
            {i === 1 && hidden > 0 ? (
              <Dropdown compact items={more}>
                <Ellipsis role="img" aria-label={en ? 'More' : '更多层级'} />
              </Dropdown>
            ) : (
              <span
                className={o.className}
                style={o.style}
                title={o.ellipsisTitle ?? (typeof o.children === 'string' ? o.children : undefined)}
              >
                {o.href ? (
                  <a href={o.href} onClick={o.onClick}>
                    {o.children}
                  </a>
                ) : o.onClick ? (
                  <button type="button" onClick={o.onClick}>
                    {o.children}
                  </button>
                ) : (
                  o.children
                )}
              </span>
            )}
            {o.menu && !(i === 1 && hidden > 0) && (
              <Dropdown compact items={o.menu.items}>
                <Ellipsis role="img" aria-label={en ? 'Menu' : '展开菜单'} />
              </Dropdown>
            )}
          </span>
        );
      })}
      {suffix}
    </nav>
  );
}
export const Breadcrumb = Object.assign(Trail, { Item });
