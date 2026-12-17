// Unit tests for PluginTestHost and all 11 simulated platform services (SF-9 T001, D-1, R-platform-023.S1, TC-PLG-002).
import { PLUGIN_PLATFORM_SERVICE_NAMES, type PluginManifest } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { describe, expect, it } from 'vitest';
import { createPluginTestHost } from './plugin-test-host.js';

function makeSandboxManifest(): PluginManifest {
  return {
    name: 'acme-ticket-sync',
    version: '1.0.0',
    publisher: 'acme-corp',
    packages: [{ name: '@acme/plugin-ticket-wasm', role: 'backend-module' }],
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    runtimeMode: 'wasm_sandbox',
    capabilities: [
      {
        capabilityId: 'acme.ticket',
        extensionPoint: 'connect.ticket_provider',
        contractVersion: '1.0',
        methodMap: { fetchIssue: 'fetch_issue' },
      },
    ],
    configSchema: [
      {
        key: 'baseUrl',
        type: 'string',
        description: 'Base URL',
        defaultValue: 'https://tickets.acme.test',
        scopes: ['organization', 'team', 'project'],
        overridable: true,
      },
      {
        key: 'lockedPolicy',
        type: 'boolean',
        description: 'Org locked flag',
        defaultValue: true,
        scopes: ['organization'],
        overridable: false,
      },
    ],
    permissionPoints: [
      {
        code: 'acme.trigger_sync',
        displayName: '触发同步',
        description: 'Trigger ticket synchronization',
        suggestedRoles: ['team_lead', 'member'],
      },
    ],
    permissions: {
      platformServices: [...PLUGIN_PLATFORM_SERVICE_NAMES],
      dataCategories: ['ticket'],
      dataLabels: ['untrusted'],
      outboundDomains: ['tickets.acme.test', '*.sandbox.acme.test'],
      fileStorageQuotaBytes: 1024,
      publishEvents: ['acme.ticket.synced'],
      subscribeEvents: ['orchestration.work.created'],
      registeredSteps: ['acme.sync_step'],
      extensionPoints: ['connect.ticket_provider'],
    },
    lifecycleHooks: ['install', 'enable', 'start', 'stop', 'disable', 'uninstall'],
    integrity: {
      contentSha256: 'a'.repeat(64),
      publisherSignature: 'sig-placeholder',
    },
  };
}

