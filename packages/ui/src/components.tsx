import { Tooltip, type TooltipProps } from './Tooltip.js';
import { LoadingIndicator } from './Loading.js';
import type { CSSProperties, AnchorHTMLAttributes } from 'react';
import { FormLabel } from './FormLabel.js';
import { Alert } from './Alert.js';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Badge } from './Badge.js';
import { Input } from './Input.js';
import { useFasrunLocale } from './locale.js';
// Core reusable accessible UI primitives built on --fasrun-* tokens (SF-7 T001, D-1, R-platform-019).
import { normalizeSize, warnDeprecated, type SizeInput } from './variants.js';
import { buttonMetrics } from './forms.js';
import { showLayer } from './top-layer.js';
import { animateDrawerExit } from './drawer-motion.js';
import { createPortal } from 'react-dom';
import { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import { X, XCircle, Loader2, CheckCircle2, AlertTriangle, Info, CircleAlert } from './icons.js';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { formatCostDisplay } from './formatters.js';
import { OverlayRoot } from './ConfigProvider.js';
export { FasrunConfigProvider as FasrunThemeProvider, type FasrunThemeProviderProps } from './ConfigProvider.js';

/** A non-interactive placeholder for the first read of a configuration page or section. */
export function ConfigSkeleton({
  variant = 'list',
  heading = true,
}: {
  variant?: 'list' | 'form' | 'line';
  heading?: boolean;
}) {
  const locale = useFasrunLocale();
  const label = { 'zh-CN': '正在加载配置', 'zh-TW': '正在載入設定', en: 'Loading settings' }[locale];
  return (
    <span
      className="fr-config-skeleton"
      role="status"
      aria-label={label}
      data-variant={variant}
      data-testid="config-skeleton"
    >
      {variant !== 'line' && heading && <span className="fr-sk-heading" />}
      {Array.from({ length: variant === 'line' ? 1 : variant === 'form' ? 3 : 5 }, (_, i) => (
        <span className="fr-sk-row" key={i}>
          <span />
          <span />
        </span>
      ))}
    </span>
  );
}

// Opt in for layouts with containment or clipping. Other consumers rely on
// their overlay remaining under the page's local CSS and event boundary.
const PortalEnabled = createContext(false);
export function OverlayPortal({ children }: { children: ReactNode }) {
  return <PortalEnabled.Provider value>{children}</PortalEnabled.Provider>;
}
export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  readonly type?: 'button' | 'reset' | 'submit' | 'primary' | 'default' | 'dashed' | 'text' | 'link';
  readonly ref?: React.Ref<HTMLButtonElement>;
  /** Content buttons inherit typography and dimensions from the enclosing menu, row or toolbar. */
  readonly embedded?: boolean;
  readonly htmlType?: 'button' | 'reset' | 'submit';
  readonly icon?: ReactNode;
  readonly block?: boolean;
  readonly ghost?: boolean;
  readonly shadow?: boolean;
  readonly loading?: boolean;
  readonly danger?: boolean;
  readonly href?: string;
  readonly target?: string;
  readonly tooltipProps?: Omit<TooltipProps, 'children'>;
  readonly size?: SizeInput;
  readonly startIcon?: ReactNode;
  readonly endIcon?: ReactNode;
  readonly iconOnly?: boolean;
  readonly variant?:
    | 'primary'
    | 'secondary'
    | 'ghost'
    | 'danger'
    | 'danger-outline'
    | 'default'
    | 'dashed'
    | 'rimless'
    | 'subtle'
    | 'link'
    | 'shadow';
}

