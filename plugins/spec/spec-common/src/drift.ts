// Current-spec catalog traceability & three-source drift detection contracts (SF-8 T006, D-6, R-spec-009, TC-SPC-001).
import type { SpecLifecycle } from './lifecycle.js';
import { z } from 'zod';

export const DRIFT_SOURCE_KINDS = ['missing_test_trace', 'untracked_spec_change', 'periodic_agent_audit'] as const;
export type DriftSourceKind = (typeof DRIFT_SOURCE_KINDS)[number];

export const DRIFT_SEVERITIES = ['low', 'medium', 'high'] as const;
export type DriftSeverity = (typeof DRIFT_SEVERITIES)[number];

export const DRIFT_STATUSES = ['open', 'work_created', 'dismissed', 'resolved'] as const;
export type DriftStatus = (typeof DRIFT_STATUSES)[number];

export type ScenarioTraceStatus = 'covered' | 'missing' | 'failing';

export interface SpecDriftFinding {
  readonly driftCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly capability: string;
  readonly sourceKind: DriftSourceKind;
  readonly severity: DriftSeverity;
  readonly status: DriftStatus;
  readonly requirementId: string | null;
  readonly scenarioId: string | null;
  readonly title: string;
  readonly summary: string;
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly fixWorkKey?: string | null;
  readonly linkedWorkId: string | null;
  readonly detectedAt: string;
  readonly resolvedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface SpecCatalogScenario {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly traceStatus: ScenarioTraceStatus;
  readonly testCaseIds: readonly string[];
  readonly testFiles: readonly string[];
}

export interface SpecCatalogRequirement {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly scenarios: readonly SpecCatalogScenario[];
}

export interface SpecCatalogCapability {
  readonly capability: string;
  readonly specPath: string;
  readonly coveredPaths: readonly string[];
  readonly requirements: readonly SpecCatalogRequirement[];
  readonly coveredScenarioCount: number;
  readonly totalScenarioCount: number;
  readonly openDriftCount: number;
}

export interface SpecRepoSummary {
  repo: string;
  teamId: string | null;
  capabilityCount: number;
  requirementCount: number;
  scenarioCount: number;
  coveredScenarioCount: number;
  traceVerified: boolean;
  openDriftCount: number;
  highDriftCount?: number;
  passingScenarios?: number;
  failingScenarios?: number;
  mainlineFailed?: boolean;
  workCreatedDriftCount: number;
  lastSyncedAt: string | null;
}

export interface SpecSearchHit {
  repo: string;
  capability: string;
  requirementId: string;
  title: string;
  specPath: string;
  snippet: string;
}

/** A repository workflow result, never evidence that any individual scenario passed. */
export interface MainlineCheck {
  revision: string;
  runAt: string;
  status: 'success' | 'failure' | 'running';
  runId: number;
}

export interface SpecCatalogResponse {
  readonly preConfirmCapabilities?: readonly string[];
  readonly mainline?: MainlineCheck;
  readonly branch?: string;
  readonly lifecycle?: SpecLifecycle;
  readonly traceVerified: boolean;
  readonly repo: string;
  readonly capabilities: readonly SpecCatalogCapability[];
  readonly totalRequirements: number;
  readonly totalScenarios: number;
  readonly coveredScenarios: number;
  readonly openDriftCount: number;
}

export const TestTraceEntrySchema = z
  .object({
    file: z.string().min(1),
    scenarioIds: z.array(z.string().min(1)).default([]),
    testCaseIds: z.array(z.string().min(1)).default([]),
    passed: z.boolean().default(true),
  })
  .strict();

export type TestTraceEntry = z.infer<typeof TestTraceEntrySchema>;

export const MergedCommitRecordSchema = z
  .object({
    author: z.string().trim().max(200).optional(),
    additions: z.number().int().nonnegative().optional(),
    deletions: z.number().int().nonnegative().optional(),
    sha: z.string().min(4).max(64),
    message: z.string().min(1).max(500),
    files: z.array(z.string().min(1)),
    linkedChangeDir: z.string().min(1).nullable().optional(),
  })
  .strict();

export type MergedCommitRecord = z.infer<typeof MergedCommitRecordSchema>;

export const PeriodicAuditMismatchSchema = z
  .object({
    capability: z.string().min(1),
    requirementId: z.string().min(1).nullable().optional(),
    scenarioId: z.string().min(1).nullable().optional(),
    severity: z.enum(DRIFT_SEVERITIES).default('medium'),
    title: z.string().min(1).max(240),
    summary: z.string().min(1).max(2000),
    evidence: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export type PeriodicAuditMismatch = z.infer<typeof PeriodicAuditMismatchSchema>;

export const RunDriftScanInputSchema = z
  .object({
    repo: z.string().trim().min(1).max(256),
    /** Map of `specs/<capability>/spec.md` relative paths -> markdown content. */
    specFiles: z.record(z.string(), z.string()),
    /** Optional raw test file sources to automatically extract `R-*-*.S*` & `TC-*` annotations. */
    testFileSources: z.record(z.string(), z.string()).optional(),
    /** Optional structured test trace entries (including pass/fail status). */
    testTraces: z.array(TestTraceEntrySchema).optional(),
    /** Merged main-branch commits checked for untracked changes inside declared `coveredPaths`. */
    mergedCommits: z.array(MergedCommitRecordSchema).optional(),
    /** Optional pre-supplied weekly periodic agent audit findings (or computed by injected agent runner). */
    periodicAuditMismatches: z.array(PeriodicAuditMismatchSchema).optional(),
    /** Whether to invoke the periodic agent audit step (`spec.drift_check@1.0.0`). */
    runPeriodicAudit: z.boolean().default(true),
  })
  .strict();

// HTTP may reference a synchronized snapshot. The engine always receives resolved inputs.
export const ScanRepoRequestSchema = RunDriftScanInputSchema.extend({
  specFiles: RunDriftScanInputSchema.shape.specFiles.optional(),
  includePeriodicAudit: z.boolean().optional(),
});
export type RunDriftScanInput = z.infer<typeof RunDriftScanInputSchema>;

export const CreateDriftFixWorkInputSchema = z
  .object({
    confirmed: z.boolean(),
    teamId: z.string().trim().min(1),
    projectId: z.string().trim().min(1),
    callMode: z.enum(['personal_subscription', 'team_api']).default('team_api'),
    processTemplateId: z.string().trim().min(1).optional(),
    direction: z.enum(['code', 'spec', 'audit']).optional(),
    title: z.string().trim().min(1).max(300).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const CreateFixRequestSchema = CreateDriftFixWorkInputSchema.partial({ teamId: true, projectId: true });
export type CreateDriftFixWorkInput = z.infer<typeof CreateDriftFixWorkInputSchema>;

const SCENARIO_TOKEN_RE = /\bR-[a-z][a-z0-9-]*-\d{3}\.S[1-9]\d*\b/g;
const TEST_CASE_TOKEN_RE = /\bTC-[A-Z]+-\d{3}\b/g;

/** Normalizes a repository file path and checks whether it falls within any declared capability `coveredPaths`. */
export function matchesCoveredPath(filePath: string, coveredPaths: readonly string[]): boolean {
  const normalized = filePath.replaceAll('\\', '/').replace(/^\.\//, '');
  if (!normalized) return false;
  return coveredPaths.some((raw) => {
    const pattern = raw.replaceAll('\\', '/').replace(/^\.\//, '');
    if (!pattern) return false;
    if (pattern.endsWith('/')) {
      return normalized.startsWith(pattern) || normalized === pattern.slice(0, -1);
    }
    return normalized === pattern || normalized.startsWith(`${pattern}/`);
  });
}

/** Extracts `R-<cap>-<nnn>.S<n>` and `TC-<DOMAIN>-<nnn>` traceability markers from test file contents. */
export function scanTestFileTraceability(testFileSources: Readonly<Record<string, string>>): readonly TestTraceEntry[] {
  const entries: TestTraceEntry[] = [];
  for (const [file, content] of Object.entries(testFileSources)) {
    const scenarioIds = [...new Set(content.match(SCENARIO_TOKEN_RE) ?? [])];
    const testCaseIds = [...new Set(content.match(TEST_CASE_TOKEN_RE) ?? [])];
    if (scenarioIds.length > 0 || testCaseIds.length > 0) {
      entries.push({ file, scenarioIds, testCaseIds, passed: true });
    }
  }
  return entries;
}
