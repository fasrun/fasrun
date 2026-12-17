// File-system runner for `fasrun spec archive` (SF-1 T016, D-13, R-spec-004).
// Performs all validation and delta merging in memory first, then writes updated specs atomically via temp files
// and moves the change directory into `changes/archive/<date>-<change>`.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { ARCHIVED_DESIGN_INDEX_FILENAME, archiveSpecs, mergeArchivedDesignIndexFile } from '@fasrun/plugin-spec-common';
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

export interface SpecArchiveOutput {
  specRoot: string;
  archivedFrom: string;
  archivedTo: string;
  updatedSpecs: string[];
  designIndexPath?: string | undefined;
  indexedCapabilities?: string[] | undefined;
}

/** Resolves a change directory path (`.../changes/<name>`), merges deltas, and moves it to `changes/archive/`. */
export function runSpecArchive(changeDirInput: string, date?: string): SpecArchiveOutput {
  const changeFull = resolve(changeDirInput);
  if (!existsSync(changeFull) || !statSync(changeFull).isDirectory()) {
    throw new CliError(CliErrorCodes.USAGE, `Change directory does not exist: ${changeDirInput}`);
  }
  const changesParent = dirname(changeFull);
  if (basename(changesParent) !== 'changes') {
    throw new CliError(CliErrorCodes.USAGE, `Expected a directory directly under changes/: ${changeDirInput}`);
  }
  const specRoot = dirname(changesParent);
  const changeName = basename(changeFull);

  const files = collectSpecFiles(specRoot);
  const result = archiveSpecs(
    date !== undefined ? { files, changeDir: changeName, date } : { files, changeDir: changeName },
  );
  if (!result.ok) {
    throw new CliError(CliErrorCodes.CHECK_FAILED, result.errors.join('\n'));
  }

  // Write updated current specs via sibling temp files and atomic rename.
  const updatedPaths = Object.keys(result.updatedSpecs).sort();
  for (const relPath of updatedPaths) {
    const content = result.updatedSpecs[relPath] ?? '';
    const target = join(specRoot, relPath);
    mkdirSync(dirname(target), { recursive: true });
    const tmp = `${target}.tmp-${process.pid}-${Date.now()}`;
    writeFileSync(tmp, content, 'utf8');
    renameSync(tmp, target);
  }

  const archiveTarget = join(specRoot, result.archivePrefix);
  mkdirSync(dirname(archiveTarget), { recursive: true });
  renameSync(changeFull, archiveTarget);

  // Persist capability-domain archived design.md index atomically (R-spec-010, TC-KNW-003).
  let designIndexPath: string | undefined;
  let indexedCapabilities: string[] | undefined;
  if (result.archivedDesignIndexEntry) {
    const indexFullPath = join(specRoot, ARCHIVED_DESIGN_INDEX_FILENAME);
    const existingIndexJson = existsSync(indexFullPath) ? readFileSync(indexFullPath, 'utf8') : undefined;
    const mergedIndex = mergeArchivedDesignIndexFile(
      existingIndexJson,
      result.archivedDesignIndexEntry,
      new Date().toISOString(),
    );
    mkdirSync(dirname(indexFullPath), { recursive: true });
    const tmpIdx = `${indexFullPath}.tmp-${process.pid}-${Date.now()}`;
    writeFileSync(tmpIdx, `${JSON.stringify(mergedIndex, null, 2)}\n`, 'utf8');
    renameSync(tmpIdx, indexFullPath);
    designIndexPath = ARCHIVED_DESIGN_INDEX_FILENAME;
    indexedCapabilities = [...result.archivedDesignIndexEntry.capabilities];
  }

  return {
    specRoot,
    archivedFrom: result.sourcePrefix,
    archivedTo: result.archivePrefix,
    updatedSpecs: updatedPaths,
    ...(designIndexPath ? { designIndexPath } : {}),
    ...(indexedCapabilities ? { indexedCapabilities } : {}),
  };
}
