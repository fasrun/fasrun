// Deterministic execution scope & task test-case checker (`spec.check_execution_scope@1.0.0`) (SF-6 T009, D-9, R-spec-008).
import type { StepCatalogEntry } from '@fasrun/plugin-orchestration-node';
import { matchesFasfilePathPattern, readSharedFilesFromConfig, type FasfileDocument } from '@fasrun/plugin-spec-common';
import type { FasfileBaselineService } from './fasfile-service.js';

export interface ForbiddenPathHit {
  readonly file: string;
  readonly matchedPattern: string;
}

export interface ExecutionScopeCheckInput {
  /** PR changed (added/modified/deleted) repository-relative file paths. */
  readonly changedFiles: readonly string[];
  /** Task-declared allowed modification scope patterns (e.g. `plugins/spec/`, `apps/fasrun-core-svc/`). */
  readonly allowedPaths: readonly string[];
  /** Repository-level shared allowlist from `fasrun.yaml` (`shared_files` / `shared_allowed_paths`). */
  readonly sharedAllowedPaths?: readonly string[];
  /** Optional raw `fasrun.yaml` text; when provided, its shared files are merged into `sharedAllowedPaths`. */
  readonly fasrunYaml?: string;
  /** Baseline `Fasfile.forbidden_paths` patterns; ALWAYS take precedence over `allowedPaths` and `sharedAllowedPaths`. */
  readonly forbiddenPaths?: readonly string[];
  /** Optional parsed baseline `Fasfile` document whose `forbidden_paths` are enforced. */
  readonly fasfile?: FasfileDocument;
  /** Task-declared test case IDs (e.g. `['TC-SPC-002']`) that MUST appear in PR test files. */
  readonly expectedTestCases?: readonly string[];
  /** Map of PR test file path -> UTF-8 source contents. */
  readonly testFiles?: Readonly<Record<string, string>>;
  /** Optional full map of changed file path -> UTF-8 source contents (test files auto-selected via `isTestFilePath`). */
  readonly changedFileContents?: Readonly<Record<string, string>>;
}

export interface ExecutionScopeCheckResult {
  readonly ok: boolean;
  readonly forbiddenHits: readonly ForbiddenPathHit[];
  readonly outOfScopeFiles: readonly string[];
  readonly missingTestCases: readonly string[];
  readonly sharedAllowedHits: readonly string[];
  readonly matchedTestCases: Readonly<Record<string, readonly string[]>>;
  readonly checkedFilesCount: number;
  readonly summary: string;
}

const TEST_FILE_PATTERN = /(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec|int\.test|e2e\.test)\.[cm]?[jt]sx?$/i;

