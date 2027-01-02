import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Linter } from 'eslint';
import { designParser, designRule } from '@fasrun/eslint-config';
import { noDeepUiImport } from '../../../../tools/eslint-plugin-fasrun/src/rules/design.js';
import { inspectCss, compareIsolation } from '../../../../tools/scripts/src/css-isolation-checks.ts';
import { filesFor, materialize } from './git-snapshots.mjs';
import { attribute } from './failure-attribution.mjs';
import { Blocked } from './exit-code.mjs';

const ledger = 'tools/css-isolation-ratchet.json';
// Generated UI layers and the separate Keycloak theme have their own entrypoints.
const css = (path) =>
  path.endsWith('.css') && !/^packages\/ui\/src\/(?:tokens|styles)\.css$|^deploy\/keycloak-theme\//.test(path);
const code = (path) =>
  /\.[jt]sx?$/.test(path) &&
  !/\.(?:test|spec)\./.test(path) &&
  (!path.includes('/') ||
    /^(?:apps\/|packages\/(?:ui|frontend-app)\/|plugins\/[^/]+\/[^/]+-(?:react|web|web-module-[^/]+)\/)/.test(path));
const include = (p) => css(p) || code(p) || p === ledger;
const linter = new Linter();
const rules = {
  noDeepUiImport,
  ...Object.fromEntries(['inlineVisualStyles', 'inlineStyleTags', 'rawControls'].map((k) => [k, designRule(k, true)])),
};
function lintText(path, body) {
  const config = {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: { parser: designParser },
    plugins: { guard: { rules } },
    rules: Object.fromEntries(Object.keys(rules).map((k) => ['guard/' + k, 'error'])),
  };
  return linter
    .verify(body, config, { filename: path, allowInlineConfig: false })
    .filter((m) => m.ruleId !== 'guard/rawControls' || !path.startsWith('packages/ui/'));
}
function issue(path, check, message, key = message) {
  return { path, check, message, key: JSON.stringify([path, check, key]) };
}
function inspect(path, file, limits, cache) {
  if (file.unsafe) return [issue(path, 'Git Snapshot', 'External symbolic link')];
  if (file.body === undefined || path === ledger) return [];
  const { body } = file;
  const cacheKey =
    path +
    ':' +
    createHash('sha256')
      .update(body)
      .update(JSON.stringify(limits[path] ?? {}))
      .digest('hex');
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const findings = [];
  if (css(path)) {
    const clean = body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)]*\)/gi, '');
    for (const token of clean.matchAll(/#[a-f\d]{3,8}\b|!\s*important\b/gi)) {
      if (token[0][0] === '#' && !/^[^;{}]*[;}]/.test(clean.slice(token.index))) continue;
      findings.push(issue(path, 'Design Tokens', 'Disallowed CSS value ' + token[0]));
    }
    try {
      const { counts, errors } = inspectCss(path, body);
      for (const text of errors)
        findings.push(issue(path, 'CSS Isolation', text, text.slice(path.length).replace(/^:\d+ /, '')));
      for (const text of compareIsolation({ [path]: counts }, limits))
        findings.push(issue(path, 'CSS Isolation', text));
    } catch (e) {
      if (e.name !== 'CssSyntaxError') throw e;
      findings.push(issue(path, 'CSS Isolation', 'CSS syntax: ' + e.reason));
    }
  }
  if (code(path)) {
    const lines = body.split('\n');
    // Match the official token detector's product sources. CLI templates and
    // browser test fixtures are outside its scope but still get ESLint above.
    const product = !path.startsWith('apps/') || path.startsWith('apps/fasrun-portal-web/src/');
    if (product && !path.endsWith('/token-source.ts')) {
      for (const token of body.matchAll(/(?:[:=,(]\s*|['"\x60])#(?:[a-f\d]{8}|[a-f\d]{6}|[a-f\d]{4}|[a-f\d]{3})\b/gi)) {
        findings.push(issue(path, 'Design Tokens', 'Literal color ' + token[0].trim()));
      }
    }
    for (const m of lintText(path, body)) {
      findings.push(issue(path, 'ESLint', m.line + ': ' + m.message, [m.ruleId, m.message, lines[m.line - 1]?.trim()]));
    }
  }
  if (/fasrun-ds-exempt\s*:/.test(body)) findings.push(issue(path, 'Design Tokens', 'Unregistered exemption'));
  cache.set(cacheKey, findings);
  return findings;
}

export function scanSnapshots(repo, strict) {
  const cache = new Map();
  const base = filesFor(repo, 'base', [...new Set([...repo.paths.worktree, ledger])], include);
  const snapshots = {};
  for (const name of ['head', 'index', 'worktree']) {
    const paths = repo.paths[name];
    const files = filesFor(repo, name, [...new Set([...paths, ledger])], include);
    const findings = [];
    let limits = {};
    if (!strict) {
      try {
        const declared = JSON.parse(files.get(ledger)?.body ?? '{}');
        const prior = JSON.parse(base.get(ledger)?.body ?? 'null');
        limits = declared;
        if (prior)
          for (const message of compareIsolation(declared, prior))
            findings.push({ ...issue(ledger, 'CSS Isolation', message), attribution: 'NEW' });
      } catch {
        findings.push({ ...issue(ledger, 'CSS Isolation', 'Invalid ratchet'), attribution: 'UNKNOWN' });
      }
    }
    const deleted = [];
    for (const path of paths) {
      const file = files.get(path);
      if (file.deleted) deleted.push(path);
      const now = inspect(path, file, limits, cache);
      const before = inspect(path, base.get(path), limits, cache);
      findings.push(...attribute(now, before));
    }
    snapshots[name] = { scannedFiles: paths.length, deleted, findings };
  }
  return snapshots;
}

export const stages = [
  'Git Snapshot',
  'Token Sync',
  'Design Tokens',
  'Style Gate',
  'CSS Isolation',
  'ESLint',
  'Typecheck',
  'Format',
  'Unit Test',
  'Production Build',
  'CSS Bundle Scan',
  'Visual Regression',
];
function commands(tier, paths) {
  const run = {};
  if (tier === 'd1') return run;
  run['Token Sync'] = [process.execPath, 'packages/ui/scripts/sync-tokens.mjs', '--check'];
  run['Design Tokens'] = ['pnpm', 'check:design-tokens'];
  run['Style Gate'] = ['pnpm', 'lint:styles'];
  run['CSS Isolation'] = ['pnpm', 'check:css-isolation'];
  const targets = paths.filter((p) => /\.[mc]?[jt]sx?$/.test(p));
  if (tier === 'd3') run.ESLint = ['pnpm', 'lint'];
  else if (targets.length) run.ESLint = ['pnpm', 'exec', 'eslint', '--', ...targets];
  run.Typecheck = ['pnpm', 'typecheck'];
  run.Format = ['pnpm', 'format:check'];
  if (tier === 'd3') {
    run['Production Build'] = ['pnpm', 'build'];
    run['CSS Bundle Scan'] = ['pnpm', 'check:css-isolation', '--built'];
    run['Unit Test'] = [
      'pnpm',
      '--workspace-concurrency=2',
      '--filter',
      '@fasrun/ui',
      '--filter',
      '@fasrun/frontend-app',
      '--filter',
      '@fasrun/plugin-*-web*',
      '--filter',
      '@fasrun/plugin-*-react',
      '--filter',
      '@fasrun/fasrun-portal-web',
      '--filter',
      '@fasrun/scripts',
      '--filter',
      '@fasrun/eslint-*',
      'test',
    ];
    run['Visual Regression'] = ['pnpm', 'test:visual-regression'];
  } else run['Unit Test'] = ['pnpm', '--filter', '@fasrun/ui', 'test'];
  return run;
}

function execute(cwd, args) {
  const [cmd, ...argv] = args;
  const result = spawnSync(cmd, argv, {
    cwd,
    encoding: 'utf8',
    timeout: 1200000,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, CI: 'true', GIT_OPTIONAL_LOCKS: '0' },
  });
  const output = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join('\n');
  const unavailable =
    result.error?.code === 'ENOENT' ||
    /Chrome\/Chromium executable missing|ERR_PNPM_NO_IMPORTER_MANIFEST_FOUND|No projects matched the filters/.test(
      output,
    );
  const status = unavailable
    ? 'BLOCKED'
    : result.error || result.signal
      ? 'ERROR'
      : result.status === 0
        ? 'PASS'
        : 'FAIL';
  return { command: args.join(' '), status, exitCode: result.status, summary: output.slice(-1200).trim() };
}

export function runChecks(repo, name, snapshot, tier) {
  const paths = repo.paths[name].filter((p) => !snapshot.deleted.includes(p));
  const plan = commands(tier, paths);
  const checks = new Map(stages.map((label) => [label, { name: label, required: false, status: 'NOT_REQUIRED' }]));
  for (const label of ['Git Snapshot', 'ESLint', 'CSS Isolation', 'Design Tokens']) {
    checks.set(label, { name: label, required: true, status: 'PASS', source: 'snapshot' });
  }
  for (const finding of snapshot.findings) {
    if (finding.attribution !== 'RESOLVED') checks.get(finding.check).status = 'FAIL';
  }
  let cwd = repo.cwd;
  let blocked = checks.get('Git Snapshot').status === 'FAIL' ? 'Unsafe symbolic link' : null;
  try {
    if (tier !== 'd1' && !blocked) {
      if (!existsSync(join(cwd, 'tools/scripts/check-design-tokens.mjs')))
        blocked = 'Fasrun verification tools unavailable';
      else if (repo.mirror[name]) {
        cwd = materialize(repo, name);
        const install = execute(cwd, ['pnpm', 'install', '--offline', '--frozen-lockfile', '--ignore-scripts']);
        if (install.status !== 'PASS') blocked = 'Snapshot dependencies unavailable: ' + install.summary;
      }
    }
    for (const [label, args] of Object.entries(plan)) {
      const reason =
        blocked ??
        (label === 'CSS Bundle Scan' && checks.get('Production Build').status !== 'PASS'
          ? 'Production build unavailable'
          : null);
      const run = reason ? { status: 'BLOCKED', summary: reason } : execute(cwd, args);
      if (run.status === 'FAIL') {
        snapshot.findings.push({ ...issue('', label, run.summary || 'Command failed'), attribution: 'UNKNOWN' });
      }
      const existing = checks.get(label);
      checks.set(label, {
        ...run,
        name: label,
        required: true,
        status: run.status !== 'ERROR' && existing.status === 'FAIL' ? 'FAIL' : run.status,
      });
    }
  } catch (e) {
    if (!(e instanceof Blocked)) throw e;
    for (const label of Object.keys(plan)) {
      if (checks.get(label).status !== 'FAIL')
        checks.set(label, { name: label, status: 'BLOCKED', required: true, summary: e.message });
    }
  } finally {
    if (cwd !== repo.cwd) rmSync(cwd, { recursive: true, force: true });
  }
  return [...checks.values()];
}
