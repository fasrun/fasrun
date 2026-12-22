import { createHash, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { withOrg, type OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { sql } from 'drizzle-orm';
import { IDENTITY_PERMISSION_MATRIX_BASE_DATA, ensurePermissionMatrix } from '../infrastructure/base-data.js';
import { createIdentityDirectoryRepository, bindStartupSubject } from '../infrastructure/directory-repository.js';
import { createPlatformAdminRepository } from '../infrastructure/personal-and-platform-repository.js';
import { createRbacRepository } from '../infrastructure/rbac-repository.js';
import { encryptTotpSecret, hashLocalPassword } from './local-admin.js';
import { createPlatformAdminService } from './platform-admin-service.js';
import { createAuthzService } from './rbac-evaluator.js';

const names = {
  platform_admin: '应急管理员',
  org_admin: '组织管理员',
  team_lead: '研发负责人',
  member: '研发成员',
  viewer: '只读成员',
};
type Role = keyof typeof names;
export interface StartupInput {
  orgName?: string;
  orgSlug?: string;
  keycloakUrl?: string;
  users?: Partial<Record<Exclude<Role, 'platform_admin'>, { subject: string; name?: string; email?: string }>>;
}

// Stable prefixed IDs allow offline realm generation before the first database connection.
function id(prefix: string, seed: string) {
  return (
    prefix +
    '_' +
    createHash('sha256')
      .update('fasrun:startup:' + seed)
      .digest('hex')
      .slice(0, 26)
      .toUpperCase()
  );
}
export function startupPlan(input: StartupInput = {}) {
  const slug = input.orgSlug ?? 'lingkong-ai';
  const name = (input.orgName ?? '灵控智能').trim();
  const issuer = (input.keycloakUrl ?? 'http://127.0.0.1:8080/realms/fasrun').replace(/\/+$/, '');
  const url = new URL(issuer);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 63 || !name || name.length > 128 || name.includes('${'))
    throw new Error('Invalid organization');
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.endsWith('/realms/fasrun') ||
    url.href !== issuer
  )
    throw new Error('Invalid Keycloak issuer');
  const organization = { id: id('org', slug), slug, name };
  const team = { id: id('tem', slug + ':core-engineering'), name: '核心研发组', slug: 'core-engineering' };
  const accounts = (Object.keys(names) as Role[]).map((role) => {
    const user = role === 'platform_admin' ? undefined : input.users?.[role];
    const memberId = id('mem', slug + ':' + role);
    if (
      user &&
      (!/^[A-Za-z0-9_.-]{1,100}$/.test(user.subject) || user.name?.includes('${') || user.email?.includes('${'))
    )
      throw new Error('Invalid Feishu account');
    return {
      role,
      memberId,
      username: role === 'platform_admin' ? 'fasrun-admin' : role,
      name: user?.name ?? names[role],
      email: user?.email ?? role + '@' + slug + '.invalid',
      subject: user?.subject ?? memberId,
    };
  });
  if (new Set(accounts.map((a) => a.subject)).size !== accounts.length) throw new Error('Duplicate subject');
  return {
    organization,
    team,
    accounts,
    matrixVersion: IDENTITY_PERMISSION_MATRIX_BASE_DATA.version,
    identityProvider: {
      issuer,
      realm: 'fasrun',
      feishu: { enabled: true, callback: issuer + '/broker/feishu/endpoint' },
    },
  };
}
export type StartupBootstrapPlan = ReturnType<typeof startupPlan>;

