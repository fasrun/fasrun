export { registerKnowledgeRoutes, type RegisterKnowledgeRoutesOptions } from './application/knowledge-routes.js';
export { registerM5KnowledgeRoutes, type RegisterM5KnowledgeRoutesOptions } from './application/m5-knowledge-routes.js';
export {
  buildOrUpdateCodeMapDocument,
  createCodeMapService,
  createUpdateCodeMapStepEntry,
  extractExportedSymbols,
  matchesCodeMapExcludedPath,
  queryCodeMapDocument,
  UPDATE_CODE_MAP_STEP_KEY,
  UPDATE_CODE_MAP_STEP_VERSION,
  type CodeMapService,
  type CreateCodeMapServiceOptions,
} from './application/code-map-engine.js';
export {
  createExternalContextSourceService,
  createHttpReadOnlyContextAdapter,
  externalContextSourceExtensionPoint,
  externalContextSourceServiceRef,
  type CreateExternalContextSourceServiceOptions,
  type ExternalContextAdapterQueryInput,
  type ExternalContextAdapterQueryOutput,
  type ExternalContextSourceAdapter,
  type ExternalContextSourceExtensionPoint,
  type ExternalContextSourceService,
} from './application/context-source-service.js';
export {
  createOnboardingAndRetrospectiveService,
  resolveLegacyOnboardingDeltaCompatibility,
  type CreateOnboardingAndRetrospectiveServiceOptions,
  type OnboardingAndRetrospectiveService,
} from './application/onboarding-retrospective-service.js';
export {
  createKnowledgeGovernanceService,
  type CreateKnowledgeGovernanceServiceOptions,
  type KnowledgeGovernanceService,
} from './application/knowledge-service.js';
export { createKnowledgeRepository, type KnowledgeRepository } from './infrastructure/knowledge-repository.js';
export { createM5KnowledgeRepository, type M5KnowledgeRepository } from './infrastructure/m5-knowledge-repository.js';
export { knowledgePlugin as default, knowledgePlugin } from './starter/plugin.js';
export { withOrganizationLock, bootstrapOrganizationDefaults } from './application/org-defaults-bootstrap.js';
export { cacheSnapshotTraces, repoSnapshotQuery } from './infrastructure/knowledge-repository.js';
