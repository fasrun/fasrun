// PostgreSQL RLS integration tests for identity directory & external account links (SF-5 T003, D-3, R-identity-002).
// TC-IDENTITY-004 — R-identity-002.S1: cross-org data isolated via ENABLE+FORCE RLS using fasrun_app + withOrg.
// TC-IDENTITY-005 — R-identity-002.S2: member deactivation preserves history while rejecting new access/resolution.
// TC-IDENTITY-006 — R-identity-002.S3: exact external account resolution; never guesses by username or email.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { sql } from 'drizzle-orm';
import { member, teamMemberDepartment } from './schema/index.js';
import { newId } from '@fasrun/contracts-core';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import Fastify from 'fastify';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { createKeycloakAdminClient } from './keycloak-admin.js';
import { createInvitationService } from '../application/invitation-service.js';
import { registerIdentityAdminRoutes } from '../application/identity-admin-routes.js';
import { createServiceAccountService } from '../application/service-account-service.js';
import { membershipRoutes } from '../application/membership-routes.js';
import { createRbacRepository } from './rbac-repository.js';
import { ZodError } from 'zod';
import { afterEach, describe, expect, inject, it, vi } from 'vitest';
import { teamDepartments } from './team-department-repository.js';
import { createDirectoryService } from '../application/directory-service.js';
import { createIdentityDirectoryRepository } from './directory-repository.js';

import { createDirectorySyncService } from '../application/directory-sync-service.js';
import { createServiceAccountRepository } from './service-account-repository.js';
import { createMemberOffboardingService } from '../application/member-offboarding-service.js';
import { createPersonalSettingsRepository } from './personal-and-platform-repository.js';
import { writeUser } from '../application/scim-users.js';
import type { ScimContext } from '../application/scim-routes.js';
import { createScopeService } from '../application/scope-service.js';
import { createAuthzService } from '../application/rbac-evaluator.js';
import { createPersonalSettingsService } from '../application/personal-settings-service.js';
import { revokedSession, teamDepartment } from './schema/index.js';
const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupDirectory() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);

  const database = createDatabaseService(appPool, 'identity');
  const audit = createPostgresAuditService(appPool);
  const repository = createIdentityDirectoryRepository(database);
  const directory = createDirectoryService({ repository, audit });
  return { directory, repository, audit, database };
}

describe('identity directory & external account links on PostgreSQL RLS (R-identity-002)', () => {
  it('enables Keycloak only after SCIM reactivation commits successfully', async () => {
    const { database: db, repository } = await setupDirectory();
    const orgId = newId('org'),
      actorId = newId('mem');
    const member = await repository.createMember({
      orgId,
      name: 'First',
      email: 'first@scim.test',
      externalSubject: 'sub1',
      createdBy: actorId,
    });
    await repository.createMember({ orgId, name: 'Second', email: 'second@scim.test', createdBy: actorId });
    await repository.deactivateMember(orgId, member.id);
    const enableUser = vi.fn(async () => {
      expect((await repository.getMemberById(orgId, member.id))?.deactivatedAt).toBeNull();
    });
    const ctx: ScimContext = {
      orgId,
      actorId,
      db,
      requestId: newId('req'),
      audit: vi.fn(),
      options: { membership: { keycloak: { enableUser } } } as unknown as ScimContext['options'],
    };
    const activate = (value: string) =>
      writeUser(
        ctx,
        'PATCH',
        {
          Operations: [
            { op: 'replace', path: 'active', value: 'true' },
            { op: 'replace', path: 'userName', value },
          ],
        },
        member.id,
      );
    await expect(activate('second@scim.test')).rejects.toMatchObject({ status: 409 });
    expect(enableUser).not.toHaveBeenCalled();
    expect((await repository.getMemberById(orgId, member.id))?.deactivatedAt).not.toBeNull();
    await activate('third@scim.test');
    expect(enableUser).toHaveBeenCalledWith('sub1', orgId);
  });

  it('TC-IDENTITY-004 isolates teams, members, multi-team memberships and external links across organizations via fasrun_app RLS', async () => {
    const { directory } = await setupDirectory();
    const orgA = newId('org');
    const orgB = newId('org');

    const teamA1 = await directory.createTeam({ orgId: orgA, name: 'Core', slug: 'core', actorId: 'admin_1' });
    const teamA2 = await directory.createTeam({ orgId: orgA, name: 'Platform', slug: 'platform', actorId: 'admin_1' });
    const teamB1 = await directory.createTeam({ orgId: orgB, name: 'Core', slug: 'core', actorId: 'admin_2' });

    const alice = await directory.createMember({
      orgId: orgA,
      name: 'Alice',
      email: 'alice@org-a.example',
      externalSubject: 'sub-alice',
      actorId: 'admin_1',
    });
    const bob = await directory.createMember({
      orgId: orgB,
      name: 'Bob',
      email: 'bob@org-b.example',
      externalSubject: 'sub-bob',
      actorId: 'admin_2',
    });

    // Multi-team membership for Alice
    await directory.addMemberToTeam({ orgId: orgA, teamId: teamA1.id, memberId: alice.id, actorId: 'admin_1' });
    await directory.addMemberToTeam({ orgId: orgA, teamId: teamA2.id, memberId: alice.id, actorId: 'admin_1' });

    const aliceTeams = await directory.listMemberTeams(orgA, alice.id);
    expect(aliceTeams.map((t) => t.slug).sort()).toEqual(['core', 'platform']);

    // Cross-org isolation: Org A only sees Org A teams/members, Org B only sees Org B.
    expect((await directory.listTeams(orgA)).map((t) => t.id).sort()).toEqual([teamA1.id, teamA2.id].sort());
    expect((await directory.listTeams(orgB)).map((t) => t.id)).toEqual([teamB1.id]);
    expect(await directory.getMember(orgA, bob.id)).toBeUndefined();
    expect(await directory.getMember(orgB, alice.id)).toBeUndefined();
  });

  it('TC-IDENTITY-005 deactivates a member without physical deletion, preserving history while rejecting new external attribution', async () => {
    const { directory } = await setupDirectory();
    const orgId = newId('org');

    const carol = await directory.createMember({
      orgId,
      name: 'Carol',
      email: 'carol@example.com',
      actorId: 'admin_1',
    });
    await directory.linkExternalAccount({
      orgId,
      memberId: carol.id,
      provider: 'github',
      externalUserId: 'gh_1001',
      externalUsername: 'carol-gh',
      actorId: 'admin_1',
      requestId: 'req-link',
    });

    // Active before deactivation
    const before = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_1001',
      requestId: 'req-res-1',
    });
    expect(before.resolved).toBe(true);

    // Deactivate member (soft deactivation, row remains queryable for historical audit/records)
    const deactivated = await directory.deactivateMember({
      orgId,
      memberId: carol.id,
      actorId: 'admin_1',
      requestId: 'req-deact',
    });
    expect(deactivated.deactivatedAt).not.toBeNull();

    const historical = await directory.getMember(orgId, carol.id);
    expect(historical?.id).toBe(carol.id);
    expect(historical?.deactivatedAt).not.toBeNull();

    // External resolution rejects deactivated member
    const after = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_1001',
      requestId: 'req-res-2',
    });
    expect(after).toMatchObject({ resolved: false, reason: 'member_deactivated', memberId: carol.id });
  });

  it('TC-IDENTITY-006 resolves external accounts strictly by (orgId, provider, externalUserId) and never guesses by username or email', async () => {
    const { directory, repository } = await setupDirectory();
    const orgId = newId('org');

    const dave = await directory.createMember({
      orgId,
      name: 'dave',
      email: 'dave@example.com',
      actorId: 'admin_1',
    });

    // Unlinked GitHub user with matching username "dave" must NOT be auto-attributed to dave!
    const unlinked = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_9999',
      externalUsername: 'dave',
      requestId: 'req-unlinked',
    });
    expect(unlinked.resolved).toBe(false);
    if (!unlinked.resolved) {
      expect(unlinked.reason).toBe('pending_confirmation');
      expect(unlinked.link.status).toBe('pending_confirmation');
      expect(unlinked.link.memberId).toBeNull();
    }

    // Confirm pending_confirmation record persisted
    const stored = await repository.findExternalAccountLink(orgId, 'github', 'gh_9999');
    expect(stored?.status).toBe('pending_confirmation');

    // After explicit linking, exact resolution succeeds
    await directory.linkExternalAccount({
      orgId,
      memberId: dave.id,
      provider: 'github',
      externalUserId: 'gh_9999',
      externalUsername: 'dave',
      actorId: 'admin_1',
      requestId: 'req-confirm-link',
    });
    const linked = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_9999',
      requestId: 'req-linked',
    });
    expect(linked.resolved).toBe(true);
    if (linked.resolved) {
      expect(linked.member.id).toBe(dave.id);
    }
  });
});

