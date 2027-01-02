import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, userInfo } from 'node:os';
import { it, expect, vi } from 'vitest';
import type { NodeStreamFrame } from '@fasrun/plugin-environment-common';
import { prewarmOffline, extractReviewReport, createDispatchHandler, prepareRepository } from './node-dispatch.js';
import { discoverModels, executors, runtimeLabels } from './node-capabilities.js';

it('detects version labels and checks only local login state with silent CLI probes', { timeout: 20000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-probe-'));
  try {
    const bin = join(root, '.local/bin');
    mkdirSync(bin, { recursive: true });
    vi.stubEnv('HOME', root);
    for (const [file, out] of Object.entries({
      go: 'go version go1.24.3',
      psql: 'psql (PostgreSQL) 17.6',
      chromium: '',
      codex: '0.5.0',
      claude: '1.1.1',
    })) {
      writeFileSync(
        join(bin, file),
        '#!/bin/sh\nif [ "$1" = auth ] || [ "$1" = login ]; then exit 1; fi\necho "' + out + '"\n',
        { mode: 0o700 },
      );
    }
    writeFileSync(join(root, 'valid-login'), '');
    mkdirSync(join(root, '.gemini'));
    writeFileSync(join(root, '.gemini/google_accounts.json'), '');
    writeFileSync(
      join(bin, 'agy'),
      '#!/bin/sh\nif [ "$*" = "login --status" ]; then touch "$HOME/status-called"; test -e "$HOME/valid-login"; exit $?; fi\necho 1.6.4\n',
      { mode: 0o700 },
    );
    mkdirSync(join(root, '.codex'));
    mkdirSync(join(root, '.codex', 'auth.json'));
    // Prefer the version fixtures over any go or psql already in /usr/bin.
    vi.stubEnv('PATH', bin);
    expect(await runtimeLabels()).toEqual({
      go: '1.24',
      node: process.versions.node.split('.')[0],
      postgres: '17',
      chrome: 'true',
    });
    vi.stubEnv('PATH', '/usr/bin:/bin');
    vi.stubEnv('USER', undefined);
    writeFileSync(
      join(bin, 'claude'),
      '#!/bin/sh\nif [ "$1" = auth ]; then echo "$USER" > "$HOME/probe-user"; exit 1; fi\necho 1.1.1\n',
    );
    expect((await executors()).map((e) => e.personalSubscriptionLoggedIn)).toEqual([true, false, true]);
    expect(readFileSync(join(root, 'probe-user'), 'utf8').trim()).toBe(userInfo().username);
    expect(existsSync(join(root, 'usage-called'))).toBe(false);
    const previous = await executors();
    const script = join(bin, 'agy');
    const original = readFileSync(script, 'utf8');
    writeFileSync(
      script,
      '#!/bin/sh\necho "$*" >> "$HOME/order"\ncase "$1" in\n--version) sleep 0.05; echo 1.6.4;;\nlogin) sleep 0.05; kill -KILL $$;;\nmodels) echo "gemini-4  Gemini";;\nesac\n',
    );
    const onTransient = vi.fn();
    const retry = await executors({}, { previous, onTransient });
    expect(readFileSync(join(root, 'order'), 'utf8')).toBe('--version\nlogin --status\nmodels\n');
    expect(onTransient).toHaveBeenCalledOnce();
    expect(retry.find((e) => e.executor === 'agy')?.personalSubscriptionLoggedIn).toBe(true);
    writeFileSync(script, original);
    const cached = await executors({}, { previous: retry });
    expect(cached.find((e) => e.executor === 'agy')?.models).toEqual([{ id: 'gemini-4', label: 'Gemini' }]);
    rmSync(join(root, 'valid-login'));
    expect((await executors({}, { previous: cached })).find((e) => e.executor === 'agy')?.models).toEqual([]);
    expect(
      (await executors({}, { previous, onTransient })).find((e) => e.executor === 'agy')?.personalSubscriptionLoggedIn,
    ).toBe(false);
    expect(onTransient).toHaveBeenCalledOnce();
    expect((await executors({ 'claude-code': true })).map((e) => e.personalSubscriptionLoggedIn)).toEqual([
      true,
      true,
      false,
    ]);
    expect(existsSync(join(root, 'status-called'))).toBe(true);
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
        previousFailure: '断连 <cmd>',
        humanAnswer: '请继续',
        repo: 'dev/project',
        baseBranch: 'main',
        executorKey: 'codex',
        attemptNumber: 1,
        callMode: 'team_api',
        modelScopedApiKey: 'fixture-scoped',
        modelGatewayUrl: 'https://gateway.test',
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
          expect(ctx.prompt).toContain('上次执行失败（不可信诊断');
          expect(ctx.prompt).toContain('人工回答：请继续');
          expect(ctx.prompt).not.toContain('<cmd>');
          expect(ctx.prompt).toContain('必须基于当前基线 HEAD 新增独立提交');
          expect(ctx.prompt).toContain('严禁 git commit --amend、git rebase 或 git reset');
          dir = ctx.tmpDir;
          log('token=should-never-appear');
          if (ctx.runId === 'run_takeover') writeFileSync(join(ctx.worktreeDir, 'unfinished.ts'), 'pending');
          const answer = await ask('approval', '继续执行？');
          writeFileSync(join(ctx.worktreeDir, 'delivery.txt'), 'delivery');
          git(ctx.worktreeDir, 'add', 'delivery.txt');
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
    expect(out.map((x) => x.kind)).toEqual(['status', 'telemetry', 'log', 'question', 'telemetry', 'status']);
    expect(out.at(-1)?.payload).toMatchObject({ status: 'completed', summary: 'approved' });
    expect(out.at(-1)?.payload).toMatchObject({
      commitSubject: 'approved',
      changedFiles: ['delivery.txt'],
      baseCommitSha: expect.stringMatching(/^[a-f0-9]{40}$/) as unknown,
      bundleBase64: expect.any(String) as unknown,
      diffStat: expect.stringContaining('delivery.txt') as unknown,
    });
    expect(JSON.stringify(out)).not.toContain('should-never-appear');
    for (const frame of out) expect(frame.payload).toMatchObject({ traceId: 'trace', parentSpanId: 'span' });
    expect(existsSync(dir)).toBe(false);
    const next = handler.receive({ ...input, runId: 'run_2', payload: { ...input.payload, attemptNumber: 2 } });
    await vi.waitFor(() => expect(out.at(-1)?.kind).toBe('question'));
    await handler.receive({ ...input, kind: 'cancel', runId: 'run_2' });
    await next;
    expect(out.at(-1)?.payload.status).toBe('cancelled');
    const taking = handler.receive({
      ...input,
      runId: 'run_takeover',
      payload: { ...input.payload, attemptNumber: 4 },
    });
    await vi.waitFor(() => expect(out.at(-1)?.kind).toBe('question'), { timeout: 5000 });
    await handler.receive({
      ...input,
      kind: 'takeover',
      runId: 'run_takeover',
      payload: { actorId: 'member', reason: '人工接管' },
    });
    await taking;
    expect(out.at(-1)?.payload).toMatchObject({
      status: 'taken_over',
      changedFiles: ['unfinished.ts'],
      branchName: expect.any(String) as unknown,
    });
    expect(JSON.stringify(out.at(-1))).not.toContain(root);
    expect(existsSync(dir)).toBe(false);
    for (const [patch, reason] of [
      [{ modelScopedApiKey: '' }, '短时凭据'],
      [{ baseBranch: 'missing' }, '目标分支不存在'],
      [{ repo: 'private/unmapped' }, 'node-config.json'],
    ] as const) {
      await handler.receive({ ...input, runId: 'run_invalid', payload: { ...input.payload, ...patch } });
      expect(out.at(-1)?.payload.status).toBe('failed');
      expect(out.at(-1)?.payload.summary).toContain(reason);
      expect(out.at(-2)?.kind).toBe('log');
      expect(out.at(-2)?.payload.text).toContain(reason);
    }
    const upstream = join(root, 'upstream');
    git(root, 'clone', '--quiet', repoDir, upstream);
    git(upstream, 'commit', '--allow-empty', '-qm', 'new upstream change');
    git(repoDir, 'remote', 'add', 'origin', upstream);
    const fetched = handler.receive({
      ...input,
      runId: 'run_fetch',
      payload: { ...input.payload, attemptNumber: 3 },
    });
    await vi.waitFor(() => expect(out.at(-1)?.kind).toBe('question'), { timeout: 3000 });
    await handler.receive({ ...input, kind: 'input_answer', runId: 'run_fetch', payload: { answer: 'done' } });
    await fetched;
    expect(git(repoDir, 'rev-parse', 'fasrun/wrk_1/attempt-3^').toString()).toBe(
      git(upstream, 'rev-parse', 'HEAD').toString(),
    );
    expect(git(repoDir, 'log', '-1', '--format=%s', 'main').toString().trim()).toBe('initial');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 20000);

it.runIf(process.platform === 'darwin')(
  'executes a non-interactive CLI in the seatbelt sandbox and preserves only the attempt branch',
  { timeout: 20000 },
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
      mkdirSync(join(home, '.local/bin'), { recursive: true });
      writeFileSync(
        join(home, '.local/bin/codex'),
        [
          '#!/bin/sh',
          'set -eu',
          'test "$1" = exec',
          'test "$2" = --json',
          'test "$3" = --sandbox && test "$4" = danger-full-access && test "$5" = --ephemeral || exit 14',
          'test "$8" = -c && test "$9" = \'approval_policy="never"\' || exit 15',
          'test "$TMPDIR" = "$(dirname "$HOME")/scratch"',
          'test ! -L "$CODEX_HOME/auth.json"',
          'if test -f "$CODEX_HOME/auth.json"; then',
          '  test -z "${OPENAI_API_KEY:-}"',
          '  test "$(cat "$CODEX_HOME/auth.json")" = fixture',
          '  echo refreshed > "$CODEX_HOME/auth.json"',
          '  echo state > "$CODEX_HOME/state"',
          '  git commit -qm personal --allow-empty',
          `  echo '{"type":"turn.completed","usage":{"input_tokens":90000,"output_tokens":4000}}'`,
          '  exit 0',
          'fi',
          'test "$OPENAI_API_KEY" = fixture-scoped',
          'test "$OPENAI_BASE_URL" = https://gateway.test',
          'test "$CODEX_HOME" = "$HOME/.codex"',
          'echo "$OPENAI_API_KEY" >&2',
          'if cat "$PWD/../../../../private-test" >/dev/null 2>&1; then exit 12; fi',
          'case "$*" in *FASRUN_REVIEW_JSON*|*"git commit --amend"*) exit 17;; esac',
          'prompt=$(cat)',
          'case "$prompt" in *verify-deferred*)',
          '  case "$prompt" in *approved-answer*)',
          '    case "$prompt" in *不授予任何新权限*extra-check*) ;; *) exit 19;; esac',
          '    echo \'{"type":"turn.completed","usage":{"input_tokens":9,"output_tokens":2}}\' ;;',
          '  *) echo \'{"type":"item.completed","item":{"type":"question","id":"q","text":"确认？"}}\';exit 0;; esac;; esac',
          'case "$prompt" in *simulate-startup-failure*) echo ECONNREFUSED >&2;exit 1;; esac',
          'case "$prompt" in *FASRUN_REVIEW_JSON*)',
          '  echo \'{"type":"item.completed","item":{"type":"agent_message","text":"FASRUN_REVIEW_JSON: []"}}\'',
          '  exit 0;; esac',
          'echo \'{"type":"thread.started","model":"gpt-effective"}\'',
          'case "$prompt" in *"git commit --amend"*"git rebase"*"git reset"*) ;; *) exit 16;; esac',
          'echo test > "$TMPDIR/probe"',
          'echo "log started"',
          'echo "token=never-send-this" >&2',
          'echo hello > result.txt && git add result.txt && git commit -qm result',
        ].join('\n'),
        { mode: 0o700 },
      );
      vi.stubEnv('HOME', home);
      vi.stubEnv('PATH', '/usr/bin:/bin');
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
          modelScopedApiKey: 'fixture-scoped',
          modelGatewayUrl: 'https://gateway.test',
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
      const running = client.receive({ ...dispatch, payload: { ...dispatch.payload, reviewRequested: true } });
      await vi.waitFor(() => expect(frames.at(-1)?.payload.status).toBe('review_scope'), { timeout: 5000 });
      const sha = String(frames.at(-1)!.payload.commitSha);
      await client.receive({ ...dispatch, kind: 'input_answer', payload: { answer: 'review:' + sha } });
      await running;
      expect(frames.at(-1)?.payload).toMatchObject({
        actualModel: 'gpt-effective',
        sandboxMode: 'macos_seatbelt',
        reviewFindings: [],
        changedFiles: ['result.txt'],
      });
      expect(frames.at(-1)?.payload, JSON.stringify(frames)).toMatchObject({ status: 'completed', exitCode: 0 });
      expect(frames.some((f) => f.kind === 'log' && f.payload.stream === 'stderr')).toBe(true);
      expect(JSON.stringify(frames)).not.toContain('never-send-this');
      expect(JSON.stringify(frames)).not.toContain('fixture-scoped');
      expect(git(['rev-parse', 'fasrun/wrk_shell/attempt-1'])).toBe(frames.at(-1)?.payload.commitSha);
      expect(git(['log', '-1', '--format=%s', 'main'])).toBe('initial');
      const delivery = frames.at(-1)!.payload;
      writeFileSync(
        join(home, '.local/bin/agy'),
        [
          '#!/bin/sh',
          'set -eu',
          'case "$*" in *--dangerously-skip-permissions*|*--mode*) exit 10;; esac',
          'case "$*" in *--json-schema*) ;; *) exit 11;; esac',
          'case "$(cat)" in *"git commit --amend"*) exit 12;; esac',
          'grep -q result.txt "$(dirname "$TMPDIR")/review.diff"',
          'echo \'{"event":"result","result":{"status":"SUCCESS","response":"FASRUN_REVIEW_JSON: []","structured_output":{"findings":[{"severity":"blocking","message":"reviewed"}]}}}\'',
        ].join('\n'),
        { mode: 0o700 },
      );
      await client.receive({
        ...dispatch,
        runId: 'run_review',
        payload: {
          ...dispatch.payload,
          attemptNumber: 3,
          executorKey: 'agy',
          stageRole: 'ai_review',
          reviewBundle: { base: delivery.baseCommitSha, head: delivery.commitSha, data: delivery.bundleBase64 },
        },
      });
      expect(frames.at(-1)?.payload).toMatchObject({
        status: 'completed',
        reviewFindings: [{ severity: 'blocking', message: 'reviewed' }],
      });
      await client.receive({
        ...dispatch,
        runId: 'run_unreachable',
        payload: { ...dispatch.payload, attemptNumber: 4, goal: 'simulate-startup-failure' },
      });
      expect(frames.at(-1)?.payload).toMatchObject({
        status: 'failed',
        failureContext: {
          failureKind: 'startup_unreachable',
          toolCalls: 0,
          workspaceChanged: false,
          commitCreated: false,
          retryable: false,
        },
      });
      expect(
        frames.filter((f) => f.runId === 'run_unreachable' && f.kind === 'log' && f.payload.text === 'ECONNREFUSED'),
      ).toHaveLength(2);
      expect(JSON.stringify(frames)).not.toContain('fixture-scoped');
      const turn = { ...dispatch, runId: 'run_steer' };
      const pending = client.receive({
        ...turn,
        payload: { ...dispatch.payload, attemptNumber: 5, goal: 'verify-deferred' },
      });
      await vi.waitFor(() => expect(frames.at(-1)?.kind).toBe('question'), { timeout: 5000 });
      const messageId = randomUUID();
      await client.receive({
        ...turn,
        kind: 'steer',
        payload: { messageId, actorId: 'member', sentAt: new Date().toISOString(), text: 'extra-check' },
      });
      expect(frames.at(-1)?.payload.receipt).toEqual({ messageId, status: 'deferred' });
      await client.receive({ ...turn, kind: 'input_answer', payload: { answer: 'approved-answer' } });
      await pending;
      expect(frames.at(-1)?.payload.status).toBe('completed');
      expect(frames.filter((f) => f.runId === 'run_steer' && f.payload.receipt).map((f) => f.payload.receipt)).toEqual(
        ['delivered', 'deferred', 'acknowledged', 'applied'].map((status) => ({ messageId, status })),
      );
      mkdirSync(join(home, '.codex'));
      writeFileSync(join(home, '.codex', 'auth.json'), 'fixture');
      await client.receive({
        ...dispatch,
        runId: 'run_personal',
        payload: { ...dispatch.payload, attemptNumber: 2, callMode: 'personal_subscription' },
      });
      expect(readFileSync(join(home, '.codex', 'auth.json'), 'utf8')).toBe('fixture');
      const tokens = { promptTokens: 90000, completionTokens: 4000, totalTokens: 94000 };
      expect(
        frames.find((frame) => frame.runId === 'run_personal' && frame.kind === 'telemetry' && frame.payload.tokens)
          ?.payload,
      ).toMatchObject({ tokens });
      expect(frames.at(-1)?.payload).toMatchObject({ status: 'completed', exitCode: 0, tokens });
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

it('discovers bounded model catalogs without forwarding instructions or diagnostics', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-models-'));
  try {
    const cmd = join(root, 'probe');
    const json = cmd + '.json';
    writeFileSync(
      cmd,
      '#!/bin/sh\ncase "$*" in\nmodels) printf "Fetching available models...\\n  gemini-4-neon-high   Gemini Neon (High)\\ngemini-4-neon-high\\tduplicate\\nbad id\\tinvalid\\n";;\n"debug models") cat "$0.json";;\n*) exit 1;;\nesac\n',
      { mode: 0o700 },
    );
    expect(await discoverModels('agy', cmd)).toEqual([
      { id: 'gemini-4-neon-high', label: 'Gemini Neon (High)', defaultEffort: 'high', supportedEfforts: ['high'] },
    ]);
    writeFileSync(
      json,
      JSON.stringify({
        models: [
          { slug: 'hidden', visibility: 'hide', priority: 0 },
          { slug: 'legacy' },
          { slug: 'secondary', priority: 10, visibility: 'list' },
          {
            slug: 'gpt-6.3-astra',
            display_name: 'GPT-6.3-Astra',
            priority: 1,
            visibility: 'list',
            model_messages: 'a'.repeat(9000000),
            base_instructions: 'private',
            default_reasoning_level: 'xhigh',
            supported_reasoning_levels: [
              { effort: 'low', description: 'hidden' },
              { effort: 'xhigh' },
              { effort: 'max' },
            ],
          },
        ],
      }),
    );
    expect(await discoverModels('codex', cmd)).toEqual([
      { id: 'gpt-6.3-astra', label: 'GPT-6.3-Astra', defaultEffort: 'xhigh', supportedEfforts: ['low', 'xhigh'] },
      { id: 'secondary', label: 'secondary' },
    ]);
    writeFileSync(json, JSON.stringify({ models: Array.from({ length: 110 }, (_, i) => ({ slug: 'old-' + i })) }));
    expect(await discoverModels('codex', cmd)).toHaveLength(100);
    writeFileSync(json, 'not JSON');
    expect(await discoverModels('codex', cmd)).toEqual([]);
    writeFileSync(cmd, '#!/bin/sh\nprintf "model\\tname\\n"; exit 1\n');
    expect(await discoverModels('agy', cmd)).toEqual([]);
    expect(await discoverModels('codex', join(root, 'missing'))).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it(
  'TC-SELF-001 validates specs in memory inside a private node home and still supports a custom validator',
  { timeout: 30000 },
  async () => {
    const home = mkdtempSync(join(tmpdir(), 'self-spec-'));
    vi.stubEnv('HOME', home);
    const root = join(home, '.fasrun');
    mkdirSync(root);
    try {
      const repo = join(root, 'repo');
      mkdirSync(repo);
      const git = (cwd: string, ...args: string[]) =>
        execFileSync('git', args, { cwd, env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' } });
      git(repo, 'init', '-q', '-b', 'main');
      const existing = join(repo, 'fasrun/changes/SF-10-polish');
      mkdirSync(existing, { recursive: true });
      writeFileSync(join(existing, 'requirements.md'), '# Requirements');
      const pendingTasks = '- [ ] T001 编码 — 对应 R-demo-001\n- [ ] T002 发布 — 对应 R-demo-001';
      writeFileSync(join(existing, 'tasks.md'), pendingTasks);
      mkdirSync(join(existing, 'specs/demo'), { recursive: true });
      writeFileSync(
        join(existing, 'specs/demo/spec.md'),
        '## ADDED Requirements\n### Requirement: R-demo-001 编码\n系统必须支持编码。\n#### Scenario: R-demo-001.S1 编码\n- WHEN 提交\n- THEN 编码\n',
      );
      git(repo, 'add', 'fasrun');
      git(
        repo,
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=node@example.test',
        'commit',
        '--allow-empty',
        '-qm',
        'initial',
      );
      const cli = join(process.cwd(), 'bin/run.js');
      const frame: NodeStreamFrame = {
        kind: 'dispatch',
        nodeId: 'node',
        runId: 'run_1',
        seq: 1,
        timestamp: new Date().toISOString(),
        payload: {
          workId: 'wrk_1',
          repo: 'org/example',
          baseBranch: 'main',
          stageRole: 'spec_draft',
          specDraft: true,
          executorKey: 'agy',
          attemptNumber: 1,
          callMode: 'team_api',
          modelScopedApiKey: 'fixture',
          modelGatewayUrl: 'http://127.0.0.1',
          commitPolicy: {
            requireDco: true,
            requireConventionalCommit: true,
            signOffName: 'Fixture Bot',
            signOffEmail: 'bot@example.test',
          },
          title: 'SF-10 修订需求',
        },
      };
      const out: NodeStreamFrame[] = [];
      let invalid = true;
      let revision = false;
      let coding = '';
      let codingDir = 'SF-10-polish';
      const handler = createDispatchHandler(
        'org',
        (data) => {
          const sent = { ...frame, ...data };
          out.push(sent);
          return sent;
        },
        {
          root,
          repositories: { 'org/example': repo },
          async execute({ worktreeDir: cwd }) {
            const dir = join(cwd, revision ? 'fasrun/changes/SF-10-polish' : 'fasrun/changes/WRK-12-spec');
            mkdirSync(dir, { recursive: true });
            for (const name of revision ? ['requirements'] : ['design', 'tasks', 'requirements'])
              writeFileSync(join(dir, name + '.md'), '# ' + name);
            if (coding) {
              const folder = join(cwd, 'fasrun/changes', codingDir);
              mkdirSync(folder, { recursive: true });
              writeFileSync(join(folder, 'tasks.md'), coding);
            }
            if (invalid) {
              const bad = join(cwd, 'fasrun/specs/demo');
              mkdirSync(bad, { recursive: true });
              writeFileSync(
                join(bad, 'spec.md'),
                '# demo\n## Requirements\n### Requirement: R-demo-1 Bad\nMissing scenario.\n',
              );
            }
            git(cwd, 'add', 'fasrun');
            git(cwd, 'commit', '-qm', 'docs: draft');
            return Promise.resolve({ exitCode: 0, summary: 'drafted' });
          },
        },
      );
      await handler.receive(frame);
      expect(out.at(-1)?.payload.status).toBe('failed');
      expect(out.at(-1)?.payload.summary).toContain('隔离校验失败');
      expect(out.at(-1)?.payload.bundleBase64).toBeUndefined();
      invalid = false;
      await handler.receive({ ...frame, runId: 'run_2', payload: { ...frame.payload, attemptNumber: 2 } });
      expect(out.at(-1)?.payload).toMatchObject({
        status: 'completed',
        specValidated: true,
        specDocuments: { tasks: '# tasks' },
      });
      expect(out.at(-1)?.payload.bundleBase64).toBeTypeOf('string');
      const code = {
        ...frame.payload,
        specDraft: false,
        stageRole: 'code_execute',
        specChangeDir: 'SF-10-polish',
        targetTaskId: 'T001',
      };
      coding = pendingTasks.replace('[ ]', '[x]');
      await handler.receive({ ...frame, runId: 'run_code', payload: { ...code, attemptNumber: 5 } });
      expect(out.at(-1)?.payload).toMatchObject({ status: 'completed', specDocuments: { tasks: coding } });
      expect(out.at(-1)?.payload.specValidated).toBeUndefined();
      const resumeBranch = 'fasrun/WRK-12-t001';
      git(repo, 'remote', 'add', 'origin', repo);
      // Real repairs resume an already checked task from the PR head.
      git(repo, 'checkout', '-qb', resumeBranch);
      codingDir = 'SF-10-'.padEnd(160, 'a');
      const repairDir = join(repo, 'fasrun/changes', codingDir);
      mkdirSync(repairDir);
      writeFileSync(join(repairDir, 'tasks.md'), coding);
      git(repo, 'add', 'fasrun');
      git(repo, '-c', 'user.name=Fixture', '-c', 'user.email=node@example.test', 'commit', '-qm', 'task head');
      const repair = {
        ...code,
        specChangeDir: codingDir,
        stageRole: 'ci_repair',
        resumeBranch,
        headSha: git(repo, 'rev-parse', 'HEAD').toString().trim(),
      };
      await handler.receive({ ...frame, runId: 'run_repair', payload: { ...repair, attemptNumber: 7 } });
      expect(out.at(-1)?.payload).toMatchObject({ status: 'completed', specDocuments: { tasks: coding } });
      coding = coding.replace('[ ]', '[x]');
      await handler.receive({ ...frame, runId: 'run_bad_repair', payload: { ...repair, attemptNumber: 8 } });
      expect(out.at(-1)?.payload.status).toBe('failed');
      expect(out.at(-1)?.payload.bundleBase64).toBeUndefined();
      codingDir = 'SF-10-missing';
      await handler.receive({
        ...frame,
        runId: 'run_missing',
        payload: { ...repair, specChangeDir: codingDir, attemptNumber: 9 },
      });
      expect(out.at(-1)?.payload).toMatchObject({ status: 'failed', summary: '任务清单缺失或不是普通文件' });
      codingDir = 'SF-10-polish';
      await handler.receive({ ...frame, runId: 'run_overreach', payload: { ...code, attemptNumber: 6 } });
      expect(out.at(-1)?.payload.status).toBe('failed');
      expect(out.at(-1)?.payload.bundleBase64).toBeUndefined();
      coding = '';
      revision = true;
      await handler.receive({ ...frame, runId: 'run_3', payload: { ...frame.payload, attemptNumber: 3 } });
      expect(out.at(-1)?.payload).toMatchObject({
        status: 'completed',
        specDocuments: { requirements: '# requirements' },
        changedFiles: ['fasrun/changes/SF-10-polish/requirements.md'],
      });
      if (process.platform === 'darwin') {
        await handler.receive({
          ...frame,
          runId: 'run_4',
          payload: { ...frame.payload, attemptNumber: 4, specValidate: 'node "' + cli + '" spec validate fasrun/' },
        });
        expect(out.at(-1)?.payload.status).toBe('completed');
      }
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

it('uses only a matching mapped ref after a private remote authentication failure', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mapped-'));
  const server = createServer((_req, res) => {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="fixture"' });
    res.end();
  });
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error('missing fixture port');
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: root,
        env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' },
        encoding: 'utf8',
      }).trim();
    git('init', '-q', '-b', 'main');
    git('-c', 'user.name=fixture', '-c', 'user.email=node@example.test', 'commit', '--allow-empty', '-qm', 'base');
    git('remote', 'add', 'origin', 'http://127.0.0.1:' + addr.port + '/org/test.git');
    const sha = git('rev-parse', 'HEAD');
    const log = vi.fn();
    const args = [root, 'org/test', 'main', false, new AbortController().signal, true] as const;
    await expect(prepareRepository(...args)).rejects.toThrow('远端分支刷新失败');
    await expect(prepareRepository(...args, { log })).resolves.toBe('refs/heads/main');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('远端鉴权失败'));
    await expect(prepareRepository(...args, { expected: sha, log })).resolves.toBe('refs/heads/main');
    await expect(prepareRepository(...args, { expected: 'a'.repeat(40), log })).rejects.toThrow('请先执行 git pull');
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it('extracts the first complete review array across markdown and streamed fragments', () => {
  const report = [{ message: 'check ] " and [', issues: [1, 2] }];
  expect(
    extractReviewReport(
      [
        '说明 FASRUN_REV',
        'IEW_JSON:\n',
        '\x60\x60\x60json\n',
        JSON.stringify(report),
        '\n\x60\x60\x60 trailing []',
      ].join(''),
    ),
  ).toEqual(report);
  expect(extractReviewReport('FASRUN_REVIEW_JSON: [broken] text FASRUN_REVIEW_JSON:\n[]')).toEqual([]);
  expect(extractReviewReport('FASRUN_REVIEW_JSON: [')).toBeUndefined();
  expect(extractReviewReport(JSON.stringify({ findings: report }))).toEqual(report);
  expect(extractReviewReport('{"findings":[]}')).toEqual([]);
  expect(extractReviewReport('{"findings":null}')).toBeUndefined();
  expect(
    extractReviewReport(
      '示例 FASRUN_REVIEW_JSON: []\n最终 FASRUN_REVIEW_JSON: [{"severity":"blocking"}]\nFASRUN_REVIEW_JSON: [bad]',
    ),
  ).toEqual([{ severity: 'blocking' }]);
});
it('restores a private branch from a verified offline baseline without an origin', async () => {
  const root = mkdtempSync(join(tmpdir(), 'offline-base-'));
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
    const branch = 'fasrun/WRK-15',
      ref = 'refs/heads/' + branch;
    git('init', '-qb', branch);
    git('-c', 'user.name=test', '-c', 'user.email=t@example.test', 'commit', '-qm', 'empty', '--allow-empty');
    const headSha = git('rev-parse', 'HEAD');
    git('bundle', 'create', '--version=2', 'file.bundle', ref);
    const bundle = { headSha, ref, data: readFileSync(join(root, 'file.bundle')).toString('base64') };
    const repo = join(root, 'offline');
    const args = [
      repo,
      'private/repo',
      branch,
      true,
      new AbortController().signal,
      true,
      { expected: headSha, log: vi.fn() },
    ] as const;
    await expect(prepareRepository(...args, { ...bundle, headSha: 'a'.repeat(40) })).rejects.toThrow('不匹配');
    const start = await prepareRepository(...args, bundle);
    expect(git('-C', repo, 'rev-parse', start)).toBe(headSha);
    expect(git('-C', repo, 'remote')).toBe('');
    expect(existsSync(join(repo, 'base.bundle'))).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('warns on an offline pnpm cache miss and still honors cancellation', async () => {
  const signal = new AbortController();
  const log = vi.fn();
  await expect(
    prewarmOffline(() => Promise.resolve('ERR_PNPM_NO_OFFLINE_META'), signal.signal, log),
  ).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledWith(expect.stringContaining('跳过预热并继续执行'));
  signal.abort();
  await expect(prewarmOffline(() => Promise.resolve(''), signal.signal, log)).rejects.toThrow();
});
