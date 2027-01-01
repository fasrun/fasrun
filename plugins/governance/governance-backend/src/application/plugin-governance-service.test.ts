import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
// Unit tests for PluginGovernanceService: compatibility, permission diff, security-review SoD, approval,
// trusted publisher in_process guard, hierarchical config resolution, and lifecycle rollback (SF-9 T001, D-1, R-platform-023.S2, TC-PLG-007).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import type {
  PluginConfigRecord,
  PluginInstallationRecord,
  PluginReviewRequestRecord,
  TrustedPublisherRecord,
} from '@fasrun/plugin-governance-common';
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import type { PluginGovernanceRepository } from '../infrastructure/plugin-governance-repository.js';
import { registerPluginGovernanceRoutes } from './plugin-governance-routes.js';
import { createPluginGovernanceService } from './plugin-governance-service.js';

function createInMemoryRepo(): PluginGovernanceRepository {
  const installations = new Map<string, PluginInstallationRecord>();
  const requests = new Map<
    string,
    { record: PluginReviewRequestRecord; targetTeamIds: readonly string[]; targetProjectIds: readonly string[] }
  >();
  const configs = new Map<string, PluginConfigRecord>();
  const trusted = new Map<string, TrustedPublisherRecord>();

  return {
    seedPublisher: async () => {},
    seedInstallations: async () => {},
    listInstallations: (orgId) => Promise.resolve([...installations.values()].filter((i) => i.orgId === orgId)),
    getInstallationById: (orgId, id) => {
      const f = installations.get(id);
      return Promise.resolve(f && f.orgId === orgId ? f : undefined);
    },
    getInstallationByName: (orgId, name) =>
      Promise.resolve([...installations.values()].find((i) => i.orgId === orgId && i.pluginName === name)),
    upsertInstallation: (input) => {
      const existing = [...installations.values()].find(
        (i) => i.orgId === input.orgId && i.pluginName === input.pluginName,
      );
      const now = new Date().toISOString();
      const rec: PluginInstallationRecord = {
        id: existing?.id ?? newId('pli'),
        orgId: input.orgId,
        pluginName: input.pluginName,
        version: input.pluginVersion,
        previousVersion: input.previousVersion,
        publisher: input.publisher,
        runtimeMode: input.runtimeMode,
        source: input.source,
        artifactRef: input.artifactRef,
        contentSha256: input.contentSha256,
        status: input.status,
        manifest: input.manifest,
        grantedPermissions: input.grantedPermissions,
        targetTeamIds: input.targetTeamIds,
        targetProjectIds: input.targetProjectIds,
        businessDataPreserved: input.businessDataPreserved,
        deprecationNotice: { deprecated: false },
        installedBy: input.actorId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        versionLock: (existing?.versionLock ?? 0) + 1,
      };
      installations.set(rec.id, rec);
      return Promise.resolve(rec);
    },
    updateInstallationStatus: (input) => {
      const existing = installations.get(input.id);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: PluginInstallationRecord = {
        ...existing,
        status: input.status,
        ...(input.pluginVersion !== undefined ? { version: input.pluginVersion } : {}),
        ...(input.previousVersion !== undefined ? { previousVersion: input.previousVersion } : {}),
        ...(input.businessDataPreserved !== undefined ? { businessDataPreserved: input.businessDataPreserved } : {}),
        updatedAt: new Date().toISOString(),
        versionLock: existing.versionLock + 1,
      };
      installations.set(updated.id, updated);
      return Promise.resolve(updated);
    },
    listReviewRequests: (orgId) =>
      Promise.resolve([...requests.values()].map((r) => r.record).filter((r) => r.orgId === orgId)),
    getReviewRequestById: (orgId, id) => {
      const f = requests.get(id);
      return Promise.resolve(f && f.record.orgId === orgId ? f : undefined);
    },
    createReviewRequest: (input) => {
      const now = new Date().toISOString();
      const rec: PluginReviewRequestRecord = {
        id: newId('plr'),
        orgId: input.orgId,
        pluginName: input.pluginName,
        targetVersion: input.targetVersion,
        publisher: input.publisher,
        runtimeMode: input.runtimeMode,
        kind: input.kind,
        source: input.source,
        artifactRef: input.artifactRef,
        manifest: input.manifest,
        permissionDiff: input.permissionDiff,
        requiresSecurityReview: input.requiresSecurityReview,
        status: input.status,
        requestedBy: input.requestedBy,
        securityReviewedBy: null,
        securityReviewedAt: null,
        securityReviewNotes: null,
        approvedBy: null,
        approvedAt: null,
        decisionReason: null,
        createdAt: now,
        updatedAt: now,
      };
      requests.set(rec.id, {
        record: rec,
        targetTeamIds: input.targetTeamIds,
        targetProjectIds: input.targetProjectIds,
      });
      return Promise.resolve(rec);
    },
    recordSecurityReview: (input) => {
      const f = requests.get(input.id);
      if (!f || f.record.orgId !== input.orgId) return Promise.resolve(undefined);
      f.record = {
        ...f.record,
        status: input.status,
        securityReviewedBy: input.reviewerId,
        securityReviewedAt: new Date().toISOString(),
        securityReviewNotes: input.notes,
      };
      return Promise.resolve(f.record);
    },
    recordApprovalDecision: (input) => {
      const f = requests.get(input.id);
      if (!f || f.record.orgId !== input.orgId) return Promise.resolve(undefined);
      f.record = {
        ...f.record,
        status: input.status,
        approvedBy: input.approverId,
        approvedAt: new Date().toISOString(),
        decisionReason: input.reason,
      };
      return Promise.resolve(f.record);
    },
    upsertConfig: (input) => {
      const key = `${input.orgId}:${input.installationId}:${input.scopeType}:${input.scopeRefId}`;
      const existing = configs.get(key);
      const now = new Date().toISOString();
      const rec: PluginConfigRecord = {
        id: existing?.id ?? newId('plc'),
        orgId: input.orgId,
        installationId: input.installationId,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        values: input.values,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      configs.set(key, rec);
      return Promise.resolve(rec);
    },
    listConfigsForInstallation: (orgId, installationId) =>
      Promise.resolve([...configs.values()].filter((c) => c.orgId === orgId && c.installationId === installationId)),
    listTrustedPublishers: () => Promise.resolve([...trusted.values()]),
    isTrustedPublisher: (publisher) => Promise.resolve(trusted.has(publisher)),
    upsertTrustedPublisher: (input) => {
      const now = new Date().toISOString();
      const rec: TrustedPublisherRecord = {
        id: trusted.get(input.publisher)?.id ?? newId('ptp'),
        publisher: input.publisher,
        signingKeyRef: input.signingKeyRef,
        notes: input.notes,
        createdBy: input.actorId,
        createdAt: trusted.get(input.publisher)?.createdAt ?? now,
        updatedAt: now,
      };
      trusted.set(input.publisher, rec);
      return Promise.resolve(rec);
    },
  };
}

function makeFakeAudit(): { audit: AuditService; events: string[] } {
  const events: string[] = [];
  const audit: AuditService = {
    record(_ctx, action) {
      events.push(action);
      return Promise.resolve();
    },
    verifyChain() {
      return Promise.resolve({ ok: true, checkedCount: events.length });
    },
  };
  return { audit, events };
}

function sampleManifest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: 'acme-sync',
    version: '1.0.0',
    publisher: 'acme-corp',
    runtimeMode: 'wasm_sandbox',
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    configSchema: [
      {
        key: 'endpoint',
        type: 'string',
        description: 'Endpoint',
        defaultValue: 'https://default.test',
        scopes: ['organization', 'team', 'project'],
        overridable: true,
      },
      {
        key: 'enforceTls',
        type: 'boolean',
        description: 'TLS',
        defaultValue: true,
        scopes: ['organization'],
        overridable: false,
      },
    ],
    permissionPoints: [{ code: 'acme.sync', displayName: 'Sync', description: 'Sync' }],
    permissions: {
      platformServices: ['config', 'outbound'],
      outboundDomains: ['api.acme.test'],
      dataCategories: ['ticket'],
      fileStorageQuotaBytes: 1024,
      publishEvents: [],
      subscribeEvents: [],
    },
    integrity: { contentSha256: 'b'.repeat(64), publisherSignature: 'sig' },
    ...overrides,
  };
}

