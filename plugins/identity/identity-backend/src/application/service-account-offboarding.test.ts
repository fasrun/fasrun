// Unit tests for service accounts, directory sync, 5-step offboarding, and admin routes (SF-8 T002, D-2, R-identity-007, TC-ID-001, TC-ID-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  HUMAN_ONLY_ROLES,
  type DirectorySyncRun,
  type ExternalAccountLink,
  type Member,
  type RoleAssignment,
  type ServiceAccount,
  type ServiceAccountToken,
  type Team,
} from '@fasrun/plugin-identity-common';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import type { RbacRepository } from '../infrastructure/rbac-repository.js';
import type { ServiceAccountRepository } from '../infrastructure/service-account-repository.js';
import { createIdentityAuthProvider } from '../starter/plugin.js';
import { createDeviceAuthService } from './device-auth-service.js';
import { createDirectorySyncService } from './directory-sync-service.js';
import { registerIdentityAdminRoutes } from './identity-admin-routes.js';
import { createMemberOffboardingService } from './member-offboarding-service.js';
import { createAuthzService, evaluateSeparationOfDuties } from './rbac-evaluator.js';
import {
  createServiceAccountService,
  hashServiceAccountToken,
  parseOrgIdFromServiceAccountToken,
} from './service-account-service.js';

interface RecordedAudit {
  orgId: string;
  actorId: string;
  requestId: string;
  action: string;
  details: Readonly<Record<string, unknown>>;
}

function createFakeAudit() {
  const events: RecordedAudit[] = [];
  const audit: AuditService = {
    record(ctx, action, details) {
      events.push({
        orgId: ctx.orgId,
        actorId: ctx.actorId,
        requestId: ctx.requestId ?? 'req',
        action,
        details: details ?? {},
      });
      return Promise.resolve();
    },
  };
  return { audit, events };
}

