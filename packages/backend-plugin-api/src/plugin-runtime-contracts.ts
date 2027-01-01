// Third-party plugin runtime contracts: manifest, 3 execution modes, 11 unified platform services,
// capability registration/invocation model, and lifecycle hook definitions (SF-9 T001, D-1, R-platform-023).
import type { DataLabels } from '@fasrun/contracts-core';

export const PLUGIN_RUNTIME_MODES = ['in_process', 'wasm_sandbox', 'container'] as const;
export type PluginRuntimeMode = (typeof PLUGIN_RUNTIME_MODES)[number];

export const PLUGIN_LIFECYCLE_STATES = [
  'installed',
  'enabled',
  'running',
  'stopped',
  'disabled',
  'uninstalled',
] as const;
export type PluginLifecycleState = (typeof PLUGIN_LIFECYCLE_STATES)[number];

export const PLUGIN_HOOK_NAMES = ['install', 'uninstall', 'enable', 'disable', 'start', 'stop', 'upgrade'] as const;
export type PluginHookName = (typeof PLUGIN_HOOK_NAMES)[number];

export const PLUGIN_CONFIG_SCOPES = ['organization', 'team', 'project', 'platform'] as const;
export type PluginConfigScope = (typeof PLUGIN_CONFIG_SCOPES)[number];

export const CAPABILITY_DISPATCH_POLICIES = ['single', 'sequential'] as const;
export type CapabilityDispatchPolicy = (typeof CAPABILITY_DISPATCH_POLICIES)[number];

export interface PluginPackageComposition {
  readonly name: string;
  readonly role: 'common' | 'node' | 'react' | 'backend' | 'web' | 'backend-module' | 'web-module';
}

export interface PluginCapabilityDeclaration {
  readonly capabilityId: string;
  readonly extensionPoint: string;
  readonly contractVersion?: string;
  readonly methodMap: Readonly<Record<string, string>>;
  readonly config?: Readonly<Record<string, unknown>>;
}

export interface PluginConfigFieldDeclaration {
  readonly maxLength?: number;
  readonly key: string;
  readonly type: 'string' | 'secret' | 'number' | 'boolean' | 'enum' | 'string_array';
  readonly description: string;
  readonly required?: boolean;
  readonly defaultValue?: unknown;
  readonly enumValues?: readonly string[];
  readonly secret?: boolean;
  readonly scopes: readonly PluginConfigScope[];
  readonly overridable?: boolean;
}

export interface PluginPermissionPointDeclaration {
  readonly code: string;
  readonly displayName: string;
  readonly description: string;
  readonly suggestedRoles?: readonly string[];
}

export interface PluginPermissionsDeclaration {
  readonly platformServices: readonly PluginPlatformServiceName[];
  readonly dataCategories: readonly string[];
  readonly dataLabels: readonly string[];
  readonly outboundDomains: readonly string[];
  readonly fileStorageQuotaBytes: number;
  readonly publishEvents: readonly string[];
  readonly subscribeEvents: readonly string[];
  readonly registeredSteps: readonly string[];
  readonly extensionPoints: readonly string[];
}

export interface PluginIntegrityDeclaration {
  readonly contentSha256: string;
  readonly publisherSignature: string;
  readonly algorithm?: 'hmac-sha256' | 'ed25519';
}

export interface PluginManifest {
  readonly pluginDependencies?: Readonly<Record<string, string>>;
  readonly assistantTools?:
    | readonly {
        name: string;
        title: string;
        description: string;
        readOnly: boolean;
        requiredPermission?: string | undefined;
        capabilityId: string;
        method: string;
        categories?: readonly string[] | undefined;
      }[]
    | undefined;
  readonly settingsSections?: readonly {
    readonly key: string;
    readonly title: string;
    readonly description?: string;
    readonly scope: 'platform' | 'organization' | 'team';
    readonly permissionPoint?: string;
    readonly fieldKeys: readonly string[];
  }[];
  readonly externalOrigins?: readonly string[];
  readonly extensions?: readonly {
    readonly kind: string;
    readonly id?: string;
    readonly surface?: string;
    readonly path?: string;
    readonly group?: string;
    readonly semanticGroup?: string;
    readonly replacesBuiltInId?: string;
    readonly target?: string;
    readonly tabKey?: string;
    readonly card?: Readonly<Record<string, unknown>>;
    readonly label?: string;
    readonly title?: string;
    readonly requiredPermissions?: readonly string[];
  }[];
  readonly builtIn?: boolean;
  readonly name: string;
  readonly version: string;
  readonly publisher: string;
  readonly displayName?: string;
  readonly description?: string;
  readonly packages: readonly PluginPackageComposition[];
  readonly compatibility: {
    readonly fasrunVersionRange: string;
    readonly nodeVersionRange?: string;
  };
  readonly runtimeMode: PluginRuntimeMode;
  readonly capabilities: readonly PluginCapabilityDeclaration[];
  readonly configSchema: readonly PluginConfigFieldDeclaration[];
  readonly permissionPoints: readonly PluginPermissionPointDeclaration[];
  readonly permissions: PluginPermissionsDeclaration;
  readonly lifecycleHooks: readonly PluginHookName[];
  readonly integrity: PluginIntegrityDeclaration;
}

