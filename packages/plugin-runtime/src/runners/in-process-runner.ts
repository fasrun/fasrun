// In-process plugin runner (SF-9 T001, D-1, R-platform-023): permitted ONLY for built-in plugins or trusted publishers after security review.
import type { CapabilityInvocationContext, PluginManifest, PluginPlatformServices } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export type InProcessMethodHandler = (
  input: unknown,
  context: CapabilityInvocationContext,
  services: PluginPlatformServices,
) => unknown;

export interface InProcessPluginRunnerOptions {
  readonly manifest: PluginManifest;
  readonly services: PluginPlatformServices;
  readonly builtin?: boolean;
  readonly trustedPublisher?: boolean;
  readonly securityReviewed?: boolean;
  readonly methods: Readonly<Record<string, InProcessMethodHandler>>;
}

export interface PluginRuntimeRunner {
  readonly mode: 'in_process' | 'wasm_sandbox' | 'container';
  readonly pluginName: string;
  readonly pluginVersion: string;
  invoke(method: string, input: unknown, context: CapabilityInvocationContext): Promise<unknown>;
  healthCheck(): Promise<{ readonly healthy: boolean; readonly restartCount: number; readonly detail?: string }>;
  stop(): Promise<void>;
}

/** Creates an in-process plugin runner guarded by trust & security review checks. */
export function createInProcessPluginRunner(options: InProcessPluginRunnerOptions): PluginRuntimeRunner {
  const { manifest, services, methods } = options;
  if (manifest.runtimeMode !== 'in_process') {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Expected runtimeMode "in_process" for plugin "${manifest.name}", got "${manifest.runtimeMode}"`,
      { pluginName: manifest.name, problemCode: 'plugin.runtime_mode_mismatch' },
    );
  }
  const allowed = options.builtin === true || (options.trustedPublisher === true && options.securityReviewed === true);
  if (!allowed) {
    throw new FasrunError(
      ErrorCodes.FORBIDDEN,
      `Plugin "${manifest.name}" cannot run in_process without being built-in or from a trusted publisher with security review`,
      { pluginName: manifest.name, publisher: manifest.publisher, problemCode: 'plugin.in_process_untrusted' },
    );
  }

  let active = true;

  return {
    mode: 'in_process',
    pluginName: manifest.name,
    pluginVersion: manifest.version,

    invoke(method, input, context) {
      if (!active) {
        return Promise.reject(
          new FasrunError(ErrorCodes.CONFLICT, `Plugin runner "${manifest.name}" is stopped`, {
            pluginName: manifest.name,
            problemCode: 'plugin.runner_stopped',
          }),
        );
      }
      const handler = methods[method];
      if (!handler) {
        return Promise.reject(
          new FasrunError(ErrorCodes.NOT_FOUND, `Method "${method}" not implemented by plugin "${manifest.name}"`, {
            pluginName: manifest.name,
            method,
            problemCode: 'plugin.method_not_found',
          }),
        );
      }
      return Promise.resolve(handler(input, context, services));
    },

    healthCheck() {
      return Promise.resolve({ healthy: active, restartCount: 0 });
    },

    stop() {
      active = false;
      return Promise.resolve();
    },
  };
}
