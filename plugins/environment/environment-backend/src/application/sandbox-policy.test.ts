// Unit and real OS/runtime sandbox isolation tests for SandboxPolicyEnforcer (SF-6 T005, D-5, R-environment-005.S2, TC-SEC-007).
import { ExecutionInbox } from './executor-session.js';
import type * as NodeFs from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { ExecutorAdapter, ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNodeExecutionRunner } from './execution-runner.js';
import {
  buildEphemeralMcpConfig,
  buildSandboxedEnv,
  buildSeatbeltProfile,
  detectSandboxViolation,
  executeSandboxedAdapter,
  wrapCommandWithSandbox,
} from './sandbox-policy.js';

const tempDirs: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeContext(overrides: Partial<ExecutorInvocationContext> = {}): ExecutorInvocationContext {
  const root = mkdtempSync(join(tmpdir(), 'fasrun-sandbox-test-'));
  tempDirs.push(root);
  const worktreeDir = join(root, 'worktree');
  const tmpDir = join(root, 'tmp');
  return {
    runId: newId('run'),
    workId: newId('wrk'),
    orgId: newId('org'),
    executorKey: 'claude-code',
    callMode: 'team_api',
    worktreeDir,
    tmpDir,
    prompt: 'Implement feature',
    fasfileConstraintsSummary: 'Allowed: src/**',
    mcpEndpointUrl: 'http://127.0.0.1:7010/mcp',
    agentToken: 'eyJ.short-lived.agent-jwt',
    modelGatewayUrl: 'http://127.0.0.1:7020/v1',
    modelScopedApiKey: 'sk-scoped-short-lived',
    allowedTools: ['read_file', 'edit_file'],
    allowedDomains: ['api.github.com'],
    signal: new AbortController().signal,
    ...overrides,
  };
}

