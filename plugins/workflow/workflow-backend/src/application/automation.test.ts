import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { newId } from '@fasrun/contracts-core';
import { WorkflowDefinitionSchema } from '@fasrun/plugin-workflow-common';
import type { StepExecutionContext } from '@fasrun/plugin-workflow-node';
import { registerWorkflowRoutes } from './routes.js';
import { createWorkflowCatalogs } from '../starter/plugin.js';
import { createGraphRunner } from './graph-runner.js';
import { createAutomation } from './triggers.js';

const orgId = newId('org'),
  actorId = 'member',
  teamId = 't';
const step = {
  id: 'echo',
  kind: 'step',
  catalogKey: 'echo',
  catalogVersion: '1.0.0',
  inputs: { x: { scope: 'input', key: 'x' } },
};
function definition(nodes: unknown[], team = teamId) {
  return WorkflowDefinitionSchema.parse({
    id: newId('wfd'),
    name: 'test',
    version: 1,
    status: 'published',
    teamId: team,
    graph: { nodes },
  });
}
function setup() {
  let time = Date.now();
  const now = () => time;
  const catalogs = createWorkflowCatalogs();
  const execute = vi.fn((ctx: StepExecutionContext) => Promise.resolve({ outputs: ctx.inputs }));
  const resolveVariables = vi.fn(() => Promise.resolve({ resolved: {}, usedSecrets: [] }));
  const onHumanWaitIssued = vi.fn(async () => {});
  catalogs.stepCatalog.registerStep({
    key: 'echo',
    version: '1.0.0',
    kind: 'system',
    execute,
    requiredPermissions: ['work.view'],
  });
  for (const kind of ['timer', 'human'] as const)
    catalogs.stepCatalog.registerStep({
      key: kind,
      version: '1.0.0',
      kind: 'system',
      execute: () => Promise.resolve({ outputs: {}, status: 'waiting' as const, wait: { kind, waitToken: kind } }),
      resume: (ctx) => Promise.resolve({ outputs: { x: ctx.resumePayload } }),
    });
  const runner = createGraphRunner({ ...catalogs, now, onHumanWaitIssued, resolveVariables });
  const save = (published: ReturnType<typeof definition>) =>
    runner.repository.saveDefinition({ ...published, published, createdBy: actorId, orgId, revision: 0 });
  const automation = createAutomation(runner, { now });
  const app = Fastify();
  app.addHook('onRequest', (req, _reply, done) => {
    req.fasrunPrincipal = { principalId: actorId, orgId };
    done();
  });
  registerWorkflowRoutes(app, catalogs, {
    audit: { record: vi.fn() },
    automation,
    canAccess: () => Promise.resolve(true),
  });
  return {
    app,
    runner,
    save,
    execute,
    resolveVariables,
    onHumanWaitIssued,
    automation,
    tick: () => {
      time += 1000;
    },
  };
}
const x = '${{ secrets.API_KEY }}';
it('pins child graphs, denies scope escalation, limits depth and propagates labels', async () => {
  const { runner, execute, save, resolveVariables } = setup();
  const child = await save(definition([step]));
  const parent = (definitionId: string) =>
    definition([
      { id: 'child', kind: 'sub_workflow', definitionId, inputs: step.inputs, next: 'last' },
      { ...step, id: 'last', inputs: { x: { scope: 'node', nodeId: 'child', key: 'x' } } },
    ]);
  const req = { orgId, actorId, definition: parent(child.id), inputs: { x } };
  await expect(runner.run({ ...req, authorize: () => Promise.resolve(false) })).rejects.toThrow();
  const result = await runner.run({ ...req, authorize: () => Promise.resolve(true) });
  expect(result.run.status).toBe('resolved');
  expect(execute.mock.calls.at(-1)?.[0]).toMatchObject({ inputs: { x }, inputLabels: { x: { trust: 'untrusted' } } });
  expect(resolveVariables).not.toHaveBeenCalled();
  const other = await save(definition([step], 'other'));
  await expect(runner.run({ ...req, definition: parent(other.id) })).rejects.toThrow();
  let d = child;
  for (let i = 0; i < 3; i++) d = await save(parent(d.id));
  await expect(
    runner.run({ ...req, definition: parent(d.id), authorize: () => Promise.resolve(true) }),
  ).rejects.toThrow();
  const cycle = parent(child.id);
  Object.assign(cycle.graph.nodes[0]!, { definitionId: cycle.id });
  await save(cycle);
  await expect(runner.run({ ...req, definition: cycle })).rejects.toThrow();
});
it('validates approvals before consuming the wait and wakes timers exactly once', async () => {
  const { runner, app, tick, onHumanWaitIssued, execute } = setup();
  const run = (kind: string, props: object) =>
    runner.run({
      orgId,
      actorId,
      definition: definition([
        { ...step, inputs: {}, id: 'wait', catalogKey: kind, waitKind: kind, ...props },
        { ...step, inputs: { x: { scope: 'node', nodeId: 'wait', key: 'x' } } },
      ]),
    });
  const timer = await run('timer', { delaySec: 1 });
  expect(timer.run.status).toBe('waiting');
  expect(await runner.wakeDueTimers(orgId)).toBe(0);
  tick();
  expect((await Promise.all([runner.wakeDueTimers(orgId), runner.wakeDueTimers(orgId)])).sort()).toEqual([0, 1]);
  await run('human', { approvalFormSchema: [{ key: 'comment', type: 'string', label: '原因', required: true }] });
  expect(onHumanWaitIssued).toHaveBeenCalledOnce();
  for (const payload of [{}, { comment: 1 }, { comment: 'a', bad: 1 }])
    expect((await app.inject({ method: 'POST', url: '/waits/human/resume', payload: { payload } })).statusCode).toBe(
      422,
    );
  expect(
    (await app.inject({ method: 'POST', url: '/waits/human/resume', payload: { payload: { comment: x } } })).statusCode,
  ).toBe(200);
  expect(execute.mock.calls.at(-1)?.[0].inputLabels.x?.trust).toBe('untrusted');
  await app.close();
});
it.each(['async_ack', 'sync_wait'])(
  'authenticates raw webhook bytes, isolates values and rejects replays %s',
  async (mode) => {
    const { app, save, execute, resolveVariables } = setup();
    const def = await save(definition([step]));
    const created = await app.inject({
      method: 'POST',
      url: '/triggers',
      payload: { teamId, definitionId: def.id, kind: 'webhook', config: { mode } },
    });
    expect(created.statusCode, created.body).toBe(201);
    const { id, secret } = created.json<{ id: string; secret: string }>();
    expect((await app.inject('/triggers')).body).not.toContain(secret);
    const now = Math.floor(Date.now() / 1000),
      body = JSON.stringify({ x }, null, 2);
    const send = (timestamp: number, key = secret) =>
      app.inject({
        method: 'POST',
        url: '/webhooks/' + id,
        payload: body,
        headers: {
          'content-type': 'application/json',
          'x-fasrun-webhook-timestamp': String(timestamp),
          'x-fasrun-webhook-signature':
            'sha256=' +
            createHmac('sha256', key)
              .update(timestamp + '.' + body)
              .digest('hex'),
        },
      });
    expect((await send(now, 'bad')).statusCode).toBe(403);
    expect((await send(now - 301)).statusCode).toBe(403);
    const accepted = await send(now);
    expect(accepted.statusCode, accepted.body).toBe(mode === 'async_ack' ? 202 : 200);
    expect((await send(now)).statusCode).toBe(403);
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0]?.[0]).toMatchObject({ inputs: { x }, inputLabels: { x: { trust: 'untrusted' } } });
    expect(resolveVariables).not.toHaveBeenCalled();
    expect(
      (await app.inject({ method: 'PATCH', url: '/triggers/' + id, payload: { enabled: false } })).statusCode,
    ).toBe(200);
    expect((await send(now + 1)).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: '/triggers/' + id })).statusCode).toBe(200);
    await app.close();
  },
);
it('limits event filters to allowed fields, isolates teams and deduplicates events and cron slots', async () => {
  const { save, runner, automation, app } = setup();
  const definitionId = (await save(definition([step]))).id;
  const create = (kind: string, config: object) =>
    app.inject({ method: 'POST', url: '/triggers', payload: { definitionId, teamId, kind, config } });
  for (const field of ['unknown', 'status'])
    expect(
      (await create('event', { topic: 'work.done', filterAst: { field, op: 'eq', value: 'ok' } })).statusCode,
    ).toBe(field === 'status' ? 201 : 422);
  await create('cron', { cronExpr: '* * * * *', timezone: 'UTC' });
  for (const [team, status] of [
    ['bad', 'ok'],
    ['t', 'bad'],
    ['t', 'ok'],
    ['t', 'ok'],
  ])
    await automation.dispatch(orgId, { eventId: '1', topic: 'work.done', payload: { teamId: team, status, x } });
  await automation.dispatch(orgId);
  await automation.dispatch(orgId);
  expect((await runner.repository.runs(orgId)).map((r) => r.triggerKind)).toEqual(['event', 'cron']);
  await app.close();
});
