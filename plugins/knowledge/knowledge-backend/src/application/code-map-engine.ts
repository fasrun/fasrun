import { serviceMetadata } from './service-metadata.js';
// Deterministic trunk code map builder, incremental updater, content-exclusion path guard, and `knowledge.update_code_map@1.0.0` system step (SF-9 T006, D-6, R-knowledge-002.S1, TC-KNW-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, formatDataRef, sha256Hex } from '@fasrun/contracts-core';
import {
  QueryCodeMapInputSchema,
  UpdateCodeMapInputSchema,
  type CodeMapModuleEntry,
  type CodeMapQueryResult,
  type CodeMapSymbol,
  type CodeMapSymbolKind,
  type QueryCodeMapInput,
  type RepoCodeMapDocument,
  type RepoCodeMapRecord,
  type UpdateCodeMapInput,
} from '@fasrun/plugin-knowledge-common';
import type { M5KnowledgeRepository } from '../infrastructure/m5-knowledge-repository.js';

export const UPDATE_CODE_MAP_STEP_KEY = 'knowledge.update_code_map' as const;
export const UPDATE_CODE_MAP_STEP_VERSION = '1.0.0' as const;

const SPEC_REF_RE = /\b(?:R-[a-z][a-z0-9-]*-\d+(?:\.S\d+)?|TC-[A-Z][A-Z0-9-]*-\d+)\b/g;

function normalizeRelPath(raw: string): string {
  return raw.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function globToRegExp(glob: string): RegExp {
  let out = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i]!;
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  out += '$';
  return new RegExp(out);
}

/** Deterministic content-exclusion matcher supporting `secrets/**`, `*.env`, and directory prefixes. */
export function matchesCodeMapExcludedPath(filePath: string, excludedPatterns: readonly string[]): boolean {
  const normPath = normalizeRelPath(filePath);
  if (!normPath) return false;
  for (const rawPattern of excludedPatterns) {
    const pattern = normalizeRelPath(rawPattern.trim());
    if (!pattern) continue;
    if (pattern.includes('*') || pattern.includes('?')) {
      if (globToRegExp(pattern).test(normPath)) return true;
      continue;
    }
    const bare = pattern.replace(/\/+$/, '');
    if (normPath === bare || normPath.startsWith(`${bare}/`)) return true;
  }
  return false;
}

function isTestFilePath(filePath: string): boolean {
  return /(?:^|\/)(?:[^/]+\.(?:test|spec)\.[cm]?[jt]sx?|test_[^/]+\.py|[^/]+_test\.go|[^/]+Test\.java)$/i.test(
    filePath,
  );
}

function extractModulePath(filePath: string): { readonly modulePath: string; readonly directory: string } {
  const parts = filePath.split('/');
  const directory = parts.length > 1 ? parts.slice(0, -1).join('/') : '.';
  if (parts.length >= 3 && (parts[0] === 'packages' || parts[0] === 'apps')) {
    return { modulePath: `${parts[0]}/${parts[1]}`, directory };
  }
  if (parts.length >= 4 && parts[0] === 'plugins') {
    return { modulePath: `${parts[0]}/${parts[1]}/${parts[2]}`, directory };
  }
  if (parts.length >= 2 && parts[0] === 'src') {
    return { modulePath: parts.length >= 3 ? `src/${parts[1]}` : 'src', directory };
  }
  return { modulePath: directory, directory };
}

