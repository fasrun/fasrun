// Apache-2.0 independent container plugin SDK (SF-9 T002, D-2, R-platform-024):
// gRPC service definitions, server bootstrap, typed client, lifecycle & health endpoints,
// and 11-platform-service gRPC client bridge using @grpc/grpc-js (bound to 127.0.0.1 by default).
import type {
  CapabilityInvocationContext,
  PluginCallerContext,
  PluginHookName,
  PluginLifecycleHooks,
  PluginManifest,
  PluginPlatformServiceName,
  PluginPlatformServices,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import * as grpc from '@grpc/grpc-js';

export const FASRUN_CONTAINER_GRPC_PACKAGE = 'fasrun.plugin.v1' as const;
export const FASRUN_CONTAINER_GRPC_MAJOR = 1 as const;

export interface GrpcMethodContract {
  readonly service: string;
  readonly method: string;
  readonly path: string;
  readonly requestFields: readonly string[];
  readonly responseFields: readonly string[];
}

/**
 * Canonical gRPC RPC catalog for independent container plugins (`fasrun.plugin.v1.*`).
 * Used by contract snapshot compatibility checks (TC-PLG-001) and server/client stubs.
 */
export const FASRUN_CONTAINER_GRPC_METHODS: readonly GrpcMethodContract[] = [
  {
    service: 'fasrun.plugin.v1.CapabilityExecutor',
    method: 'Invoke',
    path: '/fasrun.plugin.v1.CapabilityExecutor/Invoke',
    requestFields: ['method', 'input', 'context'],
    responseFields: ['output'],
  },
  {
    service: 'fasrun.plugin.v1.PluginLifecycle',
    method: 'RunHook',
    path: '/fasrun.plugin.v1.PluginLifecycle/RunHook',
    requestFields: ['hook', 'orgId', 'requestId', 'fromVersion', 'toVersion'],
    responseFields: ['ok', 'detail'],
  },
  {
    service: 'grpc.health.v1.Health',
    method: 'Check',
    path: '/grpc.health.v1.Health/Check',
    requestFields: ['service'],
    responseFields: ['status', 'detail'],
  },
  {
    service: 'fasrun.plugin.v1.PlatformServices',
    method: 'Call',
    path: '/fasrun.plugin.v1.PlatformServices/Call',
    requestFields: ['service', 'operation', 'payload'],
    responseFields: ['result'],
  },
] as const;

const jsonSerialize = (value: unknown): Buffer => Buffer.from(JSON.stringify(value ?? null), 'utf8');
const jsonDeserialize = <T>(buffer: Buffer): T => JSON.parse(buffer.toString('utf8')) as T;

export interface ContainerInvokeRequest {
  readonly method: string;
  readonly input: unknown;
  readonly context: CapabilityInvocationContext;
}

export interface ContainerInvokeResponse {
  readonly output: unknown;
}

export interface ContainerHookRequest {
  readonly hook: PluginHookName;
  readonly orgId: string;
  readonly requestId: string;
  readonly fromVersion?: string;
  readonly toVersion?: string;
}

export interface ContainerHookResponse {
  readonly ok: boolean;
  readonly detail?: string;
}

export interface ContainerHealthRequest {
  readonly service?: string;
}

export interface ContainerHealthResponse {
  readonly status: 'SERVING' | 'NOT_SERVING';
  readonly detail?: string;
}

const CAPABILITY_EXECUTOR_DEF: grpc.ServiceDefinition<grpc.UntypedServiceImplementation> = {
  Invoke: {
    path: '/fasrun.plugin.v1.CapabilityExecutor/Invoke',
    requestStream: false,
    responseStream: false,
    requestSerialize: jsonSerialize,
    requestDeserialize: jsonDeserialize,
    responseSerialize: jsonSerialize,
    responseDeserialize: jsonDeserialize,
  },
};

const LIFECYCLE_DEF: grpc.ServiceDefinition<grpc.UntypedServiceImplementation> = {
  RunHook: {
    path: '/fasrun.plugin.v1.PluginLifecycle/RunHook',
    requestStream: false,
    responseStream: false,
    requestSerialize: jsonSerialize,
    requestDeserialize: jsonDeserialize,
    responseSerialize: jsonSerialize,
    responseDeserialize: jsonDeserialize,
  },
};

const HEALTH_DEF: grpc.ServiceDefinition<grpc.UntypedServiceImplementation> = {
  Check: {
    path: '/grpc.health.v1.Health/Check',
    requestStream: false,
    responseStream: false,
    requestSerialize: jsonSerialize,
    requestDeserialize: jsonDeserialize,
    responseSerialize: jsonSerialize,
    responseDeserialize: jsonDeserialize,
  },
};

export type ContainerPluginMethodHandler = (input: unknown, context: CapabilityInvocationContext) => unknown;

export interface ContainerPluginServerOptions {
  readonly manifest: PluginManifest;
  readonly methods: Readonly<Record<string, ContainerPluginMethodHandler>>;
  readonly hooks?: PluginLifecycleHooks;
  readonly services?: PluginPlatformServices;
  /** Defaults strictly to 127.0.0.1:0 (ephemeral loopback port). */
  readonly bindAddress?: string;
}

export interface RunningContainerPluginGrpcServer {
  readonly address: string;
  readonly port: number;
  close(): Promise<void>;
}

/**
 * Starts a real `@grpc/grpc-js` server for an independent container plugin, exposing
 * `CapabilityExecutor/Invoke`, `PluginLifecycle/RunHook`, and `grpc.health.v1.Health/Check`.
 */
export async function createContainerPluginGrpcServer(
  options: ContainerPluginServerOptions,
): Promise<RunningContainerPluginGrpcServer> {
  if (options.manifest.runtimeMode !== 'container') {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `createContainerPluginGrpcServer requires runtimeMode="container", got "${options.manifest.runtimeMode}"`,
      { runtimeMode: options.manifest.runtimeMode, problemCode: 'plugin.sdk_container_mode_mismatch' },
    );
  }
  const server = new grpc.Server();

  server.addService(CAPABILITY_EXECUTOR_DEF, {
    Invoke: (
      call: grpc.ServerUnaryCall<ContainerInvokeRequest, ContainerInvokeResponse>,
      callback: grpc.sendUnaryData<ContainerInvokeResponse>,
    ) => {
      const req = call.request;
      const handler = options.methods[req.method];
      if (!handler) {
        callback({ code: grpc.status.NOT_FOUND, message: `Method "${req.method}" not registered` }, null);
        return;
      }
      Promise.resolve(handler(req.input, req.context)).then(
        (output) => {
          callback(null, { output });
        },
        (err: unknown) => {
          callback({ code: grpc.status.INTERNAL, message: err instanceof Error ? err.message : String(err) }, null);
        },
      );
    },
  });

  server.addService(LIFECYCLE_DEF, {
    RunHook: (
      call: grpc.ServerUnaryCall<ContainerHookRequest, ContainerHookResponse>,
      callback: grpc.sendUnaryData<ContainerHookResponse>,
    ) => {
      const req = call.request;
      const hooks = options.hooks;
      if (!hooks || !hooks[req.hook]) {
        callback(null, { ok: true, detail: `Hook "${req.hook}" is no-op` });
        return;
      }
      if (!options.services) {
        callback(null, { ok: true, detail: `Hook "${req.hook}" acknowledged without attached services` });
        return;
      }
      Promise.resolve(
        hooks[req.hook]!({
          orgId: req.orgId,
          requestId: req.requestId,
          services: options.services,
          toVersion: req.toVersion ?? options.manifest.version,
          ...(req.fromVersion ? { fromVersion: req.fromVersion } : {}),
        }),
      ).then(
        () => {
          callback(null, { ok: true });
        },
        (err: unknown) => {
          callback({ code: grpc.status.INTERNAL, message: err instanceof Error ? err.message : String(err) }, null);
        },
      );
    },
  });

  server.addService(HEALTH_DEF, {
    Check: (
      _call: grpc.ServerUnaryCall<ContainerHealthRequest, ContainerHealthResponse>,
      callback: grpc.sendUnaryData<ContainerHealthResponse>,
    ) => {
      if (options.hooks?.healthCheck && options.services) {
        Promise.resolve(
          options.hooks.healthCheck({
            orgId: 'health',
            requestId: 'health',
            services: options.services,
            toVersion: options.manifest.version,
          }),
        ).then(
          (res) => {
            callback(null, {
              status: res.healthy ? 'SERVING' : 'NOT_SERVING',
              ...(res.detail ? { detail: res.detail } : {}),
            });
          },
          (err: unknown) => {
            callback(null, { status: 'NOT_SERVING', detail: err instanceof Error ? err.message : String(err) });
          },
        );
        return;
      }
      callback(null, { status: 'SERVING', detail: `${options.manifest.name}@${options.manifest.version}` });
    },
  });

  const bindAddress = options.bindAddress ?? '127.0.0.1:0';
  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync(bindAddress, grpc.ServerCredentials.createInsecure(), (err, boundPort) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(boundPort);
    });
  });

  const host = bindAddress.split(':')[0] ?? '127.0.0.1';
  return {
    address: `${host}:${String(port)}`,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        server.tryShutdown(() => {
          resolve();
        });
      }),
  };
}

