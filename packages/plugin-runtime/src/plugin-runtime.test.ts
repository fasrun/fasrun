// Unit & contract tests for @fasrun/plugin-runtime: 3 runtime modes consistency, WASM per-plugin container OOM isolation,
// lifecycle round-trip + failure/timeout preservation, upgrade rollback + additive merge, 11 platform services, and capability registry
// (SF-9 T001, D-1, R-platform-023.S1, R-platform-023.S2, TC-PLG-003, TC-PLG-004, TC-PLG-005, TC-PLG-007, TC-PLG-009).
import {
  PLUGIN_PLATFORM_SERVICE_NAMES,
  type CapabilityInvocationContext,
  type PluginManifest,
  type PluginRuntimeMode,
} from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { createPluginTestHost } from '@fasrun/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildTestWasmModule,
  computeContentSha256,
  createCapabilityRegistry,
  createContainerPluginRunner,
  createInProcessPluginRunner,
  createPluginLifecycleManager,
  createWasmSandboxPluginRunner,
  diffPluginPermissions,
  isVersionCompatible,
  parsePluginManifest,
  signPluginDigest,
  startLocalContainerPluginServer,
  verifyPluginIntegrity,
  type InstalledPluginBundle,
  type LocalContainerPluginServer,
} from './index.js';

const servers: LocalContainerPluginServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) {
    await s.close();
  }
});

function makeManifest(mode: PluginRuntimeMode, overrides: Partial<PluginManifest> = {}): PluginManifest {
  const bytes = Buffer.from(`artifact-${mode}-${overrides.version ?? '1.0.0'}`, 'utf8');
  const sha = computeContentSha256(bytes);
  return {
    name: overrides.name ?? `demo-${mode.replaceAll('_', '-')}`,
    version: overrides.version ?? '1.0.0',
    publisher: overrides.publisher ?? 'xinghe-dev',
    packages: [{ name: `@xinghe/plugin-${mode}`, role: 'backend-module' }],
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    runtimeMode: mode,
    capabilities: overrides.capabilities ?? [
      {
        capabilityId: `cap.${mode}`,
        extensionPoint: 'orchestration.custom_check',
        contractVersion: '1.0',
        methodMap: { computeScore: 'add', spinForever: 'spin' },
      },
    ],
    configSchema: overrides.configSchema ?? [
      {
        key: 'threshold',
        type: 'number',
        description: 'Score threshold',
        defaultValue: 10,
        scopes: ['organization', 'team', 'project'],
        overridable: true,
      },
    ],
    permissionPoints: overrides.permissionPoints ?? [
      { code: 'demo.run', displayName: '运行检查', description: 'Run check', suggestedRoles: ['member'] },
    ],
    permissions: overrides.permissions ?? {
      platformServices: [...PLUGIN_PLATFORM_SERVICE_NAMES],
      dataCategories: ['work'],
      dataLabels: ['internal'],
      outboundDomains: ['checks.xinghe.test'],
      fileStorageQuotaBytes: 4096,
      publishEvents: ['demo.check.completed'],
      subscribeEvents: ['orchestration.work.created'],
      registeredSteps: ['demo.check'],
      extensionPoints: ['orchestration.custom_check'],
    },
    lifecycleHooks: ['install', 'enable', 'start', 'stop', 'disable', 'uninstall', 'upgrade'],
    integrity: overrides.integrity ?? {
      contentSha256: sha,
      publisherSignature: signPluginDigest(sha, 'test-signing-key'),
      algorithm: 'hmac-sha256',
    },
  };
}

function makeInvocationContext(orgId: string): CapabilityInvocationContext {
  return {
    orgId,
    requestId: newId('req'),
    caller: {
      orgId,
      principalId: 'mem_dev_1',
      memberId: 'mem_dev_1',
      roles: ['member'],
      grantedPermissions: ['demo.run'],
    },
  };
}

