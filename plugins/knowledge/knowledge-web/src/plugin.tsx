// @fasrun/plugin-knowledge-web frontend plugin manifest registering B9 Knowledge & Processes and B10 Repositories (SF-8 T010, D-9, R-knowledge-001).
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendPluginManifest,
} from '@fasrun/frontend-plugin-api';
import { KnowledgeAndProcessesPage } from './KnowledgeAndProcessesPage.js';
import { RepositoriesPage } from './RepositoriesPage.js';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot } from './types.js';

export interface CreateKnowledgeWebPluginOptions {
  readonly getState: () => KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
}

export function createKnowledgeWebPlugin(options: CreateKnowledgeWebPluginOptions): FrontendPluginManifest {
  return createFrontendPlugin({
    id: 'fasrun.plugin.knowledge',
    displayName: '知识、工作流与仓库参数',
    version: '0.1.0',
    isBuiltIn: true,
    extensions: [
      createNavItemExtension({
        id: 'knowledge.nav.library',
        surface: 'workbench',
        group: 'library',
        label: '知识与工作流',
        path: '/knowledge',
        order: 20,
        requiredPermissions: ['work.view'],
      }),
      createNavItemExtension({
        id: 'knowledge.nav.repos',
        surface: 'workbench',
        group: 'library',
        label: '仓库',
        path: '/repos',
        order: 30,
        requiredPermissions: ['work.view'],
        badgeCount: () => options.getState().repoSettings.length,
      }),
      createPageExtension({
        id: 'knowledge.page.library',
        surface: 'workbench',
        path: '/knowledge',
        title: '知识与工作流',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <KnowledgeAndProcessesPage
            state={options.getState()}
            actions={options.actions}
            canEditKnowledge={
              ctx.hasPermission('knowledge.edit') || ctx.hasPermission('team.manage') || ctx.hasPermission('org.manage')
            }
          />
        ),
      }),
      createPageExtension({
        id: 'knowledge.page.repos',
        surface: 'workbench',
        path: '/repos',
        title: '仓库与项目参数',
        requiredPermissions: ['work.view'],
        render: (ctx) => (
          <RepositoriesPage
            state={options.getState()}
            actions={options.actions}
            canEditRepoSettings={
              ctx.hasPermission('repo.settings') || ctx.hasPermission('team.manage') || ctx.hasPermission('org.manage')
            }
          />
        ),
      }),
    ],
  });
}
