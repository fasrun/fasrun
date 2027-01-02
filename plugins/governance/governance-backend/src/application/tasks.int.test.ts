import { fileURLToPath } from 'node:url';
import { createDatabaseService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { createTestDatabase } from '@fasrun/test-utils';
import Fastify from 'fastify';
import pg from 'pg';
import { expect, inject, it, vi } from 'vitest';
import { AsyncTaskTracker, registerAsyncTasks, snapshotStore, taskStore } from './tasks.js';
import { exportBundle, registerConfigBundles, type ConfigBundleTarget } from './config-bundles.js';

it('isolates owners, fences cancelled tasks and rolls back a bounded tenant snapshot through dual approval', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  const app = Fastify();
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../../..', import.meta.url))),
    });
    const scope = createDatabaseService(pool, 'governance');
    const tasks = taskStore(scope),
      tracker = new AsyncTaskTracker(tasks),
      snapshots = snapshotStore(scope);
    const orgId = newId('org'),
      other = newId('org'),
      me = newId('mem'),
      admin = newId('mem');
    const record = vi.fn(),
      actor = { actorId: admin, orgId };
    let tenant = orgId,
      member = me;
    app.addHook('preHandler', (req, _reply, next) => {
      req.fasrunPrincipal = { orgId: tenant, principalId: member, kind: 'member' };
      next();
    });
    registerAsyncTasks(app, tasks, { record }, (p) => Promise.resolve(p.principalId === admin ? 'admin' : 'owner'));
    const save = vi.fn(),
      propose = vi.fn();
    const layout = { team: 'Dev', layout: [{ id: 'work', wide: true }] };
    const rule = {
      name: '基线',
      category: 'content_exclusion' as const,
      rulePayload: { maxAutonomyLevel: 'L2' as const, excludedPaths: [] },
    };
    const target: ConfigBundleTarget = {
      teams: ['Dev'],
      sections: { teamDashboardLayouts: [layout], securityPolicyTemplates: [rule] },
      pending: [],
      propose,
      envTemplates: save,
      teamDashboardLayouts: save,
      proactiveRules: save,
      publishedWorkflows: save,
    };
    registerConfigBundles(app, {
      audit: { record },
      tracker,
      snapshots,
      allowed: () => Promise.resolve(member === admin),
      target: () => Promise.resolve(target),
      lock: async (_, fn) => fn(target, snapshots),
    });
    const base = '/api/governance/v1/';
    const list = async () => (await app.inject(base + 'async-tasks')).json<{ items: { id: string }[] }>().items;
    const post = (path: string, payload = {}) => app.inject({ url: base + path, method: 'POST', payload });
    const id = newId('atk');
    await tasks.start(actor, id, 'audit_export');
    await tasks.start({ ...actor, orgId: other }, newId('atk'), 'audit_export');
    await expect(
      tracker.track({ orgId, actorId: me }, 'audit_export', () => Promise.reject(Error('secret-payload'))),
    ).rejects.toThrow();
    expect(await list()).toMatchObject([{ status: 'failed', errorCode: 'task_failed' }]);
    expect(JSON.stringify(await list())).not.toContain('secret-payload');
    expect((await post('async-tasks/' + id + '/cancel')).statusCode).toBe(409);
    expect((await app.inject(base + 'config-bundles/snapshots')).statusCode).toBe(403);
    member = admin;
    expect(await list()).toHaveLength(2);
    expect((await post('async-tasks/invalid/cancel')).statusCode).toBe(422);
    expect((await post('async-tasks/' + id + '/cancel')).statusCode).toBe(200);
    expect(await tasks.update(orgId, id, 'succeeded')).toBe(false);
    tenant = PLATFORM_ORG_ID;
    expect((await app.inject(base + 'async-tasks')).statusCode).toBe(403);
    tenant = orgId;
    const changed = { ...layout, layout: [{ id: 'work', wide: false }] };
    const bundle = exportBundle(orgId, {
      teamDashboardLayouts: [changed],
      securityPolicyTemplates: [{ ...rule, rulePayload: { ...rule.rulePayload, maxAutonomyLevel: 'L1' } }],
    });
    const preview = await post('config-bundles/import-preview', {
      ...bundle,
      strategy: { teamDashboardLayouts: 'only_add', securityPolicyTemplates: 'skip' },
    });
    expect(preview.json()).toMatchObject({ updated: [], requiresDualApproval: [] });
    expect(preview.json<{ skipped: string[] }>().skipped).toHaveLength(2);
    expect(await snapshots.list(orgId)).toHaveLength(0);
    expect(
      (await post('config-bundles/apply', { ...bundle, strategy: { teamDashboardLayouts: 'overwrite' } })).statusCode,
    ).toBe(200);
    expect(save).toHaveBeenCalledWith(changed);
    expect(propose).toHaveBeenCalledOnce();
    const [row] = await snapshots.list(orgId);
    expect(await snapshots.get(other, row!.id)).toBeNull();
    expect(
      (
        await post('config-bundles/apply', {
          ...bundle,
          strategy: { teamDashboardLayouts: 'only_add', securityPolicyTemplates: 'skip' },
        })
      ).statusCode,
    ).toBe(200);
    expect(await snapshots.list(orgId)).toHaveLength(1);
    target.sections = bundle.sections;
    expect((await post('config-bundles/snapshots/' + row!.id + '/rollback')).statusCode).toBe(200);
    expect(propose).toHaveBeenLastCalledWith(rule);
    expect(save).toHaveBeenLastCalledWith(layout);
    expect(await list()).toContainEqual(
      expect.objectContaining({ kind: 'config_bundle_rollback', status: 'succeeded', progress: 100 }),
    );
    const broken = new AsyncTaskTracker({ ...tasks, update: () => Promise.reject(Error('tracking failed')) });
    await expect(broken.track(actor, 'audit_export', () => Promise.reject(Error('original error')))).rejects.toThrow(
      'original error',
    );
    for (let i = 0; i < 20; i++)
      await snapshots.save(actor, '基线', bundle, { added: [], skipped: [], updated: [], requiresDualApproval: [] });
    expect(await snapshots.get(orgId, row!.id)).toBeNull();
    expect(await snapshots.list(orgId)).toHaveLength(20);
  } finally {
    await app.close();
    await pool.end();
    await db.drop();
  }
});
