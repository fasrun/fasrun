import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { newId } from '@fasrun/contracts-core';
import { WorkflowDefinitionSchema } from '@fasrun/plugin-workflow-common';
import type { StepExecutionContext } from '@fasrun/plugin-workflow-node';
import { registerWorkflowRoutes } from './routes.js';
import { createWorkflowCatalogs } from '../starter/plugin.js';
import { createGraphRunner } from './graph-runner.js';
import { vault } from './sealed.js';
import { createMemoryWorkflowRepository } from '../infrastructure/repository.js';
import { createMemoryTriggerStore } from '../infrastructure/triggers.js';
import { ErrorCodes } from '@fasrun/contracts-core';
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
function setup(persistent = false) {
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
  const store = { ...createMemoryTriggerStore(), persistent };
  const automation = createAutomation(runner, { now, triggerStore: store });
  const app = Fastify();
  app.addHook('onRequest', (req, _reply, done) => {
    req.fasrunPrincipal = {
      principalId: actorId,
      orgId,
      ...(req.headers.authorization ? { scopes: ['automation.manage'] } : {}),
    };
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
    catalogs,
    store,
    now,
    tick: (ms = 1000) => {
      time += ms;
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
    const { app, save, execute, resolveVariables, store, runner } = setup();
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
    const send = (timestamp: number, key = secret, raw = body) =>
      app.inject({
        method: 'POST',
        url: '/webhooks/' + id,
        payload: raw,
        headers: {
          'content-type': 'application/json',
          'x-fasrun-webhook-timestamp': String(timestamp),
          'x-fasrun-webhook-signature':
            'sha256=' +
            createHmac('sha256', key)
              .update(timestamp + '.' + raw)
              .digest('hex'),
        },
      });
    expect((await send(now, 'bad')).statusCode).toBe(403);
    expect((await send(now - 301)).statusCode).toBe(403);
    expect((await send(now, secret, JSON.stringify({ nested: { 'bad.key': true } }))).statusCode).toBe(422);
    const route = vi.spyOn(store, 'route');
    const lookup = vi.spyOn(store, 'list');
    const accepted = await send(now);
    expect(accepted.statusCode, accepted.body).toBe(mode === 'async_ack' ? 202 : 200);
    expect(route).toHaveBeenCalledExactlyOnceWith(id);
    expect(lookup).toHaveBeenCalledExactlyOnceWith(orgId, id);
    expect(
      (await app.inject({ method: 'DELETE', url: '/triggers/' + id, headers: { authorization: 'limited' } }))
        .statusCode,
    ).toBe(403);
    expect((await send(now)).statusCode).toBe(403);
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0]?.[0]).toMatchObject({ inputs: { x }, inputLabels: { x: { trust: 'untrusted' } } });
    expect(resolveVariables).not.toHaveBeenCalled();
    await runner.repository.saveDefinition({ ...def, status: 'archived' });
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
  const retryEvent = { eventId: '1', topic: 'work.done', payload: { teamId, status: 'ok', x } };
  vi.spyOn(runner.repository, 'create').mockRejectedValueOnce(Error('rollback'));
  await expect(automation.dispatch(orgId, retryEvent)).rejects.toThrow();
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

it('protects managed human forms, forbids stale approvers and compensates issuance failures', async () => {
  const { catalogs, app, now, onHumanWaitIssued } = setup();
  const issued = vi.fn<(run: unknown, w: { id: string }) => Promise<void>>().mockResolvedValue(undefined);
  const runner = createGraphRunner({
    ...catalogs,
    now,
    onHumanWaitIssued: issued,
    authorizeApproval: (_run, id) => Promise.resolve(id === 'other'),
  });
  const launch = () =>
    runner.run({
      orgId,
      actorId,
      definition: definition([{ ...step, inputs: {}, catalogKey: 'human', waitKind: 'human' }]),
    });
  const { run } = await launch();
  const id = issued.mock.calls[0]![1].id;
  const submit = (data: unknown, actor = 'other') => runner.prepareHumanApproval(orgId, id, run.id, data, actor);
  await expect(submit({}, actorId)).rejects.toMatchObject({ platformCode: ErrorCodes.FORBIDDEN });
  await expect(runner.resumeWait(orgId, 'human', {}, actorId)).rejects.toMatchObject({
    platformCode: ErrorCodes.FORBIDDEN,
  });
  for (const data of [
    null,
    1,
    [],
    { nested: {} },
    { x: 'x'.repeat(4001) },
    Object.fromEntries(Array.from({ length: 17 }, (_, n) => [n, true])),
  ])
    await expect(submit(data)).rejects.toMatchObject({ platformCode: ErrorCodes.VALIDATION_FAILED });
  const claim = await submit({ ok: true });
  const afterCommit = await claim(runner.repository);
  expect((await runner.repository.run(orgId, run.id))?.status).toBe('running');
  expect((await afterCommit()).run.status).toBe('resolved');
  onHumanWaitIssued.mockRejectedValueOnce(Error('todo unavailable'));
  const second = createGraphRunner({ ...catalogs, now, onHumanWaitIssued });
  const result = await second.run({
    orgId,
    actorId,
    definition: definition([{ ...step, inputs: {}, catalogKey: 'human', waitKind: 'human' }]),
  });
  expect(result.run.status).toBe('failed');
  expect(result.waitTokens).toEqual([]);
  expect((await second.repository.run(orgId, result.run.id))?.status).toBe('failed');
  await app.close();
});
it('expires overdue waits, skips revoked timers and continues after a restart within the grace period', async () => {
  const { catalogs, app, now, tick } = setup();
  let blocked = false;
  const warnWorkflow = vi.fn();
  let seq = 0;
  catalogs.stepCatalog.registerStep({
    key: 'clock',
    version: '1.0.0',
    kind: 'system',
    execute: () =>
      Promise.resolve({ status: 'waiting', outputs: {}, wait: { kind: 'timer', waitToken: 'slot' + seq++ } }),
    resume: () => Promise.resolve({ outputs: {} }),
  });
  const runner = createGraphRunner({
    ...catalogs,
    now,
    warnWorkflow,
    authorizeActor: (_org, _team, actor) => Promise.resolve(!blocked || actor !== 'revoked'),
  });
  const start = (actor: string, props: object = { delaySec: 1 }) =>
    runner.run({
      orgId,
      actorId: actor,
      definition: definition([{ ...step, inputs: {}, catalogKey: 'clock', waitKind: 'timer', ...props }]),
    });
  for (const offset of [-301000, 31 * 86400000])
    expect((await start('bad', { resumeAt: new Date(now() + offset).toISOString() })).run.status).toBe('failed');
  const expired = await start('old');
  tick(3602000);
  const revoked = await start('revoked');
  const ok = await start('ok');
  blocked = true;
  tick(120000);
  expect(await runner.wakeDueTimers(orgId)).toBe(1);
  for (const job of [expired, revoked]) expect((await runner.repository.run(orgId, job.run.id))?.status).toBe('failed');
  expect((await runner.repository.run(orgId, ok.run.id))?.status).toBe('resolved');
  expect(warnWorkflow).toHaveBeenCalledTimes(2);
  expect(await runner.wakeDueTimers(orgId)).toBe(0);
  await app.close();
});
it('pins kid across rotations and refuses persistent webhook creation without a stable key', async () => {
  const keys = new Map([
    ['old', Buffer.alloc(32, 1)],
    ['new', Buffer.alloc(32, 2)],
  ]);
  const v = (activeKeyId: string) => vault({ activeKeyId, keys }, orgId, 'webhook');
  const old = v('old').seal('payload');
  expect(old.kid).toBe('old');
  expect(v('new').open(old)).toBe('payload');
  expect(v('new').seal('x').kid).toBe('new');
  const { app, save } = setup(true);
  const def = await save(definition([step]));
  const created = await app.inject({
    method: 'POST',
    url: '/triggers',
    payload: { definitionId: def.id, teamId, kind: 'webhook', config: { mode: 'async_ack' } },
  });
  expect(created.statusCode).toBe(503);
  await app.close();
});

it('limits failed public requests per IP before storage and resets the bucket', async () => {
  const { app, tick, store } = setup();
  const route = vi.spyOn(store, 'route');
  const send = () => app.inject({ method: 'POST', url: '/webhooks/' + newId('wft'), payload: {} });
  for (let n = 0; n < 60; n++) expect((await send()).statusCode).toBe(403);
  expect((await send()).statusCode).toBe(429);
  tick(60000);
  expect((await send()).statusCode).toBe(403);
  expect(route).not.toHaveBeenCalled();
  await app.close();
});
it('signals receipt capacity instead of silently dropping new events', async () => {
  const { runner, store, save, now, app } = setup();
  const def = await save(definition([step]));
  const id = newId('wft');
  await store.insert({
    orgId,
    trigger: { id, definitionId: def.id, teamId, kind: 'event', config: { topic: 'work.done' }, enabled: true },
    createdBy: actorId,
    version: 1,
    webhookSecretEnvelope: null,
    receipts: Object.fromEntries(Array.from({ length: 16384 }, (_, n) => [String(n), now() + 5000])),
    lastTriggeredAt: null,
  });
  const warnWorkflow = vi.fn();
  const bus = createAutomation(runner, { triggerStore: store, warnWorkflow, now });
  await expect(bus.dispatch(orgId, { eventId: 'new', topic: 'work.done', payload: { teamId } })).rejects.toThrow();
  expect(warnWorkflow).toHaveBeenCalledWith('receipt_limit', id);
  expect(await runner.repository.runs(orgId)).toEqual([]);
  await app.close();
});

it.each(['timer', 'human'])('returns 503 rather than sealing %s under a volatile PG key', async (kind) => {
  const { catalogs, app } = setup();
  const repository = { ...createMemoryWorkflowRepository(), persistent: true };
  const server = Fastify();
  server.addHook('onRequest', (req, _res, next) => {
    req.fasrunPrincipal = { principalId: actorId, orgId };
    next();
  });
  registerWorkflowRoutes(server, catalogs, {
    repository,
    canAccess: () => Promise.resolve(true),
    audit: { record: vi.fn() },
  });
  const d = definition([
    { ...step, inputs: {}, catalogKey: kind, waitKind: kind, ...(kind === 'timer' ? { delaySec: 2 } : {}) },
  ]);
  await repository.saveDefinition({ ...d, published: d, createdBy: actorId, orgId, revision: 0 });
  const res = await server.inject({ url: '/runs', method: 'POST', payload: { definitionId: d.id } });
  expect(res.statusCode, res.body).toBe(503);
  expect((await repository.runs(orgId))[0]?.status).toBe('failed');
  await app.close();
  await server.close();
});

it('keeps pending approvals and due timers recoverable across a restart without the master key', async () => {
  const { app, catalogs, now, tick } = setup();
  const repository = { ...createMemoryWorkflowRepository(), persistent: true };
  const fail = vi.spyOn(repository, 'fail');
  const take = vi.spyOn(repository, 'takeDue');
  const issued = vi.fn<(run: unknown, wait: { id: string }) => Promise<void>>().mockResolvedValue(undefined);
  const options = {
    ...catalogs,
    repository,
    now,
    onHumanWaitIssued: issued,
    authorizeApproval: () => Promise.resolve(true),
  };
  const masterKey = 'stable-test-key';
  const runner = createGraphRunner({ ...options, masterKey });
  const start = (kind: 'human' | 'timer') =>
    runner.run({
      orgId,
      actorId,
      definition: definition([
        { ...step, inputs: {}, catalogKey: kind, waitKind: kind, ...(kind === 'timer' ? { delaySec: 1 } : {}) },
      ]),
    });
  const human = await start('human');
  const timer = await start('timer');
  const waitId = issued.mock.calls[0]![1].id;
  const noKey = createGraphRunner(options);
  tick(2000);
  await expect(noKey.prepareHumanApproval(orgId, waitId, human.run.id, {}, 'other')).rejects.toMatchObject({
    platformCode: ErrorCodes.UPSTREAM_UNAVAILABLE,
  });
  expect(await noKey.wakeDueTimers(orgId)).toBe(0);
  expect(take).not.toHaveBeenCalled();
  expect(fail).not.toHaveBeenCalled();
  for (const { run } of [human, timer]) expect((await repository.run(orgId, run.id))?.status).toBe('waiting');
  const restored = createGraphRunner({ ...options, masterKey });
  const claim = await restored.prepareHumanApproval(orgId, waitId, human.run.id, {}, 'other');
  const resume = await claim(repository);
  expect((await resume()).run.status).toBe('resolved');
  expect(await restored.wakeDueTimers(orgId)).toBe(1);
  expect((await repository.run(orgId, timer.run.id))?.status).toBe('resolved');
  await app.close();
});