export function Button({
  size = 'md',
  type = 'button',
  htmlType,
  embedded,
  ref,
  block,
  danger,
  shadow,
  ghost,
  loading,
  tooltipProps,
  disabled,
  href,
  target,
  icon,
  startIcon = icon,
  endIcon,
  children,
  iconOnly = !!(startIcon || endIcon) && !children,
  variant,
  style,
  className,
  ...rest
}: ButtonProps) {
  const scale = normalizeSize(size, 'Button');
  const native = type === 'button' || type === 'submit' || type === 'reset';
  const kind = variant ?? (native ? 'default' : type === 'text' ? (shadow ? 'shadow' : 'rimless') : type);
  const blocked = disabled || loading;
  const shared = {
    className: ['fr-btn', className].filter(Boolean).join(' '),
    'data-fasrun-button-variant':
      danger && kind === 'primary' ? 'danger' : danger && kind === 'default' ? 'danger-outline' : kind,
    'data-embedded': embedded || undefined,
    'data-button-size': scale,
    'data-icon-only': iconOnly || undefined,
    'data-ghost': (ghost && kind !== 'link') || undefined,
    'data-danger': (danger && kind === 'rimless') || undefined,
    'aria-busy': loading || rest['aria-busy'],
    style: { ...(embedded ? {} : buttonMetrics(scale, iconOnly)), ...(block ? { width: '100%' } : {}), ...style },
  };
  const body = (
    <>
      {(loading || startIcon) && (
        <span aria-hidden="true" className="fr-btn-icon">
          {loading ? <LoadingIndicator /> : startIcon}
        </span>
      )}
      {children}
      {endIcon && (
        <span aria-hidden="true" className="fr-btn-icon">
          {endIcon}
        </span>
      )}
    </>
  );
  const control =
    href !== undefined ? (
      <a
        {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}
        {...shared}
        onClick={blocked ? undefined : (rest.onClick as AnchorHTMLAttributes<HTMLAnchorElement>['onClick'])}
        href={blocked ? undefined : href}
        target={target}
        rel={target === '_blank' ? 'noopener noreferrer' : undefined}
        aria-disabled={blocked || undefined}
      >
        {body}
      </a>
    ) : (
      <button ref={ref} {...rest} {...shared} disabled={blocked} type={htmlType ?? (native ? type : 'button')}>
        {body}
      </button>
    );
  return tooltipProps ? <Tooltip {...tooltipProps}>{control}</Tooltip> : control;
}

export interface CardProps {
  title?: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
  extra?: ReactNode;
  children?: ReactNode;
  testId?: string;
  hoverShadowLevel?: 0 | 1 | 2 | 3 | 4;
  hoverable?: boolean;
  className?: string;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
  headStyle?: CSSProperties;
  cover?: ReactNode;
  loading?: boolean;
  bordered?: boolean;
}
export function Card({
  title,
  subtitle,
  extra,
  actions = extra,
  children,
  testId,
  hoverShadowLevel = 2,
  hoverable,
  style,
  className,
  bodyStyle,
  headStyle,
  cover,
  loading,
  bordered = true,
}: CardProps) {
  return (
    <section
      className={['fr-card', className].filter(Boolean).join(' ')}
      style={style}
      data-bordered={bordered}
      data-hover={hoverable ? hoverShadowLevel : undefined}
      data-testid={testId}
      aria-busy={loading || undefined}
    >
      {cover && <div className="fr-card-cover">{cover}</div>}
      {title != null || subtitle || actions ? (
        <header style={headStyle}>
          <div>
            {title != null && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div>{actions}</div>}
        </header>
      ) : null}
      <div style={bodyStyle}>{loading ? <ConfigSkeleton heading={false} variant="line" /> : children}</div>
    </section>
  );
}

