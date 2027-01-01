import { createBackend } from '@fasrun/backend-defaults';
import { coreServices, createBackendModule, createServiceFactory } from '@fasrun/backend-plugin-api';
import { orchestrationPlugin } from '@fasrun/plugin-orchestration-backend';
import { specOrchestrationStepsModule } from '@fasrun/plugin-spec-backend';
import { workflowPlugin } from '@fasrun/plugin-workflow-backend';
import {
  workflowEngineServiceRef,
  workflowStepCatalogExtensionPoint,
  workflowTriggerExtensionPoint,
  type WorkflowEngineService,
} from '@fasrun/plugin-workflow-node';
import { expect, it } from 'vitest';
import { assemblePlugins, plugins } from './plugins.js';

it('binds workflow and legacy extension points to the host engine and protects read-only metadata', async () => {
  expect(plugins).toEqual(expect.arrayContaining([orchestrationPlugin, workflowPlugin]));
  let engine: WorkflowEngineService | undefined;
  const module = createBackendModule({
    pluginId: 'workflow',
    moduleId: 'test',
    register(env) {
      env.registerInit({
        deps: {
          steps: workflowStepCatalogExtensionPoint,
          triggers: workflowTriggerExtensionPoint,
          service: workflowEngineServiceRef,
        },
        init({ steps, triggers, service }) {
          engine = service;
          steps.registerStep({
            key: 'echo',
            kind: 'system',
            version: '1.0.0',
            description: 'private',
            execute: (ctx) => Promise.resolve({ outputs: ctx.inputs }),
          });
          triggers.registerTrigger({ key: 'ticket', kind: 'event', version: '1.0.0', description: 'private' });
        },
      });
    },
  });
  const { features, workflow } = assemblePlugins([
    orchestrationPlugin,
    workflowPlugin,
    specOrchestrationStepsModule,
    module,
  ]);
  const backend = createBackend({
    component: 'core',
    services: [
      workflow,
      createServiceFactory({
        service: coreServices.auth,
        deps: {},
        factory: () => ({
          authenticate: () => Promise.resolve({ orgId: 'org', principalId: 'user' }),
          authorize: ({ permission }) => Promise.resolve({ allowed: permission === 'authenticated' }),
        }),
      }),
    ],
  });
  for (const feature of features) backend.add(feature);
  await backend.start();
  try {
    const protectedRoutes =
      backend.routes?.filter(
        (r) =>
          r.method !== 'HEAD' && r.url.startsWith('/api/workflow/v1/') && r.auth?.permission === 'automation.manage',
      ) ?? [];
    expect(protectedRoutes).toHaveLength(15);
    expect(
      protectedRoutes
        .filter((r) => r.url.startsWith('/api/workflow/v1/triggers'))
        .map((r) => r.method)
        .sort(),
    ).toEqual(['DELETE', 'GET', 'PATCH', 'POST']);
    expect(
      backend.routes?.find((r) => r.url === '/api/workflow/v1/webhooks/:triggerId' && r.method === 'POST')?.auth
        ?.permission,
    ).toBe('public');
    const experiments =
      backend.routes?.filter((r) => r.method !== 'HEAD' && r.url.startsWith('/api/workflow/v1/experiments')) ?? [];
    expect(experiments).toHaveLength(10);
    for (const r of experiments) expect(r.auth?.permission).toBe('authenticated');
    expect((await backend.server.inject('/api/workflow/v1/experiments')).statusCode).toBe(401);
    const denied = await backend.server.inject({
      method: 'GET',
      url: '/api/workflow/v1/definitions',
      headers: { authorization: 'Bearer test' },
    });
    expect(denied.statusCode).toBe(403);
    for (const path of ['status', 'catalog/steps', 'catalog/conditions', 'catalog/triggers']) {
      const url = '/api/workflow/v1/' + path;
      expect(backend.routes?.find((route) => route.url === url)?.auth).toMatchObject({
        permission: 'authenticated',
        risk: { readOnly: true, destructive: false, idempotent: true },
      });
      expect((await backend.server.inject({ method: 'GET', url })).statusCode).toBe(401);
      const response = await backend.server.inject({ method: 'GET', url, headers: { authorization: 'Bearer test' } });
      expect(response.statusCode).toBe(200);
      expect(response.body).not.toContain('private');
      if (path === 'catalog/steps') {
        const { items } = response.json<{ items: { key: string; supportsDryRun: boolean }[] }>();
        expect(items.find((step) => step.key === 'spec.validate')?.supportsDryRun).toBe(true);
        expect(items.find((step) => step.key === 'spec.open_pr')?.supportsDryRun).toBe(false);
        expect(response.body).toContain('echo');
      }
      if (path === 'catalog/triggers') expect(response.body).toContain('ticket');
      if (path === 'catalog/conditions') expect(response.body).toContain('field.equals');
    }
    expect(
      await engine!.executeStepWithResume({
        runId: 'run',
        step: { id: 's', catalogKey: 'echo', catalogVersion: '1.0.0' },
        context: {
          orgId: 'org',
          workId: 'work',
          requestId: 'req',
          actorId: 'user',
          inputs: { ok: true },
          inputLabels: {},
        },
      }),
    ).toEqual({ status: 'resolved', outputs: { ok: true } });
  } finally {
    await backend.stop();
  }
});
