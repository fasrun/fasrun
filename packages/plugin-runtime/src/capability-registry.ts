import { PluginCircuitBreaker, type CircuitOptions } from './circuit-breaker.js';
// Unified Capability Registry: register, unregister, invoke, multi-implementer dispatch, and contract transition adapters (SF-9 T001, D-1, R-platform-023, TC-PLG-009).
import type {
  CapabilityDispatchPolicy,
  CapabilityInvocationContext,
  CapabilityRegistration,
  CapabilityRegistry,
} from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export interface ContractTransitionAdapter {
  readonly extensionPoint: string;
  readonly fromContractVersion: string;
  readonly toContractVersion: string;
  readonly deprecationEndVersion: string;
  readonly adaptInput?: (method: string, input: unknown) => unknown;
  readonly adaptOutput?: (method: string, output: unknown) => unknown;
}

export interface DeprecationNoticeSummary {
  readonly deprecated: boolean;
  readonly extensionPoint?: string;
  readonly pluginContractVersion?: string;
  readonly currentContractVersion?: string;
  readonly deprecationEndVersion?: string;
  readonly message?: string;
}

export interface ExtendedCapabilityRegistry extends CapabilityRegistry {
  getPluginHealth: PluginCircuitBreaker['getPluginHealth'];
  registerContractTransitionAdapter(adapter: ContractTransitionAdapter): void;
  setCurrentExtensionPointVersion(extensionPoint: string, contractVersion: string): void;
  getDeprecationNotice(extensionPoint: string, contractVersion: string): DeprecationNoticeSummary;
  getPluginDeprecationNotices(pluginName: string): readonly DeprecationNoticeSummary[];
}

