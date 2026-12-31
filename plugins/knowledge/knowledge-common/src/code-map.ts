// Trunk repository code map contracts (SF-9 T006, D-6, R-knowledge-002.S1, TC-KNW-001).
import { z } from 'zod';

export const CODE_MAP_SYMBOL_KINDS = [
  'function',
  'class',
  'interface',
  'type',
  'const',
  'enum',
  'method',
  'module',
] as const;

export type CodeMapSymbolKind = (typeof CODE_MAP_SYMBOL_KINDS)[number];

export interface CodeMapSymbol {
  readonly name: string;
  readonly kind: CodeMapSymbolKind;
  readonly signature: string;
  readonly filePath: string;
  readonly line: number;
  readonly exported: true;
}

export interface CodeMapModuleEntry {
  readonly modulePath: string;
  readonly directory: string;
  readonly files: readonly string[];
  readonly exportedSymbols: readonly CodeMapSymbol[];
  readonly imports: readonly string[];
  readonly testFiles: readonly string[];
  /** Requirement / scenario / test-case IDs (`R-*`, `R-*.S*`, `TC-*`) mapped to this module. */
  readonly specReferences: readonly string[];
}

export interface RepoCodeMapDocument {
  readonly serviceMetadata?:
    { path: string; name: string; description: string; owner: string; dependencies: readonly string[] } | undefined;
  readonly repo: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly baseCommitSha: string | null;
  readonly incremental: boolean;
  readonly generator: 'deterministic-ast-v1' | 'tree-sitter';
  readonly fileHashes?: Readonly<Record<string, string>>;
  readonly excludedFileCount?: number;
  /** Invariant: trunk code map generation NEVER invokes an LLM. */
  readonly llmInvoked: false;
  readonly generatedAt: string;
  readonly buildCommands: readonly string[];
  readonly testCommands: readonly string[];
  readonly directories: readonly string[];
  readonly modules: readonly CodeMapModuleEntry[];
  readonly excludedPathsApplied: readonly string[];
}

export interface RepoCodeMapRecord {
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly baseCommitSha: string | null;
  readonly dataRef: string;
  readonly mapDocument: RepoCodeMapDocument;
  readonly excludedPatterns: readonly string[];
  readonly fileCount: number;
  readonly symbolCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const UpdateCodeMapInputSchema = z.object({
  repo: z.string().trim().min(1).max(256),
  branch: z.string().trim().min(1).max(128).optional().default('main'),
  commitSha: z.string().trim().min(4).max(64),
  baseCommitSha: z.string().trim().min(4).max(64).nullable().optional(),
  /** Map of relative file paths to UTF-8 contents (for full build or changed/added files in incremental update). */
  files: z.record(z.string(), z.string()),
  deletedFiles: z.array(z.string().trim().min(1).max(512)).optional().default([]),
  excludedPatterns: z.array(z.string().trim().min(1).max(256)).optional().default([]),
});

export type UpdateCodeMapInput = z.infer<typeof UpdateCodeMapInputSchema>;

export const QueryCodeMapInputSchema = z.object({
  repo: z.string().trim().min(1).max(256),
  branch: z.string().trim().min(1).max(128).optional(),
  modulePath: z.string().trim().min(1).max(256).optional(),
  symbolName: z.string().trim().min(1).max(128).optional(),
  specRef: z.string().trim().min(1).max(64).optional(),
});

export type QueryCodeMapInput = z.infer<typeof QueryCodeMapInputSchema>;

export interface CodeMapQueryResult {
  readonly repo: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly dataRef: string;
  readonly buildCommands: readonly string[];
  readonly testCommands: readonly string[];
  readonly modules: readonly CodeMapModuleEntry[];
  readonly excludedFileCount?: number;
  readonly generatedAt?: string;
  readonly generator?: string;
  readonly totalSymbols: number;
}
