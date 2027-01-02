import {
  PageHeader,
  Button,
  Input,
  Select,
  Network,
  UserRoundCog,
  Users,
  ShieldCheck,
  Settings,
  Avatar,
  Moon,
  Sun,
  ChevronRight,
  ChevronDown,
  Search,
  ExternalLink,
  ShellIcon,
} from '@fasrun/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { groupShellNav } from '@fasrun/frontend-app';
import { orgStart, type ConfigWindow } from '../config-window.js';

export function ScopeLogo({
  orgId,
  teamId,
  version,
  fallback,
}: {
  orgId: string;
  teamId?: string | undefined;
  version?: number | null | undefined;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState('');
  const src =
    '/api/identity/v1/' +
    (teamId ? 'teams/' + encodeURIComponent(teamId) : 'organization') +
    '/logo?v=' +
    version +
    '&_expectedOrg=' +
    encodeURIComponent(orgId);
  return version && src !== failed ? (
    <img className="scope-logo" src={src} alt="" onError={() => setFailed(src)} />
  ) : (
    <>{fallback}</>
  );
}
const menuIcons = {
  platform: Settings,
  organization: Network,
  team: UserRoundCog,
  'team-members': Users,
  'team-governance': ShieldCheck,
};

export function ConfigEntry({
  entries,
  navigate,
  mini,
  open,
  preview,
  toggle,
  close,
}: {
  entries: ConfigWindow['entries'];
  navigate: (href: string) => void;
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
      <Button
        variant="rimless"
        embedded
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
      </Button>
      {open && (
        <nav className="shell-pop config-links" aria-label="配置中心">
          {entries.map(({ kind, group, href, title }, index) => {
            const Icon = menuIcons[kind];
            return (
              <div key={kind}>
                {entries[index - 1]?.group !== group && <small>{group}</small>}
                <a
                  href={href}
                  {...(kind === 'organization'
                    ? { target: '_blank', rel: 'noopener noreferrer', title: '在新窗口打开组织配置' }
                    : {})}
                  onClick={(e) => {
                    if (kind === 'organization') {
                      close();
                      return;
                    }
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
                    e.preventDefault();
                    close();
                    navigate(href);
                  }}
                >
                  <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{title}</span>
                  {kind === 'organization' && <ExternalLink className="config-external" size={14} aria-hidden="true" />}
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
function TeamConfigNav({
  logo,
  groups,
  path,
  orgName,
  teamName,
  navigate,
}: {
  groups: ReturnType<typeof groupShellNav>;
  path: string;
  orgName: string;
  logo: ReactNode;
  teamName: string | undefined;
  navigate: (href: string) => void;
}) {
  const [query, setQuery] = useState('');
  const selected = groups.find((g) => g.links.some((l) => l.item.path === path))?.group;
  const [open, setOpen] = useState<string[]>(() => (selected ? [selected] : []));
  useEffect(() => {
    if (selected) setOpen((prev) => (prev.includes(selected) ? prev : [...prev, selected]));
  }, [selected]);
  const term = query.trim().toLocaleLowerCase();
  const matches = groups
    .map(({ group, links }) => ({
      group,
      links: links.filter((link) => (group + ' ' + link.label).toLocaleLowerCase().includes(term)),
    }))
    .filter((g) => g.links.length);
  const expanded = matches.every((g) => open.includes(g.group));
  return (
    <nav className="team-config-nav" aria-label="团队配置导航">
      <div className="team-config-tools">
        <small>
          {logo}
          {orgName}
          {teamName && ' / ' + teamName}
        </small>
        <label className="field-frame">
          <Search size={16} aria-hidden="true" />
          <Input
            variant="embedded"
            type="search"
            aria-label="搜索配置项"
            placeholder="搜索配置项"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div>
          配置项
          {!term && (
            <Button
              type="button"
              aria-label={expanded ? '全部收起' : '全部展开'}
              title={expanded ? '全部收起' : '全部展开'}
              onClick={() => setOpen(expanded ? [] : matches.map((g) => g.group))}
            >
              <ShellIcon name="listToggle" size={16} />
            </Button>
          )}
        </div>
      </div>
      <div className="config-menu-list">
        {!matches.length && <p role="status">没有匹配的配置项</p>}
        {matches.map(({ group, links }) => {
          const visible = !!term || open.includes(group);
          const Icon = visible ? ChevronDown : ChevronRight;
          return (
            <section key={group}>
              <Button
                variant="rimless"
                embedded
                type="button"
                className="team-config-group"
                aria-expanded={visible}
                disabled={!!term}
                onClick={() => setOpen((prev) => (visible ? prev.filter((g) => g !== group) : [...prev, group]))}
              >
                <Icon size={15} aria-hidden="true" />
                {group}
              </Button>
              <div hidden={!visible}>
                {links.map(({ item, label }) => (
                  <Button
                    variant="rimless"
                    embedded
                    key={item.id}
                    type="button"
                    data-nav-item-id={item.id}
                    data-testid={'nav-item-' + item.id}
                    aria-current={item.path === path ? 'page' : undefined}
                    onClick={() => {
                      setQuery('');
                      navigate(item.path.replace('/admin/', '/admin/team/'));
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </nav>
  );
}
export function ConfigCenterLayout({
  taskTray,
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
  taskTray?: ReactNode;
  children: ReactNode;
}) {
  const platform = center.surface === 'platform-admin',
    team = center.surface === 'team-admin';
  const title = platform ? '平台管理配置' : team ? '配置中心' : '组织管理';
  const embedded = !center.purePlatform;
  const Content = embedded ? 'section' : 'main';
  return (
    <div
      className="config-center"
      data-testid="config-center"
      data-surface={center.surface}
      data-theme={dark ? 'dark' : 'light'}
    >
      <header>
        <PageHeader.Title>{title}</PageHeader.Title>
        {!platform && !team && center.orgs.length > 1 && (
          <Select
            aria-label="切换组织"
            value={center.orgId}
            onValueChange={(value) => {
              const o = center.orgs.find((t) => t.orgId === value);
              if (o) switchScope(orgStart(o.orgRoles) + '?org=' + encodeURIComponent(o.orgId));
            }}
          >
            {center.orgs.map((o) => (
              <option key={o.orgId} value={o.orgId}>
                {o.name}
              </option>
            ))}
          </Select>
        )}
        {!embedded && (
          <>
            <Button aria-label="切换主题" onClick={toggleTheme}>
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </Button>
            <Avatar.Member name={name} memberId={member} />
            <Button onClick={logout} aria-label="退出登录" title="退出登录">
              退出
            </Button>
          </>
        )}
        {taskTray}{' '}
      </header>
      {team ? (
        <TeamConfigNav
          logo={
            <ScopeLogo
              orgId={center.orgId}
              teamId={center.team?.teamId}
              version={center.team?.logoVersion}
              fallback={<Users size={16} />}
            />
          }
          key={JSON.stringify([center.orgId, center.team?.teamId])}
          orgName={orgName}
          teamName={center.team?.name}
          groups={groups}
          path={path}
          navigate={navigate}
        />
      ) : (
        <nav aria-label={title + '导航'}>
          <div className="config-context">
            <small>
              {!platform && (
                <ScopeLogo
                  orgId={center.orgId}
                  version={center.orgs.find((o) => o.orgId === center.orgId)?.logoVersion}
                  fallback={<Network size={16} />}
                />
              )}
              {platform ? 'Fasrun' : orgName}
            </small>
            <strong>{title}</strong>
          </div>
          <div className="config-menu-list">
            {groups.map(({ group, links, testId }) => (
              <section key={group} data-testid={testId}>
                <h2>{group}</h2>
                {links.map(({ item, label, Icon }) => (
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    data-nav-item-id={item.id}
                    data-testid={'nav-item-' + item.id}
                    key={item.id}
                    aria-current={item.path === path ? 'page' : undefined}
                    onClick={() => navigate(item.path)}
                  >
                    {!embedded && <Icon size={16} />}
                    {label}
                  </Button>
                ))}
              </section>
            ))}
          </div>
        </nav>
      )}
      <Content
        className="fr-content config-content"
        key={JSON.stringify([center.surface, center.orgId, center.team?.teamId, path])}
      >
        {children}
      </Content>
    </div>
  );
}