export interface TabItem {
  readonly key: string;
  readonly label: ReactNode;
  readonly badgeCount?: number;
  readonly disabled?: boolean;
  readonly controls?: string;
}
interface TabLayout {
  as?: 'nav' | 'div';
  label: string;
  className?: string;
  variant?: 'page' | 'drawer' | 'dialog' | 'pill';
  orientation?: 'horizontal' | 'vertical';
  /** Filters switch a view without owning an ARIA tabpanel. */
  selectionMode?: 'tabs' | 'toggle';
}
export interface TabBarProps extends TabLayout {
  readonly tabs: readonly TabItem[];
  readonly activeKey: string;
  readonly onSelect: (key: string) => void;
}
const ToggleMode = createContext(false);
function TabButton({
  selected,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'role' | 'type' | 'tabIndex'> & { selected: boolean }) {
  const toggle = useContext(ToggleMode);
  return (
    <button
      {...props}
      type="button"
      role={toggle ? undefined : 'tab'}
      aria-selected={toggle ? undefined : selected}
      aria-pressed={toggle ? selected : undefined}
      tabIndex={selected && !props.disabled ? 0 : -1}
    />
  );
}
function TabStrip(props: TabBarProps | (TabLayout & { children: ReactNode })) {
  const {
    as: Container = 'div',
    label,
    variant = 'page',
    orientation = 'horizontal',
    selectionMode = 'tabs',
    className,
  } = props;
  const vertical = orientation === 'vertical';
  const ref = useRef<HTMLElement | null>(null);
  const toggle = selectionMode === 'toggle';
  useLayoutEffect(() => {
    const buttons = ref.current?.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)');
    if (!buttons?.length) return;
    const current =
      Array.from(buttons).find((b) => b.getAttribute(toggle ? 'aria-pressed' : 'aria-selected') === 'true') ??
      buttons[0];
    buttons.forEach((b) => {
      b.tabIndex = b === current ? 0 : -1;
    });
  });
  return (
    <ToggleMode.Provider value={toggle}>
      <Container
        ref={(node: HTMLElement | null) => {
          ref.current = node;
        }}
        role={toggle ? 'group' : 'tablist'}
        data-fasrun-page-tabs=""
        data-variant={variant}
        data-orientation={orientation}
        aria-orientation={toggle ? undefined : orientation}
        aria-label={label}
        className={['fr-tab-bar', className].filter(Boolean).join(' ')}
        onKeyDown={(event) => {
          if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)'),
          );
          const index = buttons.findIndex((button) => button === event.target);
          if (index < 0) return;
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? buttons.length - 1
                : event.key === (vertical ? 'ArrowDown' : 'ArrowRight')
                  ? (index + 1) % buttons.length
                  : event.key === (vertical ? 'ArrowUp' : 'ArrowLeft')
                    ? (index + buttons.length - 1) % buttons.length
                    : undefined;
          if (next === undefined) return;
          event.preventDefault();
          const button = buttons[next]!;
          button.focus();
          if (index !== next) button.click();
        }}
      >
        {'tabs' in props
          ? props.tabs.map((tab) => (
              <TabButton
                key={tab.key}
                id={'tab-' + tab.key}
                aria-controls={tab.controls}
                selected={tab.key === props.activeKey}
                disabled={!!tab.disabled}
                onClick={() => props.onSelect(tab.key)}
              >
                <span>{tab.label}</span>
                {tab.badgeCount !== undefined ? (
                  <Badge color="gray" count={tab.badgeCount} selected={tab.key === props.activeKey} />
                ) : null}
              </TabButton>
            ))
          : props.children}
      </Container>
    </ToggleMode.Provider>
  );
}
export const TabBar = Object.assign(TabStrip, { Item: TabButton });

export interface TabularNumberProps {
  readonly value: string | number;
  readonly label?: string;
}

export function TabularNumber({ value, label }: TabularNumberProps) {
  return (
    <span className="fasrun-tabular-nums fasrun-mono" aria-label={label}>
      {value}
    </span>
  );
}

export interface CostDisplayProps {
  readonly callMode: 'personal_subscription' | 'team_api';
  readonly costCents?: number | null;
  readonly quotaLabel?: string;
}

export function CostDisplay({ callMode, costCents, quotaLabel }: CostDisplayProps) {
  const formatted = formatCostDisplay({
    callMode,
    ...(costCents !== undefined ? { costCents } : {}),
    ...(quotaLabel !== undefined ? { quotaLabel } : {}),
  });
  return (
    <span
      className="fasrun-tabular-nums fasrun-mono"
      data-fasrun-call-mode={formatted.callMode}
      data-fasrun-shows-money={String(formatted.showsMoney)}
    >
      {formatted.displayText}
    </span>
  );
}

export function TopProgressBar({ active }: { active: boolean }) {
  return active ? (
    <div className="fr-progress" role="progressbar" aria-label="正在加载" data-testid="top-progress-bar">
      <span />
    </div>
  ) : null;
}

