#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { git, resolveBaseline } from './lib/git-baseline.mjs';
import { discover } from './lib/git-snapshots.mjs';
import { resolveTier } from './lib/tier-resolver.mjs';
import { runChecks, scanSnapshots, stages } from './lib/check-runner.mjs';
import { aggregate, Blocked, codes } from './lib/exit-code.mjs';
import { report, markdown } from './lib/reporter.mjs';

const args = process.argv.slice(2);
let target = 'worktree',
  tier = 'd1',
  baseline = { baseRef: null, baseSha: null, mergeBaseSha: null, headSha: null };
function audit() {
  const { values } = parseArgs({
    args,
    options: {
      tier: { type: 'string', default: tier },
      target: { type: 'string', default: target },
      base: { type: 'string' },
      strict: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  target = values.target;
  tier = values.tier;
  if (!['head', 'index', 'worktree', 'all'].includes(target) || !['d1', 'd2', 'd3'].includes(tier))
    throw new Error('Invalid --target or --tier');
  const cwd = git(process.cwd(), ['rev-parse', '--show-toplevel'], { optional: true })?.trimEnd();
  if (!cwd) throw new Blocked('Not a Git worktree');
  baseline = resolveBaseline(cwd, values.base);
  const repo = discover(cwd, baseline);
  const snapshots = scanSnapshots(repo, !!values.strict);
  const selected = [];
  for (const [name, snapshot] of Object.entries(snapshots)) {
    Object.assign(snapshot, resolveTier(tier, repo.paths[name]));
    snapshot.selected = target === 'all' || target === name;
    if (snapshot.selected) {
      selected.push(name);
      snapshot.checks = runChecks(repo, name, snapshot, snapshot.effectiveTier);
      snapshot.status = aggregate(snapshot.checks);
    } else snapshot.status = snapshot.findings.some((f) => f.attribution !== 'RESOLVED') ? 'FAIL' : 'PASS';
  }
  return report(target, baseline, repo.changes, snapshots, selected);
}
let result;
try {
  result = audit();
} catch (error) {
  const status = error instanceof Blocked ? 'BLOCKED' : 'ERROR';
  result = {
    mode: 'D',
    target,
    status,
    exitCode: codes[status],
    baseline,
    requestedTier: tier,
    effectiveTier: 'UNKNOWN',
    reason: error.message,
    scannedFiles: 0,
    newViolations: 'UNKNOWN',
    unknownAttributions: 'UNKNOWN',
    privateComponents: 'UNKNOWN',
    cssPollutionDelta: 'UNKNOWN',
    counts: { NEW: null, PRE_EXISTING: null, RESOLVED: null, UNKNOWN: null },
    snapshots: {},
    checks: stages.map((name) => ({ name, required: true, status, summary: error.message })),
  };
}
process.stdout.write((args.includes('--json') ? JSON.stringify(result) : markdown(result)) + '\n');
process.exitCode = result.exitCode;
