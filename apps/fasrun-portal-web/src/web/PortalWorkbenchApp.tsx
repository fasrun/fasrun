// B1 Portal Application Chrome assembling @fasrun/plugin-entry-web + @fasrun/plugin-identity-web + @fasrun/frontend-app (SF-7 T008, D-1, D-8, TC-UI-002).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createFrontendAppRegistry } from '@fasrun/frontend-app';
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendRuntimeContext,
  type FrontendSurface,
} from '@fasrun/frontend-plugin-api';
import type { NotificationItem, RecentSearchSummary, SearchEntityType, TodoItem } from '@fasrun/plugin-entry-common';
import {
  AssistantPlaceholderDrawer,
  CommandPaletteModal,
  createEntryWebPlugin,
  WorkbenchHomePage,
  XINGHE_ABOUT_DATA,
  XINGHE_INITIAL_NOTIFICATIONS,
  XINGHE_INITIAL_RECENT_SEARCH,
  XINGHE_INITIAL_TODOS,
  XINGHE_ORG_MAIN_ID,
  XINGHE_PORTAL_NODES,
  XINGHE_PORTAL_REPOS,
  XINGHE_PORTAL_SCOPES,
  XINGHE_PORTAL_WORKS,
  XINGHE_SEARCH_CORPUS,
  type WorkbenchActions,
  type WorkbenchStateSnapshot,
} from '@fasrun/plugin-entry-web';
import { createIdentityWebPlugin, formatRoleListZh, ScopeSwitcher, UserMenu } from '@fasrun/plugin-identity-web';
import {
  Bell,
  Button,
  Card,
  FasrunThemeProvider,
  Menu,
  Moon,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
  TabularNumber,
  UiSpecimenPage,
  X,
  type ResolvedTheme,
} from '@fasrun/ui';

export type PortalRolePreset = 'team_lead' | 'member' | 'viewer' | 'org_admin';

interface RolePersonaConfig {
  readonly memberId: string;
  readonly displayName: string;
  readonly email: string;
  readonly roleSummary: string;
  readonly permissions: ReadonlySet<string>;
  readonly hasTeamRole: boolean;
}

const ROLE_PERSONAS: Readonly<Record<PortalRolePreset, RolePersonaConfig>> = {
  team_lead: {
    memberId: 'mem_01J0XINGHE0000000000000003',
    displayName: '周景行',
    email: 'zhou.jingxing@xinghe.tech',
    roleSummary: '团队负责人 / 设计评审人',
    permissions: new Set(['work.view', 'work.create', 'observe.view', 'node.view', 'team.manage']),
    hasTeamRole: true,
  },
  org_admin: {
    memberId: 'mem_01J0XINGHE0000000000000001',
    displayName: '陈明远',
    email: 'chen.mingyuan@xinghe.tech',
    roleSummary: '组织管理员',
    permissions: new Set([
      'work.view',
      'work.create',
      'observe.view',
      'node.view',
      'dispatch.view',
      'org.manage',
      'team.manage',
    ]),
    hasTeamRole: true,
  },
  member: {
    memberId: 'mem_01J0XINGHE0000000000000008',
    displayName: '顾星辰',
    email: 'gu.xingchen@xinghe.tech',
    roleSummary: '团队成员',
    permissions: new Set(['work.view', 'work.create']),
    hasTeamRole: false,
  },
  viewer: {
    memberId: 'mem_01J0XINGHE0000000000000009',
    displayName: '韩雨桐',
    email: 'han.yutong@xinghe.tech',
    roleSummary: '只读观察者',
    permissions: new Set(['work.view']),
    hasTeamRole: false,
  },
};

export interface PortalWorkbenchAppProps {
  readonly initialPath?: string;
  readonly initialTheme?: ResolvedTheme;
  readonly initialOrgId?: string;
  readonly initialTeamId?: string | null;
  readonly rolePreset?: PortalRolePreset;
  readonly mobileViewport?: boolean;
  readonly initialCommandPaletteOpen?: boolean;
  readonly initialAssistantOpen?: boolean;
  readonly initialSearchQuery?: string;
  readonly syncBrowserUrl?: boolean;
}