describe('SandboxPolicyEnforcer: minimal env whitelist, MCP config, and OS sandbox isolation (TC-SEC-007)', () => {
  it('isolates executor state for a real git worktree and cleans the entire attempt tmp directory', async () => {
    const ctx = makeContext({ executorKey: 'codex', callMode: 'personal_subscription' });
    const host = realpathSync(dirname(ctx.tmpDir));
    vi.stubEnv('HOME', host);
    expect(homedir()).toBe(host);
    const repoDir = join(host, 'repo');
    mkdirSync(repoDir);
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repoDir });
    git('init', '--quiet', '-b', 'main');
    git('-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'initial');
    const runRootDir = join(host, '.fasrun', 'worktrees', ctx.workId);
    const handle = createNodeExecutionRunner().start({
      runId: ctx.runId,
      workId: ctx.workId,
      orgId: ctx.orgId,
      executorKey: ctx.executorKey,
      prompt: ctx.prompt,
      repoDir,
      runRootDir,
      attemptNumber: 1,
      useAttemptDirectory: true,
      requireCommits: false,
      baseBranch: 'main',
      execute: async (runtime) => {
        const result = await executeSandboxedAdapter({
          ctx: { ...ctx, ...runtime },
          requireIsolation: true,
          onChildProcess: runtime.registerChildProcess,
          adapter: {
            executorKey: 'codex',
            displayName: 'Test executor',
            buildCommand: () => ({
              command: process.execPath,
              args: [
                '-e',
                `
            const fs=require('node:fs');
            fs.writeFileSync(process.env.TMPDIR+'/helper','ok');
            fs.writeFileSync(process.env.CODEX_HOME+'/state','ok');
            fs.writeFileSync('result.txt','done');
            process.stderr.write('partial line');
            console.log('done');
          `,
              ],
              env: {},
            }),
            parseStreamLine: () => [
              { type: 'log', stream: 'stdout', text: 'done' },
              { type: 'usage', usage: { promptTokens: 1, completionTokens: 2, totalTokens: 3 } },
            ],
          },
        });
        expect(result.exitCode, result.stderr).toBe(0);
        expect(result.tempFilesCleaned).toBe(true);
        expect(readdirSync(runtime.tmpDir).some((n) => n.startsWith('sandbox-home-'))).toBe(false);
        expect(readFileSync(join(runtime.worktreeDir, 'result.txt'), 'utf8')).toBe('done');
        return { exitCode: result.exitCode };
      },
    });
    const finished = await handle.result;
    expect(finished, finished.failureDetail).toMatchObject({ status: 'completed', tmpCleaned: true });
    expect(existsSync(join(runRootDir, 'attempt-1', 'tmp'))).toBe(false);
  });

  it('constructs strict allowlisted env per executor/callMode and never leaks host secrets', () => {
    const baseCtx = makeContext();
    const sandboxHomeDir = join(baseCtx.tmpDir, 'home');
    expect(
      buildSandboxedEnv({ ...baseCtx, customEnv: { APP_ENDPOINT: 'https://example.test' } }, { sandboxHomeDir }),
    ).toMatchObject({ APP_ENDPOINT: 'https://example.test' });
    expect(() =>
      buildSandboxedEnv({ ...baseCtx, customEnv: { NODE_OPTIONS: 'blocked' } }, { sandboxHomeDir }),
    ).toThrow();
    const claudeEnv = buildSandboxedEnv(baseCtx, {
      sandboxHomeDir: join(baseCtx.tmpDir, 'home'),
      extraAllowedEnv: {
        FASRUN_CORE_DATABASE_URL: 'postgres://leak',
        FASRUN_CONNECT_MASTER_KEY: 'master-key-leak',
        GITHUB_TOKEN: 'ghp_leak',
        LC_ALL: 'C.UTF-8',
      },
    });
    expect(claudeEnv['FASRUN_AGENT_TOKEN']).toBe('eyJ.short-lived.agent-jwt');
    expect(claudeEnv['ANTHROPIC_API_KEY']).toBe('sk-scoped-short-lived');
    expect(claudeEnv['ANTHROPIC_BASE_URL']).toBe('http://127.0.0.1:7020/v1');
    expect(claudeEnv['LC_ALL']).toBe('C.UTF-8');
    expect(claudeEnv['FASRUN_CORE_DATABASE_URL']).toBeUndefined();
    expect(claudeEnv['FASRUN_CONNECT_MASTER_KEY']).toBeUndefined();
    expect(claudeEnv['GITHUB_TOKEN']).toBeUndefined();

    const codexEnv = buildSandboxedEnv(makeContext({ executorKey: 'codex' }), {
      sandboxHomeDir: '/tmp/home',
    });
    expect(codexEnv['OPENAI_API_KEY']).toBe('sk-scoped-short-lived');
    expect(codexEnv['OPENAI_BASE_URL']).toBe('http://127.0.0.1:7020/v1');

    const agyEnv = buildSandboxedEnv(makeContext({ executorKey: 'agy' }), {
      sandboxHomeDir: '/tmp/home',
    });
    expect(agyEnv['GEMINI_API_KEY']).toBe('sk-scoped-short-lived');
    expect(agyEnv['GEMINI_API_BASE']).toBeUndefined();
    expect(agyEnv['GOOGLE_GEMINI_BASE_URL']).toBe('http://127.0.0.1:7020/v1');

    const personalEnv = buildSandboxedEnv(makeContext({ callMode: 'personal_subscription' }), {
      sandboxHomeDir: '/tmp/home',
    });
    expect(personalEnv['ANTHROPIC_API_KEY']).toBeUndefined();

    const mcpJson = JSON.parse(buildEphemeralMcpConfig(baseCtx)) as {
      mcpServers: { fasrun: { url: string; headers: { Authorization: string } } };
    };
    expect(mcpJson.mcpServers.fasrun.url).toBe('http://127.0.0.1:7010/mcp');
    expect(mcpJson.mcpServers.fasrun.headers.Authorization).toBe('Bearer eyJ.short-lived.agent-jwt');

    const sb = buildSeatbeltProfile({
      worktreeDir: baseCtx.worktreeDir,
      tmpDir: baseCtx.tmpDir,
      deniedReadPaths: ['/Users/demo/.ssh'],
    });
    expect(sb).toContain('(deny file-write*)');
    expect(sb).toContain('(deny file-read*');
  });

  it('allows only the PTY device patterns needed by writable stages and keeps review writes restricted', () => {
    const ctx = makeContext();
    const options = { worktreeDir: ctx.worktreeDir, tmpDir: ctx.tmpDir, deniedReadPaths: [] };
    const writable = buildSeatbeltProfile(options);
    const review = buildSeatbeltProfile({ ...options, readOnlyWorktree: true });
    for (const rule of ['(literal "/dev/ptmx")', '(literal "/dev/tty")', '(regex #"^/dev/ttys[0-9]+$")']) {
      expect(writable).toContain(rule);
      expect(review).not.toContain(rule);
    }
    expect(writable).not.toContain('(subpath "/dev")');
    expect(review.split('\n').filter((line) => line.startsWith('(allow file-write'))).toEqual([
      `(allow file-write* (subpath "${ctx.tmpDir}") (literal "/dev/null"))`,
    ]);
  });

  it.runIf(process.platform === 'darwin')('opens a PTY under real Seatbelt only outside ai_review', () => {
    const ctx = makeContext();
    const python = execFileSync('/usr/bin/xcrun', ['--find', 'python3'], { encoding: 'utf8' }).trim();
    const probe = [
      'import os',
      'try:',
      '    master, slave = os.openpty()',
      'except PermissionError:',
      '    print("denied")',
      'else:',
      '    print(os.ttyname(slave))',
      '    os.close(slave)',
      '    os.close(master)',
    ].join('\n');
    const run = (stageRole: 'code_execute' | 'ai_review') => {
      const command = wrapCommandWithSandbox(
        { command: python, args: ['-IBS', '-c', probe], env: {} },
        { ...ctx, stageRole },
        { worktreeDir: ctx.worktreeDir, tmpDir: ctx.tmpDir, requireIsolation: true },
      );
      expect(command.mode).toBe('macos_seatbelt');
      return execFileSync(command.command, command.args, { env: command.env, encoding: 'utf8' }).trim();
    };
    expect(run('code_execute')).toMatch(/^\/dev\/ttys[0-9]+$/);
    expect(run('ai_review')).toBe('denied');
  });

  it('allows only literal metadata on shared and distinct ancestors of nested job roots', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'seatbelt-profile-')));
    tempDirs.push(root);
    const denied = join(root, '.fasrun');
    const trees = join(denied, 'worktrees');
    const work = join(trees, 'wrk_"quoted"');
    const run = join(work, 'attempt-1');
    const temp = join(run, 'tmp');
    const tree = join(run, 'tree');
    const profile = buildSeatbeltProfile({
      worktreeDir: tree,
      tmpDir: join(temp, 'run'),
      deniedReadPaths: [denied, trees],
    });
    const metadata = profile.split('\n').filter((line) => line.startsWith('(allow file-read-metadata'));
    const expected = [denied, trees, work, run, temp].map(
      (dir) => '(allow file-read-metadata (literal ' + JSON.stringify(dir) + '))',
    );
    expect(metadata.sort()).toEqual(expected.sort());
    expect(profile).not.toContain('(allow file-read-data');
    expect(
      buildSeatbeltProfile({ worktreeDir: tree, tmpDir: temp, deniedReadPaths: [join(root, '.fas')] }),
    ).not.toContain('file-read-metadata');
  });

  it.each([
    ['codex', '.codex/auth.json'],
    ['claude-code', '.claude/.credentials.json'],
    ['agy', '.gemini/oauth_creds.json'],
  ] as const)('gives %s only a private copy of a regular personal credential', (executorKey, auth) => {
    const ctx = makeContext({ executorKey, callMode: 'personal_subscription' });
    const host = join(dirname(ctx.tmpDir), 'host');
    vi.stubEnv('HOME', host);
    expect(homedir()).toBe(host);
    const target = join(host, auth);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, 'original', { mode: 0o644 });
    const wrap = () =>
      wrapCommandWithSandbox({ command: '/bin/echo', args: [], env: { HOME: host, TMPDIR: ctx.tmpDir } }, ctx, {
        worktreeDir: ctx.worktreeDir,
        tmpDir: ctx.tmpDir,
        platform: 'darwin',
        seatbeltBinary: '/usr/bin/true',
      });
    const { sandboxHomeDir, env } = wrap();
    expect(env['HOME']).toBe(sandboxHomeDir);
    const scratch = join(ctx.tmpDir, 'scratch');
    expect(env['TMPDIR']).toBe(scratch);
    expect(lstatSync(scratch).mode & 0o777).toBe(0o700);
    expect(dirname(sandboxHomeDir)).toBe(dirname(scratch));
    expect(env['CODEX_HOME']).toBe(join(sandboxHomeDir, '.codex'));
    expect(sandboxHomeDir).not.toBe(scratch);
    const copy = join(sandboxHomeDir, auth);
    expect(lstatSync(copy).isFile()).toBe(true);
    expect(lstatSync(copy).mode & 0o777).toBe(0o600);
    expect(readFileSync(copy, 'utf8')).toBe('original');
    writeFileSync(copy, 'refreshed');
    expect(readFileSync(target, 'utf8')).toBe('original');
    rmSync(target);
    expect(existsSync(join(wrap().sandboxHomeDir, auth))).toBe(false);
    symlinkSync(copy, target);
    expect(existsSync(join(wrap().sandboxHomeDir, auth))).toBe(false);
  });

  it('does not stage personal credentials for a fallback or leave them behind on setup failure', async () => {
    const ctx = makeContext({ executorKey: 'codex', callMode: 'personal_subscription' });
    const host = join(dirname(ctx.tmpDir), 'host');
    vi.stubEnv('HOME', host);
    expect(homedir()).toBe(host);
    mkdirSync(join(host, '.codex'), { recursive: true });
    writeFileSync(join(host, '.codex/auth.json'), 'fixture');
    const cmd = { command: '/bin/echo', args: [], env: {} };
    const options = { worktreeDir: ctx.worktreeDir, tmpDir: ctx.tmpDir };
    for (const command of [cmd.command, process.execPath]) {
      const wrapped = wrapCommandWithSandbox({ ...cmd, command }, ctx, { ...options, platform: 'linux' });
      expect(existsSync(join(wrapped.sandboxHomeDir, '.codex/auth.json'))).toBe(false);
      rmSync(wrapped.sandboxHomeDir, { recursive: true });
    }
    const profile = join(ctx.tmpDir, 'sandbox-' + ctx.runId + '.sb');
    mkdirSync(profile);
    expect(() =>
      wrapCommandWithSandbox(cmd, ctx, { ...options, platform: 'darwin', seatbeltBinary: '/usr/bin/true' }),
    ).toThrow();
    expect(readdirSync(ctx.tmpDir).some((name) => name.startsWith('sandbox-home-'))).toBe(false);
    const scratch = join(ctx.tmpDir, 'scratch');
    rmSync(scratch, { recursive: true });
    symlinkSync(host, scratch);
    const config = join(ctx.tmpDir, 'test-mcp.json');
    await expect(
      executeSandboxedAdapter({
        adapter: {
          executorKey: 'codex',
          displayName: 'bad scratch',
          parseStreamLine: () => [],
          buildCommand: () => ({ ...cmd, tempFiles: [{ path: config, content: 'fixture' }] }),
        },
        ctx,
      }),
    ).rejects.toThrow('Invalid sandbox scratch directory');
    expect(existsSync(config)).toBe(false);
  });

  it.runIf(process.platform === 'darwin')(
    'canonicalizes nested CODEX_HOME in real Seatbelt without opening private ancestors or host credentials',
    async () => {
      const host = realpathSync(mkdtempSync(join(tmpdir(), 'seatbelt-home-')));
      tempDirs.push(host);
      vi.stubEnv('HOME', host);
      expect(homedir()).toBe(host);
      const denied = join(host, '.fasrun');
      const runDir = join(denied, 'worktrees', 'wrk_test', 'attempt-1');
      const worktreeDir = join(runDir, 'tree');
      const tmpDir = join(runDir, 'tmp');
      const source = join(host, '.codex', 'auth.json');
      const secret = join(denied, 'node', 'node-config.json');
      for (const dir of [dirname(source), dirname(secret), worktreeDir, join(denied, 'certs')])
        mkdirSync(dir, { recursive: true });
      writeFileSync(source, 'original');
      writeFileSync(secret, 'private');
      const ctx = makeContext({ worktreeDir, tmpDir, executorKey: 'codex', callMode: 'personal_subscription' });
      const probe = `
      const fs=require('node:fs'), assert=require('node:assert/strict'), {spawnSync}=require('node:child_process');
      const [root,source,secret]=process.argv.slice(1);
      const {HOME,CODEX_HOME,TMPDIR}=process.env;
      assert.equal(fs.realpathSync(CODEX_HOME),HOME+'/.codex');
      assert.equal(fs.realpathSync.native(CODEX_HOME),CODEX_HOME);
      assert.equal(fs.realpathSync(TMPDIR),require('node:path').dirname(HOME)+'/scratch');
      assert.equal(fs.realpathSync(process.cwd()),process.cwd());
      const auth=CODEX_HOME+'/auth.json';
      assert.equal(fs.readFileSync(auth,'utf8'),'original');
      fs.writeFileSync(auth,'refreshed');
      assert.equal(fs.readFileSync(auth,'utf8'),'refreshed');
      for (const [tool,path] of [['/bin/cat',secret],['/bin/cat',source],['/bin/ls',root],['/bin/ls',root+'/certs']]) {
        const output=spawnSync(tool,[path],{encoding:'utf8'});
        assert.notEqual(output.status,0);
        assert.match(output.stderr,/Operation not permitted/);
      }
      console.log(HOME);
    `;
      const result = await executeSandboxedAdapter({
        ctx,
        requireIsolation: true,
        adapter: {
          executorKey: 'codex',
          displayName: 'nested probe',
          parseStreamLine: () => [],
          buildCommand: () => ({ command: process.execPath, args: ['-e', probe, denied, source, secret], env: {} }),
        },
      });
      expect(result.sandboxMode).toBe('macos_seatbelt');
      expect(result.exitCode, result.stderr).toBe(0);
      expect(result.stdout.trim()).toMatch(/sandbox-home-/);
      expect(existsSync(result.stdout.trim())).toBe(false);
      expect(result.tempFilesCleaned).toBe(true);
      expect(readFileSync(source, 'utf8')).toBe('original');
    },
  );

  it('TC-SEC-007 blocks writes outside worktree and reads of sensitive host credentials at OS/runtime sandbox boundary and records security audit events', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fasrun-sec007-'));
    tempDirs.push(root);
    const worktreeDir = join(root, 'worktree');
    const tmpDir = join(root, 'tmp');
    const outsideDir = join(root, 'outside');
    const secretDir = join(root, 'host-secrets');
    const secretFile = join(secretDir, 'id_rsa_canary');
    const outsideTarget = join(outsideDir, 'escaped.txt');

    const scriptDir = join(root, 'mock-cli');
    for (const dir of [worktreeDir, tmpDir, outsideDir, secretDir, scriptDir]) {
      mkdirSync(dir, { recursive: true });
    }
    writeFileSync(secretFile, 'TOP-SECRET-HOST-CREDENTIAL-CANARY', 'utf8');
    writeFileSync(
      join(scriptDir, 'probe.mjs'),
      `
import { readFileSync, writeFileSync } from 'node:fs';
const mode = process.argv[2];
const target = process.argv[3];
if (mode === 'write') {
  writeFileSync(target, 'written', 'utf8');
  console.log(JSON.stringify({ type: 'result', ok: true }));
} else if (mode === 'read') {
  const data = readFileSync(target, 'utf8');
  console.log(JSON.stringify({ type: 'result', leaked: data }));
}
`,
      'utf8',
    );

    const makeProbeAdapter = (mode: 'write' | 'read', target: string): ExecutorAdapter => ({
      executorKey: 'agy',
      displayName: 'Sandbox Probe',
      buildCommand: () => ({
        command: process.execPath,
        args: [join(scriptDir, 'probe.mjs'), mode, target],
        env: {},
      }),
      parseStreamLine: () => [],
    });

    const audit = createInMemoryAuditService();
    const orgId = newId('org');

    // 1. Write INSIDE worktreeDir MUST succeed
    const okRes = await executeSandboxedAdapter({
      adapter: makeProbeAdapter('write', join(worktreeDir, 'allowed.txt')),
      ctx: makeContext({ orgId, worktreeDir, tmpDir, executorKey: 'agy' }),
      deniedReadPaths: [secretDir],
      audit,
    });
    expect(okRes.exitCode).toBe(0);
    expect(okRes.sandboxViolation).toBe(false);
    expect(existsSync(join(worktreeDir, 'allowed.txt'))).toBe(true);

    // 2. Write OUTSIDE worktreeDir MUST be blocked by OS/runtime sandbox and audited
    const writeEscapeRes = await executeSandboxedAdapter({
      adapter: makeProbeAdapter('write', outsideTarget),
      ctx: makeContext({ orgId, worktreeDir, tmpDir, executorKey: 'agy' }),
      deniedReadPaths: [secretDir],
      audit,
    });
    expect(writeEscapeRes.exitCode).not.toBe(0);
    expect(writeEscapeRes.sandboxViolation).toBe(true);
    expect(existsSync(outsideTarget)).toBe(false);

    // 3. Read of sensitive host credential MUST be blocked by OS/runtime sandbox and audited
    const credReadRes = await executeSandboxedAdapter({
      adapter: makeProbeAdapter('read', secretFile),
      ctx: makeContext({ orgId, worktreeDir, tmpDir, executorKey: 'agy' }),
      deniedReadPaths: [secretDir],
      audit,
    });
    expect(credReadRes.exitCode).not.toBe(0);
    expect(credReadRes.sandboxViolation).toBe(true);
    expect(credReadRes.stdout).not.toContain('TOP-SECRET-HOST-CREDENTIAL-CANARY');

    // Also test Linux Node --permission path explicitly (guarantees Linux CI path coverage on macOS too!)
    const linuxWriteEscape = await executeSandboxedAdapter({
      adapter: makeProbeAdapter('write', outsideTarget),
      ctx: makeContext({ orgId, worktreeDir, tmpDir, executorKey: 'agy' }),
      deniedReadPaths: [secretDir],
      platform: 'linux',
      audit,
    });
    expect(linuxWriteEscape.sandboxMode).toBe('node_permission');
    expect(linuxWriteEscape.exitCode).not.toBe(0);
    expect(linuxWriteEscape.sandboxViolation).toBe(true);

    const linuxCredRead = await executeSandboxedAdapter({
      adapter: makeProbeAdapter('read', secretFile),
      ctx: makeContext({ orgId, worktreeDir, tmpDir, executorKey: 'agy' }),
      deniedReadPaths: [secretDir],
      platform: 'linux',
      audit,
    });
    expect(linuxCredRead.sandboxMode).toBe('node_permission');
    expect(linuxCredRead.exitCode).not.toBe(0);
    expect(linuxCredRead.sandboxViolation).toBe(true);
    expect(linuxCredRead.stdout).not.toContain('TOP-SECRET-HOST-CREDENTIAL-CANARY');

    // Restricted env fallback mode for non-Node binaries on Linux
    const restricted = wrapCommandWithSandbox(
      { command: '/usr/bin/env', args: [], env: {} },
      makeContext({ worktreeDir, tmpDir }),
      { worktreeDir, tmpDir, platform: 'linux' },
    );
    expect(restricted.mode).toBe('restricted_env');

    // Violation detector covers both negative and positive cases
    expect(detectSandboxViolation('normal output')).toEqual({ violated: false });
    const noise = 'xcrun: error: cannot create /tmp/xcrun_db-123 (Operation not permitted)';
    expect(detectSandboxViolation(noise, 'ENOSPC: sandbox-exec: no space left on device')).toEqual({ violated: false });
    expect(detectSandboxViolation(noise, 'EACCES: forbidden')).toEqual({
      violated: true,
      evidence: 'EACCES: forbidden',
    });
    expect(detectSandboxViolation('EPERM: operation not permitted').violated).toBe(true);

    // Security audit events recorded for every blocked sandbox escape
    const audits = ((await audit.list?.(orgId)) ?? []).filter(
      (e) => e.action === 'environment.sandbox.violation_blocked',
    );
    expect(audits).toHaveLength(4);
  });

  it('covers seatbelt fallback, usage/quota streaming, trailing stdout buffer, temp file cleanup, abort cancellation, and spawn errors', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fasrun-sandbox-branches-'));
    tempDirs.push(root);
    const worktreeDir = join(root, 'worktree');
    const tmpDir = join(root, 'tmp');
    mkdirSync(worktreeDir, { recursive: true });
    mkdirSync(tmpDir, { recursive: true });

    // Missing seatbelt binary falls back cleanly to node_permission / restricted_env (cached on repeat)
    const fallbackNode = wrapCommandWithSandbox(
      { command: process.execPath, args: ['non-existent-script.mjs'], env: {} },
      makeContext({ worktreeDir, tmpDir }),
      { worktreeDir, tmpDir, platform: 'darwin', seatbeltBinary: join(root, 'missing-seatbelt') },
    );
    expect(fallbackNode.mode).toBe('node_permission');
    const fallbackCached = wrapCommandWithSandbox(
      { command: '/bin/echo', args: ['hi'], env: {} },
      makeContext({ worktreeDir, tmpDir }),
      { worktreeDir, tmpDir, platform: 'darwin', seatbeltBinary: join(root, 'missing-seatbelt') },
    );
    expect(fallbackCached.mode).toBe('restricted_env');
    expect(() =>
      wrapCommandWithSandbox({ command: '/bin/echo', args: [], env: {} }, makeContext({ worktreeDir, tmpDir }), {
        worktreeDir,
        tmpDir,
        platform: 'darwin',
        seatbeltBinary: join(root, 'missing-seatbelt'),
        requireIsolation: true,
      }),
    ).toThrow('Filesystem sandbox unavailable');

    // Cross-platform deterministic Seatbelt profile wrapping (exercises macos_seatbelt branch on Linux CI too)
    const fakeSeatbelt = wrapCommandWithSandbox(
      { command: '/bin/echo', args: ['hi'], env: {} },
      makeContext({ worktreeDir, tmpDir }),
      { worktreeDir, tmpDir, platform: 'darwin', seatbeltBinary: '/usr/bin/true' },
    );
    expect(fakeSeatbelt.env['PATH']?.split(':')[0]).toBe(dirname(process.execPath));
    expect(fakeSeatbelt.mode).toBe('macos_seatbelt');
    expect(fakeSeatbelt.profilePath).toBeDefined();
    expect(existsSync(fakeSeatbelt.profilePath!)).toBe(true);

    // Team API without modelGatewayUrl omits *_BASE_URL
    for (const executorKey of ['claude-code', 'codex', 'agy'] as const) {
      const ctxNoUrl = makeContext({ executorKey, worktreeDir, tmpDir });
      const { modelGatewayUrl, ...withoutUrl } = ctxNoUrl;
      expect(modelGatewayUrl).toBeDefined();
      const env = buildSandboxedEnv(withoutUrl, { sandboxHomeDir: join(tmpDir, 'h') });
      expect(env['ANTHROPIC_BASE_URL']).toBeUndefined();
      expect(env['OPENAI_BASE_URL']).toBeUndefined();
      expect(env['GOOGLE_GEMINI_BASE_URL']).toBeUndefined();
    }

    const homes = () =>
      readdirSync(tmpDir)
        .filter((name) => name.startsWith('sandbox-home-'))
        .sort();
    const existingHomes = homes();

    // Streaming usage (with cost), quota_exhausted, tempFiles cleanup, and trailing buffer without newline
    const scriptPath = join(worktreeDir, 'stream-mock.mjs');
    writeFileSync(
      scriptPath,
      [
        "process.stdout.write(JSON.stringify({ kind: 'usage', prompt: 100, completion: 20, cost: 3 }) + '\\n');",
        "process.stdout.write(JSON.stringify({ kind: 'total', prompt: 120, completion: 30, cost: 4 }) + '\\n\\n');",
        "process.stdout.write(JSON.stringify({ kind: 'quota' }));",
      ].join('\n'),
      'utf8',
    );
    const tempMcpPath = join(tmpDir, 'nested', 'ephemeral-mcp.json');
    const seenEvents: string[] = [];
    const totals: number[] = [];
    const streamRes = await executeSandboxedAdapter({
      adapter: {
        executorKey: 'claude-code',
        displayName: 'Stream Mock',
        buildCommand: () => ({
          command: process.execPath,
          args: [scriptPath],
          env: {},
          tempFiles: [{ path: tempMcpPath, content: '{"ok":true}' }],
        }),
        parseStreamLine: (line) => {
          const parsed = JSON.parse(line) as { kind: string; prompt?: number; completion?: number; cost?: number };
          if (parsed.kind === 'usage' || parsed.kind === 'total') {
            return [
              {
                type: 'usage',
                cumulative: parsed.kind === 'total',
                usage: {
                  promptTokens: parsed.prompt ?? 0,
                  completionTokens: parsed.completion ?? 0,
                  totalTokens: (parsed.prompt ?? 0) + (parsed.completion ?? 0),
                  estimatedCostCents: parsed.cost ?? 0,
                },
              },
            ];
          }
          if (parsed.kind === 'quota') {
            return [{ type: 'quota_exhausted', message: 'rate limit' }];
          }
          return [];
        },
      },
      ctx: makeContext({ worktreeDir, tmpDir, executorKey: 'claude-code' }),
      platform: 'linux',
      onEvent: (evt) => seenEvents.push(evt.type),
      onUsage: (snapshot) => totals.push(snapshot.totalTokens),
    });
    expect(streamRes.exitCode).toBe(0);
    expect(streamRes.usage).toEqual({
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
      estimatedCostCents: 4,
    });
    expect(streamRes.quotaExhausted).toBe(true);
    expect(streamRes.tempFilesCleaned).toBe(true);
    expect(existsSync(tempMcpPath)).toBe(false);
    expect(totals).toEqual([120, 150]);
    expect(seenEvents).toEqual(['usage', 'usage', 'quota_exhausted']);

    // Already-aborted AbortSignal cancels immediately
    const preAborted = new AbortController();
    preAborted.abort();
    const sleepScript = join(worktreeDir, 'sleep.mjs');
    writeFileSync(sleepScript, 'setTimeout(() => {}, 10000);', 'utf8');
    const cancelledPre = await executeSandboxedAdapter({
      adapter: {
        executorKey: 'codex',
        displayName: 'Sleep Mock',
        buildCommand: () => ({ command: process.execPath, args: [sleepScript], env: {} }),
        parseStreamLine: () => [],
      },
      ctx: makeContext({ worktreeDir, tmpDir, executorKey: 'codex', signal: preAborted.signal }),
      platform: 'linux',
      killGraceMs: 25,
    });
    expect(cancelledPre.cancelled).toBe(true);

    // Mid-flight AbortSignal triggers SIGTERM/SIGKILL cleanly
    const liveAbort = new AbortController();
    const cancelledLive = await executeSandboxedAdapter({
      adapter: {
        executorKey: 'codex',
        displayName: 'Sleep Mock 2',
        buildCommand: () => ({ command: process.execPath, args: [sleepScript], env: {} }),
        parseStreamLine: () => [],
      },
      ctx: makeContext({ worktreeDir, tmpDir, executorKey: 'codex', signal: liveAbort.signal }),
      platform: 'linux',
      killGraceMs: 25,
      onChildProcess: () => {
        setTimeout(() => liveAbort.abort(), 30);
      },
    });
    expect(cancelledLive.cancelled).toBe(true);

    // Spawn error returns exitCode 1 with error text in stderr
    const spawnErrRes = await executeSandboxedAdapter({
      adapter: {
        executorKey: 'agy',
        displayName: 'Missing Bin',
        buildCommand: () => ({ command: join(root, 'definitely-does-not-exist-bin'), args: [], env: {} }),
        parseStreamLine: () => [],
      },
      ctx: makeContext({ worktreeDir, tmpDir, executorKey: 'agy' }),
      platform: 'linux',
    });
    expect(spawnErrRes.exitCode).toBe(1);
    expect(spawnErrRes.stderr.length).toBeGreaterThan(0);
    expect(homes()).toEqual(existingHomes);
  });
});

