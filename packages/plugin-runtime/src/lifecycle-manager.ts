import { DependencyGraph } from './dependencies.js';
// Plugin lifecycle manager: install/enable/start/stop/disable/uninstall round-trip, hook timeouts,
// failure state preservation + audit, and atomic upgrade with automatic rollback & additive config/permission merge (SF-9 T001, D-1, R-platform-023.S2, TC-PLG-004, TC-PLG-005).
import type {
  CapabilityRegistry,
  PluginHookName,
  PluginLifecycleContext,
  PluginLifecycleHooks,
  PluginLifecycleState,
  PluginManifest,
  PluginPlatformServices,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { PluginRuntimeRunner } from './runners/in-process-runner.js';

export interface InstalledPluginBundle {
  readonly manifest: PluginManifest;
  readonly hooks: PluginLifecycleHooks;
  readonly runner: PluginRuntimeRunner;
  /** Optional backward-compatible DB schema migration callback executed during upgrade. */
  readonly runMigration?: (fromVersion: string, toVersion: string) => Promise<void>;
}

export interface ManagedPluginRecord {
  readonly pluginName: string;
  readonly version: string;
  readonly state: PluginLifecycleState;
  readonly runtimeMode: PluginManifest['runtimeMode'];
  readonly configValues: Readonly<Record<string, unknown>>;
  readonly grantedPermissionPoints: readonly string[];
  readonly businessDataPreserved: boolean;
}

export interface UpgradeResult {
  readonly upgraded: boolean;
  readonly rolledBack: boolean;
  readonly activeVersion: string;
  readonly failedStage?: 'stop' | 'migrate' | 'swap' | 'upgrade' | 'start' | 'health_check';
  readonly error?: string;
}

export interface PluginLifecycleManagerOptions {
  readonly orgId: string;
  readonly services: PluginPlatformServices;
  readonly registry: CapabilityRegistry;
  readonly hookTimeoutMs?: number;
}

export interface PluginLifecycleManager {
  startAll(pluginNames?: readonly string[], requestId?: string): Promise<ManagedPluginRecord[]>;
  getState(pluginName: string): ManagedPluginRecord | undefined;
  install(bundle: InstalledPluginBundle, requestId?: string): Promise<ManagedPluginRecord>;
  enable(pluginName: string, requestId?: string): Promise<ManagedPluginRecord>;
  start(pluginName: string, requestId?: string): Promise<ManagedPluginRecord>;
  stop(pluginName: string, requestId?: string): Promise<ManagedPluginRecord>;
  disable(pluginName: string, requestId?: string): Promise<ManagedPluginRecord>;
  uninstall(pluginName: string, requestId?: string): Promise<ManagedPluginRecord>;
  upgrade(pluginName: string, nextBundle: InstalledPluginBundle, requestId?: string): Promise<UpgradeResult>;
}

interface InternalEntry {
  bundle: InstalledPluginBundle;
  state: PluginLifecycleState;
  configValues: Record<string, unknown>;
  grantedPermissionPoints: Set<string>;
  businessDataPreserved: boolean;
}

async function runWithTimeout<T>(fn: () => Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new FasrunError(
          ErrorCodes.CONFLICT,
          `Plugin lifecycle hook "${label}" timed out after ${String(timeoutMs)}ms`,
          {
            hook: label,
            timeoutMs,
            problemCode: 'plugin.hook_timeout',
          },
        ),
      );
    }, timeoutMs);

    fn().then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

function buildInitialConfig(manifest: PluginManifest): Record<string, unknown> {
  const cfg: Record<string, unknown> = {};
  for (const field of manifest.configSchema) {
    if (field.defaultValue !== undefined) cfg[field.key] = field.defaultValue;
  }
  return cfg;
}

