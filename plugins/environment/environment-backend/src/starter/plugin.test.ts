// Unit tests for environmentPlugin extension points and version policy config wiring (SF-6 T001, D-1).
import { createBackend } from '@fasrun/backend-defaults';
import { createBackendModule } from '@fasrun/backend-plugin-api';
import { ErrorCodes } from '@fasrun/contracts-core';
import {
  executionHookExtensionPoint,
  executorAdapterExtensionPoint,
  type ExecutorAdapter,
} from '@fasrun/plugin-environment-node';
import { describe, expect, it } from 'vitest';
import { environmentPlugin } from './plugin.js';

function createStubAdapter(executorKey: 'claude-code' | 'codex' | 'agy'): ExecutorAdapter {
  return {
    executorKey,
    displayName: executorKey,
    buildCommand: () => ({ command: executorKey, args: [], env: {} }),
    parseStreamLine: () => [],
  };
}

describe('environmentPlugin assembly and extension points (D-1)', () => {
  it('registers executor adapters, execution hooks, and exposes resolved node version policy on /status', async () => {
    const adapterModule = createBackendModule({
      pluginId: 'environment',
      moduleId: 'test-adapters',
      register(env) {
        env.registerInit({
          deps: {
            adapters: executorAdapterExtensionPoint,
            hooks: executionHookExtensionPoint,
          },
          init({ adapters, hooks }) {
            adapters.registerExecutorAdapter(createStubAdapter('claude-code'));
            adapters.registerExecutorAdapter(createStubAdapter('codex'));
            adapters.registerExecutorAdapter(createStubAdapter('agy'));
            hooks.registerExecutionHook({
              name: 'pre-check',
              phase: 'pre',
              run: () => Promise.resolve({ exitCode: 0 }),
            });
          },
        });
      },
    });

    const backend = createBackend({
      component: 'core',
      env: {
        FASRUN_CORE_MIN_NODE_VERSION: '0.3.0',
        FASRUN_CORE_MAX_NODE_VERSION: '1.9.0',
      },
    });
    backend.add(environmentPlugin);
    backend.add(adapterModule);
    await backend.start();
    try {
      const response = await backend.server.inject({
        method: 'GET',
        url: '/api/environment/v1/status',
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        plugin: 'environment',
        status: 'ok',
        versionPolicy: { minSupportedVersion: '0.3.0', maxSupportedVersion: '1.9.0' },
        executors: ['claude-code', 'codex', 'agy'],
        hooks: [{ name: 'pre-check', phase: 'pre' }],
      });
    } finally {
      await backend.stop();
    }
  });

  it('rejects duplicate executor adapter registrations with FEATURE_CONFLICT', async () => {
    const duplicateModule = createBackendModule({
      pluginId: 'environment',
      moduleId: 'dup-adapters',
      register(env) {
        env.registerInit({
          deps: { adapters: executorAdapterExtensionPoint },
          init({ adapters }) {
            adapters.registerExecutorAdapter(createStubAdapter('agy'));
            adapters.registerExecutorAdapter(createStubAdapter('agy'));
          },
        });
      },
    });

    const backend = createBackend({
      component: 'core',
      env: {},
    });
    backend.add(environmentPlugin);
    backend.add(duplicateModule);

    await expect(backend.start()).rejects.toMatchObject({ code: ErrorCodes.FEATURE_CONFLICT });
  });
});