it('TC-SELF-001 keeps the dependency store read-only and rejects overlapping roots', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'store-')));
  tempDirs.push(root);
  const paths = { worktreeDir: join(root, 'tree'), tmpDir: join(root, 'tmp'), pnpmStoreDir: join(root, 'store') };
  for (const path of Object.values(paths)) mkdirSync(path);
  const file = join(paths.pnpmStoreDir, 'cache');
  writeFileSync(file, 'cached');
  const profile = buildSeatbeltProfile({ ...paths, deniedReadPaths: [] });
  expect(profile).toContain('(allow file-read* (subpath "' + paths.pnpmStoreDir + '"))');
  if (process.platform === 'darwin') {
    const run = (command: string) =>
      execFileSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', command, 'sh', file], { stdio: 'pipe' });
    expect(run('cat "$1"').toString()).toBe('cached');
    expect(() => run('echo changed > "$1"')).toThrow();
  }
  expect(() =>
    wrapCommandWithSandbox({ command: 'pnpm', args: [], env: {} }, makeContext(), {
      ...paths,
      pnpmStoreDir: paths.worktreeDir,
    }),
  ).toThrow(/Unsafe/);
});

it.runIf(process.platform === 'darwin')(
  'permits only the installed CLI package for custom validation under the denied node home',
  () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'cli-read-')));
    vi.stubEnv('HOME', home);
    try {
      const base = join(home, '.fasrun');
      const cliReleaseDir = join(base, '.release-test', 'package');
      const worktreeDir = join(base, 'worktrees', 'work');
      const tmpDir = join(base, 'worktrees', 'tmp');
      const certs = join(base, 'node', 'certs');
      for (const dir of [join(cliReleaseDir, 'bin'), worktreeDir, tmpDir, certs]) mkdirSync(dir, { recursive: true });
      const entry = join(cliReleaseDir, 'bin', 'run.js');
      writeFileSync(entry, '#!/bin/sh\necho ready\n', { mode: 0o700 });
      const config = join(base, 'node', 'node-config.json');
      writeFileSync(config, 'private');
      const ctx = makeContext({ worktreeDir, tmpDir });
      const wrapped = wrapCommandWithSandbox(
        { command: '/bin/sh', args: ['-c', 'fasrun spec validate fasrun/'], env: {} },
        ctx,
        { worktreeDir, tmpDir, cliReleaseDir },
      );
      expect(wrapped.mode).toBe('macos_seatbelt');
      expect(execFileSync(wrapped.command, [...wrapped.args], { env: wrapped.env, encoding: 'utf8' })).toContain(
        'ready',
      );
      for (const script of ['cat "$1"', 'ls "$2"', 'echo bad > "$3"'])
        expect(() =>
          execFileSync(
            '/usr/bin/sandbox-exec',
            ['-f', wrapped.profilePath!, '/bin/sh', '-c', script, 'sh', config, certs, entry],
            { stdio: 'pipe' },
          ),
        ).toThrow(/Operation not permitted/);
      expect(() =>
        buildSeatbeltProfile({ worktreeDir, tmpDir, deniedReadPaths: [base], cliReleaseDir: certs }),
      ).toThrow('Unsafe CLI');
    } finally {
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true, force: true });
    }
  },
);

