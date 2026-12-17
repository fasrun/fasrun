// Pure in-memory spec archival: validates, applies ADDED/MODIFIED/REMOVED/RENAMED deltas,
// and re-validates the post-archive tree before any disk writes occur (SF-1 D-13, R-spec-004).
import { extractArchivedDesignIndexEntry, type ArchivedDesignIndexEntry } from './archived-design-index.js';
import { parseSpecFile } from './parser.js';
import { validateSpecs } from './validate.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ArchiveSpecOptions {
  /** All files under the spec root (relative paths such as `specs/platform/spec.md`, `changes/...`). */
  files: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  /** Change directory name or relative path (e.g. `SF-1-foo` or `changes/SF-1-foo`). */
  changeDir: string;
  /** Archive date `YYYY-MM-DD`; defaults to today in UTC. */
  date?: string;
}

export interface ArchiveSpecResult {
  ok: boolean;
  errors: string[];
  sourcePrefix: string;
  archivePrefix: string;
  updatedSpecs: Record<string, string>;
  /** Extracted capability-domain design index entry for `design.md` (R-spec-010). */
  archivedDesignIndexEntry?: ArchivedDesignIndexEntry | undefined;
}

interface RawSpecBlock {
  id: string;
  rawBlock: string;
}

interface ParsedRawCurrentSpec {
  header: string;
  entries: RawSpecBlock[];
}

interface ParsedRawDeltaSpec {
  added: RawSpecBlock[];
  modified: RawSpecBlock[];
  removed: string[];
  renamed: Array<{ fromId: string; toId: string; toTitle: string }>;
}

