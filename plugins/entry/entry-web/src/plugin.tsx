// @fasrun/plugin-entry-web frontend plugin manifest (SF-7 T008, D-8, R-entry-006).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { SearchResultsPage } from './CommandPaletteAndSearch.js';
import { NotificationsPage, type NotificationsPageProps } from './NotificationsPage.js';
import { TodoInboxPage } from './TodoInboxPage.js';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';
import { WorkbenchHomePage, type WorkbenchHomePageProps } from './WorkbenchHomePage.js';

export interface CreateEntryWebPluginOptions {
  readonly getNotificationProps?: () => Pick<NotificationsPageProps, 'admin' | 'onChange'>;
  readonly getState: () => WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly onOpenTodoWork?: (workId: string) => void;
  readonly getTodoExecution?: (workId: string) => string | undefined;
  readonly getHomeCards?: () => WorkbenchHomePageProps['cards'];
  readonly getHomeRun?: (
    workId: string,
    canViewCost: boolean,
  ) => ReturnType<NonNullable<WorkbenchHomePageProps['getRun']>>;
  readonly onHomeDirtyChange?: (dirty: boolean) => void;
  readonly getSearchReturn?: () => string;
  readonly getInitialSearchQuery?: () => string;
}

export function createEntryWebPlugin(options: CreateEntryWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.entry',
    displayName: '个人工作台与待办通知',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'entry.nav.home',
        surface: 'workbench',
        group: 'main',
        label: '工作台',
        path: '/',
        order: 1,
        requiredPermissions: ['work.view'],
      }),
      createNavItemExtension({
        id: 'entry.nav.todos',
        surface: 'workbench',
        group: 'main',
        label: '待我处理',
        path: '/todos',
        order: 2,
        requiredPermissions: ['work.view'],
        badgeCount: () => options.getState().todos.filter((t) => t.status === 'pending').length,
      }),
      createNavItemExtension({
        id: 'entry.nav.notifications',
        surface: 'workbench',
        group: 'main',
        label: '通知',
        path: '/notifications',
        order: 3,
        requiredPermissions: ['work.view'],
        badgeCount: () => options.getState().notifications.filter((n) => !n.readAt && !n.archivedAt).length,
      }),
      createNavItemExtension({
        id: 'entry.nav.search',
        surface: 'workbench',
        group: 'main',
        label: '搜索',
        path: '/search',
        order: 4,
        requiredPermissions: ['work.view'],
      }),
      createPageExtension({
        id: 'entry.page.home',
        surface: 'workbench',
        path: '/',
        title: '工作台首页',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <WorkbenchHomePage
            cards={options.getHomeCards?.()}
            getRun={(id) => options.getHomeRun?.(id, ctx.hasPermission('cost.view'))}
            memberName={ctx.memberDisplayName}
            onOpenQuickCreate={ctx.hasPermission('work.create') ? () => ctx.navigate('/works/new') : undefined}
            onDirtyChange={options.onHomeDirtyChange}
            memberId={ctx.memberId}
            state={options.getState()}
            actions={options.actions}
            onNavigate={(path) => ctx.navigate(path)}
          />
        ),
      }),
      createPageExtension({
        id: 'entry.page.todos',
        surface: 'workbench',
        path: '/todos',
        title: '待我处理',
        requiredPermissions: ['work.view'],
        render: (ctx) => {
          const state = options.getState();
          return (
            <TodoInboxPage
              onNavigate={(path) => ctx.navigate(path)}
              key={JSON.stringify([ctx.memberId, state.orgId, state.teamId])}
              state={state}
              actions={options.actions}
              memberId={ctx.memberId}
              canDecide={ctx.hasPermission('work.answer')}
              onOpenWork={options.onOpenTodoWork}
              getExecution={options.getTodoExecution}
            />
          );
        },
      }),
      createPageExtension({
        id: 'entry.page.notifications',
        surface: 'workbench',
        path: '/notifications',
        title: '通知',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <NotificationsPage
            {...options.getNotificationProps?.()}
            currentTeamId={options.getState().teamId}
            state={options.getState()}
            actions={options.actions}
            onNavigate={(path) => ctx.navigate(path)}
          />
        ),
      }),
      createPageExtension({
        id: 'entry.page.search',
        surface: 'workbench',
        path: '/search',
        title: '统一搜索',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <SearchResultsPage
            state={options.getState()}
            actions={options.actions}
            onBack={() => ctx.navigate(options.getSearchReturn?.() ?? '/')}
            key={options.getInitialSearchQuery?.()}
            initialQuery={options.getInitialSearchQuery?.() ?? ''}
            onNavigate={(path) => ctx.navigate(path)}
          />
        ),
      }),
    ],
  });
}
