// Real-git lifecycle tests for NodeExecutionRunner: worktree isolation, attempt branch resume, pre/post hooks, waiting_input timeout exclusion, zero-commit failure, cancel preserving branch, and takeover (SF-6 T004, D-4, R-environment-004.S2, TC-DSP-005).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@fasrun/contracts-core';
import { formatAttemptBranchName } from '@fasrun/plugin-environment-backend';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeExecutionRunner } from './execution-runner.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function gitSync(cwd: string, args: readonly string[]): string {
  return execFileSync('git', [...args], {
    cwd,
    encoding: 'utf8',
    env: {
      PATH: process.env['PATH'] ?? '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
      GIT_AUTHOR_NAME: 'Fasrun Test',
      GIT_AUTHOR_EMAIL: 'test@fasrun.dev',
      GIT_COMMITTER_NAME: 'Fasrun Test',
      GIT_COMMITTER_EMAIL: 'test@fasrun.dev',
    },
  }).trim();
}

function createTempGitRepo(): { readonly repoDir: string; readonly runRootDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-runner-test-'));
  tempDirs.push(root);
  const repoDir = join(root, 'repo');
  const runRootDir = join(root, 'runs');
  execFileSync('mkdir', ['-p', repoDir, runRootDir]);
  gitSync(repoDir, ['init', '-b', 'main']);
  gitSync(repoDir, ['config', 'user.name', 'Fasrun Test']);
  gitSync(repoDir, ['config', 'user.email', 'test@fasrun.dev']);
  writeFileSync(join(repoDir, 'README.md'), '# Demo repo\n', 'utf8');
  gitSync(repoDir, ['add', 'README.md']);
  gitSync(repoDir, ['commit', '-m', 'chore: initial commit']);
  return { repoDir, runRootDir };
}

