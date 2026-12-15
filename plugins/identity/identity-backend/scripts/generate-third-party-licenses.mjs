#!/usr/bin/env node
// Build-time generator for B20 About Fasrun third-party open-source license inventory (SF-7 T002, D-2, R-identity-006.S2).
// Scans node_modules/.pnpm for resolved third-party packages declared in the workspace lockfile and emits a deterministic JSON manifest.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..');
const PNPM_STORE_DIR = join(REPO_ROOT, 'node_modules/.pnpm');
const OUTPUT_PATH = resolve(SCRIPT_DIR, '../src/generated/third-party-licenses.json');

function extractRepositoryUrl(repository) {
  if (!repository) return undefined;
  const raw = typeof repository === 'string' ? repository : repository.url;
  if (typeof raw !== 'string' || raw.trim().length === 0) return undefined;
  return raw
    .trim()
    .replace(/^git\+/, '')
    .replace(/\.git$/, '');
}

function extractLicense(manifest) {
  if (typeof manifest.license === 'string' && manifest.license.trim().length > 0) {
    return manifest.license.trim();
  }
  if (manifest.license && typeof manifest.license === 'object' && typeof manifest.license.type === 'string') {
    return manifest.license.type.trim();
  }
  if (Array.isArray(manifest.licenses) && manifest.licenses.length > 0) {
    const types = manifest.licenses
      .map((item) => (typeof item === 'string' ? item : item?.type))
      .filter((v) => typeof v === 'string' && v.trim().length > 0);
    if (types.length > 0) return types.join(' OR ');
  }
  return 'UNKNOWN';
}

function scanDirectoryPackages(baseDir, results) {
  if (!existsSync(baseDir)) return;
  for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (entry.name.startsWith('@')) {
      const scopeDir = join(baseDir, entry.name);
      for (const scoped of readdirSync(scopeDir, { withFileTypes: true })) {
        if (!scoped.isDirectory() && !scoped.isSymbolicLink()) continue;
        const pkgJsonPath = join(scopeDir, scoped.name, 'package.json');
        if (!existsSync(pkgJsonPath)) continue;
        readPackageManifest(pkgJsonPath, results);
      }
      continue;
    }
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const pkgJsonPath = join(baseDir, entry.name, 'package.json');
    if (!existsSync(pkgJsonPath)) continue;
    readPackageManifest(pkgJsonPath, results);
  }
}

function readPackageManifest(pkgJsonPath, results) {
  try {
    const manifest = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
    if (typeof manifest.name !== 'string' || typeof manifest.version !== 'string') return;
    if (manifest.name.startsWith('@fasrun/')) return;
    const key = `${manifest.name}@${manifest.version}`;
    if (results.has(key)) return;
    const repository = extractRepositoryUrl(manifest.repository);
    results.set(key, {
      name: manifest.name,
      version: manifest.version,
      license: extractLicense(manifest),
      ...(repository ? { repository } : {}),
    });
  } catch {
    // Skip unreadable or malformed third-party package manifests.
  }
}

export function generateThirdPartyLicenses(options = {}) {
  const pnpmStoreDir = options.pnpmStoreDir ?? PNPM_STORE_DIR;
  const outputPath = options.outputPath ?? OUTPUT_PATH;
  const results = new Map();

  if (existsSync(pnpmStoreDir)) {
    for (const storeEntry of readdirSync(pnpmStoreDir, { withFileTypes: true })) {
      if (!storeEntry.isDirectory() || storeEntry.name === 'node_modules') continue;
      scanDirectoryPackages(join(pnpmStoreDir, storeEntry.name, 'node_modules'), results);
    }
  }

  const packages = [...results.values()].sort((a, b) =>
    a.name === b.name ? a.version.localeCompare(b.version) : a.name.localeCompare(b.name),
  );

  const generatedAt = options.generatedAt ?? new Date().toISOString().slice(0, 10);
  const document = {
    generatedAt,
    count: packages.length,
    packages,
  };

  if (options.write !== false) {
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  }

  return document;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const doc = generateThirdPartyLicenses();
  process.stdout.write(`Generated third-party license manifest with ${doc.count} packages at ${OUTPUT_PATH}\n`);
}
