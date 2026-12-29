import { createHash, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { withOrg, type OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { personName, ROLE_LABELS_ZH } from '@fasrun/plugin-identity-common';
import { sql } from 'drizzle-orm';
import { IDENTITY_PERMISSION_MATRIX_BASE_DATA, ensurePermissionMatrix } from '../infrastructure/base-data.js';
import {
  backfillStartupMemberName,
  createIdentityDirectoryRepository,
} from '../infrastructure/directory-repository.js';
import { createPlatformAdminRepository } from '../infrastructure/personal-and-platform-repository.js';
import { createRbacRepository } from '../infrastructure/rbac-repository.js';
import { encryptTotpSecret, hashLocalPassword } from './local-admin.js';
import { createPlatformAdminService } from './platform-admin-service.js';
import { createAuthzService } from './rbac-evaluator.js';

const names = {
  platform_admin: '应急管理员',
  org_admin: ROLE_LABELS_ZH.org_admin,
  team_lead: ROLE_LABELS_ZH.team_lead,
  member: ROLE_LABELS_ZH.member,
  viewer: ROLE_LABELS_ZH.viewer,
};
type Role = keyof typeof names;
const legacyNames: Partial<Record<Role, string>> = { team_lead: '研发负责人', member: '研发成员' };
export interface StartupInput {
  portalUrl?: string;
  deferLogin?: boolean;
  provider?: 'feishu' | 'slack';
  slackTeamId?: string;
  orgName?: string;
  orgSlug?: string;
  keycloakUrl?: string;
  accountNames?: Partial<Record<Exclude<Role, 'platform_admin'>, string>>;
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
  const provider = input.provider ?? 'feishu';
  if (provider === 'slack' && input.slackTeamId && !/^T[A-Z0-9]{1,63}$/.test(input.slackTeamId))
    throw new Error('Invalid Slack workspace');
  const slug = input.orgSlug ?? 'lingkong-ai';
  const name = (input.orgName ?? '灵控智能').trim();
  const issuer = (input.keycloakUrl ?? 'http://127.0.0.1:8080/realms/fasrun').replace(/\/+$/, '');
  const url = new URL(issuer);
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) ||
    slug.length > 63 ||
    !name ||
    name.length > 128 ||
    name.includes('${')
  )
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
  // Preserve the chosen spelling while keeping IDs compatible with existing lowercase installations.
  const slugKey = slug.toLowerCase();
  const organization = { id: id('org', slugKey), slug, name };
  const team = { id: id('tem', slugKey + ':core-engineering'), name: '核心研发组', slug: 'core-engineering' };
  const accounts = (Object.keys(names) as Role[]).map((role) => {
    const user = role === 'platform_admin' ? undefined : input.users?.[role];
    if (
      user &&
      provider === 'slack' &&
      (!input.slackTeamId ||
        !user.subject.startsWith(input.slackTeamId + '.') ||
        !/^T[A-Z0-9]+\.[UW][A-Z0-9]+$/.test(user.subject))
    )
      throw new Error('Slack user outside workspace');
    const accountName =
      role === 'platform_admin'
        ? names[role]
        : input.accountNames?.[role]?.trim() || personName(user?.name) || names[role];
    if (accountName.includes('${') || accountName.length > 64) throw new Error('Invalid account name');
    const memberId = id('mem', role === 'platform_admin' ? 'platform:emergency' : slugKey + ':' + role);
    if (
      user &&
      (!/^[A-Za-z0-9_.-]{1,100}$/.test(user.subject) || user.name?.includes('${') || user.email?.includes('${'))
    )
      throw new Error('Invalid directory account');
    return {
      role,
      memberId,
      username: role === 'platform_admin' ? 'fasrun-admin' : role,
      name: accountName,
      email: user?.email ?? role + '@' + slugKey + '.invalid',
      subject: user?.subject ?? memberId,
    };
  });
  if (new Set(accounts.map((a) => a.subject)).size !== accounts.length) throw new Error('Duplicate subject');
  return {
    platformOrganization: { id: PLATFORM_ORG_ID, name: 'Fasrun Platform', slug: 'fasrun-platform' },
    organization,
    team,
    accounts,
    matrixVersion: IDENTITY_PERMISSION_MATRIX_BASE_DATA.version,
    identityProvider: {
      issuer,
      realm: 'fasrun',
      provider,
      ...(provider === 'slack'
        ? {
            slack: {
              enabled: !input.deferLogin,
              teamId: input.slackTeamId ?? '',
              callback: issuer + '/broker/slack/endpoint',
            },
          }
        : {}),
      feishu: { enabled: provider === 'feishu' && !input.deferLogin, callback: issuer + '/broker/feishu/endpoint' },
    },
  };
}
export type StartupBootstrapPlan = ReturnType<typeof startupPlan>;

