import { staticAutopilotPreview } from '../application/experiment-service.js';
import { registerWorkflowRoutes, type RouteOptions } from '../application/routes.js';
import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import {
  autopilotPreviewExtensionPoint,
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

export function createWorkflowPlugin(catalogs?: ReturnType<typeof createWorkflowCatalogs>, options: RouteOptions = {}) {
  return createBackendPlugin({
    pluginId: 'workflow',
    register(env) {
      const { stepCatalog, conditionCatalog, triggers } = catalogs ?? createWorkflowCatalogs();
      env.registerExtensionPoint(workflowStepCatalogExtensionPoint, stepCatalog);
      env.registerExtensionPoint(workflowConditionCatalogExtensionPoint, conditionCatalog);
      env.registerExtensionPoint(workflowTriggerExtensionPoint, triggers);
      env.registerExtensionPoint(autopilotPreviewExtensionPoint, options.previewProvider ?? staticAutopilotPreview);
      env.registerInit({
        deps: { router: coreServices.httpRouter, audit: coreServices.audit },
        init({ router, audit }) {
          router.use((app) => {
            registerWorkflowRoutes(
              app,
              { stepCatalog, conditionCatalog },
              { ...options, audit: options.audit ?? audit },
            );
            app.get('/status', readOnly, () => ({ plugin: 'workflow', status: 'ok' }));
            app.get('/catalog/steps', readOnly, () => ({
              items: stepCatalog.listSteps().map((step) => ({
                key: step.key,
                version: step.version,
                kind: step.kind,
                resumable: !!step.resume,
                supportsDryRun: step.supportsDryRun === true,
              })),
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
