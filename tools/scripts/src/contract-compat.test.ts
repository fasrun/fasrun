// Tests for contract snapshot compatibility across all 8 Fasrun contract surfaces
// (SF-9 T002, D-2, R-platform-024.S2, TC-PLG-001).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkContractCompatibility, CONTRACT_SURFACES, type ContractSnapshot } from './contract-compat.js';

const SNAPSHOT_PATH = resolve(import.meta.dirname, '../contract-snapshot.v1.json');

function loadBaseline(): ContractSnapshot {
  return JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as ContractSnapshot;
}

describe('TC-PLG-001 contract snapshot compatibility across all 8 surfaces (R-platform-024.S2)', () => {
  it('covers all 8 contract surfaces and passes on unchanged baseline and additive minor changes', () => {
    const baseline = loadBaseline();
    for (const surface of CONTRACT_SURFACES) {
      expect(baseline.surfaces[surface].length, surface).toBeGreaterThan(0);
    }

    const selfCheck = checkContractCompatibility(baseline, baseline);
    expect(selfCheck.compatible).toBe(true);
    expect(selfCheck.breakingChanges).toEqual([]);

    // Additive minor update: new optional field + new enum value + new MCP tool
    const additiveCandidate: ContractSnapshot = {
      ...baseline,
      minorVersion: baseline.minorVersion + 1,
      surfaces: {
        ...baseline.surfaces,
        mcpTools: [
          ...baseline.surfaces.mcpTools,
          {
            id: 'knowledge.query_code_map',
            requestFields: { repo: { type: 'string', required: true } },
            responseFields: { modules: { type: 'array', required: true } },
          },
        ],
        pluginManifest: [
          {
            id: 'PluginManifestSchema',
            requestFields: {
              ...baseline.surfaces.pluginManifest[0]!.requestFields,
              displayName: { type: 'string', required: false },
            },
          },
        ],
      },
    };
    const addReport = checkContractCompatibility(baseline, additiveCandidate);
    expect(addReport.compatible).toBe(true);
    expect(addReport.additiveChanges.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects breaking changes (removed entry, narrowed enum, new required input, changed signature) when major version is unchanged', () => {
    const baseline = loadBaseline();
    const brokenCandidate: ContractSnapshot = {
      ...baseline,
      minorVersion: baseline.minorVersion + 1,
      surfaces: {
        ...baseline.surfaces,
        // 1. Remove a WASM host function
        wasmHostFunctions: baseline.surfaces.wasmHostFunctions.filter((f) => f.id !== 'fasrun_audit_record'),
        // 2. Change gRPC RPC by adding a required request field
        grpcServices: baseline.surfaces.grpcServices.map((g) =>
          g.id === '/fasrun.plugin.v1.CapabilityExecutor/Invoke'
            ? {
                ...g,
                requestFields: {
                  ...g.requestFields,
                  mandatoryTraceToken: { type: 'string', required: true },
                },
              }
            : g,
        ),
        // 3. Narrow PluginManifest runtimeMode enum (remove container)
        pluginManifest: [
          {
            id: 'PluginManifestSchema',
            requestFields: {
              ...baseline.surfaces.pluginManifest[0]!.requestFields,
              runtimeMode: { type: 'string', required: true, enumValues: ['in_process', 'wasm_sandbox'] },
            },
          },
        ],
        // 4. Change extension point signature
        extensionPoints: baseline.surfaces.extensionPoints.map((ep) =>
          ep.id === 'connect.external_check' ? { ...ep, signature: 'evaluateCheckV2(id)->bool' } : ep,
        ),
      },
    };

    const rejected = checkContractCompatibility(baseline, brokenCandidate);
    expect(rejected.compatible).toBe(false);
    expect(rejected.breakingChanges.map((b) => b.kind)).toEqual(
      expect.arrayContaining(['entry_removed', 'required_input_added', 'enum_narrowed', 'signature_changed']),
    );

    // Same breaking changes WITH a major version bump -> allowed & flags transition adapter requirement
    const bumpedMajor = checkContractCompatibility(baseline, {
      ...brokenCandidate,
      majorVersion: baseline.majorVersion + 1,
      minorVersion: 0,
    });
    expect(bumpedMajor.compatible).toBe(true);
    expect(bumpedMajor.majorBumped).toBe(true);
    expect(bumpedMajor.requiresTransitionAdapter).toBe(true);
  });

  it('keeps committed snapshot in sync with WASM SDK host functions and Container SDK gRPC methods', () => {
    const baseline = loadBaseline();
    const wasmSdkSrc = readFileSync(
      join(resolve(import.meta.dirname, '../../..'), 'packages/plugin-sdk-wasm/src/index.ts'),
      'utf8',
    );
    for (const fn of baseline.surfaces.wasmHostFunctions) {
      expect(wasmSdkSrc).toContain(`'${fn.id}'`);
    }
    const grpcSdkSrc = readFileSync(
      join(resolve(import.meta.dirname, '../../..'), 'packages/plugin-sdk-container/src/index.ts'),
      'utf8',
    );
    for (const rpc of baseline.surfaces.grpcServices) {
      expect(grpcSdkSrc).toContain(`'${rpc.id}'`);
    }
  });
});
