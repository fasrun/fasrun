// Assembly only (tech plan 2.1): wires services and catalog extension points to the orchestration application layer.
import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import { conditionCatalogExtensionPoint, stepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import { createConditionCatalogRegistry, createStepCatalogRegistry } from '../application/catalog-registry.js';
import { getStatus } from '../application/status.js';

export const orchestrationPlugin = createBackendPlugin({
  pluginId: 'orchestration',
  register(env) {
    const stepCatalog = createStepCatalogRegistry();
    const conditionCatalog = createConditionCatalogRegistry();

    env.registerExtensionPoint(stepCatalogExtensionPoint, stepCatalog);
    env.registerExtensionPoint(conditionCatalogExtensionPoint, conditionCatalog);

    env.registerInit({
      deps: { logger: coreServices.logger, router: coreServices.httpRouter },
      init({ logger, router }) {
        router.use((app) => {
          app.get('/status', (_request, reply) => reply.send(getStatus()));
          app.get('/catalog/steps', (_request, reply) =>
            reply.send({
              items: stepCatalog.listSteps().map((s) => ({
                key: s.key,
                version: s.version,
                kind: s.kind,
                requiredPermissions: s.requiredPermissions ?? [],
                deterministic: Boolean(s.deterministic),
              })),
            }),
          );
          app.get('/catalog/conditions', (_request, reply) =>
            reply.send({
              items: conditionCatalog.listConditions().map((c) => ({
                key: c.key,
                version: c.version,
                description: c.description ?? '',
              })),
            }),
          );
          return Promise.resolve();
        });
        logger.info('orchestration plugin initialised', {
          registeredSteps: stepCatalog.listSteps().length,
          registeredConditions: conditionCatalog.listConditions().length,
        });
      },
    });
  },
});