describe('NodeExecutionRunner worktree, attempt branch, hooks, timeout, zero-commit, cancel & takeover (TC-DSP-005)', () => {
  it('TC-DSP-005 runs isolated worktree + pre/post hooks + attempt-1 -> attempt-2 branch resume + cleanup and credential revocation', async () => {
    const { repoDir, runRootDir } = createTempGitRepo();
    const runner = createNodeExecutionRunner();
    const workId = newId('wrk');
    const orgId = newId('org');
    const revokedRuns: string[] = [];

    // Attempt 1: runs preHook + commits feature-a.txt + runs postHook
    const run1Id = newId('run');
    const handle1 = runner.start({
      runId: run1Id,
      workId,
      orgId,
      attemptNumber: 1,
      executorKey: 'claude-code',
      repoDir,
      runRootDir,
      baseBranch: 'main',
      prompt: 'Add feature A',
      fasfileConstraintsSummary: 'Allowed: src/**',
      preHooks: [{ name: 'pre-marker', command: 'echo "pre-ok:$TMPDIR" > "$TMPDIR/pre.txt"', timeoutSeconds: 10 }],
      postHooks: [{ name: 'post-verify', command: 'test -f feature-a.txt && echo "post-ok"', timeoutSeconds: 10 }],
      execute: async (ctx) => {
        expect(existsSync(join(ctx.tmpDir, 'pre.txt'))).toBe(true);
        expect(existsSync(join(ctx.tmpDir, 'execution-context.json'))).toBe(true);
        expect(ctx.branchName).toBe(formatAttemptBranchName(workId, 1));
        writeFileSync(join(ctx.worktreeDir, 'feature-a.txt'), 'v1\n', 'utf8');
        gitSync(ctx.worktreeDir, ['add', 'feature-a.txt']);
        gitSync(ctx.worktreeDir, ['commit', '-m', 'feat: add feature a']);
        return Promise.resolve({ exitCode: 0, summary: { filesChanged: 1 } });
      },
      onUploadOutput: ({ runId }) => Promise.resolve(`ref://environment/output/${runId}@sha256:abc`),
      onRevokeCredentials: (runId) => {
        revokedRuns.push(runId);
        return Promise.resolve();
      },
    });

    const res1 = await handle1.result;
    expect(res1.status).toBe('completed');
    expect(res1.newCommitCount).toBe(1);
    expect(res1.branchName).toBe(formatAttemptBranchName(workId, 1));
    expect(res1.hookResults.map((h) => `${h.phase}:${h.name}:${h.exitCode}`)).toEqual([
      'pre:pre-marker:0',
      'post:post-verify:0',
    ]);
    expect(res1.tmpCleaned).toBe(true);
    expect(res1.credentialsRevoked).toBe(true);
    expect(res1.outputDataRef).toContain(run1Id);
    expect(revokedRuns).toEqual([run1Id]);

    // Branch attempt-1 MUST persist in repo while temporary worktree is cleaned up
    expect(gitSync(repoDir, ['rev-parse', '--verify', res1.branchName])).toBe(res1.headCommitSha);
    expect(existsSync(join(runRootDir, run1Id, 'tmp'))).toBe(false);

    // Attempt 2: resumes from attempt-1 branch HEAD on fasrun/<workId>/attempt-2!
    const run2Id = newId('run');
    const handle2 = runner.start({
      runId: run2Id,
      workId,
      orgId,
      attemptNumber: 2,
      executorKey: 'codex',
      repoDir,
      runRootDir,
      resumeFromBranch: res1.branchName,
      prompt: 'Refine feature A based on check feedback',
      execute: async (ctx) => {
        // Must inherit attempt-1's committed file!
        expect(readFileSync(join(ctx.worktreeDir, 'feature-a.txt'), 'utf8')).toBe('v1\n');
        writeFileSync(join(ctx.worktreeDir, 'feature-a.txt'), 'v2\n', 'utf8');
        gitSync(ctx.worktreeDir, ['add', 'feature-a.txt']);
        gitSync(ctx.worktreeDir, ['commit', '-m', 'fix: refine feature a']);
        return Promise.resolve({ exitCode: 0 });
      },
    });

    const res2 = await handle2.result;
    expect(res2.status).toBe('completed');
    expect(res2.branchName).toBe(formatAttemptBranchName(workId, 2));
    expect(res2.baseCommitSha).toBe(res1.headCommitSha);
    expect(res2.newCommitCount).toBe(1);
  }, 30_000);

  it('TC-DSP-005 marks coding step failed when zero new commits are produced', async () => {
    const { repoDir, runRootDir } = createTempGitRepo();
    const runner = createNodeExecutionRunner();
    const workId = newId('wrk');

    const handle = runner.start({
      runId: newId('run'),
      workId,
      orgId: newId('org'),
      attemptNumber: 1,
      executorKey: 'agy',
      repoDir,
      runRootDir,
      prompt: 'Produce code',
      requireCommits: true,
      execute: () => Promise.resolve({ exitCode: 0 }),
    });

    const res = await handle.result;
    expect(res.status).toBe('failed');
    expect(res.failureKind).toBe('zero_commits');
    expect(res.newCommitCount).toBe(0);
  }, 30_000);

  it('TC-DSP-005 excludes waiting_input duration from timeout, fails on active timeout, preserves branch on cancel, and supports human takeover', async () => {
    const { repoDir, runRootDir } = createTempGitRepo();
    const runner = createNodeExecutionRunner();
    const orgId = newId('org');

    // 1. Waiting-for-input pause exceeds timeoutSeconds (1.0s) while active time stays < 1.0s -> succeeds!
    const waitWorkId = newId('wrk');
    const waitStatuses: string[] = [];
    const waitHandle = runner.start({
      runId: newId('run'),
      workId: waitWorkId,
      orgId,
      attemptNumber: 1,
      executorKey: 'claude-code',
      repoDir,
      runRootDir,
      prompt: 'Clarify then commit',
      timeoutSeconds: 1.0,
      onStatusChange: (status) => {
        waitStatuses.push(status);
      },
      execute: async (ctx) => {
        ctx.enterWaitingInput('q-1', 'Should we return 200 or 201?');
        // Sleep 1150ms (> 1000ms timeout!) while paused in waiting_input
        await new Promise((r) => setTimeout(r, 1150));
        ctx.exitWaitingInput();
        writeFileSync(join(ctx.worktreeDir, 'clarified.txt'), '201\n', 'utf8');
        gitSync(ctx.worktreeDir, ['add', 'clarified.txt']);
        gitSync(ctx.worktreeDir, ['commit', '-m', 'feat: implement clarified response']);
        return { exitCode: 0 };
      },
    });
    const waitRes = await waitHandle.result;
    expect(waitRes.status).toBe('completed');
    expect(waitStatuses).toContain('waiting_input');
    expect(waitRes.activeElapsedMs).toBeLessThan(1000);

    // 2. Cancel mid-flight terminates real child process, revokes credentials, and PRESERVES branch!
    const cancelWorkId = newId('wrk');
    let childStarted!: () => void;
    const childReady = new Promise<void>((r) => {
      childStarted = r;
    });
    let revokedOnCancel = false;

    const cancelHandle = runner.start({
      runId: newId('run'),
      workId: cancelWorkId,
      orgId,
      attemptNumber: 1,
      executorKey: 'codex',
      repoDir,
      runRootDir,
      prompt: 'Long running task',
      onRevokeCredentials: () => {
        revokedOnCancel = true;
        return Promise.resolve();
      },
      execute: async (ctx) => {
        writeFileSync(join(ctx.worktreeDir, 'partial.txt'), 'wip\n', 'utf8');
        gitSync(ctx.worktreeDir, ['add', 'partial.txt']);
        gitSync(ctx.worktreeDir, ['commit', '-m', 'wip: partial progress']);

        const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
        ctx.registerChildProcess(child);
        childStarted();
        await new Promise<void>((resolve) => {
          child.once('exit', () => resolve());
        });
        return { exitCode: 130 };
      },
    });

    await childReady;
    await cancelHandle.cancel('User cancelled execution');
    const cancelRes = await cancelHandle.result;
    expect(cancelRes.status).toBe('cancelled');
    expect(cancelRes.credentialsRevoked).toBe(true);
    expect(revokedOnCancel).toBe(true);
    expect(cancelRes.tmpCleaned).toBe(true);
    // Branch with partial commit MUST still exist in repository!
    expect(gitSync(repoDir, ['rev-parse', '--verify', cancelRes.branchName])).toBe(cancelRes.headCommitSha);

    // 3. Human takeover locks auto-retry and hands off branch + worktree metadata
    const takeoverWorkId = newId('wrk');
    let takeoverChildStarted!: () => void;
    const takeoverChildReady = new Promise<void>((r) => {
      takeoverChildStarted = r;
    });

    const takeoverHandle = runner.start({
      runId: newId('run'),
      workId: takeoverWorkId,
      orgId,
      attemptNumber: 1,
      executorKey: 'agy',
      repoDir,
      runRootDir,
      prompt: 'Task to take over',
      execute: async (ctx) => {
        const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
        ctx.registerChildProcess(child);
        takeoverChildStarted();
        await new Promise<void>((resolve) => {
          child.once('exit', () => resolve());
        });
        return { exitCode: 143 };
      },
    });

    await takeoverChildReady;
    const takeoverMeta = await takeoverHandle.takeover({
      actorId: 'mem_HUMAN_DEV',
      reason: 'Taking over manually',
    });
    const takeoverRes = await takeoverHandle.result;
    expect(takeoverRes.status).toBe('taken_over');
    expect(takeoverMeta).toMatchObject({
      workId: takeoverWorkId,
      branchName: formatAttemptBranchName(takeoverWorkId, 1),
      takenOverBy: 'mem_HUMAN_DEV',
      autoRetryLocked: true,
    });
    expect(existsSync(takeoverMeta.worktreeDir)).toBe(true);

    // 4. Active execution exceeding timeoutSeconds terminates child process and fails with failureKind='timeout'
    const timeoutHandle = runner.start({
      runId: newId('run'),
      workId: newId('wrk'),
      orgId,
      attemptNumber: 1,
      executorKey: 'claude-code',
      repoDir,
      runRootDir,
      prompt: 'Hung task',
      timeoutSeconds: 0.15,
      killGraceMs: 50,
      execute: async (ctx) => {
        const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
        ctx.registerChildProcess(child);
        await new Promise<void>((resolve) => {
          child.once('exit', () => resolve());
        });
        return { exitCode: 124 };
      },
    });
    const timeoutRes = await timeoutHandle.result;
    expect(timeoutRes.status).toBe('failed');
    expect(timeoutRes.failureKind).toBe('timeout');
  }, 30_000);
});

