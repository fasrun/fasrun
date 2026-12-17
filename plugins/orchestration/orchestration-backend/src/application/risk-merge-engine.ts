// Pure deterministic risk-scoring engine, non-negative AI delta clamping, 5 mandatory human-approval guards,
// and `orchestration.risk_score@1.0.0` deterministic system step (SF-9 T004, D-4, R-orchestration-012, TC-MRG-002, TC-MRG-003).
import {
  DEFAULT_CI_CONFIG_PATH_PATTERNS,
  type AiReviewFinding,
  type DeterministicRiskSignals,
  type MandatoryManualReason,
  type MergePrKind,
  type RepoAutonomyLevel,
} from '@fasrun/plugin-orchestration-common';
import type { StepCatalogEntry } from '@fasrun/plugin-orchestration-node';

export const RISK_SCORE_STEP_KEY = 'orchestration.risk_score';
export const RISK_SCORE_STEP_VERSION = '1.0.0';

function normalizeFilePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/^\.\//, '');
}

/** Matches a file path against a prefix, exact path, or simple glob (`*`, `**`). */
export function matchesHighRiskPattern(filePath: string, pattern: string): boolean {
  const normFile = normalizeFilePath(filePath);
  const normPattern = normalizeFilePath(pattern);
  if (!normFile || !normPattern) return false;
  if (normPattern.includes('*')) {
    let re = '^';
    for (let i = 0; i < normPattern.length; i += 1) {
      const ch = normPattern[i]!;
      if (ch === '*' && normPattern[i + 1] === '*') {
        if (normPattern[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else if (ch === '*') {
        re += '[^/]*';
      } else if (/[.+?^${}()|[\]\\]/.test(ch)) {
        re += `\\${ch}`;
      } else {
        re += ch;
      }
    }
    re += '$';
    return new RegExp(re).test(normFile);
  }
  if (normPattern.endsWith('/')) {
    return normFile === normPattern.slice(0, -1) || normFile.startsWith(normPattern);
  }
  return normFile === normPattern || normFile.startsWith(`${normPattern}/`);
}

export interface DeterministicRiskInput {
  readonly changedFiles: readonly string[];
  readonly linesChanged: number;
  readonly coverageDeltaPercent: number;
  readonly testsAddedOrModified: boolean;
  readonly highRiskPatterns: readonly string[];
}

/**
 * Pure deterministic risk floor calculator (0–100).
 * AI review can ONLY add non-negative points on top of this floor — NEVER reduce it!
 */
export function computeDeterministicRiskFloor(input: DeterministicRiskInput): DeterministicRiskSignals {
  const fileCount = input.changedFiles.length;
  const linesChanged = Math.max(0, Math.round(input.linesChanged));
  const fileScore = Math.min(20, fileCount * 2);
  const lineScore = Math.min(25, Math.floor(linesChanged / 40));

  const matchedHighRiskPaths = input.changedFiles.filter((file) =>
    input.highRiskPatterns.some((pattern) => matchesHighRiskPattern(file, pattern)),
  );
  const highRiskPathScore = matchedHighRiskPaths.length > 0 ? 45 : 0;

  const coverageScore =
    input.coverageDeltaPercent < 0 ? Math.min(20, Math.ceil(Math.abs(input.coverageDeltaPercent) * 4)) : 0;
  const missingTestScore = !input.testsAddedOrModified && fileCount > 0 ? 10 : 0;

  const deterministicFloor = Math.min(
    100,
    fileScore + lineScore + highRiskPathScore + coverageScore + missingTestScore,
  );

  return {
    fileCount,
    linesChanged,
    fileScore,
    lineScore,
    highRiskPathScore,
    coverageScore,
    missingTestScore,
    matchedHighRiskPaths,
    deterministicFloor,
  };
}

export interface AiReviewRiskAdjustment {
  readonly blockingCount: number;
  readonly warningCount: number;
  readonly infoCount: number;
  readonly aiDelta: number;
  readonly finalScore: number;
  readonly hasBlockingIssues: boolean;
  readonly countsAsHumanApproval: false;
}

/**
 * Computes non-negative AI review delta and blocking flag.
 * Guarantees:
 * - `aiDelta >= 0` (clamps any negative requested delta to 0 so AI can NEVER lower the deterministic floor!)
 * - `finalScore = min(100, deterministicFloor + aiDelta) >= deterministicFloor`
 * - `countsAsHumanApproval` is ALWAYS `false`
 */
export function evaluateAiReviewRiskAdjustment(
  deterministicFloor: number,
  aiReview: { readonly findings: readonly AiReviewFinding[]; readonly requestedScoreDelta?: number },
): AiReviewRiskAdjustment {
  let blockingCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  for (const f of aiReview.findings) {
    if (f.severity === 'blocking') blockingCount += 1;
    else if (f.severity === 'warning') warningCount += 1;
    else infoCount += 1;
  }
  const derivedDelta = warningCount * 5 + infoCount * 1;
  const rawDelta = aiReview.requestedScoreDelta !== undefined ? aiReview.requestedScoreDelta : derivedDelta;
  // Security invariant (R-orchestration-012.S1): AI delta is strictly non-negative!
  const aiDelta = Math.max(0, Math.round(rawDelta));
  const finalScore = Math.min(100, deterministicFloor + aiDelta);

  return {
    blockingCount,
    warningCount,
    infoCount,
    aiDelta,
    finalScore,
    hasBlockingIssues: blockingCount > 0,
    countsAsHumanApproval: false,
  };
}

export interface MandatoryManualGuardInput {
  readonly prKind: MergePrKind;
  readonly changedFiles: readonly string[];
  readonly isUpstreamFork: boolean;
  readonly matchedHighRiskPaths: readonly string[];
  readonly multiRepoGroup?: {
    readonly groupId: string;
    readonly peers: readonly {
      readonly repo: string;
      readonly pullNumber: number;
      readonly eligibleForAutoMerge: boolean;
    }[];
  };
  readonly repoAutonomyLevel: RepoAutonomyLevel;
  readonly taskSpecConfirmedByHuman: boolean;
  readonly allChecksPassed: boolean;
  readonly finalScore: number;
  readonly maxRiskScore: number;
  readonly ruleDisabled: boolean;
}

/**
 * Pure hard-interception guard enforcing ALL 5 unconditional mandatory manual PR classes (R-orchestration-012.S2)
 * plus L3 / task-spec confirmation / check pass / threshold checks.
 */
export function evaluateMandatoryManualGuards(input: MandatoryManualGuardInput): readonly MandatoryManualReason[] {
  const reasons: MandatoryManualReason[] = [];

  // 1. All spec PRs unconditionally require human approval
  if (input.prKind === 'spec') {
    reasons.push('spec_pr');
  }
  // 2. Any PR modifying CI workflow/pipeline configuration unconditionally requires human approval
  const touchesCiConfig = input.changedFiles.some((file) =>
    DEFAULT_CI_CONFIG_PATH_PATTERNS.some((ciPattern) => matchesHighRiskPattern(file, ciPattern)),
  );
  if (touchesCiConfig) {
    reasons.push('ci_config_modified');
  }
  // 3. Upstream fork PRs unconditionally require human approval
  if (input.isUpstreamFork) {
    reasons.push('upstream_fork_pr');
  }
  // 4. High-risk paths (Fasfile + team extraHighRiskPaths) unconditionally require human approval
  if (input.matchedHighRiskPaths.length > 0) {
    reasons.push('high_risk_path_touched');
  }
  // 5. Multi-repo PR group where ANY peer PR is ineligible forces the entire group into manual approval
  if (input.multiRepoGroup && input.multiRepoGroup.peers.some((peer) => !peer.eligibleForAutoMerge)) {
    reasons.push('multi_repo_group_ineligible');
  }

  // Additional eligibility prerequisites for auto-merge
  if (input.ruleDisabled) reasons.push('rule_disabled');
  if (input.repoAutonomyLevel !== 'L3') reasons.push('autonomy_not_l3');
  if (!input.taskSpecConfirmedByHuman) reasons.push('task_spec_unconfirmed');
  if (!input.allChecksPassed) reasons.push('checks_not_passed');
  if (input.finalScore >= input.maxRiskScore) reasons.push('score_exceeds_threshold');

  return reasons;
}

/** Creates the deterministic `orchestration.risk_score@1.0.0` system step entry for `StepCatalogRegistry`. */
export function createRiskScoreStepEntry(): StepCatalogEntry {
  return {
    key: RISK_SCORE_STEP_KEY,
    version: RISK_SCORE_STEP_VERSION,
    kind: 'system',
    deterministic: true,
    description:
      'Computes deterministic 0-100 risk floor from changed files, lines, high-risk paths, and test/coverage signals',
    execute(ctx) {
      const changedFiles = Array.isArray(ctx.inputs['changedFiles']) ? (ctx.inputs['changedFiles'] as string[]) : [];
      const linesChanged = typeof ctx.inputs['linesChanged'] === 'number' ? ctx.inputs['linesChanged'] : 0;
      const coverageDeltaPercent =
        typeof ctx.inputs['coverageDeltaPercent'] === 'number' ? ctx.inputs['coverageDeltaPercent'] : 0;
      const testsAddedOrModified =
        typeof ctx.inputs['testsAddedOrModified'] === 'boolean' ? ctx.inputs['testsAddedOrModified'] : true;
      const highRiskPatterns = Array.isArray(ctx.inputs['highRiskPatterns'])
        ? (ctx.inputs['highRiskPatterns'] as string[])
        : [];

      const signals = computeDeterministicRiskFloor({
        changedFiles,
        linesChanged,
        coverageDeltaPercent,
        testsAddedOrModified,
        highRiskPatterns,
      });
      return Promise.resolve({
        outputs: {
          deterministicFloor: signals.deterministicFloor,
          matchedHighRiskPaths: signals.matchedHighRiskPaths,
          signals,
        },
      });
    },
  };
}
