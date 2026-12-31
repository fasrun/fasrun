import { createHash } from 'node:crypto';
import { fastify } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { createInvitationService, type MembershipOptions } from './invitation-service.js';
import { guardLastAdmin, createMemberOffboardingService } from './member-offboarding-service.js';
import { registerIdentityAdminRoutes, type RegisterIdentityAdminRoutesOptions } from './identity-admin-routes.js';
import {
  invitationStore,
  invitationTransaction,
  type InvitationStore,
  type InviteRow,
} from '../infrastructure/invitation-repository.js';

vi.mock('../infrastructure/invitation-repository.js', () => ({
  invitationStore: vi.fn(),
  invitationTransaction: vi.fn(),
}));
vi.mock('../infrastructure/team-department-repository.js', () => ({
  teamDepartments: () => ({
    read: () =>
      Promise.resolve({
        departments: [],
        members: [{ id: 'fixture', name: 'Ada', email: 'a@test.example', deactivatedAt: null }],
      }),
  }),
}));
afterEach(() => vi.clearAllMocks());

function fixture(scopes?: string[]) {
  const orgId = newId('org'),
    actorId = newId('mem');
  const user = { id: actorId, orgId, name: 'Ada', email: 'a@example.org', deactivatedAt: null };
  const admin = { id: 'admin', roleCode: 'org_admin', memberId: actorId, scopeType: 'organization', scopeRefId: orgId };
  const teamIds = ['one', 'two'];
  const rows: InviteRow[] = [];
  const directory = {
    getOrganization: vi.fn().mockResolvedValue({ id: orgId, name: 'Dev', slug: 'dev' }),
    listTeams: vi.fn().mockResolvedValue([...teamIds, 'other'].map((id) => ({ id, name: id, deactivatedAt: null }))),
    listTeamsForMember: vi.fn().mockResolvedValue([{ id: 'other' }]),
    listMembersInTeam: vi.fn().mockResolvedValue([user]),
    listMembers: vi.fn().mockResolvedValue([user]),
    getMemberById: vi.fn().mockResolvedValue(user),
    findMemberBySubject: vi.fn(),
    findMemberByEmail: vi.fn(),
    createMember: vi.fn(),
    addMemberToTeam: vi.fn(),
    deactivateMember: vi.fn(),
    listExternalAccountLinksForMember: vi.fn().mockResolvedValue([]),
    findExternalAccountLink: vi.fn(),
    upsertExternalAccountLink: vi.fn(),
    updateMemberExternalSubject: vi.fn(),
  };
  const roles = {
    listActiveRoleAssignments: vi.fn().mockResolvedValue([admin]),
    listAllActiveRoleAssignments: vi.fn().mockResolvedValue([admin]),
    revokeRoleAssignment: vi.fn(),
    insertRoleAssignment: vi.fn(),
  };
  const store = {
    directory,
    roles,
    find: vi.fn((field: 'id' | 'tokenHash', value: string) => rows.find((r) => r[field] === value)),
    findReadOnly: vi.fn((field: 'id' | 'tokenHash', value: string) => rows.find((r) => r[field] === value)),
    insert: vi.fn((input: InviteRow) => {
      const row = { ...input, status: 'pending', usedCount: 0 };
      rows.push(row);
      return row;
    }),
    update: vi.fn((id: string, values: Partial<InviteRow>) =>
      Object.assign(
        rows.find((r) => r.id === id)!,
        values,
      ),
    ),
    markSent: vi.fn((row: InviteRow, date: Date) => {
      row.lastSentAt = date;
    }),
    pendingLinks: (teamId: string) =>
      rows.filter((row) => row.teamIds[0] === teamId && row.status === 'pending' && row.source === 'link'),
    list: vi.fn(() => rows),
  };
  const adapter = store as unknown as InvitationStore;
  vi.mocked(invitationStore).mockReturnValue(adapter);
  vi.mocked(invitationTransaction).mockImplementation((_db, _org, run) => run(adapter));
  const keycloak = {
    ensureUser: vi.fn().mockResolvedValue({ id: 'global', created: false }),
    linkFederatedIdentity: vi.fn(),
    sendSetupPasswordEmail: vi.fn(),
    needsInitialSetup: vi.fn().mockResolvedValue(true),
  };
  const candidate = {
    externalProvider: 'feishu',
    externalUserId: 'ou_test',
    email: 'person@example.org',
    name: 'Person',
  };
  let link = '';
  const mail = { configured: false, portalConfigured: false };
  const recordAudit = vi.fn();
  const options = {
    mail,
    database: { withOrg: () => Promise.resolve([]) },
    audit: { record: recordAudit },
    keycloak,
    candidates: vi.fn().mockResolvedValue([{ ...candidate, realmMatched: false }]),
    send: vi.fn((_email: string, path: string) => {
      link = path.split('token=')[1]!;
    }),
  } as unknown as MembershipOptions;
  const manager = { orgId, actorId, requestId: 'test', admin: true, teams: teamIds };
  const app = fastify();
  app.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, {
      fasrunScope: { teamId: req.headers['x-fasrun-team-id'] },
      fasrunPrincipal: { kind: 'member', principalId: actorId, memberId: actorId, orgId, scopes },
    });
    if (['/members', '/invitations'].includes(req.url))
      expect(req.routeOptions.config.fasrunAuth?.permission).toBe('authenticated');
    done();
  });
  const services = {
    database: options.database,
    directoryRepository: directory,
    rbacRepository: roles,
    audit: options.audit,
  };
  registerIdentityAdminRoutes(app, {
    membership: { ...options, stats: () => Promise.resolve(() => ({ repoCount: 0, nodeCount: 0 })) },
    directoryRepository: directory,
    authzService: { assignRole: vi.fn() },
    memberOffboardingService: createMemberOffboardingService(
      services as unknown as Parameters<typeof createMemberOffboardingService>[0],
    ),
  } as unknown as RegisterIdentityAdminRoutesOptions);
  return {
    manager,
    options,
    recordAudit,
    mail,
    rows,
    roles,
    directory,
    store,
    keycloak,
    service: createInvitationService(options),
    candidate,
    token: () => link,
    app,
  };
}
describe('Tenant membership boundaries', () => {
  it.each([false, true])(
    'binds a first administrator and keeps the invitation on SMTP failure (%s)',
    async (mailFailure) => {
      const { manager, directory, keycloak, service, app } = fixture();
      const first = {
        id: manager.actorId,
        orgId: manager.orgId,
        email: 'admin@example.org',
        name: 'Ada',
        source: 'invite' as const,
        externalSubject: null,
        deactivatedAt: null,
        createdBy: manager.actorId,
        createdAt: '',
        updatedAt: '',
        version: 1,
      };
      directory.findMemberByEmail.mockResolvedValue(first);
      keycloak.ensureUser.mockResolvedValue({ id: 'first-sub', created: true });
      if (mailFailure) keycloak.sendSetupPasswordEmail.mockRejectedValue(new Error('SMTP disabled'));
      const result = await service.create(manager, { emails: [first.email], roleCode: 'org_admin' }, first);
      if (mailFailure) {
        const item = result.items[0]!;
        if (!('acceptUrl' in item) || !item.acceptUrl) throw Error('Expected fallback invitation');
        expect(item.acceptUrl).toMatch(/^\/invite\/accept\?token=/);
        expect(await service.preview(item.acceptUrl.split('token=')[1]!)).toMatchObject({
          status: 'pending',
          roleCode: 'org_admin',
        });
      }
      expect(directory.updateMemberExternalSubject).toHaveBeenCalledWith(manager.orgId, first.id, 'first-sub');
      expect(directory.updateMemberExternalSubject).toHaveBeenCalledBefore(keycloak.sendSetupPasswordEmail);
      expect(keycloak.sendSetupPasswordEmail).toHaveBeenCalledWith('first-sub');
      await app.close();
    },
  );
  it.each(['ensure', 'email', 'federated'])('recovers first admin setup safely after %s failure', async (failure) => {
    const { manager, directory, keycloak, service, app } = fixture();
    const first = {
      id: manager.actorId,
      orgId: manager.orgId,
      email: 'admin@example.org',
      name: 'Ada',
      source: 'invite' as const,
      externalSubject: null,
      deactivatedAt: null,
      createdBy: manager.actorId,
      createdAt: '',
      updatedAt: '',
      version: 1,
    };
    directory.findMemberByEmail.mockResolvedValue(first);
    keycloak.ensureUser.mockResolvedValue({ id: 'admin-sub', created: true });
    if (failure === 'ensure') keycloak.ensureUser.mockRejectedValueOnce(Error('unavailable'));
    else keycloak.sendSetupPasswordEmail.mockRejectedValueOnce(Error('SMTP disabled'));
    const { items } = await service.create(manager, { emails: [first.email], roleCode: 'org_admin' }, first);
    const item = items[0]!;
    if (!('acceptUrl' in item) || !item.acceptUrl) throw Error('Missing fallback URL');
    const token = item.acceptUrl.split('token=')[1]!;
    expect(await service.preview(token)).toMatchObject({ status: 'pending' });
    if (failure !== 'ensure') directory.findMemberByEmail.mockResolvedValue({ ...first, externalSubject: 'admin-sub' });
    if (failure === 'federated') keycloak.needsInitialSetup.mockResolvedValue(false);
    expect(await service.accept({ token })).toMatchObject({ loginReady: true, setupSent: failure !== 'federated' });
    expect(keycloak.sendSetupPasswordEmail).toHaveBeenCalledTimes(failure === 'email' ? 2 : 1);
    await app.close();
  });
  it('reopens only managed active team links and preserves existing links without a reset', async () => {
    const { service, manager, rows, app } = fixture();
    const input = { source: 'link', teamIds: ['one'], maxUses: 50, expiresInHours: 24 };
    const { items } = await service.create(manager, input);
    const row = rows[0]!;
    const result = await service.readLink(manager, row.id);
    expect(items[0]).toMatchObject(result);
    expect((await service.list(manager)).items[0]).not.toHaveProperty('acceptUrl');
    await expect(service.readLink({ ...manager, admin: false, teams: ['two'] }, row.id)).rejects.toThrow('无权');
    const original = manager.orgId + '.old';
    row.tokenHash = createHash('sha256').update(original).digest('hex');
    row.usedCount = 7;
    const alias = (await service.readLink(manager, row.id)).acceptUrl.split('token=')[1]!;
    expect(await service.preview(original)).toMatchObject({ status: 'pending' });
    expect(await service.preview(alias)).toMatchObject({ status: 'pending' });
    expect(row.usedCount).toBe(7);
    await expect(service.preview(alias.slice(0, -2) + '!!')).rejects.toThrow('邀请已失效');
    await service.resetLink(manager, row.id);
    expect(await service.preview(original)).toMatchObject({ status: 'revoked' });
    expect(await service.preview(alias)).toMatchObject({ status: 'revoked' });
    await expect(service.readLink(manager, row.id)).rejects.toThrow('邀请已失效');
    await service.create(manager, { emails: ['member@example.org'] });
    await expect(service.readLink(manager, rows.at(-1)!.id)).rejects.toThrow('邀请已失效');
    await app.close();
  });
  it('replaces only standard links for the same team and resets a full link', async () => {
    const { service, manager, rows, app } = fixture();
    const link = { source: 'link', teamIds: ['one'], maxUses: 50, expiresInHours: 24 };
    await service.create(manager, link);
    await service.create(manager, { ...link, teamIds: ['two'] });
    await service.create(manager, { ...link, allowedDomains: ['example.org'] });
    await service.create(manager, link);
    expect(rows.map((r) => r.status)).toEqual(['revoked', 'pending', 'pending', 'pending']);
    const full = rows[3]!;
    Object.assign(full, { status: 'accepted', usedCount: 50 });
    const reset = await service.resetLink(manager, full.id);
    expect(full.status).toBe('revoked');
    expect(reset.items[0]).toMatchObject({ roleCodes: ['member'], status: 'pending', usedCount: 0, maxUses: 50 });
    await expect(service.resetLink(manager, full.id)).rejects.toThrow('邀请已失效');
    await app.close();
  });
  it('starts cooldown only on successful delivery and identifies departed people in batches', async () => {
    const { options, directory, service, manager, rows, app } = fixture();
    directory.findMemberByEmail.mockResolvedValueOnce({ id: 'former', deactivatedAt: new Date() });
    vi.mocked(options.send).mockRejectedValueOnce(Error('offline')).mockRejectedValueOnce(Error('offline'));
    const result = await service.create(manager, { emails: ['old@example.org', 'new@example.org'] });
    expect(result.items[0]).toEqual({
      email: 'old@example.org',
      code: 'identity.member_deactivated',
      memberId: 'former',
    });
    expect(result.items[1]).toMatchObject({
      email: 'new@example.org',
      delivery: 'failed',
      lastSentAt: null,
    });
    expect(result.items[1]).toHaveProperty('acceptUrl', expect.stringContaining('/invite/accept?token='));
    const row = rows[0]!;
    expect(await service.change(manager, row.id, true)).toMatchObject({ delivery: 'failed', lastSentAt: null });
    expect(row.lastSentAt).toBeNull();
    expect(await service.change(manager, row.id, true)).toMatchObject({
      delivery: 'sent',
    });
    expect(row.lastSentAt).toBeInstanceOf(Date);
    await expect(service.change(manager, row.id, true)).rejects.toThrow('60 秒');
    await app.close();
  });
  it('checks invitation mail configuration independently of the notification preference', async () => {
    const { app, options, mail } = fixture();
    const check = async () => (await app.inject({ url: '/invitations' })).json<{ mailReady: boolean }>().mailReady;
    expect(await check()).toBe(false);
    mail.configured = true;
    expect(await check()).toBe(false);
    mail.portalConfigured = true;
    const record = {
      config: { provider: 'smtp', smtpHost: 'smtp.example.org', smtpUser: 'test', fromAddress: 'mail@example.org' },
      smtp: false,
      http: false,
      notificationMailEnabled: false,
    };
    const query = { select: () => query, from: () => query, where: () => [record] };
    Object.assign(options.database, { withOrg: (_org: string, fn: (q: typeof query) => unknown) => fn(query) });
    expect(await check()).toBe(false);
    record.smtp = true;
    expect(await check()).toBe(true);
    await app.close();
  });
  it('reports an incomplete login when an unlinked account cannot receive its setup email', async () => {
    const { manager, keycloak, service, token, directory, app, recordAudit } = fixture();
    keycloak.ensureUser.mockResolvedValue({ id: 'new-sub', created: true });
    keycloak.sendSetupPasswordEmail.mockRejectedValue(new Error('mail unavailable'));
    await service.create(manager, { emails: ['new@example.org'] });
    const result = await service.accept({ token: token() });
    expect(directory.updateMemberExternalSubject).toHaveBeenCalledWith(manager.orgId, result.memberId, 'new-sub');
    expect(keycloak.sendSetupPasswordEmail).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ loginReady: false, setupSent: false, setupEmailFailed: true });
    expect(recordAudit).toHaveBeenCalledWith(expect.anything(), 'identity.invitation_provisioning_failed', {
      memberId: result.memberId,
    });
    await app.close();
  });
  it.each([
    ['machine.own', 403],
    ['work.view', 200],
  ] as const)('checks the %s PAT before listing team statistics', async (permission, status) => {
    const { app, directory } = fixture([permission]);
    expect((await app.inject({ url: '/teams' })).statusCode).toBe(status);
    if (status === 403) expect(directory.listTeams).not.toHaveBeenCalled();
    await app.close();
  });
  it('previews without locking and never provisions a directory invite before accepting or binds foreign contacts', async () => {
    const { service, manager, token, keycloak, candidate, store, directory, app } = fixture();
    keycloak.ensureUser.mockResolvedValue({ id: 'new', created: true });
    await service.create(manager, { source: 'directory', directoryEntries: [candidate] });
    expect(keycloak.ensureUser).not.toHaveBeenCalled();
    expect((await service.preview(token())).status).toBe('pending');
    expect(invitationTransaction).not.toHaveBeenCalled();
    expect(store.find).not.toHaveBeenCalled();
    await service.accept({ token: token() });
    expect(directory.createMember).toHaveBeenCalledBefore(keycloak.ensureUser);
    expect(keycloak.linkFederatedIdentity).not.toHaveBeenCalled();
    expect(directory.upsertExternalAccountLink).toHaveBeenCalled();
    await app.close();
  });
  it('allocates distinct memberships for separate SSO users on the same reusable link', async () => {
    const { service, manager, store, app } = fixture();
    const { items } = await service.create(manager, { source: 'link', teamIds: ['one'], maxUses: 2 });
    const item = items[0]!;
    if (!('acceptUrl' in item) || !item.acceptUrl) throw Error('Missing invite URL');
    const token = item.acceptUrl.split('token=')[1]!;
    const ids = new Set();
    for (const name of ['Ada', 'Bob']) {
      const result = await service.accept(
        { token },
        {
          id: newId('mem'),
          orgId: newId('org'),
          source: 'idp',
          name,
          email: name.toLowerCase() + '@example.org',
          externalSubject: name,
          deactivatedAt: null,
          createdAt: '',
          updatedAt: '',
          createdBy: manager.actorId,
          version: 1,
        },
      );
      ids.add(result.memberId);
    }
    expect(ids.size).toBe(2);
    expect(store.update).toHaveBeenCalledTimes(2);
    await app.close();
  });
  it('reuses a global subject without resetting its password', async () => {
    const { service, manager, token, keycloak, app } = fixture();
    await service.create(manager, { emails: ['new@example.org'] });
    expect(await service.accept({ token: token() })).toMatchObject({ setupSent: false });
    expect(keycloak.sendSetupPasswordEmail).not.toHaveBeenCalled();
    await app.close();
  });
  it('serializes revocation and offboarding of the last active organization administrator', async () => {
    const { app, manager, roles, directory } = fixture();
    for (const url of ['/roles/admin/revoke', '/members/' + manager.actorId + '/deactivate']) {
      const response = await app.inject({ method: 'POST', url, payload: {} });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: 'identity.last_org_admin' });
    }
    expect(roles.revokeRoleAssignment).not.toHaveBeenCalled();
    expect(directory.deactivateMember).not.toHaveBeenCalled();
    await app.close();
  });
  it('checks role scope and rejects inactive grantees', async () => {
    const { app, manager, directory } = fixture();
    const assign = (roleCode: string, scopeType: string) =>
      app.inject({
        method: 'POST',
        url: '/roles/assign',
        payload: {
          memberId: manager.actorId,
          roleCode,
          scopeType,
          scopeRefId: scopeType === 'team' ? 'one' : manager.orgId,
        },
      });
    expect((await assign('org_admin', 'team')).statusCode).toBe(422);
    expect((await assign('team_lead', 'organization')).statusCode).toBe(422);
    for (const scope of ['project', 'personal']) expect((await assign('member', scope)).statusCode).toBe(422);
    expect((await assign('machine_owner', 'team')).statusCode).toBe(422);
    directory.getMemberById.mockResolvedValue({ deactivatedAt: null });
    directory.listTeamsForMember.mockResolvedValue([]);
    expect((await assign('member', 'team')).statusCode).toBe(422);
    directory.getMemberById.mockResolvedValue({ deactivatedAt: 'yesterday' });
    expect((await assign('member', 'team')).statusCode).toBe(409);
    await app.close();
  });
  it('requires leads to have a selected team and filters privileged and mixed-team invites', async () => {
    const { app, manager, roles, service, directory } = fixture();
    directory.listTeamsForMember.mockResolvedValue([...manager.teams, 'other'].map((id) => ({ id })));
    roles.listActiveRoleAssignments.mockResolvedValue(
      manager.teams.map((scopeRefId) => ({ roleCode: 'team_lead', scopeType: 'team', scopeRefId })),
    );
    for (const [roleCode, teamIds] of [
      ['member', ['one', 'two']],
      ['viewer', ['one', 'other']],
      ['security_admin', ['one']],
    ] as const)
      await service.create(manager, { roleCode, teamIds, emails: ['target@example.org'] });
    for (const url of ['/members', '/invitations', '/teams']) {
      expect((await app.inject({ url })).statusCode).toBe(403);
      expect((await app.inject({ url, headers: { 'x-fasrun-team-id': 'other' } })).statusCode).toBe(403);
      const response = await app.inject({ url, headers: { 'x-fasrun-team-id': 'one' } });
      expect(response.statusCode).toBe(200);
      if (url === '/invitations') {
        const rows = response.json<{ items: { teamIds: string[]; teamCount: number; canManage: boolean }[] }>().items;
        expect(rows).toHaveLength(2);
        expect(rows).toContainEqual(expect.objectContaining({ teamIds: ['one'], teamCount: 2, canManage: false }));
      } else expect(response.json<{ items: unknown[] }>().items).toHaveLength(1);
    }

    await app.close();
  });
});

