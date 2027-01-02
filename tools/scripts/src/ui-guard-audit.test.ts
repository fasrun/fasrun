import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, renameSync, symlinkSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
vi.setConfig({ testTimeout: 30000 });

const cli = resolve(import.meta.dirname, '../../../skills/fasrun-ui-guard/scripts/audit.mjs');
const good = '@layer fasrun.page { .title { color:var(--fasrun-color-primary) } }';
const bad = '@layer fasrun.page { .pageTitle, button { color:inherit } }';
const page = 'Page.module.css';
const roots: string[] = [];
afterEach(() => {
  for (const cwd of roots.splice(0)) rmSync(cwd, { recursive: true, force: true });
});
function fixture(initial = good) {
  const cwd = mkdtempSync(join(tmpdir(), 'guard-'));
  roots.push(cwd);
  const env = {
    ...process.env,
    CI: 'false',
    GITHUB_BASE_REF: '',
    UI_GUARD_CI_MIN_TIER: 'd1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const git = (...args: string[]) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trimEnd();
  function write(path: string, body: string) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), body);
  }
  function commit() {
    git('add', '-A');
    git('commit', '-qm', 'fixture');
  }
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  write(page, initial);
  commit();
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('switch', '-qc', 'feature');
  function run(expected: number, ...args: string[]) {
    const before = git('status', '--porcelain', '-z');
    const index = readFileSync(join(cwd, '.git/index'));
    const result = spawnSync(process.execPath, [cli, '--json', ...args], { cwd, env, encoding: 'utf8' });
    expect(result.status, result.stderr + result.stdout.slice(0, 450)).toBe(expected);
    expect(readFileSync(join(cwd, '.git/index'))).toEqual(index);
    expect(git('status', '--porcelain', '-z')).toBe(before);
    const data = JSON.parse(result.stdout) as {
      baseline: { baseRef: string; mergeBaseSha: string };
      exitCode: number;
      effectiveTier: string;
      status: string;
      counts: Record<string, number>;
      checks: { name: string; status: string }[];
      snapshots: Record<
        'index' | 'head' | 'worktree',
        { status: string; deleted: string[]; findings: { path: string; attribution: string; message: string }[] }
      >;
      changes: { staged: { status: string; oldPath: string; path: string }[] };
    };
    expect(data.exitCode).toBe(expected);
    return data;
  }
  return { git, write, commit, run, cwd, env };
}
it('#10 #11 #18 detects untracked files at both depths and the bare comma branch', () => {
  const { write, run } = fixture();
  const paths = ['Root.css', 'a/b/with space\nand\ttab.module.css'];
  for (const name of paths) write(name, bad);
  const data = run(1);
  expect(data.snapshots.worktree.findings.map((f) => f.path)).toEqual(paths);
  expect(data.counts['NEW']).toBe(2);
});
it('#12 #19 never uses a pushed feature upstream as baseline', () => {
  const { git, write, commit, run } = fixture();
  write(page, bad);
  commit();
  git('remote', 'add', 'origin', '.');
  git('update-ref', 'refs/remotes/origin/feature', 'HEAD');
  git('branch', '--set-upstream-to=origin/feature', 'feature');
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/feature');
  expect(git('rev-parse', '@{upstream}')).toBe(git('rev-parse', 'HEAD'));
  expect(run(1).baseline.baseRef).toBe('origin/main');
  expect(run(1, '--target', 'head').baseline.mergeBaseSha).toBe(git('rev-parse', 'main'));
  run(2, '--base', 'origin/feature');
});
it('#13 isolates staged MM from the repaired working file', () => {
  const { write, git, run } = fixture();
  write(page, bad);
  git('add', page);
  write(page, good);
  expect(run(0).snapshots.index.status).toBe('FAIL');
  run(1, '--target', 'index');
  run(1, '--target', 'all');
});
it('#14 explicit, missing and unrelated bases block, configured and PR bases have precedence', () => {
  const { git, run, env } = fixture();
  run(2, '--base', 'missing');
  git('update-ref', '-d', 'refs/remotes/origin/main');
  run(2);
  git('config', 'fasrun.uiGuardBase', 'main');
  expect(run(0).baseline.baseRef).toBe('main');
  git('update-ref', 'refs/remotes/origin/trunk', 'HEAD');
  env.GITHUB_BASE_REF = 'trunk';
  expect(run(0).baseline.baseRef).toBe('origin/trunk');
  const unrelated = git('commit-tree', 'HEAD^{tree}', '-m', 'unrelated');
  run(2, '--base', unrelated);
}, 15000);
it('#20 HEAD failure is diagnostic only when auditing repaired index or worktree', () => {
  const { write, git, commit, run } = fixture();
  write(page, bad);
  commit();
  write(page, good);
  git('add', page);
  run(1, '--target', 'head');
  run(0, '--target', 'index');
  run(0);
  run(1, '--target', 'all');
});
it('#21 unresolved conflict blocks before reading an index blob', () => {
  const { write, git, commit, run, cwd, env } = fixture();
  write(page, bad);
  commit();
  git('switch', '-q', 'main');
  write(page, good + '/*other*/');
  commit();
  git('switch', '-q', 'feature');
  expect(spawnSync('git', ['merge', 'main'], { cwd, env }).status).toBe(1);
  expect(git('ls-files', '-u')).toContain(page);
  expect(run(2).status).toBe('BLOCKED');
});
it('#22 preserves deletion impact, rename/copy pairs and rejects external links', () => {
  const { write, git, commit, run, cwd } = fixture();
  write('obsolete.txt', 'old');
  write('link.txt', 'old link');
  commit();
  renameSync(join(cwd, page), join(cwd, 'Renamed.module.css'));
  write('Copy.module.css', good);
  rmSync(join(cwd, 'obsolete.txt'));
  rmSync(join(cwd, 'link.txt'));
  symlinkSync('/not-an-existing-file', join(cwd, 'link.txt'));
  git('add', '-A');
  const data = run(1, '--target', 'index');
  expect(data.changes.staged.map((f) => f.status).sort()).toEqual(['C', 'D', 'R', 'T']);
  expect(data.changes.staged.filter((f) => f.oldPath === page)).toHaveLength(2);
  expect(data.snapshots.index.deleted).toContain('obsolete.txt');
  expect(data.snapshots.index.findings[0]?.message).toContain('symbolic link');
});
it.each(['packages/ui/src/token-source.ts', 'skills/fasrun-ui-guard/scripts/audit.mjs', 'tools/demo-ratchet.json'])(
  '#15 #23 upgrades %s even without a Fasrun toolchain',
  (path) => {
    const { write, run } = fixture();
    write(path, '{}');
    const data = run(2, '--tier', 'd1');
    expect(data.effectiveTier).toBe('d3');
    expect(data.checks.some((c) => c.status === 'NOT_RUN')).toBe(false);
  },
);
it('requires Visual Regression in the D2 plan even when the toolchain is unavailable', () => {
  const { run } = fixture();
  const data = run(2, '--tier', 'd2');
  expect(data.effectiveTier).toBe('d2');
  expect(data.checks).toContainEqual({ name: 'Visual Regression', required: true, status: 'BLOCKED' });
});
it('#24 compares identical evidence and reports a repaired baseline as RESOLVED', () => {
  const { write, run } = fixture(bad);
  write(page, bad + '/*unchanged issue*/');
  expect(run(1).counts['PRE_EXISTING']).toBe(1);
  write(page, good);
  expect(run(0).counts['RESOLVED']).toBe(1);
});
it('#16 #17 #22 never downgrades failures and rejects unknown Git status', () => {
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
   import {aggregate,codes} from './lib/exit-code.mjs';
   import {attribute} from './lib/failure-attribution.mjs';
   import {parseStatus} from './lib/git-snapshots.mjs';
   import {resolveTier} from './lib/tier-resolver.mjs';
   import {report} from './lib/reporter.mjs';
   const checks=[{name:'ESLint',status:'PASS',required:true},{name:'Visual Regression',status:'BLOCKED',required:true}];
   const reportFor=()=>report('worktree',{}, {},{worktree:{checks,findings:attribute([{key:'x'}]),scannedFiles:1}},['worktree']);
   const blocked=reportFor();
   checks[0].status='FAIL';
   const failure=reportFor();
   let invalid=false;
   try{parseStatus('X\\0foo\\0')}catch{invalid=true}
   console.log(JSON.stringify([invalid,blocked.exitCode,blocked.checks.find(c=>c.name==='ESLint').status,failure.counts.UNKNOWN,failure.exitCode,
     codes[aggregate([...checks,{status:'NOT_RUN',required:true}])],resolveTier('d1',['packages/ui/src/Button.tsx'],{}).effectiveTier,resolveTier('d1',[],{CI:'true'}).effectiveTier]));
 `,
    ],
    { cwd: dirname(cli), encoding: 'utf8' },
  );
  expect(JSON.parse(result)).toEqual([true, 2, 'PASS', 1, 1, 3, 'd2', 'd3']);
});

it('checks the target contents for raw tokens, style injection and declarations', () => {
  const { write, run } = fixture();
  write('x.css', '@layer fasrun.page { .box { color:#abcdef !important } }');
  write('Page.tsx', 'const page=<button style={{color:"red"}}/>');
  const data = run(1);
  expect(data.counts['NEW']).toBe(4);
  expect(data.snapshots.index.status).toBe('PASS');
});
