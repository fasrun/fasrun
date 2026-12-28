// Standalone unit tests for Antigravity CLI (Agy) executor adapter (SF-6 T005, D-5, TC-DSP-006).
import type { ExecutorInvocationContext } from '@fasrun/plugin-environment-node';
import { describe, expect, it } from 'vitest';
import { createAgyAdapter } from './index.js';

const readSettings = (text: string) =>
  JSON.parse(text) as {
    permissions: { deny: string[]; allow?: string[] };
    toolPermission?: string;
  };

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
  it('builds agy --input-format stream-json --output-format stream-json --sandbox without inline MCP settings and parses NDJSON events', () => {
    const adapter = createAgyAdapter();
    const cmd = adapter.buildCommand(CTX);
    expect(cmd.command).toBe('agy');
    expect(cmd.args).not.toContain(CTX.prompt);
    expect(cmd.args[cmd.args.indexOf('--input-format') + 1]).toBe('stream-json');
    expect(cmd.stdin?.split('\n')).toHaveLength(2);
    expect(JSON.parse(cmd.stdin!)).toMatchObject({
      event: 'user',
      message: { content: expect.stringContaining(CTX.prompt) as unknown },
    });
    expect(cmd.args).not.toContain('-p');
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
    expect(cmd.args).not.toContain('--dangerously-skip-permissions');
    expect(linux.args).toContain('--dangerously-skip-permissions');
    expect(cmd.args).toContain('--model');
    expect(cmd.args).toContain('gemini-2.5-pro');
    expect(JSON.stringify(cmd)).not.toContain(CTX.agentToken);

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
    for (const outer of [{}, { outerSeatbelt: true }, { outerSandbox: true }]) {
      const { args, tempFiles } = createAgyAdapter().buildCommand({
        ...CTX,
        ...outer,
        stageRole,
        reasoningEffort: 'high',
      });
      const isolated = 'outerSeatbelt' in outer || 'outerSandbox' in outer;
      expect(args).toContain('--disable-slash-commands');
      expect(args[args.indexOf('--effort') + 1]).toBe('high');
      expect(args.includes('--dangerously-skip-permissions')).toBe(isolated && stageRole !== 'ai_review');
      if (isolated || stageRole === 'ai_review') expect(args).not.toContain('--mode');
      const path = args[args.indexOf('--settings') + 1];
      expect(path).toBe(CTX.tmpDir + '/agy-settings-' + CTX.runId + '.json');
      expect(tempFiles?.[0]?.path).toBe(path);
      const settings = readSettings(tempFiles![0]!.content);
      expect(settings).toMatchObject({
        disableSlashCommands: true,
        artifactReviewPolicy: 'always-proceed',
        allowNonWorkspaceAccess: false,
        enableTerminalSandbox: !isolated,
        modelProvider: 'gemini',
      });
      expect(settings).not.toHaveProperty('mcpServers');
      expect(settings.permissions.deny).toEqual(
        expect.arrayContaining(['command(sudo)', 'command(security)', 'command(rm -rf /)']),
      );
      expect(args.includes('--json-schema')).toBe(stageRole === 'ai_review');
      if (stageRole === 'ai_review') {
        expect(JSON.parse(args[args.indexOf('--json-schema') + 1]!)).toMatchObject({
          type: 'object',
          required: ['findings'],
          properties: { findings: { type: 'array' } },
        });
        expect(settings.toolPermission).toBe('request-review');
        expect(settings.permissions.allow).toEqual(['read_file(*)', 'mcp(fasrun/*)']);
        expect(settings.permissions.deny).toEqual(
          expect.arrayContaining(['write_file(*)', 'command(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)']),
        );
      }
    }
  },
);

it('decodes agy 1.6.4 review streams and separates tool output from the final answer', () => {
  const adapter = createAgyAdapter();
  const parse = (event: string, frame: unknown) => adapter.parseStreamLine(JSON.stringify({ event, [event]: frame }));
  const model = 'gemini-4-neon-medium';
  expect(parse('init', { model })).toEqual([
    { type: 'model', model },
    { type: 'status', status: 'init' },
  ]);
  expect(parse('step_update', { state: 'ACTIVE', step_type: 'tool_call', text_delta: 'git diff' })).toEqual([
    { type: 'log', stream: 'stdout', text: 'git diff', toolOutput: true },
  ]);
  const usage = { input_tokens: 3, output_tokens: 2, total_tokens: 5 };
  const totals = { promptTokens: 3, completionTokens: 2, totalTokens: 5 };
  expect(parse('step_update', { state: 'DONE', step_type: 'agent_response', text_delta: 'review', usage })).toEqual([
    { type: 'usage', usage: totals },
  ]);
  const response = 'FASRUN_REVIEW_JSON: []';
  expect(parse('result', { response, status: 'SUCCESS', usage })).toMatchObject([
    { type: 'log', stream: 'stdout', text: response },
    { type: 'usage', cumulative: true, usage: totals },
    { type: 'result', exitCode: 0 },
  ]);
  expect(parse('result', { status: 'ERROR' })).toMatchObject([{ type: 'result', exitCode: 1 }]);
  expect(parse('error', { message: '429' })).toMatchObject([{ type: 'quota_exhausted' }]);
});