describe('Platform personnel', () => {
  it.each(['platform_admin', 'platform_auditor', 'operator'] as const)(
    'binds a single-use %s invitation without pre-granting access',
    async (roleCode) => {
      const { manager, directory, roles, service, recordAudit, rows, app } = fixture();
      const orgId = PLATFORM_ORG_ID;
      const person = { id: newId('mem'), name: '林夏', email: 'lin@example.org', orgId };
      directory.findMemberByEmail.mockResolvedValue(person);
      directory.getMemberById.mockResolvedValue(person);
      const input = { name: person.name, email: person.email, roleCode };
      const grant = {
        memberId: person.id,
        roleCode: 'platform_admin',
        scopeType: 'platform',
        scopeRefId: orgId,
        revokedAt: null,
      };
      roles.listActiveRoleAssignments.mockResolvedValue([grant]);
      if (roleCode === 'platform_auditor') {
        await expect(service.invitePlatformMember({ ...manager, orgId }, input)).rejects.toThrow(
          '平台管理员与平台审计员互斥',
        );
        expect(rows).toHaveLength(0);
      }
      if (roleCode !== 'operator') roles.listActiveRoleAssignments.mockResolvedValue([]);
      const invitation = await service.invitePlatformMember({ ...manager, orgId }, input);
      expect(invitation.acceptUrl).toContain('/invite/accept?token=');
      expect(rows[0]).toMatchObject({ acceptedMemberId: person.id, roleCode, maxUses: 1, orgId });
      expect(roles.insertRoleAssignment).not.toHaveBeenCalled();
      expect(recordAudit).toHaveBeenCalledWith(
        expect.objectContaining({ orgId }),
        'identity.platform_member_invited',
        expect.objectContaining({ roleCode }),
      );
      await app.close();
    },
  );
  it('does not count suspended platform admins toward the last administrator guard', async () => {
    const { directory, roles, store, app } = fixture();
    directory.listMembers.mockResolvedValue([{ id: 'only' }, { id: 'inactive', suspended: true }]);
    roles.listAllActiveRoleAssignments.mockResolvedValue(
      ['only', 'inactive'].map((memberId) => ({
        memberId,
        roleCode: 'platform_admin',
        scopeType: 'platform',
        scopeRefId: PLATFORM_ORG_ID,
      })),
    );
    const adapter = store as unknown as InvitationStore;
    await expect(guardLastAdmin(adapter.directory, adapter.roles, PLATFORM_ORG_ID, 'only')).rejects.toThrow(
      '至少保留一名活跃平台管理员',
    );
    await app.close();
  });
});