export async function runStartupBootstrap(
  input: StartupInput,
  deps: { database: OrgScopedDatabaseService; audit: AuditService; password?: string; masterKey32?: Buffer },
) {
  const plan = startupPlan(input);
  const { organization, team, accounts, identityProvider } = plan;
  const orgId = organization.id;
  const actorId = 'system:startup';
  const requestId = 'startup-' + orgId;
  const { audit } = deps;
  return deps.database.withOrg(orgId, async (tx) => {
    // Serialize installers across tenants (shared registry and emergency account).
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('fasrun.identity.startup'))`);
    const database: OrgScopedDatabaseService = { ...deps.database, withOrg: (scope, fn) => withOrg(tx, scope, fn) };
    const directory = createIdentityDirectoryRepository(database);
    const repository = createPlatformAdminRepository(database);
    const rbac = createRbacRepository(database);
    const authzService = createAuthzService({ repository: rbac, audit });
    const first = accounts.find((a) => a.role === 'org_admin')!;
    const platform = createPlatformAdminService({
      repository,
      audit,
      authzService,
      directoryRepository: {
        ...directory,
        createOrganization: (data) => directory.createOrganization({ ...data, id: orgId }),
        createMember: (data) =>
          directory.createMember({ ...data, id: first.memberId, source: 'idp', externalSubject: first.subject }),
      },
    });
    const local = await directory.findByUsername('fasrun-admin');
    if (!local && (!deps.password || deps.password.length < 16 || deps.masterKey32?.length !== 32))
      throw new Error(
        'Set FASRUN_STARTUP_ADMIN_PASSWORD (16+ characters) and FASRUN_TOTP_MASTER_KEY (32 bytes, base64)',
      );
    if (local?.deactivatedAt) throw new Error('Emergency administrator disabled');
    const existing = await directory.getOrganization(orgId);
    if (
      existing &&
      (existing.slug !== organization.slug ||
        existing.name !== organization.name ||
        existing.deactivatedAt ||
        existing.archivedAt)
    )
      throw new Error('Organization conflict');
    const installed = await ensurePermissionMatrix(database);
    let changed = installed > 0;
    if (!existing) {
      await platform.provisionOrganization({
        actorId,
        requestId,
        payload: {
          name: organization.name,
          slug: organization.slug,
          firstAdminName: first.name,
          firstAdminEmail: first.email,
          initialMonthlyBudgetUsd: 500,
          maxPatDays: 90,
        },
      });
      changed = true;
    }
    if (!(await directory.listTeams(orgId)).some((t) => t.id === team.id && !t.deactivatedAt)) {
      await directory.createTeam({ ...team, orgId, createdBy: actorId });
      changed = true;
    }
    for (const account of accounts) {
      const { memberId, role, subject } = account;
      const current = await directory.getMemberById(orgId, memberId);
      const owner = await directory.findMemberBySubject(orgId, subject);
      if (owner && owner.id !== memberId) throw new Error('Subject already assigned');
      if (current && current.externalSubject === memberId && subject !== memberId && !current.deactivatedAt) {
        await bindStartupSubject(database, orgId, memberId, subject);
        changed = true;
      } else if (current && (current.externalSubject !== subject || current.deactivatedAt))
        throw new Error('Startup member conflict: ' + role);
      if (!current) {
        await directory.createMember({
          id: memberId,
          orgId,
          externalSubject: subject,
          email: account.email,
          name: account.name,
          source: role === 'platform_admin' ? 'local' : 'idp',
          createdBy: actorId,
        });
        changed = true;
      }
      if (subject !== memberId) {
        const link = await directory.findExternalAccountLink(orgId, 'feishu', subject);
        if (link && (link.memberId !== memberId || link.status !== 'linked')) throw new Error('Feishu link conflict');
        if (!link) {
          await directory.upsertExternalAccountLink({
            orgId,
            provider: 'feishu',
            externalUserId: subject,
            status: 'linked',
            memberId,
            createdBy: actorId,
          });
          changed = true;
        }
      }
      if (
        role !== 'platform_admin' &&
        !(await directory.listTeamsForMember(orgId, memberId)).some((t) => t.id === team.id)
      ) {
        await directory.addMemberToTeam({ orgId, memberId, teamId: team.id, createdBy: actorId });
        changed = true;
      }
      const scopeType = role === 'platform_admin' ? 'platform' : role === 'org_admin' ? 'organization' : 'team';
      const scopeRefId = scopeType === 'platform' ? PLATFORM_ORG_ID : scopeType === 'organization' ? orgId : team.id;
      const roles = await rbac.listActiveRoleAssignments(orgId, memberId);
      if (role === 'platform_admin' && roles.some((r) => r.roleCode === 'platform_auditor'))
        throw new Error('Conflicting platform roles');
      if (!roles.some((r) => r.roleCode === role && r.scopeType === scopeType && r.scopeRefId === scopeRefId)) {
        await authzService.assignRole({ orgId, memberId, roleCode: role, scopeType, scopeRefId, actorId, requestId });
        changed = true;
      }
    }
    // platform_setting is the existing key/value store for identity.platform_config.
    const settingKey = 'platform_config';
    const config = await repository.getPlatformSetting(settingKey);
    if (!isDeepStrictEqual(config?.payload, identityProvider)) {
      await repository.upsertPlatformSetting({ settingKey, payload: identityProvider, actorId });
      await platform.updateSettings({
        actorId,
        requestId,
        payload: { identityProvider: { keycloakIssuer: identityProvider.issuer, feishuEnabled: true } },
      });
      changed = true;
    }
    let totpUri: string | undefined;
    if (!local) {
      const secret = Array.from(randomBytes(32), (byte) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[byte & 31]).join('');
      await directory.createLocalAdmin({
        username: 'fasrun-admin',
        createdBy: actorId,
        passwordHash: hashLocalPassword(deps.password!),
        totpSecretEncrypted: encryptTotpSecret(secret, deps.masterKey32!),
      });
      totpUri = 'otpauth://totp/Fasrun:fasrun-admin?issuer=Fasrun&secret=' + secret;
      await audit.record({ orgId: PLATFORM_ORG_ID, actorId, requestId }, 'identity.emergency_admin_initialized', {
        username: 'fasrun-admin',
      });
      changed = true;
    }
    if (changed)
      await audit.record({ orgId, actorId, requestId }, 'identity.startup', {
        teamId: team.id,
        roles: accounts.map((a) => a.role),
        matrixVersion: plan.matrixVersion,
      });
    return { plan, changed, ...(totpUri ? { totpUri } : {}) };
  });
}
