// Lightweight repository config validation (R-platform-017). The full Fasfile schema lives in spec-common.
import { parse } from 'yaml';

export type RepoConfigKind = 'fasrun.yaml' | 'Fasfile';

export const SUPPORTED_VERSION = 1;

const KNOWN_KEYS: Record<RepoConfigKind, readonly string[]> = {
  'fasrun.yaml': ['version', 'project', 'spec_root', 'spec_template', 'shared_files'],
  Fasfile: [
    'version',
    'principles',
    'stack',
    'quality_gates',
    'protected_paths',
    'high_risk_paths',
    'agent',
    'review_rules',
    'pre_confirm_domains',
    'forbidden_paths',
    'security_overrides',
    'spec_first',
    'spec_validate',
    'autoRepairOnCiFailure',
    'maxCiRepairAttempts',
    'commitPolicy',
  ],
};

function isMapping(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateFasfileRules(key: 'review_rules' | 'pre_confirm_domains', value: unknown, errors: string[]): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push(`Fasfile: ${key} must be an array`);
    return;
  }
  for (const [index, item] of value.entries()) {
    const path = `Fasfile: ${key}[${index}]`;
    if (!isMapping(item)) {
      errors.push(`${path} must be a mapping`);
      continue;
    }
    if (!isNonBlankString(item.domain)) {
      errors.push(`${path}.domain must be a non-blank string`);
    }
    if (key === 'review_rules') {
      if (!isNonBlankString(item.instructions)) {
        errors.push(`${path}.instructions must be a non-blank string`);
      }
    } else if (
      !Array.isArray(item.confirmers) ||
      item.confirmers.length === 0 ||
      !item.confirmers.every(isNonBlankString)
    ) {
      errors.push(`${path}.confirmers must be a non-empty array of non-blank strings`);
    }
  }
}

/** Returns the validation errors of one repository config file; an empty list means valid. */
export function validateRepoConfig(kind: RepoConfigKind, text: string): string[] {
  let record: unknown;
  try {
    record = parse(text);
  } catch (error) {
    return [`${kind}: invalid YAML: ${(error as Error).message}`];
  }
  if (!isMapping(record)) {
    return [`${kind}: the top level must be a mapping`];
  }
  const errors: string[] = [];
  if (record.version !== SUPPORTED_VERSION) {
    errors.push(`${kind}: version must be ${SUPPORTED_VERSION}, got ${JSON.stringify(record.version)}`);
  }
  for (const key of Object.keys(record)) {
    if (!KNOWN_KEYS[kind].includes(key)) errors.push(`${kind}: unknown top-level key "${key}"`);
  }
  if (kind === 'fasrun.yaml' && typeof record.spec_root !== 'string') {
    errors.push('fasrun.yaml: spec_root must be a string');
  }
  if (kind === 'Fasfile') {
    validateFasfileRules('review_rules', record.review_rules, errors);
    validateFasfileRules('pre_confirm_domains', record.pre_confirm_domains, errors);
  }
  return errors;
}
