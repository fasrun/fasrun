// Independent container process plugin runner communicating strictly over 127.0.0.1 loopback RPC
// (models isolated k3s Pod without DB or secret mounts) (SF-9 T001, D-1, R-platform-023, TC-PLG-003).
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CapabilityInvocationContext, PluginManifest } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { PluginRuntimeRunner } from './in-process-runner.js';

export interface ContainerPluginRunnerOptions {
  readonly manifest: PluginManifest;
  readonly endpointUrl: string;
  readonly callTimeoutMs?: number;
  readonly fetchFn?: typeof fetch;
}

export interface LocalContainerPluginServer {
  readonly endpointUrl: string;
  readonly port: number;
  setHealthy(healthy: boolean): void;
  close(): Promise<void>;
}

/** Starts a local 127.0.0.1 container-protocol plugin RPC server (zero DB/secret mounts). */
export async function startLocalContainerPluginServer(options: {
  readonly methods: Readonly<Record<string, (input: unknown, context: CapabilityInvocationContext) => unknown>>;
  readonly port?: number;
}): Promise<LocalContainerPluginServer> {
  let healthy = true;
  const server: HttpServer = createHttpServer((req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(healthy ? 200 : 503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ healthy }));
      return;
    }
    if (req.method === 'POST' && req.url === '/rpc/v1/invoke') {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        void (async () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              method: string;
              input: unknown;
              context: CapabilityInvocationContext;
            };
            const handler = options.methods[payload.method];
            if (!handler) {
              res.writeHead(404, { 'content-type': 'application/json' });
              res.end(JSON.stringify({ error: `Method "${payload.method}" not found` }));
              return;
            }
            const result = await handler(payload.input, payload.context);
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: true, result }));
          } catch (err) {
            res.writeHead(500, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
          }
        })();
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    endpointUrl: `http://127.0.0.1:${String(port)}`,
    port,
    setHealthy(next) {
      healthy = next;
    },
    close() {
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Creates an independent container process plugin runner targeting a Pod/local loopback RPC endpoint. */
export function createContainerPluginRunner(options: ContainerPluginRunnerOptions): PluginRuntimeRunner {
  const { manifest } = options;
  if (manifest.runtimeMode !== 'container') {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Expected runtimeMode "container" for plugin "${manifest.name}", got "${manifest.runtimeMode}"`,
      { pluginName: manifest.name, problemCode: 'plugin.runtime_mode_mismatch' },
    );
  }
  const baseUrl = options.endpointUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;
  const callTimeoutMs = options.callTimeoutMs ?? 5_000;
  let stopped = false;

  return {
    mode: 'container',
    pluginName: manifest.name,
    pluginVersion: manifest.version,

    async invoke(method, input, context) {
      if (stopped) {
        throw new FasrunError(ErrorCodes.CONFLICT, `Container plugin runner "${manifest.name}" is stopped`, {
          pluginName: manifest.name,
          problemCode: 'plugin.runner_stopped',
        });
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), callTimeoutMs);
      try {
        const res = await fetchImpl(`${baseUrl}/rpc/v1/invoke`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ method, input, context }),
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new FasrunError(ErrorCodes.CONFLICT, `Container plugin RPC failed with HTTP ${String(res.status)}`, {
            pluginName: manifest.name,
            status: res.status,
            problemCode: 'plugin.container_rpc_failed',
          });
        }
        const data = (await res.json()) as { readonly ok: boolean; readonly result?: unknown; readonly error?: string };
        if (!data.ok) {
          throw new FasrunError(ErrorCodes.CONFLICT, data.error ?? 'Container plugin RPC error', {
            pluginName: manifest.name,
            problemCode: 'plugin.container_rpc_failed',
          });
        }
        return data.result;
      } catch (err) {
        if (err instanceof FasrunError) throw err;
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Container plugin "${manifest.name}" call failed: ${err instanceof Error ? err.message : String(err)}`,
          { pluginName: manifest.name, problemCode: 'plugin.container_timeout' },
        );
      } finally {
        clearTimeout(timer);
      }
    },

    async healthCheck() {
      if (stopped) return { healthy: false, restartCount: 0, detail: 'stopped' };
      try {
        const res = await fetchImpl(`${baseUrl}/healthz`);
        return { healthy: res.ok, restartCount: 0, detail: baseUrl };
      } catch {
        return { healthy: false, restartCount: 0, detail: 'unreachable' };
      }
    },

    stop() {
      stopped = true;
      return Promise.resolve();
    },
  };
}