it.each([
  ['auto signoff', 'feat: change', false, true, ''],
  ['invalid subject', 'update', true, false, 'Conventional Commits'],
  ['missing changeset', 'feat: change', true, false, '.changeset'],
  ['invalid spec', 'feat: change', true, true, 'spec validate failed'],
  ['valid', 'feat: change', true, true, ''],
] as const)('TC-SELF-001 private commit gate %s', async (label, title, dco, changeset, diagnostic) => {
  const { repoDir, runRootDir } = createTempGitRepo();
  const result = await createNodeExecutionRunner().start({
    runId: newId('run'),
    orgId: newId('org'),
    workId: newId('wrk'),
    attemptNumber: 1,
    repoDir,
    runRootDir,
    executorKey: 'codex',
    useAttemptDirectory: true,
    baseBranch: 'main',
    prompt: 'change',
    fasfileConstraintsSummary: '',
    commitPolicy: {
      requireDco: true,
      requireConventionalCommit: true,
      requireChangesetForPackages: true,
      signOffName: 'Test Bot',
      signOffEmail: 'bot@example.test',
    },
    validateSpec: () => Promise.resolve(label === 'invalid spec' ? 'spec validate failed' : ''),
    execute: async ({ worktreeDir: cwd }) => {
      expect(gitSync(cwd, ['config', '--local', 'user.name'])).toBe('Test Bot');
      execFileSync('mkdir', ['plugins', '.changeset'], { cwd });
      writeFileSync(join(cwd, 'plugins/file.ts'), 'export {}');
      if (changeset) writeFileSync(join(cwd, '.changeset/change.md'), '---\n---\n');
      gitSync(cwd, ['add', '.']);
      gitSync(cwd, ['commit', ...(dco ? ['-s'] : []), '-m', title]);
      return Promise.resolve({ exitCode: 0 });
    },
  }).result;
  expect(result.status, result.failureDetail).toBe(diagnostic ? 'failed' : 'completed');
  if (diagnostic) expect(result.failureDetail).toContain(diagnostic);
  expect(!!result.bundleBase64).toBe(!diagnostic);
  if (!dco && result.bundleBase64) {
    const bundle = join(repoDir, 'delivery.bundle');
    writeFileSync(bundle, Buffer.from(result.bundleBase64, 'base64'));
    const [head] = gitSync(repoDir, ['bundle', 'unbundle', bundle]).split(' ');
    expect(gitSync(repoDir, ['log', '-1', '--format=%B', head!])).toContain(
      'Signed-off-by: Test Bot <bot@example.test>',
    );
  }
  expect(gitSync(repoDir, ['config', 'user.name'])).toBe('Fasrun Test');
});

