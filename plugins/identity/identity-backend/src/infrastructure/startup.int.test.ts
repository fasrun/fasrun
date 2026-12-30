import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { BUILT_IN_PERMISSION_MATRIX } from '@fasrun/plugin-identity-common';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { it, expect, inject } from 'vitest';
import { teamDepartments } from './team-department-repository.js';
import { runStartupBootstrap } from '../application/startup-bootstrap.js';
import { decryptTotpSecret, verifyLocalPassword } from '../application/local-admin.js';
import { createIdentityDirectoryRepository } from './directory-repository.js';
import { createRbacRepository } from './rbac-repository.js';
import { createPlatformAdminRepository } from './personal-and-platform-repository.js';

it('TC-PRF-003 bootstraps once under fasrun_app RLS and never grants auditor to the emergency administrator', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../../..', import.meta.url))),
    });
    const database = createDatabaseService(pool, 'identity');
    const audit = createPostgresAuditService(pool);
    const password = randomBytes(24).toString('hex');
    const masterKey32 = randomBytes(32);
    const input = {
      portalUrl: 'https://portal.example.org:8443',
      orgSlug: 'LingKong-AI',
      accountNames: { org_admin: '陈月' },
    };
    for (const invalid of [
      'x'.repeat(15),
      'x'.repeat(257),
      ' ' + password,
      password + ' ',
      password + '\tX',
      password + '\u007fX',
    ]) {
      await expect(runStartupBootstrap(input, { database, audit, password: invalid, masterKey32 })).rejects.toThrow(
        'FASRUN_STARTUP_ADMIN_PASSWORD',
      );
    }
    const result = await runStartupBootstrap(
      { ...input, accountNames: { ...input.accountNames, team_lead: '研发负责人', member: '研发成员' } },
      { database, audit, password, masterKey32 },
    );
    const repeat = await runStartupBootstrap({ ...input, orgSlug: 'lingkong-ai' }, { database, audit });
    expect(repeat.plan).toEqual({
      ...result.plan,
      accounts: result.plan.accounts.map((a) => ({
        ...a,
        name: a.role === 'team_lead' ? '团队负责人' : a.role === 'member' ? '普通成员' : a.name,
      })),
    });
    await expect(
      runStartupBootstrap(
        { ...input, accountNames: { ...input.accountNames, team_lead: '其他姓名' } },
        { database, audit },
      ),
    ).rejects.toThrow('Startup member conflict');
    expect(repeat.changed).toBe(false);
    expect(
      (await createPlatformAdminRepository(database).getPlatformSetting('platform_settings'))?.payload,
    ).toMatchObject({
      domainTls: { primaryDomain: 'portal.example.org:8443' },
      identityProvider: { feishuEnabled: true, feishuStatus: 'configured' },
    });
    expect(repeat.totpUri).toBeUndefined();
    const org = result.plan.organization.id;
    const directory = createIdentityDirectoryRepository(database);
    expect((await directory.getOrganization(org))?.slug).toBe('LingKong-AI');
    const rbac = createRbacRepository(database);
    expect((await directory.listTeams(org)).map((t) => t.slug)).toEqual(['core-engineering']);
    expect(await directory.listMembers(org)).toHaveLength(4);
    expect(result.plan.platformOrganization.id).toBe(PLATFORM_ORG_ID);
    const platformId = result.plan.accounts.find((a) => a.role === 'platform_admin')!.memberId;
    expect(await directory.getMemberById(result.plan.platformOrganization.id, platformId)).toMatchObject({
      id: platformId,
    });
    expect(await rbac.listAllActiveRoleAssignments(PLATFORM_ORG_ID)).toMatchObject([
      { roleCode: 'platform_admin', scopeType: 'platform' },
    ]);
    expect((await rbac.listAllActiveRoleAssignments(org)).map((r) => r.roleCode).sort()).toEqual([
      'member',
      'org_admin',
      'team_lead',
      'viewer',
    ]);
    expect((await rbac.listOrgPermissionRules(PLATFORM_ORG_ID)).length).toBe(BUILT_IN_PERMISSION_MATRIX.length);
    const adminId = result.plan.accounts.find((a) => a.role === 'org_admin')!.memberId;
    expect((await directory.getMemberById(org, adminId))?.name).toEqual('陈月');
    expect(await directory.listExternalAccountLinksForMember(org, adminId)).toHaveLength(0);
    const bound = {
      ...input,
      users: {
        org_admin: { subject: 'ou_test_admin', name: '通讯录昵称' },
        member: { subject: 'ou_member', name: '林舟' },
      },
    };
    await runStartupBootstrap(bound, { database, audit });
    expect((await directory.findExternalAccountLink(org, 'feishu', 'ou_member'))?.memberId).toBe(
      result.plan.accounts.find((a) => a.role === 'member')?.memberId,
    );
    for (const conflict of [
      input,
      { ...bound, orgSlug: 'another-org' },
      { ...bound, accountNames: { org_admin: '另一位管理员' } },
      { ...bound, users: { ...bound.users, member: { subject: 'ou_other' } } },
    ]) {
      await expect(runStartupBootstrap(conflict, { database, audit })).rejects.toThrow(/conflict/i);
    }
    expect(
      (await directory.getMemberById(org, result.plan.accounts.find((a) => a.role === 'member')!.memberId))?.name,
    ).toBe('林舟');
    const first = await directory.findMemberBySubject(org, adminId);
    expect(first?.name).toBe('陈月');
    expect((await directory.findExternalAccountLink(org, 'feishu', 'ou_test_admin'))?.memberId).toBe(adminId);
    expect(await directory.listMembers(org)).toHaveLength(4);
    expect((await runStartupBootstrap(bound, { database, audit })).changed).toBe(false);
    expect(first?.id).toEqual(result.plan.accounts.find((a) => a.role === 'org_admin')?.memberId);
    const roster = teamDepartments(database, org, result.plan.team.id);
    const viewer = (await roster.read()).members.find((m) => m.name === '只读成员')!;
    await roster.renameMember(viewer.id, viewer.membershipId, viewer.memberVersion, '林夏');
    expect((await runStartupBootstrap(bound, { database, audit })).changed).toBe(false);
    expect((await directory.getMemberById(org, viewer.id))?.name).toBe('林夏');
    const admin = await directory.findByUsername('fasrun-admin');
    expect(verifyLocalPassword(password, admin!.passwordHash)).toBe(true);
    expect(new URL(result.totpUri!).searchParams.get('secret')).toBe(
      decryptTotpSecret(admin!.totpSecretEncrypted, masterKey32),
    );
    expect((await createPlatformAdminRepository(database).getPlatformSetting('platform_config'))?.payload).toEqual(
      result.plan.identityProvider,
    );
    await expect(
      runStartupBootstrap({ users: { org_admin: { subject: 'different' } } }, { database, audit }),
    ).rejects.toThrow(/conflict/i);
  } finally {
    await pool.end();
    await db.drop();
  }
});

