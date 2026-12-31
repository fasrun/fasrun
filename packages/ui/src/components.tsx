import { Input } from './Input.js';
import { useFasrunLocale } from './locale.js';
// Core reusable accessible UI primitives built on --fasrun-* tokens (SF-7 T001, D-1, R-platform-019).
import { buttonMetrics, type FormSize } from './forms.js';
import { animateDrawerExit } from './drawer-motion.js';
import { createPortal } from 'react-dom';
import { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import { X, XCircle, Loader2, CheckCircle2, AlertTriangle, Info, CircleAlert } from './icons.js';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { formatCostDisplay } from './formatters.js';
import { FASRUN_TOKENS_CSS, type ResolvedTheme } from './tokens.js';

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

export interface FasrunThemeProviderProps {
  readonly theme: ResolvedTheme;
  readonly children: ReactNode;
}

// Opt in for layouts with containment or clipping. Other consumers rely on
// their overlay remaining under the page's local CSS and event boundary.
const PortalEnabled = createContext(false);
export function OverlayPortal({ children }: { children: ReactNode }) {
  return <PortalEnabled.Provider value>{children}</PortalEnabled.Provider>;
}
const OverlayRoot = createContext<HTMLElement | null | undefined>(undefined);
export function FasrunThemeProvider({ theme, children }: FasrunThemeProviderProps) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  return (
    <div
      ref={setRoot}
      data-theme={theme}
      data-fasrun-theme-root="true"
      style={{
        backgroundColor: 'var(--fasrun-color-bg)',
        color: 'var(--fasrun-color-text-primary)',
        fontFamily: 'var(--fasrun-font-sans)',
        minHeight: '100%',
      }}
    >
      <style>{FASRUN_TOKENS_CSS}</style>
      <OverlayRoot.Provider value={root}>{children}</OverlayRoot.Provider>
    </div>
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly size?: FormSize;
  readonly iconOnly?: boolean;
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}

export function Button({
  size = 'md',
  iconOnly = false,
  variant = 'secondary',
  type = 'button',
  style,
  children,
  ...rest
}: ButtonProps) {
  const palette = {
    primary: {
      bg: 'var(--fasrun-color-accent)',
      fg: 'var(--fasrun-color-accent-contrast)',
      border: 'transparent',
    },
    secondary: {
      bg: 'var(--fasrun-color-surface)',
      fg: 'var(--fasrun-color-text-primary)',
      border: 'var(--fasrun-color-border)',
    },
    ghost: {
      bg: 'transparent',
      fg: 'var(--fasrun-color-text-secondary)',
      border: 'transparent',
    },
    danger: {
      bg: 'var(--fasrun-color-danger)',
      fg: '#ffffff',
      border: 'transparent',
    },
  }[variant];

  return (
    <button
      type={type}
      data-fasrun-button-variant={variant}
      data-icon-only={iconOnly || undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...buttonMetrics(size, iconOnly),
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
        color: palette.fg,
        cursor: rest.disabled ? 'not-allowed' : 'pointer',
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface CardProps {
  readonly title?: ReactNode;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly testId?: string;
}

export function Card({ title, subtitle, actions, children, testId }: CardProps) {
  return (
    <section
      data-testid={testId}
      style={{
        backgroundColor: 'var(--fasrun-color-surface)',
        border: '1px solid var(--fasrun-color-border)',
        borderRadius: 'var(--fasrun-radius, 3px)',
        padding: 'var(--fasrun-space-4)',
      }}
    >
      {title || subtitle || actions ? (
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--fasrun-space-3)',
            marginBottom: 'var(--fasrun-space-3)',
          }}
        >
          <div>
            {title ? <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 500 }}>{title}</h3> : null}
            {subtitle ? (
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>{subtitle}</p>
            ) : null}
          </div>
          {actions ? <div>{actions}</div> : null}
        </header>
      ) : null}
      <div>{children}</div>
    </section>
  );
}

export interface TabItem {
  readonly key: string;
  readonly label: string;
  readonly badgeCount?: number;
}

export interface TabBarProps {
  readonly label: string;
  readonly tabs: readonly TabItem[];
  readonly activeKey: string;
  readonly onSelect: (key: string) => void;
}