function toFileMap(input: ReadonlyMap<string, string> | Readonly<Record<string, string>>): Map<string, string> {
  const map = new Map<string, string>();
  const entries: ReadonlyArray<readonly [string, string]> =
    input instanceof Map ? [...(input as ReadonlyMap<string, string>).entries()] : Object.entries(input);
  for (const [rawPath, content] of entries) {
    map.set(rawPath.replaceAll('\\', '/').replace(/^\.\//, ''), content);
  }
  return map;
}

function normalizeChangeName(changeDir: string): string {
  const cleaned = changeDir.replaceAll('\\', '/').replace(/\/+$/, '');
  const match = /(?:^|\/)changes\/([^/]+)$/.exec(cleaned);
  if (match) return match[1] ?? '';
  if (!cleaned.includes('/')) return cleaned;
  return cleaned.split('/').at(-1) ?? '';
}

function parseRawCurrentSpec(capability: string, text: string | undefined): ParsedRawCurrentSpec {
  if (!text) {
    return { header: `# ${capability}\n\n## Requirements`, entries: [] };
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const reqHeadingIdx = lines.findIndex((line) => /^##\s+Requirements\s*$/.test(line.trim()));
  if (reqHeadingIdx === -1) {
    return { header: `${text.trimEnd()}\n\n## Requirements`, entries: [] };
  }

  const headerLines = lines.slice(0, reqHeadingIdx + 1);
  const entries: RawSpecBlock[] = [];
  let currentId: string | undefined;
  let currentLines: string[] = [];

  const flush = () => {
    if (currentId !== undefined) {
      entries.push({ id: currentId, rawBlock: currentLines.join('\n').trimEnd() });
      currentId = undefined;
      currentLines = [];
    }
  };

  for (let i = reqHeadingIdx + 1; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (/^##\s+/.test(trimmed)) {
      flush();
      break;
    }
    const reqMatch = /^###\s+Requirement:\s*(\S+)/.exec(trimmed);
    if (reqMatch) {
      flush();
      currentId = reqMatch[1] ?? '';
      currentLines = [line];
    } else if (currentId !== undefined) {
      currentLines.push(line);
    }
  }
  flush();

  return { header: headerLines.join('\n').trimEnd(), entries };
}

function parseRawDeltaSpec(path: string, capability: string, text: string): ParsedRawDeltaSpec {
  const parsed = parseSpecFile(path, capability, text);
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  const added: RawSpecBlock[] = [];
  const modified: RawSpecBlock[] = [];
  const removed: string[] = [];

  let section: 'ADDED' | 'MODIFIED' | 'REMOVED' | 'RENAMED' | undefined;
  let currentId: string | undefined;
  let currentLines: string[] = [];

  const flush = () => {
    if (currentId === undefined || !section) return;
    const rawBlock = currentLines.join('\n').trimEnd();
    if (section === 'ADDED') added.push({ id: currentId, rawBlock });
    else if (section === 'MODIFIED') modified.push({ id: currentId, rawBlock });
    else if (section === 'REMOVED') removed.push(currentId);
    currentId = undefined;
    currentLines = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const h2 = /^##\s+(.+)$/.exec(trimmed);
    if (h2) {
      flush();
      const title = (h2[1] ?? '').trim();
      if (title === 'ADDED Requirements') section = 'ADDED';
      else if (title === 'MODIFIED Requirements') section = 'MODIFIED';
      else if (title === 'REMOVED Requirements') section = 'REMOVED';
      else if (title === 'RENAMED Requirements') section = 'RENAMED';
      else section = undefined;
      continue;
    }
    if (!section || section === 'RENAMED') continue;
    const reqMatch = /^###\s+Requirement:\s*(\S+)/.exec(trimmed);
    if (reqMatch) {
      flush();
      currentId = reqMatch[1] ?? '';
      currentLines = [line];
    } else if (currentId !== undefined) {
      currentLines.push(line);
    }
  }
  flush();

  const renamed = parsed.renames.map((r) => ({ fromId: r.fromId, toId: r.toId, toTitle: r.toTitle }));
  return { added, modified, removed, renamed };
}

function renderCurrentSpec(spec: ParsedRawCurrentSpec): string {
  if (spec.entries.length === 0) return `${spec.header.trimEnd()}\n`;
  return `${spec.header.trimEnd()}\n\n${spec.entries.map((entry) => entry.rawBlock.trimEnd()).join('\n\n')}\n`;
}

/**
 * Validates, merges a change directory's spec deltas into current specs in memory, and re-validates the merged tree.
 * Returns `ok: false` without mutating any caller input if validation or delta merging encounters any conflict.
 */
export function archiveSpecs(options: ArchiveSpecOptions): ArchiveSpecResult {
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  const changeName = normalizeChangeName(options.changeDir);
  const sourcePrefix = `changes/${changeName}`;
  const archivePrefix = `changes/archive/${date}-${changeName}`;

  if (!DATE_RE.test(date)) {
    return {
      ok: false,
      errors: [`Invalid archive date "${date}": expected YYYY-MM-DD`],
      sourcePrefix,
      archivePrefix,
      updatedSpecs: {},
    };
  }
  if (!changeName || changeName === 'archive') {
    return {
      ok: false,
      errors: [`Invalid change directory "${options.changeDir}"`],
      sourcePrefix,
      archivePrefix,
      updatedSpecs: {},
    };
  }

  const files = toFileMap(options.files);
  const changeFiles = [...files.keys()].filter((path) => path.startsWith(`${sourcePrefix}/`));
  if (changeFiles.length === 0) {
    return {
      ok: false,
      errors: [`Change directory "${sourcePrefix}/" does not exist in spec root`],
      sourcePrefix,
      archivePrefix,
      updatedSpecs: {},
    };
  }
  if ([...files.keys()].some((path) => path.startsWith(`${archivePrefix}/`))) {
    return {
      ok: false,
      errors: [`Archive destination "${archivePrefix}/" already exists`],
      sourcePrefix,
      archivePrefix,
      updatedSpecs: {},
    };
  }

  // Step 1: validate the entire spec directory before applying any delta.
  const preCheck = validateSpecs(files);
  if (!preCheck.ok) {
    return {
      ok: false,
      errors: preCheck.errors.map((err) => `${err.file}:${err.line} [${err.code}] ${err.message}`),
      sourcePrefix,
      archivePrefix,
      updatedSpecs: {},
    };
  }

  // Step 2: apply ADDED, MODIFIED, REMOVED, RENAMED in memory.
  const updatedSpecs: Record<string, string> = {};
  const conflicts: string[] = [];

  const deltaPaths = changeFiles
    .filter((path) =>
      new RegExp(`^${sourcePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/specs/[^/]+/spec\\.md$`).test(path),
    )
    .sort();

  for (const deltaPath of deltaPaths) {
    const capMatch = /\/specs\/([^/]+)\/spec\.md$/.exec(deltaPath);
    const capability = capMatch?.[1] ?? '';
    const currentPath = `specs/${capability}/spec.md`;
    const current = parseRawCurrentSpec(capability, updatedSpecs[currentPath] ?? files.get(currentPath));
    const delta = parseRawDeltaSpec(deltaPath, capability, files.get(deltaPath) ?? '');

    for (const entry of delta.added) {
      if (current.entries.some((existing) => existing.id === entry.id)) {
        conflicts.push(`${deltaPath}: ADDED requirement "${entry.id}" already exists in ${currentPath}`);
      } else {
        current.entries.push(entry);
      }
    }

    for (const entry of delta.modified) {
      const idx = current.entries.findIndex((existing) => existing.id === entry.id);
      if (idx === -1) {
        conflicts.push(`${deltaPath}: MODIFIED requirement "${entry.id}" does not exist in ${currentPath}`);
      } else {
        current.entries[idx] = entry;
      }
    }

    for (const id of delta.removed) {
      const idx = current.entries.findIndex((existing) => existing.id === id);
      if (idx === -1) {
        conflicts.push(`${deltaPath}: REMOVED requirement "${id}" does not exist in ${currentPath}`);
      } else {
        current.entries.splice(idx, 1);
      }
    }

    for (const rename of delta.renamed) {
      const idx = current.entries.findIndex((existing) => existing.id === rename.fromId);
      if (idx === -1) {
        conflicts.push(`${deltaPath}: RENAMED requirement "${rename.fromId}" does not exist in ${currentPath}`);
      } else {
        const existing = current.entries[idx];
        if (existing) {
          const blockLines = existing.rawBlock.split('\n');
          blockLines[0] = `### Requirement: ${rename.toId} ${rename.toTitle}`.trimEnd();
          current.entries[idx] = { id: rename.toId, rawBlock: blockLines.join('\n') };
        }
      }
    }

    updatedSpecs[currentPath] = renderCurrentSpec(current);
  }

  if (conflicts.length > 0) {
    return { ok: false, errors: conflicts, sourcePrefix, archivePrefix, updatedSpecs: {} };
  }

  // Step 3: re-validate the merged result in memory before returning.
  const mergedFiles = new Map<string, string>();
  for (const [path, content] of files.entries()) {
    if (path.startsWith(`${sourcePrefix}/`)) {
      mergedFiles.set(`${archivePrefix}/${path.slice(sourcePrefix.length + 1)}`, content);
    } else {
      mergedFiles.set(path, content);
    }
  }
  for (const [path, content] of Object.entries(updatedSpecs)) {
    mergedFiles.set(path, content);
  }

  const postCheck = validateSpecs(mergedFiles);
  if (!postCheck.ok) {
    return {
      ok: false,
      errors: postCheck.errors.map((err) => `${err.file}:${err.line} [${err.code}] ${err.message}`),
      sourcePrefix,
      archivePrefix,
      updatedSpecs: {},
    };
  }

  const archivedDesignIndexEntry = extractArchivedDesignIndexEntry({
    changeName,
    sourcePrefix,
    archivePrefix,
    date,
    files,
  });

  return {
    ok: true,
    errors: [],
    sourcePrefix,
    archivePrefix,
    updatedSpecs,
    ...(archivedDesignIndexEntry ? { archivedDesignIndexEntry } : {}),
  };
}