it('isolates departments by organization and team, rejects stale batches and clears placement on rejoin', async () => {
  const { database, directory, repository } = await setupDirectory();
  const orgId = newId('org'),
    other = newId('org'),
    actorId = 'admin';
  const makeTeam = (orgId: string, slug: string) => directory.createTeam({ orgId, name: slug, slug, actorId });
  const a = await makeTeam(orgId, 'a'),
    b = await makeTeam(orgId, 'b'),
    c = await makeTeam(other, 'a');
  const alice = await directory.createMember({
    orgId,
    name: 'Alice',
    email: 'a@test.example',
    externalSubject: 'alice',
    actorId,
  });
  const join = (teamId: string) => directory.addMemberToTeam({ orgId, teamId, memberId: alice.id, actorId });
  await join(a.id);
  await join(b.id);
  const first = teamDepartments(database, orgId, a.id),
    second = teamDepartments(database, orgId, b.id),
    third = teamDepartments(database, other, c.id);
  const dep = await first.create('研发', actorId),
    another = await second.create('研发', actorId);
  const foreign = await third.create('研发', actorId);
  const product = await first.create('产品', actorId, { leadMemberId: alice.id });
  const client = await first.create('客户端', actorId, { parentId: dep.id });
  const twin = await first.create('客户端', actorId, { parentId: product.id });
  await expect(first.create('客户端', actorId, { parentId: product.id })).rejects.toThrow();
  await expect(first.update(dep.id, { parentId: client.id }, actorId)).rejects.toThrow();
  await expect(first.update(dep.id, { parentId: foreign.id }, actorId)).rejects.toThrow();
  await expect(first.archive(dep.id)).rejects.toThrow();
  let parent = client.id;
  for (let depth = 3; depth <= 6; depth++)
    parent = (await first.create('层' + depth, actorId, { parentId: parent })).id;
  await expect(first.create('第七层', actorId, { parentId: parent })).rejects.toThrow();
  await first.assign(dep.id, [alice.id], actorId, [dep.id, twin.id, twin.id]);
  expect((await first.read()).members[0]).toMatchObject({
    primaryDepartmentId: dep.id,
    secondaryDepartmentIds: [twin.id],
  });
  const siblingIndex = await database.withOrg(orgId, (tx) =>
    tx.execute(
      sql`SELECT indnullsnotdistinct AS enabled FROM pg_index WHERE indexrelid='identity.uq_active_department_sibling'::regclass`,
    ),
  );
  expect(siblingIndex.rows[0]).toMatchObject({ enabled: true });
  expect(await database.withOrg(other, (tx) => tx.select().from(teamMemberDepartment))).toHaveLength(0);
  await expect(
    database.withOrg(orgId, (tx) =>
      tx.insert(teamMemberDepartment).values({
        id: newId('tmd'),
        orgId,
        teamId: a.id,
        memberId: alice.id,
        departmentId: client.id,
        isPrimary: true,
        createdBy: actorId,
      }),
    ),
  ).rejects.toMatchObject({ cause: { code: '23505' } });
  await first.assign(null, [alice.id], actorId);
  expect((await first.read()).members[0]).toMatchObject({ departmentId: null, secondaryDepartmentIds: [] });
  expect((await first.read()).departments.find((d) => d.id === product.id)?.leadMemberId).toBeNull();
  await first.archive(twin.id);
  expect((await first.read()).members[0]?.secondaryDepartmentIds).toEqual([]);
  await first.assign(null, [alice.id], actorId, []);
  await expect(first.create('研发', actorId)).rejects.toThrow('同名');
  await expect(teamDepartments(database, other, a.id).read()).rejects.toThrow();
  const row = (await first.read()).members[0]!,
    otherRow = (await second.read()).members[0]!;
  await expect(first.assign(another.id, [row])).rejects.toThrow();
  await expect(first.assign(dep.id, [row, otherRow])).rejects.toThrow();
  expect((await first.read()).members[0]!.departmentId).toBeNull();
  await first.assign(dep.id, [row]);
  await second.assign(another.id, [otherRow]);
  await expect(first.assign(null, [row])).rejects.toThrow();
  const fresh = (await first.read()).members[0]!;
  expect(fresh.departmentId).toBe(dep.id);
  await first.assign(null, [fresh]);
  expect((await first.read()).members[0]!.departmentId).toBeNull();
  await first.assign(dep.id, (await first.read()).members);
  await second.update(another.id, { leadMemberId: alice.id }, actorId);
  await repository.updateTeam(orgId, b.id, { leadMemberId: alice.id });
  await repository.removeMemberFromTeam(orgId, a.id, alice.id);
  expect((await first.read()).departments.find((d) => d.id === product.id)?.leadMemberId).toBeNull();
  await first.update(product.id, { name: '产品设计' }, actorId);
  expect((await second.read()).departments[0]?.leadMemberId).toBe(alice.id);
  await join(a.id);
  expect((await first.read()).members[0]!.departmentId).toBeNull();
  await expect(first.assign(dep.id, [row])).rejects.toThrow();
  expect((await second.read()).members[0]!.departmentId).toBe(another.id);
  expect((await third.read()).members).toHaveLength(0);
  await repository.deactivateMember(orgId, alice.id);
  expect((await second.read()).departments[0]?.leadMemberId).toBeNull();
  expect((await repository.listTeams(orgId)).find((t) => t.id === b.id)?.leadMemberId).toBeNull();
});

