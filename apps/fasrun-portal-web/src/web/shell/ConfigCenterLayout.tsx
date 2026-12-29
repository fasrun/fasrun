import type { ReactNode } from 'react';
import type { groupShellNav } from '@fasrun/frontend-app';
import { Building2, Users, Settings, ExternalLink, UserAvatar, Moon, Sun } from '@fasrun/ui';
import { orgStart, type ConfigWindow } from '../config-window.js';

export function ConfigEntry({
  entries,
  mini,
  open,
  toggle,
  close,
}: {
  entries: ConfigWindow['entries'];
  mini: boolean;
  open: boolean;
  toggle: () => void;
  close: () => void;
}) {
  if (!entries.length) return null;
  return (
    <div className="fr-anchor" data-popup="config">
      <button
        type="button"
        className="fr-footer-action"
        aria-label="配置中心"
        data-testid="config-trigger"
        aria-expanded={open}
        data-shell-tip={mini ? '配置中心' : undefined}
        onClick={toggle}
      >
        <span className="fr-footer-icon">
          <Settings size={16} />
        </span>
        <span className="fr-footer-label">配置中心</span>
      </button>
      {open && (
        <nav className="shell-pop fr-help config-links" aria-label="配置中心">
          {entries.map(({ group, title, href }) => {
            const Icon = group === '团队管理员' ? Users : group === '平台管理员' ? Settings : Building2;
            return (
              <div key={group}>
                <small>{group}</small>
                <a href={href} target="_blank" rel="noopener noreferrer" onClick={close}>
                  <Icon size={16} />
                  {title}
                  <ExternalLink size={14} />
                </a>
              </div>
            );
          })}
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
  const title = platform ? '平台管理配置' : team ? '团队配置' : '组织管理配置';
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
        <button aria-label="切换主题" onClick={toggleTheme}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <UserAvatar name={name} memberId={member} />
        <button onClick={logout} aria-label="退出登录" title="退出登录">
          退出
        </button>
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
                <Icon size={16} />
                {team && item.path === '/admin/members' ? '成员与部门' : label}
              </button>
            ))}
          </section>
        ))}
      </nav>
      <main className="fr-content" key={path}>
        {children}
      </main>
    </div>
  );
}
