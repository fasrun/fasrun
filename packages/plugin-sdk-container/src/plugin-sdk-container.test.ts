// Unit tests for @fasrun/plugin-sdk-container: real loopback gRPC server/client + 11-service bridge (SF-9 T002, D-2, R-platform-024).
import type { CapabilityInvocationContext, PluginManifest } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createContainerPluginGrpcClient,
  createContainerPluginGrpcServer,
  createPlatformServicesGrpcBridge,
  FASRUN_CONTAINER_GRPC_METHODS,
  type ContainerPluginGrpcClient,
  type RunningContainerPluginGrpcServer,
} from './index.js';

const servers: RunningContainerPluginGrpcServer[] = [];
const clients: ContainerPluginGrpcClient[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  for (const s of servers.splice(0)) await s.close();
});

function makeContainerManifest(): PluginManifest {
  return {
    name: 'sdk-container-check',
    version: '1.0.0',
    publisher: 'acme-dev',
    packages: [{ name: '@acme/sdk-container-check', role: 'backend-module' }],
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    runtimeMode: 'container',
    capabilities: [
      {
        capabilityId: 'check.security-scan',
        extensionPoint: 'connect.external_check',
        contractVersion: '1.0',
        methodMap: { evaluate: 'evaluate' },
      },
    ],
    configSchema: [],
    permissionPoints: [],
    permissions: {
      platformServices: ['config', 'outbound', 'audit'],
      dataCategories: ['check'],
      dataLabels: ['untrusted'],
      outboundDomains: ['scanner.example.test'],
      fileStorageQuotaBytes: 0,
      publishEvents: [],
      subscribeEvents: [],
      registeredSteps: [],
      extensionPoints: ['connect.external_check'],
    },
    lifecycleHooks: ['install', 'start'],
    integrity: { contentSha256: 'c'.repeat(64), publisherSignature: 'sig-placeholder' },
  };
}

describe('@fasrun/plugin-sdk-container (R-platform-024)', () => {
  it('boots a real 127.0.0.1 gRPC server, invokes capabilities/hooks/health, and blocks plaintext secrets on the gRPC bridge', async () => {
    expect(FASRUN_CONTAINER_GRPC_METHODS).toHaveLength(4);

    const manifest = makeContainerManifest();
    const server = await createContainerPluginGrpcServer({
      manifest,
      methods: {
        evaluate: (raw) => {
          const { commitSha } = raw as { commitSha: string };
          return { status: 'pass', summary: `Scanned ${commitSha}`, detailsUrl: 'https://scanner.example.test/1' };
        },
      },
    });
    servers.push(server);
    expect(server.address.startsWith('127.0.0.1:')).toBe(true);

    const client = createContainerPluginGrpcClient(server.address);
    clients.push(client);

    const health = await client.healthCheck();
    expect(health.status).toBe('SERVING');

    const hookRes = await client.runHook({
      hook: 'install',
      orgId: newId('org'),
      requestId: newId('req'),
      toVersion: '1.0.0',
    });
    expect(hookRes.ok).toBe(true);

    const orgId = newId('org');
    const ctx: CapabilityInvocationContext = {
      orgId,
      requestId: newId('req'),
      caller: { orgId, principalId: 'mem_1', roles: ['member'], grantedPermissions: [] },
    };
    const out = await client.invoke<{ status: string; summary: string }>('evaluate', { commitSha: 'abc1234' }, ctx);
    expect(out.status).toBe('pass');
    expect(out.summary).toBe('Scanned abc1234');

    const bridge = createPlatformServicesGrpcBridge((service, op) => Promise.resolve({ service, op }));
    await expect(bridge.secrets.getPlaintext('SCANNER_KEY')).rejects.toThrow(/plaintext secret/i);
    expect(await bridge.secrets.getSecretRef('SCANNER_KEY')).toBe('{{secret:SCANNER_KEY}}');
  });
});
