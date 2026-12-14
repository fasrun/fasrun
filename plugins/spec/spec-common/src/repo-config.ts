// Minimal schema validation for fasrun.yaml and Fasfile (R-platform-017, R-platform-015.S3).
// Checks `version` and known top-level keys until the full schema ships with the spec plugin in M1.
import { parse } from 'yaml';

export type RepoConfigKind = 'fasrun.yaml' | 'Fasfile';

export const SUPPORTED_REPO_CONFIG_VERSION = 1;

const KNOWN_KEYS: Record<RepoConfigKind, readonly string[]> = {
  'fasrun.yaml': ['version', 'project', 'spec_root', 'spec_template', 'shared_files', 'shared_allowed_paths'],
  Fasfile: [
    'version',
    'principles',
    'stack',
    'quality_gates',
    'protected_paths',
    'high_risk_paths',
    'forbidden_paths',
    'review_rules',
    'agent',
    'pre_confirm_domains',
    'security_overrides',
  ],
};

/** Validates one repository configuration file and returns any errors found. */
export function validateRepoConfig(kind: RepoConfigKind, text: string): string[] {
  let doc: unknown;
  try {
    doc = parse(text);
  } catch (error) {
    return [`${kind}: invalid YAML: ${(error as Error).message}`];
  }
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
    return [`${kind}: the top level must be a mapping`];
  }
  const record = doc as Record<string, unknown>;
  const errors: string[] = [];
  if (record.version !== SUPPORTED_REPO_CONFIG_VERSION) {
    errors.push(`${kind}: version must be ${SUPPORTED_REPO_CONFIG_VERSION}, got ${JSON.stringify(record.version)}`);
  }
  for (const key of Object.keys(record)) {
    if (!KNOWN_KEYS[kind].includes(key)) {
      errors.push(`${kind}: unknown top-level key "${key}"`);
    }
  }
  if (kind === 'fasrun.yaml' && typeof record.spec_root !== 'string') {
    errors.push('fasrun.yaml: spec_root must be a string');
  }
  return errors;
}

/** Extracts `spec_root` from a `fasrun.yaml` document, falling back to `fasrun/`. */
export function readSpecRootFromConfig(text: string): string {
  try {
    const doc: unknown = parse(text);
    if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
      const root = (doc as Record<string, unknown>).spec_root;
      if (typeof root === 'string' && root.trim().length > 0) return root.trim();
    }
  } catch {
    // Caller validates YAML separately via validateRepoConfig.
  }
  return 'fasrun/';
}

/** Extracts `shared_files` / `shared_allowed_paths` allowlist from a `fasrun.yaml` document (SF-6 T009, D-9, R-spec-008). */
export function readSharedFilesFromConfig(text: string): readonly string[] {
  try {
    const doc: unknown = parse(text);
    if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
      const record = doc as Record<string, unknown>;
      const raw = record.shared_allowed_paths ?? record.shared_files;
      if (Array.isArray(raw)) {
        return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      }
    }
  } catch {
    // Caller validates YAML separately via validateRepoConfig.
  }
  return [];
}
