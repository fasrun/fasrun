// @fasrun/plugin-orchestration-web frontend plugin manifest registering B3/B4/B5 & C1 (SF-7 T009, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { OrgExecutionPolicyPage, type OrgPolicyProps } from './OrgExecutionPolicyPage.js';
import { TeamExecutionPolicyPage, type PolicyProps } from './TeamExecutionPolicyPage.js';
import { AdminMergeRulesPage, type AdminMergeRulesPageProps } from './AdminMergeRulesPage.js';
import { AdminProactiveWorkPage, type AdminProactiveWorkPageProps } from './AdminProactiveWorkPage.js';
import {
  CreateWorkPage,
  type CreateWorkFormValues,
  type CreateWorkRepoOption,
  type CreateWorkTeamOption,
} from './CreateWorkPage.js';
import { ExecutionDetailPage } from './ExecutionDetailPage.js';
import type { ExecutionEventSubscriber, OrchestrationActions, OrchestrationStateSnapshot } from './types.js';
import { WorkDetailPage, type WorkDetailTabKey } from './WorkDetailPage.js';
import type { WorkDecision } from './WorkListPanels.js';
import { WorkListPage } from './WorkListPage.js';

export interface CreateOrchestrationWebPluginOptions {
  readonly getState: () => OrchestrationStateSnapshot;
  readonly actions: OrchestrationActions;
  readonly getWorkDecision?: (memberId: string, workId: string) => WorkDecision | undefined;
  readonly getPendingWorkIds?: (memberId: string) => readonly string[];
  readonly getSelectedWorkId?: () => string | null;
  readonly getSelectedWorkTab?: () => WorkDetailTabKey;
  readonly getSelectedExecutionId?: () => string | null;
  readonly subscribeExecutionEvents?: ExecutionEventSubscriber;
  readonly sseStreamUrl?: string;
  readonly getCreateWorkTeams?: () => readonly CreateWorkTeamOption[];
  readonly getCreateWorkRepos?: () => readonly CreateWorkRepoOption[];
  readonly onCreateWorkSubmit?: (values: CreateWorkFormValues) => void;
  readonly getOrgExecutionPolicyProps?: () => Omit<OrgPolicyProps, 'navigate'>;
  readonly getExecutionPolicyProps?: () => Omit<PolicyProps, 'teamId' | 'navigate'>;
  readonly getProactiveProps?: () => AdminProactiveWorkPageProps;
  readonly getMergeRulesProps?: () => AdminMergeRulesPageProps;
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
        label: '我的工作',
        path: '/works',
        order: 5,
        requiredPermissions: ['work.view'],
        badgeCount: () =>
          options.getState().works.filter((w) => w.status !== 'completed' && w.status !== 'cancelled').length,
      }),
      createNavItemExtension({
        id: 'orchestration.nav.admin.execution-governance',
        surface: 'admin',
        group: 'main',
        label: '组织执行策略',
        path: '/admin/execution-governance',
        order: 10,
        requiredPermissions: ['execution-governance.view'],
      }),
      createPageExtension({
        id: 'orchestration.page.admin.execution-governance',
        surface: 'admin',
        title: '组织执行策略',
        path: '/admin/execution-governance',
        requiredPermissions: ['execution-governance.view'],
        render: (ctx) => (
          <OrgExecutionPolicyPage
            key={JSON.stringify([ctx.orgId, ctx.memberId])}
            navigate={(path) => ctx.navigate(path)}
            {...options.getOrgExecutionPolicyProps?.()}
          />
        ),
      }),
      createNavItemExtension({
        id: 'orchestration.nav.admin.execution-policy',
        surface: 'admin',
        group: 'main',
        label: '执行策略',
        path: '/admin/execution-policy',
        order: 10,
        requiredPermissions: ['execution-policy.view'],
      }),
      createPageExtension({
        id: 'orchestration.page.works',
        surface: 'workbench',
        path: '/works',
        title: '我的工作',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <WorkListPage
            shellShortcuts
            {...(ctx.hasPermission('work.create') ? { onCreateWork: () => ctx.navigate('/works/new') } : {})}
            key={JSON.stringify([ctx.memberId, ctx.orgId, ctx.teamId])}
            state={options.getState()}
            actions={options.actions}
            memberName={ctx.memberDisplayName}
            getDecision={(id) =>
              ctx.hasPermission('work.create') ? options.getWorkDecision?.(ctx.memberId, id) : undefined
            }
            canViewLogs={ctx.hasPermission('observe.view')}
            pendingIds={options.getPendingWorkIds?.(ctx.memberId) ?? []}
            canViewCost={ctx.hasPermission('cost.view')}
            openTodos={() => ctx.navigate('/todos')}
          />
        ),
      }),
      createPageExtension({
        id: 'orchestration.page.works.new',
        surface: 'workbench',
        path: '/works/new',
        title: '发起工作',
        requiredPermissions: ['work.create'],
        render: (ctx) => (
          <CreateWorkPage
            orgName={options.getState().orgName}
            teams={
              options.getCreateWorkTeams?.() ?? [
                { teamId: 'tem_01J0XINGHE0000000000000001', teamName: '业务研发组' },
                { teamId: 'tem_01J0XINGHE0000000000000002', teamName: '平台基础组' },
                { teamId: 'tem_01J0XINGHE0000000000000003', teamName: '安全合规组' },
              ]
            }
            repos={
              options.getCreateWorkRepos?.() ?? [
                { repo: 'xinghe/trade-core', defaultProcessKey: 'std-feature-flow', defaultAutonomyLevel: 'L2' },
                { repo: 'xinghe/pay-gateway', defaultProcessKey: 'std-feature-flow', defaultAutonomyLevel: 'L2' },
                { repo: 'xinghe/portal-web', defaultProcessKey: 'fast-bugfix-flow', defaultAutonomyLevel: 'L2' },
              ]
            }
            defaultTeamId={options.getState().teamId}
            onSubmit={(values) => {
              options.onCreateWorkSubmit?.(values);
              ctx.navigate('/works');
            }}
            onCancel={() => ctx.navigate('/works')}
          />
        ),
      }),
      createPageExtension({
        id: 'orchestration.page.work_detail',
        surface: 'workbench',
        path: '/works/detail',
        title: '工作详情',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <WorkDetailPage
            key={JSON.stringify([ctx.memberId, options.getSelectedWorkId?.(), options.getSelectedWorkTab?.()])}
            hasPermission={(permission) => ctx.hasPermission(permission)}
            state={options.getState()}
            actions={options.actions}
            workId={options.getSelectedWorkId?.() ?? null}
            initialTab={options.getSelectedWorkTab?.() ?? 'spec'}
            canReadDataRef={ctx.hasPermission('work.view')}
            canViewLogs={ctx.hasPermission('observe.view')}
            canViewCost={ctx.hasPermission('cost.view')}
            getDecision={(id) =>
              ctx.hasPermission('work.create') ? options.getWorkDecision?.(ctx.memberId, id) : undefined
            }
            openTodos={() => ctx.navigate('/todos')}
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
        render: (ctx) => (
          <ExecutionDetailPage
            key={ctx.memberId}
            canIntervene={ctx.hasPermission('work.create')}
            canViewLogs={ctx.hasPermission('observe.view')}
            canViewCost={ctx.hasPermission('cost.view')}
            state={options.getState()}
            actions={options.actions}
            executionId={options.getSelectedExecutionId?.() ?? null}
            {...(options.subscribeExecutionEvents ? { subscribeEvents: options.subscribeExecutionEvents } : {})}
            {...(options.sseStreamUrl ? { sseStreamUrl: options.sseStreamUrl } : {})}
          />
        ),
      }),
      createPageExtension({
        id: 'orchestration.page.admin.execution-policy',
        surface: 'admin',
        title: '执行策略',
        path: '/admin/execution-policy',
        requiredPermissions: ['execution-policy.view'],
        render: (ctx) => (
          <TeamExecutionPolicyPage
            canViewTemplates={ctx.effectivePermissions.has('env_template.view')}
            key={JSON.stringify([ctx.orgId, ctx.teamId, ctx.memberId])}
            teamId={ctx.teamId ?? ''}
            navigate={(path) => ctx.navigate(path)}
            {...options.getExecutionPolicyProps?.()}
          />
        ),
      }),
      createNavItemExtension({
        id: 'orchestration.nav.admin.proactive',
        surface: 'admin',
        group: 'main',
        label: '主动工作',
        path: '/admin/proactive',
        order: 76,
        requiredPermissions: ['automation.manage'],
      }),
      createPageExtension({
        id: 'orchestration.page.admin.proactive',
        surface: 'admin',
        path: '/admin/proactive',
        title: '主动工作',
        requiredPermissions: ['automation.manage'],
        render: (ctx) => (
          <AdminProactiveWorkPage onNavigate={(path) => ctx.navigate(path)} {...options.getProactiveProps?.()} />
        ),
      }),
      createNavItemExtension({
        id: 'orchestration.nav.admin.proactive_governance',
        surface: 'admin',
        group: 'main',
        label: '主动工作治理',
        path: '/admin/proactive-governance',
        order: 75,
        requiredPermissions: ['automation.manage', 'member.manage'],
      }),
      createPageExtension({
        id: 'orchestration.page.admin.proactive_governance',
        surface: 'admin',
        path: '/admin/proactive-governance',
        title: '主动工作治理',
        requiredPermissions: ['automation.manage', 'member.manage'],
        render: () => <AdminProactiveWorkPage {...options.getProactiveProps?.()} governance />,
      }),
      createNavItemExtension({
        id: 'orchestration.nav.admin.merge_rules',
        surface: 'admin',
        group: 'main',
        label: '风险分级合并',
        path: '/admin/merge-rules',
        order: 82,
        requiredPermissions: ['merge.auto_rule'],
      }),
      createPageExtension({
        id: 'orchestration.page.admin.merge_rules',
        surface: 'admin',
        path: '/admin/merge-rules',
        title: '风险分级合并',
        requiredPermissions: ['merge.auto_rule'],
        render: (ctx) => (
          <AdminMergeRulesPage
            onNavigate={(path) => ctx.navigate(path)}
            orgName={options.getState().orgName}
            currentActorName={ctx.memberDisplayName}
            {...(options.getMergeRulesProps?.() ?? {})}
          />
        ),
      }),
    ],
  });
}