export const PLUGIN_PLATFORM_SERVICE_NAMES = [
  'config',
  'secrets',
  'logger',
  'telemetry',
  'database',
  'fileStorage',
  'dataRef',
  'auth',
  'audit',
  'events',
  'outbound',
] as const;
export type PluginPlatformServiceName = (typeof PLUGIN_PLATFORM_SERVICE_NAMES)[number];

export interface PluginConfigScopeContext {
  readonly orgId: string;
  readonly teamId?: string;
  readonly projectId?: string;
}

export interface PluginScopedConfigService {
  get<T = unknown>(key: string, scope: PluginConfigScopeContext): Promise<T | undefined>;
  getAll(scope: PluginConfigScopeContext): Promise<Readonly<Record<string, unknown>>>;
}

export interface PluginScopedSecretsService {
  /** Returns an opaque gateway reference handle (`{{secret:<name>}}`) usable in outbound requests without revealing plaintext. */
  getSecretRef(name: string): Promise<string>;
  /** Only available to in-process gateway adapters; MUST throw FORBIDDEN for wasm_sandbox and container plugins. */
  getPlaintext(name: string): Promise<string>;
}

export interface PluginScopedLoggerService {
  debug(message: string, fields?: Readonly<Record<string, unknown>>): void;
  info(message: string, fields?: Readonly<Record<string, unknown>>): void;
  warn(message: string, fields?: Readonly<Record<string, unknown>>): void;
  error(message: string, fields?: Readonly<Record<string, unknown>>): void;
}

export interface PluginScopedTelemetryService {
  recordMetric(name: string, value: number, attributes?: Readonly<Record<string, string>>): void;
  recordSpan(name: string, durationMs: number, attributes?: Readonly<Record<string, string>>): void;
}

export interface PluginScopedDatabaseService {
  readonly schema: string;
  /** Runs a tenant-isolated key-value/row operation strictly bound to `orgId` (never bypassing RLS). */
  putRecord(orgId: string, collection: string, id: string, record: Readonly<Record<string, unknown>>): Promise<void>;
  getRecord(orgId: string, collection: string, id: string): Promise<Readonly<Record<string, unknown>> | undefined>;
  listRecords(orgId: string, collection: string): Promise<readonly Readonly<Record<string, unknown>>[]>;
  deleteRecord(orgId: string, collection: string, id: string): Promise<boolean>;
}

export interface PluginScopedFileStorageService {
  readonly quotaBytes: number;
  put(relativeKey: string, data: Uint8Array): Promise<void>;
  get(relativeKey: string): Promise<Uint8Array | undefined>;
  delete(relativeKey: string): Promise<boolean>;
  getUsageBytes(): Promise<number>;
}

export interface PluginScopedDataRefService {
  write(input: {
    readonly orgId: string;
    readonly kind: string;
    readonly content: Uint8Array | string;
    readonly labels: DataLabels;
  }): Promise<{ readonly ref: string; readonly sha256: string; readonly sizeBytes: number }>;
  read(input: {
    readonly orgId: string;
    readonly ref: string;
    readonly requestId: string;
  }): Promise<{ readonly ref: string; readonly content: Uint8Array; readonly labels: DataLabels }>;
}

export interface PluginCallerContext {
  readonly orgId: string;
  readonly principalId: string;
  readonly memberId?: string;
  readonly roles: readonly string[];
  readonly grantedPermissions: readonly string[];
}