export async function runStartupBootstrap(
  input: StartupInput,
  deps: {
    database: OrgScopedDatabaseService;
    audit: AuditService;
    password?: string;
    masterKey32?: Buffer;
    ensureSlack?: (db: OrgScopedDatabaseService, orgId: string) => Promise<boolean>;
    ensureFeishu?: (db: OrgScopedDatabaseService, orgId: string) => Promise<boolean>;
    initializeDefaults?: (db: OrgScopedDatabaseService, orgId: string) => Promise<void>;
  },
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
        createTeam: (data) => directory.createTeam({ ...data, ...team }),
        createMember: (data) =>
          directory.createMember({ ...data, id: first.memberId, source: 'local', externalSubject: first.memberId }),
      },
    });
    const local = await directory.findByUsername('fasrun-admin');
    if (!local && (!deps.password || deps.password.length < 16 || deps.masterKey32?.length !== 32))
      throw new Error(
        'Set FASRUN_STARTUP_ADMIN_PASSWORD (16+ characters) and FASRUN_TOTP_MASTER_KEY (32 bytes, base64)',
      );
    if (local?.deactivatedAt) throw new Error('Emergency administrator disabled');
    const existing = await directory.getOrganization(orgId);
    if (local && !existing) throw new Error('Startup organization conflict: use the installed organization');
    if (
      existing &&
      (existing.slug.toLowerCase() !== organization.slug.toLowerCase() ||
        existing.name !== organization.name ||
        existing.deactivatedAt ||
        existing.archivedAt)
    )
      throw new Error('Organization conflict');
    if (existing) organization.slug = existing.slug;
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
      if (local) throw new Error('Startup team conflict');
      await directory.createTeam({ ...team, orgId, createdBy: actorId });
      changed = true;
    }
    const platformOrg = await directory.getOrganization(PLATFORM_ORG_ID);
    if (!platformOrg) {
      await directory.createOrganization({ ...plan.platformOrganization, createdBy: actorId });
      changed = true;
    } else if (platformOrg.archivedAt || platformOrg.deactivatedAt) throw Error('Platform organization inactive');
    for (const account of accounts) {
      const { memberId, role, subject } = account;
      const accountOrg = role === 'platform_admin' ? PLATFORM_ORG_ID : orgId;
      const current = await directory.getMemberById(accountOrg, memberId);
      const inferredName =
        role !== 'platform_admin' && !input.accountNames?.[role]?.trim() && personName(input.users?.[role]?.name);
      // A default role label is only a seed. Keep a subsequently edited local name on reinstall.
      const editedDefault =
        current &&
        role !== 'platform_admin' &&
        (account.name === names[role] || inferredName) &&
        current.source === 'local' &&
        current.version > 1 &&
        current.email === account.email;
      if (
        current &&
        (current.deactivatedAt ||
          (current.name !== account.name &&
            !editedDefault &&
            !(
              inferredName &&
              !personName(current.name) &&
              current.source === 'local' &&
              current.createdBy === actorId
            ) &&
            !(account.name === names[role] && current.name === legacyNames[role])) ||
          (current.externalSubject !== memberId && current.externalSubject !== subject))
      )
        throw new Error('Startup member conflict: ' + role);
      if (!current) {
        if (local && (role !== 'platform_admin' || platformOrg)) throw new Error('Startup member conflict: ' + role);
        await directory.createMember({
          id: memberId,
          orgId: accountOrg,
          externalSubject: memberId,
          email: account.email,
          name: account.name,
          source: 'local',
          createdBy: actorId,
        });
        changed = true;
      }
      if (role === 'platform_admin') {
        const roles = await rbac.listActiveRoleAssignments(PLATFORM_ORG_ID, memberId);
        if (roles.some((r) => r.roleCode === 'platform_auditor')) throw new Error('Conflicting platform roles');
        if (!roles.some((r) => r.roleCode === role && r.scopeType === 'platform')) {
          // The installer bootstraps the first administrator under its exclusive transaction lock.
          if (current || (await rbac.listAllActiveRoleAssignments(PLATFORM_ORG_ID)).some((r) => r.roleCode === role))
            throw new Error('Startup platform role conflict');
          await rbac.insertRoleAssignment({
            orgId: PLATFORM_ORG_ID,
            memberId,
            roleCode: role,
            scopeType: 'platform',
            scopeRefId: PLATFORM_ORG_ID,
            createdBy: actorId,
          });
          await audit.record({ orgId: PLATFORM_ORG_ID, actorId, requestId }, 'identity.role_assigned', {
            roleCode: role,
            memberId,
            scopeType: 'platform',
            scopeRefId: PLATFORM_ORG_ID,
          });
          changed = true;
        }
        continue;
      }
      const existingLinks = await directory.listExternalAccountLinksForMember(orgId, memberId);
      if (
        existingLinks.some(
          (l) => l.status === 'linked' && (l.provider !== identityProvider.provider || l.externalUserId !== subject),
        )
      )
        throw new Error('Existing directory link conflict');
      if (subject !== memberId) {
        const link = await directory.findExternalAccountLink(orgId, identityProvider.provider, subject);
        if (link && (link.memberId !== memberId || link.status !== 'linked'))
          throw new Error('Directory link conflict');
        if (!link) {
          await directory.upsertExternalAccountLink({
            orgId,
            provider: identityProvider.provider,
            externalUserId: subject,
            status: 'linked',
            memberId,
            createdBy: actorId,
          });
          changed = true;
        }
        const linkedName = inferredName;
        if (
          current &&
          linkedName &&
          (await backfillStartupMemberName(
            database,
            orgId,
            memberId,
            current.externalSubject ?? memberId,
            current.name,
            linkedName,
          ))
        )
          changed = true;
      }
      if (!(await directory.listTeamsForMember(orgId, memberId)).some((t) => t.id === team.id)) {
        if (local) throw new Error('Startup team membership conflict: ' + role);
        await directory.addMemberToTeam({ orgId, memberId, teamId: team.id, createdBy: actorId });
        changed = true;
      }
      const scopeType = role === 'org_admin' ? 'organization' : 'team';
      const scopeRefId = scopeType === 'organization' ? orgId : team.id;
      const roles = await rbac.listActiveRoleAssignments(orgId, memberId);
      if (!roles.some((r) => r.roleCode === role && r.scopeType === scopeType && r.scopeRefId === scopeRefId)) {
        if (local) throw new Error('Startup role conflict: ' + role);
        await authzService.assignRole({ orgId, memberId, roleCode: role, scopeType, scopeRefId, actorId, requestId });
        changed = true;
      }
    }
    await deps.initializeDefaults?.(database, orgId);
    // platform_setting is the existing key/value store for identity.platform_config.
    const settingKey = 'platform_config';
    const config = await repository.getPlatformSetting(settingKey);
    const primaryDomain = new URL(input.portalUrl ?? 'http://127.0.0.1:7013').host;
    const previous = await platform.getSettings();
    const providerChanged = !isDeepStrictEqual(config?.payload, identityProvider);
    if (providerChanged) await repository.upsertPlatformSetting({ settingKey, payload: identityProvider, actorId });
    if (
      providerChanged ||
      previous.domainTls.primaryDomain !== primaryDomain ||
      previous.identityProvider.feishuEnabled !== identityProvider.feishu.enabled ||
      (previous.identityProvider.feishuStatus === 'disabled') === identityProvider.feishu.enabled
    ) {
      await platform.updateSettings({
        actorId,
        requestId,
        payload: {
          identityProvider: {
            keycloakIssuer: identityProvider.issuer,
            feishuEnabled: identityProvider.feishu.enabled,
            feishuStatus: !identityProvider.feishu.enabled
              ? 'disabled'
              : providerChanged || previous.identityProvider.feishuStatus === 'disabled'
                ? 'configured'
                : previous.identityProvider.feishuStatus,
          },
          domainTls: { primaryDomain },
        },
      });
      changed = true;
    }
    const ensureConnector = identityProvider.feishu.enabled
      ? deps.ensureFeishu
      : identityProvider.slack?.enabled
        ? deps.ensureSlack
        : undefined;
    const accountIntegrationBootstrapped = await ensureConnector?.(database, orgId);
    if (accountIntegrationBootstrapped) changed = true;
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
    return { plan, changed, accountIntegrationBootstrapped, ...(totpUri ? { totpUri } : {}) };
  });
}