export interface ContainerPluginGrpcClient {
  invoke<TOutput = unknown>(method: string, input: unknown, context: CapabilityInvocationContext): Promise<TOutput>;
  runHook(req: ContainerHookRequest): Promise<ContainerHookResponse>;
  healthCheck(): Promise<ContainerHealthResponse>;
  close(): void;
}

/** Creates a typed `@grpc/grpc-js` client targeting a container plugin server. */
export function createContainerPluginGrpcClient(address: string): ContainerPluginGrpcClient {
  const client = new grpc.Client(address, grpc.credentials.createInsecure());

  const unary = <TReq, TRes>(path: string, req: TReq): Promise<TRes> =>
    new Promise<TRes>((resolve, reject) => {
      client.makeUnaryRequest(path, jsonSerialize, jsonDeserialize, req, (err, res) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(res as TRes);
      });
    });

  return {
    async invoke<TOutput = unknown>(method: string, input: unknown, context: CapabilityInvocationContext) {
      const res = await unary<ContainerInvokeRequest, ContainerInvokeResponse>(
        '/fasrun.plugin.v1.CapabilityExecutor/Invoke',
        { method, input, context },
      );
      return res.output as TOutput;
    },
    runHook: (req) =>
      unary<ContainerHookRequest, ContainerHookResponse>('/fasrun.plugin.v1.PluginLifecycle/RunHook', req),
    healthCheck: () =>
      unary<ContainerHealthRequest, ContainerHealthResponse>('/grpc.health.v1.Health/Check', { service: '' }),
    close: () => {
      client.close();
    },
  };
}