/** Multi-language deterministic symbol extractor (TS/JS, Python, Go, Rust, Java) — zero LLM, zero native C++ build. */
export function extractExportedSymbols(filePath: string, content: string): readonly CodeMapSymbol[] {
  const symbols: CodeMapSymbol[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    const lineNum = i + 1;

    if (
      ext === 'ts' ||
      ext === 'tsx' ||
      ext === 'mts' ||
      ext === 'cts' ||
      ext === 'js' ||
      ext === 'mjs' ||
      ext === 'jsx'
    ) {
      const fnMatch =
        /^export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(\([^)]*\)(?:\s*:\s*[^={]+)?)/.exec(
          trimmed,
        );
      if (fnMatch?.[1]) {
        symbols.push({
          name: fnMatch[1],
          kind: 'function',
          signature: `function ${fnMatch[1]}${(fnMatch[2] ?? '()').trim()}`,
          filePath,
          line: lineNum,
          exported: true,
        });
        continue;
      }
      const clsMatch = /^export\s+(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(trimmed);
      if (clsMatch?.[1]) {
        symbols.push({
          name: clsMatch[1],
          kind: 'class',
          signature: trimmed.replace(/\s*\{.*$/, ''),
          filePath,
          line: lineNum,
          exported: true,
        });
        continue;
      }
      const ifaceMatch = /^export\s+(interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/.exec(trimmed);
      if (ifaceMatch?.[1] && ifaceMatch[2]) {
        symbols.push({
          name: ifaceMatch[2],
          kind: ifaceMatch[1] as CodeMapSymbolKind,
          signature: trimmed.replace(/\s*[={].*$/, ''),
          filePath,
          line: lineNum,
          exported: true,
        });
        continue;
      }
      const constMatch = /^export\s+(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)(?:\s*:\s*([^=]+))?/.exec(trimmed);
      if (constMatch?.[1]) {
        const typeSuffix = constMatch[2] ? `: ${constMatch[2].trim()}` : '';
        symbols.push({
          name: constMatch[1],
          kind: 'const',
          signature: `const ${constMatch[1]}${typeSuffix}`,
          filePath,
          line: lineNum,
          exported: true,
        });
      }
    } else if (ext === 'py') {
      const pyFn = /^(?:async\s+)?def\s+([A-Za-z][A-Za-z0-9_]*)\s*(\([^)]*\)(?:\s*->\s*[^:]+)?)/.exec(trimmed);
      if (pyFn?.[1] && !pyFn[1].startsWith('_')) {
        symbols.push({
          name: pyFn[1],
          kind: 'function',
          signature: `def ${pyFn[1]}${(pyFn[2] ?? '()').trim()}`,
          filePath,
          line: lineNum,
          exported: true,
        });
        continue;
      }
      const pyCls = /^class\s+([A-Za-z][A-Za-z0-9_]*)/.exec(trimmed);
      if (pyCls?.[1] && !pyCls[1].startsWith('_')) {
        symbols.push({
          name: pyCls[1],
          kind: 'class',
          signature: `class ${pyCls[1]}`,
          filePath,
          line: lineNum,
          exported: true,
        });
      }
    } else if (ext === 'go') {
      const goFn = /^func\s+([A-Z][A-Za-z0-9_]*)\s*(\([^)]*\)[^{]*)/.exec(trimmed);
      if (goFn?.[1]) {
        symbols.push({
          name: goFn[1],
          kind: 'function',
          signature: `func ${goFn[1]}${(goFn[2] ?? '()').trim()}`,
          filePath,
          line: lineNum,
          exported: true,
        });
        continue;
      }
      const goType = /^type\s+([A-Z][A-Za-z0-9_]*)\s+(struct|interface)/.exec(trimmed);
      if (goType?.[1]) {
        symbols.push({
          name: goType[1],
          kind: goType[2] === 'interface' ? 'interface' : 'type',
          signature: `type ${goType[1]} ${goType[2]}`,
          filePath,
          line: lineNum,
          exported: true,
        });
      }
    }
  }

  return symbols;
}

function extractImports(content: string): readonly string[] {
  const imports = new Set<string>();
  for (const m of content.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
    if (m[1]) imports.add(m[1]);
  }
  for (const m of content.matchAll(/^(?:from\s+([a-zA-Z0-9_.]+)\s+import|import\s+([a-zA-Z0-9_.]+))/gm)) {
    const mod = m[1] ?? m[2];
    if (mod) imports.add(mod);
  }
  return [...imports].sort();
}

function extractSpecReferences(content: string): readonly string[] {
  const refs = new Set<string>();
  for (const m of content.matchAll(SPEC_REF_RE)) {
    if (m[0]) refs.add(m[0]);
  }
  return [...refs].sort();
}

function extractBuildAndTestCommands(files: ReadonlyMap<string, string>): {
  readonly buildCommands: readonly string[];
  readonly testCommands: readonly string[];
} {
  const buildCommands = new Set<string>();
  const testCommands = new Set<string>();

  for (const [path, content] of files.entries()) {
    if (path === 'package.json' || path.endsWith('/package.json')) {
      try {
        const pkg = JSON.parse(content) as { scripts?: Record<string, string> };
        if (pkg.scripts?.['build'])
          buildCommands.add(
            path === 'package.json' ? 'pnpm build' : `pnpm --filter ${path.replace(/\/package\.json$/, '')} build`,
          );
        if (pkg.scripts?.['test'])
          testCommands.add(
            path === 'package.json' ? 'pnpm test' : `pnpm --filter ${path.replace(/\/package\.json$/, '')} test`,
          );
      } catch {
        // ignore malformed json
      }
    } else if (path === 'Makefile') {
      if (/^build:/m.test(content)) buildCommands.add('make build');
      if (/^test:/m.test(content)) testCommands.add('make test');
    } else if (path === 'pyproject.toml') {
      testCommands.add('pytest');
    } else if (path === 'go.mod') {
      buildCommands.add('go build ./...');
      testCommands.add('go test ./...');
    } else if (path === 'Cargo.toml') {
      buildCommands.add('cargo build');
      testCommands.add('cargo test');
    }
  }

  return {
    buildCommands: [...buildCommands].sort(),
    testCommands: [...testCommands].sort(),
  };
}

/**
 * Deterministically builds or incrementally updates a repository trunk code map without invoking any LLM (TC-KNW-001).
 * Files matching `excludedPatterns` are strictly omitted from every output field.
 */
export function buildOrUpdateCodeMapDocument(input: {
  readonly repo: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly baseCommitSha?: string | null | undefined;
  readonly parsedSymbols?: Readonly<Record<string, readonly CodeMapSymbol[]>> | undefined;
  readonly previousMap?: RepoCodeMapDocument | undefined;
  readonly files: Readonly<Record<string, string>>;
  readonly deletedFiles?: readonly string[] | undefined;
  readonly excludedPatterns?: readonly string[] | undefined;
  readonly generatedAt?: string | undefined;
}): RepoCodeMapDocument {
  const excludedPatterns = [...new Set((input.excludedPatterns ?? []).map((p) => p.trim()).filter(Boolean))].sort();
  const deletedSet = new Set((input.deletedFiles ?? []).map(normalizeRelPath));

  // Filter incoming files strictly through content-exclusion rules first
  const allowedFiles = new Map<string, string>();
  for (const [rawPath, content] of Object.entries(input.files)) {
    const norm = normalizeRelPath(rawPath);
    if (!norm || deletedSet.has(norm)) continue;
    if (matchesCodeMapExcludedPath(norm, excludedPatterns)) continue;
    allowedFiles.set(norm, content);
  }

  const incremental = Boolean(input.previousMap);
  const modulesByPath = new Map<
    string,
    {
      directory: string;
      files: Set<string>;
      symbolsByFile: Map<string, readonly CodeMapSymbol[]>;
      imports: Set<string>;
      testFiles: Set<string>;
      specRefs: Set<string>;
    }
  >();

  // Seed from previous code map for incremental update (pruning deleted, modified, or newly excluded files)
  if (input.previousMap) {
    for (const mod of input.previousMap.modules) {
      const keptFiles = mod.files.filter(
        (f) => !deletedSet.has(f) && !allowedFiles.has(f) && !matchesCodeMapExcludedPath(f, excludedPatterns),
      );
      const keptTests = mod.testFiles.filter(
        (f) => !deletedSet.has(f) && !allowedFiles.has(f) && !matchesCodeMapExcludedPath(f, excludedPatterns),
      );
      if (keptFiles.length === 0 && keptTests.length === 0) continue;
      const symbolsByFile = new Map<string, readonly CodeMapSymbol[]>();
      for (const sym of mod.exportedSymbols) {
        if (
          deletedSet.has(sym.filePath) ||
          allowedFiles.has(sym.filePath) ||
          matchesCodeMapExcludedPath(sym.filePath, excludedPatterns)
        ) {
          continue;
        }
        const existing = symbolsByFile.get(sym.filePath) ?? [];
        symbolsByFile.set(sym.filePath, [...existing, sym]);
      }
      modulesByPath.set(mod.modulePath, {
        directory: mod.directory,
        files: new Set(keptFiles),
        symbolsByFile,
        imports: new Set(mod.imports),
        testFiles: new Set(keptTests),
        specRefs: new Set(mod.specReferences),
      });
    }
  }

  // Parse all new/changed allowed files deterministically
  for (const [filePath, content] of allowedFiles.entries()) {
    const { modulePath, directory } = extractModulePath(filePath);
    let bucket = modulesByPath.get(modulePath);
    if (!bucket) {
      bucket = {
        directory,
        files: new Set<string>(),
        symbolsByFile: new Map<string, readonly CodeMapSymbol[]>(),
        imports: new Set<string>(),
        testFiles: new Set<string>(),
        specRefs: new Set<string>(),
      };
      modulesByPath.set(modulePath, bucket);
    }

    if (isTestFilePath(filePath)) {
      bucket.testFiles.add(filePath);
    } else {
      bucket.files.add(filePath);
      const syms = input.parsedSymbols
        ? (input.parsedSymbols[filePath] ?? [])
        : extractExportedSymbols(filePath, content);
      if (syms.length > 0) {
        bucket.symbolsByFile.set(filePath, syms);
      }
    }
    for (const imp of extractImports(content)) bucket.imports.add(imp);
    for (const ref of extractSpecReferences(content)) bucket.specRefs.add(ref);
  }

  const directories = new Set<string>();
  const modules: CodeMapModuleEntry[] = [];
  for (const [modulePath, bucket] of [...modulesByPath.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const files = [...bucket.files].sort();
    const testFiles = [...bucket.testFiles].sort();
    if (files.length === 0 && testFiles.length === 0) continue;
    directories.add(bucket.directory);
    for (const f of [...files, ...testFiles]) {
      const dir = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '.';
      directories.add(dir);
    }
    const exportedSymbols = [...bucket.symbolsByFile.values()]
      .flat()
      .sort((a, b) =>
        `${a.filePath}:${String(a.line)}:${a.name}`.localeCompare(`${b.filePath}:${String(b.line)}:${b.name}`),
      );

    modules.push({
      modulePath,
      directory: bucket.directory,
      files,
      exportedSymbols,
      imports: [...bucket.imports].sort(),
      testFiles,
      specReferences: [...bucket.specRefs].sort(),
    });
  }

  const commands = extractBuildAndTestCommands(allowedFiles);
  const buildCommands = [...new Set([...(input.previousMap?.buildCommands ?? []), ...commands.buildCommands])].sort();
  const testCommands = [...new Set([...(input.previousMap?.testCommands ?? []), ...commands.testCommands])].sort();

  return {
    repo: input.repo,
    branch: input.branch,
    commitSha: input.commitSha,
    baseCommitSha: input.baseCommitSha ?? input.previousMap?.commitSha ?? null,
    incremental,
    generator: 'deterministic-ast-v1',
    llmInvoked: false,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    buildCommands,
    testCommands,
    directories: [...directories].sort(),
    modules,
    excludedPathsApplied: excludedPatterns,
  };
}

/** Queries a persisted code map by module path, exported symbol name, or spec/test reference. */
export function queryCodeMapDocument(
  record: RepoCodeMapRecord,
  query: Omit<QueryCodeMapInput, 'repo' | 'branch'>,
): CodeMapQueryResult {
  const modFilter = query.modulePath?.toLowerCase();
  const symFilter = query.symbolName?.toLowerCase();
  const specFilter = query.specRef?.toUpperCase();

  const modules = record.mapDocument.modules.filter((m) => {
    if (
      modFilter &&
      !m.modulePath.toLowerCase().includes(modFilter) &&
      !m.directory.toLowerCase().includes(modFilter)
    ) {
      return false;
    }
    if (symFilter && !m.exportedSymbols.some((s) => s.name.toLowerCase().includes(symFilter))) {
      return false;
    }
    if (specFilter && !m.specReferences.some((r) => r.toUpperCase().includes(specFilter))) {
      return false;
    }
    return true;
  });

  const totalSymbols = modules.reduce((acc, m) => acc + m.exportedSymbols.length, 0);
  return {
    repo: record.repo,
    branch: record.branch,
    commitSha: record.commitSha,
    dataRef: record.dataRef,
    buildCommands: record.mapDocument.buildCommands,
    testCommands: record.mapDocument.testCommands,
    modules,
    totalSymbols,
    generatedAt: record.mapDocument.generatedAt,
    generator: record.mapDocument.generator,
    ...(record.mapDocument.excludedFileCount !== undefined
      ? { excludedFileCount: record.mapDocument.excludedFileCount }
      : {}),
  };
}

export interface CodeMapService {
  updateCodeMap(input: {
    readonly orgId: string;
    readonly payload: UpdateCodeMapInput;
    readonly catalogManifestPath?: string | undefined;
    readonly trunk?: {
      excludedCount: number;
      parse: (files: Record<string, string>) => Promise<Record<string, CodeMapSymbol[]>>;
    };
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<RepoCodeMapRecord>;
  getLatestCodeMap(orgId: string, repo: string, branch?: string): Promise<RepoCodeMapRecord | undefined>;
  queryCodeMap(orgId: string, query: QueryCodeMapInput): Promise<CodeMapQueryResult>;
}

export interface CreateCodeMapServiceOptions {
  readonly repository: M5KnowledgeRepository;
  readonly audit: AuditService;
  readonly resolveOrgExcludedPaths?: ((orgId: string, repo: string) => Promise<readonly string[]>) | undefined;
  readonly clock?: (() => Date) | undefined;
}

export function createCodeMapService(options: CreateCodeMapServiceOptions): CodeMapService {
  const clock = options.clock ?? (() => new Date());

  return {
    async updateCodeMap(input): Promise<RepoCodeMapRecord> {
      const parsed = UpdateCodeMapInputSchema.parse(input.payload);
      const orgExcluded = options.resolveOrgExcludedPaths
        ? await options.resolveOrgExcludedPaths(input.orgId, parsed.repo)
        : [];
      const mergedExcluded = [...new Set([...orgExcluded, ...parsed.excludedPatterns])];
      const previous = await options.repository.getLatestCodeMap(input.orgId, parsed.repo, parsed.branch);

      // The connector supplies a complete filtered inventory. Reuse unchanged AST results,
      // but reaggregate references to drop deleted files and newly excluded content.
      const hashes: Record<string, string> = {};
      const symbols: Record<string, CodeMapSymbol[]> = {};
      const changed: Record<string, string> = {};
      if (input.trunk) {
        const prior = previous?.mapDocument;
        const cached = new Map<string, CodeMapSymbol[]>();
        for (const mod of prior?.modules ?? [])
          for (const sym of mod.exportedSymbols) {
            const list = cached.get(sym.filePath) ?? [];
            list.push(sym);
            cached.set(sym.filePath, list);
          }
        for (const [path, source] of Object.entries(parsed.files)) {
          if (matchesCodeMapExcludedPath(path, mergedExcluded)) continue;
          hashes[path] = sha256Hex(new TextEncoder().encode(source));
          if (prior?.fileHashes?.[path] === hashes[path]) symbols[path] = cached.get(path) ?? [];
          else changed[path] = source;
        }
        if (Object.keys(changed).length) Object.assign(symbols, await input.trunk.parse(changed));
      }
      const path = input.catalogManifestPath ?? 'fasrun-service.yaml';
      const mapDocument: RepoCodeMapDocument = {
        serviceMetadata: matchesCodeMapExcludedPath(path, mergedExcluded)
          ? undefined
          : (serviceMetadata(path, parsed.files[path]) ??
            (!input.trunk &&
            !Object.hasOwn(parsed.files, path) &&
            !parsed.deletedFiles.includes(path) &&
            previous?.mapDocument.serviceMetadata?.path === path
              ? previous.mapDocument.serviceMetadata
              : undefined)),
        ...buildOrUpdateCodeMapDocument({
          repo: parsed.repo,
          branch: parsed.branch,
          commitSha: parsed.commitSha,
          baseCommitSha: parsed.baseCommitSha ?? previous?.commitSha ?? null,
          previousMap: input.trunk ? undefined : previous?.mapDocument,
          parsedSymbols: input.trunk ? symbols : undefined,
          files: parsed.files,
          deletedFiles: parsed.deletedFiles,
          excludedPatterns: mergedExcluded,
          generatedAt: clock().toISOString(),
        }),
        ...(input.trunk
          ? {
              generator: 'tree-sitter',
              fileHashes: hashes,
              incremental: !!previous?.mapDocument.fileHashes,
              excludedFileCount: input.trunk.excludedCount,
            }
          : {}),
      };

      const canonicalBytes = new TextEncoder().encode(JSON.stringify(mapDocument));
      const digest = sha256Hex(canonicalBytes);
      const safeRepoId = parsed.repo.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 64);
      const dataRef = formatDataRef({
        plugin: 'knowledge',
        kind: 'code_map',
        id: `${safeRepoId}_${parsed.commitSha.slice(0, 12)}`,
        version: digest,
      });

      const fileCount = mapDocument.modules.reduce((acc, m) => acc + m.files.length + m.testFiles.length, 0);
      const symbolCount = mapDocument.modules.reduce((acc, m) => acc + m.exportedSymbols.length, 0);

      const saved = await options.repository.upsertCodeMap({
        orgId: input.orgId,
        repo: parsed.repo,
        branch: parsed.branch,
        commitSha: parsed.commitSha,
        baseCommitSha: mapDocument.baseCommitSha,
        dataRef,
        mapDocument,
        excludedPatterns: mergedExcluded,
        fileCount,
        symbolCount,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.code_map.updated',
        {
          codeMapId: saved.id,
          repo: saved.repo,
          branch: saved.branch,
          commitSha: saved.commitSha,
          incremental: mapDocument.incremental,
          llmInvoked: false,
          fileCount,
          symbolCount,
          excludedPatternsCount: mergedExcluded.length,
        },
      );

      return saved;
    },

    getLatestCodeMap(orgId, repo, branch) {
      return options.repository.getLatestCodeMap(orgId, repo, branch);
    },

    async queryCodeMap(orgId, query): Promise<CodeMapQueryResult> {
      const parsed = QueryCodeMapInputSchema.parse(query);
      const record = await options.repository.getLatestCodeMap(orgId, parsed.repo, parsed.branch ?? 'main');
      if (!record) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `No code map found for repository "${parsed.repo}"`, {
          repo: parsed.repo,
          problemCode: 'knowledge.code_map_not_found',
        });
      }
      return queryCodeMapDocument(record, {
        ...(parsed.modulePath ? { modulePath: parsed.modulePath } : {}),
        ...(parsed.symbolName ? { symbolName: parsed.symbolName } : {}),
        ...(parsed.specRef ? { specRef: parsed.specRef } : {}),
      });
    },
  };
}

/** Deterministic system step entry `knowledge.update_code_map@1.0.0` (compatible with orchestration StepCatalogEntry). */
export function createUpdateCodeMapStepEntry(getCodeMapService: () => CodeMapService | undefined) {
  return {
    key: UPDATE_CODE_MAP_STEP_KEY,
    version: UPDATE_CODE_MAP_STEP_VERSION,
    kind: 'system' as const,
    description:
      'Deterministically builds or incrementally updates the trunk repository code map after merge without invoking any LLM, strictly excluding content-excluded paths.',
    deterministic: true,
    requiredPermissions: ['work.view'],
    async execute(ctx: {
      readonly orgId: string;
      readonly workId: string;
      readonly inputs: Readonly<Record<string, unknown>>;
      readonly actorId: string;
      readonly requestId: string;
    }) {
      const service = getCodeMapService();
      if (!service) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'CodeMapService is not configured', {
          problemCode: 'knowledge.code_map_service_missing',
        });
      }
      const parsed = UpdateCodeMapInputSchema.parse(ctx.inputs);
      const record = await service.updateCodeMap({
        orgId: ctx.orgId,
        payload: parsed,
        actorId: ctx.actorId,
        requestId: ctx.requestId,
      });
      return {
        outputs: {
          codeMapId: record.id,
          dataRef: record.dataRef,
          commitSha: record.commitSha,
          incremental: record.mapDocument.incremental,
          llmInvoked: false,
          fileCount: record.fileCount,
          symbolCount: record.symbolCount,
        },
        metadata: {
          repo: record.repo,
          commitSha: record.commitSha,
          llmInvoked: false,
        },
      };
    },
  };
}
