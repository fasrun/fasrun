// Archived design.md capability-domain indexing parser & file-side index helpers (SF-9 T006, D-6, R-spec-010.S1, TC-KNW-003).
import { z } from 'zod';
import { parseDesignDoc } from './parser.js';

export const ARCHIVED_DESIGN_INDEX_FILENAME = 'changes/archive/design-index.json' as const;

export interface ArchivedDesignDecisionItem {
  readonly designId: string;
  readonly title: string;
  readonly summary: string;
}

export interface ArchivedDesignIndexEntry {
  readonly changeId: string;
  readonly changeName: string;
  readonly archivedDate: string;
  readonly archivePath: string;
  readonly designPath: string;
  readonly capabilities: readonly string[];
  readonly designItems: readonly ArchivedDesignDecisionItem[];
  readonly summary: string;
}

export interface ArchivedDesignIndexFile {
  readonly schemaVersion: 1;
  readonly updatedAt: string;
  readonly entries: readonly ArchivedDesignIndexEntry[];
}

export interface ArchivedDesignIndexRecord {
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly changeId: string;
  readonly changeName: string;
  readonly archivedDate: string;
  readonly archivePath: string;
  readonly designPath: string;
  readonly capabilities: readonly string[];
  readonly designItems: readonly ArchivedDesignDecisionItem[];
  readonly summary: string;
  readonly dataRef: string;
  readonly trust: 'trusted_reference';
  readonly readOnly: true;
  readonly mandatoryConstraint: false;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const IndexArchivedDesignInputSchema = z.object({
  repo: z.string().trim().min(1).max(256).default('default'),
  changeName: z.string().trim().min(1).max(160),
  archivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  archivePath: z.string().trim().min(1).max(512),
  designMarkdown: z.string().min(1),
  capabilities: z.array(z.string().trim().min(1).max(128)).min(1),
});

export type IndexArchivedDesignInput = z.infer<typeof IndexArchivedDesignInputSchema>;

function extractChangeId(changeName: string): string {
  const m = /^([A-Z]+-\d+)/.exec(changeName);
  return m ? m[1]! : changeName;
}

/** Extracts D-* item summaries from a `design.md` file along with its linked capability domains. */
export function parseArchivedDesignDecisions(
  designPath: string,
  designMarkdown: string,
): {
  readonly designItems: readonly ArchivedDesignDecisionItem[];
  readonly summary: string;
} {
  const parsed = parseDesignDoc(designPath, designMarkdown);
  const lines = designMarkdown.replace(/\r\n/g, '\n').split('\n');
  const designItems: ArchivedDesignDecisionItem[] = [];

  for (let idx = 0; idx < parsed.items.length; idx += 1) {
    const item = parsed.items[idx]!;
    const startLine = item.line; // 1-based heading line
    const nextItem = parsed.items[idx + 1];
    const endLine = nextItem ? nextItem.line - 1 : lines.length;
    const bodyLines: string[] = [];
    for (let l = startLine; l < endLine; l += 1) {
      const raw = (lines[l] ?? '').trim();
      if (!raw || raw.startsWith('## ')) {
        if (raw.startsWith('## ')) break;
        continue;
      }
      bodyLines.push(raw.replace(/^[-*]\s+/, ''));
      if (bodyLines.length >= 3) break;
    }
    designItems.push({
      designId: item.id,
      title: item.title || item.id,
      summary: bodyLines.join(' ').slice(0, 400) || item.title || item.id,
    });
  }

  const titleMatch = /^#\s+(.+)$/m.exec(designMarkdown);
  const docTitle = titleMatch ? titleMatch[1]!.trim() : designPath;
  const summary =
    designItems.length > 0
      ? `${docTitle}: ${designItems.map((d) => `${d.designId} ${d.title}`).join('; ')}`.slice(0, 800)
      : docTitle.slice(0, 800);

  return { designItems, summary };
}

/** Extracts an `ArchivedDesignIndexEntry` from a change directory's `design.md` and `specs/<capability>/spec.md` files. */
export function extractArchivedDesignIndexEntry(input: {
  readonly changeName: string;
  readonly sourcePrefix: string;
  readonly archivePrefix: string;
  readonly date: string;
  readonly files: ReadonlyMap<string, string>;
}): ArchivedDesignIndexEntry | undefined {
  const sourceDesignPath = `${input.sourcePrefix}/design.md`;
  const designMarkdown = input.files.get(sourceDesignPath);
  if (!designMarkdown) return undefined;

  const capSet = new Set<string>();
  const deltaPrefix = `${input.sourcePrefix}/specs/`;
  for (const path of input.files.keys()) {
    if (!path.startsWith(deltaPrefix)) continue;
    const match = /^([^/]+)\/spec\.md$/.exec(path.slice(deltaPrefix.length));
    if (match?.[1]) capSet.add(match[1]);
  }
  const capabilities = [...capSet].sort();
  if (capabilities.length === 0) return undefined;

  const archiveDesignPath = `${input.archivePrefix}/design.md`;
  const { designItems, summary } = parseArchivedDesignDecisions(archiveDesignPath, designMarkdown);

  return {
    changeId: extractChangeId(input.changeName),
    changeName: input.changeName,
    archivedDate: input.date,
    archivePath: input.archivePrefix,
    designPath: archiveDesignPath,
    capabilities,
    designItems,
    summary,
  };
}

/** Merges a new archived design entry into an existing `changes/archive/design-index.json` payload deterministically. */
export function mergeArchivedDesignIndexFile(
  existingJson: string | undefined,
  entry: ArchivedDesignIndexEntry,
  nowIso: string,
): ArchivedDesignIndexFile {
  let existingEntries: ArchivedDesignIndexEntry[] = [];
  if (existingJson) {
    try {
      const parsed = JSON.parse(existingJson) as Partial<ArchivedDesignIndexFile>;
      if (Array.isArray(parsed.entries)) {
        existingEntries = parsed.entries as ArchivedDesignIndexEntry[];
      }
    } catch {
      existingEntries = [];
    }
  }
  const filtered = existingEntries.filter(
    (e) => e.archivePath !== entry.archivePath && e.changeName !== entry.changeName,
  );
  const merged = [...filtered, entry].sort((a, b) =>
    `${b.archivedDate}:${b.changeName}`.localeCompare(`${a.archivedDate}:${a.changeName}`),
  );
  return {
    schemaVersion: 1,
    updatedAt: nowIso,
    entries: merged,
  };
}
