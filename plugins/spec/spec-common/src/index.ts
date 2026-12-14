// Shared contracts and pure spec validation functions of the spec plugin (tech plan 2.1, SF-1 D-11).
export const PLUGIN_ID = 'spec' as const;

export { archiveSpecs, type ArchiveSpecOptions, type ArchiveSpecResult } from './archive.js';
export {
  AutonomyLevelSchema,
  buildFasfileConstraintsSummary,
  FasfileReviewRuleSchema,
  FasfileSchema,
  FasfileSecurityOverridesSchema,
  matchesFasfilePathPattern,
  matchFasfileReviewRules,
  matchPreConfirmDomains,
  parseAndValidateFasfile,
  PreConfirmDomainRuleSchema,
  type AutonomyLevel,
  type FasfileDocument,
  type FasfileReviewRule,
  type FasfileSecurityOverrides,
  type FasfileValidationIssue,
  type FasfileValidationResult,
  type OrgSecurityPolicyBaseline,
  type PreConfirmDomainMatchResult,
  type PreConfirmDomainRule,
} from './fasfile.js';
export {
  DESIGN_ITEM_ID_RE,
  parseDesignDoc,
  parseRequirementsDoc,
  parseSpecConfig,
  parseSpecFile,
  parseTasksDoc,
  REQUIREMENT_ID_RE,
  SCENARIO_ID_RE,
  TASK_ID_RE,
  USER_STORY_ID_RE,
} from './parser.js';
export {
  readSharedFilesFromConfig,
  readSpecRootFromConfig,
  SUPPORTED_REPO_CONFIG_VERSION,
  validateRepoConfig,
  type RepoConfigKind,
} from './repo-config.js';
export {
  SpecErrorCodes,
  type ParsedDesignDoc,
  type ParsedDesignItem,
  type ParsedRename,
  type ParsedRequirement,
  type ParsedRequirementsDoc,
  type ParsedScenario,
  type ParsedSpecFile,
  type ParsedTask,
  type ParsedTasksDoc,
  type ParsedUserStory,
  type SpecConfig,
  type SpecErrorCode,
  type SpecSection,
  type SpecValidationError,
  type SpecValidationResult,
} from './types.js';
export {
  ChangeProposalStatusSchema,
  SpecDrafterInputSchema,
  SpecDrafterOutputSchema,
  SpecLayerKindSchema,
  SpecLayerStatusSchema,
  type ChangeProposalRecord,
  type ChangeProposalStatus,
  type CurrentSpecIndexRecord,
  type SpecDrafterInput,
  type SpecDrafterOutput,
  type SpecLayerKind,
  type SpecLayerRecord,
  type SpecLayerStatus,
} from './models.js';
export { validateSpecs } from './validate.js';
