// FASRUN-NODE-SVC host (SF-1 D-5, SF-6 D-2, SF-7 D-6): strictly zero database connection; ready once plugins are assembled; connects outbound to FASRUN-CORE-SVC over mTLS gRPC and reuses the same stream for offline-spooled telemetry.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BackendFeature } from '@fasrun/backend-plugin-api';
import { createBackend, createRootConfig, type Backend } from '@fasrun/backend-defaults';
import {
  computePemCertFingerprint256,
  createNodeGrpcClient,
  createNodeTelemetrySpooler,
  DEFAULT_TELEMETRY_SPOOL_MAX_BYTES,
  type NodeGrpcClient,
  type NodeGrpcClientOptions,
  type NodeTelemetrySpooler,
} from '@fasrun/plugin-environment-backend';
import { createFasrunTelemetryRecorder, type FasrunTelemetryRecorder } from '@fasrun/plugin-insight-node';
import { pino, type Logger } from 'pino';
import { createNodeExecutionRunner, type NodeExecutionRunner } from './execution-runner.js';
import { registerHostRoutes } from './http.js';
import { plugins as defaultPlugins } from './plugins.js';

export const COMPONENT = 'node';
/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7012;

export interface NodeHostOptions {
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  plugins?: readonly BackendFeature[];
  grpcClient?: NodeGrpcClientOptions;
  telemetrySpoolDir?: string;
  telemetryMaxBytes?: number;
}

export interface NodeHost {
  readonly backend: Backend;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_NODE_HOST. */
  readonly hostname: string;
  /** Optional worktree root directory from FASRUN_NODE_WORK_ROOT. */
  readonly workRoot?: string;
  readonly nodeGrpcClient?: NodeGrpcClient;
  readonly telemetrySpooler: NodeTelemetrySpooler;
  readonly telemetryRecorder: FasrunTelemetryRecorder;
  readonly executionRunner: NodeExecutionRunner;
  stop(): Promise<void>;
}

function readPemOrFile(inlinePem: string | undefined, filePath: string | undefined): Buffer | undefined {
  if (inlinePem && inlinePem.trim().length > 0) return Buffer.from(inlinePem, 'utf8');
  if (filePath && filePath.trim().length > 0) return readFileSync(filePath);
  return undefined;
}

function resolveGrpcClientFromEnv(config: ReturnType<typeof createRootConfig>): NodeGrpcClientOptions | undefined {
  const target = config.get('CORE_GRPC_URL');
  const orgId = config.get('ORG_ID');
  const caCertPem = readPemOrFile(config.get('CA_CERT'), config.get('GRPC_CA_CERT_PATH'));
  const clientCertPem = readPemOrFile(config.get('CLIENT_CERT'), config.get('GRPC_CERT_PATH'));
  const clientKeyPem = readPemOrFile(config.get('CLIENT_KEY'), config.get('GRPC_KEY_PATH'));
  const ownerMemberId = config.get('OWNER_MEMBER_ID');
  if (!target || !orgId || !caCertPem || !clientCertPem || !clientKeyPem || !ownerMemberId) {
    return undefined;
  }
  const certFingerprint = computePemCertFingerprint256(clientCertPem);
  const serverNameOverride = config.get('GRPC_SERVER_NAME');
  const nodeName = config.get('NAME') ?? config.get('ID') ?? 'fasrun-node-svc';
  return {
    target,
    orgId,
    declaration: {
      name: nodeName,
      ownerMemberId,
      teamIds: [],
      nodeVersion: config.get('VERSION') ?? '0.1.0',
      executors: [{ executor: 'claude-code', version: '2.1.0', personalSubscriptionLoggedIn: false }],
      enabledCallModes: ['team_api'],
      labels: {},
      cachedRepos: [],
      maxConcurrency: Number(config.get('MAX_CONCURRENCY') ?? 2),
      certFingerprint,
    },
    tls: {
      caCertPem,
      clientCertPem,
      clientKeyPem,
      ...(serverNameOverride ? { serverNameOverride } : {}),
    },
  };
}

export function createNodeHost(options: NodeHostOptions = {}): NodeHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-node-svc' } });
  const config = createRootConfig(COMPONENT, env);
  const assembled = createBackend({ component: COMPONENT, env, logger });
  const workRoot = config.get('WORK_ROOT');
  const spoolDir =
    options.telemetrySpoolDir ??
    config.get('TELEMETRY_SPOOL_DIR') ??
    join(workRoot ?? tmpdir(), 'fasrun-node-telemetry-spool');
  const rawMaxBytes = config.get('TELEMETRY_MAX_BYTES');
  const maxBytes =
    options.telemetryMaxBytes ??
    (rawMaxBytes && Number.isFinite(Number(rawMaxBytes)) ? Number(rawMaxBytes) : DEFAULT_TELEMETRY_SPOOL_MAX_BYTES);
  const telemetrySpooler = createNodeTelemetrySpooler({ spoolDir, maxBytes });
  const telemetryRecorder = createFasrunTelemetryRecorder({
    tracerName: 'fasrun-node-svc',
    meterName: 'fasrun-node-svc',
    sinks: [telemetrySpooler],
  });

  const baseGrpcOptions = options.grpcClient ?? resolveGrpcClientFromEnv(config);
  const nodeGrpcClient = baseGrpcOptions
    ? createNodeGrpcClient({
        readSpoolPendingCount: () => telemetrySpooler.getStats().bufferedCount,
        ...baseGrpcOptions,
        onConnected: (event) => {
          // Reuse existing mTLS gRPC stream to replay spooled offline telemetry upon connect/reconnect (R-insight-001.S2).
          telemetrySpooler.flush();
          baseGrpcOptions.onConnected?.(event);
        },
      })
    : undefined;
  if (nodeGrpcClient) {
    telemetrySpooler.setTransport({
      isConnected: () => nodeGrpcClient.isConnected(),
      sendTelemetry: (envelope, spoolSeq) => {
        nodeGrpcClient.sendFrame({
          kind: 'telemetry',
          payload: { spoolSeq, envelope },
        });
      },
    });
  }
  const executionRunner = createNodeExecutionRunner();
  let initialised = false;

  // /readyz answers 200 only after the plugins are assembled.
  const backend: Backend = {
    server: assembled.server,
    add: (feature) => assembled.add(feature),
    start: async () => {
      await assembled.start();
      if (nodeGrpcClient) {
        await nodeGrpcClient.start();
        logger.info({ target: baseGrpcOptions?.target }, 'fasrun-node-svc mTLS gRPC client started');
      }
      initialised = true;
    },
    stop: async () => {
      if (nodeGrpcClient) {
        await nodeGrpcClient.stop();
      }
      await assembled.stop();
    },
  };
  for (const plugin of options.plugins ?? defaultPlugins) backend.add(plugin);
  registerHostRoutes(backend.server, logger, {
    ready: () => (initialised ? Promise.resolve() : Promise.reject(new Error('initialisation not finished'))),
  });
  return {
    backend,
    logger,
    port: Number(config.get('PORT') ?? DEFAULT_PORT),
    hostname: config.get('HOST') ?? DEFAULT_HOST,
    ...(workRoot ? { workRoot } : {}),
    ...(nodeGrpcClient ? { nodeGrpcClient } : {}),
    telemetrySpooler,
    telemetryRecorder,
    executionRunner,
    stop: () => backend.stop(),
  };
}
