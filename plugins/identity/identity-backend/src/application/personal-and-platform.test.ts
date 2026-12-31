// Unit tests for personal settings four pages (B19), <= 90-day PAT, logout, and platform admin APIs (SF-8 T003, D-3, R-identity-008, R-identity-009, TC-PRF-003, TC-PLT-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type {
  AuthorizedClient,
  ExternalAccountLink,
  Member,
  MemberPreference,
  PersonalAccessToken,
  PlatformBackupStatus,
  PlatformReleaseRecord,
  RoleAssignment,
  Team,
} from '@fasrun/plugin-identity-common';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { IdentityDirectoryRepository, OrganizationRecord } from '../infrastructure/directory-repository.js';
import type {
  PersonalSettingsRepository,
  PlatformAdminRepository,
} from '../infrastructure/personal-and-platform-repository.js';
import type { RbacRepository } from '../infrastructure/rbac-repository.js';
import { createIdentityAuthProvider } from '../starter/plugin.js';
import { registerPersonalAndPlatformRoutes } from './personal-and-platform-routes.js';
import {
  createPersonalSettingsService,
  hashPersonalAccessToken,
  parseOrgIdFromPat,
} from './personal-settings-service.js';
import { createPlatformAdminService, evaluateBackupHealth } from './platform-admin-service.js';
import { createAuthzService } from './rbac-evaluator.js';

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

