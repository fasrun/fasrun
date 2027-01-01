import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import {
  createConditionCatalogRegistry,
  createStepCatalogRegistry,
  createTriggerCatalogRegistry,
  workflowConditionCatalogExtensionPoint,
  workflowStepCatalogExtensionPoint,
  workflowTriggerExtensionPoint,
} from '@fasrun/plugin-workflow-node';

export function createWorkflowCatalogs() {
  return {
    stepCatalog: createStepCatalogRegistry(),
    conditionCatalog: createConditionCatalogRegistry(),
    triggers: createTriggerCatalogRegistry(),
  };
}

const readOnly = {
  config: {
    fasrunAuth: { permission: 'authenticated', risk: { readOnly: true, destructive: false, idempotent: true } },
  },
} as const;

export function createWorkflowPlugin(catalogs?: ReturnType<typeof createWorkflowCatalogs>) {
  return createBackendPlugin({
    pluginId: 'workflow',
    register(env) {
      const { stepCatalog, conditionCatalog, triggers } = catalogs ?? createWorkflowCatalogs();
      env.registerExtensionPoint(workflowStepCatalogExtensionPoint, stepCatalog);
      env.registerExtensionPoint(workflowConditionCatalogExtensionPoint, conditionCatalog);
      env.registerExtensionPoint(workflowTriggerExtensionPoint, triggers);
      env.registerInit({
        deps: { router: coreServices.httpRouter },
        init({ router }) {
          router.use((app) => {
            app.get('/status', readOnly, () => ({ plugin: 'workflow', status: 'ok' }));
            app.get('/catalog/steps', readOnly, () => ({
              items: stepCatalog
                .listSteps()
                .map((step) => ({ key: step.key, version: step.version, kind: step.kind, resumable: !!step.resume })),
            }));
            app.get('/catalog/conditions', readOnly, () => ({
              items: conditionCatalog.listConditions().map(({ key, version }) => ({ key, version })),
            }));
            app.get('/catalog/triggers', readOnly, () => ({
              items: triggers.listTriggers().map(({ key, version, kind }) => ({ key, version, kind })),
            }));
            return Promise.resolve();
          });
        },
      });
    },
  });
}

export const workflowPlugin = createWorkflowPlugin();
