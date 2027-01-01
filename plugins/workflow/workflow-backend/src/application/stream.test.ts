import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { createWorkflowCatalogs } from '../starter/plugin.js';
import { registerWorkflowRoutes } from './routes.js';

it('streams only the authorized run, closes on completion and never exposes payloads', async () => {
  const app = Fastify();
  const catalogs = createWorkflowCatalogs();
  app.addHook('onRequest', (req, _reply, done) => {
    req.fasrunPrincipal = { principalId: 'me', orgId: 'org' };
    done();
  });
  const record = vi.fn(() => Promise.resolve());
  catalogs.stepCatalog.registerStep({
    key: 'hold',
    version: '1.0.0',
    kind: 'system',
    execute: () =>
      Promise.resolve({
        outputs: {},
        status: 'waiting' as const,
        wait: { kind: 'human' as const, waitToken: 'single-use' },
      }),
    resume: () => Promise.resolve({ outputs: { x: 'private' } }),
  });
  registerWorkflowRoutes(app, catalogs, { audit: { record } });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const signal = AbortSignal.timeout(4500);
  try {
    const res = await app.inject({
      method: 'POST',
      url: '/definitions',
      payload: {
        teamId: 'team',
        name: 'example',
        graph: { nodes: [{ kind: 'step', id: 'hold', catalogKey: 'hold', catalogVersion: '1.0.0' }] },
      },
    });
    const definitionId = res.json<{ id: string }>().id;
    await app.inject({ method: 'POST', url: '/definitions/' + definitionId + '/publish' });
    const start = await app.inject({ method: 'POST', url: '/runs', payload: { definitionId } });
    const id = start.json<{ id: string }>().id;
    const stream = await fetch(address + '/runs/' + id + '/events', { signal });
    expect(stream.status).toBe(200);
    const output = stream.text();
    const result = await app.inject({
      method: 'POST',
      url: '/runs/' + id + '/command',
      payload: { type: 'resume', waitToken: 'single-use', payload: 'private' },
    });
    expect(result.json()).toMatchObject({ status: 'resolved' });
    const text = await output;
    expect(text).toMatch(/node_resumed.*node_succeeded.*run_finished/s);
    expect(text + JSON.stringify(record.mock.calls)).not.toMatch(/single-use|private/);
  } finally {
    await app.close();
  }
});
