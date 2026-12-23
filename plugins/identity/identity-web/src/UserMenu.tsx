import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
// Shared User Menu opened from topbar avatar and sidebar footer card (SF-7 T008, D-8, 1.6 Figma 个人设置).
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Keyboard,
  Info,
  PanelLeft,
  ChevronRight,
  ShellIcon,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  type ResolvedTheme,
} from '@fasrun/ui';

export interface UserMenuProps {
  readonly organization?: string;
  readonly expanded?: boolean;
  readonly onExpandedChange?: (open: boolean) => void;
  readonly quota?: { readonly percent: number; readonly organization: boolean; readonly example: boolean };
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
  quota,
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
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [localOpen, setLocalOpen] = useState(false);
  const open = expanded ?? localOpen;
  const setOpen = (value: boolean) => {
    setLocalOpen(value);
    onExpandedChange?.(value);
  };
  const [presence, setPresence] = useState<'online' | 'busy' | 'dnd'>('online');
  const states = { online: msg('在线'), busy: msg('忙碌'), dnd: msg('免打扰') } as const;
  const initials = Array.from(memberDisplayName)[0];
  const [confirming, setConfirming] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (!open) {
      setConfirming(false);
      setCopyState('idle');
    }
  }, [open, memberEmail]);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(memberEmail);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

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

      {compact && (
        <span className="fr-sr" role="status">
          {open &&
            (copyState === 'copied' ? msg('邮箱已复制') : copyState === 'failed' ? msg('复制失败，请手动复制') : '')}
        </span>
      )}
      {open && compact ? (
        <div
          role="menu"
          className="shell-pop fr-account"
          aria-label={msg('用户菜单')}
          data-testid={`user-menu-popover-${placement}`}
        >
          <section>
            <div className="fr-account-info">
              <button
                type="button"
                data-testid="open-profile"
                role="menuitem"
                aria-label={msg('个人信息中心')}
                onClick={() => select(onOpenSettings)}
              >
                <span className="fr-id-avatar">
                  {initials}
                  <i style={{ background: colors[presence] }} />
                </span>
                <span className="fr-id-details">
                  <span className="fr-sr">
                    {msg('个人信息中心')} {msg('· 个人设置')}
                  </span>
                  <span className="fr-id-heading">
                    <strong>{memberDisplayName}</strong>
                    <small>
                      {msg('个人中心')}
                      <ChevronRight size={14} />
                    </small>
                  </span>
                  <span className="fr-id-role">
                    <ShieldCheck size={12} />
                    <span>
                      {organization && organization + ' · '}
                      {roleSummary.split(' / ')[0]}
                    </span>
                  </span>
                  <small className="fr-id-mail">{memberEmail}</small>
                </span>
              </button>
              {memberEmail && (
                <button
                  type="button"
                  role="menuitem"
                  className="fr-id-copy"
                  aria-label={msg('复制邮箱地址')}
                  title={msg('复制邮箱地址')}
                  onClick={() => void copyEmail()}
                >
                  {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
                </button>
              )}
              <span className="fr-copy-feedback">
                {copyState === 'copied' ? msg('邮箱已复制') : copyState === 'failed' ? msg('复制失败，请手动复制') : ''}
              </span>
            </div>
            <div role="group" aria-label={msg('在线状态')}>
              {(['online', 'busy', 'dnd'] as const).map((key) => (
                <button
                  key={key}
                  role="menuitemradio"
                  aria-checked={presence === key}
                  type="button"
                  style={{ borderColor: presence === key ? colors[key] + '55' : 'transparent' }}
                  data-testid={'presence-' + key}
                  onClick={() => setPresence(key)}
                >
                  <i style={{ background: colors[key] }} />
                  {states[key]}
                </button>
              ))}
            </div>
          </section>
          {onSwitchSurface && surfaceLabel && (
            <button
              type="button"
              role="menuitem"
              className="fr-id-admin"
              data-testid="toggle-surface-btn"
              onClick={() => select(onSwitchSurface)}
            >
              <span>
                <PanelLeft size={17} />
              </span>
              <span>
                {surfaceLabel}
                {organization && <small>{organization}</small>}
              </span>
              <ArrowRight size={16} style={{ transform: 'rotate(-45deg)' }} />
            </button>
          )}
          {onQuota && (
            <button
              type="button"
              role="menuitem"
              className="fr-id-quota"
              data-testid="menu-quota"
              onClick={() => select(onQuota)}
            >
              <span className="fr-id-spark">
                <ShellIcon name="sparkle" />
              </span>
              <span className="fr-id-usage">
                <span>
                  <strong>{msg('团队与个人配额')}</strong>
                  {quota && (
                    <b>
                      {msg('已用')} {quota.percent}%
                    </b>
                  )}
                  <ChevronRight size={14} />
                </span>
                {quota && (
                  <span className="fr-usage-track">
                    <span style={{ width: Math.min(100, Math.max(0, quota.percent)) + '%' }} />
                  </span>
                )}
                <small>
                  {quota
                    ? quota.organization
                      ? msg('组织 API 月度预算')
                      : msg('团队 API 月度预算')
                    : msg('暂无可用预算数据')}
                  {quota?.example && <span>{msg('示例数据')}</span>}
                </small>
              </span>
            </button>
          )}
          {(onQuota || onSwitchSurface) && <hr />}
          {onShortcuts && (
            <button type="button" role="menuitem" onClick={() => select(onShortcuts)}>
              <Keyboard size={16} />
              {msg('快捷键一览')}
              <kbd className="kbd-cap">?</kbd>
            </button>
          )}
          <button
            role="menuitem"
            type="button"
            data-testid={`user-menu-about-${placement}`}
            onClick={() => select(onOpenAbout)}
          >
            <Info size={16} />
            {msg('关于 Fasrun')}
          </button>
          <footer role="none">
            <button
              type="button"
              role="menuitem"
              className="fr-logout"
              data-confirming={confirming}
              onClick={() => (confirming ? select(onLogout) : setConfirming(true))}
            >
              <span className="fr-signout-icon">
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
                </svg>
              </span>
              {confirming ? msg('再次点击确认退出') : msg('退出登录')}
              {confirming && <small>{msg('防误触保护')}</small>}
            </button>
          </footer>
        </div>
      ) : open ? (
        <div
          role="menu"
          aria-label={msg('用户菜单')}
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

          <div role="group" aria-label={msg('在线状态')} style={{ display: 'flex', gap: 3 }}>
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
            { label: msg('配额 / 订阅'), run: onQuota },
            { label: msg('快捷键一览'), run: onShortcuts },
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
            <span>{msg('个人信息中心 · 个人设置')}</span>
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
            <span>
              {msg('切换主题（当前：')}
              {theme === 'light' ? msg('浅色') : msg('深色')}）
            </span>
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
            <span>{msg('关于 Fasrun')}</span>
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
            <span>{msg('退出登录')}</span>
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