it('stops a stalled attempt with the last tool in its failure and telemetry', async () => {
  const { repoDir, runRootDir } = createTempGitRepo();
  const states: string[] = [];
  const result = await createNodeExecutionRunner().start({
    runId: newId('run'),
    workId: newId('wrk'),
    orgId: newId('org'),
    attemptNumber: 1,
    executorKey: 'codex',
    repoDir,
    runRootDir,
    prompt: 'stall',
    stallTimeoutMs: 120,
    tickMs: 20,
    onActivity: (a) => states.push(a.state),
    async execute(ctx) {
      ctx.activity({ text: '运行 git status', kind: 'tool', toolId: '1', phase: 'start' });
      await new Promise<void>((resolve) => ctx.signal.addEventListener('abort', () => resolve(), { once: true }));
      return { exitCode: 1 };
    },
  }).result;
  expect(result).toMatchObject({ status: 'failed', failureKind: 'timeout' });
  expect(result.failureDetail).toContain('最后操作：运行 git status');
  expect(states).toContain('running_tool');
  expect(states.at(-1)).toBe('stalled');
});

it('reminds once when ten active minutes remain after a long wait for input', async () => {
  const { repoDir, runRootDir } = createTempGitRepo();
  let now = Date.now();
  const notices: string[] = [];
  await createNodeExecutionRunner().start({
    runId: newId('run'),
    workId: newId('wrk'),
    orgId: newId('org'),
    attemptNumber: 1,
    executorKey: 'codex',
    repoDir,
    runRootDir,
    prompt: 'check',
    timeoutSeconds: 1800,
    tickMs: 30000,
    clock: () => now,
    onCheckpoint: (text) => notices.push(text),
    execute(ctx) {
      ctx.enterWaitingInput('q', '确认');
      now += 3600000;
      ctx.exitWaitingInput();
      for (let i = 1; i <= 22; i++) {
        now += 60000;
        ctx.activity({ text: '验证' });
        if (i < 20) expect(notices).toHaveLength(0);
      }
      return Promise.resolve({ exitCode: 1 });
    },
  }).result;
  expect(notices).toHaveLength(1);
  expect(notices[0]).toContain('10 分钟');
});