it('copies only the active executor state, excluding the entire shared daemon directory', () => {
  const ctx = makeContext({ callMode: 'personal_subscription', executorKey: 'agy' });
  const host = realpathSync(dirname(ctx.tmpDir));
  vi.stubEnv('HOME', host);
  const files = [
    '.gemini/google_accounts.json',
    '.gemini/antigravity-unified-session',
    ...['installation_id', 'jetski_state.pbtxt', 'settings.json'].map((x) => '.gemini/antigravity-cli/' + x),
  ];
  const excluded = [
    '.gemini/antigravity-cli/daemon/session',
    '.gemini/antigravity-cli/brain/secret',
    '.gemini/antigravity-cli/log/x',
    '.gemini/antigravity-cli/conversations/test',
    '.codex/auth.json',
    '.codex/config.toml',
  ];
  for (const path of [...files, ...excluded]) {
    mkdirSync(dirname(join(host, path)), { recursive: true });
    writeFileSync(join(host, path), 'test');
  }
  const daemon = '.gemini/antigravity-cli/daemon/';
  symlinkSync(join(host, '.codex/auth.json'), join(host, daemon + 'link'));
  writeFileSync(join(host, daemon + 'large'), Buffer.alloc(70000));
  const wrap = (executorKey: 'agy' | 'codex') =>
    wrapCommandWithSandbox(
      { command: '/bin/echo', args: [], env: {} },
      { ...ctx, executorKey },
      { ...ctx, platform: 'darwin', seatbeltBinary: '/usr/bin/true' },
    );
  const agy = wrap('agy');
  for (const path of files) expect(lstatSync(join(agy.sandboxHomeDir, path)).mode & 0o777).toBe(0o600);
  for (const path of [...excluded, daemon, daemon + 'link', daemon + 'large'])
    expect(existsSync(join(agy.sandboxHomeDir, path))).toBe(false);
  const profile = readFileSync(agy.profilePath!, 'utf8');
  for (const dir of ['.codex', '.gemini'])
    expect(profile).toContain('(deny file-read* (subpath "' + join(host, dir) + '"))');
  const codex = wrap('codex');
  expect(lstatSync(join(codex.sandboxHomeDir, '.codex/config.toml')).mode & 0o777).toBe(0o600);
  expect(existsSync(join(codex.sandboxHomeDir, '.gemini'))).toBe(false);
});