it('logs one final answer across many agent deltas and streams tools immediately', () => {
  const adapter = createAgyAdapter();
  const step = (step_update: unknown) => adapter.parseStreamLine(JSON.stringify({ event: 'step_update', step_update }));
  const fragments = ['开始检查', '本次变更', '和测试。'].flatMap((text) => Array<string>(100).fill(text));
  for (const text_delta of fragments) {
    expect(step({ step_type: 'agent_response', state: 'ACTIVE', text_delta })).toEqual([]);
  }
  expect(step({ step_type: 'tool', state: 'ACTIVE', tool_name: 'read_file', tool_info: 'review.diff' })).toEqual([
    { type: 'log', stream: 'stdout', text: 'read_file: review.diff', toolOutput: true },
  ]);
  const response = fragments.join('');
  expect(step({ step_type: 'agent_response', state: 'DONE', text_delta: response })).toEqual([]);
  const events = adapter.parseStreamLine(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response } }));
  expect(events.filter((e) => e.type === 'log')).toEqual([{ type: 'log', stream: 'stdout', text: response }]);
});

it('does not duplicate structured output when the response has a trailing newline', () => {
  const structured_output = { findings: [] };
  const text = JSON.stringify(structured_output);
  const events = createAgyAdapter().parseStreamLine(
    JSON.stringify({ event: 'result', result: { status: 'SUCCESS', structured_output, response: text + '\n' } }),
  );
  expect(events.filter((e) => e.type === 'log')).toEqual([{ type: 'log', stream: 'stdout', text }]);
});

it('isolates personal settings and restricts host reads without an MCP token', () => {
  const cmd = createAgyAdapter().buildCommand({
    ...CTX,
    stageRole: 'ai_review',
    callMode: 'personal_subscription',
    agentToken: '',
    outerSeatbelt: true,
  });
  const settings = readSettings(cmd.tempFiles![0]!.content);
  expect(settings).not.toHaveProperty('modelProvider');
  expect(settings.permissions.allow).toEqual(['read_file(*)']);
  for (const path of ['.ssh', '.aws', '.config/gh', '.fasrun'])
    expect(settings.permissions.deny).toContainEqual(expect.stringContaining('/' + path + ')'));
});

it('formats tool details separately and emits clean structured review JSON', () => {
  const adapter = createAgyAdapter();
  const parse = (line: string) => adapter.parseStreamLine(line);
  const tool = { step_type: 'tool', tool_name: 'read_file', tool_info: { path: 'review.diff' } };
  expect(parse(JSON.stringify({ event: 'step_update', step_update: tool }))).toEqual([
    { type: 'log', stream: 'stdout', toolOutput: true, text: 'read_file: {"path":"review.diff"}' },
  ]);
  const structured_output = { findings: [{ message: 'check', severity: 'blocking' }] };
  expect(
    parse(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'done', structured_output } })),
  ).toMatchObject([
    { type: 'log', text: 'done' },
    { type: 'log', text: JSON.stringify(structured_output) },
    { type: 'result', exitCode: 0 },
  ]);
});

it.each(['ERROR', 'CANCELED', 'INTERRUPTED', 'INVALID', 'WAITING', 'RUNNING'])('fails closed for %s', (status) => {
  expect(
    createAgyAdapter().parseStreamLine(JSON.stringify({ event: 'result', result: { status, error: 'incomplete' } })),
  ).toMatchObject([
    { type: 'log', stream: 'stderr', text: 'incomplete' },
    { type: 'result', exitCode: 1 },
  ]);
});

it.each(['low', 'medium', 'high', 'xhigh'])('does not override model variant %s', (level) => {
  const cmd = createAgyAdapter().buildCommand({ ...CTX, model: 'gemini-4-neon-' + level, reasoningEffort: 'high' });
  expect(cmd.args).not.toContain('--effort');
});