/** Returns true when a repo-relative path represents a test file eligible to satisfy `TC-*` declarations. */
export function isTestFilePath(filePath: string): boolean {
  const normalized = filePath.replaceAll('\\', '/').replace(/^\.\//, '');
  return TEST_FILE_PATTERN.test(normalized);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeFilePath(filePath: string): string {
  return filePath.replaceAll('\\', '/').replace(/^\.\//, '');
}

/**
 * Pure, deterministic evaluator for `spec.check_execution_scope@1.0.0` (D-9, R-spec-008):
 * 1) Blocks any changed file touching `Fasfile.forbidden_paths` (highest priority);
 * 2) Rejects any changed file matching neither task `allowedPaths` nor `fasrun.yaml` `sharedAllowedPaths`;
 * 3) Verifies every task-declared `TC-*` ID appears as a whole token inside at least one PR test file.
 */
export function evaluateExecutionScope(input: ExecutionScopeCheckInput): ExecutionScopeCheckResult {
  const forbiddenPatterns = [...(input.forbiddenPaths ?? []), ...(input.fasfile?.forbidden_paths ?? [])];
  const sharedPatterns = [
    ...(input.sharedAllowedPaths ?? []),
    ...(input.fasrunYaml ? readSharedFilesFromConfig(input.fasrunYaml) : []),
  ];

  const forbiddenHits: ForbiddenPathHit[] = [];
  const outOfScopeFiles: string[] = [];
  const sharedAllowedHits: string[] = [];

  for (const rawFile of input.changedFiles) {
    const file = normalizeFilePath(rawFile);
    if (!file) continue;

    // 1. Forbidden paths ALWAYS win, even if also matched by allowedPaths or sharedAllowedPaths.
    const forbiddenPattern = forbiddenPatterns.find((pattern) => matchesFasfilePathPattern(file, pattern));
    if (forbiddenPattern !== undefined) {
      forbiddenHits.push({ file, matchedPattern: forbiddenPattern });
      continue;
    }

    // 2. Task allowedPaths or fasrun.yaml sharedAllowedPaths.
    const inTaskScope = input.allowedPaths.some((pattern) => matchesFasfilePathPattern(file, pattern));
    if (inTaskScope) {
      continue;
    }
    const inSharedScope = sharedPatterns.some((pattern) => matchesFasfilePathPattern(file, pattern));
    if (inSharedScope) {
      sharedAllowedHits.push(file);
      continue;
    }

    outOfScopeFiles.push(file);
  }

  // 3. Collect PR test files and verify every declared TC-* ID appears as a whole token.
  const combinedTestFiles = new Map<string, string>();
  if (input.testFiles) {
    for (const [path, content] of Object.entries(input.testFiles)) {
      combinedTestFiles.set(normalizeFilePath(path), content);
    }
  }
  if (input.changedFileContents) {
    for (const [path, content] of Object.entries(input.changedFileContents)) {
      const normalized = normalizeFilePath(path);
      if (isTestFilePath(normalized) && !combinedTestFiles.has(normalized)) {
        combinedTestFiles.set(normalized, content);
      }
    }
  }

  const matchedTestCases: Record<string, string[]> = {};
  const missingTestCases: string[] = [];
  const expectedCases = input.expectedTestCases ?? [];

  for (const rawTcId of expectedCases) {
    const tcId = rawTcId.trim();
    if (!tcId) continue;
    const tokenRe = new RegExp(`(?:^|[^A-Za-z0-9_-])${escapeRegExp(tcId)}(?:$|[^A-Za-z0-9_-])`);
    const matchedFiles: string[] = [];
    for (const [testPath, content] of combinedTestFiles.entries()) {
      if (tokenRe.test(content)) {
        matchedFiles.push(testPath);
      }
    }
    if (matchedFiles.length > 0) {
      matchedTestCases[tcId] = matchedFiles.sort();
    } else {
      missingTestCases.push(tcId);
    }
  }

  const ok = forbiddenHits.length === 0 && outOfScopeFiles.length === 0 && missingTestCases.length === 0;
  const summaryParts: string[] = [];
  if (ok) {
    summaryParts.push(
      `Execution scope check passed (${String(input.changedFiles.length)} file(s), ${String(expectedCases.length)} test case(s)).`,
    );
  } else {
    if (forbiddenHits.length > 0) {
      summaryParts.push(
        `Forbidden path hits: ${forbiddenHits.map((h) => `${h.file} (${h.matchedPattern})`).join(', ')}`,
      );
    }
    if (outOfScopeFiles.length > 0) {
      summaryParts.push(`Out-of-scope files: ${outOfScopeFiles.join(', ')}`);
    }
    if (missingTestCases.length > 0) {
      summaryParts.push(`Missing test cases: ${missingTestCases.join(', ')}`);
    }
  }

  return {
    ok,
    forbiddenHits,
    outOfScopeFiles,
    missingTestCases,
    sharedAllowedHits,
    matchedTestCases,
    checkedFilesCount: input.changedFiles.length,
    summary: summaryParts.join('; '),
  };
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function asStringRecord(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

/** Creates the deterministic orchestration system step `spec.check_execution_scope@1.0.0` (D-9, R-spec-008). */
export function createCheckExecutionScopeStepEntry(
  getFasfileService?: () => FasfileBaselineService | undefined,
): StepCatalogEntry {
  return {
    key: 'spec.check_execution_scope',
    version: '1.0.0',
    kind: 'system',
    description:
      'Deterministically verifies PR changed files against task allowedPaths, fasrun.yaml sharedAllowedPaths, baseline Fasfile forbidden_paths, and required TC-* test case IDs.',
    deterministic: true,
    requiredPermissions: ['spec.read'],
    async execute(ctx) {
      const changedFiles = asStringArray(ctx.inputs['changedFiles']);
      const allowedPaths = asStringArray(ctx.inputs['allowedPaths']);
      const sharedAllowedPaths = asStringArray(ctx.inputs['sharedAllowedPaths']);
      const expectedTestCases = asStringArray(ctx.inputs['expectedTestCases']);
      const fasrunYaml = typeof ctx.inputs['fasrunYaml'] === 'string' ? ctx.inputs['fasrunYaml'] : undefined;
      const explicitForbidden = asStringArray(ctx.inputs['forbiddenPaths']);
      const testFiles = asStringRecord(ctx.inputs['testFiles']);
      const changedFileContents = asStringRecord(ctx.inputs['changedFileContents']);

      let fasfile = ctx.inputs['fasfile'] as FasfileDocument | undefined;
      if (!fasfile && explicitForbidden.length === 0 && getFasfileService) {
        const baseline = await getFasfileService()?.getWorkBaselineFasfile(ctx.orgId, ctx.workId);
        fasfile = baseline?.fasfile;
      }

      const result = evaluateExecutionScope({
        changedFiles,
        allowedPaths,
        ...(sharedAllowedPaths.length > 0 ? { sharedAllowedPaths } : {}),
        ...(fasrunYaml !== undefined ? { fasrunYaml } : {}),
        ...(explicitForbidden.length > 0 ? { forbiddenPaths: explicitForbidden } : {}),
        ...(fasfile ? { fasfile } : {}),
        ...(expectedTestCases.length > 0 ? { expectedTestCases } : {}),
        ...(testFiles ? { testFiles } : {}),
        ...(changedFileContents ? { changedFileContents } : {}),
      });

      return {
        outputs: {
          ok: result.ok,
          forbiddenHits: result.forbiddenHits,
          outOfScopeFiles: result.outOfScopeFiles,
          missingTestCases: result.missingTestCases,
          sharedAllowedHits: result.sharedAllowedHits,
          matchedTestCases: result.matchedTestCases,
          summary: result.summary,
        },
        metadata: {
          checkedFilesCount: result.checkedFilesCount,
          violationCount: result.forbiddenHits.length + result.outOfScopeFiles.length + result.missingTestCases.length,
        },
      };
    },
  };
}