/** Additively merges next version config defaults without deleting existing keys (tech plan 2.5). */
function mergeConfigAdditively(
  existing: Readonly<Record<string, unknown>>,
  nextManifest: PluginManifest,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...existing };
  for (const field of nextManifest.configSchema) {
    if (!(field.key in merged) && field.defaultValue !== undefined) {
      merged[field.key] = field.defaultValue;
    }
  }
  return merged;
}

export function createPluginLifecycleManager(options: PluginLifecycleManagerOptions): PluginLifecycleManager {
  const { orgId, services, registry } = options;
  const hookTimeoutMs = options.hookTimeoutMs ?? 2_000;
  const entries = new Map<string, InternalEntry>();

  const graph = (candidate?: PluginManifest) =>
    new DependencyGraph([
      ...Array.from(entries.values(), (e) => ({ ...e.bundle.manifest, state: e.state })),
      ...(candidate ? [candidate] : []),
    ]);
  const validate = (candidate: PluginManifest) =>
    graph(candidate).order([
      candidate.name,
      ...Array.from(entries.values())
        .filter((e) => e.state === 'running' || e.state === 'enabled')
        .map((e) => e.bundle.manifest.name),
    ]);
  const snapshot = (entry: InternalEntry): ManagedPluginRecord => ({
    pluginName: entry.bundle.manifest.name,
    version: entry.bundle.manifest.version,
    state: entry.state,
    runtimeMode: entry.bundle.manifest.runtimeMode,
    configValues: { ...entry.configValues },
    grantedPermissionPoints: [...entry.grantedPermissionPoints],
    businessDataPreserved: entry.businessDataPreserved,
  });

  const requireEntry = (pluginName: string): InternalEntry => {
    const found = entries.get(pluginName);
    if (!found) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, `Plugin "${pluginName}" is not installed`, {
        pluginName,
        problemCode: 'plugin.not_installed',
      });
    }
    return found;
  };

  const makeHookContext = (entry: InternalEntry, requestId: string): PluginLifecycleContext => ({
    orgId,
    requestId,
    services,
    toVersion: entry.bundle.manifest.version,
  });

  const invokeHook = async (
    bundle: InstalledPluginBundle,
    hookName: PluginHookName,
    ctx: PluginLifecycleContext,
  ): Promise<void> => {
    if (!bundle.hooks[hookName]) return;
    await runWithTimeout(() => bundle.hooks[hookName]!(ctx), hookTimeoutMs, `${bundle.manifest.name}.${hookName}`);
  };

  const registerCapabilitiesFor = (bundle: InstalledPluginBundle): void => {
    for (const cap of bundle.manifest.capabilities) {
      registry.registerCapability({
        pluginName: bundle.manifest.name,
        pluginVersion: bundle.manifest.version,
        capabilityId: cap.capabilityId,
        extensionPoint: cap.extensionPoint,
        contractVersion: cap.contractVersion ?? '1.0',
        invoke: (method, input, context) => bundle.runner.invoke(method, input, context),
      });
    }
  };

  return {
    async startAll(names, requestId) {
      const result: ManagedPluginRecord[] = [];
      for (const name of graph().order(names ? [...names] : undefined)) {
        const e = requireEntry(name);
        if (e.state !== 'running') {
          if (e.state !== 'enabled') await this.enable(name, requestId);
          result.push(await this.start(name, requestId));
        } else result.push(snapshot(e));
      }
      return result;
    },
    getState(pluginName) {
      const entry = entries.get(pluginName);
      return entry ? snapshot(entry) : undefined;
    },

    async install(bundle, requestId = newId('req')) {
      validate(bundle.manifest);
      const ctx: PluginLifecycleContext = { orgId, requestId, services, toVersion: bundle.manifest.version };
      try {
        await invokeHook(bundle, 'install', ctx);
      } catch (err) {
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.install_failed',
          requestId,
          details: { pluginName: bundle.manifest.name, version: bundle.manifest.version, error: String(err) },
        });
        throw err;
      }
      const entry: InternalEntry = {
        bundle,
        state: 'installed',
        configValues: buildInitialConfig(bundle.manifest),
        grantedPermissionPoints: new Set(bundle.manifest.permissionPoints.map((p) => p.code)),
        businessDataPreserved: true,
      };
      entries.set(bundle.manifest.name, entry);
      await services.audit.record({
        orgId,
        action: 'plugin.lifecycle.installed',
        requestId,
        details: { pluginName: bundle.manifest.name, version: bundle.manifest.version },
      });
      return snapshot(entry);
    },

    async enable(pluginName, requestId = newId('req')) {
      const entry = requireEntry(pluginName);
      graph().order([pluginName]);
      const prevState = entry.state;
      try {
        await invokeHook(entry.bundle, 'enable', makeHookContext(entry, requestId));
        registerCapabilitiesFor(entry.bundle);
        entry.state = 'enabled';
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.enabled',
          requestId,
          details: { pluginName, version: entry.bundle.manifest.version },
        });
        return snapshot(entry);
      } catch (err) {
        entry.state = prevState;
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.enable_failed',
          requestId,
          details: { pluginName, preservedState: prevState, error: String(err) },
        });
        throw err;
      }
    },

    async start(pluginName, requestId = newId('req')) {
      const entry = requireEntry(pluginName);
      graph().order([pluginName]);
      const prevState = entry.state;
      try {
        await invokeHook(entry.bundle, 'start', makeHookContext(entry, requestId));
        entry.state = 'running';
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.started',
          requestId,
          details: { pluginName, version: entry.bundle.manifest.version },
        });
        return snapshot(entry);
      } catch (err) {
        entry.state = prevState;
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.start_failed',
          requestId,
          details: { pluginName, preservedState: prevState, error: String(err) },
        });
        throw err;
      }
    },

    async stop(pluginName, requestId = newId('req')) {
      const entry = requireEntry(pluginName);
      graph().guardRemoval(pluginName);
      const prevState = entry.state;
      try {
        await invokeHook(entry.bundle, 'stop', makeHookContext(entry, requestId));
        entry.state = 'stopped';
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.stopped',
          requestId,
          details: { pluginName, version: entry.bundle.manifest.version },
        });
        return snapshot(entry);
      } catch (err) {
        entry.state = prevState;
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.stop_failed',
          requestId,
          details: { pluginName, preservedState: prevState, error: String(err) },
        });
        throw err;
      }
    },

    async disable(pluginName, requestId = newId('req')) {
      const entry = requireEntry(pluginName);
      graph().guardRemoval(pluginName);
      const prevState = entry.state;
      try {
        await invokeHook(entry.bundle, 'disable', makeHookContext(entry, requestId));
        registry.unregisterPluginCapabilities(pluginName);
        entry.state = 'disabled';
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.disabled',
          requestId,
          details: { pluginName, version: entry.bundle.manifest.version },
        });
        return snapshot(entry);
      } catch (err) {
        entry.state = prevState;
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.disable_failed',
          requestId,
          details: { pluginName, preservedState: prevState, error: String(err) },
        });
        throw err;
      }
    },

    async uninstall(pluginName, requestId = newId('req')) {
      const entry = requireEntry(pluginName);
      graph().guardRemoval(pluginName);
      const prevState = entry.state;
      try {
        await invokeHook(entry.bundle, 'uninstall', makeHookContext(entry, requestId));
        registry.unregisterPluginCapabilities(pluginName);
        await entry.bundle.runner.stop();
        entry.state = 'uninstalled';
        // Tech plan 2.5: uninstall MUST preserve plugin business data until explicit admin cleanup
        entry.businessDataPreserved = true;
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.uninstalled',
          requestId,
          details: { pluginName, version: entry.bundle.manifest.version, businessDataPreserved: true },
        });
        return snapshot(entry);
      } catch (err) {
        entry.state = prevState;
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.uninstall_failed',
          requestId,
          details: { pluginName, preservedState: prevState, error: String(err) },
        });
        throw err;
      }
    },

    async upgrade(pluginName, nextBundle, requestId = newId('req')) {
      const entry = requireEntry(pluginName);
      validate(nextBundle.manifest);
      const previousBundle = entry.bundle;
      const previousConfig = { ...entry.configValues };
      const previousPermissions = new Set(entry.grantedPermissionPoints);
      const fromVersion = previousBundle.manifest.version;
      const toVersion = nextBundle.manifest.version;
      const wasRunning = entry.state === 'running';

      const rollback = async (
        failedStage: NonNullable<UpgradeResult['failedStage']>,
        err: unknown,
      ): Promise<UpgradeResult> => {
        entry.bundle = previousBundle;
        entry.configValues = previousConfig;
        entry.grantedPermissionPoints = previousPermissions;
        registry.unregisterPluginCapabilities(pluginName);
        registerCapabilitiesFor(previousBundle);
        if (wasRunning) {
          const rollbackCtx: PluginLifecycleContext = { orgId, requestId, services, toVersion: fromVersion };
          await invokeHook(previousBundle, 'start', rollbackCtx).catch(() => undefined);
          entry.state = 'running';
        }
        await services.audit.record({
          orgId,
          action: 'plugin.lifecycle.upgrade_rolled_back',
          requestId,
          details: { pluginName, fromVersion, toVersion, failedStage, error: String(err) },
        });
        return {
          upgraded: false,
          rolledBack: true,
          activeVersion: fromVersion,
          failedStage,
          error: err instanceof Error ? err.message : String(err),
        };
      };

      // Step 1: stop old version
      try {
        await invokeHook(previousBundle, 'stop', { orgId, requestId, services, toVersion: fromVersion });
        entry.state = 'stopped';
      } catch (err) {
        return rollback('stop', err);
      }

      // Step 2: backward-compatible schema migration (expand-before-contract)
      try {
        if (nextBundle.runMigration) {
          await runWithTimeout(
            () => nextBundle.runMigration!(fromVersion, toVersion),
            hookTimeoutMs,
            `${pluginName}.migrate`,
          );
        }
      } catch (err) {
        return rollback('migrate', err);
      }

      // Step 3: swap artifact & additively merge config and permissions
      try {
        entry.bundle = nextBundle;
        entry.configValues = mergeConfigAdditively(previousConfig, nextBundle.manifest);
        for (const p of nextBundle.manifest.permissionPoints) {
          entry.grantedPermissionPoints.add(p.code);
        }
        registry.unregisterPluginCapabilities(pluginName);
        registerCapabilitiesFor(nextBundle);
      } catch (err) {
        return rollback('swap', err);
      }

      // Step 4: run upgrade hook
      try {
        await invokeHook(nextBundle, 'upgrade', { orgId, requestId, services, fromVersion, toVersion });
      } catch (err) {
        return rollback('upgrade', err);
      }

      // Step 5: start new version
      try {
        await invokeHook(nextBundle, 'start', { orgId, requestId, services, fromVersion, toVersion });
        entry.state = 'running';
      } catch (err) {
        return rollback('start', err);
      }

      // Step 6: post-start health check
      try {
        const hookHealth = nextBundle.hooks.healthCheck
          ? await runWithTimeout(
              () => nextBundle.hooks.healthCheck!({ orgId, requestId, services, fromVersion, toVersion }),
              hookTimeoutMs,
              `${pluginName}.healthCheck`,
            )
          : await nextBundle.runner.healthCheck();
        if (!hookHealth.healthy) {
          return rollback(
            'health_check',
            new Error(hookHealth.detail ?? 'Post-upgrade health check returned unhealthy'),
          );
        }
      } catch (err) {
        return rollback('health_check', err);
      }

      await services.audit.record({
        orgId,
        action: 'plugin.lifecycle.upgraded',
        requestId,
        details: { pluginName, fromVersion, toVersion },
      });
      return { upgraded: true, rolledBack: false, activeVersion: toVersion };
    },
  };
}
