// Standalone unit tests for Claude Code executor adapter (SF-6 T005, D-5, TC-DSP-006).
import type { ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { describe, expect, it } from 'vitest';
import { createClaudeCodeAdapter } from './index.js';

const CTX: ExecutorInvocationContext = {
  runId: 'run_01J00000000000000000000001',
  workId: 'wrk_01J00000000000000000000001',
  orgId: 'org_01J00000000000000000000001',
  executorKey: 'claude-code',
  callMode: 'team_api',
  worktreeDir: '/tmp/wt',
  tmpDir: '/tmp/run-tmp',
  prompt: 'Implement endpoint',
  fasfileConstraintsSummary: 'Allowed: src/**',
  mcpEndpointUrl: 'http://127.0.0.1:7010/mcp',
  agentToken: 'jwt-agent-claude',
  model: 'claude-sonnet-4-6',
  allowedTools: ['Read', 'Edit'],
  allowedDomains: ['api.github.com'],
  signal: new AbortController().signal,
};

describe('Claude Code adapter (TC-DSP-006)', () => {
  it('builds stream-json CLI args with ephemeral MCP config and parses NDJSON events', () => {
    const adapter = createClaudeCodeAdapter();
    const cmd = adapter.buildCommand(CTX);
    expect(cmd.command).toBe('claude');
    expect(cmd.args).not.toContain(CTX.prompt);
    expect(cmd.args[cmd.args.indexOf('--input-format') + 1]).toBe('stream-json');
    expect(cmd.stdin?.split('\n')).toHaveLength(2);
    expect(JSON.parse(cmd.stdin!)).toMatchObject({
      type: 'user',
      uuid: expect.any(String) as unknown,
      parent_tool_use_id: null,
      message: { role: 'user', content: expect.stringContaining(CTX.prompt) as unknown },
    });
    expect(JSON.parse(cmd.args[cmd.args.indexOf('--settings') + 1]!)).toEqual({
      attribution: { commit: '', pr: '' },
      includeCoAuthoredBy: false,
    });
    expect(cmd.args).toContain('--output-format');
    expect(cmd.args).toContain('stream-json');
    expect(cmd.args).toContain('--mcp-config');
    expect(cmd.args).toContain('--model');
    expect(cmd.args).toContain('claude-sonnet-4-6');
    expect(cmd.tempFiles).toHaveLength(1);
    expect(cmd.tempFiles?.[0]?.content).toContain('Bearer jwt-agent-claude');

    expect(adapter.parseStreamLine(JSON.stringify({ type: 'system', subtype: 'init' }))).toEqual([
      { type: 'status', status: 'init' },
    ]);
    expect(
      adapter.parseStreamLine(
        JSON.stringify({
          type: 'assistant',
          message: {
            content: [
              { type: 'text', text: 'Working on it' },
              { type: 'tool_use', id: 'tu_1', name: 'AskUserQuestion', input: { question: 'Return 201?' } },
            ],
            usage: { input_tokens: 120, output_tokens: 45 },
          },
        }),
      ),
    ).toEqual([
      { type: 'log', stream: 'stdout', text: 'Working on it' },
      { type: 'question', questionId: 'tu_1', prompt: 'Return 201?' },
      { type: 'usage', usage: { promptTokens: 120, completionTokens: 45, totalTokens: 165 } },
    ]);
    expect(adapter.parseStreamLine(JSON.stringify({ type: 'error', message: 'Rate limit exceeded 429' }))).toEqual([
      { type: 'quota_exhausted', message: 'Rate limit exceeded 429' },
    ]);
    expect(
      adapter.parseStreamLine(
        JSON.stringify({
          type: 'result',
          is_error: false,
          total_cost_usd: 0.12,
          usage: { input_tokens: 10, output_tokens: 20 },
        }),
      ),
    ).toMatchObject([
      {
        type: 'usage',
        cumulative: true,
        usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30, estimatedCostCents: 12 },
      },
      { type: 'result', exitCode: 0 },
    ]);
  });
});

it('passes model options and reports the effective stream model', () => {
  const adapter = createClaudeCodeAdapter();
  expect(adapter.buildCommand({ ...CTX, reasoningEffort: 'high' }).args).toEqual(
    expect.arrayContaining(['--effort', 'high', '--model', CTX.model]),
  );
  const model = 'reported-model';
  for (const frame of [
    { type: 'system', subtype: 'init', model },
    { type: 'assistant', message: { model, content: [] } },
  ])
    expect(adapter.parseStreamLine(JSON.stringify(frame))).toContainEqual({ type: 'model', model });
});
