// FASRUN-CORE-SVC host (SF-1 D-5, SF-6 D-2): the only backend host with a database; /readyz runs `select 1`; hosts optional mTLS gRPC server for FASRUN-NODE-SVC.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BackendFeature, DataRefService, EventsService } from '@fasrun/backend-plugin-api';
import {
  createBackend,
  createDatabaseService,
  createDataRefService,
  createEventsService,
  createLocalFileStorage,
  createPostgresAuditService,
  createRootConfig,
  type Backend,
} from '@fasrun/backend-defaults';
import {
  createConnectInboxRepository,
  createConnectStoreRepository,
  createConnectWritebackRepository,
  createModelCallRepository,
  registerConnectStoreInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import {
  createEnvironmentRepository,
  createExecutionScheduler,
  createNodeGrpcServer,
  createNodeRegistryService,
  createSchedulerRepository,
  DEFAULT_CONCURRENCY_LIMITS,
  resolveNodeVersionPolicy,
  type EnvironmentRepository,
  type ExecutionSchedulerService,
  type NodeGrpcServer,
  type NodeGrpcServerOptions,
  type NodeGrpcServerTlsConfig,
} from '@fasrun/plugin-environment-backend';
import { registerOAuthWellKnownRoute } from '@fasrun/plugin-identity-backend';
import pg from 'pg';
import { pino, type Logger } from 'pino';
import { registerHostRoutes, withTimeout } from './http.js';
import { plugins as defaultPlugins } from './plugins.js';

export const COMPONENT = 'core';
/** Loopback by default; container images and the Helm chart set 0.0.0.0 (SF-1 T018, T019). */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 7010;
export const DEFAULT_GRPC_PORT = 7015;

export interface CoreHostNodeGrpcConfig {
  readonly host?: string;
  readonly port?: number;
  readonly tls: NodeGrpcServerTlsConfig;
  readonly heartbeatTimeoutMs?: number;
  readonly heartbeatScanIntervalMs?: number;
  readonly maxInfraRetries?: number;
  readonly clock?: () => Date;
  readonly onFrameReceived?: NodeGrpcServerOptions['onFrameReceived'];
  readonly onNodeConnected?: NodeGrpcServerOptions['onNodeConnected'];
  readonly onNodeDisconnected?: NodeGrpcServerOptions['onNodeDisconnected'];
  readonly onInfraRetryScheduled?: NodeGrpcServerOptions['onInfraRetryScheduled'];
}

export interface CoreHostOptions {
  env?: Readonly<Record<string, string | undefined>>;
  logger?: Logger;
  plugins?: readonly BackendFeature[];
  connectDataRef?: DataRefService;
  connectEvents?: EventsService;
  nodeGrpc?: CoreHostNodeGrpcConfig;
}

export interface CoreHost {
  readonly backend: Backend;
  readonly logger: Logger;
  readonly port: number;
  /** Listen address from FASRUN_CORE_HOST. */
  readonly hostname: string;
  readonly connectDataRef?: DataRefService;
  readonly connectEvents?: EventsService;
  readonly nodeGrpcServer?: NodeGrpcServer;
  readonly environmentRepository: EnvironmentRepository;
  readonly executionScheduler: ExecutionSchedulerService;
  stop(): Promise<void>;
}

function readPemOrFile(inlinePem: string | undefined, filePath: string | undefined): Buffer | undefined {
  if (inlinePem && inlinePem.trim().length > 0) return Buffer.from(inlinePem, 'utf8');
  if (filePath && filePath.trim().length > 0) return readFileSync(filePath);
  return undefined;
}

function resolveNodeGrpcFromEnv(config: ReturnType<typeof createRootConfig>): CoreHostNodeGrpcConfig | undefined {
  const caCertPem = readPemOrFile(config.get('GRPC_CA_CERT'), config.get('GRPC_CA_CERT_PATH'));
  const serverCertPem = readPemOrFile(config.get('GRPC_SERVER_CERT'), config.get('GRPC_CERT_PATH'));
  const serverKeyPem = readPemOrFile(config.get('GRPC_SERVER_KEY'), config.get('GRPC_KEY_PATH'));
  if (!caCertPem || !serverCertPem || !serverKeyPem) return undefined;
  return {
    host: config.get('GRPC_HOST') ?? config.get('HOST') ?? DEFAULT_HOST,
    port: Number(config.get('GRPC_PORT') ?? DEFAULT_GRPC_PORT),
    tls: {
      caCertPem,
      serverCertPem,
      serverKeyPem,
    },
  };
}

export function createCoreHost(options: CoreHostOptions = {}): CoreHost {
  const env = options.env ?? process.env;
  const logger = options.logger ?? pino({ base: { component: 'fasrun-core-svc' } });
  const config = createRootConfig(COMPONENT, env);
  const pool = new pg.Pool({
    connectionString: config.getRequired('DATABASE_URL'),
    connectionTimeoutMillis: 2000,
    max: 4,
  });
  // A failed idle connection must not crash the process; readiness reports it instead.
  pool.on('error', (error) => logger.warn({ err: error }, 'database connection error'));
  const assembled = createBackend({ component: COMPONENT, env, logger });
  for (const plugin of options.plugins ?? defaultPlugins) assembled.add(plugin);
  registerHostRoutes(assembled.server, logger, {
    ready: async () => {
      await withTimeout(pool.query('select 1'), 2000, 'database check');
    },
  });
  registerOAuthWellKnownRoute(assembled.server, config);

  const audit = createPostgresAuditService(pool);
  const internalToken = config.get('INTERNAL_TOKEN');
  let connectDataRef: DataRefService | undefined;
  let connectEvents: EventsService | undefined;
  if (internalToken) {
    const connectDb = createDatabaseService(pool, 'connect');
    const connectRepo = createConnectStoreRepository(connectDb);
    const inboxRepo = createConnectInboxRepository(connectDb);
    const writebackRepo = createConnectWritebackRepository(connectDb);
    const modelCallRepo = createModelCallRepository(connectDb);
    const storageDir = config.get('STORAGE_DIR') ?? join(tmpdir(), 'fasrun-core-storage');
    connectDataRef =
      options.connectDataRef ?? createDataRefService({ fileStorage: createLocalFileStorage(storageDir), audit });
    connectEvents = options.connectEvents ?? createEventsService();
    registerConnectStoreInternalRoutes(assembled.server, {
      repository: connectRepo,
      inboxRepository: inboxRepo,
      writebackRepository: writebackRepo,
      modelCallRepository: modelCallRepo,
      dataRef: connectDataRef,
      events: connectEvents,
      audit,
      internalToken,
    });
  }

  const envDb = createDatabaseService(pool, 'environment');
  const environmentRepository = createEnvironmentRepository(envDb);
  const versionPolicy = resolveNodeVersionPolicy(config);
  const nodeGrpcCfg = options.nodeGrpc ?? resolveNodeGrpcFromEnv(config);
  let nodeGrpcServer: NodeGrpcServer | undefined;
  if (nodeGrpcCfg) {
    const registry = createNodeRegistryService({
      repository: environmentRepository,
      audit,
      versionPolicy,
      ...(nodeGrpcCfg.clock ? { clock: nodeGrpcCfg.clock } : {}),
    });
    nodeGrpcServer = createNodeGrpcServer({
      host: nodeGrpcCfg.host ?? DEFAULT_HOST,
      port: nodeGrpcCfg.port ?? DEFAULT_GRPC_PORT,
      tls: nodeGrpcCfg.tls,
      repository: environmentRepository,
      registry,
      audit,
      ...(nodeGrpcCfg.heartbeatTimeoutMs !== undefined ? { heartbeatTimeoutMs: nodeGrpcCfg.heartbeatTimeoutMs } : {}),
      ...(nodeGrpcCfg.heartbeatScanIntervalMs !== undefined
        ? { heartbeatScanIntervalMs: nodeGrpcCfg.heartbeatScanIntervalMs }
        : {}),
      ...(nodeGrpcCfg.maxInfraRetries !== undefined ? { maxInfraRetries: nodeGrpcCfg.maxInfraRetries } : {}),
      ...(nodeGrpcCfg.clock ? { clock: nodeGrpcCfg.clock } : {}),
      ...(nodeGrpcCfg.onFrameReceived ? { onFrameReceived: nodeGrpcCfg.onFrameReceived } : {}),
      ...(nodeGrpcCfg.onNodeConnected ? { onNodeConnected: nodeGrpcCfg.onNodeConnected } : {}),
      ...(nodeGrpcCfg.onNodeDisconnected ? { onNodeDisconnected: nodeGrpcCfg.onNodeDisconnected } : {}),
      ...(nodeGrpcCfg.onInfraRetryScheduled ? { onInfraRetryScheduled: nodeGrpcCfg.onInfraRetryScheduled } : {}),
    });
  }

  const teamMaxConcurrency = Number(
    config.get('TEAM_MAX_CONCURRENCY') ?? DEFAULT_CONCURRENCY_LIMITS.teamMaxConcurrency,
  );
  const orgMaxConcurrency = Number(config.get('ORG_MAX_CONCURRENCY') ?? DEFAULT_CONCURRENCY_LIMITS.orgMaxConcurrency);
  const executionScheduler = createExecutionScheduler({
    repository: createSchedulerRepository(envDb),
    audit,
    limits: { teamMaxConcurrency, orgMaxConcurrency },
    versionPolicy,
    ...(nodeGrpcCfg?.clock ? { clock: nodeGrpcCfg.clock } : {}),
    onDispatch: ({ nodeId, run, callMode }) => {
      if (nodeGrpcServer?.isNodeConnected(nodeId)) {
        nodeGrpcServer.sendToNode(nodeId, {
          kind: 'dispatch',
          runId: run.id,
          payload: {
            runId: run.id,
            workId: run.workId,
            stepRunId: run.stepRunId,
            attemptNumber: run.attemptNumber,
            executorKey: run.executorKey,
            callMode,
            branchName: run.branchName,
          },
        });
      }
    },
  });

  const backend: Backend = {
    server: assembled.server,
    add: (feature) => assembled.add(feature),
    start: async () => {
      await assembled.start();
      if (nodeGrpcServer) {
        const bound = await nodeGrpcServer.start();
        logger.info({ grpcHost: bound.host, grpcPort: bound.port }, 'fasrun-core-svc mTLS gRPC server listening');
      }
    },
    stop: async () => {
      if (nodeGrpcServer) {
        await nodeGrpcServer.stop();
      }
      await assembled.stop();
    },
  };

  return {
    backend,
    logger,
    port: Number(config.get('PORT') ?? DEFAULT_PORT),
    hostname: config.get('HOST') ?? DEFAULT_HOST,
    ...(connectDataRef ? { connectDataRef } : {}),
    ...(connectEvents ? { connectEvents } : {}),
    ...(nodeGrpcServer ? { nodeGrpcServer } : {}),
    environmentRepository,
    executionScheduler,
    async stop() {
      await backend.stop();
      await pool.end();
    },
  };
}