describe('SF-9 T001 @fasrun/plugin-runtime (R-platform-023)', () => {
  it('TC-PLG-003 executes identical capability contracts across in_process, wasm_sandbox, and container modes, and restarts ONLY the faulted WASM runner on OOM/timeout (R-platform-023.S1)', async () => {
    const orgId = newId('org');
    const ctx = makeInvocationContext(orgId);

    // 1. In-process runner: untrusted blocked, trusted+reviewed succeeds
    const inProcManifest = makeManifest('in_process');
    const inProcHost = createPluginTestHost({ manifest: inProcManifest, activeOrgId: orgId });
    expect(() =>
      createInProcessPluginRunner({
        manifest: inProcManifest,
        services: inProcHost.services,
        trustedPublisher: false,
        methods: { computeScore: (i) => i },
      }),
    ).toThrow(/trusted publisher/i);

    const inProcRunner = createInProcessPluginRunner({
      manifest: inProcManifest,
      services: inProcHost.services,
      trustedPublisher: true,
      securityReviewed: true,
      methods: {
        computeScore: (raw) => {
          const { a, b } = raw as { a: number; b: number };
          return { score: a + b, passed: a + b >= 10 };
        },
      },
    });

    // 2. WASM sandbox runner: executes real WebAssembly bytecode inside isolated worker_threads container
    const wasmManifest = makeManifest('wasm_sandbox', { name: 'wasm-plugin-a' });
    const wasmHost = createPluginTestHost({ manifest: wasmManifest, activeOrgId: orgId });
    const wasmBytes = buildTestWasmModule();
    const wasmRunner = createWasmSandboxPluginRunner({
      manifest: wasmManifest,
      services: wasmHost.services,
      wasmBytes,
      containerMemoryLimitBytes: 32 * 1024 * 1024,
      callTimeoutMs: 1_500,
      codec: {
        encodeInput: (_m, raw) => {
          const { a, b } = raw as { a: number; b: number };
          return [a, b];
        },
        decodeOutput: (_m, out) => ({ score: out, passed: out >= 10 }),
      },
    });

    // Sibling WASM plugin in its own separate runner container (must stay unaffected by plugin A OOM!)
    const siblingManifest = makeManifest('wasm_sandbox', { name: 'wasm-plugin-b' });
    const siblingHost = createPluginTestHost({ manifest: siblingManifest, activeOrgId: orgId });
    const siblingRunner = createWasmSandboxPluginRunner({
      manifest: siblingManifest,
      services: siblingHost.services,
      wasmBytes,
      codec: {
        encodeInput: (_m, raw) => {
          const { a, b } = raw as { a: number; b: number };
          return [a, b];
        },
        decodeOutput: (_m, out) => ({ score: out, passed: out >= 10 }),
      },
    });

    // 3. Independent container runner over local 127.0.0.1 loopback RPC
    const containerManifest = makeManifest('container');
    const containerSrv = await startLocalContainerPluginServer({
      methods: {
        computeScore: (raw) => {
          const { a, b } = raw as { a: number; b: number };
          return { score: a + b, passed: a + b >= 10 };
        },
      },
    });
    servers.push(containerSrv);
    const containerRunner = createContainerPluginRunner({
      manifest: containerManifest,
      endpointUrl: containerSrv.endpointUrl,
    });

    // Same input -> IDENTICAL output across all 3 runtime modes!
    const input = { a: 7, b: 8 };
    const r1 = await inProcRunner.invoke('computeScore', input, ctx);
    const r2 = await wasmRunner.invoke('computeScore', input, ctx);
    const r3 = await containerRunner.invoke('computeScore', input, ctx);
    expect(r1).toEqual({ score: 15, passed: true });
    expect(r2).toEqual(r1);
    expect(r3).toEqual(r1);

    // Trigger OOM in wasm-plugin-a -> restarts ONLY wasm-plugin-a container; host, sibling, and container plugin stay untouched!
    await expect(
      wasmRunner.invoke('computeScore', { a: 1, b: 2, simulateMemoryBytes: 128 * 1024 * 1024 }, ctx),
    ).rejects.toThrow(/exceeded memory limit/i);
    expect(wasmRunner.getContainerStatus().restartCount).toBe(1);
    expect(siblingRunner.getContainerStatus().restartCount).toBe(0);
    expect(await siblingRunner.invoke('computeScore', { a: 4, b: 6 }, ctx)).toEqual({ score: 10, passed: true });
    // After isolated restart, wasm-plugin-a serves normal requests again!
    expect(await wasmRunner.invoke('computeScore', { a: 5, b: 5 }, ctx)).toEqual({ score: 10, passed: true });

    // Trigger infinite loop timeout in wasm-plugin-a -> worker terminated & restarted cleanly
    await expect(wasmRunner.invoke('spinForever', { a: 1, b: 0 }, ctx)).rejects.toThrow(/timed out/i);
    expect(wasmRunner.getContainerStatus().restartCount).toBe(2);

    await inProcRunner.stop();
    await wasmRunner.stop();
    await siblingRunner.stop();
    await containerRunner.stop();
  });

  it('TC-PLG-004 executes full lifecycle round-trip, preserves previous state on hook failure/timeout with audit, and retains plugin business data on uninstall (R-platform-023.S2)', async () => {
    const orgId = newId('org');
    const manifest = makeManifest('in_process', { name: 'lifecycle-plugin' });
    const host = createPluginTestHost({ manifest, activeOrgId: orgId });
    const registry = createCapabilityRegistry();
    const manager = createPluginLifecycleManager({ orgId, services: host.services, registry, hookTimeoutMs: 120 });

    let failStart = true;
    let hangDisable = false;
    const calledHooks: string[] = [];

    const runner = createInProcessPluginRunner({
      manifest,
      services: host.services,
      builtin: true,
      methods: { computeScore: () => ({ ok: true }) },
    });

    const bundle: InstalledPluginBundle = {
      manifest,
      runner,
      hooks: {
        async install() {
          calledHooks.push('install');
          await host.services.database.putRecord(orgId, 'items', 'rec1', { preserved: true });
        },
        enable() {
          calledHooks.push('enable');
          return Promise.resolve();
        },
        start() {
          calledHooks.push('start');
          if (failStart) return Promise.reject(new Error('simulated start failure'));
          return Promise.resolve();
        },
        stop() {
          calledHooks.push('stop');
          return Promise.resolve();
        },
        async disable() {
          calledHooks.push('disable');
          if (hangDisable) await new Promise((r) => setTimeout(r, 300));
        },
        uninstall() {
          calledHooks.push('uninstall');
          return Promise.resolve();
        },
      },
    };

    expect((await manager.install(bundle)).state).toBe('installed');
    expect((await manager.enable('lifecycle-plugin')).state).toBe('enabled');
    expect(registry.listCapabilities('orchestration.custom_check')).toHaveLength(1);

    // Inject start failure -> state stays 'enabled' and writes audit
    await expect(manager.start('lifecycle-plugin')).rejects.toThrow(/simulated start failure/);
    expect(manager.getState('lifecycle-plugin')?.state).toBe('enabled');
    expect(host.auditEvents.some((e) => e.action === 'plugin.lifecycle.start_failed')).toBe(true);

    // Retry start -> transitions to 'running'
    failStart = false;
    expect((await manager.start('lifecycle-plugin')).state).toBe('running');
    expect((await manager.stop('lifecycle-plugin')).state).toBe('stopped');

    // Inject disable timeout -> state stays 'stopped' and writes audit
    hangDisable = true;
    await expect(manager.disable('lifecycle-plugin')).rejects.toThrow(/timed out/);
    expect(manager.getState('lifecycle-plugin')?.state).toBe('stopped');
    expect(host.auditEvents.some((e) => e.action === 'plugin.lifecycle.disable_failed')).toBe(true);

    // Complete disable & uninstall -> capabilities unregistered, business data preserved!
    hangDisable = false;
    expect((await manager.disable('lifecycle-plugin', 'req_explicit_disable')).state).toBe('disabled');
    expect(registry.listCapabilities('orchestration.custom_check')).toHaveLength(0);
    const uninstalled = await manager.uninstall('lifecycle-plugin', 'req_explicit_uninstall');
    expect(uninstalled.state).toBe('uninstalled');
    expect(uninstalled.businessDataPreserved).toBe(true);
    expect((await host.services.database.getRecord(orgId, 'items', 'rec1'))?.['preserved']).toBe(true);
    expect(calledHooks).toContain('uninstall');
  });

  it('TC-PLG-005 rolls back upgrades on failure at migrate, upgrade, start, or post-start health check, and additively merges config & permissions on success (R-platform-023.S2)', async () => {
    const orgId = newId('org');
    const v1Manifest = makeManifest('in_process', {
      name: 'upgrade-plugin',
      version: '1.0.0',
      configSchema: [
        { key: 'legacyKey', type: 'string', description: 'Legacy', defaultValue: 'keep-me', scopes: ['organization'] },
      ],
      permissionPoints: [{ code: 'upg.read', displayName: '读取', description: 'Read' }],
    });
    const host = createPluginTestHost({ manifest: v1Manifest, activeOrgId: orgId });
    const registry = createCapabilityRegistry();
    const manager = createPluginLifecycleManager({ orgId, services: host.services, registry });

    const makeBundle = (
      manifest: PluginManifest,
      fault?: 'migrate' | 'upgrade' | 'start' | 'health_check',
    ): InstalledPluginBundle => ({
      manifest,
      runner: createInProcessPluginRunner({
        manifest,
        services: host.services,
        builtin: true,
        methods: { computeScore: () => ({ version: manifest.version }) },
      }),
      runMigration: () => (fault === 'migrate' ? Promise.reject(new Error('migration failed')) : Promise.resolve()),
      hooks: {
        upgrade: () => (fault === 'upgrade' ? Promise.reject(new Error('upgrade hook failed')) : Promise.resolve()),
        start: () => (fault === 'start' ? Promise.reject(new Error('start hook failed')) : Promise.resolve()),
        healthCheck: () =>
          Promise.resolve({
            healthy: fault !== 'health_check',
            ...(fault === 'health_check' ? { detail: 'unhealthy after upgrade' } : {}),
          }),
      },
    });

    await manager.install(makeBundle(v1Manifest), 'req_explicit_install');
    await manager.enable('upgrade-plugin', 'req_explicit_enable');
    await manager.start('upgrade-plugin', 'req_explicit_start');
    // Invoke registered capability through lifecycle-registered registry delegate
    const capRes = await registry.invokeCapability(
      'orchestration.custom_check',
      'cap.in_process',
      'computeScore',
      {},
      makeInvocationContext(orgId),
    );
    expect(capRes).toEqual({ version: '1.0.0' });

    const v2Manifest = makeManifest('in_process', {
      name: 'upgrade-plugin',
      version: '1.1.0',
      configSchema: [{ key: 'newKey', type: 'number', description: 'New', defaultValue: 42, scopes: ['organization'] }],
      permissionPoints: [{ code: 'upg.write', displayName: '写入', description: 'Write' }],
    });

    // Inject failure at every stage -> automatic rollback to 1.0.0, stays running!
    for (const stage of ['migrate', 'upgrade', 'start', 'health_check'] as const) {
      const res = await manager.upgrade('upgrade-plugin', makeBundle(v2Manifest, stage));
      expect(res.upgraded).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.activeVersion).toBe('1.0.0');
      expect(res.failedStage).toBe(stage);
      expect(manager.getState('upgrade-plugin')?.version).toBe('1.0.0');
      expect(manager.getState('upgrade-plugin')?.state).toBe('running');
    }

    // Clean upgrade -> succeeds, retains legacyKey AND adds newKey, retains upg.read AND adds upg.write!
    const ok = await manager.upgrade('upgrade-plugin', makeBundle(v2Manifest));
    expect(ok.upgraded).toBe(true);
    expect(ok.rolledBack).toBe(false);
    expect(ok.activeVersion).toBe('1.1.0');
    const st = manager.getState('upgrade-plugin')!;
    expect(st.configValues).toEqual({ legacyKey: 'keep-me', newKey: 42 });
    expect(st.grantedPermissionPoints).toEqual(expect.arrayContaining(['upg.read', 'upg.write']));

    // Additional branch coverage for lifecycle error/fallback paths
    expect(manager.getState('non-existent')).toBeUndefined();
    await expect(manager.enable('non-existent')).rejects.toThrow(/not installed/i);

    // Upgrade failure during stop hook & throwing healthCheck hook
    const stopFailBundle: InstalledPluginBundle = {
      ...makeBundle(v1Manifest),
      manifest: makeManifest('in_process', { name: 'stop-fail-plugin', version: '1.0.0' }),
      hooks: {
        stop: () => Promise.reject(new Error('stop hook boom')),
      },
    };
    await manager.install(stopFailBundle);
    await manager.enable('stop-fail-plugin');
    await manager.start('stop-fail-plugin');
    await expect(manager.stop('stop-fail-plugin')).rejects.toThrow(/stop hook boom/);
    const stopFailUpgrade = await manager.upgrade(
      'stop-fail-plugin',
      makeBundle(makeManifest('in_process', { name: 'stop-fail-plugin', version: '1.1.0' })),
    );
    expect(stopFailUpgrade.rolledBack).toBe(true);
    expect(stopFailUpgrade.failedStage).toBe('stop');

    // Upgrade when healthCheck hook returns unhealthy without detail, throws non-Error, or omits healthCheck
    const v3Manifest = makeManifest('in_process', {
      name: 'upgrade-plugin',
      version: '1.2.0',
      capabilities: [
        {
          capabilityId: 'demo.score',
          extensionPoint: 'orchestration.custom_check',
          methodMap: { computeScore: 'computeScore' },
        },
      ],
    });
    const noDetailHealthBundle: InstalledPluginBundle = {
      ...makeBundle(v3Manifest),
      hooks: {
        healthCheck: () => Promise.resolve({ healthy: false }),
      },
    };
    const hcNoDetail = await manager.upgrade('upgrade-plugin', noDetailHealthBundle, 'req_explicit_upg');
    expect(hcNoDetail.rolledBack).toBe(true);
    expect(hcNoDetail.error).toContain('unhealthy');

    const throwHealthBundle: InstalledPluginBundle = {
      ...makeBundle(v3Manifest),
      hooks: {
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        healthCheck: () => Promise.reject('raw string rejection'),
      },
    };
    const hcCrash = await manager.upgrade('upgrade-plugin', throwHealthBundle);
    expect(hcCrash.rolledBack).toBe(true);
    expect(hcCrash.failedStage).toBe('health_check');

    const fallbackHealthBundle: InstalledPluginBundle = {
      manifest: v3Manifest,
      runner: createInProcessPluginRunner({
        manifest: v3Manifest,
        services: host.services,
        builtin: true,
        methods: { computeScore: () => ({ version: '1.2.0' }) },
      }),
      hooks: {},
    };
    const fallbackOk = await manager.upgrade('upgrade-plugin', fallbackHealthBundle);
    expect(fallbackOk.upgraded).toBe(true);
    expect(fallbackOk.activeVersion).toBe('1.2.0');

    // Failing install, enable, and uninstall hooks preserve state and audit
    const failingInstallBundle: InstalledPluginBundle = {
      manifest: makeManifest('in_process', { name: 'fail-hooks-plugin', version: '1.0.0' }),
      runner: createInProcessPluginRunner({
        manifest: makeManifest('in_process', { name: 'fail-hooks-plugin', version: '1.0.0' }),
        services: host.services,
        builtin: true,
        methods: {},
      }),
      hooks: { install: () => Promise.reject(new Error('install failed')) },
    };
    await expect(manager.install(failingInstallBundle)).rejects.toThrow(/install failed/);

    let failEnable = true;
    let failUninstall = true;
    const partialFailManifest = makeManifest('in_process', { name: 'partial-fail-plugin', version: '1.0.0' });
    const partialFailBundle: InstalledPluginBundle = {
      manifest: partialFailManifest,
      runner: createInProcessPluginRunner({
        manifest: partialFailManifest,
        services: host.services,
        builtin: true,
        methods: {},
      }),
      hooks: {
        enable: () => (failEnable ? Promise.reject(new Error('enable failed')) : Promise.resolve()),
        uninstall: () => (failUninstall ? Promise.reject(new Error('uninstall failed')) : Promise.resolve()),
      },
    };
    await manager.install(partialFailBundle);
    await expect(manager.enable('partial-fail-plugin')).rejects.toThrow(/enable failed/);
    expect(manager.getState('partial-fail-plugin')?.state).toBe('installed');
    failEnable = false;
    await manager.enable('partial-fail-plugin');
    await expect(manager.uninstall('partial-fail-plugin')).rejects.toThrow(/uninstall failed/);
    expect(manager.getState('partial-fail-plugin')?.state).toBe('enabled');
    failUninstall = false;
    // Upgrade while in non-running state (wasRunning === false)
    const stoppedUpg = await manager.upgrade(
      'partial-fail-plugin',
      makeBundle(makeManifest('in_process', { name: 'partial-fail-plugin', version: '1.0.1' }), 'upgrade'),
    );
    expect(stoppedUpg.rolledBack).toBe(true);
  });

  it('TC-PLG-007 validates manifest strict schema, integrity SHA-256/signature, semver compatibility, and permission diffing (R-platform-023.S1)', () => {
    const m1 = makeManifest('wasm_sandbox');
    expect(parsePluginManifest(m1).name).toBe(m1.name);
    expect(() => parsePluginManifest({ ...m1, unknownField: 123 })).toThrow(/Invalid plugin manifest/);

    const artifact = Buffer.from('artifact-wasm_sandbox-1.0.0', 'utf8');
    expect(
      verifyPluginIntegrity({ artifactBytes: artifact, manifest: m1, publisherSigningKey: 'test-signing-key' }).ok,
    ).toBe(true);
    expect(verifyPluginIntegrity({ artifactBytes: artifact, manifest: m1 }).ok).toBe(true);
    expect(
      verifyPluginIntegrity({
        artifactBytes: Buffer.from('tampered'),
        manifest: m1,
        publisherSigningKey: 'test-signing-key',
      }).reason,
    ).toBe('content_sha256_mismatch');
    expect(
      verifyPluginIntegrity({ artifactBytes: artifact, manifest: m1, publisherSigningKey: 'wrong-key' }).reason,
    ).toBe('publisher_signature_invalid');

    expect(isVersionCompatible('1.4.0', '>=1.0.0 <2.0.0')).toBe(true);
    expect(isVersionCompatible('0.9.0', '>=1.0.0 <2.0.0')).toBe(false);
    expect(isVersionCompatible('2.0.0', '>=1.0.0 <2.0.0')).toBe(false);
    expect(isVersionCompatible('1.4.0', '<=1.4.0 >1.3.9')).toBe(true);
    expect(isVersionCompatible('1.4.1', '<=1.4.0')).toBe(false);
    expect(isVersionCompatible('1.3.9', '>1.3.9')).toBe(false);
    expect(isVersionCompatible('1.5.2', '^1.2.0')).toBe(true);
    expect(isVersionCompatible('1.1.9', '^1.2.0')).toBe(false);
    expect(isVersionCompatible('2.0.0', '^1.2.0')).toBe(false);
    expect(isVersionCompatible('1.4.0', '1.4.0')).toBe(true);
    expect(isVersionCompatible('1.4.1', '1.4.0')).toBe(false);
    expect(isVersionCompatible('1.4.0', '   ')).toBe(false);
    expect(() => isVersionCompatible('invalid', '>=1.0.0')).toThrow(/Invalid semver/);

    const freshDiff = diffPluginPermissions(null, m1);
    expect(freshDiff.hasAddedPermissions).toBe(true);
    const m2 = makeManifest('wasm_sandbox', {
      permissions: { ...m1.permissions, outboundDomains: [...m1.permissions.outboundDomains, 'new.api.test'] },
    });
    const diff = diffPluginPermissions(m1, m2);
    expect(diff.hasAddedPermissions).toBe(true);
    expect(diff.addedOutboundDomains).toEqual(['new.api.test']);
    const m3 = makeManifest('wasm_sandbox', {
      permissions: { ...m1.permissions, fileStorageQuotaBytes: m1.permissions.fileStorageQuotaBytes + 1024 },
    });
    expect(diffPluginPermissions(m1, m3).hasAddedPermissions).toBe(true);
    expect(diffPluginPermissions(m1, m1).hasAddedPermissions).toBe(false);
  });

  it('TC-PLG-009 registers, dispatches (single & sequential policies), adapts transition contracts, and unregisters capabilities cleanly (R-platform-023.S1)', async () => {
    const orgId = newId('org');
    const ctx = makeInvocationContext(orgId);
    const registry = createCapabilityRegistry();

    registry.registerCapability({
      pluginName: 'p1',
      pluginVersion: '1.0.0',
      capabilityId: 'check.alpha',
      extensionPoint: 'orchestration.custom_check',
      contractVersion: '1.0',
      invoke: (_m, input) => Promise.resolve({ by: 'alpha', val: input }),
    });
    registry.registerCapability({
      pluginName: 'p2',
      pluginVersion: '1.0.0',
      capabilityId: 'check.beta',
      extensionPoint: 'orchestration.custom_check',
      contractVersion: '1.0',
      invoke: (_m, input) => Promise.resolve({ by: 'beta', val: input }),
    });

    // Sequential policy executes all implementers in registration order
    registry.setExtensionPointPolicy('orchestration.custom_check', 'sequential');
    const seq = await registry.invokeExtensionPoint('orchestration.custom_check', 'run', 42, ctx);
    expect(seq).toHaveLength(2);
    expect(seq.map((s) => s.capabilityId)).toEqual(['check.alpha', 'check.beta']);

    // Single policy executes only primary implementer
    registry.setExtensionPointPolicy('orchestration.custom_check', 'single');
    const single = await registry.invokeExtensionPoint('orchestration.custom_check', 'run', 42, ctx);
    expect(single).toHaveLength(1);
    expect(single[0]?.capabilityId).toBe('check.alpha');

    // Unregister removes capability so subsequent direct calls fail
    expect(registry.unregisterCapability('orchestration.custom_check', 'check.alpha')).toBe(true);
    await expect(registry.invokeCapability('orchestration.custom_check', 'check.alpha', 'run', 1, ctx)).rejects.toThrow(
      /not registered/i,
    );
  });

  it('TC-PLG-006 executes previous-major-version contract plugin seamlessly during single-major transition period and exposes deprecationEndVersion notice (R-platform-024.S2)', async () => {
    const orgId = newId('org');
    const ctx = makeInvocationContext(orgId);
    const registry = createCapabilityRegistry();

    // Host upgrades connect.ticket_system from 1.0 -> 2.0 with a single-major transition adapter
    registry.setCurrentExtensionPointVersion('connect.ticket_system', '2.0');
    registry.registerContractTransitionAdapter({
      extensionPoint: 'connect.ticket_system',
      fromContractVersion: '1.0',
      toContractVersion: '2.0',
      deprecationEndVersion: '3.0.0',
      adaptInput: (_method, input) => {
        const v2 = input as { issueKey: string };
        return { ticketKey: v2.issueKey };
      },
      adaptOutput: (_method, output) => {
        const v1 = output as { externalId: string; title: string };
        return { id: v1.externalId, summary: v1.title, adaptedFromMajor: 1 };
      },
    });

    // Previous-major (1.0) plugin registers & executes cleanly on 2.0 host
    registry.registerCapability({
      pluginName: 'legacy-ticket-plugin',
      pluginVersion: '1.4.2',
      capabilityId: 'legacy.ticket',
      extensionPoint: 'connect.ticket_system',
      contractVersion: '1.0',
      invoke: (_m, input) => {
        const v1In = input as { ticketKey: string };
        return Promise.resolve({ externalId: v1In.ticketKey, title: `Legacy ${v1In.ticketKey}` });
      },
    });

    const out = await registry.invokeCapability<{ id: string; summary: string; adaptedFromMajor: number }>(
      'connect.ticket_system',
      'legacy.ticket',
      'fetchTicket',
      { issueKey: 'XH-900' },
      ctx,
    );
    expect(out).toEqual({ id: 'XH-900', summary: 'Legacy XH-900', adaptedFromMajor: 1 });

    // Admin console receives explicit deprecationEndVersion notice
    const notices = registry.getPluginDeprecationNotices('legacy-ticket-plugin');
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      deprecated: true,
      extensionPoint: 'connect.ticket_system',
      pluginContractVersion: '1.0',
      currentContractVersion: '2.0',
      deprecationEndVersion: '3.0.0',
    });
    expect(notices[0]?.message).toContain('3.0.0');

    // Two-major-versions-behind (0.1 on 2.0 host) is strictly rejected!
    expect(() =>
      registry.registerCapability({
        pluginName: 'too-old-plugin',
        pluginVersion: '0.5.0',
        capabilityId: 'ancient.ticket',
        extensionPoint: 'connect.ticket_system',
        contractVersion: '0.1',
        invoke: () => Promise.resolve({}),
      }),
    ).toThrow(/single-major-version transition window/i);
  });
});
it('orders installed dependencies and guards active consumers and manifest scopes', async () => {
  const orgId = newId('org'),
    base = makeManifest('in_process', { name: 'base' });
  const host = createPluginTestHost({ manifest: base, activeOrgId: orgId });
  const manager = createPluginLifecycleManager({
    orgId,
    registry: createCapabilityRegistry(),
    services: host.services,
  });
  const bundle = (name: string, pluginDependencies: Record<string, string> = {}) => {
    const manifest = { ...base, name, pluginDependencies, capabilities: [] };
    return {
      manifest,
      hooks: {},
      runner: createInProcessPluginRunner({ manifest, services: host.services, builtin: true, methods: {} }),
    };
  };
  await expect(manager.install(bundle('app', { base: '^1' }))).rejects.toThrow();
  await manager.install(bundle('base'));
  await expect(manager.install(bundle('app', { base: '^2' }))).rejects.toThrow();
  await manager.install(bundle('app', { base: '~1.0.0' }));
  await expect(manager.upgrade('base', bundle('base', { app: '*' }))).rejects.toThrow(/循环/);
  expect((await manager.startAll(['app'])).map((r) => r.pluginName)).toEqual(['base', 'app']);
  for (const op of ['disable', 'stop', 'uninstall'] as const)
    await expect(manager[op]('base')).rejects.toMatchObject({
      platformCode: 'FASRUN_CONFLICT',
      details: { blocked: ['app'] },
    });
  const section = {
    key: 'limits',
    title: 'Limits',
    scope: 'team',
    permissionPoint: 'demo.run',
    fieldKeys: ['threshold'],
  };
  expect(parsePluginManifest({ ...base, settingsSections: [section] }).settingsSections).toHaveLength(1);
  expect(() => parsePluginManifest({ ...base, settingsSections: [{ ...section, fieldKeys: ['oops'] }] })).toThrow();
  expect(() => parsePluginManifest({ ...base, pluginDependencies: { bad: ' ' } })).toThrow();
});
it('isolates a failing plugin, permits one probe and closes after recovery', async () => {
  let time = 0,
    calls = 0;
  const registry = createCapabilityRegistry({ now: () => time });
  registry.registerCapability({
    pluginName: 'demo',
    capabilityId: 'check',
    extensionPoint: 'example',
    pluginVersion: '1.0.0',
    contractVersion: '1.0',
    invoke: () => {
      if (++calls <= 5) return Promise.reject(Error('private'));
      return Promise.resolve(true);
    },
  });
  const invoke = () => registry.invokeCapability('example', 'check', 'run', {}, makeInvocationContext(newId('org')));
  for (let i = 0; i < 5; i++) await expect(invoke()).rejects.toThrow();
  expect(registry.getPluginHealth('demo').state).toBe('open');
  await expect(invoke()).rejects.toMatchObject({ details: { problemCode: 'plugin.circuit_open' } });
  time += 30000;
  expect(registry.getPluginHealth('demo').state).toBe('half_open');
  const probe = invoke();
  await expect(invoke()).rejects.toThrow(/暂时/);
  await probe;
  expect(registry.getPluginHealth('demo').state).toBe('closed');
  expect(calls).toBe(6);
});

