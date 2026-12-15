// Shared types and error codes for spec parsing and validation (SF-1 D-11, R-spec-001, R-spec-002).
export const SpecErrorCodes = {
  ID_FORMAT: 'SPEC_ID_FORMAT',
  NO_SCENARIO: 'SPEC_NO_SCENARIO',
  MODIFIED_INCOMPLETE: 'SPEC_MODIFIED_INCOMPLETE',
  REMOVED_NO_REASON: 'SPEC_REMOVED_NO_REASON',
  OPEN_QUESTIONS: 'SPEC_OPEN_QUESTIONS',
  US_COVERAGE: 'SPEC_US_COVERAGE',
  DESIGN_MAPPING: 'SPEC_DESIGN_MAPPING',
  TASK_COVERAGE: 'SPEC_TASK_COVERAGE',
  TASK_CYCLE: 'SPEC_TASK_CYCLE',
  TASK_UNKNOWN_DEP: 'SPEC_TASK_UNKNOWN_DEP',
  SCOPE: 'SPEC_SCOPE',
} as const;

export type SpecErrorCode = (typeof SpecErrorCodes)[keyof typeof SpecErrorCodes];

export interface SpecValidationError {
  code: SpecErrorCode;
  file: string;
  line: number;
  message: string;
}

export type SpecSection = 'CURRENT' | 'ADDED' | 'MODIFIED' | 'REMOVED' | 'RENAMED';

export interface ParsedScenario {
  id: string;
  title: string;
  line: number;
  body: string;
}

export interface ParsedRequirement {
  id: string;
  title: string;
  line: number;
  body: string;
  scenarios: ParsedScenario[];
  section: SpecSection;
  reason?: string;
  migration?: string;
}

export interface ParsedRename {
  fromId: string;
  fromTitle: string;
  toId: string;
  toTitle: string;
  line: number;
}

export interface ParsedSpecFile {
  path: string;
  capability: string;
  /** Paths declared via `覆盖路径：` or `Coverage Paths:` for untracked-change drift detection (R-spec-009). */
  coveredPaths: string[];
  requirements: ParsedRequirement[];
  renames: ParsedRename[];
  malformedLines: Array<{ line: number; message: string }>;
}

export interface ParsedUserStory {
  id: string;
  title: string;
  line: number;
  requirementRefs: string[];
  invalidRefs: Array<{ token: string; line: number }>;
}

export interface ParsedRequirementsDoc {
  path: string;
  userStories: ParsedUserStory[];
  openQuestions: Array<{ line: number; text: string }>;
}

export interface ParsedDesignItem {
  id: string;
  title: string;
  line: number;
  requirementRefs: string[];
  invalidRefs: Array<{ token: string; line: number }>;
}

export interface ParsedDesignDoc {
  path: string;
  items: ParsedDesignItem[];
}

export interface ParsedTask {
  id: string;
  checked: boolean;
  parallel: boolean;
  title: string;
  line: number;
  requirementRefs: string[];
  designRefs: string[];
  dependencies: string[];
  scopes: string[];
  invalidRefs: Array<{ token: string; line: number }>;
}

export interface ParsedTasksDoc {
  path: string;
  tasks: ParsedTask[];
}

export interface SpecConfig {
  allowedPaths: string[];
}

export interface SpecValidationResult {
  ok: boolean;
  errors: SpecValidationError[];
  checkedFiles: number;
}
