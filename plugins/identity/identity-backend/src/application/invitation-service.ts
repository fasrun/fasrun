import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, isId, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  acceptInvitation,
  invitationInput,
  tenantGrant,
  type BuiltInRoleCode,
  type DirectoryCandidate,
  type InvitationPreview,
  type Member,
} from '@fasrun/plugin-identity-common';
import {
  invitationStore,
  invitationTransaction,
  type InviteRow,
  type InvitationStore,
} from '../infrastructure/invitation-repository.js';
import type { KeycloakAdminClient } from '../infrastructure/keycloak-admin.js';
export interface Manager {
  orgId: string;
  actorId: string;
  requestId: string;
  admin: boolean;
  teams: string[];
}
export interface MembershipOptions {
  database: OrgScopedDatabaseService;
  audit: AuditService;
  keycloak?: KeycloakAdminClient | undefined;
  candidates: (org: string, provider: 'feishu' | 'slack') => Promise<DirectoryCandidate[]>;
  send: (email: string, path: string) => Promise<void>;
  subject: (orgId: string, email: string) => Promise<string | undefined>;
}
export function denied(): never {
  throw new FasrunError(ErrorCodes.FORBIDDEN, '无权操作该组织、团队或角色');
}
function invalid(): never {
  throw new FasrunError(ErrorCodes.CONFLICT, '邀请已失效或不可用');
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const secret = (org: string) => org + '.' + randomBytes(32).toString('base64url');
const path = (token: string) => '/invite/accept?token=' + encodeURIComponent(token);
function status(row: InviteRow) {
  return row.status === 'pending' && row.expiresAt.getTime() <= Date.now()
    ? 'expired'
    : (row.status as InvitationPreview['status']);
}
function summary(row: InviteRow) {
  const {
    id,
    teamIds,
    email,
    source,
    roleCode,
    expiresAt,
    maxUses,
    usedCount,
    allowedDomains,
    createdAt,
    lastSentAt,
    inviteeName,
    externalProvider,
  } = row;
  return {
    id,
    teamIds,
    email,
    source,
    roleCode,
    expiresAt,
    maxUses,
    usedCount,
    allowedDomains,
    createdAt,
    lastSentAt,
    inviteeName,
    externalProvider,
    status: status(row),
  };
}
export function authorizeGrant(m: Manager, teamIds: string[], role: string) {
  if (role.startsWith('platform_') || m.orgId === PLATFORM_ORG_ID) denied();
  if (
    !m.admin &&
    (!['member', 'viewer'].includes(role) || !teamIds.length || teamIds.some((t) => !m.teams.includes(t)))
  )
    denied();
  if (role === 'team_lead' && !teamIds.length) denied();
}
export async function grant(
  store: InvitationStore,
  m: Manager,
  id: string,
  roleCode: BuiltInRoleCode,
  teamIds: string[],
) {
  authorizeGrant(m, teamIds, roleCode);
  const current = await store.directory.listTeamsForMember(m.orgId, id);
  for (const teamId of teamIds)
    if (!current.some((t) => t.id === teamId))
      await store.directory.addMemberToTeam({ orgId: m.orgId, memberId: id, teamId, createdBy: m.actorId });
  const local =
    teamIds.length > 0 &&
    !['org_admin', 'security_admin', 'budget_admin', 'operator', 'env_template_admin'].includes(roleCode);
  for (const scopeRefId of local ? teamIds : [m.orgId])
    await store.roles.insertRoleAssignment({
      orgId: m.orgId,
      memberId: id,
      roleCode,
      scopeType: local ? 'team' : 'organization',
      scopeRefId,
      createdBy: m.actorId,
    });
}
export function createInvitationService(o: MembershipOptions) {
  const kc = o.keycloak;
  const audit = (m: Manager, event: string, fields: Record<string, unknown>) =>
    o.audit.record({ orgId: m.orgId, actorId: m.actorId, requestId: m.requestId }, 'identity.' + event, fields);
  async function validate(store: InvitationStore, m: Manager, teams: string[], role: string) {
    authorizeGrant(m, teams, role);
    const org = await store.directory.getOrganization(m.orgId);
    if (!org || org.deactivatedAt || org.archivedAt) denied();
    const active = (await store.directory.listTeams(m.orgId)).filter((t) => teams.includes(t.id) && !t.deactivatedAt);
    if (active.length !== teams.length) denied();
    return { org, team: active[0] };
  }
  async function ensure(
    store: InvitationStore,
    m: Manager,
    id: string,
    email: string,
    name: string,
    teams: string[],
    role: string,
    external?: { provider: string; subject: string },
  ) {
    const { org, team } = await validate(store, m, teams, role);
    if (!kc) return o.subject(m.orgId, email);
    const sub = await kc.ensureUser({
      email,
      name,
      orgId: org.id,
      orgName: org.name,
      orgSlug: org.slug,
      memberId: id,
      roleCode: role,
      ...(team ? { teamId: team.id, teamName: team.name } : {}),
    });
    if (external && (external.provider === 'feishu' || external.provider === 'slack'))
      await kc.linkFederatedIdentity(sub, external.provider, external.subject);
    return sub;
  }
  async function deliver(row: InviteRow, token: string) {
    if (row.email) {
      try {
        await o.send(row.email, path(token));
        return { ...summary(row), delivery: 'sent' };
      } catch {
        return { ...summary(row), delivery: 'failed', acceptUrl: path(token) };
      }
    }
    return { ...summary(row), acceptUrl: path(token) };
  }
  async function create(m: Manager, body: unknown, first?: Member) {
    const input = invitationInput.parse(body);
    const { roleCode, teamIds, source } = input;
    authorizeGrant(m, teamIds, roleCode);
    const store = invitationStore(o.database, m.orgId);
    await validate(store, m, teamIds, roleCode);
    if (source === 'directory') {
      for (const provider of new Set(input.directoryEntries.map((d) => d.externalProvider))) {
        const real = await o.candidates(m.orgId, provider);
        for (const item of input.directoryEntries.filter((d) => d.externalProvider === provider))
          if (!real.some((c) => c.externalUserId === item.externalUserId && c.email === item.email)) denied();
      }
    }
    const emails =
      source === 'directory' ? input.directoryEntries.map((d) => d.email) : source === 'link' ? [null] : input.emails;
    const items = [];
    for (const email of new Set(emails)) {
      const existing = email ? await store.directory.findMemberByEmail(m.orgId, email) : undefined;
      if (existing && existing.id !== first?.id) {
        const code = existing.deactivatedAt ? 'identity.member_deactivated' : 'identity.member_exists';
        if (existing.deactivatedAt && emails.length === 1)
          throw new FasrunError(ErrorCodes.CONFLICT, '成员已离职，请由组织管理员重新激活', {
            problemCode: code,
            memberId: existing.id,
          });
        items.push({ email, code });
        continue;
      }
      const entry = source === 'directory' ? input.directoryEntries.find((c) => c.email === email) : undefined;
      const token = secret(m.orgId),
        id = newId('inv');
      const inviteeName = entry?.name ?? first?.name ?? input.inviteeName ?? null;
      if (first && kc) await ensure(store, m, first.id, first.email, first.name, teamIds, roleCode);
      if (entry)
        await ensure(store, m, 'mem_' + id.slice(4), entry.email, entry.name, teamIds, roleCode, {
          provider: entry.externalProvider,
          subject: entry.externalUserId,
        });
      const row = await store.insert({
        orgId: m.orgId,
        id,
        email,
        inviteeName,
        source,
        teamIds,
        roleCode,
        externalProvider: entry?.externalProvider ?? null,
        externalUserId: entry?.externalUserId ?? null,
        tokenHash: digest(token),
        maxUses: source === 'link' ? input.maxUses : 1,
        allowedDomains: source === 'link' ? input.allowedDomains : [],
        invitedBy: m.actorId,
        createdBy: m.actorId,
        lastSentAt: email ? new Date() : null,
        expiresAt: new Date(Date.now() + 3600000 * input.expiresInHours),
        acceptedMemberId: first?.id ?? null,
      });
      await audit(m, 'invitation_created', { id, teamIds, roleCode, source });
      items.push(await deliver(row, token));
    }
    return { items };
  }
  async function resolve(store: InvitationStore, token: string) {
    const hash = digest(token);
    const row = await store.find('tokenHash', hash);
    if (!row || !timingSafeEqual(Buffer.from(row.tokenHash, 'hex'), Buffer.from(hash, 'hex'))) invalid();
    const parent = row.parentId ? await store.find('id', row.parentId) : undefined;
    if (row.parentId && !parent) invalid();
    return { row, parent, state: parent && status(parent) !== 'pending' ? status(parent) : status(row) };
  }
  function target(token: string) {
    const orgId = token.split('.')[0];
    if (!orgId || !isId('org', orgId) || orgId === PLATFORM_ORG_ID) invalid();
    return orgId;
  }
  return {
    create,
    audit,
    validate,
    ensure,
    async list(m: Manager) {
      const rows = await invitationStore(o.database, m.orgId).list();
      return {
        items: rows
          .filter((r) => !r.parentId && (m.admin || r.teamIds.some((id) => m.teams.includes(id))))
          .map((r) => ({
            ...summary(r),
            canManage:
              m.admin || (['member', 'viewer'].includes(r.roleCode) && r.teamIds.every((t) => m.teams.includes(t))),
          }))
          .reverse(),
      };
    },
    async change(m: Manager, id: string, resend: boolean) {
      const token = secret(m.orgId);
      const updated = await invitationTransaction(o.database, m.orgId, async (store) => {
        const row = await store.find('id', id);
        if (!row || row.parentId) invalid();
        authorizeGrant(m, row.teamIds, row.roleCode);
        if (!['pending', 'expired'].includes(status(row))) invalid();
        if (resend) {
          await validate(store, m, row.teamIds, row.roleCode);
          if (!row.email || Date.now() - (row.lastSentAt?.getTime() ?? 0) < 60000)
            throw new FasrunError(ErrorCodes.CONFLICT, '请在 60 秒后重发邮箱邀请');
        }
        const result = await store.update(
          id,
          resend
            ? {
                status: 'pending',
                tokenHash: digest(token),
                expiresAt: new Date(Date.now() + 604800000),
                lastSentAt: new Date(),
              }
            : { status: 'revoked' },
        );
        await audit(m, resend ? 'invitation_resent' : 'invitation_revoked', { id });
        return result;
      });
      return resend ? deliver(updated, token) : summary(updated);
    },
    async preview(token: string): Promise<InvitationPreview> {
      const orgId = target(token);
      return invitationTransaction(o.database, orgId, async (s) => {
        const { row, state } = await resolve(s, token);
        const org = await s.directory.getOrganization(orgId);
        if (!org || org.deactivatedAt || org.archivedAt) invalid();
        const teamNames = (await s.directory.listTeams(orgId))
          .filter((t) => row.teamIds.includes(t.id) && !t.deactivatedAt)
          .map((t) => t.name);
        return {
          organizationName: org.name,
          teamNames,
          roleCode: row.roleCode,
          status: teamNames.length === row.teamIds.length ? state : 'revoked',
          maskedEmail: row.email?.replace(/^(.).*@/, '$1***@') ?? null,
          allowedDomains: row.allowedDomains,
          loginMethods: row.externalProvider ? [row.externalProvider] : kc ? ['email', 'SSO'] : ['SSO'],
        };
      });
    },
    async accept(input: unknown, session?: Member) {
      const { token, email: provided, name } = acceptInvitation.parse(input),
        orgId = target(token);
      const result = await invitationTransaction(o.database, orgId, async (s) => {
        const { row, parent, state } = await resolve(s, token);
        if (state !== 'pending') invalid();
        if (session && row.email && session.email.toLowerCase() !== row.email) denied();
        const email = provided ?? row.email ?? session?.email.toLowerCase();
        if (
          !email ||
          (row.email && row.email !== email) ||
          (row.allowedDomains.length && !row.allowedDomains.includes(email.split('@')[1]!))
        )
          denied();
        const trusted = session && session.email.trim().toLowerCase() === email ? session.externalSubject : null;
        const { roleCode, teamIds } = tenantGrant.parse(row);
        const m = { orgId, actorId: row.invitedBy, requestId: newId('req'), admin: true, teams: teamIds };
        await validate(s, m, teamIds, roleCode);
        const existing = await s.directory.findMemberByEmail(orgId, email);
        if (existing && (existing.deactivatedAt || existing.id !== row.acceptedMemberId || !row.email)) invalid();
        // A shared URL alone proves no ownership of a corporate mailbox. Send a single-use child grant.
        if (!row.email && !trusted) {
          const recent = (await s.list()).filter(
            (i) => i.parentId === row.id && Date.now() - i.createdAt.getTime() < 60000,
          );
          if (recent.length >= 20 || recent.some((i) => i.email === email))
            throw new FasrunError(ErrorCodes.CONFLICT, '请稍后再试');
          const proof = secret(orgId);
          const child = await s.insert({
            orgId,
            id: newId('inv'),
            parentId: row.id,
            source: 'email',
            email,
            teamIds,
            roleCode,
            inviteeName: name ?? null,
            tokenHash: digest(proof),
            invitedBy: m.actorId,
            createdBy: m.actorId,
            lastSentAt: new Date(),
            expiresAt: new Date(Math.min(row.expiresAt.getTime(), Date.now() + 1800000)),
          });
          try {
            await o.send(email, path(proof));
          } catch {
            throw new FasrunError(ErrorCodes.CONFLICT, '验证邮件无法发送，请联系管理员检查发信配置');
          }
          await audit(m, 'invitation_verification_sent', { id: child.id, parentId: row.id });
          return { verificationRequired: true };
        }
        const id = existing?.id ?? 'mem_' + row.id.slice(4),
          display = name ?? row.inviteeName ?? session?.name ?? email.split('@')[0]!;
        const sub =
          trusted ??
          (await ensure(
            s,
            m,
            id,
            email,
            display,
            teamIds,
            roleCode,
            row.externalProvider && row.externalUserId
              ? { provider: row.externalProvider, subject: row.externalUserId }
              : undefined,
          ));
        if (sub) {
          const linked = await s.directory.findMemberBySubject(orgId, sub);
          if (linked && linked.id !== id) denied();
        }
        if (existing) {
          if (sub) await s.directory.updateMemberExternalSubject(orgId, id, sub);
        } else
          await s.directory.createMember({
            id,
            orgId,
            email,
            name: display,
            source: 'invite',
            externalSubject: sub ?? null,
            createdBy: m.actorId,
          });
        await grant(s, m, id, roleCode, teamIds);
        if (row.externalProvider && row.externalUserId) {
          const old = await s.directory.findExternalAccountLink(orgId, row.externalProvider, row.externalUserId);
          if (old?.memberId && old.memberId !== id) denied();
          await s.directory.upsertExternalAccountLink({
            orgId,
            memberId: id,
            provider: row.externalProvider,
            externalUserId: row.externalUserId,
            status: 'linked',
            createdBy: m.actorId,
          });
        }
        for (const r of parent ? [row, parent] : [row]) {
          const count = r.usedCount + 1;
          if (count > r.maxUses || status(r) !== 'pending') invalid();
          await s.update(r.id, {
            usedCount: count,
            status: count >= r.maxUses ? 'accepted' : 'pending',
            acceptedMemberId: id,
          });
        }
        await audit({ ...m, actorId: id }, 'invitation_accepted', {
          id: row.id,
          parentId: row.parentId,
          memberId: id,
          teamIds,
          roleCode,
          invitedBy: row.invitedBy,
        });
        return { memberId: id, orgId, loginReady: !!sub, setup: !trusted && !row.externalProvider ? sub : undefined };
      });
      if ('verificationRequired' in result) return result;
      let setupSent = false;
      if (result.setup && kc) {
        try {
          await kc.sendSetupPasswordEmail(result.setup);
          setupSent = true;
        } catch {
          /* Membership is committed. Recovery is available on the login screen. */
        }
      }
      return { orgId, memberId: result.memberId, loginReady: result.loginReady, setupSent };
    },
  };
}
