import sheet from './UserMenu.module.css';
import {
  Button,
  Avatar,
  useFasrunLocale,
  Check,
  Copy,
  ChevronRight,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  type ResolvedTheme,
} from '@fasrun/ui';
import { messages } from './messages.js';
// Shared User Menu opened from topbar avatar and sidebar footer card (SF-7 T008, D-8, 1.6 Figma 个人设置).
import { type ReactNode, useEffect, useState } from 'react';

export interface UserMenuProps {
  readonly scopeSwitcher?: ReactNode;
  readonly productVersion?: string | undefined;
  readonly organization?: string;
  readonly expanded?: boolean;
  readonly onExpandedChange?: (open: boolean) => void;
  readonly quota?: { readonly percent: number; readonly organization: boolean; readonly example: boolean };
  readonly onQuota?: () => void;
  readonly onShortcuts?: () => void;
  readonly memberId?: string;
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
  scopeSwitcher,
  productVersion,
  expanded,
  onExpandedChange,
  quota,
  onQuota,
  onShortcuts,
  memberId,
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

  const compact = organization !== undefined;
  const sideAction = compact && placement === 'sidebar';
  function select(run?: () => void) {
    setOpen(false);
    run?.();
  }
  return (
    <div className={sheet['root']} data-testid={`user-menu-${placement}`}>
      <Button
        variant="rimless"
        embedded
        type="button"
        data-testid={`user-menu-trigger-${placement}`}
        aria-expanded={open}
        className={[
          sideAction ? 'fr-footer-action' : compact ? 'fr-avatar' : undefined,
          !sideAction && sheet['trigger'],
        ]
          .filter(Boolean)
          .join(' ')}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
        aria-label={memberDisplayName}
      >
        <Avatar.Member
          decorative
          name={memberDisplayName}
          memberId={memberId}
          size={sideAction ? 'sidebar' : 'member'}
        />
        {placement === 'sidebar' && (
          <span className="fr-footer-label">
            {memberDisplayName}
            {!compact && ' · ' + roleSummary}
          </span>
        )}
      </Button>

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
          <div className="fr-account-scroll">
            <section>
              <div className="fr-account-info">
                <Avatar.Member
                  className="account-face"
                  decorative
                  name={memberDisplayName}
                  memberId={memberId}
                  size="account"
                />
                <strong>{memberDisplayName}</strong>
                <span className="fr-id-role">{roleSummary}</span>
                {memberEmail && (
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    role="menuitem"
                    className="fr-id-mail"
                    aria-label={msg('复制邮箱地址') + ' · ' + memberEmail}
                    title={msg('复制邮箱地址')}
                    onClick={() => void copyEmail()}
                  >
                    {memberEmail}
                    {copyState === 'copied' ? <Check size={13} /> : <Copy size={13} />}
                  </Button>
                )}
                <span className="fr-copy-feedback">
                  {copyState === 'copied'
                    ? msg('邮箱已复制')
                    : copyState === 'failed'
                      ? msg('复制失败，请手动复制')
                      : ''}
                </span>
              </div>
            </section>
            <Button
              variant="rimless"
              embedded
              type="button"
              data-testid="open-profile"
              role="menuitem"
              aria-label={msg('个人信息中心')}
              onClick={() => select(onOpenSettings)}
            >
              {msg('个人中心')}
            </Button>
            {scopeSwitcher}
            {onQuota && (
              <Button
                variant="rimless"
                embedded
                type="button"
                role="menuitem"
                className="fr-id-quota"
                data-testid="menu-quota"
                onClick={() => select(onQuota)}
              >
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
              </Button>
            )}

            {onShortcuts && (
              <Button variant="rimless" embedded type="button" role="menuitem" onClick={() => select(onShortcuts)}>
                {msg('快捷键一览')}
                <kbd className="kbd-cap">?</kbd>
              </Button>
            )}
            <Button
              variant="rimless"
              embedded
              type="button"
              role="menuitem"
              className="fr-logout"
              data-confirming={confirming}
              onClick={() => (confirming ? select(onLogout) : setConfirming(true))}
            >
              {confirming ? msg('再次点击确认退出') : msg('退出登录')}
              {confirming && <small>{msg('防误触保护')}</small>}
            </Button>
            <div className="fr-id-version" data-testid={`user-menu-version-${placement}`}>
              {msg('当前版本：')} {productVersion ? 'v' + productVersion.replace(/^v/i, '') : '—'}
            </div>
          </div>
        </div>
      ) : open ? (
        <div
          role="menu"
          aria-label={msg('用户菜单')}
          data-testid={`user-menu-popover-${placement}`}
          className={[sheet['popover'], placement === 'sidebar' ? sheet['above'] : sheet['below']]
            .filter(Boolean)
            .join(' ')}
        >
          <div className={sheet['account']}>
            <div className={sheet['name']}>{memberDisplayName}</div>
            <div className={sheet['address']}>{memberEmail}</div>
            <div className={sheet['role']}>{roleSummary}</div>
          </div>

          {[
            { label: msg('配额 / 订阅'), run: onQuota },
            { label: msg('快捷键一览'), run: onShortcuts },
          ].map(
            ({ label, run }) =>
              run && (
                <Button
                  variant="rimless"
                  embedded
                  key={label}
                  role="menuitem"
                  type="button"
                  className={sheet['menuItem']}
                  onClick={() => {
                    setOpen(false);
                    run();
                  }}
                >
                  {label}
                </Button>
              ),
          )}
          <Button
            variant="rimless"
            embedded
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenSettings?.();
              setOpen(false);
            }}
            className={sheet['menuItem']}
          >
            <UserCheck size={14} aria-hidden="true" />
            <span>{msg('个人信息中心 · 个人设置')}</span>
          </Button>

          <Button
            variant="rimless"
            embedded
            type="button"
            role="menuitem"
            data-testid={`user-menu-theme-${placement}`}
            onClick={() => {
              onToggleTheme();
              setOpen(false);
            }}
            className={sheet['menuItem']}
          >
            {theme === 'light' ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
            <span>
              {msg('切换主题（当前：')}
              {theme === 'light' ? msg('浅色') : msg('深色')}）
            </span>
          </Button>

          <Button
            variant="rimless"
            embedded
            type="button"
            role="menuitem"
            data-testid={`user-menu-about-${placement}`}
            onClick={() => {
              onOpenAbout();
              setOpen(false);
            }}
            className={sheet['menuItem']}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{msg('关于 Fasrun')}</span>
          </Button>

          <Button
            variant="rimless"
            embedded
            type="button"
            role="menuitem"
            onClick={() => {
              onLogout?.();
              setOpen(false);
            }}
            className={sheet['logout']}
          >
            <span>{msg('退出登录')}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