export type PlatformServiceGrpcCall = (
  service: PluginPlatformServiceName,
  operation: string,
  payload: unknown,
) => Promise<unknown>;

/**
 * 11-platform-service client bridge for container plugins talking back to the Fasrun host over gRPC.
 * Blocks plaintext secret access inside the container process (gateway substitutes secretRef on outbound).
 */
export function createPlatformServicesGrpcBridge(
  call: PlatformServiceGrpcCall,
  options: { readonly schema?: string; readonly quotaBytes?: number; readonly caller?: PluginCallerContext } = {},
): PluginPlatformServices {
  const caller: PluginCallerContext = options.caller ?? {
    orgId: 'org_container',
    principalId: 'container_plugin',
    roles: [],
    grantedPermissions: [],
  };

  return {
    config: {
      get: async <T = unknown>(key: string, scope: { orgId: string; teamId?: string; projectId?: string }) =>
        (await call('config', 'get', { key, scope })) as T | undefined,
      getAll: async (scope) => (await call('config', 'getAll', { scope })) as Readonly<Record<string, unknown>>,
    },
    secrets: {
      getSecretRef: async (name) => {
        const res = await call('secrets', 'getSecretRef', { name });
        return typeof res === 'string' ? res : `{{secret:${name}}}`;
      },
      getPlaintext: (name) =>
        Promise.reject(
          new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Container plugins cannot read plaintext secret "${name}"; pass secretRef via outbound secretHeaders`,
            { secretName: name, problemCode: 'plugin.secret_plaintext_forbidden' },
          ),
        ),
    },
    logger: {
      debug: (message, fields) => {
        void call('logger', 'debug', { message, fields });
      },
      info: (message, fields) => {
        void call('logger', 'info', { message, fields });
      },
      warn: (message, fields) => {
        void call('logger', 'warn', { message, fields });
      },
      error: (message, fields) => {
        void call('logger', 'error', { message, fields });
      },
    },
    telemetry: {
      recordMetric: (name, value, attributes) => {
        void call('telemetry', 'recordMetric', { name, value, attributes });
      },
      recordSpan: (name, durationMs, attributes) => {
        void call('telemetry', 'recordSpan', { name, durationMs, attributes });
      },
    },
    database: {
      schema: options.schema ?? 'plugin_container',
      putRecord: async (orgId, collection, id, record) => {
        await call('database', 'putRecord', { orgId, collection, id, record });
      },
      getRecord: async (orgId, collection, id) =>
        (await call('database', 'getRecord', { orgId, collection, id })) as
          Readonly<Record<string, unknown>> | undefined,
      listRecords: async (orgId, collection) =>
        (await call('database', 'listRecords', { orgId, collection })) as readonly Readonly<Record<string, unknown>>[],
      deleteRecord: async (orgId, collection, id) =>
        Boolean(await call('database', 'deleteRecord', { orgId, collection, id })),
    },
    fileStorage: {
      quotaBytes: options.quotaBytes ?? 0,
      put: async (relativeKey, data) => {
        await call('fileStorage', 'put', {
          relativeKey,
          contentBase64: Buffer.from(data).toString('base64'),
        });
      },
      get: async (relativeKey) => {
        const res = (await call('fileStorage', 'get', { relativeKey })) as
          { readonly contentBase64: string } | undefined;
        return res ? new Uint8Array(Buffer.from(res.contentBase64, 'base64')) : undefined;
      },
      delete: async (relativeKey) => Boolean(await call('fileStorage', 'delete', { relativeKey })),
      getUsageBytes: async () => Number(await call('fileStorage', 'getUsageBytes', {})),
    },
    dataRef: {
      write: async (input) =>
        (await call('dataRef', 'write', input)) as Awaited<ReturnType<PluginPlatformServices['dataRef']['write']>>,
      read: async (input) =>
        (await call('dataRef', 'read', input)) as Awaited<ReturnType<PluginPlatformServices['dataRef']['read']>>,
    },
    auth: {
      getCaller: () => caller,
      hasPermission: async (permissionCode) => Boolean(await call('auth', 'hasPermission', { permissionCode })),
    },
    audit: {
      record: async (input) =>
        (await call('audit', 'record', input)) as {
          readonly id: string;
          readonly actorId: string;
          readonly action: string;
        },
    },
    events: {
      publish: async (topic, payload, orgId) => {
        await call('events', 'publish', { topic, payload, orgId });
      },
      subscribe: (topic, handler) => {
        void call('events', 'subscribe', { topic, hasHandler: Boolean(handler) });
        return () => undefined;
      },
    },
    outbound: {
      fetch: async (request) =>
        (await call('outbound', 'fetch', request)) as Awaited<ReturnType<PluginPlatformServices['outbound']['fetch']>>,
    },
  };
}