it('requires the selected team and current manager rights for reading and moving members', async () => {
  const { database, audit, directory, repository } = await setupDirectory();
  const orgId = newId('org'),
    actorId = 'admin';
  const a = await directory.createTeam({ orgId, name: 'Team A', slug: 'team-a', actorId });
  const b = await directory.createTeam({ orgId, name: 'Team B', slug: 'team-b', actorId });
  const alice = await directory.createMember({
    orgId,
    name: 'Alice',
    email: 'alice@test.example',
    externalSubject: 'alice',
    actorId,
  });
  for (const teamId of [a.id, b.id]) await directory.addMemberToTeam({ orgId, teamId, memberId: alice.id, actorId });
  const roles = createRbacRepository(database);
  const grant = (roleCode: 'team_lead' | 'org_admin' | 'viewer', scopeRefId: string) =>
    roles.insertRoleAssignment({
      orgId,
      memberId: alice.id,
      roleCode,
      scopeRefId,
      scopeType: scopeRefId === orgId ? 'organization' : 'team',
      createdBy: actorId,
    });
  const app = Fastify();
  const sendPasswordResetEmail = vi.fn().mockResolvedValue(undefined);
  const syncProfile = vi.fn().mockRejectedValue(new Error('temporarily offline'));
  const revoked: string[] = [];
  let teamId: string | null = a.id;
  let credentialKind = 'oidc';
  app.addHook('preHandler', (req, _reply, done) => {
    Object.assign(req, {
      fasrunPrincipal: { kind: 'member', orgId, memberId: alice.id, credentialKind, scopes: ['openid', 'profile'] },
      fasrunScope: { teamId },
    });
    done();
  });
  membershipRoutes(
    app,
    '/identity',
    { directoryRepository: repository } as Parameters<typeof membershipRoutes>[2],
    {
      database,
      audit,
      keycloak: { syncProfile, sendPasswordResetEmail } as unknown as ReturnType<typeof createKeycloakAdminClient>,
      revokeGithub: (_, id) => {
        revoked.push(id);
        return Promise.resolve();
      },
      sealSmsSecret: () => ({ ciphertext: 'test-envelope' }),
      session: () => Promise.resolve(undefined),
      stats: () => Promise.resolve(() => ({ repoCount: 0, nodeCount: 0 })),
      subject: () => Promise.resolve(undefined),
      send: async () => {},
      candidates: () => Promise.resolve([]),
    },
    (reply, e) =>
      reply
        .code(
          e instanceof ZodError
            ? 422
            : e instanceof FasrunError && e.code === ErrorCodes.CONFLICT
              ? 409
              : e instanceof FasrunError && e.code === ErrorCodes.FORBIDDEN
                ? 403
                : 500,
        )
        .send({ message: String(e) }),
  );
  const call = (id: string, path = 'directory', payload?: object) =>
    app.inject({
      url: '/identity/teams/' + id + '/' + path,
      method: payload ? 'POST' : 'GET',
      ...(payload && { payload }),
    });
  try {
    expect((await call(a.id)).statusCode).toBe(403);
    await grant('team_lead', a.id);
    credentialKind = 'pat';
    expect((await call(a.id)).statusCode).toBe(403);
    credentialKind = 'oidc';
    await grant('viewer', b.id);
    expect((await call(b.id, 'departments', { name: 'Wrong' })).statusCode).toBe(403);
    expect((await call(b.id, 'user-groups')).statusCode).toBe(403);
    expect((await call(b.id, 'user-groups', { name: '禁止' })).statusCode).toBe(403);
    const group = await call(a.id, 'user-groups', { name: '外包' });
    expect(group.statusCode, group.body).toBe(200);
    const groupId = group.json<{ id: string }>().id;
    const changeGroup = (payload: object) =>
      app.inject({ url: '/identity/teams/' + a.id + '/user-groups/' + groupId, method: 'PATCH', payload });
    expect((await call(a.id, 'user-groups', { name: '外包' })).statusCode).toBe(409);
    expect((await changeGroup({ add: [alice.id, newId('mem')] })).statusCode).toBe(409);
    expect((await call(a.id, 'user-groups')).json()).toMatchObject({ items: [{ memberIds: [] }] });
    expect((await call(a.id)).json()).toMatchObject({ userGroups: [{ id: groupId, name: '外包', memberIds: [] }] });
    expect((await changeGroup({ add: [alice.id, alice.id] })).statusCode).toBe(200);
    expect((await call(a.id)).json()).toMatchObject({
      userGroups: [{ id: groupId, name: '外包', memberIds: [alice.id] }],
    });
    expect((await changeGroup({ name: '协作组' })).statusCode).toBe(200);
    expect((await call(a.id, 'user-groups')).json()).toMatchObject({
      items: [{ name: '协作组', memberIds: [alice.id] }],
    });
    expect((await changeGroup({ remove: alice.id })).statusCode).toBe(200);
    for (const code of ['org_admin', 'machine_owner', 'platform_admin'])
      expect((await changeGroup({ roles: [code] })).statusCode).toBe(422);
    expect((await changeGroup({ roles: ['team_lead'] })).statusCode).toBe(403);
    await repository.createOrganization({ id: orgId, name: '组织', slug: 'org', createdBy: actorId });
    const reviewer = await directory.createMember({
      orgId,
      name: 'Group reviewer',
      email: 'reviewer@group.example',
      externalSubject: 'group-reviewer',
      actorId,
    });
    const reviewerId = reviewer.id;
    await directory.addMemberToTeam({ orgId, teamId: a.id, memberId: reviewerId, actorId });
    expect((await changeGroup({ roles: ['merge_approver'] })).statusCode).toBe(200);
    expect(
      (await call(a.id))
        .json<{ members: { id: string; groupNames: string[] }[] }>()
        .members.find((p) => p.id === reviewerId)?.groupNames,
    ).toEqual([]);
    const attached = await changeGroup({ add: [reviewerId] });
    expect(attached.statusCode, attached.body).toBe(200);
    expect(
      (await call(a.id))
        .json<{ members: { id: string; groupNames: string[] }[] }>()
        .members.find((p) => p.id === reviewerId)?.groupNames,
    ).toEqual(['协作组']);
    const evaluator = createAuthzService({ repository: roles, audit });
    const req = {
      orgId,
      principalId: reviewerId,
      permission: 'pr.merge',
      requestId: newId('req'),
      scope: { teamId: a.id },
    };
    expect(await roles.listActiveRoleAssignments(orgId, reviewerId)).toMatchObject([
      { source: 'group', groupId, groupName: '协作组', roleCode: 'merge_approver' },
    ]);
    expect(
      (await roles.listAllActiveRoleAssignments(orgId)).some((a) => a.memberId === reviewerId && a.groupId === groupId),
    ).toBe(true);
    const scope = await createScopeService({
      directoryRepository: repository,
      rbacRepository: roles,
      audit,
    }).listAccessibleScopes({ currentOrgId: orgId, principalId: reviewerId });
    expect(scope.workbenchScopes[0]?.teams[0]?.roles).toContain('merge_approver');
    expect((await evaluator.check(req)).allowed).toBe(true);
    expect((await evaluator.check({ ...req, resource: { triggerMemberId: reviewerId } })).allowed).toBe(false);
    expect((await evaluator.getEffectivePermissions({ ...req, scopeType: 'team', scopeRefId: a.id })).roles).toContain(
      'merge_approver',
    );
    expect((await changeGroup({ remove: reviewerId })).statusCode).toBe(200);
    expect((await evaluator.check(req)).allowed).toBe(false);
    expect(revoked).toEqual([reviewerId]);
    await changeGroup({ add: [reviewerId] });
    const direct = await roles.insertRoleAssignment({
      orgId,
      memberId: reviewerId,
      roleCode: 'merge_approver',
      scopeType: 'team',
      scopeRefId: a.id,
      createdBy: actorId,
    });
    await changeGroup({ roles: [] });
    expect(revoked).toHaveLength(1);
    await roles.revokeRoleAssignment(orgId, direct.id);
    await changeGroup({ roles: ['merge_approver'] });
    expect((await call(a.id, 'user-groups')).json()).toMatchObject({
      items: [{ memberIds: [reviewerId], roleCodes: ['merge_approver'] }],
    });
    expect(
      (await app.inject({ url: '/identity/teams/' + a.id + '/user-groups/' + groupId, method: 'DELETE' })).statusCode,
    ).toBe(200);
    expect((await call(a.id, 'user-groups')).json()).toMatchObject({ items: [] });
    expect(revoked).toHaveLength(2);
    expect((await evaluator.check(req)).allowed).toBe(false);
    await repository.removeMemberFromTeam(orgId, a.id, reviewerId);
    await repository.deactivateMember(orgId, reviewerId);
    const saveTeam = (id: string, payload: object) =>
      app.inject({ url: '/identity/teams/' + id, method: 'PATCH', payload });
    const logoPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sZ9sAAAAASUVORK5CYII=';
    expect((await call(b.id, 'info')).statusCode).toBe(403);
    expect((await saveTeam(b.id, { logoPng })).statusCode).toBe(403);
    expect((await saveTeam(a.id, { logoPng: 'PHN2Zz4=' })).statusCode).toBe(422);
    expect((await saveTeam(a.id, { slug: 'new_slug' })).statusCode).toBe(403);
    for (const name of ['   ', '研发\u0000组', '研发\n', '组'.repeat(65)])
      expect((await saveTeam(a.id, { name })).statusCode).toBe(422);
    const legacyName = '旧'.repeat(70);
    await repository.updateTeam(orgId, a.id, { name: legacyName });
    expect((await saveTeam(a.id, { logoPng })).statusCode).toBe(200);
    expect((await call(a.id, 'info')).json()).toMatchObject({ name: legacyName, logoPng });
    const initial = (await call(a.id, 'info')).json<{
      version: number;
      createdAt: string;
      stats: { memberCount: number; departmentCount: number };
    }>();
    expect(initial.version).toBeGreaterThan(0);
    expect(initial.createdAt).toBeTruthy();
    expect(initial.stats.memberCount).toBeGreaterThan(0);
    expect(initial.stats.departmentCount).toBeGreaterThanOrEqual(0);
    expect(initial).toMatchObject({
      id: a.id,
      slug: a.slug,
      syncSource: a.syncSource,
      stats: { repoCount: 0, nodeCount: 0 },
    });
    expect(initial).toHaveProperty('lead');
    const updatedTeam = await saveTeam(a.id, { name: '研发一组', logoPng, expectedVersion: initial.version });
    expect(updatedTeam.statusCode, updatedTeam.body).toBe(200);
    expect(updatedTeam.json<{ team: { version: number } }>().team.version).toBe(initial.version + 1);
    const stale = await saveTeam(a.id, { name: 'stale', expectedVersion: initial.version });
    expect(stale.statusCode, stale.body).toBe(409);
    expect((await call(a.id, 'info')).json()).toMatchObject({
      name: '研发一组',
      logoPng,
      version: initial.version + 1,
    });
    expect((await call(a.id)).body).not.toContain(logoPng);
    expect(JSON.stringify(await audit.list!(orgId))).not.toContain(logoPng);
    expect((await saveTeam(a.id, { logoPng: null })).statusCode).toBe(200);
    expect((await call(a.id, 'info')).json()).toMatchObject({ name: '研发一组', logoPng: null });
    const longName = '部'.repeat(255);
    expect((await call(a.id, 'departments', { name: longName + '门' })).statusCode).toBe(422);
    const created = await call(a.id, 'departments', { name: '开发' });
    expect(created.statusCode, created.body).toBe(200);
    const response = await call(a.id);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.body).not.toContain(b.id);
    expect(response.json()).toMatchObject({
      teamId: a.id,
      canAdmin: false,
      departments: [{ name: '开发' }],
      members: [{ name: 'Alice', roles: [{ roleCode: 'team_lead' }] }],
    });
    const { membershipId, version } = response.json<{ members: { membershipId: string; version: number }[] }>()
      .members[0]!;
    const rename = (team: string, name: string, patch: object = {}) =>
      app.inject({
        url: '/identity/teams/' + team + '/members/' + alice.id + '/name',
        method: 'PATCH',
        payload: { name, membershipId, memberVersion: alice.version, ...patch },
      });
    expect((await rename(a.id, '林夏')).statusCode).toBe(403);
    const assigned = await call(a.id, 'departments/assign', {
      departmentId: created.json<{ id: string }>().id,
      selection: [{ membershipId, version }],
    });
    expect(assigned.json()).toEqual({ count: 1 });
    expect((await call(a.id, 'user-groups')).json()).toMatchObject({
      departments: [{ name: '开发' }],
      people: [expect.objectContaining({ departmentId: created.json<{ id: string }>().id })],
    });
    const second = await call(a.id, 'departments', { name: longName });
    expect(second.statusCode).toBe(200);
    const extraId = second.json<{ id: string }>().id;
    const append = { departmentId: extraId, append: true, selection: [{ membershipId, version: version + 1 }] };
    expect((await call(a.id, 'departments/assign', append)).statusCode).toBe(200);
    expect((await call(a.id, 'departments/assign', append)).statusCode).toBe(409);
    expect((await call(a.id, 'user-groups')).json()).toMatchObject({
      people: [
        expect.objectContaining({
          departmentId: created.json<{ id: string }>().id,
          secondaryDepartmentIds: [extraId],
        }),
      ],
    });
    const bob = await directory.createMember({
      orgId,
      name: 'Bob',
      email: 'bob@test.example',
      externalSubject: 'be206a9d-9d20-410a-9b0f-1cee04ea7d1a',
      source: 'local',
      actorId,
    });
    await directory.addMemberToTeam({ orgId, teamId: a.id, memberId: bob.id, actorId });
    const directoryRow = async (id: string) =>
      (await call(id))
        .json<{ members: { id: string; membershipId: string; version: number }[] }>()
        .members.find((m) => m.id === bob.id)!;
    const link = await directoryRow(a.id);
    const details = {
      membershipId: link.membershipId,
      version: link.version,
      companyName: '测试公司',
      employeeNumber: 'A-01',
      departments: { primary: created.json<{ id: string }>().id, secondary: [] },
    };
    const updateProfile = (payload: object) =>
      app.inject({ method: 'PATCH', url: '/identity/teams/' + a.id + '/members/' + bob.id + '/profile', payload });
    expect(
      (await updateProfile({ ...details, identity: { name: '改名', memberVersion: bob.version } })).statusCode,
    ).toBe(403);
    expect((await updateProfile({ ...details, membershipId })).statusCode).toBe(409);
    expect((await updateProfile(details)).statusCode).toBe(200);
    expect(await directoryRow(a.id)).toMatchObject({
      companyName: '测试公司',
      employeeNumber: 'A-01',
      primaryDepartmentId: details.departments.primary,
      version: link.version + 1,
    });
    expect((await updateProfile(details)).statusCode).toBe(409);
    const reset = (id: string) => call(id, 'members/' + bob.id + '/password-reset', {});
    expect((await reset(a.id)).statusCode).toBe(403);
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    const sync = (roleCodes: string[], scopeRefId = a.id) =>
      app.inject({
        method: 'PUT',
        url: '/identity/members/' + bob.id + '/roles',
        payload: { scopeType: 'team', scopeRefId, roleCodes },
      });
    for (const r of ['org_admin', 'team_lead', 'platform_admin']) expect((await sync([r])).statusCode).toBe(403);
    expect((await sync(['member'], b.id)).statusCode).toBe(403);
    const result = await sync(['member', 'merge_approver', 'member']);
    expect(result.statusCode, result.body).toBe(200);
    expect(result.json<{ roles: unknown[] }>().roles).toHaveLength(2);
    expect((await sync(['viewer'])).json<{ roles: unknown[] }>().roles).toMatchObject([{ roleCode: 'viewer' }]);
    const batch = await app.inject({
      method: 'POST',
      url: '/identity/roles/assign-batch',
      payload: { memberIds: [bob.id, alice.id], scopeType: 'team', scopeRefId: a.id, roleCodes: ['merge_approver'] },
    });
    expect(batch.statusCode).toBe(403);
    expect(await roles.listActiveRoleAssignments(orgId, bob.id)).toHaveLength(1);
    await repository.removeMemberFromTeam(orgId, a.id, bob.id);
    teamId = b.id;
    expect((await call(b.id)).statusCode).toBe(403);
    const updateOrg = (payload: object) => app.inject({ method: 'PATCH', url: '/identity/organization', payload });
    expect((await updateOrg({ name: '禁止' })).statusCode).toBe(403);
    await grant('org_admin', orgId);
    const unassigned = await directory.createMember({
      orgId,
      actorId,
      name: '未入队',
      email: 'solo@test.example',
      externalSubject: 'bb206a9d-9d20-410a-9b0f-1cee04ea7d1c',
    });
    const orgRename = (name: string) =>
      app.inject({
        method: 'PATCH',
        url: '/identity/members/' + unassigned.id + '/name',
        payload: { name, title: '工程师', memberVersion: unassigned.version },
      });
    expect((await orgRename('组织管理员')).statusCode).toBe(422);
    const renamed = await orgRename('远洋');
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(renamed.json()).toMatchObject({
      member: { name: '远洋', id: unassigned.id, title: '工程师', version: unassigned.version + 1 },
    });
    expect(syncProfile).toHaveBeenCalledWith(unassigned.externalSubject, orgId, unassigned.email, '远洋');
    expect((await orgRename('过期')).statusCode).toBe(409);
    expect(syncProfile).toHaveBeenCalledTimes(1);
    for (const slug of ['Bad slug', '-bad', 'a/b', 'a'.repeat(65)])
      expect((await saveTeam(b.id, { slug })).statusCode).toBe(422);
    expect((await saveTeam(b.id, { slug: 'team_b-2' })).statusCode).toBe(200);
    const leadGroup = (await call(b.id, 'user-groups', { name: '团队管理' })).json<{ id: string }>().id;
    const bindLead = (payload: object) =>
      app.inject({ method: 'PATCH', url: '/identity/teams/' + b.id + '/user-groups/' + leadGroup, payload });
    await bindLead({ add: [alice.id] });
    expect((await bindLead({ roles: ['team_lead'] })).statusCode).toBe(200);
    const lead = async () => (await repository.listTeams(orgId)).find((t) => t.id === b.id)?.leadMemberId;
    expect(await lead()).toBe(alice.id);
    await repository.addMemberToTeam({ orgId, teamId: b.id, memberId: bob.id, createdBy: actorId });
    expect(await directoryRow(b.id)).toMatchObject({ employeeNumber: null, companyName: null });
    expect((await reset(a.id)).statusCode).toBe(403);
    expect((await reset(b.id)).statusCode).toBe(200);
    expect((await reset(b.id)).statusCode).toBe(429);
    expect(sendPasswordResetEmail).toHaveBeenCalledExactlyOnceWith(bob.externalSubject, orgId, bob.email);
    const appointed = await roles.insertRoleAssignment({
      orgId,
      memberId: bob.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: b.id,
      createdBy: actorId,
    });
    expect(await lead()).toBe(bob.id);
    expect((await call(b.id, 'info')).json()).toMatchObject({ lead: { id: bob.id, name: bob.name, email: bob.email } });
    const setMask = (maskEmail: boolean) =>
      updateOrg({ memberSecurity: { maskEmail, idleMinutes: null, durationHours: null, searchOnly: false } });
    expect((await setMask(true)).statusCode).toBe(200);
    const masked = (await app.inject({ method: 'GET', url: '/identity/members' })).json<{ items: unknown[] }>().items;
    expect(masked).toContainEqual(expect.objectContaining({ id: alice.id, email: alice.email }));
    expect(masked).toContainEqual(
      expect.objectContaining({
        id: unassigned.id,
        name: '远洋',
        memberVersion: unassigned.version + 1,
        email: '***@test.example',
      }),
    );
    const maskedInfo = (await call(b.id, 'info')).json<unknown>();
    expect(maskedInfo).toMatchObject({
      lead: { email: '***@test.example' },
      leads: [
        { id: alice.id, email: alice.email, primary: false },
        { id: bob.id, email: '***@test.example', primary: true },
      ],
      stats: { memberCount: 2 },
    });
    const suspend = (suspended: boolean) =>
      database.withOrg(orgId, async (tx) => {
        await tx
          .update(member)
          .set({ suspended, deactivatedAt: suspended ? new Date() : null })
          .where(sql`${member.orgId}=${orgId} and ${member.id}=${bob.id}`);
      });
    await suspend(true);
    expect((await call(b.id, 'info')).json()).toMatchObject({
      lead: null,
      leads: [{ id: alice.id, primary: false }],
      stats: { memberCount: 1 },
    });
    const listed = (await app.inject({ url: '/identity/teams' }))
      .json<{ items: { id: string; leadMemberId?: string; memberCount: number }[] }>()
      .items.find((t) => t.id === b.id);
    expect(listed?.memberCount).toBe(1);
    expect(listed?.leadMemberId).toBeUndefined();
    await suspend(false);
    expect((await call(b.id)).json<{ members: unknown[] }>().members).toContainEqual(
      expect.objectContaining({ id: bob.id, email: '***@test.example' }),
    );
    expect((await setMask(false)).statusCode).toBe(200);
    await roles.revokeRoleAssignment(orgId, appointed.id);
    expect(await lead()).toBe(alice.id);
    await bindLead({ roles: [] });
    expect(await lead()).toBeNull();
    await repository.updateTeam(orgId, b.id, { leadMemberId: bob.id });
    expect((await call(b.id, 'info')).json()).toMatchObject({ lead: null, leads: [] });
    await repository.removeMemberFromTeam(orgId, b.id, bob.id);
    const system = await roles.insertRoleAssignment({
      orgId,
      memberId: bob.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      createdBy: 'system:startup',
    });
    const revoke = await app.inject({ method: 'POST', url: '/identity/roles/' + system.id + '/revoke', payload: {} });
    expect(revoke.statusCode, revoke.body).toBe(409);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/identity/members/' + bob.id + '/roles',
          payload: { scopeType: 'organization', scopeRefId: orgId, roleCodes: [] },
        })
      ).statusCode,
    ).toBe(409);
    const preview = await app.inject({ method: 'GET', url: '/identity/members/' + bob.id + '/offboarding-preview' });
    expect(preview.json()).toMatchObject({ canOffboard: false, blockedReason: '系统默认组织管理员不可移除' });
    const directoryResult = await app.inject({ method: 'GET', url: '/identity/members' });
    expect(
      directoryResult.json<{ items: { id: string; roles: unknown[] }[] }>().items.find((m) => m.id === bob.id)?.roles,
    ).toContainEqual(expect.objectContaining({ assignmentId: system.id, systemDefault: true }));
    const manage = (person: string, manager: string | null) =>
      app.inject({
        method: 'PUT',
        url: '/identity/members/manager',
        payload: { memberIds: [person], managerMemberId: manager },
      });
    expect((await manage(bob.id, alice.id)).statusCode).toBe(200);
    expect((await manage(alice.id, bob.id)).statusCode).toBe(403);
    expect((await manage(bob.id, null)).statusCode).toBe(200);
    expect((await updateOrg({ watermark: { name: false, email: false, custom: '', opacity: 6 } })).statusCode).toBe(
      422,
    );
    expect(
      (
        await updateOrg({
          watermark: { name: true, email: false, custom: '内部', opacity: 12 },
          mailSubject: '工作',
          mailSenderName: '测试',
        })
      ).statusCode,
    ).toBe(200);
    expect((await updateOrg({ mailSenderName: 'a\nb' })).statusCode).toBe(422);
    const sms = (payload: object) => app.inject({ method: 'PUT', url: '/identity/organization/sms', payload });
    const channel = { binding: true, notifications: true, endpoint: 'https://example.com/sms' };
    expect((await sms({ ...channel, token: 'test-secret' })).statusCode).toBe(200);
    expect((await sms({ ...channel, endpoint: 'https://example.org/sms' })).statusCode).toBe(403);
    expect((await sms({ binding: false })).statusCode).toBe(200);
    const safe = await app.inject({ method: 'GET', url: '/identity/organization/info' });
    expect(safe.json()).toMatchObject({
      smsTokenConfigured: true,
      smsBindingEnabled: false,
      mailSubject: '工作',
      watermark: { opacity: 12 },
    });
    expect(safe.body).not.toMatch(/test-secret|test-envelope/);
    expect((await updateOrg({ name: '🏠'.repeat(65) })).statusCode).toBe(422);
    expect((await updateOrg({ name: '🏠'.repeat(64) })).statusCode).toBe(200);
    expect((await updateOrg({ smsTemplateId: 'invalid template' })).statusCode).toBe(422);
    expect(
      (await updateOrg({ notificationMailEnabled: false, smsTemplateId: 'SMS_12', smsSignature: '星河' })).statusCode,
    ).toBe(200);
    expect((await repository.getOrganization(orgId))?.notificationMailEnabled).toBe(false);
    expect((await updateOrg({ memberPatDays: 91 })).statusCode).toBe(422);
    expect((await updateOrg({ memberPatDays: 7, watermarkEnabled: true })).statusCode).toBe(200);
    expect((await updateOrg({ timezone: 'bad-zone' })).statusCode).toBe(422);
    expect((await updateOrg({ name: '新组织', timezone: 'Asia/Taipei', logoPng })).statusCode).toBe(200);
    const profile = await app.inject({ method: 'GET', url: '/identity/organization/info' });
    expect(profile.json()).toMatchObject({
      notificationMailEnabled: false,
      smsTemplateId: 'SMS_12',
      smsSignature: '星河',
      memberPatDays: 7,
      watermarkEnabled: true,
      name: '新组织',
      timezone: 'Asia/Taipei',
      logoPng,
    });
    expect((await repository.getOrganization(orgId))?.timezone).toBe('Asia/Taipei');
    expect((await call(a.id)).statusCode).toBe(200);
    expect((await rename(b.id, '林夏')).statusCode).toBe(409);
    teamId = a.id;
    credentialKind = 'pat';
    expect((await rename(a.id, '林夏')).statusCode).toBe(403);
    credentialKind = 'oidc';
    for (const bad of ['  ', '研发负责人', 'A'.repeat(201)]) expect((await rename(a.id, bad)).statusCode).toBe(422);
    expect((await rename(a.id, '林夏', { roleCode: 'org_admin' })).statusCode).toBe(422);
    const saved = await rename(a.id, ' 林夏 ');
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await rename(a.id, '过期更新')).statusCode).toBe(409);
    expect((await call(a.id)).json()).toMatchObject({
      members: [{ name: '林夏', memberVersion: alice.version + 1, email: alice.email }],
    });
    expect((await audit.list!(orgId)).map((row) => row.action)).toContain('identity.member_renamed');
    teamId = b.id;
    expect((await call(a.id)).statusCode).toBe(200);
    expect((await call(b.id)).json()).toMatchObject({
      canAdmin: true,
      departments: [],
      members: [{ name: '林夏', departmentId: null }],
    });
    const assign = {
      memberId: alice.id,
      primaryDepartmentId: created.json<{ id: string }>().id,
      secondaryDepartmentIds: [],
    };
    expect((await call(a.id, 'departments/assign', assign)).statusCode).toBe(200);
    teamId = null;
    expect((await call(b.id)).statusCode).toBe(200);
    expect((await call(a.id, 'departments/assign', assign)).statusCode).toBe(200);
    expect((await call(b.id, 'departments/assign', assign)).statusCode).toBe(409);
  } finally {
    await app.close();
  }
});

