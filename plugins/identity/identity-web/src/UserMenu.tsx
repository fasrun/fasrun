// Shared User Menu opened from topbar avatar and sidebar footer card (SF-7 T008, D-8, 1.6 Figma 个人设置).
import { useState } from 'react';
import { ChevronRight, ShellIcon, Moon, ShieldCheck, Sun, UserCheck, type ResolvedTheme } from '@fasrun/ui';

export interface UserMenuProps {
  readonly organization?: string;
  readonly expanded?: boolean;
  readonly onExpandedChange?: (open: boolean) => void;
  readonly onQuota?: () => void;
  readonly onShortcuts?: () => void;
  readonly onSwitchSurface?: () => void;
  readonly surfaceLabel?: string;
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
  organization,
  expanded,
  onExpandedChange,
  onQuota,
  onShortcuts,
  onSwitchSurface,
  surfaceLabel,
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
  const [localOpen, setLocalOpen] = useState(false);
  const open = expanded ?? localOpen;
  const setOpen = (value: boolean) => {
    setLocalOpen(value);
    onExpandedChange?.(value);
  };
  const [presence, setPresence] = useState<'online' | 'busy' | 'dnd'>('online');
  const states = { online: '在线', busy: '忙碌', dnd: '免打扰' } as const;
  const initials = memberDisplayName.slice(0, 1);

  const colors = { online: '#059669', busy: '#d97706', dnd: '#94a3b8' };
  const compact = organization !== undefined;
  function select(run?: () => void) {
    setOpen(false);
    run?.();
  }
  return (
    <div style={{ position: 'relative' }} data-testid={`user-menu-${placement}`}>
      <button
        type="button"
        data-testid={`user-menu-trigger-${placement}`}
        aria-expanded={open}
        className={compact ? 'fr-avatar' : undefined}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
        aria-label={memberDisplayName + ' · ' + states[presence]}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: 'none',
          color: 'inherit',
          border: 0,
          padding: 0,
          cursor: 'pointer',
        }}
      >
        <span
          style={{
            position: 'relative',
            display: 'grid',
            placeItems: 'center',
            borderRadius: '50%',
            width: 32,
            height: 32,
            fontSize: compact ? 12.5 : 14,
            fontWeight: 600,
            background: 'linear-gradient(135deg,#1e3a8a,var(--avatar-end,#1b56c6))',
            color: 'white',
          }}
        >
          {initials}
          <i
            data-presence={presence}
            style={{
              position: 'absolute',
              bottom: compact ? -2 : 0,
              right: compact ? -2 : 0,
              width: compact ? 10 : 9,
              height: compact ? 10 : 9,
              border: '2px solid var(--fasrun-bg-surface)',
              borderRadius: '50%',
              background: colors[presence],
            }}
          />
        </span>
        {placement === 'sidebar' && (
          <span>
            {memberDisplayName} · {roleSummary}
          </span>
        )}
      </button>

      {open && compact ? (
        <div
          role="menu"
          className="shell-pop fr-account"
          aria-label="用户菜单"
          data-testid={`user-menu-popover-${placement}`}
        >
          <section>
            <div className="fr-account-info">
              <span>
                {initials}
                <i style={{ background: colors[presence] }} />
              </span>
              <div>
                <strong>{memberDisplayName}</strong>
                <button
                  role="menuitem"
                  className="brand-edition-pill"
                  type="button"
                  title="关于 Fasrun"
                  data-testid={`user-menu-about-${placement}`}
                  onClick={() => select(onOpenAbout)}
                >
                  {organization && organization + ' · '}
                  {roleSummary.split(' / ')[0]}
                </button>
                <small>{memberEmail}</small>
              </div>
            </div>
            <div role="group" aria-label="在线状态">
              {(['online', 'busy', 'dnd'] as const).map((key) => (
                <button
                  key={key}
                  role="menuitemradio"
                  aria-checked={presence === key}
                  type="button"
                  data-testid={'presence-' + key}
                  onClick={() => setPresence(key)}
                >
                  <i style={{ background: colors[key] }} />
                  {states[key]}
                </button>
              ))}
            </div>
          </section>
          <button type="button" role="menuitem" onClick={() => select(onOpenSettings)}>
            <span>
              个人信息中心<span className="fr-sr"> · 个人设置</span>
            </span>
            <ChevronRight size={14} />
          </button>
          {onQuota && (
            <button type="button" role="menuitem" onClick={() => select(onQuota)}>
              团队与个人配额
              <ShellIcon name="sparkle" />
            </button>
          )}
          {onShortcuts && (
            <button type="button" role="menuitem" onClick={() => select(onShortcuts)}>
              快捷键一览<kbd className="kbd-cap">?</kbd>
            </button>
          )}
          <hr />
          <button type="button" role="menuitem" className="fr-logout" onClick={() => select(onLogout)}>
            退出登录
            <ShellIcon name="xCircle" />
          </button>
        </div>
      ) : open ? (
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
            width: '256px',
            maxHeight: '80dvh',
            overflowY: 'auto',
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

          <div role="group" aria-label="在线状态" style={{ display: 'flex', gap: 3 }}>
            {(['online', 'busy', 'dnd'] as const).map((key) => (
              <button
                type="button"
                key={key}
                role="menuitemradio"
                aria-checked={presence === key}
                data-testid={'presence-' + key}
                style={{
                  ...menuItemStyle,
                  padding: 6,
                  fontSize: 12,
                  justifyContent: 'center',
                  background: presence === key ? 'var(--fasrun-brand-50)' : 'transparent',
                }}
                onClick={() => setPresence(key)}
              >
                {states[key]}
              </button>
            ))}
          </div>
          {[
            { label: '配额 / 订阅', run: onQuota },
            { label: '快捷键一览', run: onShortcuts },
            { label: surfaceLabel, run: onSwitchSurface },
          ].map(
            ({ label, run }) =>
              run && (
                <button
                  key={label}
                  role="menuitem"
                  type="button"
                  style={menuItemStyle}
                  onClick={() => {
                    setOpen(false);
                    run();
                  }}
                >
                  {label}
                </button>
              ),
          )}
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
            <span>个人信息中心 · 个人设置</span>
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
