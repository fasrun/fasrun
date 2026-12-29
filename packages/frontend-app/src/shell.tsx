// Portal application shell hosting workbench/admin surfaces, role-gated navigation, and responsive drawer (SF-7 T001, D-1, R-platform-019).
import { useState } from 'react';
import type { FrontendRuntimeContext, FrontendSurface } from '@fasrun/frontend-plugin-api';
import { groupShellNav } from './shell-nav.js';
import {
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
import type { FrontendAppRegistry } from './registry.js';

export interface FasrunPortalShellProps {
  readonly registry: FrontendAppRegistry;
  readonly surface?: FrontendSurface;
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
  surface = 'workbench',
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
  const [activeSurface, setActiveSurface] = useState<FrontendSurface>(surface);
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

  const visibleNavItems =
    activeSurface === 'admin' && effectivePermissions.has('platform.manage') && !effectivePermissions.has('work.view')
      ? registry.getVisiblePlatformNavItems(effectivePermissions)
      : registry.getVisibleNavItems(activeSurface, effectivePermissions);
  const [collapsed, setCollapsed] = useState(false);
  const mini = collapsed && !mobileViewport;
  const width = mini ? 'var(--fasrun-sidebar-w-collapsed)' : 'var(--fasrun-sidebar-w)';
  const groups = groupShellNav(visibleNavItems);
  const showAdminEntry = registry.canAccessAdminConsole(effectivePermissions);
  const showCreateWork = registry.canShowCreateWorkAction(effectivePermissions);
  const showStatusBar = activeSurface === 'admin' && showAdminEntry;
  const resolution = registry.resolvePage(currentPath, effectivePermissions);

  const renderNavItem = ({ item, Icon, sidebarLabel: label }: (typeof groups)[number]['links'][number]) => {
    const badge = item.badgeCount?.(ctx);
    const active = currentPath === item.path;
    return (
      <li key={item.id}>
        <button
          type="button"
          data-nav-item-id={item.id}
          aria-label={mini ? label : undefined}
          title={mini && badge !== undefined ? label + ' (' + badge + ')' : label}
          aria-current={active ? 'page' : undefined}
          onClick={() => ctx.navigate(item.path)}
          style={{
            width: '100%',
            display: 'flex',
            height: 40,
            gap: 14,
            alignItems: 'center',
            boxShadow: active ? 'inset 3px 0 var(--fasrun-brand-600)' : undefined,
            padding: '0 15px 0 19px',
            boxSizing: 'border-box',
            border: 'none',
            borderRadius: 0,
            backgroundColor: active ? 'var(--fasrun-brand-50)' : 'transparent',
            color: 'var(--fasrun-color-text-primary)',
            fontWeight: active ? 500 : 400,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <Icon size={16} strokeWidth={1.75} />
          {!mini && <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>}
          {!mini && badge !== undefined ? <span className="fasrun-tabular-nums">{badge}</span> : null}
        </button>
      </li>
    );
  };

  const navContent = (
    <div
      role={activeSurface === 'workbench' ? 'navigation' : undefined}
      style={{ display: 'grid', gap: activeSurface === 'admin' ? 'var(--fasrun-space-3)' : 0 }}
    >
      {groups.map(({ group, testId, links }) => (
        <div
          key={group}
          role={activeSurface === 'admin' ? 'navigation' : undefined}
          aria-label={activeSurface === 'admin' ? group + '导航' : undefined}
          data-testid={testId}
        >
          {activeSurface === 'admin' && !mini && <small>{group}</small>}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{links.map(renderNavItem)}</ul>
        </div>
      ))}
      {showAdminEntry ? (
        <div
          style={{
            marginTop: 'var(--fasrun-space-2)',
            paddingTop: 'var(--fasrun-space-3)',
            borderTop: '1px solid var(--fasrun-color-border)',
          }}
        >
          <Button
            variant="ghost"
            iconOnly={mini}
            data-testid="toggle-surface-btn"
            onClick={() => setActiveSurface((prev) => (prev === 'workbench' ? 'admin' : 'workbench'))}
          >
            {mini ? (
              <PanelLeft aria-label="切换视角" size={16} />
            ) : activeSurface === 'workbench' ? (
              '进入管理控制台'
            ) : (
              '返回个人工作台'
            )}
          </Button>
        </div>
      ) : null}
    </div>
  );

  return (
    <FasrunThemeProvider theme={theme}>
      <div
        data-testid="fasrun-portal-shell"
        data-surface={activeSurface}
        data-mobile={String(mobileViewport)}
        style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: 'var(--fasrun-topbar-h)',
            boxSizing: 'border-box',
            paddingRight: 12,
            borderBottom: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--fasrun-space-3)' }}>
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
            <div
              style={{
                width: mobileViewport ? 'auto' : width,
                transition: 'width .22s var(--fasrun-ease)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <FasrunBrandMark />
              {!mini && !mobileViewport && (
                <>
                  <strong>Fasrun 帆驭</strong>
                  <small
                    style={{
                      color: 'var(--fasrun-brand-600)',
                      background: 'var(--fasrun-brand-50)',
                      padding: '2px 6px',
                      borderRadius: 12,
                    }}
                  >
                    {FASRUN_EDITION}
                  </small>
                </>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--fasrun-space-2)' }}>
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
            <span style={{ fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>{memberDisplayName}</span>
          </div>
        </header>

        <div style={{ display: 'flex', flex: 1 }}>
          {!mobileViewport ? (
            <aside
              data-testid="desktop-sidebar"
              style={{
                width,
                flexShrink: 0,
                boxSizing: 'border-box',
                transition: 'width .22s var(--fasrun-ease)',
                paddingBlock: 'var(--fasrun-space-4)',
                borderRight: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
              }}
            >
              <Button
                variant="ghost"
                iconOnly
                style={{ marginInlineStart: 9 }}
                aria-label={mini ? '展开侧栏' : '收起侧栏'}
                onClick={() => setCollapsed(!collapsed)}
              >
                <PanelLeft size={16} />
              </Button>
              {navContent}
            </aside>
          ) : drawerOpen ? (
            <aside
              data-testid="mobile-nav-drawer"
              role="dialog"
              aria-label="移动端导航抽屉"
              style={{
                width: 'min(260px, 85vw)',
                boxSizing: 'border-box',
                paddingBlock: 'var(--fasrun-space-4)',
                borderRight: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
              }}
            >
              {navContent}
            </aside>
          ) : null}

          <main style={{ flex: 1, padding: 'var(--fasrun-space-5)' }}>
            {resolution.status === 'ok' ? (
              resolution.page.render(ctx)
            ) : resolution.status === 'forbidden' ? (
              <section role="alert" data-testid="page-forbidden">
                <h1>无权限访问</h1>
                <p>当前角色缺少访问「{resolution.page.title}」所需的权限。</p>
              </section>
            ) : (
              <section data-testid="page-not-found">
                <h1>页面不存在</h1>
                <p>未找到路径：{currentPath}</p>
              </section>
            )}
          </main>
        </div>

        {showStatusBar ? (
          <footer
            data-testid="global-status-bar"
            style={{
              height: 'var(--fasrun-statusbar-h)',
              boxSizing: 'border-box',
              padding: '6px 16px',
              borderTop: '1px solid var(--fasrun-color-border)',
              backgroundColor: 'var(--fasrun-color-surface)',
              fontSize: '12px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            组织：{orgId} · 范围：{teamId ?? '全部团队'}
          </footer>
        ) : null}
      </div>
    </FasrunThemeProvider>
  );
}
