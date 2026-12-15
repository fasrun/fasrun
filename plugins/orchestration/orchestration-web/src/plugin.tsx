// @fasrun/plugin-orchestration-web frontend plugin manifest registering B3/B4/B5 & C1 (SF-7 T009, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminDispatchPage } from './AdminDispatchPage.js';
import { ExecutionDetailPage } from './ExecutionDetailPage.js';
import type { ExecutionEventSubscriber, OrchestrationActions, OrchestrationStateSnapshot } from './types.js';
import { WorkDetailPage, type WorkDetailTabKey } from './WorkDetailPage.js';
import { WorkListPage } from './WorkListPage.js';

export interface CreateOrchestrationWebPluginOptions {
  readonly getState: () => OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
  readonly getSelectedWorkId?: () => string | null;
  readonly getSelectedWorkTab?: () => WorkDetailTabKey;
  readonly getSelectedExecutionId?: () => string | null;
  readonly subscribeExecutionEvents?: ExecutionEventSubscriber;
  readonly sseStreamUrl?: string;
}

export function createOrchestrationWebPlugin(options: CreateOrchestrationWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.orchestration',
    displayName: '工作编排与总控调度',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'orchestration.nav.works',
        surface: 'workbench',
        group: 'main',
        label: '工作列表',
        path: '/works',
        order: 5,
        requiredPermissions: ['work.view'],
        badgeCount: () =>
          options.getState().works.filter((w) => w.status !== 'completed' && w.status !== 'cancelled').length,
      }),
      createNavItemExtension({
        id: 'orchestration.nav.admin.dispatch',
        surface: 'admin',
        group: 'main',
        label: '总控调度',
        path: '/admin/dispatch',
        order: 10,
        requiredPermissions: ['dispatch.view'],
        badgeCount: () => options.getState().dispatchQueue.length,
      }),
      createPageExtension({
        id: 'orchestration.page.works',
        surface: 'workbench',
        path: '/works',
        title: '工作列表',
        requiredPermissions: ['work.view'],
        render: () => <WorkListPage state={options.getState()} actions={options.actions} />,
      }),
      createPageExtension({
        id: 'orchestration.page.work_detail',
        surface: 'workbench',
        path: '/works/detail',
        title: '工作详情',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <WorkDetailPage
            state={options.getState()}
            actions={options.actions}
            workId={options.getSelectedWorkId?.() ?? null}
            initialTab={options.getSelectedWorkTab?.() ?? 'spec'}
            canReadDataRef={ctx.hasPermission('work.view')}
            onBackToList={() => ctx.navigate('/works')}
          />
        ),
      }),
      createPageExtension({
        id: 'orchestration.page.execution_detail',
        surface: 'workbench',
        path: '/executions/detail',
        title: '执行详情',
        requiredPermissions: ['work.view'],
        render: () => (
          <ExecutionDetailPage
            state={options.getState()}
            actions={options.actions}
            executionId={options.getSelectedExecutionId?.() ?? null}
            {...(options.subscribeExecutionEvents ? { subscribeEvents: options.subscribeExecutionEvents } : {})}
            {...(options.sseStreamUrl ? { sseStreamUrl: options.sseStreamUrl } : {})}
          />
        ),
      }),
      createPageExtension({
        id: 'orchestration.page.admin.dispatch',
        surface: 'admin',
        path: '/admin/dispatch',
        title: '总控调度',
        requiredPermissions: ['dispatch.view'],
        render: () => <AdminDispatchPage state={options.getState()} actions={options.actions} />,
      }),
    ],
  });
}
