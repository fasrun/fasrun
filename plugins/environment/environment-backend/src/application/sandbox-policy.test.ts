// Unit and real OS/runtime sandbox isolation tests for SandboxPolicyEnforcer (SF-6 T005, D-5, R-environment-005.S2, TC-SEC-007).
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { ExecutorAdapter, ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { afterEach, describe, expect, it } from 'vitest';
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
  it('constructs strict allowlisted env per executor/callMode and never leaks host secrets', () => {
    const baseCtx = makeContext();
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
    expect(agyEnv['GEMINI_API_BASE']).toBe('http://127.0.0.1:7020/v1');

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
    expect(detectSandboxViolation('EPERM: operation not permitted').violated).toBe(true);

    // Security audit events recorded for every blocked sandbox escape
    const audits = ((await audit.list?.(orgId)) ?? []).filter(
      (e) => e.action === 'environment.sandbox.violation_blocked',
    );
    expect(audits).toHaveLength(4);
  });
});