describe('TC-PLG-002 PluginTestHost with all 11 simulated platform services (R-platform-023.S1)', () => {
  it('TC-PLG-002 exercises all 11 platform services and enforces sandbox isolation boundaries', async () => {
    const orgA = newId('org');
    const orgB = newId('org');
    const host = createPluginTestHost({
      manifest: makeSandboxManifest(),
      activeOrgId: orgA,
      policyAllowedOutboundDomains: ['tickets.acme.test'],
      secrets: { api_token: 'super-secret-value-999' },
      outboundHandler: (req) => ({
        status: 200,
        headers: { 'content-type': 'application/json' },
        bodyText: JSON.stringify({ echoedAuth: req.headers['authorization'] }),
      }),
    });

    // 1. Config hierarchy: org -> team -> project + non-overridable lock
    host.setConfigValue('organization', orgA, 'baseUrl', 'https://org.acme.test');
    host.setConfigValue('organization', orgA, 'lockedPolicy', true);
    host.setConfigValue('team', 'team_1', 'baseUrl', 'https://team.acme.test');
    host.setConfigValue('team', 'team_1', 'lockedPolicy', false);
    host.setConfigValue('project', 'proj_1', 'baseUrl', 'https://proj.acme.test');
    expect(await host.services.config.get('baseUrl', { orgId: orgA, teamId: 'team_1', projectId: 'proj_1' })).toBe(
      'https://proj.acme.test',
    );
    expect(await host.services.config.get('lockedPolicy', { orgId: orgA, teamId: 'team_1' })).toBe(true);

    // 2. Secrets: ref works, plaintext blocked in wasm_sandbox
    expect(await host.services.secrets.getSecretRef('api_token')).toBe('{{secret:api_token}}');
    await expect(host.services.secrets.getPlaintext('api_token')).rejects.toThrow(/cannot read plaintext secret/i);

    // 3. Logger redacts secrets automatically
    host.services.logger.info('Calling with super-secret-value-999', { api_token: 'super-secret-value-999' });
    expect(host.logEntries[0]?.message).not.toContain('super-secret-value-999');
    expect(host.logEntries[0]?.fields['api_token']).toBe('[REDACTED]');

    // 4. Telemetry automatically tags plugin ID
    host.services.telemetry.recordMetric('sync.count', 1);
    host.services.telemetry.recordSpan('sync.run', 12);
    expect(host.telemetry).toHaveLength(2);
    expect(host.telemetry[0]?.attributes['fasrun.plugin.id']).toBe('acme-ticket-sync');

    // 5. Database enforces org RLS
    await host.services.database.putRecord(orgA, 'tickets', 't1', { title: 'Fix' });
    expect((await host.services.database.getRecord(orgA, 'tickets', 't1'))?.['title']).toBe('Fix');
    await expect(host.services.database.getRecord(orgB, 'tickets', 't1')).rejects.toThrow(/cross-organization/i);

    // 6. FileStorage enforces quota & path traversal
    await host.services.fileStorage.put('cache/item.txt', Buffer.from('hello'));
    expect(await host.services.fileStorage.getUsageBytes()).toBe(5);
    await expect(host.services.fileStorage.put('huge.bin', new Uint8Array(2048))).rejects.toThrow(/quota/i);
    await expect(host.services.fileStorage.put('../escape.txt', Buffer.from('x'))).rejects.toThrow(/traversal/i);

    // 7. DataRef write & audited read
    const written = await host.services.dataRef.write({
      orgId: orgA,
      kind: 'ticket_body',
      content: 'issue text',
      labels: { source: 'acme:ticket', trust: 'untrusted', readScope: [`org:${orgA}`] },
    });
    const read = await host.services.dataRef.read({ orgId: orgA, ref: written.ref, requestId: newId('req') });
    expect(Buffer.from(read.content).toString('utf8')).toBe('issue text');

    // 8. Auth custom permission point grant/check
    expect(await host.services.auth.hasPermission('acme.trigger_sync')).toBe(false);
    host.grantPermission('acme.trigger_sync');
    expect(await host.services.auth.hasPermission('acme.trigger_sync')).toBe(true);

    // 9. Audit records plugin as actorId
    const aud = await host.services.audit.record({ orgId: orgA, action: 'acme.sync.done', requestId: newId('req') });
    expect(aud.actorId).toBe('plugin:acme-ticket-sync');

    // 10. Events enforce manifest declarations
    const received: string[] = [];
    const unsub = host.services.events.subscribe('orchestration.work.created', (e) => {
      received.push(e.topic);
    });
    await host.emitPlatformEvent('orchestration.work.created', orgA, { workId: 'wrk_1' });
    expect(received).toEqual(['orchestration.work.created']);
    unsub();
    await host.services.events.publish('acme.ticket.synced', { ok: true }, orgA);
    await expect(host.services.events.publish('undeclared.event', {}, orgA)).rejects.toThrow(/undeclared event/i);

    // 11. Outbound proxy enforces manifest ∩ policy allowlist AND substitutes secret on gateway side
    const okRes = await host.services.outbound.fetch({
      url: 'https://tickets.acme.test/api/issues',
      headers: { authorization: 'Bearer {{secret:api_token}}' },
    });
    expect(okRes.status).toBe(200);
    expect(JSON.parse(okRes.bodyText)).toEqual({ echoedAuth: 'Bearer super-secret-value-999' });
    await expect(host.services.outbound.fetch({ url: 'https://evil.example.com/steal' })).rejects.toThrow(
      /domain_not_in_manifest/,
    );
    await expect(host.services.outbound.fetch({ url: 'https://api.sandbox.acme.test/x' })).rejects.toThrow(
      /domain_blocked_by_security_policy/,
    );
  });
});