function createInMemoryRepos() {
  const teams = new Map<string, Team>();
  const members = new Map<string, Member>();
  const teamMemberships: Array<{ orgId: string; teamId: string; memberId: string }> = [];
  const links = new Map<string, ExternalAccountLink>();
  const roleAssignments = new Map<string, RoleAssignment>();
  const serviceAccounts = new Map<string, ServiceAccount>();
  const serviceAccountTokens = new Map<string, ServiceAccountToken & { tokenHash: string }>();
  const syncRuns: DirectorySyncRun[] = [];

  const directoryRepository: IdentityDirectoryRepository = {
    allActiveFeishuMembers: vi.fn(),
    memberNames: vi.fn(),
    updateTeam: vi.fn(),
    deactivateTeam: vi.fn(),
    removeMemberFromTeam: vi.fn(),
    reactivateMember: vi.fn(),
    updateMemberExternalSubject: vi.fn(),
    createOrganization: vi.fn(),
    getOrganization: vi.fn(),
    deactivateOrganization: vi.fn(),
    archiveOrganization: vi.fn(),
    createTeam(input) {
      const now = new Date().toISOString();
      const row: Team = {
        id: newId('tem'),
        orgId: input.orgId,
        name: input.name,
        slug: input.slug,
        syncSource: input.syncSource ?? 'manual',
        deactivatedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      teams.set(row.id, row);
      return Promise.resolve(row);
    },
    listTeams(orgId) {
      return Promise.resolve([...teams.values()].filter((t) => t.orgId === orgId));
    },
    createMember(input) {
      const now = new Date().toISOString();
      const row: Member = {
        id: newId('mem'),
        orgId: input.orgId,
        name: input.name,
        email: input.email,
        source: input.source ?? 'idp',
        externalSubject: input.externalSubject ?? null,
        deactivatedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      members.set(row.id, row);
      return Promise.resolve(row);
    },
    getMemberById(orgId, memberId) {
      const m = members.get(memberId);
      return Promise.resolve(m && m.orgId === orgId ? m : undefined);
    },
    findMemberBySubject(orgId, externalSubject) {
      return Promise.resolve(
        [...members.values()].find((m) => m.orgId === orgId && m.externalSubject === externalSubject),
      );
    },
    findMemberByEmail(orgId, email) {
      return Promise.resolve([...members.values()].find((m) => m.orgId === orgId && m.email === email));
    },
    listMembers(orgId) {
      return Promise.resolve([...members.values()].filter((m) => m.orgId === orgId));
    },
    deactivateMember(orgId, memberId) {
      const existing = members.get(memberId);
      if (!existing || existing.orgId !== orgId) return Promise.resolve(undefined);
      const now = new Date().toISOString();
      const updated: Member = { ...existing, deactivatedAt: now, updatedAt: now };
      members.set(memberId, updated);
      return Promise.resolve(updated);
    },
    addMemberToTeam(input) {
      teamMemberships.push({ orgId: input.orgId, teamId: input.teamId, memberId: input.memberId });
      return Promise.resolve({
        id: newId('tmb'),
        orgId: input.orgId,
        teamId: input.teamId,
        memberId: input.memberId,
        createdAt: new Date().toISOString(),
      });
    },
    listTeamsForMember(orgId, memberId) {
      const ids = new Set(
        teamMemberships.filter((tm) => tm.orgId === orgId && tm.memberId === memberId).map((tm) => tm.teamId),
      );
      return Promise.resolve([...teams.values()].filter((t) => t.orgId === orgId && ids.has(t.id)));
    },
    listMembersInTeam(orgId, teamId) {
      const ids = new Set(
        teamMemberships.filter((tm) => tm.orgId === orgId && tm.teamId === teamId).map((tm) => tm.memberId),
      );
      return Promise.resolve([...members.values()].filter((m) => m.orgId === orgId && ids.has(m.id)));
    },
    upsertExternalAccountLink(input) {
      const existing = [...links.values()].find(
        (l) => l.orgId === input.orgId && l.provider === input.provider && l.externalUserId === input.externalUserId,
      );
      const now = new Date().toISOString();
      if (existing) {
        const updated: ExternalAccountLink = {
          ...existing,
          memberId: input.memberId,
          externalUsername: input.externalUsername ?? existing.externalUsername,
          status: input.status,
          updatedAt: now,
          version: existing.version + 1,
        };
        links.set(updated.id, updated);
        return Promise.resolve(updated);
      }
      const created: ExternalAccountLink = {
        id: newId('eal'),
        orgId: input.orgId,
        memberId: input.memberId,
        provider: input.provider,
        externalUserId: input.externalUserId,
        externalUsername: input.externalUsername ?? null,
        status: input.status,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      links.set(created.id, created);
      return Promise.resolve(created);
    },
    findExternalAccountLink(orgId, provider, externalUserId) {
      return Promise.resolve(
        [...links.values()].find(
          (l) => l.orgId === orgId && l.provider === provider && l.externalUserId === externalUserId,
        ),
      );
    },
    getExternalAccountLinkById(orgId, linkId) {
      const l = links.get(linkId);
      return Promise.resolve(l && l.orgId === orgId ? l : undefined);
    },
    listExternalAccountLinksForMember: () => Promise.resolve([]),
    listPendingExternalAccountLinks(orgId) {
      return Promise.resolve(
        [...links.values()].filter((l) => l.orgId === orgId && l.status === 'pending_confirmation'),
      );
    },
    restorePendingLink(link) {
      links.set(link.id, { ...link, memberId: null, status: 'pending_confirmation', version: link.version + 1 });
      return Promise.resolve();
    },
    confirmExternalAccountLink(orgId, linkId, memberId) {
      const existing = links.get(linkId);
      if (!existing || existing.orgId !== orgId) return Promise.resolve(undefined);
      const updated: ExternalAccountLink = {
        ...existing,
        memberId,
        status: 'linked',
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      links.set(linkId, updated);
      return Promise.resolve(updated);
    },
    createLocalAdmin: vi.fn(),
    findByUsername: vi.fn(),
  };

  const rbacRepository: RbacRepository = {
    listActiveRoleAssignments(orgId, memberId) {
      return Promise.resolve(
        [...roleAssignments.values()].filter(
          (a) => a.orgId === orgId && a.memberId === memberId && a.revokedAt === null,
        ),
      );
    },
    listAllActiveRoleAssignments(orgId) {
      return Promise.resolve([...roleAssignments.values()].filter((a) => a.orgId === orgId && a.revokedAt === null));
    },
    insertRoleAssignment(input) {
      const now = new Date().toISOString();
      const row: RoleAssignment = {
        id: newId('ras'),
        orgId: input.orgId,
        memberId: input.memberId,
        roleCode: input.roleCode,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      roleAssignments.set(row.id, row);
      return Promise.resolve(row);
    },
    revokeRoleAssignment(orgId, assignmentId) {
      const existing = roleAssignments.get(assignmentId);
      if (!existing || existing.orgId !== orgId) return Promise.resolve(undefined);
      const updated: RoleAssignment = {
        ...existing,
        revokedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      roleAssignments.set(assignmentId, updated);
      return Promise.resolve(updated);
    },
    listOrgPermissionRules: () => Promise.resolve([]),
    upsertPermissionRule: vi.fn(),
  };

  const stripHash = (tok: ServiceAccountToken & { tokenHash: string }): ServiceAccountToken => ({
    id: tok.id,
    orgId: tok.orgId,
    serviceAccountId: tok.serviceAccountId,
    tokenPrefix: tok.tokenPrefix,
    scopes: tok.scopes,
    expiresAt: tok.expiresAt,
    revokedAt: tok.revokedAt,
    lastUsedAt: tok.lastUsedAt,
    createdAt: tok.createdAt,
    updatedAt: tok.updatedAt,
    createdBy: tok.createdBy,
    version: tok.version,
  });

  const serviceAccountRepository: ServiceAccountRepository = {
    createServiceAccount(input) {
      const now = new Date().toISOString();
      const row: ServiceAccount = {
        id: newId('sac'),
        orgId: input.orgId,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        name: input.name,
        description: input.description,
        deactivatedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      serviceAccounts.set(row.id, row);
      return Promise.resolve(row);
    },
    getServiceAccountById(orgId, serviceAccountId) {
      const sa = serviceAccounts.get(serviceAccountId);
      return Promise.resolve(sa && sa.orgId === orgId ? sa : undefined);
    },
    listServiceAccounts(orgId, filter) {
      return Promise.resolve(
        [...serviceAccounts.values()].filter((sa) => {
          if (sa.orgId !== orgId) return false;
          if (filter?.scopeType && sa.scopeType !== filter.scopeType) return false;
          if (filter?.scopeRefId && sa.scopeRefId !== filter.scopeRefId) return false;
          if (!filter?.includeDeactivated && sa.deactivatedAt !== null) return false;
          return true;
        }),
      );
    },
    deactivateServiceAccount(orgId, serviceAccountId, now = new Date()) {
      const sa = serviceAccounts.get(serviceAccountId);
      if (!sa || sa.orgId !== orgId) return Promise.resolve(undefined);
      const updated: ServiceAccount = {
        ...sa,
        deactivatedAt: now.toISOString(),
        updatedAt: now.toISOString(),
        version: sa.version + 1,
      };
      serviceAccounts.set(serviceAccountId, updated);
      return Promise.resolve(updated);
    },
    insertServiceAccountToken(input) {
      const now = new Date().toISOString();
      const row = {
        id: newId('sat'),
        orgId: input.orgId,
        serviceAccountId: input.serviceAccountId,
        tokenPrefix: input.tokenPrefix,
        tokenHash: input.tokenHash,
        scopes: [...input.scopes],
        expiresAt: input.expiresAt.toISOString(),
        revokedAt: null,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      serviceAccountTokens.set(row.id, row);
      return Promise.resolve(stripHash(row));
    },
    getServiceAccountTokenById(orgId, tokenId) {
      const tok = serviceAccountTokens.get(tokenId);
      if (!tok || tok.orgId !== orgId) return Promise.resolve(undefined);
      return Promise.resolve(stripHash(tok));
    },
    findServiceAccountTokenByHash(orgId, tokenHash) {
      const tok = [...serviceAccountTokens.values()].find((t) => t.orgId === orgId && t.tokenHash === tokenHash);
      if (!tok) return Promise.resolve(undefined);
      return Promise.resolve(stripHash(tok));
    },
    listServiceAccountTokens(orgId, serviceAccountId) {
      return Promise.resolve(
        [...serviceAccountTokens.values()]
          .filter((t) => t.orgId === orgId && t.serviceAccountId === serviceAccountId)
          .map(stripHash),
      );
    },
    revokeServiceAccountToken(orgId, tokenId, now = new Date()) {
      const tok = serviceAccountTokens.get(tokenId);
      if (!tok || tok.orgId !== orgId) return Promise.resolve(undefined);
      const updated = { ...tok, revokedAt: now.toISOString(), updatedAt: now.toISOString(), version: tok.version + 1 };
      serviceAccountTokens.set(tokenId, updated);
      return Promise.resolve(stripHash(updated));
    },
    revokeAllTokensForServiceAccount(orgId, serviceAccountId, now = new Date()) {
      let count = 0;
      for (const [id, tok] of serviceAccountTokens.entries()) {
        if (tok.orgId === orgId && tok.serviceAccountId === serviceAccountId && tok.revokedAt === null) {
          serviceAccountTokens.set(id, { ...tok, revokedAt: now.toISOString(), updatedAt: now.toISOString() });
          count += 1;
        }
      }
      return Promise.resolve(count);
    },
    touchServiceAccountTokenLastUsed(orgId, tokenId, now = new Date()) {
      const tok = serviceAccountTokens.get(tokenId);
      if (tok && tok.orgId === orgId) {
        serviceAccountTokens.set(tokenId, { ...tok, lastUsedAt: now.toISOString(), updatedAt: now.toISOString() });
      }
      return Promise.resolve();
    },
    insertDirectorySyncRun(input) {
      const now = new Date().toISOString();
      const row: DirectorySyncRun = {
        id: newId('dsr'),
        orgId: input.orgId,
        provider: input.provider,
        addedCount: input.addedCount,
        deactivatedCount: input.deactivatedCount,
        pendingLinkCount: input.pendingLinkCount,
        status: input.status,
        summary: { ...input.summary },
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      syncRuns.unshift(row);
      return Promise.resolve(row);
    },
    listDirectorySyncRuns(orgId) {
      return Promise.resolve(syncRuns.filter((r) => r.orgId === orgId));
    },
  };

  return { directoryRepository, rbacRepository, serviceAccountRepository, serviceAccountTokens };
}

describe('TC-ID-001 Service Accounts: ownership, token rotation/revocation, interactive login & human role boundaries (R-identity-007.S1)', () => {
  it('TC-ID-001 creates org/team service accounts, hashes tokens, rotates & revokes tokens, and enforces scope bounds', async () => {
    const orgId = newId('org');
    const teamId = newId('tem');
    const actorId = newId('mem');
    let nowMs = Date.parse('2026-06-01T00:00:00.000Z');
    const { audit, events } = createFakeAudit();
    const { serviceAccountRepository, serviceAccountTokens } = createInMemoryRepos();

    let canCreate = true;
    const service = createServiceAccountService({
      canDelegate: (_actor, _sa, scope) => Promise.resolve(scope !== 'work.create' || canCreate),
      repository: serviceAccountRepository,
      audit,
      clock: () => new Date(nowMs),
    });

    // Reject cross-org scopeRefId for organization-scoped account
    await expect(
      service.createServiceAccount({
        orgId,
        payload: { scopeType: 'organization', scopeRefId: newId('org'), name: 'wrong-org', description: '' },
        actorId,
        requestId: 'req-1',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    const sa = await service.createServiceAccount({
      orgId,
      payload: {
        scopeType: 'team',
        scopeRefId: teamId,
        name: 'nightly-scheduler',
        description: 'Scheduled automation account',
      },
      actorId,
      requestId: 'req-2',
    });
    expect(sa.id.startsWith('sac_')).toBe(true);
    expect(sa.scopeType).toBe('team');
    expect(await service.getServiceAccount(orgId, sa.id)).toEqual(sa);
    expect(await service.listServiceAccounts(orgId, { scopeType: 'team', scopeRefId: teamId })).toHaveLength(1);

    for (const forbidden of [
      'pr.merge',
      '*',
      'org.provision',
      'platform.upgrade',
      'telemetry.manage',
      'platform.backup_view',
    ])
      await expect(
        service.issueToken({
          orgId,
          serviceAccountId: sa.id,
          payload: { scopes: [forbidden], expiresInDays: 30 },
          actorId,
          requestId: 'req-3',
        }),
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_FAILED });

    // Issue valid scoped token
    const issued = await service.issueToken({
      orgId,
      serviceAccountId: sa.id,
      payload: { scopes: ['work.create', 'work.view'], expiresInDays: 30 },
      actorId,
      requestId: 'req-4',
    });
    expect(parseOrgIdFromServiceAccountToken(issued.plaintextToken)).toBe(orgId);
    expect(parseOrgIdFromServiceAccountToken('invalid-token')).toBeUndefined();
    expect(parseOrgIdFromServiceAccountToken('fas_sat_nounderscore')).toBeUndefined();
    expect(parseOrgIdFromServiceAccountToken('fas_sat_notorg_1234567890123456')).toBeUndefined();
    expect(parseOrgIdFromServiceAccountToken(`fas_sat_${orgId}_short`)).toBeUndefined();

    // Whitespace-only scope rejected by Zod schema
    await expect(
      service.issueToken({
        orgId,
        serviceAccountId: sa.id,
        payload: { scopes: ['   '], expiresInDays: 30 },
        actorId,
        requestId: 'req-empty-scope',
      }),
    ).rejects.toThrow();

    // Invalid token format rejected
    await expect(service.verifyToken('not-a-sat')).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });

    // Rotate missing account / missing token rejected
    await expect(
      service.rotateToken({
        orgId,
        serviceAccountId: newId('sac'),
        tokenId: issued.token.id,
        actorId,
        requestId: 'req-rot-no-sa',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      service.rotateToken({
        orgId,
        serviceAccountId: sa.id,
        tokenId: newId('sat'),
        actorId,
        requestId: 'req-rot-no-tok',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    // Stored token has SHA-256 hash only; listed metadata never exposes hash/plaintext
    const stored = serviceAccountTokens.get(issued.token.id)!;
    expect(stored.tokenHash).toBe(hashServiceAccountToken(issued.plaintextToken));
    expect(stored.tokenHash).toHaveLength(64);
    const listed = await service.listTokens(orgId, sa.id);
    expect(listed).toHaveLength(1);
    expect('tokenHash' in listed[0]!).toBe(false);

    // Verify valid token with permitted scope
    const verified = await service.verifyToken(issued.plaintextToken, { requiredScope: 'work.create' });
    expect(verified.serviceAccount.id).toBe(sa.id);
    expect(verified.scopes).toEqual(['work.create', 'work.view']);

    // Out-of-scope & approval permission rejected
    await expect(service.verifyToken(issued.plaintextToken, { requiredScope: 'member.manage' })).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
    });
    await expect(service.verifyToken(issued.plaintextToken, { requiredScope: 'pr.merge' })).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
    });

    canCreate = false;
    const delegate = { orgId, actorId, serviceAccountId: sa.id, requestId: 'lost-access' };
    await expect(
      service.issueToken({ ...delegate, payload: { scopes: ['work.create'], expiresInDays: 15 } }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    await expect(
      service.rotateToken({
        ...delegate,
        tokenId: issued.token.id,
        payload: { revokeOldToken: true, expiresInDays: 15 },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });
    canCreate = true;
    // Rotate token (old token immediately revoked, new token active)
    const rotated = await service.rotateToken({
      orgId,
      serviceAccountId: sa.id,
      tokenId: issued.token.id,
      payload: { revokeOldToken: true, expiresInDays: 15 },
      actorId,
      requestId: 'req-5',
    });
    expect(rotated.token.id).not.toBe(issued.token.id);
    await expect(service.verifyToken(issued.plaintextToken)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      details: { problemCode: 'identity.service_account_token_revoked' },
    });
    const verifiedNew = await service.verifyToken(rotated.plaintextToken, { requiredScope: 'work.view' });
    expect(verifiedNew.token.id).toBe(rotated.token.id);

    // Rotate without revoking old token keeps old token usable until expired
    const rotatedKeep = await service.rotateToken({
      orgId,
      serviceAccountId: sa.id,
      tokenId: rotated.token.id,
      payload: { revokeOldToken: false, expiresInDays: 10 },
      actorId,
      requestId: 'req-5b',
    });
    await expect(service.verifyToken(rotated.plaintextToken)).resolves.toBeDefined();

    // Advance clock past 10 days -> expired token rejected
    nowMs += 11 * 24 * 60 * 60 * 1000;
    await expect(service.verifyToken(rotatedKeep.plaintextToken)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      details: { problemCode: 'identity.service_account_token_expired' },
    });

    // Immediate revocation works
    const revokedTok = await service.revokeToken({
      orgId,
      serviceAccountId: sa.id,
      tokenId: rotated.token.id,
      actorId,
      requestId: 'req-6',
    });
    expect(revokedTok.revokedAt).not.toBeNull();
    await expect(service.verifyToken(rotated.plaintextToken)).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });

    // Deactivating service account revokes all remaining tokens & blocks new token issuance/rotation
    const freshBeforeDeactivate = await service.issueToken({
      orgId,
      serviceAccountId: sa.id,
      payload: { scopes: ['work.view'], expiresInDays: 30 },
      actorId,
      requestId: 'req-7',
    });
    const deactivated = await service.deactivateServiceAccount({
      orgId,
      serviceAccountId: sa.id,
      actorId,
      requestId: 'req-8',
    });
    expect(deactivated.deactivatedAt).not.toBeNull();
    // Simulate a token that wasn't revoked yet on a deactivated account -> still rejected as deactivated
    const rawStored = serviceAccountTokens.get(freshBeforeDeactivate.token.id)!;
    serviceAccountTokens.set(freshBeforeDeactivate.token.id, { ...rawStored, revokedAt: null });
    await expect(service.verifyToken(freshBeforeDeactivate.plaintextToken)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      details: { problemCode: 'identity.service_account_deactivated' },
    });
    serviceAccountTokens.set(freshBeforeDeactivate.token.id, rawStored);
    await expect(service.verifyToken(freshBeforeDeactivate.plaintextToken)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
    await expect(
      service.issueToken({
        orgId,
        serviceAccountId: sa.id,
        payload: { scopes: ['work.view'], expiresInDays: 30 },
        actorId,
        requestId: 'req-9',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    await expect(
      service.rotateToken({
        orgId,
        serviceAccountId: sa.id,
        tokenId: freshBeforeDeactivate.token.id,
        actorId,
        requestId: 'req-10',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });

    // Not found branches
    await expect(
      service.deactivateServiceAccount({ orgId, serviceAccountId: newId('sac'), actorId, requestId: 'req-11' }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      service.issueToken({
        orgId,
        serviceAccountId: newId('sac'),
        payload: { scopes: ['work.view'], expiresInDays: 7 },
        actorId,
        requestId: 'req-12',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      service.revokeToken({
        orgId,
        serviceAccountId: sa.id,
        tokenId: newId('sat'),
        actorId,
        requestId: 'req-13',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(service.verifyToken(`fas_sat_${orgId}_${'a'.repeat(48)}`)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });

    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining([
        'identity.service_account_created',
        'identity.service_account_token_issued',
        'identity.service_account_token_rotated',
        'identity.service_account_token_revoked',
        'identity.service_account_deactivated',
      ]),
    );
  });

  it('TC-ID-001 blocks interactive login, device-auth confirmation, and all HUMAN_ONLY_ROLES for service accounts with audit', async () => {
    const orgId = newId('org');
    const actorId = newId('mem');
    const saId = newId('sac');
    const { audit, events } = createFakeAudit();
    const { rbacRepository, serviceAccountRepository } = createInMemoryRepos();

    const saService = createServiceAccountService({
      canDelegate: () => Promise.resolve(true),
      repository: serviceAccountRepository,
      audit,
    });
    const deviceAuth = createDeviceAuthService({ audit });
    const authz = createAuthzService({ repository: rbacRepository, audit });

    // Interactive login explicitly blocked & audited
    await expect(
      saService.rejectInteractiveLogin({ orgId, serviceAccountId: saId, channel: 'oidc_web', requestId: 'req-login' }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      details: { problemCode: 'identity.service_account_interactive_login_forbidden' },
    });

    // Device auth confirmation by service account blocked & audited
    const started = await deviceAuth.start({ clientId: 'cli', scopes: ['work.view'] });
    await expect(
      deviceAuth.confirm({
        userCode: started.userCode,
        decision: 'approve',
        orgId,
        actorId: saId,
        actorKind: 'service',
        requestId: 'req-dev',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
      details: { problemCode: 'identity.service_account_interactive_login_forbidden' },
    });

    // Every HUMAN_ONLY_ROLE rejected by both assertAssignableRole & authzService.assignRole
    for (const roleCode of HUMAN_ONLY_ROLES) {
      await expect(
        saService.assertAssignableRole({
          orgId,
          serviceAccountId: saId,
          roleCode,
          actorId,
          requestId: `req-${roleCode}`,
        }),
      ).rejects.toMatchObject({
        code: ErrorCodes.VALIDATION_FAILED,
        details: { problemCode: 'identity.service_account_human_role_forbidden' },
      });
      await expect(
        authz.assignRole({
          orgId,
          memberId: saId,
          roleCode,
          scopeType: 'organization',
          scopeRefId: orgId,
          actorId,
          requestId: `req-authz-${roleCode}`,
        }),
      ).rejects.toMatchObject(
        roleCode.startsWith('platform_')
          ? { code: ErrorCodes.FORBIDDEN }
          : {
              code: ErrorCodes.VALIDATION_FAILED,
              details: { problemCode: 'identity.service_account_human_role_forbidden' },
            },
      );
    }

    // Non-human role passes assertAssignableRole
    await expect(
      saService.assertAssignableRole({
        orgId,
        serviceAccountId: saId,
        roleCode: 'viewer',
        actorId,
        requestId: 'req-ok',
      }),
    ).resolves.toBeUndefined();

    // SoD blocks service principal from approval permissions directly
    const sod = evaluateSeparationOfDuties(
      { orgId, principalId: saId, principalKind: 'service', permission: 'pr.merge', requestId: 'req-sod' },
      new Set(),
    );
    expect(sod.violated).toBe(true);

    // Auth provider authenticates service account bearer token & enforces scopes
    const sa = await saService.createServiceAccount({
      orgId,
      payload: { scopeType: 'organization', scopeRefId: orgId, name: 'ci-bot', description: '' },
      actorId,
      requestId: 'req-sa',
    });
    const issued = await saService.issueToken({
      orgId,
      serviceAccountId: sa.id,
      payload: { scopes: ['work.view'], expiresInDays: 7 },
      actorId,
      requestId: 'req-tok',
    });
    const authProvider = createIdentityAuthProvider({ serviceAccountService: saService, authzService: authz });
    const principal = await authProvider.authenticate(issued.plaintextToken);
    expect(principal.kind).toBe('service');
    expect(principal.principalId).toBe(sa.id);
    expect((await authProvider.authorize!({ principal, permission: 'work.view' })).allowed).toBe(true);
    expect((await authProvider.authorize!({ principal, permission: 'authenticated' })).allowed).toBe(true);
    expect((await authProvider.authorize!({ principal, permission: 'member.manage' })).allowed).toBe(false);
    expect((await authProvider.authorize!({ principal, permission: 'pr.merge' })).allowed).toBe(false);

    expect(events.filter((e) => e.action === 'identity.service_account_interactive_login_denied')).toHaveLength(2);
    expect(events.filter((e) => e.action === 'identity.service_account_human_role_denied')).toHaveLength(
      HUMAN_ONLY_ROLES.length + HUMAN_ONLY_ROLES.filter((r) => !r.startsWith('platform_')).length,
    );
  });
});

describe('TC-ID-002 Five-Step Member Offboarding, Directory Sync & Admin HTTP Routes (R-identity-007.S2)', () => {
  it('TC-ID-002 executes all 5 offboarding steps, resolves same-domain peers vs team_lead escalation, and preserves history & team credentials', async () => {
    const orgId = newId('org');
    const adminId = newId('mem');
    const { audit, events } = createFakeAudit();
    const { directoryRepository, rbacRepository } = createInMemoryRepos();

    const team = await directoryRepository.createTeam({ orgId, name: 'Core Team', slug: 'core', createdBy: adminId });
    const alice = await directoryRepository.createMember({
      orgId,
      name: 'Alice',
      email: 'alice@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-alice',
      createdBy: adminId,
    });
    const bob = await directoryRepository.createMember({
      orgId,
      name: 'Bob',
      email: 'bob@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-bob',
      createdBy: adminId,
    });
    const lead = await directoryRepository.createMember({
      orgId,
      name: 'Team Lead',
      email: 'lead@xinghe.test',
      source: 'idp',
      externalSubject: 'sub-lead',
      createdBy: adminId,
    });
    await directoryRepository.addMemberToTeam({ orgId, teamId: team.id, memberId: alice.id, createdBy: adminId });
    await directoryRepository.addMemberToTeam({ orgId, teamId: team.id, memberId: bob.id, createdBy: adminId });
    await directoryRepository.addMemberToTeam({ orgId, teamId: team.id, memberId: lead.id, createdBy: adminId });

    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: alice.id,
      roleCode: 'requirement_reviewer',
      scopeType: 'team',
      scopeRefId: team.id,
      createdBy: adminId,
    });
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: bob.id,
      roleCode: 'requirement_reviewer',
      scopeType: 'team',
      scopeRefId: team.id,
      createdBy: adminId,
    });
    const otherTeam = await directoryRepository.createTeam({
      orgId,
      name: 'Other Team',
      slug: 'other',
      createdBy: adminId,
    });
    const otherTeamLead = await directoryRepository.createMember({
      orgId,
      name: 'Other Lead',
      email: 'other-lead@xinghe.test',
      createdBy: adminId,
    });
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: otherTeamLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: otherTeam.id,
      createdBy: adminId,
    });
    const secAdmin = await directoryRepository.createMember({
      orgId,
      name: 'Sec Admin',
      email: 'sec@xinghe.test',
      createdBy: adminId,
    });
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: secAdmin.id,
      roleCode: 'security_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      createdBy: adminId,
    });
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: lead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: team.id,
      createdBy: adminId,
    });

    const reassignedCalls: Array<{ todoId: string; assignees: readonly string[]; escalated: boolean }> = [];
    let resolvedTeamLeadsForStep3: readonly string[] = [];

    const offboarding = createMemberOffboardingService({
      directoryRepository,
      rbacRepository,
      audit,
      revokeSessionsAndCredentials: () =>
        Promise.resolve({
          revokedSessionCount: 2,
          revokedPatCount: 1,
          revokedClientCount: 1,
          revokedAgentTokenCount: 1,
        }),
      revokeMemberNodes: () =>
        Promise.resolve({ revokedNodeIds: ['nod_1'], disconnectedNodeIds: ['nod_1'], requeuedRunIds: ['run_1'] }),
      pauseTriggeredWorks: async (ctx) => {
        resolvedTeamLeadsForStep3 = await ctx.resolveTeamLeads(team.id);
        return { pausedWorkIds: ['wrk_1'], createdTransferTodoIds: ['tod_transfer_1'] };
      },
      reassignPendingTodos: async (ctx) => {
        // A handover cannot make a trigger the approver, even when the member
        // is still a co-assignee and holds the corresponding reviewer role.
        expect(
          await ctx.resolveReplacementAssignees({
            todoId: 'tod_sod',
            teamId: team.id,
            kind: 'spec_review',
            triggerMemberId: bob.id,
            currentAssignees: [alice.id, bob.id],
          }),
        ).toEqual({ assigneeMemberIds: [lead.id], escalatedToTeamLead: true });
        // Todo A: spec_review -> should go to Bob (same domain peer requirement_reviewer)
        const r1 = await ctx.resolveReplacementAssignees({
          todoId: 'tod_spec',
          teamId: team.id,
          kind: 'spec_review',
          currentAssignees: [alice.id],
        });
        reassignedCalls.push({
          todoId: 'tod_spec',
          assignees: r1.assigneeMemberIds,
          escalated: r1.escalatedToTeamLead,
        });

        // Todo B: merge_approval (no peer) -> should escalate to team_lead
        const r2 = await ctx.resolveReplacementAssignees({
          todoId: 'tod_merge',
          teamId: team.id,
          kind: 'merge_approval',
          currentAssignees: [alice.id],
        });
        reassignedCalls.push({
          todoId: 'tod_merge',
          assignees: r2.assigneeMemberIds,
          escalated: r2.escalatedToTeamLead,
        });

        // Todo C: co-assigned with Bob -> keeps Bob
        const r3 = await ctx.resolveReplacementAssignees({
          todoId: 'tod_co',
          teamId: team.id,
          kind: 'waiting_input',
          currentAssignees: [alice.id, bob.id],
        });
        reassignedCalls.push({ todoId: 'tod_co', assignees: r3.assigneeMemberIds, escalated: r3.escalatedToTeamLead });

        // Todo D: waiting_input (no preferred role) -> goes to other active team peer Bob
        const r4 = await ctx.resolveReplacementAssignees({
          todoId: 'tod_general',
          teamId: team.id,
          kind: 'waiting_input',
          currentAssignees: [alice.id],
        });
        reassignedCalls.push({
          todoId: 'tod_general',
          assignees: r4.assigneeMemberIds,
          escalated: r4.escalatedToTeamLead,
        });

        // Todo E: policy_confirm -> org-level security_admin peer
        const r5 = await ctx.resolveReplacementAssignees({
          todoId: 'tod_policy',
          teamId: team.id,
          kind: 'policy_confirm',
          currentAssignees: [alice.id],
        });
        reassignedCalls.push({
          todoId: 'tod_policy',
          assignees: r5.assigneeMemberIds,
          escalated: r5.escalatedToTeamLead,
        });

        return {
          reassignedTodoIds: ['tod_spec', 'tod_co', 'tod_general'],
          escalatedTodoIds: ['tod_merge', 'tod_policy'],
          unaffectedTodoCount: 0,
        };
      },
    });

    const result = await offboarding.offboardMember({
      orgId,
      memberId: alice.id,
      triggeredBy: 'manual',
      reason: 'employee_resigned',
      actorId: adminId,
      handoverMemberId: bob.id,
      requestId: 'req-offboard-1',
    });

    expect(result.alreadyDeactivated).toBe(false);
    expect(result.step1AccountAndCredentials).toMatchObject({
      memberDeactivated: true,
      revokedSessionCount: 2,
      revokedPatCount: 1,
      revokedClientCount: 1,
      revokedAgentTokenCount: 1,
    });
    expect(result.step2Nodes).toEqual({
      revokedNodeIds: ['nod_1'],
      disconnectedNodeIds: ['nod_1'],
      requeuedRunIds: ['run_1'],
    });
    expect(result.step3Works).toEqual({ pausedWorkIds: ['wrk_1'], createdTransferTodoIds: ['tod_transfer_1'] });
    // A requirement reviewer can keep their own approval todos but cannot transfer work.
    expect(resolvedTeamLeadsForStep3).toEqual([lead.id]);
    expect(reassignedCalls).toEqual([
      { todoId: 'tod_spec', assignees: [bob.id], escalated: false },
      { todoId: 'tod_merge', assignees: [lead.id], escalated: true },
      { todoId: 'tod_co', assignees: [bob.id], escalated: false },
      { todoId: 'tod_general', assignees: [bob.id], escalated: false },
      { todoId: 'tod_policy', assignees: [secAdmin.id], escalated: false },
    ]);
    expect(result.step5Preservation).toEqual({
      historyPreserved: true,
      teamApiKeysUntouched: true,
      serviceAccountsUntouched: true,
    });

    // All 5 step audits + summary audit emitted
    const actions = events.map((e) => e.action);
    expect(actions).toEqual([
      'identity.offboarding.step1_account_revoked',
      'identity.offboarding.step2_nodes_revoked',
      'authz.denied',
      'identity.offboarding.step3_works_paused',
      'identity.offboarding.step4_todos_reassigned',
      'identity.offboarding.step5_preserved',
      'identity.member_offboarded',
    ]);

    // Idempotent re-entry succeeds cleanly
    const second = await offboarding.offboardMember({
      orgId,
      memberId: alice.id,
      triggeredBy: 'directory_sync',
      actorId: adminId,
      requestId: 'req-offboard-2',
    });
    expect(second.alreadyDeactivated).toBe(true);

    // Fallback to org_admin when no team_lead exists & missing member throws 404
    const orgAdmin = await directoryRepository.createMember({
      orgId,
      name: 'Org Admin',
      email: 'orgadmin@xinghe.test',
      createdBy: adminId,
    });
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      createdBy: adminId,
    });
    await directoryRepository.deactivateMember(orgId, lead.id);
    const bareOffboarding = createMemberOffboardingService({
      directoryRepository,
      rbacRepository,
      audit,
      pauseTriggeredWorks: async (ctx) => {
        const leads = await ctx.resolveTeamLeads(team.id);
        expect(leads).toEqual([orgAdmin.id]);
        return { pausedWorkIds: [], createdTransferTodoIds: [] };
      },
    });
    await bareOffboarding.offboardMember({
      orgId,
      memberId: bob.id,
      triggeredBy: 'manual',
      actorId: adminId,
      requestId: 'req-offboard-3',
    });
    // Minimal offboarding with zero optional hooks executes cleanly with empty defaults
    const minimalOffboarding = createMemberOffboardingService({
      directoryRepository,
      rbacRepository,
      audit,
    });
    await expect(
      minimalOffboarding.offboardMember({
        orgId,
        memberId: orgAdmin.id,
        triggeredBy: 'manual',
        actorId: adminId,
        requestId: 'last-admin',
      }),
    ).rejects.toMatchObject({ details: { problemCode: 'identity.last_org_admin' } });
    const successor = await directoryRepository.createMember({
      orgId,
      name: 'New Admin',
      email: 'newadmin@xinghe.test',
      createdBy: adminId,
    });
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: successor.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      createdBy: adminId,
    });
    const minimalRes = await minimalOffboarding.offboardMember({
      orgId,
      memberId: orgAdmin.id,
      triggeredBy: 'manual',
      actorId: adminId,
      requestId: 'req-offboard-minimal',
    });
    expect(minimalRes.step2Nodes.revokedNodeIds).toEqual([]);
    expect(minimalRes.step3Works.pausedWorkIds).toEqual([]);
    expect(minimalRes.step4Todos.reassignedTodoIds).toEqual([]);

    await expect(
      bareOffboarding.offboardMember({
        orgId,
        memberId: newId('mem'),
        triggeredBy: 'manual',
        actorId: adminId,
        requestId: 'req-404',
      }),
    ).rejects.toBeInstanceOf(FasrunError);
  });

  it('TC-ID-002 synchronizes external directory snapshots, queues ambiguous external links, triggers offboarding for removed/inactive IDP members, and exposes admin HTTP routes', async () => {
    const orgId = newId('org');
    const adminId = newId('mem');
    const { audit } = createFakeAudit();
    const { directoryRepository, rbacRepository, serviceAccountRepository } = createInMemoryRepos();

    const team = await directoryRepository.createTeam({
      orgId,
      name: 'Platform',
      slug: 'platform',
      createdBy: adminId,
    });
    const leaving = await directoryRepository.createMember({
      orgId,
      name: 'Leaving IDP',
      email: 'leaving@xinghe.test',
      source: 'idp',
      externalSubject: 'idp-leaving',
      createdBy: adminId,
    });
    const removed = await directoryRepository.createMember({
      orgId,
      name: 'Removed IDP',
      email: 'removed@xinghe.test',
      source: 'idp',
      externalSubject: 'idp-removed',
      createdBy: adminId,
    });
    const invited = await directoryRepository.createMember({
      orgId,
      name: 'Manual Invite',
      email: 'invite@xinghe.test',
      source: 'invite',
      createdBy: adminId,
    });

    const authzService = createAuthzService({ repository: rbacRepository, audit });
    const serviceAccountService = createServiceAccountService({
      canDelegate: () => Promise.resolve(true),
      repository: serviceAccountRepository,
      audit,
    });
    const memberOffboardingService = createMemberOffboardingService({ directoryRepository, rbacRepository, audit });
    const directorySyncService = createDirectorySyncService({
      directoryRepository,
      serviceAccountRepository,
      offboardingService: memberOffboardingService,
      audit,
    });

    const syncOutcome = await directorySyncService.syncDirectory({
      orgId,
      payload: {
        provider: 'keycloak',
        deactivateMissing: true,
        members: [
          {
            externalSubject: 'idp-new',
            name: 'New Joiner',
            email: 'new@xinghe.test',
            active: true,
            teamSlugs: ['platform'],
            externalLinks: [
              { provider: 'github', externalUserId: 'gh-new', externalUsername: 'new-dev', ambiguous: false },
              { provider: 'feishu', externalUserId: 'fs-ambig', externalUsername: 'new-dup', ambiguous: true },
            ],
          },
          {
            externalSubject: 'idp-leaving',
            name: 'Leaving IDP',
            email: 'leaving@xinghe.test',
            active: false,
            teamSlugs: [],
            externalLinks: [],
          },
        ],
        unmatchedExternalLinks: [
          { provider: 'jira', externalUserId: 'jira-99', externalUsername: 'mystery', ambiguous: true },
        ],
      },
      actorId: adminId,
      requestId: 'req-sync-1',
    });

    expect(syncOutcome.run.addedCount).toBe(1);
    expect(syncOutcome.run.deactivatedCount).toBe(2); // leaving + removed (invited stays active!)
    expect(syncOutcome.run.pendingLinkCount).toBe(2);
    expect((await directoryRepository.getMemberById(orgId, leaving.id))?.deactivatedAt).not.toBeNull();
    expect((await directoryRepository.getMemberById(orgId, removed.id))?.deactivatedAt).not.toBeNull();
    expect((await directoryRepository.getMemberById(orgId, invited.id))?.deactivatedAt).toBeNull();
    expect(await directorySyncService.listSyncRuns(orgId)).toHaveLength(1);

    const pending = await directorySyncService.listPendingExternalLinks(orgId);
    expect(pending).toHaveLength(2);
    const confirmed = await directorySyncService.confirmExternalLink({
      orgId,
      linkId: pending[0]!.id,
      memberId: syncOutcome.addedMembers[0]!.id,
      actorId: adminId,
      requestId: 'req-confirm-1',
    });
    expect(confirmed.status).toBe('linked');

    // Confirming against deactivated or nonexistent member fails cleanly
    await expect(
      directorySyncService.confirmExternalLink({
        orgId,
        linkId: pending[1]!.id,
        memberId: leaving.id,
        actorId: adminId,
        requestId: 'req-confirm-deact',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    await expect(
      directorySyncService.confirmExternalLink({
        orgId,
        linkId: pending[1]!.id,
        memberId: newId('mem'),
        actorId: adminId,
        requestId: 'req-confirm-missing-member',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      directorySyncService.confirmExternalLink({
        orgId,
        linkId: newId('eal'),
        memberId: syncOutcome.addedMembers[0]!.id,
        actorId: adminId,
        requestId: 'req-confirm-missing-link',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    // Exercise Fastify admin routes end-to-end
    const app = Fastify();
    app.addHook('preHandler', (req, _reply, done) => {
      if (req.headers['x-test-unauth'] !== 'true') {
        req.fasrunPrincipal = { orgId, principalId: adminId, memberId: adminId, kind: 'member' };
      }
      done();
    });
    registerIdentityAdminRoutes(app, {
      prefix: '/api/identity/v1',
      directoryRepository,
      authzService,
      serviceAccountService,
      memberOffboardingService,
      directorySyncService,
    });
    await app.ready();

    expect(
      (await app.inject({ method: 'GET', url: '/api/identity/v1/members', headers: { 'x-test-unauth': 'true' } }))
        .statusCode,
    ).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/members' })).statusCode).toBe(200);

    const createMemRes = await app.inject({
      method: 'POST',
      url: '/api/identity/v1/members',
      payload: { name: 'Route Member', email: 'route@xinghe.test', teamIds: [team.id] },
    });
    expect(createMemRes.statusCode).toBe(201);
    const createdMemberId = createMemRes.json<{ member: Member }>().member.id;

    for (const roleCode of ['platform_admin', 'platform_auditor']) {
      const denied = await app.inject({
        method: 'POST',
        url: '/api/identity/v1/roles/assign',
        payload: { memberId: createdMemberId, roleCode, scopeType: 'platform', scopeRefId: 'platform' },
      });
      expect(denied.statusCode).toBe(403);
    }
    // Service account routes
    const createSaRes = await app.inject({
      method: 'POST',
      url: '/api/identity/v1/service-accounts',
      payload: { scopeType: 'team', scopeRefId: team.id, name: 'api-svc', description: 'API' },
    });
    expect(createSaRes.statusCode).toBe(201);
    const saId = createSaRes.json<{ serviceAccount: ServiceAccount }>().serviceAccount.id;

    // Assign human-only role to service account -> 422
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/roles/assign',
          payload: { memberId: saId, roleCode: 'merge_approver', scopeType: 'team', scopeRefId: team.id },
        })
      ).statusCode,
    ).toBe(422);
    // Assign non-human role to service account -> 422 unsupported (uses scoped tokens)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/roles/assign',
          payload: { memberId: saId, roleCode: 'viewer', scopeType: 'team', scopeRefId: team.id },
        })
      ).statusCode,
    ).toBe(422);

    // Interactive login route -> 403
    expect(
      (await app.inject({ method: 'POST', url: `/api/identity/v1/service-accounts/${saId}/interactive-login` }))
        .statusCode,
    ).toBe(403);

    // Issue, list, rotate, revoke token, deactivate service account
    const tokRes = await app.inject({
      method: 'POST',
      url: `/api/identity/v1/service-accounts/${saId}/tokens`,
      payload: { scopes: ['work.view'], expiresInDays: 30 },
    });
    expect(tokRes.statusCode).toBe(201);
    const tokId = tokRes.json<{ token: ServiceAccountToken }>().token.id;
    expect(
      (await app.inject({ method: 'GET', url: `/api/identity/v1/service-accounts/${saId}/tokens` })).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/identity/v1/service-accounts/${saId}/tokens/${tokId}/rotate`,
          payload: { revokeOldToken: true },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/identity/v1/service-accounts/${saId}/tokens/${tokId}` }))
        .statusCode,
    ).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/service-accounts' })).statusCode).toBe(200);
    expect(
      (await app.inject({ method: 'POST', url: `/api/identity/v1/service-accounts/${saId}/deactivate` })).statusCode,
    ).toBe(200);

    // Directory sync, pending links, confirm link, manual deactivate routes
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/directory-sync/runs' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/external-links/pending' })).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/identity/v1/external-links/${pending[1]!.id}/confirm`,
          payload: { memberId: createdMemberId },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/identity/v1/members/${createdMemberId}/deactivate`,
          payload: { reason: 'manual_exit' },
        })
      ).statusCode,
    ).toBe(200);
    // Zod validation error -> 422
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/members',
          payload: { name: '', email: 'not-an-email' },
        })
      ).statusCode,
    ).toBe(422);

    await app.close();
  });
});
