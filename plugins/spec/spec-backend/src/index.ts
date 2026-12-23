export {
  createArchivedDesignIndexService,
  type CreateArchivedDesignIndexServiceOptions,
} from './application/archived-design-index-service.js';
export {
  createArchivedDesignIndexRepository,
  type ArchivedDesignIndexRepository,
} from './infrastructure/archived-design-repository.js';
export {
  createSpecDriftCheckStepEntry,
  createSpecDriftDetectionService,
  type CreateDriftFixWorkHook,
  type CreateSpecDriftDetectionServiceOptions,
  type PeriodicDriftAuditRunner,
} from './application/drift-detection-service.js';
export {
  registerSpecRoutes,
  type RegisterSpecRoutesOptions,
  type ResolveRepoSpecSnapshotFn,
} from './application/spec-routes.js';
export {
  createCheckExecutionScopeStepEntry,
  evaluateExecutionScope,
  isTestFilePath,
  type ExecutionScopeCheckInput,
  type ExecutionScopeCheckResult,
  type ForbiddenPathHit,
} from './application/execution-scope-check.js';
export {
  createFasfileBaselineService,
  type FasfileBaselineService,
  type FasfileBaselineSnapshot,
  type SnapshotBaselineFasfileInput,
  type WorkExecutionConstraints,
} from './application/fasfile-service.js';
export {
  createSpecArchiveStepEntry,
  runSpecArchive,
  SPEC_ARCHIVE_STEP_KEY,
  SPEC_ARCHIVE_STEP_VERSION,
} from './application/spec-archive-step.js';
export {
  buildValidationFileMap,
  createSpecWorkflowService,
  registerSpecCatalogSteps,
  type DraftSpecLayerInput,
  type DraftSpecLayerResult,
  type OpenSpecPrInput,
  type OpenSpecPrResult,
  type SpecWorkflowService,
  type SyncSpecPrReviewInput,
  type SyncSpecPrReviewResult,
  type ValidateSpecDraftInput,
} from './application/spec-workflow-service.js';
export { createSpecSearchProvider, type SearchableSpecMetadata } from './application/search-provider.js';
export { createDriftFindingRepository, type DriftFindingRepository } from './infrastructure/drift-repository.js';
export { syncCurrentSpecs, createSpecRepository, type SpecRepository } from './infrastructure/spec-repository.js';
export { specOrchestrationStepsModule, specPlugin as default, specPlugin } from './starter/plugin.js';
export { createCatalogReader } from './infrastructure/catalog-reader.js';
export { lifecycleStore } from './infrastructure/lifecycle.js';
