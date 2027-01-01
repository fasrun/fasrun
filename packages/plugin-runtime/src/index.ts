export {
  createCapabilityRegistry,
  parseContractMajor,
  type ContractTransitionAdapter,
  type DeprecationNoticeSummary,
  type ExtendedCapabilityRegistry,
} from './capability-registry.js';
export {
  createPluginLifecycleManager,
  type InstalledPluginBundle,
  type ManagedPluginRecord,
  type PluginLifecycleManager,
  type PluginLifecycleManagerOptions,
  type UpgradeResult,
} from './lifecycle-manager.js';
export {
  computeContentSha256,
  diffPluginPermissions,
  isVersionCompatible,
  parsePluginManifest,
  PluginCapabilityDeclarationSchema,
  PluginConfigFieldDeclarationSchema,
  PluginIntegrityDeclarationSchema,
  PluginManifestSchema,
  PluginPackageCompositionSchema,
  PluginPermissionPointDeclarationSchema,
  PluginPermissionsDeclarationSchema,
  signPluginDigest,
  verifyPluginIntegrity,
  type PluginPermissionDiff,
} from './manifest.js';
export {
  createContainerPluginRunner,
  startLocalContainerPluginServer,
  type ContainerPluginRunnerOptions,
  type LocalContainerPluginServer,
} from './runners/container-runner.js';
export {
  createInProcessPluginRunner,
  type InProcessMethodHandler,
  type InProcessPluginRunnerOptions,
  type PluginRuntimeRunner,
} from './runners/in-process-runner.js';
export {
  buildTestWasmModule,
  createWasmSandboxPluginRunner,
  type WasmPluginRunnerStatus,
  type WasmSandboxPluginRunner,
  type WasmSandboxRunnerOptions,
} from './runners/wasm-sandbox-runner.js';
export * from './dependencies.js';
export * from './circuit-breaker.js';
export { validSettings } from './manifest.js';