export function PortalWorkbenchApp({
  initialPath = '/',
  initialTheme = 'light',
  initialOrgId = XINGHE_ORG_MAIN_ID,
  initialTeamId = null,
  rolePreset = 'team_lead',
  mobileViewport,
  initialCommandPaletteOpen = false,
  initialAssistantOpen = false,
  initialSearchQuery = '',
  syncBrowserUrl = false,
}: PortalWorkbenchAppProps) {
  const persona = ROLE_PERSONAS[rolePreset];

  const [currentPath, setCurrentPath] = useState(initialPath || '/');
  const [activeSurface, setActiveSurface] = useState<FrontendSurface>(
    initialPath.startsWith('/admin') ? 'admin' : 'workbench',
  );
  const [theme, setTheme] = useState<ResolvedTheme>(initialTheme);
  const [orgId, setOrgId] = useState(initialOrgId);
  const [teamId, setTeamId] = useState<string | null>(initialTeamId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(initialCommandPaletteOpen);
  const [assistantOpen, setAssistantOpen] = useState(initialAssistantOpen);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [windowMobile, setWindowMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  // Live stateful Xinghe Tech dataset (todos, notifications, recent searches)
  const [allTodos, setAllTodos] = useState<readonly TodoItem[]>(() => [...XINGHE_INITIAL_TODOS]);
  const [allNotifications, setAllNotifications] = useState<readonly NotificationItem[]>(() => [
    ...XINGHE_INITIAL_NOTIFICATIONS,
  ]);
  const [recentSearch, setRecentSearch] = useState<RecentSearchSummary>(() => ({
    recentQueries: [...XINGHE_INITIAL_RECENT_SEARCH.recentQueries],
    recentVisits: [...XINGHE_INITIAL_RECENT_SEARCH.recentVisits],
  }));

  const isMobile = mobileViewport ?? windowMobile;

  useEffect(() => {
    if (mobileViewport !== undefined || typeof window === 'undefined') return;
    const onResize = () => setWindowMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileViewport]);

  // Global ⌘K / Ctrl+K shortcut opens B18 Command Palette
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setCommandPaletteOpen(false);
        setAssistantOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Derive active organization & team labels + role summary
  const activeOrgScope = useMemo(
    () =>
      XINGHE_PORTAL_SCOPES.workbenchScopes.find((o) => o.orgId === orgId) ?? XINGHE_PORTAL_SCOPES.workbenchScopes[0],
    [orgId],
  );
  const activeTeamScope = useMemo(
    () => activeOrgScope?.teams.find((t) => t.teamId === teamId) ?? null,
    [activeOrgScope, teamId],
  );

  const activeScopeRoleSummary = useMemo(() => {
    if (rolePreset !== 'team_lead') return persona.roleSummary;
    if (activeTeamScope) return formatRoleListZh(activeTeamScope.roles);
    if (activeOrgScope && activeOrgScope.orgRoles.length > 0) return formatRoleListZh(activeOrgScope.orgRoles);
    return persona.roleSummary;
  }, [rolePreset, persona.roleSummary, activeOrgScope, activeTeamScope]);

  // Build scope-filtered workbench state so every badge, KPI card, list, and status bar shares ONE source of truth
  const scopedState = useMemo<WorkbenchStateSnapshot>(() => {
    const works = XINGHE_PORTAL_WORKS.filter((w) => w.orgId === orgId && (teamId === null || w.teamId === teamId));
    const scopedWorkIds = new Set(works.map((w) => w.id));
    const allWorkIdsByOrg = new Set(XINGHE_PORTAL_WORKS.filter((w) => w.orgId === orgId).map((w) => w.id));

    const todos = allTodos.filter((t) => t.orgId === orgId && (teamId === null || t.teamId === teamId));
    const notifications = allNotifications.filter((n) => {
      if (n.orgId !== orgId) return false;
      if (teamId === null) return true;
      if (!n.workId || !allWorkIdsByOrg.has(n.workId)) return true;
      return scopedWorkIds.has(n.workId);
    });
    const nodes = XINGHE_PORTAL_NODES.filter(
      (node) => node.orgId === orgId && (teamId === null || node.teamIds.includes(teamId)),
    );
    const repos = XINGHE_PORTAL_REPOS.filter((repo) => repo.orgId === orgId);
    const searchCorpus = XINGHE_SEARCH_CORPUS.filter((item) => item.orgId === orgId);

    return {
      orgId,
      orgName: activeOrgScope?.name ?? '星河科技',
      teamId,
      teamName: activeTeamScope?.name ?? '全部团队',
      works,
      todos,
      notifications,
      nodes,
      repos,
      searchCorpus,
      recentSearch,
    };
  }, [orgId, teamId, activeOrgScope, activeTeamScope, allTodos, allNotifications, recentSearch]);

  const navigate = useCallback(
    (nextPath: string) => {
      const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
      setCurrentPath(normalized);
      setActiveSurface(normalized.startsWith('/admin') ? 'admin' : 'workbench');
      setDrawerOpen(false);
      if (syncBrowserUrl && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const querySuffix = params.toString() ? `?${params.toString()}` : '';
        window.history.replaceState(null, '', `${normalized}${querySuffix}`);
      }
    },
    [syncBrowserUrl],
  );

  const handleSelectScope = useCallback(
    (nextOrgId: string, nextTeamId: string | null) => {
      setOrgId(nextOrgId);
      setTeamId(nextTeamId);
      if (syncBrowserUrl && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        params.set('org', nextOrgId);
        if (nextTeamId) {
          params.set('team', nextTeamId);
        } else {
          params.delete('team');
        }
        window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
      }
    },
    [syncBrowserUrl],
  );

  const actions = useMemo<WorkbenchActions>(
    () => ({
      resolveTodo: ({ todoId, selectedOptionId, freeTextAnswer, adoptedRecommendation }) => {
        const now = new Date().toISOString();
        setAllTodos((prev) =>
          prev.map((todo) => {
            if (todo.id !== todoId || todo.status !== 'pending') return todo;
            const chosenOption = todo.decisionCard.options.find((opt) => opt.id === selectedOptionId);
            return {
              ...todo,
              status: 'completed',
              resolvedBy: persona.memberId,
              resolvedByName: persona.displayName,
              resolvedChannel: 'workbench',
              resolvedAt: now,
              resolutionPayload: {
                ...(selectedOptionId ? { selectedOptionId } : {}),
                ...(chosenOption ? { selectedLabel: chosenOption.label } : {}),
                ...(freeTextAnswer ? { freeTextAnswer } : {}),
                adoptedRecommendation,
              },
              updatedAt: now,
              version: todo.version + 1,
            };
          }),
        );
        setNoticeBanner(
          adoptedRecommendation
            ? `已采纳推荐项并同步回写飞书卡片与外部工单（处理人：${persona.displayName}）`
            : `已提交待办决策并同步回写飞书卡片与外部工单（处理人：${persona.displayName}）`,
        );
      },
      markNotificationRead: (notificationId) => {
        const now = new Date().toISOString();
        setAllNotifications((prev) =>
          prev.map((n) => (n.id === notificationId && n.readAt === null ? { ...n, readAt: now } : n)),
        );
      },
      markAllNotificationsRead: () => {
        const now = new Date().toISOString();
        setAllNotifications((prev) =>
          prev.map((n) => (n.orgId === orgId && n.readAt === null ? { ...n, readAt: now } : n)),
        );
      },
      toggleNotificationSaved: (notificationId) => {
        const now = new Date().toISOString();
        setAllNotifications((prev) =>
          prev.map((n) => (n.id === notificationId ? { ...n, savedAt: n.savedAt ? null : now } : n)),
        );
      },
      recordSearchQuery: (queryText) => {
        const trimmed = queryText.trim();
        if (!trimmed) return;
        const now = new Date().toISOString();
        setRecentSearch((prev) => ({
          ...prev,
          recentQueries: [
            {
              id: `ush_q_${Date.now()}`,
              orgId,
              memberId: persona.memberId,
              kind: 'query' as const,
              queryText: trimmed,
              entityType: null,
              entityId: null,
              entityTitle: null,
              createdAt: now,
            },
            ...prev.recentQueries.filter((q) => q.queryText !== trimmed),
          ].slice(0, 8),
        }));
      },
      recordEntityVisit: (entityType: SearchEntityType, entityId: string, title: string) => {
        const now = new Date().toISOString();
        setRecentSearch((prev) => ({
          ...prev,
          recentVisits: [
            {
              id: `ush_v_${Date.now()}`,
              orgId,
              memberId: persona.memberId,
              kind: 'visit' as const,
              queryText: null,
              entityType,
              entityId,
              entityTitle: title,
              createdAt: now,
            },
            ...prev.recentVisits.filter((v) => v.entityId !== entityId),
          ].slice(0, 8),
        }));
      },
    }),
    [orgId, persona.displayName, persona.memberId],
  );

  // Refs allow the plugin registry to stay stable while reading up-to-date React state
  const stateRef = useRef(scopedState);
  stateRef.current = scopedState;
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const registry = useMemo(() => {
    const stableActions: WorkbenchActions = {
      resolveTodo: (input) => actionsRef.current.resolveTodo(input),
      markNotificationRead: (id) => actionsRef.current.markNotificationRead(id),
      markAllNotificationsRead: () => actionsRef.current.markAllNotificationsRead(),
      toggleNotificationSaved: (id) => actionsRef.current.toggleNotificationSaved(id),
      recordSearchQuery: (q) => actionsRef.current.recordSearchQuery(q),
      recordEntityVisit: (t, id, title) => actionsRef.current.recordEntityVisit(t, id, title),
    };

    const entryPlugin = createEntryWebPlugin({
      getState: () => stateRef.current,
      actions: stableActions,
      getInitialSearchQuery: () => searchQueryRef.current,
    });

    const identityPlugin = createIdentityWebPlugin({
      getAboutData: () => XINGHE_ABOUT_DATA,
    });

    const portalCorePlugin = createFrontendPlugin({
      id: 'fasrun.portal.core',
      displayName: 'Fasrun 帆驭门户内置扩展',
      version: '0.1.0',
      isBuiltIn: true,
      extensions: [
        createNavItemExtension({
          id: 'portal.nav.specimen',
          surface: 'workbench',
          group: 'footer',
          label: '组件样张',
          path: '/specimen',
          order: 95,
          requiredPermissions: [],
        }),
        createPageExtension({
          id: 'portal.page.specimen',
          surface: 'workbench',
          path: '/specimen',
          title: '组件样张',
          requiredPermissions: [],
          render: (ctx) => <UiSpecimenPage initialTheme={ctx.theme} />,
        }),
        createNavItemExtension({
          id: 'portal.nav.admin.overview',
          surface: 'admin',
          group: 'main',
          label: '控制台概览',
          path: '/admin',
          order: 1,
          requiredPermissions: ['observe.view'],
        }),
        createPageExtension({
          id: 'portal.page.admin.overview',
          surface: 'admin',
          path: '/admin',
          title: '管理控制台',
          requiredPermissions: ['observe.view'],
          render: () => (
            <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }} data-testid="admin-overview-page">
              <h1 style={{ margin: 0, fontSize: '20px' }}>管理控制台 · {stateRef.current.orgName}</h1>
              <Card
                title="管理视图范围已就绪"
                subtitle={`当前范围：${stateRef.current.orgName} / ${stateRef.current.teamName}`}
              >
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
                  管理控制台采用与个人工作台一致的组织/团队范围切换器与权限裁剪规则。调拨总览（C1）、调用链路观测（C2）与执行节点池管理（C3）由领域管理插件注册挂载。
                </p>
              </Card>
            </div>
          ),
        }),
      ],
    });

    return createFrontendAppRegistry([entryPlugin, identityPlugin, portalCorePlugin]);
  }, []);

  const ctx: FrontendRuntimeContext = {
    orgId,
    teamId,
    memberId: persona.memberId,
    memberDisplayName: persona.displayName,
    effectivePermissions: persona.permissions,
    hasTeamRole: persona.hasTeamRole,
    theme,
    currentPath,
    hasPermission: (permission) => persona.permissions.has(permission),
    navigate,
  };

  const visibleNavItems = registry.getVisibleNavItems(activeSurface, persona.permissions);
  const mainNavItems = visibleNavItems.filter((item) => item.group !== 'footer');
  const footerNavItems = visibleNavItems.filter((item) => item.group === 'footer');

  const showAdminEntry = registry.canAccessAdminConsole(persona.permissions);
  const showCreateWork = registry.canShowCreateWorkAction(persona.permissions);
  const showStatusBar = registry.canShowGlobalStatusBar(persona.permissions, persona.hasTeamRole);
  const resolution = registry.resolvePage(currentPath, persona.permissions);

  // Single authoritative counters shared across sidebar, B2 KPI/list, B16 tab, topbar bell, and global status bar
  const pendingTodoCount = scopedState.todos.filter((t) => t.status === 'pending').length;
  const unreadNotificationCount = scopedState.notifications.filter((n) => n.readAt === null).length;
  const activeWorkCount = scopedState.works.filter((w) => w.status !== 'completed' && w.status !== 'cancelled').length;
  const onlineNodeCount = scopedState.nodes.filter((n) => n.status === 'online' || n.status === 'busy').length;

  const currentPageTitle = resolution.status === 'ok' ? resolution.page.title : '个人工作台';

  const handleCreateWork = () => {
    setNoticeBanner(
      '发起工作入口已触发：当前在「' + scopedState.orgName + ' / ' + scopedState.teamName + '」范围内创建新工作。',
    );
  };

  const renderNavButton = (item: (typeof visibleNavItems)[number]) => {
    const badge = item.badgeCount?.(ctx);
    const active = currentPath === item.path;
    return (
      <li key={item.id}>
        <button
          type="button"
          data-nav-item-id={item.id}
          data-testid={`nav-item-${item.id}`}
          aria-current={active ? 'page' : undefined}
          onClick={() => navigate(item.path)}
          style={{
            width: '100%',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 12px',
            border: 'none',
            borderLeft: active ? '3px solid var(--fasrun-color-accent)' : '3px solid transparent',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: active ? 'var(--fasrun-color-surface-elevated)' : 'transparent',
            color: active ? 'var(--fasrun-color-text-primary)' : 'var(--fasrun-color-text-secondary)',
            fontWeight: active ? 600 : 500,
            fontSize: '13px',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span>{item.label}</span>
          {badge !== undefined && badge > 0 ? (
            <span
              data-testid={`nav-badge-${item.id}`}
              style={{
                padding: '1px 7px',
                borderRadius: 'var(--fasrun-radius-full)',
                backgroundColor:
                  item.id === 'entry.nav.todos' ? 'var(--fasrun-color-warning-bg)' : 'var(--fasrun-color-info-bg)',
                color: item.id === 'entry.nav.todos' ? 'var(--fasrun-color-warning)' : 'var(--fasrun-color-info)',
                fontSize: '11px',
                fontWeight: 700,
              }}
            >
              <TabularNumber value={badge} />
            </span>
          ) : badge === 0 ? (
            <span
              data-testid={`nav-badge-${item.id}`}
              style={{
                padding: '1px 7px',
                borderRadius: 'var(--fasrun-radius-full)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                color: 'var(--fasrun-color-text-muted)',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              <TabularNumber value={0} />
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  const sidebarContent = (
    <div
      style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between', gap: '16px' }}
    >
      <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
        <nav aria-label={activeSurface === 'admin' ? '管理控制台导航' : '个人工作台导航'}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--fasrun-color-text-muted)',
              padding: '0 12px 6px',
              letterSpacing: '0.04em',
            }}
          >
            {activeSurface === 'admin' ? '管理控制台' : '个人工作台'}
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
            {mainNavItems.map(renderNavButton)}
          </ul>
        </nav>

        {showAdminEntry ? (
          <div
            style={{
              paddingTop: 'var(--fasrun-space-3)',
              borderTop: '1px solid var(--fasrun-color-border)',
            }}
          >
            <Button
              variant="secondary"
              data-testid="toggle-surface-btn"
              onClick={() => {
                if (activeSurface === 'workbench') {
                  navigate('/admin');
                } else {
                  navigate('/');
                }
              }}
              style={{ width: '100%', justifyContent: 'flex-start' }}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              <span>{activeSurface === 'workbench' ? '进入管理控制台' : '返回个人工作台'}</span>
            </Button>
          </div>
        ) : null}
      </div>

      <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
        {footerNavItems.length > 0 ? (
          <nav aria-label="辅助导航">
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 'var(--fasrun-space-3) 0 0',
                borderTop: '1px solid var(--fasrun-color-border)',
                display: 'grid',
                gap: '4px',
              }}
            >
              {footerNavItems.map(renderNavButton)}
            </ul>
          </nav>
        ) : null}

        <UserMenu
          placement="sidebar"
          memberDisplayName={persona.displayName}
          memberEmail={persona.email}
          roleSummary={activeScopeRoleSummary}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onOpenAbout={() => navigate('/about')}
          onOpenSettings={() => setNoticeBanner(`个人设置：当前账号 ${persona.displayName}（${persona.email}）`)}
          onLogout={() => setNoticeBanner('已触发退出登录流程（将清除当前 OIDC 会话并返回登录页）。')}
        />
      </div>
    </div>
  );

  return (
    <FasrunThemeProvider theme={theme}>
      <div
        data-testid="fasrun-portal-shell"
        data-surface={activeSurface}
        data-theme={theme}
        data-mobile={String(isMobile)}
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          overflowX: 'clip',
          backgroundColor: 'var(--fasrun-color-bg)',
          color: 'var(--fasrun-color-text-primary)',
        }}
      >
        {/* Top Bar (B1 Chrome) */}
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 'var(--fasrun-space-3)',
            padding: '10px var(--fasrun-space-4)',
            borderBottom: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--fasrun-space-2)',
              flexWrap: 'wrap',
              maxWidth: '100%',
              minWidth: 0,
            }}
          >
            {isMobile ? (
              <Button
                variant="ghost"
                data-testid="mobile-menu-toggle"
                aria-label={drawerOpen ? '关闭导航菜单' : '打开导航菜单'}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((prev) => !prev)}
              >
                {drawerOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
              </Button>
            ) : null}

            {/* Pure-text brand per 1.6 Figma rule (no logo icon) */}
            <button
              type="button"
              data-testid="brand-home-btn"
              onClick={() => navigate('/')}
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--fasrun-color-text-primary)',
                fontSize: '16px',
                fontWeight: 700,
                letterSpacing: '-0.01em',
                padding: '4px 6px',
                cursor: 'pointer',
              }}
            >
              Fasrun 帆驭
            </button>

            <ScopeSwitcher
              scopes={XINGHE_PORTAL_SCOPES}
              surface={activeSurface}
              currentOrgId={orgId}
              currentTeamId={teamId}
              onSelectScope={handleSelectScope}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--fasrun-space-2)', flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="topbar-search-trigger"
              aria-label="打开全局搜索与命令面板"
              onClick={() => setCommandPaletteOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                borderRadius: 'var(--fasrun-radius-md)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                color: 'var(--fasrun-color-text-secondary)',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <Search size={14} aria-hidden="true" />
              {!isMobile ? <span>搜索工作、规格、仓库…</span> : null}
              <kbd
                style={{
                  fontSize: '11px',
                  fontFamily: 'var(--fasrun-font-mono)',
                  padding: '1px 5px',
                  borderRadius: 'var(--fasrun-radius-sm)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                }}
              >
                ⌘K
              </kbd>
            </button>

            {showCreateWork ? (
              <Button variant="primary" data-testid="topbar-create-work" onClick={handleCreateWork}>
                + 发起工作
              </Button>
            ) : null}

            <Button
              variant="ghost"
              data-testid="topbar-notifications-btn"
              aria-label={`通知中心，当前 ${unreadNotificationCount} 条未读`}
              onClick={() => navigate('/notifications')}
            >
              <Bell size={16} aria-hidden="true" />
              {unreadNotificationCount > 0 ? (
                <span
                  data-testid="topbar-unread-badge"
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '1px 5px',
                    borderRadius: 'var(--fasrun-radius-full)',
                    backgroundColor: 'var(--fasrun-color-info-bg)',
                    color: 'var(--fasrun-color-info)',
                  }}
                >
                  <TabularNumber value={unreadNotificationCount} />
                </span>
              ) : null}
            </Button>

            <Button
              variant="ghost"
              data-testid="topbar-assistant-btn"
              aria-label="打开 Fasrun 助手"
              onClick={() => setAssistantOpen(true)}
            >
              <Sparkles size={16} aria-hidden="true" />
              {!isMobile ? <span>助手</span> : null}
            </Button>

            <Button
              variant="ghost"
              data-testid="topbar-theme-toggle"
              aria-label="切换浅色或深色主题"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            >
              {theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            </Button>

            {!isMobile ? (
              <UserMenu
                placement="topbar"
                memberDisplayName={persona.displayName}
                memberEmail={persona.email}
                roleSummary={activeScopeRoleSummary}
                theme={theme}
                onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                onOpenAbout={() => navigate('/about')}
                onOpenSettings={() => setNoticeBanner(`个人设置：当前账号 ${persona.displayName}（${persona.email}）`)}
                onLogout={() => setNoticeBanner('已触发退出登录流程（将清除当前 OIDC 会话并返回登录页）。')}
              />
            ) : null}
          </div>
        </header>

        {/* Body: Sidebar + Main Canvas */}
        <div style={{ display: 'flex', flex: 1, position: 'relative' }}>
          {!isMobile ? (
            <aside
              data-testid="desktop-sidebar"
              style={{
                width: '248px',
                flexShrink: 0,
                padding: 'var(--fasrun-space-4) var(--fasrun-space-3)',
                borderRight: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
              }}
            >
              {sidebarContent}
            </aside>
          ) : drawerOpen ? (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 80,
                backgroundColor: 'rgba(15, 23, 42, 0.45)',
                display: 'flex',
              }}
            >
              <aside
                data-testid="mobile-nav-drawer"
                role="dialog"
                aria-label="移动端导航抽屉"
                style={{
                  width: '272px',
                  maxWidth: '85vw',
                  height: '100%',
                  padding: 'var(--fasrun-space-4) var(--fasrun-space-3)',
                  borderRight: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  boxShadow: '8px 0 24px rgba(15, 23, 42, 0.2)',
                }}
              >
                {sidebarContent}
              </aside>
              <button
                type="button"
                aria-label="关闭导航遮罩"
                onClick={() => setDrawerOpen(false)}
                style={{ flex: 1, border: 'none', backgroundColor: 'transparent', cursor: 'pointer' }}
              />
            </div>
          ) : null}

          <main
            style={{
              flex: 1,
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              padding: isMobile ? 'var(--fasrun-space-3)' : 'var(--fasrun-space-5) var(--fasrun-space-6)',
            }}
          >
            <div
              style={{
                maxWidth: '1240px',
                width: '100%',
                minWidth: 0,
                margin: '0 auto',
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 'var(--fasrun-space-4)',
              }}
            >
              {noticeBanner ? (
                <div
                  role="status"
                  data-testid="portal-notice-banner"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 14px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-info-bg)',
                    color: 'var(--fasrun-color-info)',
                    fontSize: '13px',
                  }}
                >
                  <span>{noticeBanner}</span>
                  <Button variant="ghost" aria-label="关闭提示" onClick={() => setNoticeBanner(null)}>
                    <X size={14} aria-hidden="true" />
                  </Button>
                </div>
              ) : null}

              {resolution.status === 'ok' ? (
                resolution.page.render(ctx)
              ) : resolution.status === 'forbidden' ? (
                <section role="alert" data-testid="page-forbidden">
                  <h1>无权限访问</h1>
                  <p>当前角色缺少访问「{resolution.page.title}」所需的权限。</p>
                </section>
              ) : (
                <WorkbenchHomePage state={scopedState} actions={actions} onNavigate={navigate} />
              )}
            </div>
          </main>
        </div>

        {/* Bottom Global Status Bar (Role-gated per 1.6 Figma & R-platform-019) */}
        {showStatusBar ? (
          <footer
            data-testid="global-status-bar"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--fasrun-space-3)',
              padding: '8px var(--fasrun-space-4)',
              borderTop: '1px solid var(--fasrun-color-border)',
              backgroundColor: 'var(--fasrun-color-surface)',
              fontSize: '12px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <span>
              当前范围：{scopedState.orgName} / {scopedState.teamName}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <span data-testid="status-bar-pending-count">
                待我处理：
                <TabularNumber value={pendingTodoCount} />
              </span>
              <span data-testid="status-bar-active-works">
                活跃工作：
                <TabularNumber value={activeWorkCount} />
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Server size={13} aria-hidden="true" />
                <span>
                  执行节点在线：
                  <TabularNumber value={onlineNodeCount} /> / <TabularNumber value={scopedState.nodes.length} />
                </span>
              </span>
            </div>
          </footer>
        ) : null}

        {/* B18 Command Palette Modal */}
        <CommandPaletteModal
          open={commandPaletteOpen}
          state={scopedState}
          actions={actions}
          canCreateWork={showCreateWork}
          onClose={() => setCommandPaletteOpen(false)}
          onNavigate={navigate}
          onSubmitFullSearch={(q) => {
            setSearchQuery(q);
            navigate('/search');
          }}
          onCreateWork={handleCreateWork}
        />

        {/* B7 Assistant Placeholder Drawer */}
        <AssistantPlaceholderDrawer
          open={assistantOpen}
          currentPageTitle={currentPageTitle}
          onClose={() => setAssistantOpen(false)}
        />
      </div>
    </FasrunThemeProvider>
  );
}
