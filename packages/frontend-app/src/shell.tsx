import sheet from './shell.module.css';
import {
  PageHeader,
  FormError,
  Inline,
  Drawer,
  FASRUN_EDITION,
  FasrunBrandMark,
  PanelLeft,
  Button,
  FasrunThemeProvider,
  Menu,
  Moon,
  Sun,
  X,
  type ResolvedTheme,
} from '@fasrun/ui';
// Portal application shell hosting the personal workbench, role-gated navigation, and responsive drawer (SF-7 T001, D-1, R-platform-019).
import { useState } from 'react';
import type { FrontendRuntimeContext } from '@fasrun/frontend-plugin-api';
import { groupShellNav } from './shell-nav.js';
import type { FrontendAppRegistry } from './registry.js';

export interface FasrunPortalShellProps {
  readonly registry: FrontendAppRegistry;
  readonly initialPath?: string;
  readonly initialTheme?: ResolvedTheme;
  readonly mobileViewport?: boolean;
  readonly orgId: string;
  readonly teamId?: string | null;
  readonly memberId: string;
  readonly memberDisplayName: string;
  readonly effectivePermissions: ReadonlySet<string>;
  readonly hasTeamRole?: boolean;
  readonly onCreateWork?: () => void;
}

export function FasrunPortalShell({
  registry,
  initialPath = '/',
  initialTheme = 'light',
  mobileViewport = false,
  orgId,
  teamId = null,
  memberId,
  memberDisplayName,
  effectivePermissions,
  hasTeamRole = false,
  onCreateWork,
}: FasrunPortalShellProps) {
  const [currentPath, setCurrentPath] = useState(initialPath);
  const [theme, setTheme] = useState<ResolvedTheme>(initialTheme);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const ctx: FrontendRuntimeContext = {
    orgId,
    teamId,
    memberId,
    memberDisplayName,
    effectivePermissions,
    hasTeamRole,
    theme,
    currentPath,
    hasPermission: (permission) => effectivePermissions.has(permission),
    navigate: (nextPath) => {
      setCurrentPath(nextPath);
      setDrawerOpen(false);
    },
  };

  const visibleNavItems = registry.getVisibleNavItems('workbench', effectivePermissions);
  const [collapsed, setCollapsed] = useState(false);
  const mini = collapsed && !mobileViewport;
  const width = mini ? 'var(--fasrun-sidebar-w-collapsed)' : 'var(--fasrun-sidebar-w)';
  const groups = groupShellNav(visibleNavItems);
  const showCreateWork = registry.canShowCreateWorkAction(effectivePermissions);
  const resolution = registry.resolvePage(currentPath, effectivePermissions);

  const renderNavItem = ({ item, Icon, sidebarLabel: label }: (typeof groups)[number]['links'][number]) => {
    const badge = item.badgeCount?.(ctx);
    const active = currentPath === item.path;
    return (
      <li key={item.id}>
        <Button
          variant="rimless"
          embedded
          type="button"
          data-nav-item-id={item.id}
          aria-label={mini ? label : undefined}
          title={mini && badge !== undefined ? label + ' (' + badge + ')' : label}
          aria-current={active ? 'page' : undefined}
          onClick={() => ctx.navigate(item.path)}
          className={[sheet['navButton'], active && sheet['active']].filter(Boolean).join(' ')}
        >
          <Icon size={16} strokeWidth={1.75} />
          {!mini && <span className={sheet['navLabel']}>{label}</span>}
          {!mini && badge !== undefined ? <span className="fasrun-tabular-nums">{badge}</span> : null}
        </Button>
      </li>
    );
  };

  const navContent = (
    <div role="navigation">
      {groups.map(({ group, testId, links }) => (
        <div key={group} data-testid={testId}>
          <ul className={sheet['list']}>{links.map(renderNavItem)}</ul>
        </div>
      ))}
    </div>
  );

  return (
    <FasrunThemeProvider theme={theme}>
      <div
        data-testid="fasrun-portal-shell"
        data-surface="workbench"
        data-mobile={String(mobileViewport)}
        className={sheet['fasrun-portal-shell']}
      >
        <header className={sheet['header']}>
          <Inline gap="3" align="center">
            {mobileViewport ? (
              <Button
                variant="ghost"
                aria-label={drawerOpen ? '关闭导航菜单' : '打开导航菜单'}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((prev) => !prev)}
              >
                {drawerOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
              </Button>
            ) : null}
            <div className={sheet['brand']} style={{ width: mobileViewport ? 'auto' : width }}>
              <FasrunBrandMark />
              {!mini && !mobileViewport && (
                <>
                  <strong>Fasrun 帆驭</strong>
                  <small className={sheet['edition']}>{FASRUN_EDITION}</small>
                </>
              )}
            </div>
          </Inline>
          <Inline gap="2" align="center">
            {showCreateWork ? (
              <Button variant="primary" data-testid="topbar-create-work" onClick={onCreateWork}>
                发起工作
              </Button>
            ) : null}
            <Button
              variant="ghost"
              aria-label="切换浅色或深色主题"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            >
              {theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            </Button>
            <span className={sheet['memberName']}>{memberDisplayName}</span>
          </Inline>
        </header>

        <div className={sheet['workspace']}>
          {!mobileViewport ? (
            <aside data-testid="desktop-sidebar" className={sheet['desktop-sidebar']} style={{ width }}>
              <Button
                variant="ghost"
                iconOnly
                className={sheet['collapse']}
                aria-label={mini ? '展开侧栏' : '收起侧栏'}
                onClick={() => setCollapsed(!collapsed)}
              >
                <PanelLeft size={16} />
              </Button>
              {navContent}
            </aside>
          ) : drawerOpen ? (
            <Drawer
              mask
              footer={null}
              title="移动端导航抽屉"
              testId="mobile-nav-drawer"
              size="navigation"
              onClose={() => setDrawerOpen(false)}
            >
              {navContent}
            </Drawer>
          ) : null}

          <main className={sheet['main']}>
            {resolution.status === 'ok' ? (
              resolution.page.render(ctx)
            ) : resolution.status === 'forbidden' ? (
              <FormError data-testid="page-forbidden" as="section">
                <PageHeader.Title>无权限访问</PageHeader.Title>
                <p>当前角色缺少访问「{resolution.page.title}」所需的权限。</p>
              </FormError>
            ) : (
              <section data-testid="page-not-found">
                <PageHeader.Title>页面不存在</PageHeader.Title>
                <p>未找到路径：{currentPath}</p>
              </section>
            )}
          </main>
        </div>
      </div>
    </FasrunThemeProvider>
  );
}
