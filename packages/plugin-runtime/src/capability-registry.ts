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

export interface ExtendedCapabilityRegistry extends CapabilityRegistry {
  registerContractTransitionAdapter(adapter: ContractTransitionAdapter): void;
  getDeprecationNotice(
    extensionPoint: string,
    contractVersion: string,
  ): {
    readonly deprecated: boolean;
    readonly currentContractVersion?: string;
    readonly deprecationEndVersion?: string;
  };
}

export function createCapabilityRegistry(): ExtendedCapabilityRegistry {
  const byExtensionPoint = new Map<string, Map<string, CapabilityRegistration>>();
  const policies = new Map<string, CapabilityDispatchPolicy>();
  const transitionAdapters = new Map<string, ContractTransitionAdapter>();

  const adapterKey = (extensionPoint: string, fromVersion: string) => `${extensionPoint}::${fromVersion}`;

  return {
    setExtensionPointPolicy(extensionPoint, policy) {
      policies.set(extensionPoint, policy);
    },

    registerContractTransitionAdapter(adapter) {
      transitionAdapters.set(adapterKey(adapter.extensionPoint, adapter.fromContractVersion), adapter);
    },

    getDeprecationNotice(extensionPoint, contractVersion) {
      const adapter = transitionAdapters.get(adapterKey(extensionPoint, contractVersion));
      if (!adapter) return { deprecated: false };
      return {
        deprecated: true,
        currentContractVersion: adapter.toContractVersion,
        deprecationEndVersion: adapter.deprecationEndVersion,
      };
    },

    registerCapability(registration) {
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
      const rawOut = await reg.invoke(method, adaptedIn, context);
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
