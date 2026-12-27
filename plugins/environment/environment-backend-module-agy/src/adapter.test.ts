// Standalone unit tests for Antigravity CLI (Agy) executor adapter (SF-6 T005, D-5, TC-DSP-006).
import type { ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { describe, expect, it } from 'vitest';
import { createAgyAdapter } from './index.js';

const CTX: ExecutorInvocationContext = {
  runId: 'run_01J00000000000000000000003',
  workId: 'wrk_01J00000000000000000000003',
  orgId: 'org_01J00000000000000000000001',
  executorKey: 'agy',
  callMode: 'team_api',
  worktreeDir: '/tmp/wt',
  tmpDir: '/tmp/run-tmp',
  prompt: 'Add feature flag',
  fasfileConstraintsSummary: 'Allowed: src/**',
  mcpEndpointUrl: 'http://127.0.0.1:7010/mcp',
  agentToken: 'jwt-agent-agy',
  model: 'gemini-2.5-pro',
  allowedTools: ['read_file', 'edit_file'],
  allowedDomains: ['registry.npmjs.org'],
  signal: new AbortController().signal,
};

describe('Agy adapter (TC-DSP-006)', () => {
  it('builds agy -p --output-format stream-json --sandbox --settings args with ephemeral settings and parses NDJSON events', () => {
    const adapter = createAgyAdapter();
    const cmd = adapter.buildCommand(CTX);
    expect(cmd.command).toBe('agy');
    expect(cmd.args).toContain('--output-format');
    expect(cmd.args).toContain('stream-json');
    expect(cmd.args).toContain('--sandbox');
    expect(cmd.args[cmd.args.indexOf('--mode') + 1]).toBe('accept-edits');
    const outer = adapter.buildCommand({ ...CTX, outerSeatbelt: true });
    expect(outer.args).not.toContain('--sandbox');
    expect(outer.args).toContain('--no-server');
    const linux = adapter.buildCommand({ ...CTX, outerSandbox: true });
    expect(linux.args).toEqual(expect.arrayContaining(['--no-server', '--log-file']));
    expect(linux.args).not.toContain('--sandbox');
    expect(cmd.args).toContain('--settings');
    expect(cmd.args).toContain('--model');
    expect(cmd.args).toContain('gemini-2.5-pro');
    expect(cmd.tempFiles).toHaveLength(1);
    expect(cmd.tempFiles?.[0]?.content).toContain('Bearer jwt-agent-agy');
    expect(Object.keys(JSON.parse(cmd.tempFiles![0]!.content) as Record<string, unknown>)).toEqual(['mcpServers']);

    expect(adapter.parseStreamLine(JSON.stringify({ type: 'init', status: 'ready' }))).toEqual([
      { type: 'status', status: 'ready' },
    ]);
    expect(
      adapter.parseStreamLine(JSON.stringify({ type: 'question', questionId: 'q_1', prompt: 'Use Redis or PG?' })),
    ).toEqual([{ type: 'question', questionId: 'q_1', prompt: 'Use Redis or PG?' }]);
    expect(adapter.parseStreamLine(JSON.stringify({ type: 'usage', input_tokens: 300, output_tokens: 150 }))).toEqual([
      { type: 'usage', usage: { promptTokens: 300, completionTokens: 150, totalTokens: 450 } },
    ]);
    expect(
      adapter.parseStreamLine(
        JSON.stringify({ type: 'quota_exhausted', retryAfterSeconds: 600, message: 'Quota hit' }),
      ),
    ).toEqual([{ type: 'quota_exhausted', retryAfterSeconds: 600, message: 'Quota hit' }]);
    expect(
      adapter.parseStreamLine(
        JSON.stringify({ type: 'result', status: 'success', stats: { input_tokens: 5, output_tokens: 5 } }),
      ),
    ).toMatchObject([
      { type: 'usage', usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 } },
      { type: 'result', exitCode: 0 },
    ]);
  });
});

it('passes model options and reports the effective stream model', () => {
  const adapter = createAgyAdapter();
  expect(adapter.buildCommand({ ...CTX, reasoningEffort: 'high' }).args).toEqual(
    expect.arrayContaining(['--model', CTX.model]),
  );
  const model = 'reported-model';
  for (const frame of [
    { type: 'init', model },
    { type: 'result', model },
  ])
    expect(adapter.parseStreamLine(JSON.stringify(frame))).toContainEqual({ type: 'model', model });
});

it.each(['spec_draft', 'code_execute', 'ci_repair', 'ai_review'] as const)(
  'isolates agy mode for %s and forwards effort',
  (stageRole) => {
    const cmd = createAgyAdapter().buildCommand({ ...CTX, stageRole, reasoningEffort: 'high', agentToken: '' });
    expect(cmd.args.slice(cmd.args.indexOf('--mode'), cmd.args.indexOf('--mode') + 4)).toEqual([
      '--mode',
      stageRole === 'ai_review' ? 'plan' : 'auto',
      '--effort',
      'high',
    ]);
    expect(JSON.parse(cmd.tempFiles![0]!.content)).toEqual({ mcpServers: {} });
  },
);
