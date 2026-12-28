import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { BASELINE_COMMIT_INSTRUCTION, createNodeExecutionRunner, signOffRange } from './execution-runner.js';

const git = (dir: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false', ...args],
    { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1' } },
  ).trim();

it.each([1, 3])('signs %i empty commits in a linked worktree without global credentials', async (count) => {
  const root = mkdtempSync(join(tmpdir(), 'dco-'));
  const cwd = join(root, 'tree');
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

it.each([
  { change: 'amend', requireDco: true },
  { change: 'amend', requireDco: false },
  { change: 'reset', requireDco: true },
  { change: 'post-hook reset', requireDco: true },
])('rejects a baseline $change before delivery checks (DCO: $requireDco)', async ({ change, requireDco }) => {
  const root = mkdtempSync(join(tmpdir(), 'runner-baseline-'));
  try {
    git(root, 'init', '-q', '-b', 'main');
    git(root, 'commit', '--allow-empty', '-qm', 'initial');
    git(root, 'commit', '--allow-empty', '-qm', 'already delivered');
    const base = git(root, 'rev-parse', 'HEAD');
    const validateSpec = vi.fn(() => Promise.resolve(''));
    const reviewCommit = vi.fn(() => Promise.resolve());
    const result = await createNodeExecutionRunner().start({
      runId: 'run_test',
      workId: 'wrk_test',
      orgId: 'org_test',
      executorKey: 'codex',
      attemptNumber: 1,
      repoDir: root,
      runRootDir: join(root, 'runs'),
      useAttemptDirectory: true,
      baseBranch: 'main',
      prompt: requireDco ? '验证并补勾 tasks.md' : BASELINE_COMMIT_INSTRUCTION,
      commitPolicy: { requireDco },
      postHooks:
        change === 'post-hook reset'
          ? [{ name: 'rewritten', command: 'git reset --hard HEAD~2', timeoutSeconds: 10 }]
          : [],
      validateSpec,
      reviewCommit,
      execute(ctx) {
        expect(ctx.prompt.split(BASELINE_COMMIT_INSTRUCTION)).toHaveLength(2);
        expect(ctx.prompt).toContain('严禁 git commit --amend、git rebase 或 git reset');
        expect(ctx.prompt).toContain('补测或勾选 tasks.md，也必须新增一笔提交');
        if (change === 'reset') git(ctx.worktreeDir, 'reset', '--hard', 'HEAD^');
        else if (change === 'post-hook reset')
          git(ctx.worktreeDir, 'commit', '--allow-empty', '-qm', 'docs: add tests');
        else git(ctx.worktreeDir, 'commit', '--amend', '--allow-empty', '-qm', 'docs: check off task');
        return Promise.resolve({ exitCode: 0 });
      },
    }).result;
    expect(result).toMatchObject({
      status: 'failed',
      failureKind: 'hook_failed',
      failureDetail: '提交历史已改写基线提交，请基于基线 HEAD 新增提交，严禁 amend 或改写基线历史。',
      baseCommitSha: base,
    });
    expect(validateSpec).not.toHaveBeenCalled();
    expect(reviewCommit).not.toHaveBeenCalled();
    expect(git(root, 'rev-parse', 'HEAD')).toBe(base);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
