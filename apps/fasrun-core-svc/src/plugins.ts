import { createServiceFactory, type BackendFeature } from '@fasrun/backend-plugin-api';
import { connectStorePlugin } from '@fasrun/plugin-connect-backend';
import { specOrchestrationStepsModule } from '@fasrun/plugin-spec-backend';
import { createOrchestrationPlugin } from '@fasrun/plugin-orchestration-backend';
import {
  type WorkflowRouteOptions,
  createWorkflowCatalogs,
  createWorkflowEngine,
  createWorkflowPlugin,
} from '@fasrun/plugin-workflow-backend';
import { workflowEngineServiceRef } from '@fasrun/plugin-workflow-node';
// The two marked blocks are maintained by `fasrun plugin new` (SF-1 D-6); keep other code outside them.
// fasrun:plugins:begin
import entryPlugin from '@fasrun/plugin-entry-backend';
import environmentPlugin from '@fasrun/plugin-environment-backend';
import governancePlugin from '@fasrun/plugin-governance-backend';
import identityPlugin from '@fasrun/plugin-identity-backend';
import insightPlugin from '@fasrun/plugin-insight-backend';
import knowledgePlugin from '@fasrun/plugin-knowledge-backend';
import orchestrationPlugin from '@fasrun/plugin-orchestration-backend';
import specPlugin from '@fasrun/plugin-spec-backend';
import workflowPlugin from '@fasrun/plugin-workflow-backend';
// fasrun:plugins:end

/** Backend plugins and modules this host assembles. */
export const plugins: readonly BackendFeature[] = [
  // fasrun:plugin-list:begin
  entryPlugin,
  environmentPlugin,
  governancePlugin,
  identityPlugin,
  insightPlugin,
  knowledgePlugin,
  orchestrationPlugin,
  specPlugin,
  workflowPlugin,
  // fasrun:plugin-list:end
  connectStorePlugin,
  specOrchestrationStepsModule,
];

// Bind both generations of extension points and the root service to this host only.
export function assemblePlugins(features: readonly BackendFeature[] = plugins, options: WorkflowRouteOptions = {}) {
  const catalogs = createWorkflowCatalogs();
  return {
    catalogs,
    features: features.map((feature) => {
      if (feature === orchestrationPlugin) return createOrchestrationPlugin(catalogs);
      if (feature === workflowPlugin) return createWorkflowPlugin(catalogs, options);
      return feature;
    }),
    workflow: createServiceFactory({
      service: workflowEngineServiceRef,
      deps: {},
      factory: () => createWorkflowEngine(catalogs),
    }),
  };
}
