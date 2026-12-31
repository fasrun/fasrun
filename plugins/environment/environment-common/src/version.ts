// Semantic version policy evaluator for FASRUN-NODE-SVC compatibility checks (SF-6 T001, D-1, R-environment-001.S2, TC-ENVIRONMENT-002).

export interface NodeVersionPolicy {
  readonly recommendedVersion?: string;
  readonly minSupportedVersion: string;
  readonly maxSupportedVersion?: string;
}

export type NodeVersionCheckResult =
  | {
      readonly compatible: true;
      readonly nodeVersion: string;
    }
  | {
      readonly compatible: false;
      readonly nodeVersion: string;
      readonly reason: 'invalid_version' | 'below_minimum' | 'above_maximum';
      readonly upgradeHint: string;
    };

export const DEFAULT_NODE_VERSION_POLICY: NodeVersionPolicy = {
  minSupportedVersion: '0.1.0',
  maxSupportedVersion: '2.0.0',
};

interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease?: string;
}

const SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/;

export function parseSemver(raw: string): ParsedSemver | null {
  const m = SEMVER_RE.exec(raw.trim());
  if (
    !m ||
    m.slice(1, 4).some((d) => !Number.isSafeInteger(Number(d))) ||
    m[4]?.split('.').some((id) => /^0\d+$/.test(id))
  )
    return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    ...(m[4] ? { prerelease: m[4] } : {}),
  };
}

export function compareSemver(a: ParsedSemver, b: ParsedSemver): -1 | 0 | 1 {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  const left = a.prerelease.split('.');
  const right = b.prerelease.split('.');
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const x = left[i]!,
      y = right[i]!;
    if (x === y) continue;
    const nx = /^\d+$/.test(x),
      ny = /^\d+$/.test(y);
    if (nx !== ny) return nx ? -1 : 1;
    if (nx && x.length !== y.length) return x.length < y.length ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return left.length < right.length ? -1 : 1;
}

/**
 * Evaluates whether a node's declared version falls within FASRUN-CORE-SVC's supported range.
 * Nodes outside the range are rejected from accepting runs with an explicit upgrade hint.
 */
export function evaluateNodeVersionPolicy(
  nodeVersion: string,
  policy: NodeVersionPolicy = DEFAULT_NODE_VERSION_POLICY,
): NodeVersionCheckResult {
  const parsed = parseSemver(nodeVersion);
  const minParsed = parseSemver(policy.minSupportedVersion);
  if (!parsed || !minParsed) {
    return {
      compatible: false,
      nodeVersion,
      reason: 'invalid_version',
      upgradeHint: `Node version "${nodeVersion}" is not a valid semver string; install fasrun-node-svc >= ${policy.minSupportedVersion}.`,
    };
  }

  if (compareSemver(parsed, minParsed) < 0) {
    return {
      compatible: false,
      nodeVersion,
      reason: 'below_minimum',
      upgradeHint: `Node version ${nodeVersion} is below minimum supported version ${policy.minSupportedVersion}; upgrade fasrun-node-svc to >= ${policy.minSupportedVersion}.`,
    };
  }

  if (policy.maxSupportedVersion) {
    const maxParsed = parseSemver(policy.maxSupportedVersion);
    if (maxParsed && compareSemver(parsed, maxParsed) > 0) {
      return {
        compatible: false,
        nodeVersion,
        reason: 'above_maximum',
        upgradeHint: `Node version ${nodeVersion} exceeds maximum supported version ${policy.maxSupportedVersion}; align fasrun-node-svc and fasrun-core-svc versions.`,
      };
    }
  }

  return { compatible: true, nodeVersion };
}

export const DEFAULT_NODE_VERSION = '0.1.0';
export const CLI_MANIFEST_PATH = '/api/environment/v1/cli/manifest';
export const DEFAULT_CLI_PACKAGE = '@fasrun/cli';
export interface CliManifest {
  controlPlaneVersion: string;
  nodeVersionPolicy: NodeVersionPolicy & { recommendedVersion: string };
  installScriptUrl: string;
  joinGuideUrl: string;
  channels: {
    script: { url: string };
    npm: { package: string; registry: string };
    tarball?: { url: string; sha256: string; filename: string; version: string };
  };
}

export function belowRecommended(version: string, recommended?: string) {
  const local = parseSemver(version);
  const target = recommended && parseSemver(recommended);
  return !!(local && target && compareSemver(local, target) < 0);
}
