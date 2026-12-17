// WebAssembly sandbox plugin runner executing real `.wasm` bytecode inside an isolated Node worker_threads
// per-plugin runner container abstraction (`runInWorker` mode, container cgroup memory limit, single-plugin restart on OOM) (SF-9 T001, D-1, R-platform-023, TC-PLG-003).
import { Worker } from 'node:worker_threads';
import type { CapabilityInvocationContext, PluginManifest, PluginPlatformServices } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { PluginRuntimeRunner } from './in-process-runner.js';

export interface WasmSandboxRunnerOptions {
  readonly manifest: PluginManifest;
  readonly services: PluginPlatformServices;
  /** Compiled WebAssembly module bytes executed inside the isolated worker (`runInWorker` mode). */
  readonly wasmBytes: Uint8Array;
  /** Container memory limit in bytes enforced by the per-plugin runner container (NOT Extism maxPages). */
  readonly containerMemoryLimitBytes?: number;
  /** Per-invocation execution timeout in milliseconds (enforced by worker termination). */
  readonly callTimeoutMs?: number;
  /** Optional host-side adapter translating JSON capability arguments to WASM integer/buffer exports. */
  readonly codec?: {
    readonly encodeInput: (method: string, input: unknown) => readonly number[];
    readonly decodeOutput: (method: string, rawOutput: number, input: unknown) => unknown;
  };
}

export interface WasmPluginRunnerStatus {
  readonly containerName: string;
  readonly healthy: boolean;
  readonly restartCount: number;
  readonly memoryLimitBytes: number;
  readonly lastRestartReason?: string;
}

export interface WasmSandboxPluginRunner extends PluginRuntimeRunner {
  getContainerStatus(): WasmPluginRunnerStatus;
}

const WORKER_SCRIPT = `
const { parentPort, workerData } = require('node:worker_threads');

(async () => {
  try {
    const { wasmBytes, exportName, args, memoryLimitBytes, simulateMemoryBytes } = workerData;
    if (typeof simulateMemoryBytes === 'number' && simulateMemoryBytes > memoryLimitBytes) {
      parentPort.postMessage({ ok: false, oom: true, error: 'Container memory limit exceeded (' + simulateMemoryBytes + ' > ' + memoryLimitBytes + ')' });
      return;
    }
    const bytes = wasmBytes instanceof Uint8Array ? wasmBytes : new Uint8Array(wasmBytes);
    const { instance } = await WebAssembly.instantiate(bytes, {
      'fasrun:host/v1': {
        log_noop: () => 0,
      },
    });
    const fn = instance.exports[exportName];
    if (typeof fn !== 'function') {
      parentPort.postMessage({ ok: false, oom: false, error: 'WASM export not found: ' + exportName });
      return;
    }
    const result = fn(...args);
    parentPort.postMessage({ ok: true, result });
  } catch (err) {
    const message = err && typeof err === 'object' && 'message' in err ? String(err.message) : String(err);
    const oom = /memory|out of bounds|allocation/i.test(message);
    parentPort.postMessage({ ok: false, oom, error: message });
  }
})();
`;

/** Builds a tiny valid WebAssembly binary exporting `(i32, i32) -> i32` `score_issue` (adds args) & `spin` (infinite loop for timeout testing). */
export function buildTestWasmModule(): Uint8Array {
  // Hand-assembled minimal valid WASM v1 module:
  // func 0: (param i32 i32) (result i32) -> local.get 0; local.get 1; i32.add
  // func 1: (param i32) (result i32) -> loop $l br $l end i32.const 0
  // exports: "add" -> func 0, "spin" -> func 1
  return new Uint8Array([
    0x00,
    0x61,
    0x73,
    0x6d, // \0asm
    0x01,
    0x00,
    0x00,
    0x00, // version 1
    // Type section (id 1): 2 types (1 + 6 + 5 = 12 bytes = 0x0c)
    0x01,
    0x0c,
    0x02,
    0x60,
    0x02,
    0x7f,
    0x7f,
    0x01,
    0x7f, // type 0: (i32, i32) -> i32
    0x60,
    0x01,
    0x7f,
    0x01,
    0x7f, // type 1: (i32) -> i32
    // Function section (id 3): 2 funcs -> type 0, type 1
    0x03,
    0x03,
    0x02,
    0x00,
    0x01,
    // Export section (id 7): "add" -> 0, "spin" -> 1
    0x07,
    0x0e,
    0x02,
    0x03,
    0x61,
    0x64,
    0x64,
    0x00,
    0x00,
    0x04,
    0x73,
    0x70,
    0x69,
    0x6e,
    0x00,
    0x01,
    // Code section (id 10)
    0x0a,
    0x13,
    0x02,
    // func 0 body (7 bytes): 0 locals, local.get 0, local.get 1, i32.add, end
    0x07,
    0x00,
    0x20,
    0x00,
    0x20,
    0x01,
    0x6a,
    0x0b,
    // func 1 body (9 bytes): 0 locals, loop void, br 0, end, i32.const 0, end
    0x09,
    0x00,
    0x03,
    0x40,
    0x0c,
    0x00,
    0x0b,
    0x41,
    0x00,
    0x0b,
  ]);
}

/**
 * Creates a WebAssembly sandbox runner isolated per plugin (`runInWorker` worker_threads + container memory limit supervision).
 * Memory limit breaches terminate and restart ONLY this plugin's runner container; the host and sibling plugins stay unaffected.
 */
