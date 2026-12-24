import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect, vi } from 'vitest';
import type { NodeStreamFrame } from '@fasrun/plugin-environment-common';
import { createDispatchHandler } from './node-dispatch.js';
import { executors, runtimeLabels } from './node-capabilities.js';

it('detects version labels and checks only local login state with silent CLI probes', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-probe-'));
  try {
    vi.stubEnv('PATH', root);
    vi.stubEnv('HOME', root);
    for (const [file, out] of Object.entries({
      go: 'go version go1.24.3',
      postgres: 'postgres (PostgreSQL) 17.6',
      chromium: '',
      codex: '0.5.0',
      claude: '1.1.1',
    })) {
      writeFileSync(
        join(root, file),
        '#!/bin/sh\nif [ "$1" = auth ] || [ "$1" = login ]; then exit 1; fi\necho "' + out + '"\n',
        { mode: 0o700 },
      );
    }
    mkdirSync(join(root, '.codex'));
    mkdirSync(join(root, '.codex', 'auth.json'));
    expect(await runtimeLabels()).toEqual({
      go: '1.24',
      node: process.versions.node.split('.')[0],
      postgres: '17',
      chrome: 'true',
    });
    expect((await executors()).map((e) => e.personalSubscriptionLoggedIn)).toEqual([true, false]);
    expect((await executors({ 'claude-code': true }))[1]?.personalSubscriptionLoggedIn).toBe(true);
  } finally {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});

it('runs an isolated attempt, redacts streamed logs, carries trace context and cancels an active attempt', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-attempt-'));
  const repoDir = join(root, 'repo');
  mkdirSync(repoDir);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.test', ...args], {
      cwd,
      env: { PATH: process.env.PATH, HOME: root },
    });
  try {
    git(repoDir, 'init', '-q', '-b', 'main');
    git(repoDir, 'commit', '--allow-empty', '-qm', 'initial');
    const out: NodeStreamFrame[] = [];
    const input: NodeStreamFrame = {
      kind: 'dispatch',
      runId: 'run_1',
      nodeId: 'node',
      seq: 1,
      timestamp: new Date().toISOString(),
      payload: {
        workId: 'wrk_1',
        repo: 'dev/project',
        baseBranch: 'main',
        executorKey: 'codex',
        attemptNumber: 1,
        callMode: 'team_api',
        traceId: 'trace',
        parentSpanId: 'span',
      },
    };
    let dir = '';
    const handler = createDispatchHandler(
      'org',
      (frame) => {
        const sent = { ...input, ...frame };
        out.push(sent);
        return sent;
      },
      {
        root,
        repositories: { 'dev/project': repoDir },
        async execute(ctx, log, ask) {
          dir = ctx.tmpDir;
          log('token=should-never-appear');
          const answer = await ask('approval', '继续执行？');
          git(ctx.worktreeDir, 'commit', '--allow-empty', '-qm', answer);
          return { exitCode: 0, summary: answer };
        },
      },
    );
    const done = handler.receive(input);
    await vi.waitFor(() => expect(out.at(-1)?.kind).toBe('question'));
    expect(dir).toContain('/worktrees/wrk_1/attempt-1/');
    await handler.receive({ ...input, kind: 'input_answer', payload: { answer: 'approved' } });
    await done;
    expect(out.map((x) => x.kind)).toEqual(['status', 'log', 'question', 'telemetry', 'status']);
    expect(out.at(-1)?.payload).toMatchObject({ status: 'completed', summary: 'approved' });
    expect(JSON.stringify(out)).not.toContain('should-never-appear');
    for (const frame of out) expect(frame.payload).toMatchObject({ traceId: 'trace', parentSpanId: 'span' });
    expect(existsSync(dir)).toBe(false);
    const next = handler.receive({ ...input, runId: 'run_2', payload: { ...input.payload, attemptNumber: 2 } });
    await vi.waitFor(() => expect(out.at(-1)?.kind).toBe('question'));
    await handler.receive({ ...input, kind: 'cancel', runId: 'run_2' });
    await next;
    expect(out.at(-1)?.payload.status).toBe('cancelled');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it.runIf(process.platform === 'darwin')(
  'executes a non-interactive CLI in the seatbelt sandbox and preserves only the attempt branch',
  async () => {
    const home = mkdtempSync(join(tmpdir(), 'fasrun-sandbox-'));
    const root = join(home, '.fasrun'),
      checkout = join(root, 'repos', 'dev', 'example');
    const git = (args: string[]) =>
      execFileSync('git', args, {
        cwd: checkout,
        env: { HOME: home, PATH: process.env.PATH },
        encoding: 'utf8',
      }).trim();
    try {
      mkdirSync(checkout, { recursive: true });
      git(['init', '-q', '-b', 'main']);
      git(['-c', 'user.name=test', '-c', 'user.email=test@example.test', 'commit', '--allow-empty', '-qm', 'initial']);
      writeFileSync(join(root, 'private-test'), 'fixture');
      writeFileSync(
        join(home, 'codex'),
        [
          '#!/bin/sh',
          'set -eu',
          'test "$1" = exec',
          'test "$2" = --json',
          'if cat "$PWD/../../../../private-test" >/dev/null 2>&1; then exit 12; fi',
          'echo test > "$TMPDIR/probe"',
          'echo "log started"',
          'echo "token=never-send-this" >&2',
          'git commit -qm result --allow-empty',
        ].join('\n'),
        { mode: 0o700 },
      );
      vi.stubEnv('HOME', home);
      vi.stubEnv('PATH', home + ':' + process.env.PATH);
      const frames: NodeStreamFrame[] = [];
      const dispatch: NodeStreamFrame = {
        seq: 1,
        nodeId: 'node',
        kind: 'dispatch',
        runId: 'run_test',
        timestamp: new Date().toISOString(),
        payload: {
          traceId: 'trace_test',
          parentSpanId: 'span',
          workId: 'wrk_shell',
          repo: 'dev/example',
          baseBranch: 'main',
          attemptNumber: 1,
          callMode: 'team_api',
          executorKey: 'codex',
        },
      };
      const client = createDispatchHandler(
        'org',
        (frame) => {
          const f = { ...dispatch, ...frame };
          frames.push(f);
          return f;
        },
        { root },
      );
      await client.receive(dispatch);
      expect(frames.at(-1)?.payload, JSON.stringify(frames)).toMatchObject({ status: 'completed', exitCode: 0 });
      expect(frames.some((f) => f.kind === 'log' && f.payload.stream === 'stderr')).toBe(true);
      expect(JSON.stringify(frames)).not.toContain('never-send-this');
      expect(git(['rev-parse', 'fasrun/wrk_shell/attempt-1'])).toBe(frames.at(-1)?.payload.commitSha);
      expect(git(['log', '-1', '--format=%s', 'main'])).toBe('initial');
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);
