import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { signOffRange } from './execution-runner.js';

it.each([1, 3])('signs %i empty commits in a linked worktree without global credentials', async (count) => {
  const root = mkdtempSync(join(tmpdir(), 'dco-'));
  const cwd = join(root, 'tree');
  const git = (dir: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false', ...args],
      { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' } },
    ).trim();
  try {
    git(root, 'init', '-q');
    git(root, 'commit', '--allow-empty', '-qm', 'base');
    const base = git(root, 'rev-parse', 'HEAD');
    git(root, 'worktree', 'add', '--detach', '-q', cwd);
    for (let i = 0; i < count; i++) git(cwd, 'commit', '--allow-empty', '-qm', 'work' + i);
    if (count === 1) {
      writeFileSync(join(cwd, 'pending'), 'staged');
      git(cwd, 'add', 'pending');
    }
    await signOffRange(cwd, base, { requireDco: true, signOffName: 'Automation', signOffEmail: 'bot@example.test' });
    expect(
      git(cwd, 'log', '--format=%B', base + '..HEAD').match(/Signed-off-by: Automation <bot@example.test>/g),
    ).toHaveLength(count);
    expect(git(cwd, 'diff', '--cached', '--name-only')).toBe(count === 1 ? 'pending' : '');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
