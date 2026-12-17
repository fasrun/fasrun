// Apache-2.0 WebAssembly sandbox plugin SDK (SF-9 T002, D-2, R-platform-024):
// Extism-compatible `fasrun:host/v1` host function declarations, linear memory bridge,
// 11-platform-service client, and plugin definition/test helpers.
import type {
  CapabilityInvocationContext,
  PluginCallerContext,
  PluginLifecycleHooks,
  PluginManifest,
  PluginPlatformServiceName,
  PluginPlatformServices,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export const FASRUN_WASM_HOST_NAMESPACE = 'fasrun:host/v1' as const;
export const FASRUN_WASM_ABI_MAJOR = 1 as const;

export interface WasmHostFunctionSpec {
  readonly name: string;
  readonly service: PluginPlatformServiceName;
  readonly params: readonly ('i32' | 'i64')[];
  readonly results: readonly ('i32' | 'i64')[];
  readonly description: string;
}

/**
 * Canonical Extism-compatible host functions exported by the Fasrun WASM runner container
 * (`fasrun:host/v1`). Each function exchanges JSON payloads via linear memory offset/length pairs.
 */
export const FASRUN_WASM_HOST_FUNCTIONS: readonly WasmHostFunctionSpec[] = [
  {
    name: 'fasrun_config_get',
    service: 'config',
    params: ['i64'],
    results: ['i64'],
    description: 'Resolve hierarchical org->team->project plugin configuration value',
  },
  {
    name: 'fasrun_secret_resolve_ref',
    service: 'secrets',
    params: ['i64'],
    results: ['i64'],
    description: 'Return opaque secretRef handle for gateway substitution (never returns plaintext in sandbox)',
  },
  {
    name: 'fasrun_log_write',
    service: 'logger',
    params: ['i64'],
    results: ['i32'],
    description: 'Emit redacted structured plugin log record',
  },
  {
    name: 'fasrun_telemetry_emit',
    service: 'telemetry',
    params: ['i64'],
    results: ['i32'],
    description: 'Record plugin-scoped metric or span attribute',
  },
  {
    name: 'fasrun_db_query',
    service: 'database',
    params: ['i64'],
    results: ['i64'],
    description: 'Execute org-RLS-enforced operation in plugin-owned schema',
  },
  {
    name: 'fasrun_storage_op',
    service: 'fileStorage',
    params: ['i64'],
    results: ['i64'],
    description: 'Read/write/delete isolated plugin file storage within quota',
  },
  {
    name: 'fasrun_dataref_resolve',
    service: 'dataRef',
    params: ['i64'],
    results: ['i64'],
    description: 'Create or read audited immutable DataRef constrained by manifest permissions',
  },
  {
    name: 'fasrun_auth_check',
    service: 'auth',
    params: ['i64'],
    results: ['i32'],
    description: 'Evaluate caller identity and custom permission point grant',
  },
  {
    name: 'fasrun_audit_record',
    service: 'audit',
    params: ['i64'],
    results: ['i32'],
    description: 'Append plugin-actor audit event',
  },
  {
    name: 'fasrun_event_dispatch',
    service: 'events',
    params: ['i64'],
    results: ['i32'],
    description: 'Publish or subscribe to manifest-declared CloudEvents topics',
  },
  {
    name: 'fasrun_outbound_fetch',
    service: 'outbound',
    params: ['i64'],
    results: ['i64'],
    description: 'Send allowlisted HTTP request through gateway with secretRef header injection',
  },
] as const;

export interface WasmMemorySlice {
  readonly offset: number;
  readonly length: number;
}

/**
 * Deterministic UTF-8/JSON linear memory allocator & codec for WASM sandbox guests and local tests.
 */
export class WasmMemoryBridge {
  private readonly buffer: Uint8Array;
  private cursor = 0;
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  constructor(byteLength = 64 * 1024) {
    this.buffer = new Uint8Array(byteLength);
  }

  get capacity(): number {
    return this.buffer.byteLength;
  }

  get usedBytes(): number {
    return this.cursor;
  }

  writeJson(value: unknown): WasmMemorySlice {
    const encoded = this.encoder.encode(JSON.stringify(value));
    if (this.cursor + encoded.byteLength > this.buffer.byteLength) {
      throw new FasrunError(ErrorCodes.CONFLICT, 'WASM linear memory bridge capacity exceeded', {
        requested: encoded.byteLength,
        remaining: this.buffer.byteLength - this.cursor,
        problemCode: 'plugin.wasm_memory_bridge_overflow',
      });
    }
    const offset = this.cursor;
    this.buffer.set(encoded, offset);
    this.cursor += encoded.byteLength;
    return { offset, length: encoded.byteLength };
  }

  readJson<T = unknown>(slice: WasmMemorySlice): T {
    const view = this.buffer.subarray(slice.offset, slice.offset + slice.length);
    return JSON.parse(this.decoder.decode(view)) as T;
  }

  reset(): void {
    this.cursor = 0;
  }
}

export type WasmHostCallDispatcher = (fnName: string, payload: unknown) => Promise<unknown>;

export interface WasmHostClientOptions {
  readonly schema?: string;
  readonly quotaBytes?: number;
  readonly caller?: PluginCallerContext;
}

/**
 * Typed client for all 11 Fasrun platform services invoked over the WASM host bridge.
 * Enforces the sandbox zero-plaintext-secret invariant on the guest side as well.
 */
export function createWasmHostServicesClient(
  dispatch: WasmHostCallDispatcher,
  options: WasmHostClientOptions = {},
): PluginPlatformServices {
  const caller: PluginCallerContext = options.caller ?? {
    orgId: 'org_guest',
    principalId: 'guest',
    roles: [],
    grantedPermissions: [],
  };

  return {
    config: {
      get: async <T = unknown>(key: string, scope: { orgId: string; teamId?: string; projectId?: string }) =>
        (await dispatch('fasrun_config_get', { op: 'get', key, scope })) as T | undefined,
      getAll: async (scope) =>
        (await dispatch('fasrun_config_get', { op: 'getAll', scope })) as Readonly<Record<string, unknown>>,
    },
    secrets: {
      getSecretRef: async (name) => {
        const res = await dispatch('fasrun_secret_resolve_ref', { name });
        return typeof res === 'string' ? res : `{{secret:${name}}}`;
      },
      getPlaintext: (name) =>
        Promise.reject(
          new FasrunError(
            ErrorCodes.FORBIDDEN,
            `WASM sandbox plugins cannot read plaintext secret "${name}"; pass secretRef via outbound secretHeaders`,
            { secretName: name, problemCode: 'plugin.secret_plaintext_forbidden' },
          ),
        ),
    },
    logger: {
      debug: (message, fields) => {
        void dispatch('fasrun_log_write', { level: 'debug', message, fields });
      },
      info: (message, fields) => {
        void dispatch('fasrun_log_write', { level: 'info', message, fields });
      },
      warn: (message, fields) => {
        void dispatch('fasrun_log_write', { level: 'warn', message, fields });
      },
      error: (message, fields) => {
        void dispatch('fasrun_log_write', { level: 'error', message, fields });
      },
    },
    telemetry: {
      recordMetric: (name, value, attributes) => {
        void dispatch('fasrun_telemetry_emit', { kind: 'metric', name, value, attributes });
      },
      recordSpan: (name, durationMs, attributes) => {
        void dispatch('fasrun_telemetry_emit', { kind: 'span', name, durationMs, attributes });
      },
    },
    database: {
      schema: options.schema ?? 'plugin_guest',
      putRecord: async (orgId, collection, id, record) => {
        await dispatch('fasrun_db_query', { op: 'putRecord', orgId, collection, id, record });
      },
      getRecord: async (orgId, collection, id) =>
        (await dispatch('fasrun_db_query', { op: 'getRecord', orgId, collection, id })) as
          Readonly<Record<string, unknown>> | undefined,
      listRecords: async (orgId, collection) =>
        (await dispatch('fasrun_db_query', { op: 'listRecords', orgId, collection })) as readonly Readonly<
          Record<string, unknown>
        >[],
      deleteRecord: async (orgId, collection, id) =>
        Boolean(await dispatch('fasrun_db_query', { op: 'deleteRecord', orgId, collection, id })),
    },
    fileStorage: {
      quotaBytes: options.quotaBytes ?? 0,
      put: async (relativeKey, data) => {
        await dispatch('fasrun_storage_op', {
          op: 'put',
          relativeKey,
          contentBase64: Buffer.from(data).toString('base64'),
        });
      },
      get: async (relativeKey) => {
        const res = (await dispatch('fasrun_storage_op', { op: 'get', relativeKey })) as
          { readonly contentBase64: string } | undefined;
        return res ? new Uint8Array(Buffer.from(res.contentBase64, 'base64')) : undefined;
      },
      delete: async (relativeKey) => Boolean(await dispatch('fasrun_storage_op', { op: 'delete', relativeKey })),
      getUsageBytes: async () => Number(await dispatch('fasrun_storage_op', { op: 'getUsageBytes' })),
    },
    dataRef: {
      write: async (input) =>
        (await dispatch('fasrun_dataref_resolve', { op: 'write', input })) as Awaited<
          ReturnType<PluginPlatformServices['dataRef']['write']>
        >,
      read: async (input) =>
        (await dispatch('fasrun_dataref_resolve', { op: 'read', input })) as Awaited<
          ReturnType<PluginPlatformServices['dataRef']['read']>
        >,
    },
    auth: {
      getCaller: () => caller,
      hasPermission: async (permissionCode) => Boolean(await dispatch('fasrun_auth_check', { permissionCode })),
    },
    audit: {
      record: async (input) =>
        (await dispatch('fasrun_audit_record', input)) as {
          readonly id: string;
          readonly actorId: string;
          readonly action: string;
        },
    },
    events: {
      publish: async (topic, payload, orgId) => {
        await dispatch('fasrun_event_dispatch', { op: 'publish', topic, payload, orgId });
      },
      subscribe: (topic, handler) => {
        void dispatch('fasrun_event_dispatch', { op: 'subscribe', topic, hasHandler: Boolean(handler) });
        return () => undefined;
      },
    },
    outbound: {
      fetch: async (request) =>
        (await dispatch('fasrun_outbound_fetch', request)) as Awaited<
          ReturnType<PluginPlatformServices['outbound']['fetch']>
        >,
    },
  };
}

export type WasmPluginMethodHandler = (
  input: unknown,
  context: CapabilityInvocationContext,
  services: PluginPlatformServices,
) => unknown;

export interface WasmPluginDefinition {
  readonly manifest: PluginManifest;
  readonly methods: Readonly<Record<string, WasmPluginMethodHandler>>;
  readonly hooks?: PluginLifecycleHooks;
}

export interface CompiledWasmPluginHandle {
  readonly manifest: PluginManifest;
  readonly hooks: PluginLifecycleHooks;
  invoke(
    method: string,
    input: unknown,
    context: CapabilityInvocationContext,
    services: PluginPlatformServices,
  ): Promise<unknown>;
}

/** Defines a WASM sandbox plugin with validated manifest mode and typed capability handlers. */
export function defineWasmPlugin(definition: WasmPluginDefinition): CompiledWasmPluginHandle {
  if (definition.manifest.runtimeMode !== 'wasm_sandbox') {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `defineWasmPlugin requires runtimeMode="wasm_sandbox", got "${definition.manifest.runtimeMode}"`,
      { runtimeMode: definition.manifest.runtimeMode, problemCode: 'plugin.sdk_wasm_mode_mismatch' },
    );
  }
  return {
    manifest: definition.manifest,
    hooks: definition.hooks ?? {},
    async invoke(method, input, context, services) {
      const handler = definition.methods[method];
      if (!handler) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `WASM plugin method "${method}" is not exported`, {
          pluginName: definition.manifest.name,
          method,
          problemCode: 'plugin.method_not_found',
        });
      }
      return await Promise.resolve(handler(input, context, services));
    },
  };
}

const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00] as const;

/** Validates that a compiled binary begins with the WebAssembly v1 magic header `\0asm\x01\0\0\0`. */
export function validateWasmBinaryHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < WASM_MAGIC.length) return false;
  return WASM_MAGIC.every((b, idx) => bytes[idx] === b);
}

/** Builds a minimal valid WebAssembly v1 module exporting `add(i32, i32) -> i32` for SDK build/test scaffolding. */
export function buildMinimalWasmModule(): Uint8Array {
  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    // Type section: 1 type (i32, i32) -> i32
    0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
    // Function section: 1 func -> type 0
    0x03, 0x02, 0x01, 0x00,
    // Export section: "add" -> func 0
    0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,
    // Code section: local.get 0; local.get 1; i32.add; end
    0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b,
  ]);
}
