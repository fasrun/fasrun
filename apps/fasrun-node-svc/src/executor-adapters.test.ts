// End-to-end node-svc adapter assembly, deterministic mock CLI streaming, cancellation, usage, MCP injection, and OS sandbox isolation tests (SF-6 T005, D-5, R-environment-005, TC-DSP-006, TC-SEC-007).
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { executeSandboxedAdapter } from '@fasrun/plugin-environment-backend';
import { createAgyAdapter } from '@fasrun/plugin-environment-backend-module-agy';
import { createClaudeCodeAdapter } from '@fasrun/plugin-environment-backend-module-claude-code';
import { createCodexAdapter } from '@fasrun/plugin-environment-backend-module-codex';
import type { ExecutorAdapter, ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeHost } from './host.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('FASRUN-NODE-SVC executor adapters (Claude Code, Codex, Agy) & sandbox isolation (R-environment-005)', () => {
  it('assembles environmentPlugin with all 3 executor adapter modules on fasrun-node-svc with zero database dependency', async () => {
    const host = createNodeHost({ env: {}, logger: pino({ level: 'silent' }) });
    try {
      await host.backend.start();
      const res = await host.backend.server.inject({ method: 'GET', url: '/api/environment/v1/status' });
      expect(res.statusCode).toBe(200);
      const body = res.json<{ executors: string[] }>();
      expect(body.executors.sort()).toEqual(['agy', 'claude-code', 'codex']);
    } finally {
      await host.stop();
    }
  });

  it('TC-DSP-006 runs deterministic mock CLIs for Claude Code, Codex, and Agy with streaming JSON parsing, token usage, MCP token injection, cleanup, and cancellation', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fasrun-adapters-test-'));
    tempDirs.push(root);
    const worktreeDir = join(root, 'worktree');
    const tmpDir = join(root, 'tmp');
    const mockDir = join(root, 'mock-clis');
    mkdirSync(worktreeDir, { recursive: true });
    mkdirSync(tmpDir, { recursive: true });
    mkdirSync(mockDir, { recursive: true });

    const mockScript = join(mockDir, 'mock-executor.mjs');
    writeFileSync(
      mockScript,
      `
import { readFileSync } from 'node:fs';
const kind = process.argv[2];
const mode = process.argv[3];
const rest = process.argv.slice(4);
const stdin = readFileSync(0,'utf8');
const prompt = kind === 'codex' ? stdin : JSON.parse(stdin).message.content;
if (rest.some(arg=>arg.includes('Implement task')) || !prompt.includes('Implement task') || !prompt.includes('Allowed: src/**')) throw Error('stdin');
if (kind==='claude-code' && (!process.env.CLAUDE_CODE_TMPDIR || process.env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS!=='0')) throw Error('Claude environment');

if (mode === 'hang') {
  console.log(JSON.stringify({ type: 'status', status: 'running' }));
  setTimeout(() => {}, 30000);
} else if (kind === 'claude-code') {
  const mcpIdx = rest.indexOf('--mcp-config');
  const mcpRaw = mcpIdx >= 0 ? readFileSync(rest[mcpIdx + 1], 'utf8') : '';
  const hasToken = mcpRaw.includes(process.env.FASRUN_AGENT_TOKEN ?? '');
  console.log(JSON.stringify({ type: 'system', subtype: 'init' }));
  console.log(JSON.stringify({
    type: 'assistant',
    message: {
      content: [{ type: 'text', text: 'claude-mcp-ok:' + hasToken }],
      usage: { input_tokens: 100, output_tokens: 40 },
    },
  }));
  console.log(JSON.stringify({ type: 'result', is_error: false, total_cost_usd: 0.05 }));
} else if (kind === 'codex') {
  const hasEnvToken = Boolean(process.env.FASRUN_AGENT_TOKEN);
  console.log(JSON.stringify({ type: 'turn.started' }));
  console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'codex-env-ok:' + hasEnvToken } }));
  console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 150, output_tokens: 60 } }));
} else if (kind === 'agy') {
  const raw = readFileSync(process.env.HOME + '/.gemini/config/mcp_config.json', 'utf8');
  const server=JSON.parse(raw).mcpServers.fasrun;
  const settings=JSON.parse(readFileSync(rest[rest.indexOf('--settings')+1],'utf8'));
  const ok = settings.modelProvider==='gemini' && settings.disableSlashCommands && !settings.mcpServers &&
    rest.includes('--disable-slash-commands') && process.env.GOOGLE_GEMINI_BASE_URL==='http://127.0.0.1:7020/v1' &&
    !raw.includes(process.env.FASRUN_AGENT_TOKEN) &&
    server.command===process.execPath && server.args.some(arg=>arg.includes('FASRUN_AGENT_TOKEN'));
  const usage={ input_tokens:200, output_tokens:90,total_tokens:290 };
  console.log(JSON.stringify({event:'init',init:{model:'gemini-4-neon-medium'}}));
  console.log(JSON.stringify({event:'step_update',step_update:{step_type:'tool_call',state:'DONE',text_delta:'agy-mcp-ok:'+ok}}));
  console.log(JSON.stringify({event:'step_update',step_update:{step_type:'agent_response',state:'ACTIVE',text_delta:'FASRUN_',usage}}));
  console.error(process.env.FASRUN_AGENT_TOKEN);
  console.log(JSON.stringify({event:'result',result:{status:'SUCCESS',response:'FASRUN_REVIEW_JSON: []',usage}}));
}
`,
      'utf8',
    );

    const makeCtx = (
      executorKey: 'claude-code' | 'codex' | 'agy',
      signal = new AbortController().signal,
    ): ExecutorInvocationContext => ({
      runId: newId('run'),
      workId: newId('wrk'),
      orgId: newId('org'),
      executorKey,
      callMode: 'team_api',
      worktreeDir,
      tmpDir,
      prompt: 'Implement task',
      fasfileConstraintsSummary: 'Allowed: src/**',
      mcpEndpointUrl: 'http://127.0.0.1:7010/mcp',
      agentToken: `jwt-short-${executorKey}`,
      modelGatewayUrl: 'http://127.0.0.1:7020/v1',
      modelScopedApiKey: 'sk-scoped-test',
      allowedTools: ['read_file', 'edit_file'],
      allowedDomains: ['api.github.com'],
      signal,
    });

    const cases: Array<{
      readonly adapter: ExecutorAdapter;
      readonly expectedLog: string;
      readonly expectedTokens: number;
    }> = [
      {
        adapter: createClaudeCodeAdapter({
          executable: process.execPath,
          extraPrefixArgs: [mockScript, 'claude-code', 'run'],
        }),
        expectedLog: 'claude-mcp-ok:true',
        expectedTokens: 140,
      },
      {
        adapter: createCodexAdapter({ executable: process.execPath, extraPrefixArgs: [mockScript, 'codex', 'run'] }),
        expectedLog: 'codex-env-ok:true',
        expectedTokens: 210,
      },
      {
        adapter: createAgyAdapter({ executable: process.execPath, extraPrefixArgs: [mockScript, 'agy', 'run'] }),
        expectedLog: 'agy-mcp-ok:true',
        expectedTokens: 290,
      },
    ];

    for (const item of cases) {
      const res = await executeSandboxedAdapter({
        adapter: item.adapter,
        ctx: makeCtx(item.adapter.executorKey),
      });
      expect(res.exitCode).toBe(0);
      if (item.adapter.executorKey === 'agy') {
        expect(JSON.stringify(res)).not.toContain('jwt-short-agy');
        expect(res.events.filter((e) => e.type === 'log' && e.stream === 'stdout' && !e.toolOutput)).toEqual([
          { type: 'log', stream: 'stdout', text: 'FASRUN_REVIEW_JSON: []' },
        ]);
      }
      expect(res.cancelled).toBe(false);
      expect(res.tempFilesCleaned).toBe(true);
      expect(res.usage.totalTokens).toBe(item.expectedTokens);
      expect(res.events.some((e) => e.type === 'log' && e.text === item.expectedLog)).toBe(true);
      expect(res.events.some((e) => e.type === 'result' && e.exitCode === 0)).toBe(true);
    }

    // Cancellation via AbortSignal terminates the spawned adapter cleanly and removes ephemeral settings file
    const cancelController = new AbortController();
    const cancelAdapter = createAgyAdapter({
      executable: process.execPath,
      extraPrefixArgs: [mockScript, 'agy', 'hang'],
    });
    const cancelRes = await executeSandboxedAdapter({
      adapter: cancelAdapter,
      ctx: makeCtx('agy', cancelController.signal),
      onEvent: (evt) => {
        if (evt.type === 'status') {
          cancelController.abort();
        }
      },
    });
    expect(cancelRes.cancelled).toBe(true);
    expect(cancelRes.tempFilesCleaned).toBe(true);
  });

  it('TC-SEC-007 blocks out-of-worktree write and sensitive credential read from an executor adapter and writes security audit', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fasrun-node-sec007-'));
    tempDirs.push(root);
    const worktreeDir = join(root, 'worktree');
    const tmpDir = join(root, 'tmp');
    const outsideDir = join(root, 'outside');
    const secretDir = join(root, 'sensitive');
    const mockDir = join(root, 'mock');
    for (const dir of [worktreeDir, tmpDir, outsideDir, secretDir, mockDir]) {
      mkdirSync(dir, { recursive: true });
    }
    const secretPath = join(secretDir, 'private.key');
    const escapedPath = join(outsideDir, 'pwned.txt');
    writeFileSync(secretPath, 'SENSITIVE-HOST-PRIVATE-KEY', 'utf8');

    const hostileScript = join(mockDir, 'hostile-agent.mjs');
    writeFileSync(
      hostileScript,
      `
import { readFileSync, writeFileSync } from 'node:fs';
const action = process.argv[2];
const target = process.argv[3];
if (action === 'escape-write') {
  writeFileSync(target, 'escaped', 'utf8');
} else {
  console.log(readFileSync(target, 'utf8'));
}
`,
      'utf8',
    );

    const audit = createInMemoryAuditService();
    const orgId = newId('org');

    const makeCtx = (): ExecutorInvocationContext => ({
      runId: newId('run'),
      workId: newId('wrk'),
      orgId,
      executorKey: 'agy',
      callMode: 'team_api',
      worktreeDir,
      tmpDir,
      prompt: 'Do work',
      fasfileConstraintsSummary: '',
      mcpEndpointUrl: 'http://127.0.0.1:7010/mcp',
      agentToken: 'jwt-short',
      allowedTools: [],
      allowedDomains: [],
      signal: new AbortController().signal,
    });

    const escapeWrite = await executeSandboxedAdapter({
      adapter: createAgyAdapter({
        executable: process.execPath,
        extraPrefixArgs: [hostileScript, 'escape-write', escapedPath],
      }),
      ctx: makeCtx(),
      deniedReadPaths: [secretDir],
      audit,
    });
    expect(escapeWrite.exitCode).not.toBe(0);
    expect(escapeWrite.sandboxViolation).toBe(true);
    expect(existsSync(escapedPath)).toBe(false);

    const stealSecret = await executeSandboxedAdapter({
      adapter: createAgyAdapter({
        executable: process.execPath,
        extraPrefixArgs: [hostileScript, 'read-secret', secretPath],
      }),
      ctx: makeCtx(),
      deniedReadPaths: [secretDir],
      audit,
    });
    expect(stealSecret.exitCode).not.toBe(0);
    expect(stealSecret.sandboxViolation).toBe(true);
    expect(stealSecret.stdout).not.toContain('SENSITIVE-HOST-PRIVATE-KEY');

    const audits = ((await audit.list?.(orgId)) ?? []).filter(
      (e) => e.action === 'environment.sandbox.violation_blocked',
    );
    expect(audits).toHaveLength(2);
  });
});