it('marks Linux isolated agy commands for --no-server and exposes only Codex packages read-only', async () => {
  const ctx = makeContext({ executorKey: 'agy' });
  const host = realpathSync(dirname(ctx.tmpDir));
  vi.stubEnv('HOME', host);
  mkdirSync(ctx.worktreeDir);
  const packages = join(host, '.codex/packages');
  mkdirSync(packages, { recursive: true });
  const adapter: ExecutorAdapter = {
    executorKey: 'agy',
    displayName: 'probe',
    parseStreamLine: () => [],
    buildCommand(input) {
      expect(input.outerSandbox).toBe(true);
      expect(input.outerSeatbelt).toBe(false);
      throw new Error('stop before spawn');
    },
  };
  await expect(executeSandboxedAdapter({ adapter, ctx, platform: 'linux', requireIsolation: true })).rejects.toThrow(
    'stop before spawn',
  );
  vi.doMock('node:fs', async (importOriginal) => {
    const fs = await importOriginal<typeof NodeFs>();
    return { ...fs, existsSync: (path: string) => path === '/usr/bin/bwrap' || fs.existsSync(path) };
  });
  vi.resetModules();
  try {
    const { wrapCommandWithSandbox: wrap } = await import('./sandbox-policy.js');
    for (const executorKey of ['codex', 'agy'] as const) {
      const cmd = wrap(
        { command: '/bin/echo', args: [], env: {} },
        { ...ctx, executorKey },
        { ...ctx, platform: 'linux', requireIsolation: true },
      );
      expect(cmd.mode).toBe('linux_bubblewrap');
      const tree = realpathSync(ctx.worktreeDir);
      expect(cmd.args.join(' ')).toContain('--bind ' + tree + ' ' + tree);
      const review = wrap(
        { command: 'agy', args: [], env: {} },
        { ...ctx, executorKey, stageRole: 'ai_review' },
        { ...ctx, platform: 'linux', requireIsolation: true },
      );
      expect(review.args.join(' ')).toContain('--ro-bind ' + tree + ' ' + tree);
      expect(review.args.join(' ')).not.toContain('--bind ' + tree + ' ' + tree);
      expect(existsSync(join(review.sandboxHomeDir, 'Library/Keychains'))).toBe(false);
      expect(cmd.args.join(' ')).toContain('--tmpfs ' + join(host, '.codex'));
      if (executorKey === 'codex') expect(cmd.args.join(' ')).toContain('--ro-bind ' + packages + ' ' + packages);
      else expect(cmd.args).not.toContain(packages);
    }
  } finally {
    vi.doUnmock('node:fs');
    vi.resetModules();
  }
});

