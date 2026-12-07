// Repository check runner: spec validation followed by fasrun.yaml & Fasfile schema checks (R-platform-015.S3).
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  readSpecRootFromConfig,
  validateRepoConfig,
  type RepoConfigKind,
  type SpecValidationError,
} from '@fasrun/plugin-spec-common';
import { formatSpecErrors, runSpecValidate } from './spec-validate.js';

export interface CheckResult {
  ok: boolean;
  directory: string;
  specRoot: string;
  checkedSpecFiles: number;
  specErrors: SpecValidationError[];
  configErrors: string[];
}

function checkConfigFile(directory: string, kind: RepoConfigKind): { text?: string; errors: string[] } {
  const full = join(directory, kind);
  if (!existsSync(full)) return { errors: [`${kind}: file is missing`] };
  const text = readFileSync(full, 'utf8');
  return { text, errors: validateRepoConfig(kind, text) };
}

/**
 * Runs `fasrun spec validate` on the configured spec_root, then validates Fasfile and fasrun.yaml (R-platform-015.S3).
 */
export function runCheck(directory: string): CheckResult {
  const root = resolve(directory);
  const fasrunYamlPath = join(root, 'fasrun.yaml');
  const specRoot = existsSync(fasrunYamlPath)
    ? readSpecRootFromConfig(readFileSync(fasrunYamlPath, 'utf8'))
    : 'fasrun/';
  const specDir = resolve(root, specRoot);

  const specResult = runSpecValidate(specDir);
  const fasfile = checkConfigFile(root, 'Fasfile');
  const fasrunYaml = checkConfigFile(root, 'fasrun.yaml');
  const configErrors = [...fasfile.errors, ...fasrunYaml.errors];

  return {
    ok: specResult.ok && configErrors.length === 0,
    directory: root,
    specRoot,
    checkedSpecFiles: specResult.checkedFiles,
    specErrors: specResult.errors,
    configErrors,
  };
}

export function formatCheckFailures(result: CheckResult): string {
  const lines: string[] = [];
  if (result.specErrors.length > 0) {
    lines.push(formatSpecErrors({ ok: false, errors: result.specErrors, checkedFiles: result.checkedSpecFiles }));
  }
  for (const err of result.configErrors) lines.push(err);
  return lines.join('\n');
}