it('moves only the known historical bootstrap identity, keeps manual names, enforces SoD and never promotes on replay', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const owner = new pg.Pool({ connectionString: db.ownerUrl });
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../../../..', import.meta.url))),
    });
    const database = createDatabaseService(pool, 'identity');
    const directory = createIdentityDirectoryRepository(database);
    const rbac = createRbacRepository(database);
    const audit = createPostgresAuditService(pool);
    const { plan } = await runStartupBootstrap(
      { firstAdminIsPlatformAdmin: false },
      { database, audit, password: randomBytes(20).toString('hex'), masterKey32: randomBytes(32) },
    );
    const org = plan.organization.id;
    const platform = plan.platformOrganization.id;
    const admin = plan.accounts.find((a) => a.role === 'platform_admin')!;
    const first = plan.accounts.find((a) => a.role === 'org_admin')!;
    expect(await directory.findMemberBySubject(org, admin.memberId)).toBeUndefined();
    expect(await directory.findMemberBySubject(platform, first.memberId)).toBeUndefined();
    const legacyId =
      'mem_' +
      createHash('sha256').update('fasrun:startup:lingkong-ai:platform_admin').digest('hex').slice(0, 26).toUpperCase();
    const createdBy = 'system:startup';
    await owner.query('delete from identity.role_assignment where org_id=$1 and member_id=$2', [
      platform,
      admin.memberId,
    ]);
    await owner.query('delete from identity.member where org_id=$1 and id=$2', [platform, admin.memberId]);
    await owner.query('delete from identity.organization where id=$1', [platform]);
    await directory.createMember({
      orgId: org,
      id: legacyId,
      name: '应急管理员',
      source: 'local',
      externalSubject: legacyId,
      email: 'platform_admin@lingkong-ai.invalid',
      createdBy,
    });
    await rbac.insertRoleAssignment({
      orgId: org,
      memberId: legacyId,
      roleCode: 'platform_admin',
      scopeType: 'platform',
      scopeRefId: platform,
      createdBy,
    });
    const repeat = () => runStartupBootstrap({ firstAdminIsPlatformAdmin: true }, { database, audit });
    const result = await repeat();
    expect(result.plan.firstAdminIsPlatformAdmin).toBe(false);
    expect((await directory.getMemberById(org, legacyId))?.deactivatedAt).toBeTruthy();
    expect(await rbac.listActiveRoleAssignments(org, legacyId)).toHaveLength(0);
    expect(await directory.findMemberBySubject(platform, legacyId)).toMatchObject({
      id: admin.memberId,
      name: '系统超级管理员',
    });
    expect((await repeat()).changed).toBe(false);
    await owner.query('update identity.member set name=$1,version=version+1 where id=$2', [
      '自定义名称',
      admin.memberId,
    ]);
    expect((await repeat()).plan.accounts[0]?.name).toBe('自定义名称');
    await rbac.insertRoleAssignment({
      orgId: platform,
      memberId: admin.memberId,
      roleCode: 'platform_auditor',
      scopeType: 'platform',
      scopeRefId: platform,
      createdBy,
    });
    await expect(repeat()).rejects.toThrow('Conflicting platform roles');
  } finally {
    await pool.end();
    await owner.end();
    await db.drop();
  }
});