export interface PluginScopedAuthService {
  getCaller(): PluginCallerContext;
  hasPermission(permissionCode: string): Promise<boolean>;
}

export interface PluginScopedAuditService {
  record(input: {
    readonly orgId: string;
    readonly action: string;
    readonly requestId: string;
    readonly details?: Readonly<Record<string, unknown>>;
  }): Promise<{ readonly id: string; readonly actorId: string; readonly action: string }>;
}

export interface PluginScopedEventsService {
  publish(topic: string, payload: Readonly<Record<string, unknown>>, orgId: string): Promise<void>;
  subscribe(
    topic: string,
    handler: (event: {
      readonly topic: string;
      readonly orgId: string;
      readonly payload: Readonly<Record<string, unknown>>;
    }) => Promise<void> | void,
  ): () => void;
}

export interface PluginOutboundRequest {
  readonly url: string;
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly headers?: Readonly<Record<string, string>>;
  /** Header name -> secret name; substituted by the gateway outbound proxy without exposing plaintext to the plugin. */
  readonly secretHeaders?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeoutMs?: number;
}

export interface PluginOutboundResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyText: string;
}

export interface PluginScopedOutboundService {
  fetch(request: PluginOutboundRequest): Promise<PluginOutboundResponse>;
}

/** The 11 unified platform services provided identically across in-process, WASM sandbox, and container runtimes (tech plan 2.5). */
export interface PluginPlatformServices {
  readonly config: PluginScopedConfigService;
  readonly secrets: PluginScopedSecretsService;
  readonly logger: PluginScopedLoggerService;
  readonly telemetry: PluginScopedTelemetryService;
  readonly database: PluginScopedDatabaseService;
  readonly fileStorage: PluginScopedFileStorageService;
  readonly dataRef: PluginScopedDataRefService;
  readonly auth: PluginScopedAuthService;
  readonly audit: PluginScopedAuditService;
  readonly events: PluginScopedEventsService;
  readonly outbound: PluginScopedOutboundService;
}

export interface CapabilityInvocationContext {
  readonly orgId: string;
  readonly requestId: string;
  readonly caller: PluginCallerContext;
  readonly workId?: string;
  readonly stepId?: string;
}

export interface CapabilityRegistration {
  readonly pluginName: string;
  readonly pluginVersion: string;
  readonly capabilityId: string;
  readonly extensionPoint: string;
  readonly contractVersion: string;
  readonly invoke: (method: string, input: unknown, context: CapabilityInvocationContext) => Promise<unknown>;
}

export interface CapabilityRegistry {
  setExtensionPointPolicy(extensionPoint: string, policy: CapabilityDispatchPolicy): void;
  registerCapability(registration: CapabilityRegistration): void;
  unregisterCapability(extensionPoint: string, capabilityId: string): boolean;
  unregisterPluginCapabilities(pluginName: string): number;
  listCapabilities(extensionPoint?: string): readonly Omit<CapabilityRegistration, 'invoke'>[];
  invokeCapability<TOutput = unknown>(
    extensionPoint: string,
    capabilityId: string,
    method: string,
    input: unknown,
    context: CapabilityInvocationContext,
  ): Promise<TOutput>;
  invokeExtensionPoint<TOutput = unknown>(
    extensionPoint: string,
    method: string,
    input: unknown,
    context: CapabilityInvocationContext,
  ): Promise<readonly { readonly capabilityId: string; readonly result: TOutput }[]>;
}

export interface PluginLifecycleContext {
  readonly orgId: string;
  readonly requestId: string;
  readonly services: PluginPlatformServices;
  readonly fromVersion?: string;
  readonly toVersion: string;
}

export interface PluginLifecycleHooks {
  install?(ctx: PluginLifecycleContext): Promise<void>;
  uninstall?(ctx: PluginLifecycleContext): Promise<void>;
  enable?(ctx: PluginLifecycleContext): Promise<void>;
  disable?(ctx: PluginLifecycleContext): Promise<void>;
  start?(ctx: PluginLifecycleContext): Promise<void>;
  stop?(ctx: PluginLifecycleContext): Promise<void>;
  upgrade?(ctx: PluginLifecycleContext): Promise<void>;
  healthCheck?(ctx: PluginLifecycleContext): Promise<{ readonly healthy: boolean; readonly detail?: string }>;
}