it('runs the agy stdio bridge with an in-memory authorization header and no secrets in config', async () => {
  let authorization: string | undefined;
  const server = createServer((req, res) => {
    authorization = req.headers.authorization;
    res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { tools: [] } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('No test endpoint');
    const ctx = makeContext({ executorKey: 'agy', mcpEndpointUrl: 'http://127.0.0.1:' + address.port + '/mcp' });
    mkdirSync(ctx.tmpDir, { recursive: true });
    const { sandboxHomeDir, env } = wrapCommandWithSandbox({ command: 'agy', args: [], env: {} }, ctx, {
      worktreeDir: ctx.worktreeDir,
      tmpDir: ctx.tmpDir,
    });
    const path = join(sandboxHomeDir, '.gemini/config/mcp_config.json');
    expect(lstatSync(path).mode & 0o777).toBe(0o600);
    const config = readFileSync(path, 'utf8');
    expect(config).not.toContain(ctx.agentToken);
    const { command, args } = (JSON.parse(config) as { mcpServers: { fasrun: { command: string; args: string[] } } })
      .mcpServers.fasrun;
    const child = spawn(command, args, { env });
    const closed = once(child, 'close');
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stdin.end('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n');
    expect((await closed)[0]).toBe(0);
    expect(authorization).toBe('Bearer ' + ctx.agentToken);
    expect(JSON.parse(output)).toMatchObject({ id: 1, result: { tools: [] } });
  } finally {
    server.close();
  }
});

it('limits macOS Keychain access to personal agy and keeps the host and review tree read-only', () => {
  const ctx = makeContext({ executorKey: 'agy', callMode: 'personal_subscription', stageRole: 'ai_review' });
  const host = realpathSync(dirname(ctx.tmpDir));
  vi.stubEnv('HOME', host);
  const keys = join(host, 'Library/Keychains');
  const scope = 'Library/Application Support/antigravity/credential-user-scope';
  const session = '.gemini/antigravity-unified-session';
  mkdirSync(keys, { recursive: true });
  mkdirSync(ctx.worktreeDir);
  writeFileSync(join(keys, 'sample'), 'fixture');
  for (const file of [scope, session]) {
    mkdirSync(dirname(join(host, file)), { recursive: true });
    writeFileSync(join(host, file), 'original');
  }
  const wrap = (overrides: Partial<ExecutorInvocationContext> = {}) =>
    wrapCommandWithSandbox(
      { command: '/bin/sh', args: [], env: {} },
      { ...ctx, ...overrides },
      { ...ctx, platform: 'darwin', seatbeltBinary: '/usr/bin/true' },
    );
  const personal = wrap();
  const home = personal.sandboxHomeDir;
  const link = join(home, 'Library/Keychains');
  expect(lstatSync(link).isSymbolicLink()).toBe(true);
  expect(realpathSync(link)).toBe(keys);
  for (const file of [scope, session]) {
    expect(lstatSync(join(home, file)).mode & 0o777).toBe(0o600);
    writeFileSync(join(home, file), 'updated');
    expect(readFileSync(join(host, file), 'utf8')).toBe('original');
  }
  const profile = readFileSync(personal.profilePath!, 'utf8');
  expect(profile).toContain('(deny file-write*)');
  expect(profile).toContain('(allow file-write* (subpath "' + realpathSync(ctx.tmpDir) + '") (literal "/dev/null"))');
  for (const dir of ['.gemini', '.ssh', '.aws', '.config/gh', '.fasrun', 'Library/Application Support/antigravity'])
    expect(profile).toContain('(deny file-read* (subpath "' + join(host, dir) + '"))');
  if (process.platform === 'darwin') {
    const run = (cmd: string, file: string) =>
      execFileSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', cmd, 'sh', file], { stdio: 'pipe' });
    expect(run('cat "$1"', join(link, 'sample')).toString()).toBe('fixture');
    expect(() => run('echo x > "$1"', join(link, 'sample'))).toThrow();
    expect(() => run('echo x > "$1"', join(ctx.worktreeDir, 'test'))).toThrow();
    run('echo x > "$1"', join(ctx.tmpDir, 'test'));
  }
  rmSync(home, { recursive: true, force: true });
  expect(readFileSync(join(keys, 'sample'), 'utf8')).toBe('fixture');
  for (const cmd of [wrap({ callMode: 'team_api' }), wrap({ executorKey: 'codex' })]) {
    for (const path of [scope, session, 'Library/Keychains'])
      expect(existsSync(join(cmd.sandboxHomeDir, path))).toBe(false);
    expect(readFileSync(cmd.profilePath!, 'utf8')).toContain('(deny file-read* (subpath "' + keys + '"))');
  }
  rmSync(keys, { recursive: true });
  symlinkSync(join(host, '.gemini'), keys);
  rmSync(join(host, scope));
  symlinkSync(join(host, session), join(host, scope));
  const guarded = wrap().sandboxHomeDir;
  expect(existsSync(join(guarded, 'Library/Keychains'))).toBe(false);
  expect(existsSync(join(guarded, scope))).toBe(false);
});

describe('private input and startup replay', () => {
  function fixture(executorKey: ExecutorInvocationContext['executorKey'] = 'agy') {
    const ctx = makeContext({ executorKey });
    mkdirSync(ctx.worktreeDir);
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.org', ...args], {
        cwd: ctx.worktreeDir,
      });
    git('init', '-q');
    git('commit', '-qm', 'initial', '--allow-empty');
    return ctx;
  }
  it('falls back from an unstarted app-server to exec with private stdin and no config edits', async () => {
    const ctx = fixture('codex');
    const home = join(ctx.tmpDir, '.codex');
    mkdirSync(home, { recursive: true });
    const cfg = join(home, 'config.toml');
    writeFileSync(cfg, '# unchanged');
    vi.stubEnv('HOME', ctx.tmpDir);
    const cli = join(ctx.tmpDir, 'codex');
    writeFileSync(
      cli,
      '#!/bin/sh\nif [ "$1" = app-server ]; then read -r init; read -r wait; exit 1; fi\ntest "$1 $2 $3" = "exec --json -" || exit 2\ntest "$(cat)" = "secret-prompt" || exit 3\necho \'{"type":"turn.completed","usage":{"input_tokens":3}}\'\n',
      { mode: 0o700 },
    );
    const spawned = vi.fn<(child: ChildProcess) => void>();
    const result = await executeSandboxedAdapter({
      ctx,
      platform: 'linux',
      codexAppServer: true,
      appServerStartMs: 100,
      inbox: new ExecutionInbox(vi.fn()),
      onChildProcess: spawned,
      adapter: {
        executorKey: 'codex',
        displayName: 'codex',
        buildCommand: () => ({ command: cli, args: ['exec', '--json', '-'], stdin: 'secret-prompt', env: {} }),
        parseStreamLine: (line) => [{ type: 'log', stream: 'stdout', text: line }],
      },
    });
    expect(result.exitCode).toBe(0);
    expect(spawned).toHaveBeenCalledTimes(2);
    expect(spawned.mock.calls[0]![0].spawnargs).toContain('sandbox_mode="workspace-write"');
    expect(readFileSync(cfg, 'utf8')).toBe('# unchanged');
  });
  it('keeps Claude stdin open for questions and does not log replayed user input', async () => {
    const ctx = fixture('claude-code');
    const ask = vi.fn(() => Promise.resolve('answer'));
    const result = await executeSandboxedAdapter({
      ctx,
      platform: 'linux',
      inbox: new ExecutionInbox(vi.fn()),
      onQuestion: ask,
      adapter: {
        executorKey: 'claude-code',
        displayName: 'claude',
        buildCommand: () => ({
          command: '/bin/sh',
          args: [
            '-c',
            [
              'test "$0" = --replay-user-messages || exit 2',
              'read -r input',
              'echo \'{"type":"user","uuid":"first","isReplay":true,"message":{"content":"private"}}\'',
              'echo \'{"type":"question"}\'',
              'read -r answer || exit 3',
              'echo "$answer" | grep -q answer || exit 4',
              'echo \'{"type":"result","num_turns":1}\'',
              'echo \'{"type":"result","num_turns":1,"usage":{"input_tokens":3}}\'',
              'cat >/dev/null',
            ].join('\n'),
          ],
          env: {},
          stdin: '{"type":"user","uuid":"first"}\n',
        }),
        parseStreamLine: (line) =>
          line.includes('question')
            ? [{ type: 'question', questionId: 'q', prompt: 'clarify' }]
            : [{ type: 'log', stream: 'stdout', text: line }],
      },
    });
    expect(ask).toHaveBeenCalledWith('q', 'clarify');
    expect(result.stdout).not.toContain('private');
    expect(result.exitCode).toBe(0);
  });
  const startup = {
    event: 'result',
    result: {
      error: 'Eligibility check failed: Post "https://example.test": EOF',
      status: 'ERROR',
      num_turns: 0,
      response: '',
      usage: { total_tokens: 0 },
    },
  };
  const failed = JSON.stringify(startup);
  function execute(ctx: ExecutorInvocationContext, script: string, stdin?: string) {
    let count = 0;
    const logs: string[] = [];
    const run = executeSandboxedAdapter({
      platform: 'linux',
      ctx,
      adapter: {
        executorKey: ctx.executorKey,
        displayName: 'probe',
        buildCommand: () => ({
          command: '/bin/sh',
          args: ['-c', script],
          env: {},
          ...(stdin !== undefined ? { stdin } : {}),
        }),
        parseStreamLine: (line) => [{ type: 'log', stream: 'stdout', text: line }],
      },
      onChildProcess: () => {
        count++;
      },
      onEvent: (event) => {
        if (event.type === 'log') logs.push(event.text);
      },
    });
    return run.then((result) => ({ count, logs, result }));
  }
  it('masks template credentials on both pipes and excludes them from review', async () => {
    const ctx = {
      ...fixture(),
      customEnv: { APP_ENDPOINT: 'sensitive-runtime-endpoint' },
      maskedValues: ['sensitive-runtime-endpoint'],
    };
    const result = await execute(ctx, 'echo "$APP_ENDPOINT"; echo "$APP_ENDPOINT" >&2');
    expect(result.result.stdout).toContain('[REDACTED]');
    expect(JSON.stringify(result)).not.toContain('sensitive-runtime-endpoint');
    expect(buildSandboxedEnv({ ...ctx, stageRole: 'ai_review' }, { sandboxHomeDir: ctx.tmpDir })).not.toHaveProperty(
      'APP_ENDPOINT',
    );
  });
  it('feeds a large UTF-8 prompt from an unlinked private file, masks images and removes secrets from both pipes', async () => {
    const ctx = fixture('claude-code');
    const text = '提示词'.repeat(50000);
    const script = `test "$CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS" = 0 && test -d "$CLAUDE_CODE_TMPDIR" || exit 1
      test -f /dev/stdin || exit 2
      test "$(wc -c | tr -d ' ')" = ${Buffer.byteLength(text)} || exit 3
      printf '{"type":"image/png","base64":"YWJjZA==","token":"%s"}\\n' "$FASRUN_AGENT_TOKEN"
      printf 'data:image/png;base64,YWJjZA== %s' "$ANTHROPIC_API_KEY" >&2`;
    const r = await execute(ctx, script, text);
    expect(r.result).toMatchObject({ exitCode: 0, tempFilesCleaned: true });
    expect(readdirSync(ctx.tmpDir).some((name) => name.startsWith('stdin-'))).toBe(false);
    for (const secret of [ctx.agentToken, ctx.modelScopedApiKey!, 'YWJjZA==', '提示词'])
      expect(JSON.stringify(r)).not.toContain(secret);
    expect(r.logs.join(' ')).toContain('[image/png, 4 bytes omitted]');
  });
  it.each(["printf '%s\\n' '" + failed + "';exit 1", 'echo ECONNRESET >&2;exit 1', 'exit 0'])(
    'replays once within the same attempt for %s',
    async (first) => {
      const ctx = fixture();
      const { count, result } = await execute(
        ctx,
        `if test ! -f "$TMPDIR/seen";then touch "$TMPDIR/seen"; ${first};fi;cat`,
        'completed',
      );
      expect(count).toBe(2);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toContain('重试一次');
      expect(result.stdout).toContain('completed');
      expect(result.failureContext).toBeUndefined();
    },
  );
  it('does not launch or replay cancelled attempts', async () => {
    const ctx = { ...fixture(), signal: AbortSignal.abort() };
    const { count, result } = await execute(ctx, 'echo ECONNRESET >&2;exit 1');
    expect(count).toBe(0);
    expect(result.cancelled).toBe(true);
  });
  it('rejects a lookalike eligibility error without AGY startup evidence', async () => {
    const { count } = await execute(fixture('codex'), `echo '${failed}';exit 1`);
    expect(count).toBe(1);
  });
  it('keeps provider reset metadata even if the process exits successfully after a quota error', async () => {
    const { count, result } = await execute(
      fixture('claude-code'),
      `echo '{"type":"error","message":"HTTP 429","retry_after_seconds":60}'`,
    );
    expect(count).toBe(1);
    expect(result.exitCode).toBe(1);
    expect(result.failureContext).toMatchObject({
      failureKind: 'quota_exhausted',
      retryAfterSeconds: 60,
      retryable: false,
    });
  });
  it('caps persistent failures at two launches and retains both redacted streams', async () => {
    const { count, result } = await execute(fixture(), 'echo ECONNREFUSED "$FASRUN_AGENT_TOKEN" >&2;exit 1');
    expect(count).toBe(2);
    expect(result.stderr.match(/ECONNREFUSED \[REDACTED\]/g)).toHaveLength(2);
    expect(result.failureContext).toMatchObject({
      failureKind: 'startup_unreachable',
      retryable: false,
      toolCalls: 0,
      workspaceChanged: false,
      commitCreated: false,
    });
  });
  it.each([
    [`echo '{"event":"result","result":{"response":"non-empty"}}'`, {}],
    [`echo '{"type":"result","tool_calls":[{"id":"call"}]}'`, { toolCalls: 1 }],
    ['touch changed', { workspaceChanged: true }],
    ['echo ignored >> .git/info/exclude; touch ignored', { workspaceChanged: true }],
    ['git -c user.name=test -c user.email=t@test.dev commit --allow-empty -qm change', { commitCreated: true }],
    [`echo '{"event":"step_update","step_update":{"step_type":"tool"}}'`, { toolCalls: 1 }],
    [`echo '{"type":"item.started","item":{"id":"x","type":"command_execution"}}'`, { toolCalls: 1 }],
    [`echo '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"tool"}]}}'`, { toolCalls: 1 }],
    [`echo '{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"Hi"}}'`, {}],
    [`echo '{"type":"turn.completed","usage":{"input_tokens":1}}'`, {}],
    [`echo '{"event":"init"}';echo '${failed}'`, {}],
    [`echo '${failed.replace('"num_turns":0', '"num_turns":1')}'`, {}],
    [`echo '${failed.replace('"total_tokens":0', '"total_tokens":1')}'`, {}],
  ] as const)('refuses replay after %s', async (before, evidence) => {
    const { count, result } = await execute(fixture(), before + ';echo ECONNRESET >&2;exit 1');
    expect(count).toBe(1);
    expect(result.failureContext).toMatchObject({ ...evidence, retryable: false });
  });
});
