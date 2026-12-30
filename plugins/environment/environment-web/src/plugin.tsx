// @fasrun/plugin-environment-web frontend plugin manifest registering C3 Machine & Execution Nodes (SF-7 T009, D-8).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { AdminEnvTemplatesPage, XINGHE_ENV_TEMPLATES, type EnvTemplateAdminItem } from './AdminEnvTemplatesPage.js';
import { AdminNodesPage } from './AdminNodesPage.js';
import { MemberMachinesPage, XINGHE_MEMBER_OWNED_MACHINES, type MemberMachineItem } from './MemberMachinesPage.js';
import type { EnvironmentNodesStateSnapshot } from './types.js';

export interface CreateEnvironmentWebPluginOptions {
  readonly getState: () => EnvironmentNodesStateSnapshot;
  readonly onOpenNodeGovernance?: () => void;
  readonly getMemberMachines?: () => readonly MemberMachineItem[];
  readonly getEnvTemplates?: () => readonly EnvTemplateAdminItem[];
  readonly onBumpEnvTemplateVersion?: (templateId: string) => void;
  readonly availableTeams?: readonly string[];
  readonly onUpdateMemberMachine?: (
    nodeId: string,
    patch: {
      readonly servedTeams: readonly string[];
      readonly enabledCallModes: readonly ('personal_subscription' | 'team_api')[];
    },
  ) => void;
}

export function createEnvironmentWebPlugin(options: CreateEnvironmentWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.environment',
    displayName: '执行环境与节点池',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'environment.nav.machines',
        surface: 'workbench',
        group: 'library',
        label: '执行节点',
        path: '/machines',
        order: 40,
        requiredPermissions: ['work.view'],
      }),
      createNavItemExtension({
        id: 'environment.nav.admin.nodes',
        surface: 'admin',
        group: 'main',
        label: '机器与执行节点',
        path: '/admin/nodes',
        order: 30,
        requiredPermissions: ['node.view'],
        badgeCount: () =>
          options.getState().nodes.filter((n) => n.status === 'offline' || n.status === 'incompatible').length,
      }),
      createNavItemExtension({
        id: 'environment.nav.admin.templates',
        surface: 'admin',
        group: 'main',
        label: '执行环境与模板',
        path: '/admin/env-templates',
        order: 80,
        requiredPermissions: ['env_template.view'],
        badgeCount: () => (options.getEnvTemplates?.() ?? XINGHE_ENV_TEMPLATES).length,
      }),
      createPageExtension({
        id: 'environment.page.machines',
        surface: 'workbench',
        path: '/machines',
        title: '执行节点',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <MemberMachinesPage
            {...(ctx.hasPermission('node.view')
              ? { onOpenNodeGovernance: options.onOpenNodeGovernance ?? (() => ctx.navigate('/admin/team/nodes')) }
              : {})}
            orgName={options.getState().orgName}
            memberDisplayName={ctx.memberDisplayName}
            availableTeams={options.availableTeams ?? ['平台研发组', '业务研发组', '基础设施与运维组']}
            machines={options.getMemberMachines?.() ?? XINGHE_MEMBER_OWNED_MACHINES}
            {...(options.onUpdateMemberMachine ? { onUpdateMachine: options.onUpdateMemberMachine } : {})}
          />
        ),
      }),
      createPageExtension({
        id: 'environment.page.admin.nodes',
        surface: 'admin',
        path: '/admin/nodes',
        title: '机器与执行节点',
        requiredPermissions: ['node.view'],
        render: (ctx) => <AdminNodesPage state={options.getState()} onNavigate={(path) => ctx.navigate(path)} />,
      }),
      createPageExtension({
        id: 'environment.page.admin.templates',
        surface: 'admin',
        path: '/admin/env-templates',
        title: '执行环境与模板',
        requiredPermissions: ['env_template.view'],
        render: () => (
          <AdminEnvTemplatesPage
            orgName={options.getState().orgName}
            templates={options.getEnvTemplates?.() ?? XINGHE_ENV_TEMPLATES}
            {...(options.onBumpEnvTemplateVersion ? { onBumpTemplateVersion: options.onBumpEnvTemplateVersion } : {})}
          />
        ),
      }),
    ],
  });
}
