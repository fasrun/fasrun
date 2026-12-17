// Portal application shell hosting workbench/admin surfaces, role-gated navigation, and responsive drawer (SF-7 T001, D-1, R-platform-019).
import { useState } from 'react';
import type { FrontendRuntimeContext, FrontendSurface } from '@fasrun/frontend-plugin-api';
import { Button, FasrunThemeProvider, Menu, Moon, Sun, X, type ResolvedTheme } from '@fasrun/ui';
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

  const visibleNavItems = registry.getVisibleNavItems(activeSurface, effectivePermissions);
  const insightsNavItems =
    activeSurface === 'workbench' ? visibleNavItems.filter((item) => item.group === 'insights') : [];
  const primaryNavItems =
    activeSurface === 'workbench' ? visibleNavItems.filter((item) => item.group !== 'insights') : visibleNavItems;
  const showAdminEntry = registry.canAccessAdminConsole(effectivePermissions);
  const showCreateWork = registry.canShowCreateWorkAction(effectivePermissions);
  const showStatusBar = registry.canShowGlobalStatusBar(effectivePermissions, hasTeamRole);
  const resolution = registry.resolvePage(currentPath, effectivePermissions);

  const renderNavItem = (item: (typeof visibleNavItems)[number]) => {
    const badge = item.badgeCount?.(ctx);
    const active = currentPath === item.path;
    return (
      <li key={item.id}>
        <button
          type="button"
          data-nav-item-id={item.id}
          aria-current={active ? 'page' : undefined}
          onClick={() => ctx.navigate(item.path)}
          style={{
            width: '100%',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 10px',
            border: 'none',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: active ? 'var(--fasrun-color-surface-elevated)' : 'transparent',
            color: 'var(--fasrun-color-text-primary)',
            fontWeight: active ? 600 : 400,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span>{item.label}</span>
          {badge !== undefined ? <span className="fasrun-tabular-nums">{badge}</span> : null}
        </button>
      </li>
    );
  };

  const navContent = (
    <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
      <nav aria-label={activeSurface === 'admin' ? '管理控制台导航' : '个人工作台导航'}>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
          {primaryNavItems.map(renderNavItem)}
        </ul>
      </nav>
      {insightsNavItems.length > 0 ? (
        <nav aria-label="洞察导航" data-testid="sidebar-insights-nav">
          <div
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--fasrun-color-text-muted)',
              padding: '4px 10px',
            }}
          >
            洞察
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
            {insightsNavItems.map(renderNavItem)}
          </ul>
        </nav>
      ) : null}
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
            data-testid="toggle-surface-btn"
            onClick={() => setActiveSurface((prev) => (prev === 'workbench' ? 'admin' : 'workbench'))}
          >
            {activeSurface === 'workbench' ? '进入管理控制台' : '返回个人工作台'}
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
            padding: 'var(--fasrun-space-3) var(--fasrun-space-4)',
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
            <strong style={{ fontSize: '15px' }}>Fasrun 帆驭</strong>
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
                width: '240px',
                padding: 'var(--fasrun-space-4)',
                borderRight: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
              }}
            >
              {navContent}
            </aside>
          ) : drawerOpen ? (
            <aside
              data-testid="mobile-nav-drawer"
              role="dialog"
              aria-label="移动端导航抽屉"
              style={{
                width: '260px',
                padding: 'var(--fasrun-space-4)',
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
              padding: 'var(--fasrun-space-2) var(--fasrun-space-4)',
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
