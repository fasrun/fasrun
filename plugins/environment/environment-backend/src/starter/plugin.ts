// Assembly only (tech plan 2.1): wires environment plugin extension points, version policy, and routes (SF-6 T001, D-1).
import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { ExecutorKey } from '@fasrun/plugin-environment-common';
import {
  executionHookExtensionPoint,
  executorAdapterExtensionPoint,
  type ExecutionHook,
  type ExecutorAdapter,
} from '@fasrun/plugin-environment-node';
import { resolveNodeVersionPolicy } from '../application/node-registry-service.js';
import { getStatus } from '../application/status.js';

export const environmentPlugin = createBackendPlugin({
  pluginId: 'environment',
  register(env) {
    const adapters = new Map<ExecutorKey, ExecutorAdapter>();
    const hooks: ExecutionHook[] = [];

    env.registerExtensionPoint(executorAdapterExtensionPoint, {
      registerExecutorAdapter(adapter) {
        if (adapters.has(adapter.executorKey)) {
          throw new FasrunError(
            ErrorCodes.FEATURE_CONFLICT,
            `Executor adapter "${adapter.executorKey}" is already registered`,
            { executorKey: adapter.executorKey },
          );
        }
        adapters.set(adapter.executorKey, adapter);
      },
      getExecutorAdapter(executorKey) {
        return adapters.get(executorKey);
      },
      listExecutorAdapters() {
        return [...adapters.values()];
      },
    });

    env.registerExtensionPoint(executionHookExtensionPoint, {
      registerExecutionHook(hook) {
        hooks.push(hook);
      },
      listExecutionHooks(phase) {
        return phase ? hooks.filter((h) => h.phase === phase) : [...hooks];
      },
    });

    env.registerInit({
      deps: {
        logger: coreServices.logger,
        router: coreServices.httpRouter,
        config: coreServices.rootConfig,
      },
      init({ logger, router, config }) {
        const versionPolicy = resolveNodeVersionPolicy(config);
        router.use((app) => {
          app.get('/status', (_request, reply) =>
            reply.send({
              ...getStatus(),
              versionPolicy,
              executors: [...adapters.keys()],
              hooks: hooks.map((h) => ({ name: h.name, phase: h.phase })),
            }),
          );
          return Promise.resolve();
        });
        logger.info('environment plugin initialised', {
          versionPolicy,
          executors: [...adapters.keys()],
          hookCount: hooks.length,
        });
      },
    });
  },
});
