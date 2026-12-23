// @fasrun/plugin-spec-web: B8 Current Specs, Traceability & 3-Source Drift Findings (SF-8 T010, D-9).
export { CurrentSpecsPage, type CurrentSpecsPageProps } from './CurrentSpecsPage.js';
export { createSpecWebPlugin, type CreateSpecWebPluginOptions } from './plugin.js';
export type {
  SpecDriftFindingView,
  SpecRequirementItem,
  SpecScenarioItem,
  SpecWebActions,
  SpecWebStateSnapshot,
} from './types.js';
export {
  XINGHE_CURRENT_REQUIREMENTS,
  XINGHE_ORG_MAIN_SPEC_ID,
  XINGHE_SPEC_DRIFT_FINDINGS,
} from './xinghe-spec-data.js';
export type { CatalogSource, RepositorySpecsProps } from './types.js';
