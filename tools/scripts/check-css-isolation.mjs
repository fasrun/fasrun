import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sep } from 'node:path';
import { inspectCss, inspectBuiltCss, compareIsolation, dimensions } from './src/css-isolation-checks.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const ledger = root + 'tools/css-isolation-ratchet.json';
const baseline = JSON.parse(readFileSync(ledger, 'utf8'));
const paths = globSync(
  [
    'apps/fasrun-portal-web/src/**/*.css',
    'packages/frontend-app/src/**/*.css',
    'plugins/*/*-{web,react,web-module-*}/src/**/*.css',
  ],
  { cwd: root },
)
  .map((p) => p.split(sep).join('/'))
  .sort();
const actual = {};
const failures = [];
// Compare the checked-in ledger with the target revision as well as the working tree.
// The initial rollout has no ledger in its parent.
const base = process.env.CSS_ISOLATION_BASE;
if (base && !/^0+$/.test(base)) {
  if (!/^[0-9a-f]{40}$/.test(base)) throw new Error('Invalid CSS isolation base SHA');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const path = 'tools/css-isolation-ratchet.json';
  if (git('ls-tree', '--name-only', base, '--', path).trim()) {
    const previous = JSON.parse(git('show', base + ':' + path));
    failures.push(...compareIsolation(baseline, previous));
  }
}
if (process.argv.includes('--built')) {
  const css = globSync('apps/fasrun-portal-web/dist/web/static/css/**/*.css', { cwd: root });
  if (!css.length) failures.push('缺少门户生产 CSS，请先构建');
  for (const file of css) failures.push(...inspectBuiltCss(file, readFileSync(root + file, 'utf8')));
  console.log('已检查生产 CSS', css.length, '份');
}

for (const file of paths) {
  const { counts, errors } = inspectCss(file, readFileSync(root + file, 'utf8'));
  failures.push(...errors);
  if (Object.keys(counts).length) actual[file] = counts;
}
failures.push(...compareIsolation(actual, baseline));
console.log(
  'CSS 隔离检查',
  paths.length,
  '个文件，存量',
  Object.keys(actual).length,
  '个文件',
  Object.fromEntries(dimensions.map((k) => [k, Object.values(actual).reduce((n, c) => n + (c[k] ?? 0), 0)])),
);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else if (process.argv.includes('--ratchet-tighten')) {
  writeFileSync(ledger, JSON.stringify(actual, null, 2) + '\n');
} else if (JSON.stringify(actual) !== JSON.stringify(baseline)) {
  console.error('请运行 pnpm check:css-isolation --ratchet-tighten 收紧隔离棘轮');
  process.exitCode = 1;
}
