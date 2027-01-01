// @fasrun/plugin-knowledge-web: B9 Knowledge & Processes + B10 Repositories (SF-8 T010, D-9).
export {
  KnowledgeSection,
  KnowledgeRouteProvider,
  KnowledgeAndProcessesPage,
  type KnowledgeAndProcessesPageProps,
} from './KnowledgeAndProcessesPage.js';
export { createKnowledgeWebPlugin, type CreateKnowledgeWebPluginOptions } from './plugin.js';
export { RepositoriesPage, type RepositoriesPageProps } from './RepositoriesPage.js';
export type { CodeMapQueryResult } from '@fasrun/plugin-knowledge-common';
export type {
  FasfileCacheView,
  KnowledgeWebActions,
  KnowledgeWebStateSnapshot,
  OrgGuidelineView,
  ProcessTemplateView,
  RepoSettingView,
  RepoConnector,
  SpecTemplateView,
} from './types.js';
export {
  XINGHE_FASFILE_CACHES,
  XINGHE_ORG_GUIDELINES,
  XINGHE_PROCESS_TEMPLATES,
  XINGHE_REPO_SETTINGS,
  XINGHE_SPEC_TEMPLATES,
} from './xinghe-knowledge-data.js';
export { repositoryAddress, platformName, platforms, type RepositoryProvider } from './repository-address.js';
