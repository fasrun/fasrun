import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPostgresTriggerStore } from './triggers.js';
import { fileURLToPath } from 'node:url';
import { createDatabaseService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import Fastify from 'fastify';
import { it, expect, inject, vi } from 'vitest';
import { createWorkflowCatalogs } from '../starter/plugin.js';
import { registerWorkflowRoutes } from '../application/routes.js';
import { createPostgresWorkflowRepository } from './postgres.js';

it('persists isolated snapshots, enforces RLS and atomically resumes a graph after restart', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const org = newId('org'),
    foreign = newId('org');
  const record = vi.fn(async () => {}),
    execute = vi.fn(() => Promise.resolve({ outputs: { private: 'secret-value' } }));
  const auth = { principalId: 'actor', orgId: org };
  const catalogs = createWorkflowCatalogs();
  catalogs.stepCatalog.registerStep({ key: 'secret', version: '1.0.0', kind: 'system', execute });
  catalogs.stepCatalog.registerStep({
    key: 'hold',
    version: '1.0.0',
    kind: 'system',
    execute: () =>
      Promise.resolve({
        outputs: {},
        status: 'waiting' as const,
        wait: { kind: 'human' as const, waitToken: 'private-token' },
      }),
    resume: () => Promise.resolve({ outputs: {} }),
  });
  function host() {
    const app = Fastify();
    app.addHook('onRequest', (req, _reply, done) => {
      req.fasrunPrincipal = { ...auth, orgId: String(req.headers.org ?? org) };
      done();
    });
    registerWorkflowRoutes(app, catalogs, {
      audit: { record },
      masterKey: 'test-key',
      repository: createPostgresWorkflowRepository(createDatabaseService(pool, 'workflow')),
    });
    return app;
  }
  const a = host(),
    b = host();
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../../..', import.meta.url)), ['workflow']),
    });
    const step = (id: string, catalogKey = 'secret') => ({ id, catalogKey, catalogVersion: '1.0.0', kind: 'step' });
    const graph = {
      nodes: [
        step('first'),
        { ...step('wait', 'hold'), dependsOn: ['first'] },
        { ...step('last'), dependsOn: ['wait'] },
      ],
    };
    const create = await a.inject({
      method: 'POST',
      url: '/definitions',
      payload: { teamId: 'team', name: 'flow', graph },
    });
    expect(create.statusCode, create.body).toBe(201);
    const id = String(create.json<{ id: string }>().id);
    const base = '/definitions/' + id,
      payload = { definitionId: id };
    const preview = await a.inject({
      method: 'POST',
      url: base + '/debug-node',
      payload: { dryRun: true, nodeId: 'first', mockVariables: { x: 'sensitive' } },
    });
    expect(preview.json()).toMatchObject({ dryRun: true, status: 'failed' });
    expect(execute).not.toHaveBeenCalled();
    expect((await a.inject({ method: 'POST', url: '/runs', payload })).statusCode).toBe(422);
    expect((await a.inject({ method: 'POST', url: base + '/publish' })).statusCode).toBe(200);
    expect(
      (await a.inject({ method: 'PATCH', url: base, payload: { graph: { nodes: [step('draft', 'unknown')] } } }))
        .statusCode,
    ).toBe(200);
    expect((await a.inject({ method: 'POST', url: base + '/publish' })).statusCode).toBe(422);
    const start = await a.inject({ method: 'POST', url: '/runs', payload });
    expect(start.json()).toMatchObject({ status: 'waiting', definitionVersion: 1 });
    const run = '/runs/' + String(start.json<{ id: string }>().id),
      url = '/waits/private-token/resume';
    expect((await b.inject({ url: run, headers: { org: foreign } })).statusCode).toBe(404);
    expect((await b.inject({ method: 'POST', url, headers: { org: foreign } })).statusCode).toBe(404);
    expect((await b.inject({ method: 'POST', url, headers: { 'x-fasrun-team-id': 'other' } })).statusCode).toBe(404);
    const raw = await pool.query('select * from workflow.workflow_definition');
    expect(raw.rowCount).toBe(0);
    const responses = await Promise.all(
      [a, b].map((app) => app.inject({ method: 'POST', url, payload: { payload: 'secret-value' } })),
    );
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(execute).toHaveBeenCalledTimes(2);
    const detail = await b.inject({ url: run });
    expect(detail.json<{ status: string }>().status).toBe('resolved');
    expect(detail.json<{ nodes: { status: string }[] }>().nodes.map((n) => n.status)).toEqual([
      'resolved',
      'waiting',
      'resolved',
      'resolved',
    ]);
    const stream = await b.inject({ url: run + '/events' });
    expect(stream.headers['content-type']).toContain('text/event-stream');
    expect(stream.body).toContain('run_finished');
    expect(JSON.stringify([detail.body, stream.body, record.mock.calls])).not.toMatch(/secret-value|private-token/);
    expect(record).toHaveBeenCalledTimes(2);
  } finally {
    await a.close();
    await b.close();
    await pool.end();
    await db.drop();
  }
});

it('upgrades existing webhooks without rewriting checksums or granting unscoped trigger access', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const org = newId('org'),
    foreign = newId('org'),
    def = newId('wfd'),
    id = newId('wft');
  const dir = fileURLToPath(new URL('../../migrations/', import.meta.url));
  const migrations = [
    '0000_create_workflow_tables.sql',
    '0001_workflow_experiment_ledger.sql',
    '0002_workflow_triggers_and_waits.sql',
  ].map((filename) => ({ filename, sql: readFileSync(join(dir, filename), 'utf8') }));
  try {
    await runMigrations({ connectionString: db.ownerUrl, plugins: [{ schema: 'workflow', migrations }] });
    const conn = await pool.connect();
    try {
      await conn.query('BEGIN');
      await conn.query("SELECT set_config('fasrun.org_id',$1,true)", [org]);
      await conn.query(
        "INSERT INTO workflow.workflow_definition (id,org_id,team_id,name,status,published_version,draft_graph,limits,created_by) VALUES ($1,$2,'team','legacy','published',1,'{}','{}','owner')",
        [def, org],
      );
      await conn.query(
        "INSERT INTO workflow.workflow_trigger (id,org_id,team_id,definition_id,kind,config_json,created_by) VALUES ($1,$2,'team',$3,'webhook',$4,'owner')",
        [id, org, def, { mode: 'async_ack' }],
      );
      await conn.query('COMMIT');
    } finally {
      conn.release();
    }
    await runMigrations({ connectionString: db.ownerUrl, plugins: [{ schema: 'workflow', migrationsDir: dir }] });
    const store = createPostgresTriggerStore(createDatabaseService(pool, 'workflow'));
    expect(await store.route(id)).toBe(org);
    expect((await pool.query('SELECT * FROM workflow.webhook_route')).rows).toEqual([]);
    expect(await store.list(foreign, id)).toEqual([]);
    expect(await store.list(org, id)).toHaveLength(1);
    await store.change(org, id, 1, () => null);
    expect(await store.route(id)).toBeUndefined();
  } finally {
    await pool.end();
    await db.drop();
  }
});