function createInMemoryStores() {
  const orgs = new Map<string, OrganizationRecord>();
  const teams = new Map<string, Team>();
  const members = new Map<string, Member>();
  const memberships: Array<{ orgId: string; teamId: string; memberId: string }> = [];
  const links = new Map<string, ExternalAccountLink>();
  const roleAssignments = new Map<string, RoleAssignment>();
  const preferences = new Map<string, MemberPreference>();
  const pats = new Map<string, PersonalAccessToken & { tokenHash: string }>();
  const clients = new Map<string, AuthorizedClient>();
  const platformSettings = new Map<
    string,
    { id: string; settingKey: string; payload: Readonly<Record<string, unknown>>; updatedAt: string; version: number }
  >();
  const releases = new Map<string, PlatformReleaseRecord>();
  let latestBackup: PlatformBackupStatus | undefined;

  const stripPatHash = (row: PersonalAccessToken & { tokenHash: string }): PersonalAccessToken => ({
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: row.scopes,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    lastUsedAt: row.lastUsedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  });

  const directoryRepository: IdentityDirectoryRepository = {
    allActiveFeishuMembers: vi.fn(),
    memberNames: vi.fn(),
    updateTeam: vi.fn(),
    deactivateTeam: vi.fn(),
    removeMemberFromTeam: vi.fn(),
    reactivateMember: vi.fn(),
    updateMemberExternalSubject: vi.fn(),
    createOrganization(input) {
      const id = input.id ?? newId('org');
      const now = new Date().toISOString();
      const row: OrganizationRecord = {
        id,
        orgId: id,
        name: input.name,
        slug: input.slug,
        deactivatedAt: null,
        archivedAt: null,
        retentionCleanupAfter: null,
        maxPatDays: input.maxPatDays ?? 90,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      orgs.set(id, row);
      return Promise.resolve(row);
    },
    getOrganization(orgId) {
      return Promise.resolve(orgs.get(orgId));
    },
    deactivateOrganization(orgId, now = new Date()) {
      const existing = orgs.get(orgId);
      if (!existing) return Promise.resolve(undefined);
      const updated: OrganizationRecord = {
        ...existing,
        deactivatedAt: now.toISOString(),
        updatedAt: now.toISOString(),
        version: existing.version + 1,
      };
      orgs.set(orgId, updated);
      return Promise.resolve(updated);
    },
    archiveOrganization(orgId, archivedAt, retentionCleanupAfter) {
      const existing = orgs.get(orgId);
      if (!existing) return Promise.resolve(undefined);
      const updated: OrganizationRecord = {
        ...existing,
        deactivatedAt: existing.deactivatedAt ?? archivedAt.toISOString(),
        archivedAt: archivedAt.toISOString(),
        retentionCleanupAfter: retentionCleanupAfter.toISOString(),
        updatedAt: archivedAt.toISOString(),
        version: existing.version + 1,
      };
      orgs.set(orgId, updated);
      return Promise.resolve(updated);
    },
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
    findMemberBySubject: () => Promise.resolve(undefined),
    findMemberByEmail: () => Promise.resolve(undefined),
    listMembers(orgId) {
      return Promise.resolve([...members.values()].filter((m) => m.orgId === orgId));
    },
    deactivateMember(orgId, memberId) {
      const m = members.get(memberId);
      if (!m || m.orgId !== orgId) return Promise.resolve(undefined);
      const updated: Member = { ...m, deactivatedAt: new Date().toISOString() };
      members.set(memberId, updated);
      return Promise.resolve(updated);
    },
    addMemberToTeam(input) {
      memberships.push({ orgId: input.orgId, teamId: input.teamId, memberId: input.memberId });
      return Promise.resolve({
        id: newId('tmb'),
        orgId: input.orgId,
        teamId: input.teamId,
        memberId: input.memberId,
        createdAt: new Date().toISOString(),
      });
    },
    listTeamsForMember(orgId, memberId) {
      const ids = new Set(memberships.filter((m) => m.orgId === orgId && m.memberId === memberId).map((m) => m.teamId));
      return Promise.resolve([...teams.values()].filter((t) => t.orgId === orgId && ids.has(t.id)));
    },
    listMembersInTeam: () => Promise.resolve([]),
    upsertExternalAccountLink(input) {
      const now = new Date().toISOString();
      const row: ExternalAccountLink = {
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
      links.set(row.id, row);
      return Promise.resolve(row);
    },
    findExternalAccountLink: () => Promise.resolve(undefined),
    getExternalAccountLinkById: () => Promise.resolve(undefined),
    listExternalAccountLinksForMember(orgId, memberId) {
      return Promise.resolve([...links.values()].filter((l) => l.orgId === orgId && l.memberId === memberId));
    },
    listPendingExternalAccountLinks: () => Promise.resolve([]),
    restorePendingLink: vi.fn(),
    confirmExternalAccountLink: () => Promise.resolve(undefined),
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
    revokeRoleAssignment: () => Promise.resolve(undefined),
    listOrgPermissionRules: () => Promise.resolve([]),
    upsertPermissionRule: vi.fn(),
  };

  const revoked = new Set<string>();
  const personalRepo: PersonalSettingsRepository = {
    checkSession(org, _member, hash) {
      return Promise.resolve(revoked.has(org + hash));
    },
    revokeSessions(org, _member, _now, single) {
      if (single) revoked.add(org + single.hash);
      return Promise.resolve(single ? 1 : 0);
    },
    getMemberPreference(orgId, memberId) {
      return Promise.resolve(preferences.get(`${orgId}:${memberId}`));
    },
    upsertMemberPreference(input) {
      const key = `${input.orgId}:${input.memberId}`;
      const existing = preferences.get(key);
      const now = new Date().toISOString();
      const saved: MemberPreference = {
        id: existing?.id ?? newId('mpr'),
        orgId: input.orgId,
        memberId: input.memberId,
        timezone: input.timezone,
        theme: input.theme,
        defaultOrgId: input.defaultOrgId,
        defaultTeamId: input.defaultTeamId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        version: (existing?.version ?? 0) + 1,
      };
      preferences.set(key, saved);
      return Promise.resolve(saved);
    },
    insertPersonalAccessToken(input) {
      const now = new Date().toISOString();
      const row = {
        id: newId('pat'),
        orgId: input.orgId,
        memberId: input.memberId,
        name: input.name,
        tokenPrefix: input.tokenPrefix,
        tokenHash: input.tokenHash,
        scopes: [...input.scopes],
        expiresAt: input.expiresAt.toISOString(),
        revokedAt: null,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
        version: 1,
      };
      pats.set(row.id, row);
      return Promise.resolve(stripPatHash(row));
    },
    getPersonalAccessTokenById(orgId, tokenId) {
      const row = pats.get(tokenId);
      return Promise.resolve(row && row.orgId === orgId ? stripPatHash(row) : undefined);
    },
    findPersonalAccessTokenByHash(orgId, tokenHash) {
      const row = [...pats.values()].find((p) => p.orgId === orgId && p.tokenHash === tokenHash);
      return Promise.resolve(row ? stripPatHash(row) : undefined);
    },
    listPersonalAccessTokens(orgId, memberId) {
      return Promise.resolve(
        [...pats.values()].filter((p) => p.orgId === orgId && p.memberId === memberId).map(stripPatHash),
      );
    },
    revokePersonalAccessToken(orgId, memberId, tokenId, now = new Date()) {
      const row = pats.get(tokenId);
      if (!row || row.orgId !== orgId || row.memberId !== memberId) return Promise.resolve(undefined);
      const updated = { ...row, revokedAt: now.toISOString(), updatedAt: now.toISOString(), version: row.version + 1 };
      pats.set(tokenId, updated);
      return Promise.resolve(stripPatHash(updated));
    },
    revokeAllPersonalAccessTokensForMember(orgId, memberId, now = new Date()) {
      let count = 0;
      for (const [id, row] of pats.entries()) {
        if (row.orgId === orgId && row.memberId === memberId && row.revokedAt === null) {
          pats.set(id, { ...row, revokedAt: now.toISOString(), updatedAt: now.toISOString() });
          count += 1;
        }
      }
      return Promise.resolve(count);
    },
    touchPersonalAccessTokenLastUsed(orgId, tokenId, now = new Date()) {
      const row = pats.get(tokenId);
      if (row && row.orgId === orgId) {
        pats.set(tokenId, { ...row, lastUsedAt: now.toISOString(), updatedAt: now.toISOString() });
      }
      return Promise.resolve();
    },
    upsertAuthorizedClient(input) {
      const key = `${input.orgId}:${input.memberId}:${input.clientId}`;
      const existing = clients.get(key);
      const now = (input.now ?? new Date()).toISOString();
      const saved: AuthorizedClient = {
        id: existing?.id ?? newId('acl'),
        orgId: input.orgId,
        memberId: input.memberId,
        clientId: input.clientId,
        clientName: input.clientName,
        scopes: [...input.scopes],
        grantedAt: existing?.grantedAt ?? now,
        lastUsedAt: now,
        revokedAt: null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        version: (existing?.version ?? 0) + 1,
      };
      clients.set(key, saved);
      return Promise.resolve(saved);
    },
    listAuthorizedClients(orgId, memberId) {
      return Promise.resolve([...clients.values()].filter((c) => c.orgId === orgId && c.memberId === memberId));
    },
    revokeAuthorizedClient(orgId, memberId, clientId, now = new Date()) {
      const key = `${orgId}:${memberId}:${clientId}`;
      const existing = clients.get(key);
      if (!existing) return Promise.resolve(undefined);
      const updated: AuthorizedClient = {
        ...existing,
        revokedAt: now.toISOString(),
        updatedAt: now.toISOString(),
        version: existing.version + 1,
      };
      clients.set(key, updated);
      return Promise.resolve(updated);
    },
    revokeAllAuthorizedClientsForMember(orgId, memberId, now = new Date()) {
      let count = 0;
      for (const [key, row] of clients.entries()) {
        if (row.orgId === orgId && row.memberId === memberId && row.revokedAt === null) {
          clients.set(key, { ...row, revokedAt: now.toISOString(), updatedAt: now.toISOString() });
          count += 1;
        }
      }
      return Promise.resolve(count);
    },
  };

  const platformRepo: PlatformAdminRepository = {
    getPlatformSetting(settingKey) {
      return Promise.resolve(platformSettings.get(settingKey));
    },
    upsertPlatformSetting(input) {
      const existing = platformSettings.get(input.settingKey);
      const saved = {
        id: existing?.id ?? newId('pls'),
        settingKey: input.settingKey,
        payload: { ...input.payload },
        updatedAt: (input.now ?? new Date()).toISOString(),
        version: (existing?.version ?? 0) + 1,
      };
      platformSettings.set(input.settingKey, saved);
      return Promise.resolve(saved);
    },
    insertPlatformReleaseRecord(input) {
      const now = new Date().toISOString();
      const row: PlatformReleaseRecord = {
        id: newId('plr'),
        componentVersion: input.componentVersion,
        releaseType: input.releaseType,
        minNodeVersion: input.minNodeVersion,
        maxNodeVersion: input.maxNodeVersion,
        stagingAcceptanceStatus: input.stagingAcceptanceStatus,
        stagingAcceptanceRef: input.stagingAcceptanceRef,
        stagingAcceptedAt: input.stagingAcceptedAt ? input.stagingAcceptedAt.toISOString() : null,
        approvalStatus: 'draft',
        approvedBy: null,
        approvedAt: null,
        notes: input.notes,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      releases.set(row.id, row);
      return Promise.resolve(row);
    },
    getPlatformReleaseRecordById(releaseId) {
      return Promise.resolve(releases.get(releaseId));
    },
    listPlatformReleaseRecords() {
      return Promise.resolve([...releases.values()].reverse());
    },
    approvePlatformReleaseRecord(input) {
      const existing = releases.get(input.releaseId);
      if (!existing) return Promise.resolve(undefined);
      const updated: PlatformReleaseRecord = {
        ...existing,
        approvalStatus: 'approved',
        approvedBy: input.approvedBy,
        approvedAt: input.approvedAt.toISOString(),
        notes: input.notes ?? existing.notes,
        updatedAt: input.approvedAt.toISOString(),
        version: existing.version + 1,
      };
      releases.set(input.releaseId, updated);
      return Promise.resolve(updated);
    },
    getLatestPlatformBackupStatus() {
      return Promise.resolve(latestBackup);
    },
    upsertPlatformBackupStatus(input) {
      const now = (input.now ?? new Date()).toISOString();
      latestBackup = {
        id: latestBackup?.id ?? newId('pbs'),
        lastFullBackupAt: input.lastFullBackupAt ? input.lastFullBackupAt.toISOString() : null,
        walArchiveHealthy: input.walArchiveHealthy,
        walArchiveFailedCount: input.walArchiveFailedCount,
        objectStorageLastBackupAt: input.objectStorageLastBackupAt
          ? input.objectStorageLastBackupAt.toISOString()
          : null,
        lastDrillAt: input.lastDrillAt ? input.lastDrillAt.toISOString() : null,
        lastDrillStatus: input.lastDrillStatus,
        offlineKeyCustodians: [...input.offlineKeyCustodians],
        notes: input.notes,
        createdAt: latestBackup?.createdAt ?? now,
        updatedAt: now,
        createdBy: input.actorId,
        version: (latestBackup?.version ?? 0) + 1,
      };
      return Promise.resolve(latestBackup);
    },
  };

  return { directoryRepository, rbacRepository, personalRepo, platformRepo, pats };
}

describe('TC-PRF-003 Personal Settings four tabs, <= 90-day PAT, and interactive logout (R-identity-008)', () => {
  it('TC-PRF-003 manages B19 profile/permissions/preferences/connections, enforces <= 90-day PAT & org cap, and preserves PAT/clients on logout', async () => {
    const { audit } = createFakeAudit();
    const { directoryRepository, rbacRepository, personalRepo, pats } = createInMemoryStores();
    const nowMs = Date.parse('2026-06-15T10:00:00.000Z');

    const org = await directoryRepository.createOrganization({
      name: '星河科技',
      slug: 'xinghe',
      maxPatDays: 60,
      createdBy: 'sys',
    });
    const team = await directoryRepository.createTeam({
      orgId: org.id,
      name: '研发团队',
      slug: 'rd',
      createdBy: 'sys',
    });
    const member = await directoryRepository.createMember({
      orgId: org.id,
      name: '陈明',
      email: 'chenming@xinghe.test',
      source: 'idp',
      externalSubject: 'kc-chenming',
      createdBy: 'sys',
    });
    await directoryRepository.addMemberToTeam({
      orgId: org.id,
      teamId: team.id,
      memberId: member.id,
      createdBy: 'sys',
    });
    await directoryRepository.upsertExternalAccountLink({
      orgId: org.id,
      provider: 'github',
      externalUserId: 'gh-cm',
      externalUsername: 'chenming',
      memberId: member.id,
      status: 'linked',
      createdBy: 'sys',
    });

    const authzService = createAuthzService({ repository: rbacRepository, audit });
    await authzService.assignRole({
      orgId: org.id,
      memberId: member.id,
      roleCode: 'member',
      scopeType: 'team',
      scopeRefId: team.id,
      actorId: 'sys',
      requestId: 'seed-1',
    });
    await authzService.assignRole({
      orgId: org.id,
      memberId: member.id,
      roleCode: 'requirement_reviewer',
      scopeType: 'team',
      scopeRefId: team.id,
      actorId: 'sys',
      requestId: 'seed-2',
    });

    const service = createPersonalSettingsService({
      repository: personalRepo,
      directoryRepository,
      rbacRepository,
      authzService,
      audit,
      apiEndpoint: 'https://api.xinghe.test',
      oidcIssuer: 'https://auth.xinghe.test/realms/xinghe',
      listMemberMachines: () =>
        Promise.resolve([
          {
            id: 'nod_1',
            name: 'mac-pro',
            status: 'online',
            version: '0.5.0',
            enabledCallModes: ['personal_subscription'],
          },
        ]),
      listNotificationPreferences: () =>
        Promise.resolve([{ eventType: 'todo.assigned', channels: ['workbench', 'feishu'], mandatory: true }]),
      clock: () => new Date(nowMs),
    });

    // Tab 1: Profile (read-only)
    const profile = await service.getProfile({ orgId: org.id, memberId: member.id });
    expect(profile.readOnly).toBe(true);
    expect(profile.syncedFromIdp).toBe(true);
    expect(profile.organizations).toHaveLength(1);
    expect(profile.teams).toHaveLength(1);
    expect(profile.machines).toHaveLength(1);

    // Tab 2: Permissions (read-only, grouped by scope)
    const perms = await service.getPermissions({ orgId: org.id, memberId: member.id, teamId: team.id });
    expect(perms.readOnly).toBe(true);
    expect(perms.rolesByScope[0]?.roles).toEqual(['member', 'requirement_reviewer']);
    expect(perms.effective.permissions.some((p) => p.permission === 'work.create')).toBe(true);

    // Tab 3: Preferences (default -> update -> persisted locally)
    const defaultPref = await service.getPreferences(org.id, member.id);
    expect(defaultPref.theme).toBe('system');
    const updatedPref = await service.updatePreferences({
      orgId: org.id,
      memberId: member.id,
      payload: { theme: 'dark', timezone: 'UTC', defaultTeamId: team.id },
      requestId: 'req-pref-1',
    });
    expect(updatedPref.theme).toBe('dark');
    expect(updatedPref.timezone).toBe('UTC');
    expect((await service.getPreferences(org.id, member.id)).theme).toBe('dark');

    // Tab 4: PAT TTL checks (both > 90d and > orgMaxPatDays 60d rejected with 422 identity.pat_ttl_exceeded)
    await expect(
      service.createPat({
        orgId: org.id,
        memberId: member.id,
        payload: { name: 'too-long', scopes: ['work.view'], expiresInDays: 120 },
        requestId: 'req-pat-bad-1',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'identity.pat_ttl_exceeded' },
    });
    await expect(
      service.createPat({
        orgId: org.id,
        memberId: member.id,
        payload: { name: 'over-org-cap', scopes: ['work.view'], expiresInDays: 75 },
        requestId: 'req-pat-bad-2',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'identity.pat_ttl_exceeded' },
    });

    // Valid 30-day PAT returns plaintext ONCE + CLI usage + fasrun login hint; DB stores SHA-256 hash only
    const issued = await service.createPat({
      orgId: org.id,
      memberId: member.id,
      payload: { name: 'ci-script', scopes: ['work.view', 'work.create'], expiresInDays: 30 },
      requestId: 'req-pat-ok',
    });
    expect(parseOrgIdFromPat(issued.plaintextToken)).toBe(org.id);
    expect(parseOrgIdFromPat('invalid')).toBeUndefined();
    expect(parseOrgIdFromPat('fas_pat_nounderscore')).toBeUndefined();
    expect(parseOrgIdFromPat('fas_pat_notorg_1234567890123456')).toBeUndefined();
    expect(parseOrgIdFromPat(`fas_pat_${org.id}_short`)).toBeUndefined();
    expect(issued.cliUsage.endpointEnv).toContain('FASRUN_ENDPOINT=');
    expect(issued.cliUsage.apiKeyEnv).toContain('FASRUN_API_KEY=');
    expect(issued.cliUsage.recommendedLoginHint).toContain('fasrun login');
    expect(pats.get(issued.token.id)?.tokenHash).toBe(hashPersonalAccessToken(issued.plaintextToken));

    const listedPats = await service.listPats(org.id, member.id);
    expect(listedPats).toHaveLength(1);
    expect('tokenHash' in listedPats[0]!).toBe(false);

    // Record authorized client & inspect connections summary
    await service.recordAuthorizedClient({
      orgId: org.id,
      memberId: member.id,
      clientId: 'cursor-mcp',
      clientName: 'Cursor IDE',
      scopes: ['work.view'],
      actorId: member.id,
    });
    const connections = await service.getConnections(org.id, member.id);
    expect(connections.orgMaxPatDays).toBe(60);
    expect(connections.externalLinks).toHaveLength(1);
    expect(connections.notificationPreferences).toHaveLength(1);
    expect(connections.personalAccessTokens).toHaveLength(1);
    expect(connections.authorizedClients).toHaveLength(1);

    // Interactive logout revokes ONLY the session token; PAT & authorized client remain usable!
    const sessionToken = 'session-jwt-sample-123';
    expect(await service.isSessionRevoked(org.id, member.id, '')).toBe(false);
    expect(await service.isSessionRevoked(org.id, member.id, sessionToken)).toBe(false);
    const logoutRes = await service.logoutSession({
      orgId: org.id,
      memberId: member.id,
      sessionToken,
      requestId: 'req-logout',
    });
    expect(logoutRes.sessionRevoked).toBe(true);
    expect(logoutRes.patUnaffected).toBe(true);
    expect(logoutRes.authorizedClientsUnaffected).toBe(true);
    expect(logoutRes.keycloakLogoutUrl).toBe('https://auth.xinghe.test/realms/xinghe/protocol/openid-connect/logout');
    expect(await service.isSessionRevoked(org.id, member.id, sessionToken)).toBe(true);

    // AuthProvider rejects logged-out session but accepts PAT & enforces PAT scopes
    const authProvider = createIdentityAuthProvider({
      personalSettingsService: service,
      authzService,
      oidcVerifier: {
        verifyToken: () => Promise.resolve({ kind: 'member' as const, orgId: org.id, principalId: member.id }),
      },
    });
    await expect(authProvider.authenticate(sessionToken)).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });
    const patPrincipal = await authProvider.authenticate(issued.plaintextToken);
    expect(patPrincipal.memberId).toBe(member.id);
    expect(patPrincipal.credentialKind).toBe('pat');
    const access = { permission: 'work.create', scopeType: 'team', scopeId: team.id } as const;
    const { credentialKind, ...memberPrincipal } = patPrincipal;
    expect(credentialKind).toBe('pat');
    for (const principal of [
      { ...memberPrincipal, scopes: ['openid', 'profile'] },
      { ...memberPrincipal, credentialKind: 'oidc' as const, scopes: ['openid', 'profile', 'email'] },
    ])
      expect(await authProvider.authorize!({ ...access, principal })).toMatchObject({ allowed: true });
    for (const scopes of [['work.view'], ['openid'], []])
      expect(await authProvider.authorize!({ ...access, principal: { ...patPrincipal, scopes } })).toMatchObject({
        allowed: false,
        matchedRule: 'identity.pat_scope_denied',
      });
    expect(
      (
        await authProvider.authorize!({
          principal: patPrincipal,
          permission: 'work.create',
          scopeType: 'team',
          scopeId: team.id,
        })
      ).allowed,
    ).toBe(true);
    expect((await authProvider.authorize!({ principal: patPrincipal, permission: 'member.manage' })).allowed).toBe(
      false,
    );

    // Verify PAT error paths: invalid format, unknown hash, scope denied, expired, revoked, deactivated owner
    await expect(service.verifyPat('bad-pat')).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });
    await expect(service.verifyPat(`fas_pat_${org.id}_${'b'.repeat(48)}`)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
    await expect(service.verifyPat(issued.plaintextToken, { requiredScope: 'member.manage' })).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
    });
    await expect(
      service.verifyPat(issued.plaintextToken, { now: new Date(nowMs + 31 * 24 * 60 * 60 * 1000) }),
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, details: { problemCode: 'identity.pat_expired' } });

    // Revoke PAT & revoke client & error on missing
    await service.revokePat({ orgId: org.id, memberId: member.id, tokenId: issued.token.id, requestId: 'req-rev-pat' });
    await expect(service.verifyPat(issued.plaintextToken)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      details: { problemCode: 'identity.pat_revoked' },
    });
    await expect(
      service.revokePat({ orgId: org.id, memberId: member.id, tokenId: newId('pat'), requestId: 'req-404' }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    await service.revokeAuthorizedClient({
      orgId: org.id,
      memberId: member.id,
      clientId: 'cursor-mcp',
      requestId: 'req-rev-cli',
    });
    await expect(
      service.revokeAuthorizedClient({
        orgId: org.id,
        memberId: member.id,
        clientId: 'missing-client',
        requestId: 'req-rev-404',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    // Offboarding credential revocation revokes active PATs and clients; deactivated member cannot create/use PAT
    const secondPat = await service.createPat({
      orgId: org.id,
      memberId: member.id,
      payload: { name: 'offboard-test', scopes: ['work.view'], expiresInDays: 10 },
      requestId: 'req-pat-2',
    });
    await service.recordAuthorizedClient({
      orgId: org.id,
      memberId: member.id,
      clientId: 'vscode-mcp',
      clientName: 'VS Code',
      scopes: ['work.view'],
      actorId: member.id,
    });
    const offboardCounts = await service.revokeAllMemberCredentialsForOffboarding({
      orgId: org.id,
      memberId: member.id,
      actorId: 'admin',
      requestId: 'req-offboard',
    });
    expect(offboardCounts.revokedPatCount).toBe(1);
    expect(offboardCounts.revokedClientCount).toBe(1);

    await directoryRepository.deactivateMember(org.id, member.id);
    const raw = pats.get(secondPat.token.id)!;
    pats.set(secondPat.token.id, { ...raw, revokedAt: null });
    await expect(service.verifyPat(secondPat.plaintextToken)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
      details: { problemCode: 'identity.member_deactivated' },
    });
    await expect(
      service.createPat({
        orgId: org.id,
        memberId: member.id,
        payload: { name: 'blocked', scopes: ['work.view'], expiresInDays: 5 },
        requestId: 'req-deact-pat',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Missing member throws 404
    await expect(service.getProfile({ orgId: org.id, memberId: newId('mem') })).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });
  });
});

describe('TC-PLT-001 Platform Admin: org provisioning, retention floors, release staging gate, backup alerts & HTTP routes (R-identity-009)', () => {
  it('TC-PLT-001 enforces provisioning + audit, retention floors, staging acceptance gate, backup critical alerts, and routes', async () => {
    const { audit, events } = createFakeAudit();
    const { directoryRepository, rbacRepository, personalRepo, platformRepo } = createInMemoryStores();
    const now = new Date('2026-06-15T12:00:00.000Z');
    const authzService = createAuthzService({ repository: rbacRepository, audit });
    const welcome = vi.fn().mockResolvedValue(undefined);
    const inviteAdmin = vi.fn().mockResolvedValue(undefined);
    const budgetHook = vi.fn().mockResolvedValue(undefined);

    const sendTestFeishu = vi.fn().mockResolvedValue(undefined);
    const registeredAtSeed: string[] = [];
    const platformService = createPlatformAdminService({
      async onTeamCreated(orgId) {
        const registry = await platformRepo.getPlatformSetting('organization_registry');
        const items = registry?.payload['items'] as { orgId: string }[] | undefined;
        if (items?.some((item) => item.orgId === orgId)) registeredAtSeed.push(orgId);
        throw new Error('preset seeding failed');
      },
      sendTestFeishu,
      repository: platformRepo,
      directoryRepository,
      authzService,
      audit,
      onWelcome: welcome,
      inviteAdmin,
      defaultIssuer: 'https://sso.example.test/realm',
      getOrganizationMetrics: (ids) =>
        Promise.resolve(new Map(ids.map((id) => [id, { teamCount: 3, activeMemberCount: 24, onlineNodeCount: 2 }]))),
      onOrganizationProvisioned: budgetHook,
      listIncompatibleNodes: () =>
        Promise.resolve([{ orgId: 'org_1', nodeId: 'nod_old', name: 'old-runner', version: '0.1.0' }]),
      clock: () => now,
    });

    // Provision organization -> creates org + first org_admin + budget cap + platform audit
    const provisioned = await platformService.provisionOrganization({
      payload: {
        name: '云帆科技',
        slug: 'YunFan',
        firstAdminName: '李管理员',
        firstAdminEmail: 'admin@yunfan.test',
        initialMonthlyBudgetUsd: 1200,
        maxPatDays: 60,
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-prov-1',
    });
    expect(registeredAtSeed).toEqual([provisioned.organization.orgId]);
    expect(provisioned.organization.slug).toBe('YunFan');
    expect(welcome).not.toHaveBeenCalled();
    expect(inviteAdmin).toHaveBeenCalledExactlyOnceWith(provisioned.firstAdmin, 'mem_platform_admin', 'req-prov-1');
    expect(
      await directoryRepository.listTeamsForMember(provisioned.organization.orgId, provisioned.firstAdmin.id),
    ).toMatchObject([{ slug: 'default', name: '默认团队', createdBy: 'mem_platform_admin' }]);
    expect(provisioned.firstAdmin.email).toBe('admin@yunfan.test');
    expect(budgetHook).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: provisioned.organization.orgId, monthlyLimitUsd: 1200 }),
    );
    expect(await platformService.listOrganizations()).toMatchObject([
      { metrics: { teamCount: 3, activeMemberCount: 24, onlineNodeCount: 2 } },
    ]);
    const resend = { orgId: provisioned.organization.orgId, actorId: 'mem_platform_admin', requestId: 'resend' };
    inviteAdmin.mockResolvedValueOnce({ items: [{ acceptUrl: '/invite/test' }] });
    expect(await platformService.resendFirstAdminInvite(resend)).toEqual({
      email: provisioned.firstAdmin.email,
      invitations: { items: [{ acceptUrl: '/invite/test' }] },
    });
    await expect(platformService.resendFirstAdminInvite({ ...resend, orgId: PLATFORM_ORG_ID })).rejects.toMatchObject({
      code: ErrorCodes.FORBIDDEN,
    });

    // Case-only duplicate slug rejected with 409
    await expect(
      platformService.provisionOrganization({
        payload: {
          name: '重复组织',
          slug: 'yunfan',
          firstAdminName: '王二',
          firstAdminEmail: 'dup@yunfan.test',
          initialMonthlyBudgetUsd: 500,
          maxPatDays: 90,
        },
        actorId: 'mem_platform_admin',
        requestId: 'req-prov-dup',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });

    // Deactivate & archive org; missing org throws 404
    for (const method of ['deactivateOrganization', 'archiveOrganization'] as const) {
      await expect(
        platformService[method]({ orgId: PLATFORM_ORG_ID, actorId: 'mem_platform_admin', requestId: 'req-protected' }),
      ).rejects.toThrow('Platform organization is protected');
    }
    const deact = await platformService.deactivateOrganization({
      orgId: provisioned.organization.orgId,
      actorId: 'mem_platform_admin',
      requestId: 'req-deact',
    });
    expect(deact.status).toBe('deactivated');
    const archived = await platformService.archiveOrganization({
      orgId: provisioned.organization.orgId,
      actorId: 'mem_platform_admin',
      requestId: 'req-arch',
    });
    expect(archived.status).toBe('archived');
    await expect(platformService.resendFirstAdminInvite(resend)).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    expect((await platformService.getSettings()).identityProvider.keycloakIssuer).toBe(
      'https://sso.example.test/realm',
    );
    expect(archived.retentionCleanupAfter).not.toBeNull();
    await expect(
      platformService.deactivateOrganization({
        orgId: newId('org'),
        actorId: 'mem_platform_admin',
        requestId: 'req-404a',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    await expect(
      platformService.archiveOrganization({
        orgId: newId('org'),
        actorId: 'mem_platform_admin',
        requestId: 'req-404b',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    // Data retention floors & immutable audit retention
    expect((await platformService.getSettings()).dataRetention.logs).toBe(30);
    await expect(
      platformService.updateSettings({
        payload: { dataRetention: { logs: 3 } },
        actorId: 'mem_platform_admin',
        requestId: 'req-ret-low',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'identity.retention_below_minimum', field: 'logs', minimumDays: 7 },
    });
    await expect(
      platformService.updateSettings({
        payload: { dataRetention: { auditRetentionDays: 30 } },
        actorId: 'mem_platform_admin',
        requestId: 'req-ret-audit',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'identity.audit_retention_immutable' },
    });

    const updatedSettings = await platformService.updateSettings({
      payload: {
        dataRetention: { traces: 14, logs: 14, metrics: 90 },
        identityProvider: {
          keycloakIssuer: 'https://admin.example.test/realm',
          sessionTtlMinutes: 5,
          enforceMfa: false,
          directorySyncCron: '0 * * * *',
        },
        domainTls: { primaryDomain: 'admin.example.test', tlsAutoRenew: false },
        pluginSources: {
          npmRegistryUrl: 'https://npm.example.test',
          ociRegistryUrl: 'registry.example.test',
          trustedPublishers: ['@fasrun', '@xinghe'],
        },
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-ret-ok',
    });
    expect(updatedSettings.dataRetention.logs).toBe(14);
    expect(await platformService.getSettings()).toMatchObject({
      identityProvider: { keycloakIssuer: 'https://admin.example.test/realm', sessionTtlMinutes: 5, enforceMfa: false },
      domainTls: { primaryDomain: 'admin.example.test', tlsAutoRenew: false },
      pluginSources: { ociRegistryUrl: 'registry.example.test' },
    });
    expect(updatedSettings.pluginSources.trustedPublishers).toEqual(['@fasrun', '@xinghe']);
    await expect(
      platformService.testNotificationChannel({
        channel: 'feishu',
        actorId: 'mem_platform_admin',
        requestId: 'req-probe',
      }),
    ).rejects.toThrow();

    await platformService.updateSettings({
      payload: { notificationChannels: { feishuEnabled: true, feishuAppId: 'cli_test' } },
      actorId: 'mem_platform_admin',
      requestId: 'req-enable',
    });
    await expect(
      platformService.testNotificationChannel({
        channel: 'feishu',
        actorId: 'mem_platform_admin',
        requestId: 'req-card',
      }),
    ).resolves.toMatchObject({ ok: true, channel: 'feishu' });
    expect(sendTestFeishu).toHaveBeenCalledWith('mem_platform_admin', 'cli_test');
    // Release approval: minor without passed staging blocked (422); patch or passed minor allowed
    const minorUnverified = await platformService.createRelease({
      payload: {
        componentVersion: '0.6.0',
        releaseType: 'minor',
        minNodeVersion: '0.5.0',
        stagingAcceptanceStatus: 'not_run',
        notes: 'M4 minor release',
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-rel-1',
    });
    await expect(
      platformService.approveRelease({
        releaseId: minorUnverified.id,
        actorId: 'mem_platform_admin',
        requestId: 'req-rel-block',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'identity.staging_acceptance_required' },
    });
    await expect(
      platformService.approveRelease({
        releaseId: newId('plr'),
        actorId: 'mem_platform_admin',
        requestId: 'req-rel-404',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const minorVerified = await platformService.createRelease({
      payload: {
        componentVersion: '0.6.1',
        releaseType: 'minor',
        minNodeVersion: '0.5.0',
        stagingAcceptanceStatus: 'passed',
        stagingAcceptanceRef: 'staging-run-42',
        notes: 'Staging passed',
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-rel-2',
    });
    const approved = await platformService.approveRelease({
      releaseId: minorVerified.id,
      notes: 'Approved for rollout',
      actorId: 'mem_platform_admin',
      requestId: 'req-rel-approve',
    });
    expect(approved.approvalStatus).toBe('approved');
    const relList = await platformService.listReleases();
    expect(relList.items).toHaveLength(2);
    expect(relList.incompatibleMachines).toHaveLength(1);

    // Backup health: default missing backup -> critical; healthy recent backup -> ok; wal failures / >26h stale -> critical
    const initialBackup = await platformService.getBackupStatus();
    expect(initialBackup.alertLevel).toBe('critical');

    const healthyBackup = await platformService.updateBackupStatus({
      payload: {
        lastFullBackupAt: new Date(now.getTime() - 4 * 60 * 60 * 1000).toISOString(),
        walArchiveHealthy: true,
        walArchiveFailedCount: 0,
        objectStorageLastBackupAt: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
        lastDrillAt: new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString(),
        lastDrillStatus: 'passed',
        offlineKeyCustodians: ['张安全', '李运维'],
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-bak-ok',
    });
    expect(healthyBackup.alertLevel).toBe('ok');
    expect(healthyBackup.alerts).toHaveLength(0);

    // Deactivate & archive a pre-existing org not yet in registry + update null dates in backup status
    const orphanOrg = await directoryRepository.createOrganization({
      name: 'Orphan',
      slug: 'orphan',
      createdBy: 'sys',
    });
    await platformService.deactivateOrganization({
      orgId: orphanOrg.id,
      reason: 'audit_close',
      actorId: 'mem_platform_admin',
      requestId: 'req-deact-orphan',
    });
    const orphanOrg2 = await directoryRepository.createOrganization({
      name: 'Orphan2',
      slug: 'orphan2',
      createdBy: 'sys',
    });
    await platformService.archiveOrganization({
      orgId: orphanOrg2.id,
      reason: 'archive_close',
      actorId: 'mem_platform_admin',
      requestId: 'req-arch-orphan',
    });

    const failedWal = await platformService.updateBackupStatus({
      payload: {
        walArchiveHealthy: false,
        walArchiveFailedCount: 3,
        lastFullBackupAt: null,
        objectStorageLastBackupAt: null,
        lastDrillAt: null,
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-bak-fail',
    });
    expect(failedWal.alertLevel).toBe('critical');
    expect(failedWal.alerts.length).toBeGreaterThanOrEqual(2);

    const staleReport = evaluateBackupHealth(
      { ...healthyBackup.status, lastFullBackupAt: new Date(now.getTime() - 30 * 60 * 60 * 1000).toISOString() },
      now,
    );
    expect(staleReport.alertLevel).toBe('critical');
    expect(staleReport.backupAgeHours).toBe(30);

    // Exercise default-clock & empty-store branches on a second platformService instance
    const freshStores = createInMemoryStores();
    const freshPlatform = createPlatformAdminService({
      repository: freshStores.platformRepo,
      directoryRepository: freshStores.directoryRepository,
      authzService: createAuthzService({ repository: freshStores.rbacRepository, audit }),
      audit,
    });
    expect((await freshPlatform.listReleases()).items).toEqual([]);
    const patchRel = await freshPlatform.createRelease({
      payload: {
        componentVersion: '0.6.3',
        releaseType: 'patch',
        minNodeVersion: '0.5.0',
        maxNodeVersion: '0.9.0',
        stagingAcceptanceStatus: 'not_run',
        notes: 'Hotfix',
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-fresh-rel',
    });
    expect(
      (
        await freshPlatform.approveRelease({
          releaseId: patchRel.id,
          actorId: 'mem_platform_admin',
          requestId: 'req-p',
        })
      ).approvalStatus,
    ).toBe('approved');
    await freshPlatform.updateSettings({
      payload: {
        identityProvider: { enforceMfa: true },
        domainTls: { primaryDomain: 'fasrun.internal' },
        dataRetention: {
          traces: 7,
          logs: 14,
          metrics: 60,
          productEvents: 60,
          assistantConversations: 14,
          archivedOrgData: 60,
        },
        notificationChannels: { emailEnabled: true, emailSmtpHost: 'smtp.internal' },
        pluginSources: { npmRegistryUrl: 'https://registry.npmjs.org' },
      },
      actorId: 'mem_platform_admin',
      requestId: 'req-fresh-set',
    });
    expect(
      (await freshPlatform.updateBackupStatus({ payload: {}, actorId: 'mem_platform_admin', requestId: 'req-b' }))
        .alertLevel,
    ).toBe('critical');

    // Platform audit events recorded on PLATFORM_ORG_ID chain
    expect(events.some((e) => e.orgId === PLATFORM_ORG_ID && e.action === 'platform.organization_provisioned')).toBe(
      true,
    );
    expect(events.some((e) => e.orgId === PLATFORM_ORG_ID && e.action === 'platform.release_approval_blocked')).toBe(
      true,
    );

    // Exercise Fastify routes for both personal & platform endpoints
    const personalService = createPersonalSettingsService({
      repository: personalRepo,
      directoryRepository,
      rbacRepository,
      authzService,
      audit,
    });
    const app = Fastify();
    app.addHook('preHandler', (req, _reply, done) => {
      if (req.headers['x-test-unauth'] !== 'true') {
        req.fasrunPrincipal = {
          orgId: req.url.includes('/platform/') ? PLATFORM_ORG_ID : provisioned.organization.orgId,
          principalId: provisioned.firstAdmin.id,
          memberId: provisioned.firstAdmin.id,
          kind: 'member',
        };
      }
      done();
    });
    registerPersonalAndPlatformRoutes(app, {
      prefix: '/api/identity/v1',
      personalSettingsService: personalService,
      platformAdminService: platformService,
    });
    await app.ready();

    expect(
      (await app.inject({ method: 'GET', url: '/api/identity/v1/me/profile', headers: { 'x-test-unauth': 'true' } }))
        .statusCode,
    ).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/me/profile' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/me/permissions' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/me/preferences' })).statusCode).toBe(200);
    expect(
      (await app.inject({ method: 'PUT', url: '/api/identity/v1/me/preferences', payload: { theme: 'light' } }))
        .statusCode,
    ).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/me/connections' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/me/tokens' })).statusCode).toBe(200);
    const patRes = await app.inject({
      method: 'POST',
      url: '/api/identity/v1/me/tokens',
      payload: { name: 'route-pat', scopes: ['work.view'], expiresInDays: 14 },
    });
    expect(patRes.statusCode).toBe(201);
    const patId = patRes.json<{ token: PersonalAccessToken }>().token.id;
    expect((await app.inject({ method: 'DELETE', url: `/api/identity/v1/me/tokens/${patId}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/me/clients' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url: '/api/identity/v1/me/clients/missing' })).statusCode).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/auth/logout',
          headers: { authorization: 'Bearer sess-1' },
        })
      ).statusCode,
    ).toBe(200);

    // Platform routes
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/platform/organizations' })).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/platform/organizations',
          payload: { name: '', slug: 'BAD!' },
        })
      ).statusCode,
    ).toBe(422);
    const routeOrgRes = await app.inject({
      method: 'POST',
      url: '/api/identity/v1/platform/organizations',
      payload: { name: 'Route Org', slug: 'route-org', firstAdminName: 'Admin', firstAdminEmail: 'r@org.test' },
    });
    expect(routeOrgRes.statusCode).toBe(201);
    const routeOrgId = routeOrgRes.json<{ organization: { orgId: string } }>().organization.orgId;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/identity/v1/platform/organizations/${routeOrgId}/deactivate`,
          payload: { reason: 'pause' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/identity/v1/platform/organizations/${routeOrgId}/archive`,
          payload: { reason: 'retire' },
        })
      ).statusCode,
    ).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/platform/settings' })).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/identity/v1/platform/settings',
          payload: { dataRetention: { logs: 2 } },
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/platform/settings/notifications/test',
          payload: { channel: 'email' },
        })
      ).statusCode,
    ).toBe(422);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/platform/releases' })).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/identity/v1/platform/releases',
          payload: { componentVersion: '0.6.2', releaseType: 'patch', minNodeVersion: '0.5.0' },
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/identity/v1/platform/releases/${minorUnverified.id}/approve`,
          payload: {},
        })
      ).statusCode,
    ).toBe(422);
    expect((await app.inject({ method: 'GET', url: '/api/identity/v1/platform/backups' })).statusCode).toBe(200);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/api/identity/v1/platform/backups',
          payload: { walArchiveFailedCount: 1 },
        })
      ).statusCode,
    ).toBe(200);

    await app.close();
  });
});