export function SystemBanner({
  tone = 'info',
  title,
  role = tone === 'info' ? 'status' : 'alert',
  children,
  action,
  onClose,
  testId,
}: {
  tone?: 'info' | 'warning' | 'offline' | 'danger';
  title?: string;
  role?: 'status' | 'alert';
  children: ReactNode;
  action?: ReactNode;
  onClose?: () => void;
  testId?: string;
}) {
  return (
    <div className="fr-banner" data-tone={tone} data-testid={testId} role={role}>
      <div className="fr-banner-copy">
        {tone === 'info' ? (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 11v5m0-9v.1" />
          </svg>
        ) : tone === 'warning' ? (
          <AlertTriangle size={14} aria-hidden="true" />
        ) : (
          <XCircle size={14} aria-hidden="true" />
        )}
        {title && <strong>{title}</strong>}
        <span>{children}</span>
      </div>
      {(action || onClose) && (
        <div className="fr-banner-actions">
          {action}
          {onClose && (
            <button type="button" className="fr-banner-close" aria-label="关闭横幅" onClick={onClose}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface ShellToast {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error' | 'loading';
  duration?: number;
  description?: string;
  closable?: boolean;
  undo?: () => void;
  action?: { label: string; run: () => void };
}
function Toast({ item, dismiss }: { item: ShellToast; dismiss: (id: string) => void }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const paused = hover || focus;
  const callback = useRef(dismiss);
  useEffect(() => {
    callback.current = dismiss;
  }, [dismiss]);
  const duration = item.duration ?? 4500;
  const remaining = useRef(duration);
  useEffect(() => {
    if (paused || item.tone === 'loading' || duration === 0) return;
    const start = Date.now();
    const timer = setTimeout(() => callback.current(item.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - start;
    };
  }, [item.id, item.tone, paused, duration]);
  const Icon =
    item.tone === 'loading'
      ? Loader2
      : item.tone === 'success'
        ? CheckCircle2
        : item.tone === 'info'
          ? Info
          : item.tone === 'error'
            ? CircleAlert
            : AlertTriangle;
  return (
    <div
      className="fr-toast"
      data-tone={item.tone}
      role={item.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
    >
      <Icon size={20} aria-hidden="true" />
      <div className="fr-toast-copy">
        <div>{item.message}</div>
        {item.description && <small>{item.description}</small>}
      </div>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            dismiss(item.id);
            item.action?.run();
          }}
        >
          {item.action.label}
        </button>
      )}
      {item.undo && (
        <button
          type="button"
          onClick={() => {
            dismiss(item.id);
            item.undo?.();
          }}
        >
          撤销
        </button>
      )}
      {item.closable !== false && (
        <button type="button" aria-label="关闭提示" onClick={() => dismiss(item.id)}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
export function ToastStack({ items, onDismiss }: { items: readonly ShellToast[]; onDismiss: (id: string) => void }) {
  const stack = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (stack.current && items.length) showLayer(stack.current);
  }, [items]);
  const entries = new Map(items.map((item) => [item.id, item]));
  return (
    <div ref={stack} className="fr-toasts" aria-live="polite" data-testid="toast-stack">
      {[...entries.values()].slice(-4).map((item) => (
        <Toast
          key={JSON.stringify([item.id, item.tone, item.message, item.description, item.duration])}
          item={item}
          dismiss={onDismiss}
        />
      ))}
    </div>
  );
}

type OverlayProps = {
  className?: string;
  closeLabel?: string;
  mask?: boolean;
  maskClosable?: boolean;
  placement?: 'left' | 'right';
  closable?: boolean;
  keyboard?: boolean;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
  closeDisabled?: boolean;
  descriptionId?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  testId?: string;
};
// Keep the overlay outside page containers while inheriting the active theme and tokens.
function Overlay(props: Parameters<typeof OverlayContent>[0]) {
  const root = useContext(OverlayRoot);
  const enabled = useContext(PortalEnabled);
  if (!enabled || typeof document === 'undefined') return <OverlayContent {...props} />;
  if (root === null) return null;
  return createPortal(<OverlayContent {...props} />, root ?? document.body);
}
function OverlayContent({
  className,
  closeLabel,
  mask = true,
  placement = 'right',
  maskClosable = true,
  closable = true,
  keyboard = true,
  style,
  bodyStyle,
  closeDisabled,
  descriptionId,
  customHeader,
  heading,
  subtitle,
  title,
  children,
  onClose,
  testId,
  footer,
  icon,
  large,
  drawer = false,
  fullscreen = false,
  layout,
  size,
  actions,
}: {
  drawer?: boolean;
  customHeader?: boolean;
  footer?: ReactNode;
  icon?: ReactNode;
  large?: boolean;
  fullscreen?: boolean;
  layout?: OverlayLayout;
  size?: DrawerSize | DialogSize;
  actions?: ReactNode;
  heading?: ReactNode;
} & OverlayProps) {
  const locale = useFasrunLocale();
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const node = panel.current;
    if (node?.parentElement) showLayer(node.parentElement);
    if (drawer && node)
      return () => {
        if (!node.hasAttribute('data-fullscreen')) animateDrawerExit(node);
      };
  }, [drawer]);
  useEffect(() => {
    const before = document.activeElement;
    const node = panel.current;
    if (node && !node.contains(before))
      (node.querySelector<HTMLElement>('[data-initial-focus]') ?? node).focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div
      className="fr-backdrop"
      data-drawer={drawer}
      data-placement={placement}
      data-mask={mask}
      onClick={(ev) => {
        if (maskClosable && ev.target === ev.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div
        ref={panel}
        style={style}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={!drawer && layout === 'panel' ? undefined : id}
        aria-label={!drawer && layout === 'panel' ? title : undefined}
        aria-describedby={descriptionId}
        data-testid={testId}
        data-size={large ? 'large' : size}
        data-fullscreen={fullscreen || undefined}
        data-layout={layout}
        className={[drawer ? 'fr-drawer' : 'fr-dialog', className].filter(Boolean).join(' ')}
        onKeyDown={(ev) => {
          if (
            keyboard &&
            ev.key === 'Escape' &&
            !ev.defaultPrevented &&
            !ev.nativeEvent.isComposing &&
            (ev.target as HTMLElement).closest('[role=dialog]') === ev.currentTarget
          ) {
            ev.stopPropagation();
            ev.preventDefault();
            if (!ev.repeat && !closeDisabled) onClose();
          }
          if (
            !ev.defaultPrevented &&
            ev.key === 'Tab' &&
            (ev.target as HTMLElement).closest('[role=dialog]') === ev.currentTarget
          ) {
            const list = Array.from(
              ev.currentTarget.querySelectorAll<HTMLElement>(
                'button:enabled,a[href],input:enabled:not([type=hidden]),select:enabled,textarea:enabled,[tabindex="0"]',
              ),
            ).filter(
              (item) =>
                item.tabIndex >= 0 &&
                !item.closest('[hidden],[inert]') &&
                item.closest('[role=dialog]') === ev.currentTarget,
            );
            if (!list.length) {
              ev.preventDefault();
              return;
            }
            const first = list[0],
              last = list[list.length - 1];
            if (ev.shiftKey && (ev.target === first || ev.target === ev.currentTarget)) {
              ev.preventDefault();
              last?.focus();
            } else if (!ev.shiftKey && ev.target === last) {
              ev.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        {(drawer || layout !== 'panel') && (
          <header data-custom-heading={customHeader || undefined}>
            {icon}
            {heading ? (
              <div id={id} className="fr-drawer-heading">
                {heading}
              </div>
            ) : subtitle ? (
              <div className="fr-drawer-heading">
                <strong id={id}>{title}</strong>
                <p>{subtitle}</p>
              </div>
            ) : (
              <strong id={id}>{title}</strong>
            )}
            {actions}
            {closable && (
              <Button
                size={drawer || subtitle ? 'sm' : 'xs'}
                className={drawer ? 'fr-drawer-close' : 'fr-dialog-close'}
                iconOnly
                variant="rimless"
                disabled={closeDisabled}
                aria-label={closeLabel ?? (locale === 'en' ? 'Close ' : locale === 'zh-TW' ? '關閉' : '关闭') + title}
                onClick={onClose}
              >
                <X size={16} />
              </Button>
            )}
          </header>
        )}
        <div className="fr-overlay-content" style={bodyStyle}>
          {children}
        </div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}
export function ProviderDrawerHeading({
  mode,
  label,
  icon,
  provider,
  title,
  children,
}: {
  mode: 'create' | 'edit' | 'detail';
  label: string;
  icon: ReactNode;
  provider: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="fr-provider-heading">
      {icon}
      <div>
        <div className="fr-provider-badges">
          <span className={'fr-provider-mode ' + mode}>{label}</span>
          <span className="fr-provider-name">{provider}</span>
          {children}
        </div>
        <h2>{title}</h2>
      </div>
    </div>
  );
}

// Panel drawers own their content padding and scroll region, including custom headings.
type OverlayLayout = 'standard' | 'panel';
type DialogSize = 'compact' | 'medium' | 'large' | 'wide';
type DrawerSize = 'navigation' | 'preview' | 'detail' | 'sm' | 'md' | 'lg' | 'notifications';
/** @deprecated Use Drawer. */
export function SlideOverDrawer(
  props: OverlayProps & {
    layout?: OverlayLayout;
    customHeader?: boolean;
    fullscreen?: boolean;
    actions?: ReactNode;
    size?: DrawerSize;
    heading?: ReactNode;
  },
) {
  warnDeprecated('SlideOverDrawer', '请使用 Drawer 替代 SlideOverDrawer。');
  return <Overlay {...props} drawer />;
}
export type DialogProps = OverlayProps & {
  pagination?: { current: number; total: number; onChange: (page: number) => void };
  fullscreen?: boolean;
  layout?: OverlayLayout;
  icon?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  large?: boolean;
  size?: DialogSize;
};
function DialogRoot({ pagination, actions, ...props }: DialogProps) {
  const en = useFasrunLocale() === 'en';
  return (
    <Overlay
      {...props}
      actions={
        <>
          {actions}
          {pagination && (
            <>
              <Button
                iconOnly
                size="sm"
                aria-label={en ? 'Next' : '下一项'}
                disabled={pagination.current >= pagination.total}
                onClick={() => pagination.onChange(pagination.current + 1)}
              >
                <ChevronDown size={14} />
              </Button>
              <span aria-live="polite">
                {pagination.current}/{pagination.total}
              </span>
              <Button
                iconOnly
                size="sm"
                aria-label={en ? 'Previous' : '上一项'}
                disabled={pagination.current <= 1}
                onClick={() => pagination.onChange(pagination.current - 1)}
              >
                <ChevronUp size={14} />
              </Button>
            </>
          )}
        </>
      }
    />
  );
}
export const Dialog = Object.assign(DialogRoot, { confirm: ConfirmDialog });
interface PanelActions {
  open?: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onOk?: () => void;
  okLoading?: boolean;
  okText?: ReactNode;
  cancelText?: ReactNode;
  okButtonProps?: ButtonProps;
  cancelButtonProps?: ButtonProps;
  footer?: ReactNode;
}
export type ModalProps = Omit<DialogProps, 'onClose'> &
  PanelActions & { maximizable?: boolean; maximize?: boolean; width?: number; afterClose?: () => void };
export type DrawerProps = Omit<OverlayProps, 'onClose'> &
  PanelActions & {
    heading?: ReactNode;
    icon?: ReactNode;
    layout?: OverlayLayout;
    fullscreen?: boolean;
    customHeader?: boolean;
    actions?: ReactNode;
    size?: DrawerSize | 'default' | 'medium' | 'large';
    extra?: ReactNode;
  };
function usePanel({
  open = true,
  onClose,
  onCancel,
  onOk,
  okLoading,
  okText,
  cancelText,
  okButtonProps,
  cancelButtonProps,
  footer,
}: PanelActions) {
  const en = useFasrunLocale() === 'en';
  const close = onCancel ?? onClose ?? (() => {});
  return {
    open,
    onClose: close,
    footer:
      footer !== undefined ? (
        footer
      ) : (
        <>
          <Button onClick={close} {...cancelButtonProps}>
            {cancelText ?? (en ? 'Cancel' : '取消')}
          </Button>
          <Button variant="primary" loading={!!okLoading} onClick={onOk ?? close} {...okButtonProps}>
            {okText ?? (en ? 'OK' : '确定')}
          </Button>
        </>
      ),
  };
}
export function Drawer({ size = 'default', mask = false, extra, actions, ...props }: DrawerProps) {
  const panel = usePanel(props);
  return panel.open ? (
    <Overlay
      {...props}
      {...panel}
      drawer
      mask={mask}
      actions={actions ?? extra}
      size={size === 'large' ? 'lg' : size === 'medium' ? 'md' : size === 'default' ? 'sm' : size}
    />
  ) : null;
}
/** @deprecated Use Dialog. */
export function Modal({ maximizable, maximize, width, afterClose, ...props }: ModalProps) {
  warnDeprecated('Modal', '请使用 Dialog 替代 Modal。');
  const panel = usePanel(props);
  const [full, setFull] = useState(false);
  const previous = useRef(panel.open);
  useEffect(() => {
    if (previous.current && !panel.open) {
      setFull(false);
      afterClose?.();
    }
    previous.current = panel.open;
  }, [panel.open, afterClose]);
  const expanded = props.fullscreen ?? maximize ?? full;
  return panel.open ? (
    <Dialog
      {...props}
      fullscreen={expanded}
      onClose={panel.onClose}
      style={{ ...(width && !expanded ? { width, maxWidth: '100%' } : {}), ...props.style }}
      maskClosable={props.maskClosable ?? props.open === undefined}
      actions={
        <>
          {props.actions}
          {maximizable && (
            <Button size="sm" variant="rimless" onClick={() => setFull(!full)}>
              {expanded ? '还原' : '最大化'}
            </Button>
          )}
        </>
      }
      footer={props.open === undefined && !props.onOk ? props.footer : panel.footer}
    />
  ) : null;
}
export function ConfirmDialog({
  onConfirm,
  word,
  danger,
  confirmLabel,
  tone,
  ...props
}: OverlayProps & {
  onConfirm: () => void;
  word?: string;
  danger?: boolean;
  tone?: 'info' | 'warning' | 'danger';
  confirmLabel?: string;
}) {
  const locale = useFasrunLocale();
  const [value, setValue] = useState('');
  const inputId = useId();
  const Icon = tone === 'info' ? Info : tone === 'warning' ? AlertTriangle : CircleAlert;
  const simple = tone && !word;
  return (
    <Overlay
      {...props}
      {...(simple ? { layout: 'panel', className: 'fr-confirm ' + (props.className ?? '') } : {})}
      footer={
        <>
          <Button disabled={props.closeDisabled} onClick={props.onClose}>
            {locale === 'en' ? 'Cancel' : '取消'}
          </Button>
          <Button
            variant={danger || word || tone === 'danger' ? 'danger' : 'primary'}
            disabled={props.closeDisabled || (!!word && word !== value)}
            onClick={onConfirm}
          >
            {confirmLabel ?? (locale === 'en' ? 'Confirm' : locale === 'zh-TW' ? '確認' : '确认')}
          </Button>
        </>
      }
    >
      {simple ? (
        <div className="fr-confirm-summary" data-tone={tone}>
          <Icon size={22} />
          <strong>{props.title}</strong>
          <div>{props.children}</div>
        </div>
      ) : word ? (
        <Alert tone="warning">{props.children}</Alert>
      ) : (
        props.children
      )}
      {word && (
        <div data-fasrun-form="">
          <div className="field-group" style={{ paddingTop: 20 }}>
            <FormLabel required htmlFor={inputId}>
              {locale === 'en'
                ? 'Type “' + word + '” to confirm'
                : locale === 'zh-TW'
                  ? '輸入「' + word + '」以確認'
                  : '输入「' + word + '」以确认'}
            </FormLabel>
            <Input
              id={inputId}
              data-initial-focus=""
              required
              autoComplete="off"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
        </div>
      )}
    </Overlay>
  );
}
