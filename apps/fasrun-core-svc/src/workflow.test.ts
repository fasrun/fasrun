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
        expect(response.body).toContain('spec.validate');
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
