import { describe, it, expect, vi } from 'vitest';
import { newId, type DataLabels } from '@fasrun/contracts-core';
import { WorkflowDefinitionSchema, type WorkflowGraphEvent } from '@fasrun/plugin-workflow-common';
import type { StepExecutionContext } from '@fasrun/plugin-workflow-node';
import { createWorkflowCatalogs } from '../starter/plugin.js';
import { checkpointState } from '../infrastructure/repository.js';
import { createGraphRunner } from './graph-runner.js';
import { TaintedVariablePool } from './tainted-variable-pool.js';
const source = { scope: 'input', key: 'x' };
const out = (nodeId: string, key = 'x') => ({ scope: 'node', nodeId, key });
const step = (id: string, extra: object = {}) => ({
  id,
  kind: 'step',
  catalogKey: 'echo',
  catalogVersion: '1.0.0',
  ...extra,
});
const label: DataLabels = { source: 'user', trust: 'untrusted', excluded: true, readScope: ['a', 'b'] };
const orgId = newId('org');
const condition = { must: [{ condition: 'field.equals', params: { field: 'x', value: true } }] };
function setup(nodes: unknown[], limits: object = {}, inputs: Record<string, unknown> = { x: true }) {
  const definition = WorkflowDefinitionSchema.parse({
    id: newId('wfd'),
    version: 1,
    status: 'published',
    teamId: 't',
    name: 'test',
    graph: { nodes },
    limits,
  });
  const catalogs = createWorkflowCatalogs();
  const calls: StepExecutionContext[] = [];
  const execute = vi.fn((ctx: StepExecutionContext) => {
    calls.push(ctx);
    if (ctx.stepId === 'bad' || ctx.inputs.x === -1) throw new Error('token=secret');
    if (ctx.stepId.startsWith('wait'))
      return Promise.resolve({
        outputs: {},
        status: 'waiting' as const,
        wait: { kind: 'human' as const, waitToken: 'key-' + ctx.stepId },
      });
    return Promise.resolve({ outputs: ctx.inputs });
  });
  catalogs.stepCatalog.registerStep({
    key: 'echo',
    version: '1.0.0',
    kind: 'system',
    supportsDryRun: true,
    execute,
    resume: (ctx) => Promise.resolve({ outputs: { x: ctx.resumePayload } }),
  });
  const runner = createGraphRunner(catalogs);
  const events: WorkflowGraphEvent[] = [];
  runner.subscribeEvents((e) => events.push(e));
  const request = { orgId, definition, actorId: 'me', inputs, labels: { x: label } };
  return { runner, catalogs, events, request, calls, execute, run: () => runner.run(request) };
}
describe('tainted graph', () => {
  it('keeps parallel values isolated and intersects read scopes even when empty', () => {
    const pool = new TaintedVariablePool(),
      a = pool.forkBranch(),
      b = pool.forkBranch(),
      v = { scope: 'node' as const, nodeId: 'n', key: 'x' };
    a.setNodeOutput('n', { x: 1 }, label);
    expect(b.get(v)).toBeUndefined();
    b.setNodeOutput('n', { x: 2 }, { source: 'b', trust: 'confirmed', readScope: ['b', 'c'] });
    pool.mergeBranches([a, b]);
    expect(pool.get(v)?.labels).toMatchObject({ trust: 'untrusted', excluded: true, readScope: ['b'] });
    pool.set(v, 3, { source: 'c', trust: 'confirmed', readScope: [] });
    expect(pool.get(v)?.labels.readScope).toEqual([]);
  });
  it('follows the selected branch, skips its sibling and rejoins in dependency order', async () => {
    const { run, calls } = setup([
      step('end', { dependsOn: ['a', 'b'] }),
      step('a'),
      step('b'),
      { id: 'choose', kind: 'branch', inputs: { x: source }, condition, trueTarget: 'a', falseTarget: 'b' },
    ]);
    expect((await run()).run.status).toBe('resolved');
    expect(calls.map((c) => c.stepId)).toEqual(['a', 'end']);
  });
  it('executes concurrent branches and taints their aggregate', async () => {
    const { run, calls, execute } = setup([
      step('a', { inputs: { x: source } }),
      step('b'),
      { id: 'p', kind: 'parallel', branches: [['a'], ['b']], aggregator: { x: out('a') } },
      step('end', { inputs: { x: out('p') } }),
    ]);
    let release!: () => void;
    const both = new Promise<void>((r) => {
      release = r;
    });
    execute
      .mockImplementationOnce(async (c) => {
        await both;
        return { outputs: c.inputs };
      })
      .mockImplementationOnce(() => {
        release();
        return Promise.resolve({ outputs: {} });
      });
    expect((await run()).run.status).toBe('resolved');
    expect(calls.at(-1)?.inputLabels.x).toMatchObject({ excluded: true, trust: 'untrusted', readScope: ['a', 'b'] });
  });
  it.each([
    ['terminated', undefined],
    ['continue_on_error', [1, null, 2]],
    ['remove_abnormal_output', [1, 2]],
  ] as const)('handles iteration %s', async (errorMode, expected) => {
    const { run } = setup(
      [
        { kind: 'iteration', id: 'each', body: ['body'], source, output: out('body'), errorMode },
        step('body', { inputs: { x: { scope: 'loop', key: 'item' } } }),
      ],
      {},
      { x: [1, -1, 2] },
    );
    const result = await run();
    expect(result.run.status).toBe(expected ? 'resolved' : 'failed');
    const item = result.pool?.get({ scope: 'node', nodeId: 'each', key: 'items' });
    expect(item?.value).toEqual(expected);
    if (expected) expect(item?.labels).toMatchObject({ excluded: true, trust: 'untrusted' });
  });
  it('enforces loop termination, step and parallel limits, and rejects cycles', async () => {
    const loop = {
      id: 'loop',
      kind: 'bounded_loop',
      body: ['body'],
      loopVariables: { x: source },
      exitCondition: condition,
      maxIterations: 2,
    };
    const { calls, run } = setup([loop, step('body')], {}, { x: false });
    expect((await run()).run.status).toBe('failed');
    expect(calls).toHaveLength(2);
    expect((await setup([loop, step('body')]).run()).run.status).toBe('resolved');
    expect((await setup([step('one'), step('two')], { maxSteps: 1 }).run()).run.status).toBe('failed');
    await expect(setup([step('a', { dependsOn: ['a'] })]).run()).rejects.toThrow();
    await expect(
      setup([step('a'), step('b'), { kind: 'parallel', id: 'p', branches: [['a'], ['b']] }], {
        maxParallelBranches: 1,
      }).run(),
    ).rejects.toThrow();
  });
  it('passes only safe classifications into failure paths and labels default values', async () => {
    const { run, calls, events, runner } = setup([
      step('bad', { inputs: { x: source }, errorStrategy: { mode: 'fail_branch', targetStepId: 'recover' } }),
      step('recover'),
      step('skip', { dependsOn: ['bad'] }),
    ]);
    const r = await run();
    expect(r.run.status).toBe('resolved');
    expect(calls.map((c) => c.stepId)).toEqual(['bad', 'recover']);
    expect(calls[1]?.inputs).toEqual({ errorCode: 'WORKFLOW_STEP_FAILED', errorKind: 'permanent' });
    expect(calls[1]?.inputLabels.errorCode?.excluded).toBe(true);
    expect(JSON.stringify([events, await runner.repository.nodes(orgId, r.run.id)])).not.toContain('secret');
    const fallback = await setup([
      step('bad', { inputs: { x: source }, errorStrategy: { mode: 'default_value', defaultOutputs: { x: 2 } } }),
    ]).run();
    expect(fallback.pool?.get({ scope: 'node', nodeId: 'bad', key: 'x' })).toMatchObject({
      value: 2,
      labels: { excluded: true },
    });
  });
  it('preserves later input restrictions when the first selector is missing', async () => {
    const { run, calls } = setup([
      step('fallback', {
        inputs: { absent: { scope: 'input', key: 'missing' }, x: source },
        errorStrategy: { mode: 'default_value', defaultOutputs: { x: 2 } },
      }),
      step('next', { inputs: { x: out('fallback') } }),
    ]);
    expect((await run()).run.status).toBe('resolved');
    expect(calls.map((c) => c.stepId)).toEqual(['next']);
    expect(calls[0]?.inputLabels.x).toMatchObject({ trust: 'untrusted', excluded: true, readScope: ['a', 'b'] });
  });
  it('resumes exactly once on another runner without replaying completed work', async () => {
    const { run, runner, catalogs, calls, events } = setup([
      step('first', { inputs: { x: source } }),
      step('wait', { inputs: { x: out('first') } }),
      step('last', { inputs: { x: out('wait') } }),
    ]);
    const a = await run();
    expect(a.run.status).toBe('waiting');
    const next = createGraphRunner({ ...catalogs, repository: runner.repository });
    next.subscribeEvents((e) => events.push(e));
    await expect(next.resumeWait('other', 'key-wait', 1, 'you')).rejects.toThrow();
    const first = next.resumeWait(orgId, 'key-wait', 42, 'you');
    await expect(runner.resumeWait(orgId, 'key-wait', 1, 'you')).rejects.toThrow();
    expect((await first).run.status).toBe('resolved');
    expect(calls.map((c) => c.stepId)).toEqual(['first', 'wait', 'last']);
    expect(calls.at(-1)?.inputs.x).toBe(42);
    expect(calls.at(-1)?.inputLabels.x?.excluded).toBe(true);
    expect(events.map((e) => e.type)).toEqual([
      'run_started',
      'node_started',
      'node_succeeded',
      'node_started',
      'node_waiting',
      'node_resumed',
      'node_succeeded',
      'node_started',
      'node_succeeded',
      'run_finished',
    ]);
    expect(JSON.stringify(events)).not.toContain('key-wait');
  });
  it('resumes parallel waits independently and supports pause, resume, abort', async () => {
    const { runner, run } = setup([
      step('wait1'),
      step('wait2'),
      { id: 'p', kind: 'parallel', branches: [['wait1'], ['wait2']] },
    ]);
    const a = await run();
    expect(a.waitTokens.sort()).toEqual(['key-wait1', 'key-wait2']);
    await runner.sendCommand(orgId, a.run.id, { type: 'pause' }, 'me');
    await expect(runner.resumeWait(orgId, 'key-wait1', 1, 'you')).rejects.toThrow();
    await runner.sendCommand(orgId, a.run.id, { type: 'resume' }, 'me');
    expect((await runner.resumeWait(orgId, 'key-wait1', 1, 'you')).run.status).toBe('waiting');
    await runner.sendCommand(orgId, a.run.id, { type: 'abort' }, 'me');
    await expect(runner.resumeWait(orgId, 'key-wait2', 1, 'you')).rejects.toThrow();
  });
  it('isolates dry runs, forwards mock labels and suppresses private output', async () => {
    const { runner, calls, request } = setup([step('one'), step('two')]);
    const result = await runner.debugSingleNode(
      orgId,
      {
        nodeId: 'one',
        mockVariables: { x: 'secret' },
        mockLabels: { x: { source: 'debug', trust: 'untrusted', excluded: true } },
        dryRun: true,
      },
      request.definition,
    );
    expect(result.tainted).toBe(true);
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ dryRun: true, replayMode: true });
    expect(await runner.repository.runs(orgId)).toEqual([]);
  });
  it('uses the saved loop cursor and never re-executes the successful prefix', async () => {
    const { runner, run, calls } = setup(
      [
        step('first', { inputs: { x: source } }),
        {
          kind: 'bounded_loop',
          id: 'loop',
          body: ['wait'],
          loopVariables: { x: out('first') },
          updates: { x: out('wait') },
          exitCondition: condition,
          maxIterations: 2,
        },
        step('wait', { inputs: { x: { scope: 'loop', key: 'x' } } }),
        step('end', { inputs: { x: out('loop') } }),
      ],
      {},
      { x: false },
    );
    expect((await run()).run.status).toBe('waiting');
    const result = await runner.resumeWait(orgId, 'key-wait', true, 'bob');
    expect(result.run.status).toBe('resolved');
    expect(calls.map((c) => c.stepId)).toEqual(['first', 'wait', 'end']);
    expect(calls.at(-1)?.inputLabels.x).toMatchObject({ trust: 'untrusted', excluded: true, readScope: ['a', 'b'] });
  });
  it('retries only transient failures and refuses excessive nested parallelism', async () => {
    const { execute, run } = setup([step('test', { retry: { maxRetries: 1 } })]);
    execute.mockRejectedValueOnce(Object.assign(new Error('private'), { code: 'ETIMEDOUT' }));
    expect((await run()).run.status).toBe('resolved');
    expect(execute).toHaveBeenCalledTimes(2);
    const excessive = setup(
      [
        step('a'),
        step('b'),
        step('c'),
        { kind: 'parallel', id: 'inner', branches: [['a'], ['b']] },
        { kind: 'parallel', id: 'outer', branches: [['inner'], ['c']] },
      ],
      { maxParallelBranches: 2 },
    );
    await expect(excessive.run()).rejects.toThrow();
  });
  it('cuts off a hanging operation at the deadline', async () => {
    const { run, execute } = setup([step('a')], { timeoutSec: 1 });
    execute.mockImplementationOnce(() => new Promise(() => {}));
    expect((await run()).run.status).toBe('failed');
  });
});
it('injects secrets only into step memory and never into journal outputs, summaries or events', async () => {
  const { catalogs, request, calls } = setup([step('read', { inputs: { x: { scope: 'env', key: 'secrets.KEY' } } })]);
  const runner = createGraphRunner({
    ...catalogs,
    resolveVariables: ({ teamId }) => {
      expect(teamId).toBe('t');
      return Promise.resolve({ resolved: { x: 'TOP_PRIVATE' }, usedSecrets: ['TOP_PRIVATE'] });
    },
  });
  const events: WorkflowGraphEvent[] = [];
  runner.subscribeEvents((e) => events.push(e));
  const result = await runner.run(request);
  expect(calls[0]?.inputs.x).toBe('TOP_PRIVATE');
  expect(calls[0]?.inputLabels.x).toMatchObject({ excluded: true, tags: { secret_material: 'true' } });
  const nodes = await runner.repository.nodes(orgId, result.run.id);
  expect(nodes[0]).toMatchObject({ tainted: true, inputsSummary: '[REDACTED]', outputsSummary: '[REDACTED]' });
  expect(JSON.stringify([result, events, nodes])).not.toContain('TOP_PRIVATE');
});
it('never interpolates runtime input or upstream outputs, even when marked confirmed', async () => {
  const x = '${{ secrets.API_KEY }}';
  const { catalogs, request, calls } = setup(
    [step('first', { inputs: { x: source } }), step('second', { inputs: { x: out('first') } })],
    {},
    { x },
  );
  const resolveVariables = vi.fn();
  const runner = createGraphRunner({ ...catalogs, resolveVariables });
  for (const trust of ['confirmed', 'untrusted'] as const) {
    await runner.run({ ...request, labels: { x: { source: 'external', trust } } });
  }
  expect(calls.map((c) => c.inputs.x)).toEqual([x, x, x, x]);
  expect(resolveVariables).not.toHaveBeenCalled();
});
it('masks secret-tainted state at every persisted checkpoint location', () => {
  const labels = { ...label, tags: { secret_material: 'true' } };
  const value = 'hidden-derived-output',
    answer = { labels, outputs: { x: value } };
  const state = {
    labels: { x: labels },
    inputs: { x: value },
    cursor: { pool: [['x', { value, labels }]], choices: [['x', answer]] },
    journal: { read: { done: answer } },
  };
  expect(JSON.stringify(checkpointState(state as never))).not.toContain(value);
  expect(state.inputs.x).toBe(value);
});
it('does not recover derived secret material when a workflow resumes', async () => {
  const { catalogs, execute, request, calls } = setup([
    step('read', { inputs: { x: { scope: 'env', key: 'secrets.KEY' } } }),
    step('wait', { inputs: { x: out('read') } }),
    step('last', { inputs: { x: out('read'), ready: out('wait') } }),
  ]);
  execute.mockResolvedValueOnce({ outputs: { x: 'derived-private-value' } });
  const runner = createGraphRunner({
    ...catalogs,
    resolveVariables: () => Promise.resolve({ resolved: { x: 'raw-secret' }, usedSecrets: ['raw-secret'] }),
  });
  expect((await runner.run(request)).run.status).toBe('waiting');
  expect(calls[0]?.inputLabels.x?.tags?.secret_material).toBe('true');
  expect((await runner.resumeWait(orgId, 'key-wait', true, 'member')).run.status).toBe('resolved');
  expect(calls.at(-1)?.inputs.x).toBe('[REDACTED]');
  expect(calls.at(-1)?.inputLabels.x?.tags?.secret_material).toBe('true');
});
