import { spawnSync } from 'node:child_process';
import { Blocked } from './exit-code.mjs';

export function git(cwd, args, { optional = false, input, binary = false } = {}) {
  const result = spawnSync('git', args, {
    cwd,
    input,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
    maxBuffer: 256 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (optional && result.status !== null) return null;
    throw new Error('git ' + args[0] + ' failed: ' + result.stderr.toString().trim());
  }
  return binary ? result.stdout : result.stdout.toString('utf8');
}

export function resolveBaseline(cwd, explicit, env = process.env) {
  const read = (...args) => git(cwd, args, { optional: true })?.trim();
  const sha = (ref) => read('rev-parse', '--verify', '--end-of-options', ref + '^{commit}');
  const headSha = sha('HEAD');
  if (!headSha) throw new Blocked('Missing HEAD');
  const current = read('symbolic-ref', '--short', 'HEAD');
  const configured = read('config', '--local', '--get', 'fasrun.uiGuardBase');
  const remoteHead = read('symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  // An explicit target (including the PR target) cannot silently fall back to another branch.
  const pr = env.GITHUB_BASE_REF;
  const candidates =
    explicit !== undefined
      ? [explicit]
      : pr
        ? ['origin/' + pr, 'refs/heads/' + pr]
        : configured
          ? [configured]
          : [remoteHead, 'origin/main'];
  for (const baseRef of candidates) {
    if (!baseRef || baseRef.startsWith('-') || /@\{(?:u|upstream)\}/i.test(baseRef)) continue;
    const symbolic = read('rev-parse', '--symbolic-full-name', '--verify', '--end-of-options', baseRef);
    if (
      current &&
      (symbolic === 'refs/remotes/origin/' + current || symbolic === 'refs/heads/' + current) &&
      !['main', 'master'].includes(current)
    )
      continue;
    const baseSha = sha(baseRef);
    if (!baseSha) continue;
    const mergeBaseSha = read('merge-base', baseSha, headSha);
    if (!mergeBaseSha) throw new Blocked('No merge-base for ' + baseRef + ' and HEAD');
    return { baseRef, baseSha, mergeBaseSha, headSha };
  }
  throw new Blocked(
    'Missing or invalid comparison base: ' + (explicit ?? pr ?? configured ?? 'origin/HEAD or origin/main'),
  );
}
