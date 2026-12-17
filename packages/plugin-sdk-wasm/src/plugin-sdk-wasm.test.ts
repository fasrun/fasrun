// Unit tests for @fasrun/plugin-sdk-wasm (SF-9 T002, D-2, R-platform-024).
import type { CapabilityInvocationContext, PluginManifest } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { createPluginTestHost } from '@fasrun/test-utils';
import { describe, expect, it } from 'vitest';
import {
  buildMinimalWasmModule,
  createWasmHostServicesClient,
  defineWasmPlugin,
  FASRUN_WASM_HOST_FUNCTIONS,
  validateWasmBinaryHeader,
  WasmMemoryBridge,
} from './index.js';

function makeWasmManifest(): PluginManifest {
  return {
    name: 'sdk-wasm-sample',
    version: '1.0.0',
    publisher: 'acme-dev',
    packages: [{ name: '@acme/sdk-wasm-sample', role: 'backend-module' }],
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    runtimeMode: 'wasm_sandbox',
    capabilities: [
      {
        capabilityId: 'ticket.sample',
        extensionPoint: 'connect.ticket_system',
        contractVersion: '1.0',
        methodMap: { fetchTicket: 'fetchTicket' },
      },
    ],
    configSchema: [
      {
        key: 'baseUrl',
        type: 'string',
        description: 'Base URL',
        defaultValue: 'https://tickets.example.test',
        scopes: ['organization'],
        overridable: true,
      },
    ],
    permissionPoints: [],
    permissions: {
      platformServices: ['config', 'secrets', 'outbound', 'audit'],
      dataCategories: ['ticket'],
      dataLabels: ['untrusted'],
      outboundDomains: ['tickets.example.test'],
      fileStorageQuotaBytes: 1024,
      publishEvents: [],
      subscribeEvents: [],
      registeredSteps: [],
      extensionPoints: ['connect.ticket_system'],
    },
    lifecycleHooks: ['install', 'enable'],
    integrity: { contentSha256: 'a'.repeat(64), publisherSignature: 'sig-placeholder' },
  };
}

describe('@fasrun/plugin-sdk-wasm (R-platform-024)', () => {
  it('declares all 11 host functions, marshals JSON via linear memory bridge, blocks plaintext secrets, and validates WASM binary', async () => {
    expect(FASRUN_WASM_HOST_FUNCTIONS).toHaveLength(11);
    const services = new Set(FASRUN_WASM_HOST_FUNCTIONS.map((f) => f.service));
    expect(services.size).toBe(11);

    const bridge = new WasmMemoryBridge(256);
    const slice = bridge.writeJson({ ticketId: 'T-101', title: 'Fix sync' });
    expect(bridge.readJson<{ ticketId: string }>(slice)).toEqual({ ticketId: 'T-101', title: 'Fix sync' });
    expect(bridge.usedBytes).toBeGreaterThan(0);
    bridge.reset();
    expect(bridge.usedBytes).toBe(0);

    const calls: string[] = [];
    const client = createWasmHostServicesClient((fnName, payload) => {
      calls.push(fnName);
      if (fnName === 'fasrun_config_get') return Promise.resolve('https://tickets.example.test');
      if (fnName === 'fasrun_outbound_fetch') {
        return Promise.resolve({ status: 200, headers: {}, bodyText: JSON.stringify(payload) });
      }
      return Promise.resolve(true);
    });

    await expect(client.secrets.getPlaintext('API_TOKEN')).rejects.toThrow(/plaintext secret/i);
    expect(await client.secrets.getSecretRef('API_TOKEN')).toBe('{{secret:API_TOKEN}}');

    const manifest = makeWasmManifest();
    const plugin = defineWasmPlugin({
      manifest,
      methods: {
        async fetchTicket(input, ctx, svc) {
          const baseUrl = await svc.config.get<string>('baseUrl', { orgId: ctx.orgId });
          const res = await svc.outbound.fetch({
            url: `${baseUrl}/issues/${String((input as { id: string }).id)}`,
            method: 'GET',
            secretHeaders: { Authorization: 'API_TOKEN' },
          });
          return {
            status: res.status,
            ticketId: (input as { id: string }).id,
            injected: res.headers['x-auth-injected'],
          };
        },
      },
    });

    const orgId = newId('org');
    const host = createPluginTestHost({
      manifest,
      activeOrgId: orgId,
      secrets: { API_TOKEN: 'sec-value-never-exposed' },
      outboundHandler: (req) => ({
        status: 200,
        headers: { 'x-auth-injected': req.headers['Authorization'] === 'sec-value-never-exposed' ? 'yes' : 'no' },
        bodyText: '{}',
      }),
    });
    const ctx: CapabilityInvocationContext = {
      orgId,
      requestId: newId('req'),
      caller: { orgId, principalId: 'mem_1', roles: ['member'], grantedPermissions: [] },
    };
    const out = await plugin.invoke('fetchTicket', { id: 'T-101' }, ctx, host.services);
    expect(out).toEqual({ status: 200, ticketId: 'T-101', injected: 'yes' });

    const wasmBytes = buildMinimalWasmModule();
    expect(validateWasmBinaryHeader(wasmBytes)).toBe(true);
    expect(validateWasmBinaryHeader(new Uint8Array([1, 2, 3]))).toBe(false);
    const wasmApi = (
      globalThis as unknown as {
        WebAssembly: { instantiate(bytes: Uint8Array): Promise<{ instance: { exports: Record<string, unknown> } }> };
      }
    ).WebAssembly;
    const { instance } = await wasmApi.instantiate(wasmBytes);
    expect((instance.exports['add'] as (a: number, b: number) => number)(19, 23)).toBe(42);
    expect(calls).toContain('fasrun_secret_resolve_ref');
  });
});