describe('TC-PLG-007 PluginGovernanceService SoD, trusted publishers, config hierarchy & rollback', () => {
  it('enforces requester/reviewer SoD, blocks unreviewed approval, enforces trusted publisher for in_process, and resolves org->team->project configs', async () => {
    const orgId = newId('org');
    const repo = createInMemoryRepo();
    const { audit, events } = makeFakeAudit();
    const svc = createPluginGovernanceService({ repository: repo, audit, currentFasrunVersion: '1.2.0' });

    // Incompatible version rejected
    await expect(
      svc.submitRequest({
        orgId,
        requestedBy: 'mem_lead',
        requestId: newId('req'),
        payload: {
          kind: 'install',
          source: 'npm',
          artifactRef: '@acme/sync@1.0.0',
          manifest: sampleManifest({ compatibility: { fasrunVersionRange: '>=2.0.0 <3.0.0' } }),
        },
      }),
    ).rejects.toThrow(/incompatible/i);

    // Untrusted in_process rejected
    await expect(
      svc.submitRequest({
        orgId,
        requestedBy: 'mem_lead',
        requestId: newId('req'),
        payload: {
          kind: 'install',
          source: 'npm',
          artifactRef: '@acme/sync@1.0.0',
          manifest: sampleManifest({ runtimeMode: 'in_process' }),
        },
      }),
    ).rejects.toThrow(/trusted publisher/i);

    // Register trusted publisher -> in_process request accepted and requires security review
    await svc.registerTrustedPublisher({
      payload: { publisher: 'acme-corp', signingKeyRef: 'kms://acme-key', notes: 'Enterprise partner' },
      actorId: 'mem_plt',
      requestId: newId('req'),
    });
    expect(await svc.listTrustedPublishers()).toHaveLength(1);

    const req = await svc.submitRequest({
      orgId,
      requestedBy: 'mem_lead',
      requestId: newId('req'),
      payload: {
        kind: 'install',
        source: 'offline_bundle',
        artifactRef: 'bundle://acme-sync-1.0.0.tar.gz',
        manifest: sampleManifest({ runtimeMode: 'in_process' }),
      },
    });
    expect(req.requiresSecurityReview).toBe(true);
    expect(req.status).toBe('pending_security_review');

    // Requester self-review -> 403 SoD violation!
    await expect(
      svc.securityReviewRequest({
        orgId,
        reviewRequestId: req.id,
        reviewerId: 'mem_lead',
        requestId: newId('req'),
        payload: { decision: 'approve', notes: 'self approve attempt' },
      }),
    ).rejects.toThrow(/separation of duties/i);

    // Org admin approving BEFORE security review -> 403 blocked!
    await expect(
      svc.approveRequest({
        orgId,
        reviewRequestId: req.id,
        approverId: 'mem_orgadmin',
        requestId: newId('req'),
        payload: { decision: 'approve' },
      }),
    ).rejects.toThrow(/security review before approval/i);

    // Independent security admin approves review -> org admin approves + grants permission point!
    const reviewed = await svc.securityReviewRequest({
      orgId,
      reviewRequestId: req.id,
      reviewerId: 'mem_secadmin',
      requestId: newId('req'),
      payload: { decision: 'approve', notes: 'Manifest & contract report verified' },
    });
    expect(reviewed.status).toBe('security_reviewed');

    const approved = await svc.approveRequest({
      orgId,
      reviewRequestId: req.id,
      approverId: 'mem_orgadmin',
      requestId: newId('req'),
      payload: {
        decision: 'approve',
        permissionGrants: [{ permissionCode: 'acme.sync', roles: ['team_lead', 'member'] }],
      },
    });
    expect(approved.installation?.status).toBe('installed');
    expect(approved.installation?.grantedPermissions).toEqual([
      { permissionCode: 'acme.sync', roles: ['team_lead', 'member'] },
    ]);

    const instId = approved.installation!.id;
    // Hierarchical config org -> team -> project + non-overridable lock
    await svc.upsertConfig({
      orgId,
      installationId: instId,
      actorId: 'mem_orgadmin',
      requestId: newId('req'),
      payload: {
        scopeType: 'organization',
        scopeRefId: orgId,
        values: { endpoint: 'https://org.test', enforceTls: true },
      },
    });
    await svc.upsertConfig({
      orgId,
      installationId: instId,
      actorId: 'mem_orgadmin',
      requestId: newId('req'),
      payload: {
        scopeType: 'team',
        scopeRefId: 'team_1',
        values: { endpoint: 'https://team.test', enforceTls: false },
      },
    });
    const eff = await svc.resolveEffectiveConfig({ orgId, installationId: instId, teamId: 'team_1' });
    expect(eff.effectiveValues['endpoint']).toBe('https://team.test');
    expect(eff.effectiveValues['enforceTls']).toBe(true);

    // Upgrade without added permissions -> auto-cleared for approval + rollback restores 1.0.0!
    const upgReq = await svc.submitRequest({
      orgId,
      requestedBy: 'mem_lead',
      requestId: newId('req'),
      payload: {
        kind: 'upgrade',
        source: 'npm',
        artifactRef: '@acme/sync@1.1.0',
        manifest: sampleManifest({ version: '1.1.0', runtimeMode: 'wasm_sandbox' }),
      },
    });
    expect(upgReq.requiresSecurityReview).toBe(false);
    const upgApproved = await svc.approveRequest({
      orgId,
      reviewRequestId: upgReq.id,
      approverId: 'mem_orgadmin',
      requestId: newId('req'),
      payload: { decision: 'approve' },
    });
    expect(upgApproved.installation?.version).toBe('1.1.0');
    expect(upgApproved.installation?.previousVersion).toBe('1.0.0');

    const rolled = await svc.transitionLifecycle({
      orgId,
      installationId: instId,
      actorId: 'mem_orgadmin',
      requestId: newId('req'),
      payload: { action: 'rollback', reason: 'Post-upgrade health check failed' },
    });
    expect(rolled.version).toBe('1.0.0');
    expect(rolled.manifest['version']).toBe('1.0.0');
    expect(events).toContain('governance.plugin.rolled_back');

    // Also test reject branches for securityReview and approveRequest
    const rejReq = await svc.submitRequest({
      orgId,
      requestedBy: 'mem_lead',
      requestId: newId('req'),
      payload: {
        kind: 'install',
        source: 'npm',
        artifactRef: '@acme/reject-me@1.0.0',
        manifest: sampleManifest({ name: 'acme-reject' }),
      },
    });
    const rejectedReview = await svc.securityReviewRequest({
      orgId,
      reviewRequestId: rejReq.id,
      reviewerId: 'mem_secadmin',
      requestId: newId('req'),
      payload: { decision: 'reject', notes: 'Disallowed outbound domain' },
    });
    expect(rejectedReview.status).toBe('rejected');
  });

  it('exercises registerPluginGovernanceRoutes HTTP endpoints and problem+json error handling', async () => {
    const orgId = newId('org');
    const repo = createInMemoryRepo();
    const { audit } = makeFakeAudit();
    const svc = createPluginGovernanceService({ repository: repo, audit, currentFasrunVersion: '1.2.0' });

    const app = Fastify({ logger: false });
    let activeActor: { orgId: string; principalId: string; memberId: string } | undefined;
    app.addHook('onRequest', (request, _reply, done) => {
      if (activeActor) {
        (request as unknown as { fasrunPrincipal?: unknown }).fasrunPrincipal = {
          ...activeActor,
          orgId: request.url.includes('/platform/') ? PLATFORM_ORG_ID : activeActor.orgId,
          principalType: 'user',
          roles: ['org_admin'],
        };
      }
      done();
    });
    registerPluginGovernanceRoutes(app, {
      prefix: '/api/v1/governance',
      pluginGovernanceService: svc,
      canReadPlugins: () => Promise.resolve(true),
      pluginAccess: (req, _item, _team, point) =>
        Promise.resolve(point === 'plugin.approve' && req.fasrunPrincipal?.memberId === 'mem_orgadmin'),
      activePluginTeam: () => Promise.resolve(true),
    });
    await app.ready();

    try {
      // Unauthenticated -> 401
      const unauth = await app.inject({ method: 'GET', url: '/api/v1/governance/plugins' });
      expect(unauth.statusCode).toBe(401);

      activeActor = { orgId, principalId: 'mem_lead', memberId: 'mem_lead' };
      // Invalid payload -> 422 ZodError
      const badBody = await app.inject({
        method: 'POST',
        url: '/api/v1/governance/plugins/requests',
        payload: { kind: 'install' },
      });
      expect(badBody.statusCode).toBe(422);

      // Register trusted publisher
      const tpRes = await app.inject({
        method: 'POST',
        url: '/api/v1/governance/platform/trusted-publishers',
        payload: { publisher: 'acme-corp', signingKeyRef: 'kms://acme', notes: 'Trusted' },
      });
      expect(tpRes.statusCode).toBe(201);
      const tpList = await app.inject({ method: 'GET', url: '/api/v1/governance/platform/trusted-publishers' });
      expect(tpList.statusCode).toBe(200);

      // Submit install request
      const reqRes = await app.inject({
        method: 'POST',
        url: '/api/v1/governance/plugins/requests',
        payload: {
          kind: 'install',
          source: 'npm',
          artifactRef: '@acme/sync@1.0.0',
          manifest: sampleManifest(),
        },
      });
      expect(reqRes.statusCode).toBe(201);
      const reqId = reqRes.json<{ request: { id: string } }>().request.id;

      const listReqRes = await app.inject({ method: 'GET', url: '/api/v1/governance/plugins/requests' });
      expect(listReqRes.statusCode).toBe(200);

      // Self security review -> 403
      const selfRev = await app.inject({
        method: 'POST',
        url: `/api/v1/governance/plugins/requests/${reqId}/security-review`,
        payload: { decision: 'approve', notes: 'self' },
      });
      expect(selfRev.statusCode).toBe(403);

      // Independent security review -> 200
      activeActor = { orgId, principalId: 'mem_secadmin', memberId: 'mem_secadmin' };
      const revOk = await app.inject({
        method: 'POST',
        url: `/api/v1/governance/plugins/requests/${reqId}/security-review`,
        payload: { decision: 'approve', notes: 'ok' },
      });
      expect(revOk.statusCode).toBe(200);

      // Org admin approve -> 200
      activeActor = { orgId, principalId: 'mem_orgadmin', memberId: 'mem_orgadmin' };
      const appOk = await app.inject({
        method: 'POST',
        url: `/api/v1/governance/plugins/requests/${reqId}/approve`,
        payload: { decision: 'approve' },
      });
      expect(appOk.statusCode).toBe(200);
      const instId = appOk.json<{ installation: { id: string } }>().installation.id;

      // List installed plugins
      const listInst = await app.inject({ method: 'GET', url: '/api/v1/governance/plugins' });
      expect(listInst.statusCode).toBe(200);

      const admin = activeActor;
      activeActor = { orgId, principalId: 'mem_lead', memberId: 'mem_lead' };
      const denied = await app.inject({
        method: 'PUT',
        url: `/api/v1/governance/plugins/${instId}/config`,
        payload: { scopeType: 'organization', scopeRefId: orgId, values: { endpoint: 'https://deny.test' } },
      });
      expect(denied.statusCode).toBe(403);
      activeActor = admin;
      // Config upsert & effective resolution
      const putCfg = await app.inject({
        method: 'PUT',
        url: `/api/v1/governance/plugins/${instId}/config`,
        payload: { scopeType: 'organization', scopeRefId: orgId, values: { endpoint: 'https://cfg.test' } },
      });
      expect(putCfg.statusCode).toBe(200);
      const getCfg = await app.inject({ method: 'GET', url: `/api/v1/governance/plugins/${instId}/config` });
      expect(getCfg.statusCode).toBe(200);

      // Lifecycle transition & 404 on missing installation
      const lifeRes = await app.inject({
        method: 'POST',
        url: `/api/v1/governance/plugins/${instId}/lifecycle`,
        payload: { action: 'enable' },
      });
      expect(lifeRes.statusCode).toBe(200);
      const notFound = await app.inject({
        method: 'POST',
        url: '/api/v1/governance/plugins/pli_missing/lifecycle',
        payload: { action: 'enable' },
      });
      expect(notFound.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
