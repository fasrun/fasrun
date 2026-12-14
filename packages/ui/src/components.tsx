// Core reusable accessible UI primitives built on --fasrun-* tokens (SF-7 T001, D-1, R-platform-019).
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { formatCostDisplay } from './formatters.js';
import { FASRUN_TOKENS_CSS, type ResolvedTheme } from './tokens.js';

export interface FasrunThemeProviderProps {
  readonly theme: ResolvedTheme;
  readonly children: ReactNode;
}

export function FasrunThemeProvider({ theme, children }: FasrunThemeProviderProps) {
  return (
    <div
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
      {children}
    </div>
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}

export function Button({ variant = 'secondary', type = 'button', style, children, ...rest }: ButtonProps) {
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
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '6px',
        padding: '6px 12px',
        borderRadius: 'var(--fasrun-radius-md)',
        border: `1px solid ${palette.border}`,
        backgroundColor: palette.bg,
        color: palette.fg,
        fontSize: '13px',
        fontWeight: 500,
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
  readonly title?: string;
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
        borderRadius: 'var(--fasrun-radius-lg)',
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
            {title ? <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>{title}</h3> : null}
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
      role="tablist"
      aria-label={label}
      style={{
        display: 'flex',
        gap: 'var(--fasrun-space-2)',
        borderBottom: '1px solid var(--fasrun-color-border)',
        paddingBottom: 'var(--fasrun-space-2)',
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
            style={{
              padding: '6px 12px',
              border: 'none',
              borderRadius: 'var(--fasrun-radius-md)',
              backgroundColor: selected ? 'var(--fasrun-color-surface-elevated)' : 'transparent',
              color: selected ? 'var(--fasrun-color-text-primary)' : 'var(--fasrun-color-text-secondary)',
              fontWeight: selected ? 600 : 500,
              cursor: 'pointer',
            }}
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