it('keeps connector identity, teams and nested departments stable and revokes access across replicas', async () => {
  const { database, repository: directoryRepository, audit } = await setupDirectory();
  const orgId = newId('org'),
    actorId = newId('mem'),
    requestId = newId('req');
  const team = await directoryRepository.createTeam({
    orgId,
    name: 'Core',
    slug: 'core',
    syncSource: 'scim',
    createdBy: actorId,
  });
  const rbacRepository = createRbacRepository(database);
  const authzService = createAuthzService({ repository: rbacRepository, audit });
  const service = () =>
    createPersonalSettingsService({
      repository: createPersonalSettingsRepository(database),
      directoryRepository,
      rbacRepository,
      audit,
      authzService,
    });
  const recorded = vi.spyOn(audit, 'record');
  const offboardingService = createMemberOffboardingService({
    syncOffboardingIdP: () => Promise.reject(new Error('Keycloak 404')),
    database,
    directoryRepository,
    rbacRepository,
    audit,
    revokeSessionsAndCredentials: (i) => service().revokeAllMemberCredentialsForOffboarding(i),
  });
  const sync = createDirectorySyncService({
    database,
    directoryRepository,
    serviceAccountRepository: createServiceAccountRepository(database),
    audit,
    offboardingService,
  });
  const person = await directoryRepository.createMember({
    orgId,
    createdBy: actorId,
    source: 'idp',
    externalSubject: 'kc-1',
    name: 'Old',
    email: 'old@test.example',
  });
  const memberId = person.id;
  const join = (memberId: string) =>
    directoryRepository.addMemberToTeam({ orgId, memberId, teamId: team.id, createdBy: actorId });
  await join(memberId);
  const grant = (memberId: string) =>
    rbacRepository.insertRoleAssignment({
      orgId,
      memberId,
      scopeType: 'team',
      scopeRefId: team.id,
      roleCode: 'team_lead',
      createdBy: actorId,
    });
  const lead = await grant(memberId);
  const other = await directoryRepository.createMember({
    orgId,
    createdBy: actorId,
    source: 'local',
    name: 'Lead',
    email: 'lead@test.example',
  });
  await join(other.id);
  await grant(other.id);
  const owner = async () => (await directoryRepository.listTeams(orgId))[0]?.leadMemberId;
  expect(await owner()).toBe(memberId);
  await rbacRepository.revokeRoleAssignment(orgId, lead.id);
  expect(await owner()).toBe(other.id);
  await grant(memberId);
  const link = await directoryRepository.upsertExternalAccountLink({
    orgId,
    provider: 'feishu',
    externalUserId: 'ou-1',
    status: 'linked',
    memberId,
    createdBy: actorId,
  });
  await expect(
    sync.confirmExternalLink({ orgId, actorId, requestId, linkId: link.id, memberId: other.id }),
  ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
  const departments = teamDepartments(database, orgId, team.id);
  const manual = await departments.create('研发', actorId);
  const run = (active: boolean) =>
    sync.syncDirectory({
      orgId,
      actorId,
      requestId,
      payload: {
        provider: 'feishu',
        deactivateMissing: false,
        unmatchedExternalLinks: [],
        members: [
          {
            name: 'Malformed',
            email: 'invalid',
            externalSubject: 'bad',
          },
          {
            name: 'Conflict',
            email: other.email,
            active: true,
            externalSubject: 'kc-1',
            externalLinks: [],
          },
          {
            name: 'New',
            email: 'new@test.example',
            active,
            externalSubject: 'ou-1',
            externalLinks: [{ provider: 'feishu', externalUserId: 'ou-1', ambiguous: false }],
            departmentPath: [
              { id: 'root', name: '研发' },
              { id: 'leaf', name: '平台' },
            ],
          },
        ],
      },
    });
  expect((await run(true)).addedMembers).toHaveLength(0);
  expect(await directoryRepository.getMemberById(orgId, memberId)).toMatchObject({
    externalSubject: 'kc-1',
    name: 'New',
    email: 'new@test.example',
  });
  const tree = await database.withOrg(orgId, (tx) => tx.select().from(teamDepartment));
  expect(tree).toHaveLength(2);
  expect(tree.find((d) => d.id === manual.id)).toMatchObject({ externalDeptId: 'root', syncSource: 'feishu' });

  const child = tree.find((row) => row.externalDeptId === 'leaf')!;
  expect(child).toMatchObject({
    parentId: tree.find((row) => row.externalDeptId === 'root')?.id,
    syncSource: 'feishu',
  });
  expect(
    (await teamDepartments(database, orgId, team.id).read()).members.find((v) => v.id === memberId)?.departmentId,
  ).toBe(child.id);
  const deep = Array.from({ length: 9 }, (_, i) => ({ id: 'depth-' + i, name: '层' + i }));
  await departments.syncFeishu(deep, memberId, actorId);
  await departments.syncFeishu(deep, memberId, actorId);
  const nested = (await departments.read()).departments.filter((d) => d.name.startsWith('层'));
  expect(nested).toHaveLength(6);
  const sixth = nested.find((d) => d.name === '层5')!;
  await expect(departments.create('第七层', actorId, { parentId: sixth.id })).rejects.toThrow('六级');
  await service().logoutSession({ orgId, memberId, requestId, sessionToken: 'logout' });
  expect(await service().isSessionRevoked(orgId, memberId, 'logout')).toBe(true);
  expect(await service().isSessionRevoked(orgId, memberId, 'live')).toBe(false);
  // A known token must not wait for a concurrent writer's member row lock.
  await database.withOrg(orgId, async (tx) => {
    await tx.execute(sql`select id from identity.member where id=${memberId} for update`);
    expect(
      await Promise.race([
        service().isSessionRevoked(orgId, memberId, 'live'),
        new Promise((resolve) => setTimeout(() => resolve('blocked'), 2000)),
      ]),
    ).toBe(false);
  });
  const batch = await run(false);
  expect(batch.run).toMatchObject({
    status: 'partial',
    summary: {
      errors: [
        { section: 'members', index: 0, code: ErrorCodes.VALIDATION_FAILED },
        { section: 'members', index: 1, code: ErrorCodes.CONFLICT },
      ],
    },
  });
  const report = batch.offboardedMembers[0]!;
  expect(report.warnings).toEqual(['identity.offboarding_idp_sync_failed']);
  expect(
    recorded.mock.calls.map(([, event]) => event).filter((event) => event.startsWith('identity.offboarding')),
  ).toEqual([
    'identity.offboarding_idp_sync_failed',
    'identity.offboarding.step1_account_revoked',
    'identity.offboarding.step2_nodes_revoked',
    'identity.offboarding.step3_works_paused',
    'identity.offboarding.step4_todos_reassigned',
    'identity.offboarding.step5_preserved',
  ]);

  expect(report.step1AccountAndCredentials.revokedSessionCount).toBe(1);
  expect(await database.withOrg(orgId, (tx) => tx.select().from(revokedSession))).toHaveLength(2);
  expect(await database.withOrg(newId('org'), (tx) => tx.select().from(revokedSession))).toHaveLength(0);
  expect(await directoryRepository.listTeamsForMember(orgId, memberId)).toHaveLength(0);
  expect(await rbacRepository.listActiveRoleAssignments(orgId, memberId)).toHaveLength(0);
  const decision = await authzService.check({
    orgId,
    principalId: memberId,
    permission: 'work.view',
    scope: { orgId, teamId: team.id },
    requestId,
  });
  expect(decision.allowed).toBe(false);
  await directoryRepository.reactivateMember(orgId, memberId, actorId);
  expect(await service().isSessionRevoked(orgId, memberId, 'live')).toBe(true);
});

it('rejects a foreign directory subject on confirmation and reactivation, while keeping a failed binding retryable', async () => {
  const { database, repository: directoryRepository, audit } = await setupDirectory();
  const orgId = newId('org'),
    foreign = newId('org'),
    createdBy = 'platform';
  await directoryRepository.createOrganization({ id: orgId, name: 'B', slug: 'org-b', createdBy });
  const admin = await directoryRepository.createMember({
    orgId,
    createdBy,
    source: 'local',
    name: 'Admin',
    email: 'admin@test.example',
  });
  const rbacRepository = createRbacRepository(database);
  await rbacRepository.insertRoleAssignment({
    orgId,
    memberId: admin.id,
    roleCode: 'org_admin',
    scopeType: 'organization',
    scopeRefId: orgId,
    createdBy,
  });
  const subject = '12345678-1234-4234-9234-123456789012';
  const user = {
    id: subject,
    email: 'owner@test.example',
    enabled: true,
    attributes: { org_id: [foreign], org_ids: [foreign] },
  };
  const writes: string[] = [];
  let offline = true;
  const keycloak = createKeycloakAdminClient('https://login.test/realms/test', 'service', 'test', (url, options) => {
    const path = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    if (path.endsWith('/token')) return Promise.resolve(Response.json({ access_token: 'fixture', expires_in: 300 }));
    if (options?.method === 'GET')
      return Promise.resolve(Response.json(path.endsWith('/federated-identity') ? [] : user));
    writes.push(path);
    return Promise.resolve(new Response(null, { status: offline ? 503 : 204 }));
  });
  const repo = createServiceAccountRepository(database);
  const offboardingService = createMemberOffboardingService({ database, directoryRepository, rbacRepository, audit });
  const sync = createDirectorySyncService({
    database,
    directoryRepository,
    serviceAccountRepository: repo,
    audit,
    offboardingService,
    validateImportedSubject: keycloak.validateImportedSubject,
    async linkIdentity(person, provider, externalId) {
      await keycloak.syncProfile(person.externalSubject!, person.orgId, person.email, person.name);
      if (provider === 'feishu')
        await keycloak.linkFederatedIdentity(person.externalSubject!, provider, externalId, person.orgId);
      return person.externalSubject!;
    },
  });
  const app = Fastify();
  app.addHook('preHandler', (req, _reply, done) => {
    Object.assign(req, {
      fasrunPrincipal: { kind: 'member', orgId, principalId: admin.id, memberId: admin.id, credentialKind: 'oidc' },
    });
    done();
  });
  registerIdentityAdminRoutes(app, {
    directoryRepository,
    audit,
    authzService: createAuthzService({ repository: rbacRepository, audit }),
    serviceAccountService: createServiceAccountService({ repository: repo, audit }),
    memberOffboardingService: offboardingService,
    directorySyncService: sync,
    membership: {
      database,
      audit,
      keycloak,
      session: () => Promise.resolve(undefined),
      stats: () => Promise.resolve(() => ({ repoCount: 0, nodeCount: 0 })),
      subject: () => Promise.resolve(undefined),
      send: async () => {},
      candidates: () => Promise.resolve([]),
    },
  });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  try {
    const claim = await repo.insertDirectorySyncRun({
      orgId,
      provider: 'slack',
      createdBy: admin.id,
      status: 'partial',
      addedCount: 0,
      deactivatedCount: 0,
      pendingLinkCount: 0,
      summary: { scheduled: true, inProgress: true },
    });
    await sync.syncDirectory({
      orgId,
      actorId: admin.id,
      requestId: newId('req'),
      scheduledRunId: claim.id,
      payload: { provider: 'slack', members: [], unmatchedExternalLinks: [], deactivateMissing: false },
    });
    expect(await sync.listSyncRuns(orgId)).toMatchObject([
      { id: claim.id, status: 'completed', version: 2, summary: { scheduled: true } },
    ]);
    const response = await post('/directory-sync', {
      provider: 'feishu',
      deactivateMissing: false,
      members: [
        {
          externalSubject: subject,
          name: 'Imported',
          email: 'other@test.example',
          externalLinks: [{ provider: 'feishu', externalUserId: 'ou-other', ambiguous: true }],
        },
      ],
    });
    expect(response.statusCode).toBe(409);
    expect(await directoryRepository.findMemberBySubject(orgId, subject)).toBeUndefined();
    expect(await sync.listPendingExternalLinks(orgId)).toHaveLength(0);
    // A stale local record created by the previous version cannot authorize realm changes either.
    const { id: memberId } = await directoryRepository.createMember({
      orgId,
      createdBy,
      source: 'idp',
      externalSubject: subject,
      name: 'Imported',
      email: 'other@test.example',
    });
    await directoryRepository.upsertExternalAccountLink({
      orgId,
      provider: 'feishu',
      externalUserId: 'ou-other',
      memberId: null,
      status: 'pending_confirmation',
      createdBy,
    });
    const [link] = await sync.listPendingExternalLinks(orgId);
    const confirm = () => post('/external-links/' + link!.id + '/confirm', { memberId });
    expect((await confirm()).statusCode).toBe(409);
    expect(await sync.listPendingExternalLinks(orgId)).toHaveLength(1);
    await directoryRepository.deactivateMember(orgId, memberId);
    const reactivate = () => post('/members/' + memberId + '/reactivate', { teamIds: [] });
    expect((await reactivate()).statusCode).toBe(409);
    expect((await directoryRepository.getMemberById(orgId, memberId))?.deactivatedAt).toBeTruthy();
    expect(writes).toEqual([]);
    user.attributes.org_ids.push(orgId);
    expect((await reactivate()).statusCode).toBe(200);
    expect((await confirm()).statusCode).toBe(409);
    expect(await sync.listPendingExternalLinks(orgId)).toHaveLength(1);
    offline = false;
    expect((await confirm()).statusCode).toBe(200);
    expect(writes.at(-1)).toMatch(/federated-identity\/feishu$/);
    expect((await confirm()).statusCode).toBe(409);
    const team = await post('/teams', { name: 'Core', slug: 'core', leadMemberId: memberId });
    expect(team.statusCode).toBe(201);
    expect(team.json()).toMatchObject({ team: { leadMemberId: memberId } });
  } finally {
    await app.close();
  }
});

it('extends realm membership on authenticated invitation acceptance and retries only for the same signed subject', async () => {
  const { repository, database, audit } = await setupDirectory();
  const orgId = newId('org'),
    home = newId('org'),
    actorId = newId('mem');
  await repository.createOrganization({ id: orgId, name: 'Invited', slug: 'invited', createdBy: actorId });
  const session = await repository.createMember({
    orgId: home,
    source: 'invite',
    externalSubject: 'signed-sub',
    email: 'owner@test.example',
    name: 'Owner',
    createdBy: actorId,
  });
  const writes: unknown[] = [];
  const keycloak = createKeycloakAdminClient('https://login.test/realms/test', 'service', 'test', (url, options) => {
    const path = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    if (path.endsWith('/token')) return Promise.resolve(Response.json({ access_token: 'fixture', expires_in: 300 }));
    if (options?.method === 'GET')
      return Promise.resolve(
        Response.json({
          id: session.externalSubject,
          email: session.email,
          enabled: true,
          attributes: { org_id: [home], member_id: [session.id] },
        }),
      );
    if (typeof options?.body !== 'string') throw new Error('Expected JSON account update');
    writes.push(JSON.parse(options.body));
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  let url = '';
  const invites = createInvitationService({
    database,
    audit,
    keycloak,
    candidates: () => Promise.resolve([]),
    subject: () => Promise.resolve(undefined),
    send: (_email, path) => {
      url = path;
      return Promise.resolve();
    },
  });
  await invites.create(
    { orgId, actorId, requestId: newId('req'), admin: true, teams: [] },
    { emails: [session.email] },
  );
  expect(writes).toHaveLength(0);
  await invites.accept({ token: new URL(url, 'https://example.test').searchParams.get('token') }, session);
  const member = await repository.findMemberBySubject(orgId, 'signed-sub');
  expect(writes).toMatchObject([{ attributes: { org_id: [home], org_ids: [home, orgId], member_id: [session.id] } }]);
  await invites.enrollInvitedSession(orgId, member!.id, 'wrong-sub');
  expect(writes).toHaveLength(1);
  await invites.enrollInvitedSession(orgId, member!.id, 'signed-sub');
  expect(writes).toHaveLength(2);
});

it('enforces organization matrix constraints and restores the live evaluator on reset', async () => {
  const { database, audit, repository: directoryRepository } = await setupDirectory();
  const createdBy = 'platform';
  const { id: orgId } = await directoryRepository.createOrganization({ name: 'Matrix', slug: 'matrix', createdBy });
  const admin = await directoryRepository.createMember({
    orgId,
    createdBy,
    source: 'local',
    name: 'Admin',
    email: 'admin@test.example',
  });
  const rbacRepository = createRbacRepository(database);
  await rbacRepository.insertRoleAssignment({
    orgId,
    memberId: admin.id,
    roleCode: 'org_admin',
    scopeType: 'organization',
    scopeRefId: orgId,
    createdBy,
  });
  const repo = createServiceAccountRepository(database);
  const offboardingService = createMemberOffboardingService({ database, directoryRepository, rbacRepository, audit });
  const sync = createDirectorySyncService({
    database,
    directoryRepository,
    serviceAccountRepository: repo,
    audit,
    offboardingService,
  });
  const app = Fastify();
  const revokeGithub = vi.fn<(orgId: string, memberId: string) => Promise<void>>().mockResolvedValue(undefined);
  let actor = admin.id;
  app.addHook('preHandler', (req, _reply, done) => {
    Object.assign(req, {
      fasrunPrincipal: { kind: 'member', orgId, principalId: actor, memberId: actor, credentialKind: 'oidc' },
    });
    done();
  });
  registerIdentityAdminRoutes(app, {
    directoryRepository,
    audit,
    authzService: createAuthzService({ repository: rbacRepository, audit }),
    serviceAccountService: createServiceAccountService({ repository: repo, audit }),
    memberOffboardingService: offboardingService,
    directorySyncService: sync,
    membership: {
      database,
      audit,
      revokeGithub,
      session: () => Promise.resolve(undefined),
      stats: () => Promise.resolve(() => ({ repoCount: 0, nodeCount: 0 })),
      subject: () => Promise.resolve(undefined),
      send: async () => {},
      candidates: () => Promise.resolve([]),
    },
  });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  try {
    const matrix = async () => app.inject({ url: '/permission-rules', method: 'GET' });
    const put = (key: string, grantedRoles: string[], extra: object = {}) =>
      app.inject({
        method: 'PUT',
        url: '/permission-rules/builtin.' + key,
        payload: { enabled: true, grantedRoles, ...extra },
      });
    const reset = () => post('/permission-rules/builtin.work.create/reset', {});
    const matrixResponse = await matrix();
    expect(matrixResponse.statusCode, matrixResponse.body).toBe(200);
    expect(matrixResponse.json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ permission: 'org.provision', locked: true }),
    );
    for (const key of ['platform.upgrade', 'telemetry.manage', 'org.provision'])
      expect((await put(key, ['org_admin'])).statusCode).toBe(403);
    for (const code of ['viewer', 'platform_admin', 'platform_auditor', 'agent', 'machine_owner', 'unknown'])
      expect((await put('pr.merge', [code])).statusCode).toBe(422);
    for (const extra of [{ dynamicDomains: [] }, { additionalCheck: null }])
      expect((await put('pr.merge', ['member'], extra)).statusCode).toBe(422);
    expect((await put('member.manage', [])).statusCode).toBe(422);
    expect((await put('member.manage', ['org_admin'], { enabled: false })).statusCode).toBe(422);
    expect((await put('audit.view', ['org_admin'])).statusCode).toBe(422);
    const check = () =>
      createAuthzService({ repository: rbacRepository, audit }).check({
        orgId,
        principalId: admin.id,
        permission: 'work.create',
        scope: { orgId },
        requestId: newId('req'),
      });
    expect((await check()).allowed).toBe(true);
    expect((await put('pr.merge', ['org_admin'])).statusCode).toBe(200);
    expect((await put('pr.merge', ['org_admin', 'design_reviewer'])).statusCode).toBe(200);
    expect(revokeGithub).not.toHaveBeenCalled();
    expect((await post('/permission-rules/builtin.pr.merge/reset', {})).statusCode).toBe(200);
    expect(revokeGithub).toHaveBeenCalledWith(orgId, admin.id);
    const updated = await put('work.create', ['team_lead']);
    expect(updated.statusCode, updated.body).toBe(200);
    expect((await check()).allowed).toBe(false);
    expect((await matrix()).json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ permission: 'work.create', isCustomized: true }),
    );
    const viewer = await directoryRepository.createMember({
      orgId,
      createdBy,
      source: 'local',
      name: 'Audit',
      email: 'audit@test.example',
    });
    actor = viewer.id;
    await rbacRepository.insertRoleAssignment({
      orgId,
      memberId: actor,
      roleCode: 'org_auditor',
      scopeType: 'organization',
      scopeRefId: orgId,
      createdBy,
    });
    expect((await matrix()).json<{ canAdmin: boolean }>().canAdmin).toBe(false);
    expect((await put('work.create', ['member'])).statusCode).toBe(403);
    expect((await reset()).statusCode).toBe(403);
    actor = admin.id;
    expect((await reset()).statusCode).toBe(200);
    expect((await check()).allowed).toBe(true);
    expect((await audit.list!(orgId)).map((e) => e.action)).toEqual(
      expect.arrayContaining(['identity.permission_rule_updated', 'identity.permission_rule_reset']),
    );
  } finally {
    await app.close();
  }
});