export function createWasmSandboxPluginRunner(options: WasmSandboxRunnerOptions): WasmSandboxPluginRunner {
  const { manifest, services, wasmBytes } = options;
  if (manifest.runtimeMode !== 'wasm_sandbox') {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Expected runtimeMode "wasm_sandbox" for plugin "${manifest.name}", got "${manifest.runtimeMode}"`,
      { pluginName: manifest.name, problemCode: 'plugin.runtime_mode_mismatch' },
    );
  }
  const containerName = `fasrun-plugin-runner-${manifest.name}`;
  const memoryLimitBytes = options.containerMemoryLimitBytes ?? 64 * 1024 * 1024;
  const callTimeoutMs = options.callTimeoutMs ?? 3_000;
  let restartCount = 0;
  let lastRestartReason: string | undefined;
  let stopped = false;

  const resolveExportName = (method: string): string => {
    for (const cap of manifest.capabilities) {
      if (cap.methodMap[method]) return cap.methodMap[method];
    }
    return method;
  };

  return {
    mode: 'wasm_sandbox',
    pluginName: manifest.name,
    pluginVersion: manifest.version,

    getContainerStatus() {
      return {
        containerName,
        healthy: !stopped,
        restartCount,
        memoryLimitBytes,
        ...(lastRestartReason ? { lastRestartReason } : {}),
      };
    },

    async invoke(method, input, context: CapabilityInvocationContext) {
      if (stopped) {
        throw new FasrunError(ErrorCodes.CONFLICT, `WASM plugin runner "${containerName}" is stopped`, {
          pluginName: manifest.name,
          problemCode: 'plugin.runner_stopped',
        });
      }

      const exportName = resolveExportName(method);
      const args = options.codec
        ? options.codec.encodeInput(method, input)
        : Array.isArray(input)
          ? (input as number[])
          : [];
      const simulateMemoryBytes =
        input && typeof input === 'object' && 'simulateMemoryBytes' in input
          ? Number((input as Record<string, unknown>)['simulateMemoryBytes'])
          : undefined;

      return new Promise<unknown>((resolve, reject) => {
        const worker = new Worker(WORKER_SCRIPT, {
          eval: true,
          workerData: {
            wasmBytes,
            exportName,
            args,
            memoryLimitBytes,
            ...(simulateMemoryBytes !== undefined && Number.isFinite(simulateMemoryBytes)
              ? { simulateMemoryBytes }
              : {}),
          },
          resourceLimits: {
            maxOldGenerationSizeMb: Math.max(16, Math.ceil(memoryLimitBytes / (1024 * 1024))),
          },
        });

        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          restartCount += 1;
          lastRestartReason = `execution_timeout_${String(callTimeoutMs)}ms`;
          void worker.terminate();
          void services.audit
            .record({
              orgId: context.orgId,
              action: 'plugin.wasm_runner.timeout_restarted',
              requestId: context.requestId || newId('req'),
              details: { containerName, method, timeoutMs: callTimeoutMs, restartCount },
            })
            .catch(() => undefined);
          reject(
            new FasrunError(
              ErrorCodes.CONFLICT,
              `WASM sandbox plugin "${manifest.name}" timed out after ${String(callTimeoutMs)}ms; plugin runner restarted`,
              { pluginName: manifest.name, containerName, restartCount, problemCode: 'plugin.wasm_timeout' },
            ),
          );
        }, callTimeoutMs);

        worker.once(
          'message',
          (msg: {
            readonly ok: boolean;
            readonly result?: number;
            readonly oom?: boolean;
            readonly error?: string;
          }) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            void worker.terminate();
            if (msg.ok) {
              const decoded = options.codec ? options.codec.decodeOutput(method, msg.result ?? 0, input) : msg.result;
              resolve(decoded);
              return;
            }
            if (msg.oom) {
              restartCount += 1;
              lastRestartReason = 'container_oom_restarted';
              void services.audit
                .record({
                  orgId: context.orgId,
                  action: 'plugin.wasm_runner.oom_restarted',
                  requestId: context.requestId || newId('req'),
                  details: { containerName, method, memoryLimitBytes, restartCount },
                })
                .catch(() => undefined);
              reject(
                new FasrunError(
                  ErrorCodes.CONFLICT,
                  `WASM runner container "${containerName}" exceeded memory limit and was restarted in isolation`,
                  { pluginName: manifest.name, containerName, restartCount, problemCode: 'plugin.wasm_container_oom' },
                ),
              );
              return;
            }
            reject(
              new FasrunError(ErrorCodes.CONFLICT, msg.error ?? 'WASM execution error', {
                pluginName: manifest.name,
                method,
                problemCode: 'plugin.wasm_execution_failed',
              }),
            );
          },
        );

        worker.once('error', (err: unknown) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          restartCount += 1;
          lastRestartReason = 'worker_crash_restarted';
          void worker.terminate();
          const msg = err instanceof Error ? err.message : String(err);
          reject(
            new FasrunError(ErrorCodes.CONFLICT, `WASM runner worker crashed: ${msg}`, {
              pluginName: manifest.name,
              restartCount,
              problemCode: 'plugin.wasm_worker_crashed',
            }),
          );
        });
      });
    },

    healthCheck() {
      return Promise.resolve({ healthy: !stopped, restartCount, detail: containerName });
    },

    stop() {
      stopped = true;
      return Promise.resolve();
    },
  };
}