it('counts timed out calls without affecting a different plugin', async () => {
  const registry = createCapabilityRegistry({ failureThreshold: 1, timeoutMs: 10 });
  for (const name of ['stuck', 'fast'])
    registry.registerCapability({
      pluginName: name,
      capabilityId: name,
      extensionPoint: 'example',
      pluginVersion: '1.0.0',
      contractVersion: '1.0',
      invoke: () => (name === 'stuck' ? new Promise<never>(() => {}) : Promise.resolve('ok')),
    });
  const invoke = (id: string) =>
    registry.invokeCapability('example', id, 'run', {}, makeInvocationContext(newId('org')));
  await expect(invoke('stuck')).rejects.toMatchObject({ details: { problemCode: 'plugin.timeout' } });
  expect(registry.getPluginHealth('stuck').state).toBe('open');
  await expect(invoke('fast')).resolves.toBe('ok');
});

it('binds assistant tools to declared capabilities', () => {
  const base = makeManifest('in_process');
  const tool = {
    name: 'demo.lookup',
    title: '查询',
    description: '只读查询',
    readOnly: true,
    capabilityId: 'lookup',
    method: 'read',
  };
  expect(() => parsePluginManifest({ ...base, capabilities: [], assistantTools: [tool] })).toThrow();
  expect(
    parsePluginManifest({
      ...base,
      capabilities: [{ capabilityId: 'lookup', extensionPoint: 'lookup', methodMap: { read: 'read' } }],
      assistantTools: [tool],
    }).assistantTools,
  ).toEqual([tool]);
});
