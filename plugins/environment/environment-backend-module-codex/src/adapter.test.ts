// Standalone unit tests for Codex executor adapter (SF-6 T005, D-5, TC-DSP-006).
import type { ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { describe, expect, it } from 'vitest';
import { createCodexAdapter } from './index.js';

const CTX: ExecutorInvocationContext = {
  runId: 'run_01J00000000000000000000002',
  workId: 'wrk_01J00000000000000000000002',
  orgId: 'org_01J00000000000000000000001',
  executorKey: 'codex',
  callMode: 'team_api',
  worktreeDir: '/tmp/wt',
  tmpDir: '/tmp/run-tmp',
  prompt: 'Fix unit test',
  fasfileConstraintsSummary: 'Forbidden: secrets/**',
  mcpEndpointUrl: 'http://127.0.0.1:7010/mcp',
  agentToken: 'jwt-agent-codex',
  model: 'gpt-5-codex',
  allowedTools: [],
  allowedDomains: [],
  signal: new AbortController().signal,
};

describe('Codex adapter (TC-DSP-006)', () => {
  it.each([true, false])('uses non-interactive approval with outerSeatbelt=%s', (outerSeatbelt) => {
    const { args } = createCodexAdapter().buildCommand({ ...CTX, outerSeatbelt });
    const policy = args.indexOf('approval_policy="never"');
    expect(policy).toBeGreaterThan(0);
    expect(args[policy - 1]).toBe('-c');
    expect(args.at(-1)).toBe('-');
    expect(policy).toBeLessThan(args.length - 1);
    expect(args[args.indexOf('--sandbox') + 1]).toBe(outerSeatbelt ? 'danger-full-access' : 'workspace-write');
  });
  it('builds codex exec --json --sandbox workspace-write args without leaking token in argv and parses JSONL events', () => {
    const adapter = createCodexAdapter();
    const cmd = adapter.buildCommand(CTX);
    expect(cmd.command).toBe('codex');
    expect(cmd.args.join(' ')).not.toContain(CTX.prompt);
    expect(cmd.stdin).toContain(CTX.prompt);
    expect(
      createCodexAdapter().buildCommand({
        ...CTX,
        fasfileConstraintsSummary: 'Keep $PATH, do not invoke $deploy',
        prompt: 'example: $deploy',
      }).stdin,
    ).toBe('Keep $PATH, do not invoke deploy\n\n---\n\nexample: $deploy');
    expect(cmd.args.slice(0, 6)).toEqual(['exec', '--json', '--sandbox', 'workspace-write', '-C', '/tmp/wt']);
    expect(cmd.args.join(' ')).toContain('FASRUN_AGENT_TOKEN');
    expect(cmd.args.join(' ')).not.toContain('jwt-agent-codex');

    expect(adapter.parseStreamLine(JSON.stringify({ type: 'turn.started' }))).toEqual([
      { type: 'status', status: 'turn.started' },
    ]);
    expect(
      adapter.parseStreamLine(
        JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'Patched test' } }),
      ),
    ).toEqual([{ type: 'log', stream: 'stdout', text: 'Patched test' }]);
    expect(
      adapter.parseStreamLine(
        JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 200, output_tokens: 80 } }),
      ),
    ).toMatchObject([
      { type: 'usage', usage: { promptTokens: 200, completionTokens: 80, totalTokens: 280 } },
      { type: 'result', exitCode: 0 },
    ]);
    expect(
      adapter.parseStreamLine(JSON.stringify({ type: 'turn.failed', error: { message: 'quota exceeded' } })),
    ).toEqual([{ type: 'quota_exhausted', message: 'quota exceeded' }]);
  });
});

it('passes model options and reports the effective stream model', () => {
  const adapter = createCodexAdapter();
  for (const reasoningEffort of ['low', 'medium', 'high', 'xhigh'] as const) {
    const { args } = adapter.buildCommand({ ...CTX, reasoningEffort });
    expect(args).toEqual(expect.arrayContaining(['-m', CTX.model]));
    const index = args.indexOf('--effort');
    expect(index).toBeGreaterThan(args.indexOf('exec'));
    expect(args[index + 1]).toBe(reasoningEffort);
    expect(args.join(' ')).not.toContain('model_reasoning_effort');
  }
  const model = 'reported-model';
  for (const frame of [
    { type: 'session_meta', payload: { model } },
    { type: 'thread.started', model },
    { type: 'turn.started', model },
    { type: 'turn.completed', model },
  ])
    expect(adapter.parseStreamLine(JSON.stringify(frame))).toContainEqual({ type: 'model', model });
});

it('formats and redacts commands and file changes without leaking tool output to review', () => {
  const parse = (item: object) =>
    createCodexAdapter().parseStreamLine(JSON.stringify({ type: 'item.completed', item }))[0];
  const event = parse({
    type: 'command_execution',
    command: 'git status',
    exit_code: 0,
    aggregated_output: 'token=never-show\n' + '文'.repeat(4096),
  });
  expect(event).toMatchObject({
    type: 'log',
    toolOutput: true,
  });
  if (event?.type !== 'log') throw Error();
  expect(event.text).toContain('$ git status (exit 0)');
  expect(event.text).not.toContain('never-show');
  expect(Buffer.byteLength(event.text.split('\n').slice(1).join('\n'))).toBeLessThanOrEqual(2048);
  expect(
    parse({
      type: 'file_change',
      changes: [
        { path: 'a.ts', kind: 'update' },
        { path: 'b.ts', kind: 'add' },
      ],
    }),
  ).toMatchObject({ text: '修改文件: a.ts (update), b.ts (add)' });
});

it('keeps reasoning visible without treating it as a review answer', () => {
  expect(
    createCodexAdapter().parseStreamLine(
      JSON.stringify({ type: 'item.completed', item: { type: 'reasoning', text: 'example' } }),
    ),
  ).toContainEqual(expect.objectContaining({ text: 'example', toolOutput: true }));
});
