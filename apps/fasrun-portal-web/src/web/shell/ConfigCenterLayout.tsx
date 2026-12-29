import { useEffect, useRef, type ReactNode } from 'react';
import type { groupShellNav } from '@fasrun/frontend-app';
import { ExternalLink, Network, UserRoundCog, Settings, UserAvatar, Moon, Sun } from '@fasrun/ui';
import { orgStart, type ConfigWindow } from '../config-window.js';

const menuItems = {
  platform: { Icon: Settings, label: '平台配置' },
  organization: { Icon: Network, label: '组织配置' },
  team: { Icon: UserRoundCog, label: '团队配置' },
};

export function ConfigEntry({
  entries,
  mini,
  open,
  preview,
  toggle,
  close,
}: {
  entries: ConfigWindow['entries'];
  mini: boolean;
  open: boolean;
  preview: () => void;
  toggle: () => void;
  close: () => void;
}) {
  const timer = useRef<number | undefined>(undefined);
  const hovering = useRef(false);
  function clearTimer() {
    window.clearTimeout(timer.current);
  }
  useEffect(() => {
    if (!open) hovering.current = false;
    return clearTimer;
  }, [open]);
  if (!entries.length) return null;
  return (
    <div
      className="fr-anchor"
      data-popup="config"
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimer();
        if (!open)
          timer.current = window.setTimeout(() => {
            hovering.current = true;
            preview();
          }, 160);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimer();
        // Allow the pointer to cross the gap between the sidebar and the flyout.
        if (open && hovering.current) timer.current = window.setTimeout(toggle, 220);
      }}
      onFocus={(e) => {
        if (e.target.closest('a')) {
          clearTimer();
          hovering.current = false;
        }
      }}
    >
      <button
        type="button"
        className="fr-footer-action"
        aria-label="配置中心"
        data-testid="config-trigger"
        aria-expanded={open}
        data-shell-tip={mini && !open ? '配置中心' : undefined}
        onClick={() => {
          clearTimer();
          if (open && hovering.current) hovering.current = false;
          else toggle();
        }}
      >
        <span className="fr-footer-icon">
          <Settings size={16} />
        </span>
        <span className="fr-footer-label">配置中心</span>
      </button>
      {open && (
        <nav className="shell-pop config-links" aria-label="配置中心">
          {entries.map(({ kind, group, href }) => {
            const { Icon, label } = menuItems[kind];
            return (
              <div key={kind}>
                <small>{group}</small>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={close}
                  aria-label={label + '（在新窗口打开）'}
                >
                  <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{label}</span>
                  <ExternalLink className="config-external" size={16} strokeWidth={1.6} aria-hidden="true" />
                </a>
              </div>
            );
          })}
          <div className="config-caption" aria-hidden="true">
            配置中心
          </div>
        </nav>
      )}
    </div>
  );
}
export function ConfigCenterLayout({
  center,
  groups,
  path,
  orgName,
  member,
  name,
  toggleTheme,
  dark,
  logout,
  navigate,
  switchScope,
  children,
}: {
  center: ConfigWindow;
  groups: ReturnType<typeof groupShellNav>;
  path: string;
  orgName: string;
  member: string;
  name: string;
  toggleTheme: () => void;
  dark: boolean;
  logout: () => void;
  navigate: (path: string) => void;
  switchScope: (url: string) => void;
  children: ReactNode;
}) {
  const platform = center.surface === 'platform-admin',
    team = center.surface === 'team-admin';
  const title = platform ? '平台管理配置' : team ? '团队配置' : '组织管理';
  const embedded = center.surface === 'org-admin';
  const Content = embedded ? 'section' : 'main';
  return (
    <div
      className="config-center"
      data-testid="config-center"
      data-surface={center.surface}
      data-theme={dark ? 'dark' : 'light'}
    >
      <header>
        <h1>{title}</h1>
        {!platform && !team && center.orgs.length > 1 && (
          <select
            aria-label="切换组织"
            value={center.orgId}
            onChange={(e) => {
              const o = center.orgs.find((t) => t.orgId === e.target.value);
              if (o) switchScope(orgStart(o.orgRoles) + '?org=' + encodeURIComponent(o.orgId));
            }}
          >
            {center.orgs.map((o) => (
              <option key={o.orgId} value={o.orgId}>
                {o.name}
              </option>
            ))}
          </select>
        )}
        {!embedded && (
          <>
            <button aria-label="切换主题" onClick={toggleTheme}>
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <UserAvatar name={name} memberId={member} />
            <button onClick={logout} aria-label="退出登录" title="退出登录">
              退出
            </button>
          </>
        )}
      </header>
      <nav aria-label={title + '导航'}>
        <div className="config-context">
          <small>{platform ? 'Fasrun' : orgName}</small>
          <strong>{title}</strong>
          {team && (
            <select
              aria-label="切换团队"
              value={center.team?.teamId}
              onChange={(e) => {
                const u = new URL(window.location.href);
                u.searchParams.set('team', e.target.value);
                switchScope(u.pathname + u.search);
              }}
            >
              {center.teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {groups.map(({ group, links, testId }) => (
          <section key={group} data-testid={testId}>
            <h2>{group}</h2>
            {links.map(({ item, label, Icon }) => (
              <button
                type="button"
                data-nav-item-id={item.id}
                data-testid={'nav-item-' + item.id}
                key={item.id}
                aria-current={item.path === path ? 'page' : undefined}
                onClick={() => navigate(item.path)}
              >
                {!embedded && <Icon size={16} />}
                {team && item.path === '/admin/members' ? '成员与部门' : label}
              </button>
            ))}
          </section>
        ))}
      </nav>
      <Content className="fr-content config-content" key={path}>
        {children}
      </Content>
    </div>
  );
}
