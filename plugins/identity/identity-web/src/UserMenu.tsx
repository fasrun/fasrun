// Shared User Menu opened from topbar avatar and sidebar footer card (SF-7 T008, D-8, 1.6 Figma 个人设置).
import { useState } from 'react';
import { Moon, ShieldCheck, Sun, UserCheck, type ResolvedTheme } from '@fasrun/ui';

export interface UserMenuProps {
  readonly memberDisplayName: string;
  readonly memberEmail: string;
  readonly roleSummary: string;
  readonly theme: ResolvedTheme;
  readonly placement?: 'topbar' | 'sidebar';
  readonly onToggleTheme: () => void;
  readonly onOpenAbout: () => void;
  readonly onOpenSettings?: () => void;
  readonly onLogout?: () => void;
}

export function UserMenu({
  memberDisplayName,
  memberEmail,
  roleSummary,
  theme,
  placement = 'topbar',
  onToggleTheme,
  onOpenAbout,
  onOpenSettings,
  onLogout,
}: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const initials = memberDisplayName.slice(-2);

  return (
    <div style={{ position: 'relative' }} data-testid={`user-menu-${placement}`}>
      <button
        type="button"
        data-testid={`user-menu-trigger-${placement}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          width: placement === 'sidebar' ? '100%' : 'auto',
          padding: placement === 'sidebar' ? '8px 10px' : '4px 10px',
          borderRadius: 'var(--fasrun-radius-md)',
          border: '1px solid var(--fasrun-color-border)',
          backgroundColor: 'var(--fasrun-color-surface)',
          color: 'var(--fasrun-color-text-primary)',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: '28px',
            height: '28px',
            borderRadius: 'var(--fasrun-radius-full)',
            backgroundColor: 'var(--fasrun-color-accent)',
            color: 'var(--fasrun-color-accent-contrast)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '12px',
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {initials}
        </span>
        <span style={{ display: 'grid', lineHeight: 1.25 }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>{memberDisplayName}</span>
          {placement === 'sidebar' ? (
            <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>{roleSummary}</span>
          ) : null}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="用户菜单"
          data-testid={`user-menu-popover-${placement}`}
          style={{
            position: 'absolute',
            ...(placement === 'sidebar'
              ? { bottom: 'calc(100% + 6px)', left: 0 }
              : { top: 'calc(100% + 6px)', right: 0 }),
            zIndex: 60,
            width: '236px',
            borderRadius: 'var(--fasrun-radius-lg)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            boxShadow: '0 10px 24px rgba(15, 23, 42, 0.16)',
            padding: 'var(--fasrun-space-2)',
            display: 'grid',
            gap: '4px',
          }}
        >
          <div
            style={{
              padding: '6px 8px',
              borderBottom: '1px solid var(--fasrun-color-border)',
              marginBottom: '4px',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--fasrun-color-text-primary)' }}>
              {memberDisplayName}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>{memberEmail}</div>
            <div style={{ fontSize: '11px', color: 'var(--fasrun-color-info)', marginTop: '2px' }}>{roleSummary}</div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenSettings?.();
              setOpen(false);
            }}
            style={menuItemStyle}
          >
            <UserCheck size={14} aria-hidden="true" />
            <span>个人设置</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid={`user-menu-theme-${placement}`}
            onClick={() => {
              onToggleTheme();
              setOpen(false);
            }}
            style={menuItemStyle}
          >
            {theme === 'light' ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
            <span>切换主题（当前：{theme === 'light' ? '浅色' : '深色'}）</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid={`user-menu-about-${placement}`}
            onClick={() => {
              onOpenAbout();
              setOpen(false);
            }}
            style={menuItemStyle}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>关于 Fasrun</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onLogout?.();
              setOpen(false);
            }}
            style={{ ...menuItemStyle, color: 'var(--fasrun-color-danger)' }}
          >
            <span>退出登录</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  width: '100%',
  padding: '7px 10px',
  border: 'none',
  borderRadius: 'var(--fasrun-radius-sm)',
  backgroundColor: 'transparent',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
  cursor: 'pointer',
  textAlign: 'left',
};
