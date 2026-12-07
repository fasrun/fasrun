// File-system loader for `fasrun spec validate` (SF-1 D-10, D-11).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validateSpecs, type SpecValidationResult } from '@fasrun/plugin-spec-common';
import { CliError, CliErrorCodes } from '../errors.js';

function collectSpecFiles(root: string, current = root, files = new Map<string, string>()): Map<string, string> {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = join(current, entry.name);
    if (entry.isDirectory()) collectSpecFiles(root, full, files);
    else if (entry.isFile()) files.set(relative(root, full).replaceAll('\\', '/'), readFileSync(full, 'utf8'));
  }
  return files;
}

export interface SpecValidateOutput extends SpecValidationResult {
  root: string;
}

/** Reads `root` into an in-memory map and validates it with `@fasrun/plugin-spec-common`. */
export function runSpecValidate(root: string): SpecValidateOutput {
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    throw new CliError(CliErrorCodes.USAGE, `Spec directory does not exist: ${root}`);
  }
  const files = collectSpecFiles(root);
  return { root, ...validateSpecs(files) };
}

export function formatSpecErrors(result: SpecValidationResult): string {
  return result.errors.map((err) => `${err.file}:${err.line} [${err.code}] ${err.message}`).join('\n');
}