export function TabBar({ label, tabs, activeKey, onSelect }: TabBarProps) {
  return (
    <div
      data-fasrun-page-tabs=""
      role="tablist"
      aria-label={label}
      style={{
        display: 'flex',
        overflowX: 'auto',
        borderBottom: '1px solid var(--fasrun-color-border)',
      }}
    >
      {tabs.map((tab) => {
        const selected = tab.key === activeKey;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`tab-${tab.key}`}
            aria-selected={selected}
            onClick={() => onSelect(tab.key)}
            style={{ flex: 'none', height: 48, paddingInline: 10, outlineOffset: -3 }}
          >
            <span>{tab.label}</span>
            {tab.badgeCount !== undefined ? (
              <span className="fasrun-tabular-nums" style={{ marginLeft: '6px', fontSize: '12px' }}>
                {tab.badgeCount}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface TabularNumberProps {
  readonly value: string | number;
  readonly label?: string;
}

export function TabularNumber({ value, label }: TabularNumberProps) {
  return (
    <span
      className="fasrun-tabular-nums"
      aria-label={label}
      style={{ fontFamily: 'var(--fasrun-font-mono)', fontVariantNumeric: 'tabular-nums' }}
    >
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
      className="fasrun-tabular-nums"
      data-fasrun-call-mode={formatted.callMode}
      data-fasrun-shows-money={String(formatted.showsMoney)}
      style={{ fontFamily: 'var(--fasrun-font-mono)', fontVariantNumeric: 'tabular-nums' }}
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
  const entries = new Map(items.map((item) => [item.id, item]));
  return (
    <div className="fr-toasts" aria-live="polite" data-testid="toast-stack">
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
      onClick={(ev) => {
        if (ev.target === ev.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div
        ref={panel}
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
            <Button
              size={drawer || subtitle ? 'sm' : 'xs'}
              className={drawer ? 'fr-drawer-close' : 'fr-dialog-close'}
              iconOnly
              variant="ghost"
              disabled={closeDisabled}
              aria-label={closeLabel ?? (locale === 'en' ? 'Close ' : locale === 'zh-TW' ? '關閉' : '关闭') + title}
              onClick={onClose}
            >
              <X size={16} />
            </Button>
          </header>
        )}
        <div className="fr-overlay-content">{children}</div>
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
type DialogSize = 'medium' | 'large' | 'wide';
type DrawerSize = 'navigation' | 'preview' | 'detail' | 'sm' | 'md' | 'lg' | 'notifications';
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
  return <Overlay {...props} drawer />;
}
export function Dialog(
  props: OverlayProps & {
    fullscreen?: boolean;
    layout?: OverlayLayout;
    icon?: ReactNode;
    actions?: ReactNode;
    footer?: ReactNode;
    large?: boolean;
    size?: DialogSize;
  },
) {
  return <Overlay {...props} />;
}
export function ConfirmDialog({
  onConfirm,
  word,
  danger,
  confirmLabel,
  ...props
}: OverlayProps & { onConfirm: () => void; word?: string; danger?: boolean; confirmLabel?: string }) {
  const locale = useFasrunLocale();
  const [value, setValue] = useState('');
  return (
    <Overlay
      {...props}
      footer={
        <>
          <Button disabled={props.closeDisabled} onClick={props.onClose}>
            {locale === 'en' ? 'Cancel' : '取消'}
          </Button>
          <Button
            variant={danger || word ? 'danger' : 'primary'}
            disabled={props.closeDisabled || (!!word && word !== value)}
            onClick={onConfirm}
          >
            {confirmLabel ?? (locale === 'en' ? 'Confirm' : locale === 'zh-TW' ? '確認' : '确认')}
          </Button>
        </>
      }
    >
      {props.children}
      {word && (
        <div data-fasrun-form="">
          <label className="field-group">
            <span className="field-label">
              {locale === 'en'
                ? 'Type “' + word + '” to confirm'
                : locale === 'zh-TW'
                  ? '輸入「' + word + '」以確認'
                  : '输入「' + word + '」以确认'}
            </span>
            <Input autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
        </div>
      )}
    </Overlay>
  );
}
