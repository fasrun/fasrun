import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { registerConfigBundles, exportBundle, type ConfigBundleTarget } from './config-bundles.js';

it('exports only portable fields, previews without mutation and sends ceilings to dual review in the destination tenant', async () => {
  const app = Fastify();
  let orgId = 'org_target';
  app.addHook('preHandler', (request, _reply, next) => {
    request.fasrunPrincipal = { orgId, kind: 'member', principalId: 'admin' };
    next();
  });
  const propose = vi.fn(),
    save = vi.fn(),
    record = vi.fn();
  const target: ConfigBundleTarget = {
    teams: ['Dev'],
    sections: {},
    pending: [],
    propose,
    envTemplates: save,
    publishedWorkflows: save,
    teamDashboardLayouts: save,
    proactiveRules: save,
  };
  registerConfigBundles(app, {
    snapshots: { list: vi.fn() },
    allowed: () => Promise.resolve(true),
    target: () => Promise.resolve(target),
    audit: { record },
    lock: async (actor, run) => {
      expect(actor.orgId).toBe('org_target');
      return run(target, { save: vi.fn(), get: vi.fn() });
    },
  });
  const post = (path: string, payload: object) =>
    app.inject({ method: 'POST', url: '/api/governance/v1/config-bundles/' + path, payload });
  const rule = {
    category: 'content_exclusion' as const,
    name: '基线',
    rulePayload: { maxAutonomyLevel: 'L2' as const, excludedPaths: [] },
  };
  const layout = { team: 'Dev', layout: [{ id: 'work', wide: true }] };
  const source = {
    securityPolicyTemplates: [rule],
    teamDashboardLayouts: [{ ...layout, accessToken: 'never-print', email: 'root@example.net' }],
  };
  const bundle = exportBundle('org_source', source);
  expect(JSON.stringify(bundle)).not.toMatch(/never-print|root@example/);
  expect(bundle.sections.teamDashboardLayouts).toEqual([layout]);
  const diff = await post('import-preview', bundle);
  expect(diff.json()).toMatchObject({
    added: ['teamDashboardLayouts / Dev'],
    requiresDualApproval: ['securityPolicyTemplates / content_exclusion / 自主等级上限'],
  });
  expect(save).not.toHaveBeenCalled();
  expect(propose).not.toHaveBeenCalled();
  expect((await post('apply', { ...bundle, sections: { ...bundle.sections, businessData: [] } })).statusCode).toBe(422);
  expect((await post('apply', bundle)).statusCode).toBe(200);
  expect(save).toHaveBeenCalledExactlyOnceWith(layout);
  expect(propose).toHaveBeenCalledExactlyOnceWith(rule);
  target.pending.push(rule);
  target.sections.teamDashboardLayouts = [layout];
  expect((await post('apply', bundle)).json<{ skipped: string[] }>().skipped).toHaveLength(2);
  expect(save).toHaveBeenCalledTimes(1);
  expect(propose).toHaveBeenCalledTimes(1);
  expect((await post('export', {})).statusCode).toBe(200);
  expect(record).toHaveBeenCalledWith(expect.anything(), 'governance.config_bundle_exported', expect.anything());
  orgId = PLATFORM_ORG_ID;
  for (const path of ['apply', 'export', 'import-preview']) expect((await post(path, bundle)).statusCode).toBe(403);
  await app.close();
});