export function parseContractMajor(contractVersion: string): number {
  const cleaned = contractVersion.trim().replace(/^v/i, '');
  const majorStr = cleaned.split('.')[0];
  const parsed = majorStr !== undefined ? Number.parseInt(majorStr, 10) : Number.NaN;
  if (Number.isNaN(parsed) || parsed < 0) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid contract version "${contractVersion}"`, {
      contractVersion,
      problemCode: 'plugin.invalid_contract_version',
    });
  }
  return parsed;
}

export function createCapabilityRegistry(options: CircuitOptions = {}): ExtendedCapabilityRegistry {
  const breaker = new PluginCircuitBreaker(options);
  const byExtensionPoint = new Map<string, Map<string, CapabilityRegistration>>();
  const policies = new Map<string, CapabilityDispatchPolicy>();
  const transitionAdapters = new Map<string, ContractTransitionAdapter>();
  const currentVersions = new Map<string, string>();

  const adapterKey = (extensionPoint: string, fromVersion: string) => `${extensionPoint}::${fromVersion}`;

  return {
    getPluginHealth: (name) => breaker.getPluginHealth(name),
    setExtensionPointPolicy(extensionPoint, policy) {
      policies.set(extensionPoint, policy);
    },

    setCurrentExtensionPointVersion(extensionPoint, contractVersion) {
      parseContractMajor(contractVersion);
      currentVersions.set(extensionPoint, contractVersion);
    },

    registerContractTransitionAdapter(adapter) {
      const fromMajor = parseContractMajor(adapter.fromContractVersion);
      const toMajor = parseContractMajor(adapter.toContractVersion);
      if (toMajor - fromMajor !== 1) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Transition adapter must span exactly one major version (${adapter.fromContractVersion} -> ${adapter.toContractVersion})`,
          { extensionPoint: adapter.extensionPoint, problemCode: 'plugin.transition_window_invalid' },
        );
      }
      transitionAdapters.set(adapterKey(adapter.extensionPoint, adapter.fromContractVersion), adapter);
      if (!currentVersions.has(adapter.extensionPoint)) {
        currentVersions.set(adapter.extensionPoint, adapter.toContractVersion);
      }
    },

    getDeprecationNotice(extensionPoint, contractVersion) {
      const adapter = transitionAdapters.get(adapterKey(extensionPoint, contractVersion));
      if (!adapter) return { deprecated: false };
      return {
        deprecated: true,
        extensionPoint,
        pluginContractVersion: contractVersion,
        currentContractVersion: adapter.toContractVersion,
        deprecationEndVersion: adapter.deprecationEndVersion,
        message: `Extension point "${extensionPoint}" contract ${contractVersion} is in transition to ${adapter.toContractVersion} and will be removed in Fasrun ${adapter.deprecationEndVersion}`,
      };
    },

    getPluginDeprecationNotices(pluginName) {
      const notices: DeprecationNoticeSummary[] = [];
      for (const bucket of byExtensionPoint.values()) {
        for (const reg of bucket.values()) {
          if (reg.pluginName !== pluginName) continue;
          const notice = this.getDeprecationNotice(reg.extensionPoint, reg.contractVersion);
          if (notice.deprecated) notices.push(notice);
        }
      }
      return notices;
    },

    registerCapability(registration) {
      const currentVer = currentVersions.get(registration.extensionPoint);
      if (currentVer) {
        const hostMajor = parseContractMajor(currentVer);
        const pluginMajor = parseContractMajor(registration.contractVersion);
        if (hostMajor - pluginMajor > 1) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Capability "${registration.capabilityId}" uses contract ${registration.contractVersion}, which is beyond the single-major-version transition window of host contract ${currentVer}`,
            {
              extensionPoint: registration.extensionPoint,
              pluginContractVersion: registration.contractVersion,
              hostContractVersion: currentVer,
              problemCode: 'plugin.contract_major_unsupported',
            },
          );
        }
      }
      let bucket = byExtensionPoint.get(registration.extensionPoint);
      if (!bucket) {
        bucket = new Map();
        byExtensionPoint.set(registration.extensionPoint, bucket);
      }
      bucket.set(registration.capabilityId, registration);
    },

    unregisterCapability(extensionPoint, capabilityId) {
      const bucket = byExtensionPoint.get(extensionPoint);
      if (!bucket) return false;
      const deleted = bucket.delete(capabilityId);
      if (bucket.size === 0) byExtensionPoint.delete(extensionPoint);
      return deleted;
    },

    unregisterPluginCapabilities(pluginName) {
      let removed = 0;
      for (const [extPoint, bucket] of byExtensionPoint) {
        for (const [capId, reg] of bucket) {
          if (reg.pluginName === pluginName) {
            bucket.delete(capId);
            removed += 1;
          }
        }
        if (bucket.size === 0) byExtensionPoint.delete(extPoint);
      }
      return removed;
    },

    listCapabilities(extensionPoint) {
      const out: Omit<CapabilityRegistration, 'invoke'>[] = [];
      const entries = extensionPoint
        ? [...(byExtensionPoint.get(extensionPoint)?.values() ?? [])]
        : [...byExtensionPoint.values()].flatMap((b) => [...b.values()]);
      for (const reg of entries) {
        out.push({
          pluginName: reg.pluginName,
          pluginVersion: reg.pluginVersion,
          capabilityId: reg.capabilityId,
          extensionPoint: reg.extensionPoint,
          contractVersion: reg.contractVersion,
        });
      }
      return out;
    },

    async invokeCapability<TOutput = unknown>(
      extensionPoint: string,
      capabilityId: string,
      method: string,
      input: unknown,
      context: CapabilityInvocationContext,
    ): Promise<TOutput> {
      const reg = byExtensionPoint.get(extensionPoint)?.get(capabilityId);
      if (!reg) {
        throw new FasrunError(
          ErrorCodes.NOT_FOUND,
          `Capability "${capabilityId}" is not registered for extension point "${extensionPoint}"`,
          { extensionPoint, capabilityId, problemCode: 'plugin.capability_not_found' },
        );
      }
      const adapter = transitionAdapters.get(adapterKey(extensionPoint, reg.contractVersion));
      const adaptedIn = adapter?.adaptInput ? adapter.adaptInput(method, input) : input;
      const rawOut = await breaker.invoke(reg.pluginName, () => reg.invoke(method, adaptedIn, context));
      const adaptedOut = adapter?.adaptOutput ? adapter.adaptOutput(method, rawOut) : rawOut;
      return adaptedOut as TOutput;
    },

    async invokeExtensionPoint<TOutput = unknown>(
      extensionPoint: string,
      method: string,
      input: unknown,
      context: CapabilityInvocationContext,
    ): Promise<readonly { readonly capabilityId: string; readonly result: TOutput }[]> {
      const bucket = byExtensionPoint.get(extensionPoint);
      if (!bucket || bucket.size === 0) return [];
      const policy = policies.get(extensionPoint) ?? 'sequential';
      const regs = [...bucket.values()];
      const targets = policy === 'single' ? regs.slice(0, 1) : regs;
      const results: { readonly capabilityId: string; readonly result: TOutput }[] = [];
      for (const reg of targets) {
        const result = await this.invokeCapability<TOutput>(extensionPoint, reg.capabilityId, method, input, context);
        results.push({ capabilityId: reg.capabilityId, result });
      }
      return results;
    },
  };
}
