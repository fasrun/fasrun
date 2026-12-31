import { isPlatformRole, type PlatformRole } from '@fasrun/plugin-identity-common';
import { checkPlatformRole, platformGrant, platformAssignment } from './platform-grants.js';
import { teamDepartments } from '../infrastructure/team-department-repository.js';
import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, isId, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  organizationOnlyRoles,
  teamOnlyRoles,
  acceptInvitation,
  invitationInput,
  isTeamInviteLink,
  TEAM_INVITE_LINK,
  DEFAULT_INVITATION_HOURS,
  tenantGrant,
  type BuiltInRoleCode,
  type DirectoryCandidate,
  type InvitationPreview,
  type InvitationInput,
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
  teamInviteKeys?: readonly Buffer[];
  onAccepted?: (orgId: string, memberId: string) => Promise<void>;
  sendFeishuInvite?: (orgId: string, openId: string, path: string) => Promise<void>;

  database: OrgScopedDatabaseService;
  audit: AuditService;
  keycloak?: KeycloakAdminClient | undefined;
  candidates: (
    org: string,
    provider: 'feishu' | 'slack',
  ) => Promise<
    (DirectoryCandidate & {
      realmMatched?: boolean;
      active?: boolean;
      partial?: boolean;
      departmentPath?: { id: string; name: string }[];
    })[]
  >;
  send: (email: string, path: string, orgId: string) => Promise<void>;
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
    roleCodes: row.roleCodes,
    departmentId: row.departmentId,
    teamCount: row.teamIds.length,
    status: status(row),
  };
}
export const delegated = new Set(['member', 'viewer', 'requirement_reviewer', 'design_reviewer', 'merge_approver']);
export function authorizeGrant(m: Manager, teamIds: string[], role: string) {
  if (role === 'machine_owner' || role.startsWith('platform_') || m.orgId === PLATFORM_ORG_ID) denied();
  if (!m.admin && (!delegated.has(role) || !teamIds.length || teamIds.some((t) => !m.teams.includes(t)))) denied();
  if (teamOnlyRoles.has(role) && !teamIds.length) denied();
}
export async function grant(
  store: InvitationStore,
  m: Manager,
  id: string,
  roleCode: BuiltInRoleCode,
  teamIds: string[],
  roleCodes: BuiltInRoleCode[] = [roleCode],
  departmentId?: string | null,
) {
  for (const role of roleCodes) authorizeGrant(m, teamIds, role);
  await validateDepartment(store, m, teamIds, departmentId);
  const current = await store.directory.listTeamsForMember(m.orgId, id);
  for (const teamId of teamIds)
    if (!current.some((t) => t.id === teamId))
      await store.directory.addMemberToTeam({ orgId: m.orgId, memberId: id, teamId, createdBy: m.actorId });
  for (const roleCode of roleCodes) {
    const local = !organizationOnlyRoles.has(roleCode);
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
  if (departmentId) await teamDepartments(store.db, m.orgId, teamIds[0]!).assign(departmentId, [id], m.actorId);
}
export async function validateDepartment(
  s: InvitationStore,
  m: Manager,
  teamIds: string[],
  departmentId?: string | null,
) {
  if (!departmentId) return;
  if (
    teamIds.length !== 1 ||
    !(await teamDepartments(s.db, m.orgId, teamIds[0]!).read()).departments.some((d) => d.id === departmentId)
  )
    denied();
}
export function createInvitationService(o: MembershipOptions) {
  const kc = o.keycloak;
  // Reset issues a new invitation ID. Reopening one team link never rotates
  // its token, extends its lifetime or creates another usage counter.
  const keys = o.teamInviteKeys?.length ? o.teamInviteKeys : [randomBytes(32)];
  function teamToken(orgId: string, id: string, teamId: string, key = keys[0]!) {
    const signature = createHmac('sha256', key)
      .update(JSON.stringify([orgId, id, teamId]))
      .digest('base64url');
    return orgId + '.' + id + '.' + signature;
  }
  const audit = (m: Manager, event: string, fields: Record<string, unknown>) =>
    o.audit.record({ orgId: m.orgId, actorId: m.actorId, requestId: m.requestId }, 'identity.' + event, fields);
  async function validate(store: InvitationStore, m: Manager, teams: string[], role: string) {
    if (m.orgId === PLATFORM_ORG_ID) {
      if (!m.admin || teams.length || !isPlatformRole(role)) denied();
    } else authorizeGrant(m, teams, role);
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
    if (!kc) return { id: await o.subject(m.orgId, email), created: false, linked: false };
    const account = await kc.ensureUser({
      email,
      name,
      orgId: org.id,
      orgName: org.name,
      orgSlug: org.slug,
      memberId: id,
      roleCode: role,
      ...(team ? { teamId: team.id, teamName: team.name } : {}),
    });
    if (external && (external.provider === 'feishu' || external.provider === 'slack')) {
      const local = await store.directory.getMemberById(m.orgId, id);
      if (account.created || local?.externalSubject === account.id) {
        // Re-check against the current connector, never trust the issuer's request fields.
        const candidates = await o.candidates(m.orgId, external.provider);
        if (
          candidates.some(
            (c) => c.active !== false && c.realmMatched && c.externalUserId === external.subject && c.email === email,
          )
        ) {
          await kc.linkFederatedIdentity(account.id, external.provider, external.subject, m.orgId);
          return { ...account, linked: true };
        }
      }
    }
    return { ...account, linked: false };
  }
  async function deliver(row: InviteRow, token: string) {
    if (row.externalProvider === 'feishu' && row.externalUserId && o.sendFeishuInvite) {
      try {
        await o.sendFeishuInvite(row.orgId, row.externalUserId, path(token));
      } catch {
        await o.audit.record(
          { orgId: row.orgId, actorId: row.invitedBy, requestId: newId('req') },
          'identity.feishu_invitation_failed',
          { invitationId: row.id },
        );
      }
    }

    if (row.email) {
      try {
        await o.send(row.email, path(token), row.orgId);
      } catch {
        return { ...summary(row), delivery: 'failed', acceptUrl: path(token) };
      }
      const lastSentAt = new Date();
      await invitationStore(o.database, row.orgId).markSent(row, lastSentAt);
      return { ...summary(row), lastSentAt, delivery: 'sent' };
    }
    return { ...summary(row), acceptUrl: path(token) };
  }
  // An administrator invitation always targets one existing directory entry.
  // Rotation and acceptance take the same organization membership lock.
  async function issueBound(s: InvitationStore, m: Manager, member: Member, roleCode: PlatformRole | 'org_admin') {
    const { orgId, actorId } = m;
    const token = secret(orgId);
    for (const old of await s.list()) {
      if (old.status === 'pending' && old.acceptedMemberId === member.id && old.email === member.email) {
        await s.update(old.id, { status: 'revoked' });
      }
    }
    const row = await s.insert({
      id: newId('inv'),
      orgId,
      source: 'email',
      email: member.email,
      inviteeName: member.name,
      acceptedMemberId: member.id,
      roleCode,
      roleCodes: [roleCode],
      teamIds: [],
      tokenHash: digest(token),
      maxUses: 1,
      expiresAt: new Date(Date.now() + 3600000 * DEFAULT_INVITATION_HOURS),
      invitedBy: actorId,
      createdBy: actorId,
    });
    return { row, token };
  }
  async function invitePlatformMember(m: Manager, input: { email: string; name: string; roleCode: PlatformRole }) {
    if (m.orgId !== PLATFORM_ORG_ID || !m.admin) denied();
    const { row, token, member } = await invitationTransaction(o.database, m.orgId, async (s) => {
      await validate(s, m, [], input.roleCode);
      const member =
        (await s.directory.findMemberByEmail(m.orgId, input.email)) ??
        (await s.directory.createMember({
          orgId: m.orgId,
          name: input.name,
          email: input.email,
          source: 'invite',
          createdBy: m.actorId,
        }));
      await checkPlatformRole(s, member.id, input.roleCode);
      return { member, ...(await issueBound(s, m, member, input.roleCode)) };
    });
    await audit(m, 'platform_member_invited', { memberId: member.id, roleCode: input.roleCode, invitationId: row.id });
    await deliver(row, token);
    return {
      member: { id: member.id, name: member.name, email: member.email },
      invitation: summary(row),
      acceptUrl: path(token),
    };
  }
  async function resendAdmin(m: Manager, member: Member) {
    if (!m.admin || m.orgId === PLATFORM_ORG_ID || member.orgId !== m.orgId) denied();
    const { row, token } = await invitationTransaction(o.database, m.orgId, async (s) => {
      const org = await s.directory.getOrganization(m.orgId);
      const current = await s.directory.getMemberById(m.orgId, member.id);
      if (
        !org ||
        org.archivedAt ||
        !current ||
        current.deactivatedAt ||
        current.suspended ||
        current.email !== member.email ||
        !(await s.roles.listActiveRoleAssignments(m.orgId, member.id)).some(
          (r) => r.roleCode === 'org_admin' && r.scopeType === 'organization' && r.scopeRefId === m.orgId,
        )
      )
        denied();
      return issueBound(s, m, current, 'org_admin');
    });
    return { items: [{ ...(await deliver(row, token)), acceptUrl: path(token) }] };
  }
  async function create(m: Manager, body: unknown, first?: Member) {
    const input = invitationInput.parse(body);
    if (isTeamInviteLink(input)) return invitationTransaction(o.database, m.orgId, (store) => issue(store, m, input));
    return issue(invitationStore(o.database, m.orgId), m, input, first);
  }
  async function issue(store: InvitationStore, m: Manager, input: InvitationInput, first?: Member) {
    const { roleCode, roleCodes, teamIds, source } = input;
    for (const role of roleCodes) authorizeGrant(m, teamIds, role);
    await validate(store, m, teamIds, roleCode);
    await validateDepartment(store, m, teamIds, input.departmentId);
    // Both create and reset hold the same membership lock until the replacement is inserted.
    if (isTeamInviteLink(input)) {
      for (const old of await store.pendingLinks(teamIds[0]!)) {
        if (old.parentId || old.email || !isTeamInviteLink(old)) continue;
        await store.update(old.id, { status: 'revoked' });
        await audit(m, 'invitation_revoked', { id: old.id });
      }
    }
    if (source === 'directory') {
      for (const provider of new Set(input.directoryEntries.map((d) => d.externalProvider))) {
        const real = await o.candidates(m.orgId, provider);
        for (const item of input.directoryEntries.filter((d) => d.externalProvider === provider))
          if (
            !real.some((c) => c.active !== false && c.externalUserId === item.externalUserId && c.email === item.email)
          )
            denied();
      }
    }
    const emails =
      source === 'directory' ? input.directoryEntries.map((d) => d.email) : source === 'link' ? [null] : input.emails;
    const items = [];
    for (const email of new Set(emails)) {
      const existing = email ? await store.directory.findMemberByEmail(m.orgId, email) : undefined;
      if (existing && existing.id !== first?.id) {
        const departed = existing.deactivatedAt && !existing.suspended;
        const code = departed ? 'identity.member_deactivated' : 'identity.member_exists';
        if (departed && emails.length === 1)
          throw new FasrunError(ErrorCodes.CONFLICT, '成员已离职，请由组织管理员重新激活', {
            problemCode: code,
            memberId: existing.id,
          });
        items.push({ email, code, ...(departed ? { memberId: existing.id } : {}) });
        continue;
      }
      const entry = source === 'directory' ? input.directoryEntries.find((c) => c.email === email) : undefined;
      const id = newId('inv');
      const token = isTeamInviteLink(input) ? teamToken(m.orgId, id, teamIds[0]!) : secret(m.orgId);
      const inviteeName = entry?.name ?? first?.name ?? input.inviteeName ?? null;
      let setupFailed = false;
      if (first && kc) {
        try {
          const account = await ensure(store, m, first.id, first.email, first.name, teamIds, roleCode);
          if (account.id) {
            if (!account.created) await kc.enrollOrganization(account.id, m.orgId, first.email);
            await store.directory.updateMemberExternalSubject(m.orgId, first.id, account.id);
            if (account.created) await kc.sendSetupPasswordEmail(account.id);
          }
        } catch {
          setupFailed = true;
          await audit(m, 'invitation_provisioning_failed', { memberId: first.id, id });
        }
      }
      const row = await store.insert({
        orgId: m.orgId,
        id,
        email,
        inviteeName,
        source,
        teamIds,
        roleCode,
        roleCodes,
        departmentId: input.departmentId ?? null,
        externalProvider: entry?.externalProvider ?? null,
        externalUserId: entry?.externalUserId ?? null,
        tokenHash: digest(token),
        maxUses: source === 'link' ? input.maxUses : 1,
        allowedDomains: source === 'link' ? input.allowedDomains : [],
        invitedBy: m.actorId,
        createdBy: m.actorId,
        lastSentAt: null,
        expiresAt: new Date(Date.now() + 3600000 * input.expiresInHours),
        acceptedMemberId: first?.id ?? null,
      });
      await audit(m, 'invitation_created', { id, teamIds, roleCode, roleCodes, source });
      const receipt = await deliver(row, token);
      items.push(setupFailed ? { ...receipt, setupSent: false, acceptUrl: path(token) } : receipt);
    }
    return { items };
  }
  async function resolve(store: InvitationStore, token: string, readOnly = false) {
    const find = readOnly ? store.findReadOnly : store.find;
    const hash = digest(token);
    let row = await find('tokenHash', hash);
    if (!row) {
      // Legacy links only stored a digest. Accept a signed URL for that same
      // row alongside the original URL, with identical revocation semantics.
      const [orgId, id, signature, extra] = token.split('.');
      if (!orgId || !id || !isId('inv', id) || signature?.length !== 43 || extra !== undefined) invalid();
      const candidate = await find('id', id);
      if (
        !candidate ||
        candidate.orgId !== orgId ||
        candidate.parentId ||
        candidate.email ||
        !isTeamInviteLink(candidate)
      )
        invalid();
      if (
        !keys.some((key) =>
          timingSafeEqual(
            Buffer.from(digest(teamToken(orgId, id, candidate.teamIds[0]!, key)), 'hex'),
            Buffer.from(hash, 'hex'),
          ),
        )
      )
        invalid();
      row = candidate;
    } else if (!timingSafeEqual(Buffer.from(row.tokenHash, 'hex'), Buffer.from(hash, 'hex'))) invalid();
    const parent = row.parentId ? await find('id', row.parentId) : undefined;
    if (row.parentId && !parent) invalid();
    return { row, parent, state: parent && status(parent) !== 'pending' ? status(parent) : status(row) };
  }
  function target(token: string) {
    const orgId = token.split('.')[0];
    if (!orgId || !isId('org', orgId)) invalid();
    return orgId;
  }
  return {
    create,
    invitePlatformMember,
    resendAdmin,
    audit,
    validate,
    ensure,
    async list(m: Manager) {
      const rows = await invitationStore(o.database, m.orgId).list();
      return {
        items: rows
          .filter(
            (r) =>
              !r.parentId &&
              (m.admin ||
                ([r.roleCode, ...r.roleCodes].every((code) => delegated.has(code)) &&
                  r.teamIds.length > 0 &&
                  r.teamIds.some((id) => m.teams.includes(id)))),
          )
          .map((r) => ({
            ...summary(r),
            ...(m.admin ? { invitedBy: r.invitedBy, acceptedMemberId: r.acceptedMemberId } : {}),
            teamIds: m.admin ? r.teamIds : r.teamIds.filter((t) => m.teams.includes(t)),
            canManage:
              m.admin ||
              ([r.roleCode, ...r.roleCodes].every((code) => delegated.has(code)) &&
                r.teamIds.every((t) => m.teams.includes(t))),
          }))
          .reverse(),
      };
    },
    async readLink(m: Manager, id: string) {
      const store = invitationStore(o.database, m.orgId);
      const row = await store.findReadOnly('id', id);
      if (
        !row ||
        row.parentId ||
        row.email ||
        !isTeamInviteLink(row) ||
        status(row) !== 'pending' ||
        row.usedCount >= row.maxUses
      )
        invalid();
      await validate(store, m, row.teamIds, row.roleCode);
      return { acceptUrl: path(teamToken(m.orgId, row.id, row.teamIds[0]!)) };
    },
    async resetLink(m: Manager, id: string) {
      return invitationTransaction(o.database, m.orgId, async (store) => {
        const row = await store.find('id', id);
        if (
          !row ||
          row.parentId ||
          row.email ||
          !isTeamInviteLink(row) ||
          !['pending', 'expired', 'accepted'].includes(status(row))
        )
          invalid();
        authorizeGrant(m, row.teamIds, row.roleCode);
        // Revoke the parent as well as invalidating any outstanding email verification links.
        await store.update(id, { status: 'revoked' });
        const result = await issue(
          store,
          m,
          invitationInput.parse({ source: 'link', teamIds: row.teamIds, ...TEAM_INVITE_LINK }),
        );
        await audit(m, 'invitation_revoked', { id });
        return result;
      });
    },
    async change(m: Manager, id: string, resend: boolean) {
      const token = secret(m.orgId);
      const updated = await invitationTransaction(o.database, m.orgId, async (store) => {
        const row = await store.find('id', id);
        if (!row || row.parentId) invalid();
        for (const role of [row.roleCode, ...row.roleCodes]) authorizeGrant(m, row.teamIds, role);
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
      const s = invitationStore(o.database, orgId);
      const { row, state } = await resolve(s, token, true);
      const org = await s.directory.getOrganization(orgId);
      if (!org || org.deactivatedAt || org.archivedAt) invalid();
      const teamNames = (await s.directory.listTeams(orgId))
        .filter((t) => row.teamIds.includes(t.id) && !t.deactivatedAt)
        .map((t) => t.name);
      return {
        organizationName: org.name,
        teamNames,
        roleCode: row.roleCode,
        roleCodes: row.roleCodes,
        status: teamNames.length === row.teamIds.length ? state : 'revoked',
        maskedEmail: row.email?.replace(/^(.).*@/, '$1***@') ?? null,
        allowedDomains: row.allowedDomains,
        loginMethods: row.externalProvider ? [row.externalProvider] : kc ? ['email', 'SSO'] : ['SSO'],
      };
    },
    // An imported subject or an unredeemed invitation is not proof of ownership.
    async enrollInvitedSession(orgId: string, memberId: string, verifiedSubject: string) {
      if (!kc) return;
      const store = invitationStore(o.database, orgId);
      const member = await store.directory.getMemberById(orgId, memberId);
      if (!member || member.deactivatedAt || member.source !== 'invite' || member.externalSubject !== verifiedSubject)
        return;
      if (await store.hasAcceptedInvitation(memberId))
        await kc.enrollOrganization(verifiedSubject, orgId, member.email);
    },
    async accept(input: unknown, session?: Member) {
      const { token, email: provided, name } = acceptInvitation.parse(input),
        orgId = target(token);
      const result = await invitationTransaction(o.database, orgId, async (s) => {
        const { row, parent, state } = await resolve(s, token);
        if (state !== 'pending') invalid();
        if (session && (row.email ?? provided) && session.email.trim().toLowerCase() !== (row.email ?? provided))
          throw new FasrunError(ErrorCodes.FORBIDDEN, '当前浏览器已登录其他账号，请先退出或使用无痕窗口打开邀请链接');
        const email = provided ?? row.email ?? session?.email.toLowerCase();
        if (
          !email ||
          (row.email && row.email !== email) ||
          (row.allowedDomains.length && !row.allowedDomains.includes(email.split('@')[1]!))
        )
          denied();
        const trusted = session && session.email.trim().toLowerCase() === email ? session.externalSubject : null;
        const { roleCode, roleCodes, teamIds } = tenantGrant.parse(row);
        const m = { orgId, actorId: row.invitedBy, requestId: newId('req'), admin: true, teams: teamIds };
        await validate(s, m, teamIds, roleCode);
        const existing = await s.directory.findMemberByEmail(orgId, email);
        if (orgId === PLATFORM_ORG_ID) {
          if (
            !existing ||
            !row.email ||
            row.source !== 'email' ||
            row.parentId ||
            row.externalProvider ||
            row.departmentId ||
            row.maxUses !== 1 ||
            roleCodes.length !== 1 ||
            !isPlatformRole(roleCode) ||
            (trusted && existing.externalSubject && trusted !== existing.externalSubject)
          )
            invalid();
          const inviter = await s.directory.getMemberById(orgId, row.invitedBy);
          if (
            !inviter ||
            inviter.deactivatedAt ||
            inviter.suspended ||
            !(await s.roles.listActiveRoleAssignments(orgId, row.invitedBy)).some(
              (r) => platformAssignment(r) && r.roleCode === 'platform_admin',
            )
          )
            invalid();
        }
        if (existing && (existing.deactivatedAt || existing.id !== row.acceptedMemberId || !row.email)) invalid();
        // A shared URL alone proves no ownership of a corporate mailbox. Send a single-use child grant.
        if (!row.email && !trusted) {
          const recent = (await s.list()).filter(
            (i) => i.parentId === row.id && Date.now() - i.createdAt.getTime() < 60000,
          );
          if (recent.length >= 20 || recent.some((i) => i.status !== 'revoked' && i.email === email))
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
            roleCodes,
            departmentId: row.departmentId,
            inviteeName: name ?? null,
            tokenHash: digest(proof),
            invitedBy: m.actorId,
            createdBy: m.actorId,
            lastSentAt: null,
            expiresAt: new Date(Math.min(row.expiresAt.getTime(), Date.now() + 1800000)),
          });
          return { verificationRequired: true as const, proof, email, child, m };
        }
        const id = existing?.id ?? newId('mem'),
          display = name ?? row.inviteeName ?? session?.name ?? email.split('@')[0]!;
        const sub = trusted ?? existing?.externalSubject;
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
        // Invitations archived before cleanup was introduced may still refer
        // to an archived department. Foreign/missing IDs still fail validation.
        const archived =
          row.departmentId &&
          teamIds.length === 1 &&
          (await teamDepartments(s.db, orgId, teamIds[0]!).isArchived(row.departmentId));
        if (orgId === PLATFORM_ORG_ID) {
          if (!isPlatformRole(roleCode)) denied();
          const assignment = await platformGrant(s, m.actorId, { memberId: id, roleCode });
          await audit(m, 'platform_role_assigned', {
            assignmentId: assignment.id,
            memberId: id,
            roleCode,
            invitationId: row.id,
          });
        } else await grant(s, m, id, roleCode, teamIds, roleCodes, archived ? null : row.departmentId);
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
          roleCodes,
          invitedBy: row.invitedBy,
        });
        return {
          memberId: id,
          sub,
          retrySetup:
            !!existing && !trusted && (roleCode === 'org_admin' || orgId === PLATFORM_ORG_ID) && !row.externalProvider,
          email,
          display,
          teamIds,
          roleCode,
          row,
          m,
          verificationRequired: false as const,
        };
      });
      // Never hold the organization's write lock while waiting for SMTP, an IdP or directory IO.
      if (result.verificationRequired) {
        const { child, email, proof, m } = result;
        try {
          await o.send(email, path(proof), m.orgId);
        } catch {
          await invitationTransaction(o.database, orgId, async (s) => {
            const current = await s.find('id', child.id);
            if (current?.status === 'pending') await s.update(child.id, { status: 'revoked' });
          });
          await audit(m, 'invitation_verification_failed', { id: child.id });
          throw new FasrunError(ErrorCodes.CONFLICT, '验证邮件无法发送，请联系管理员检查发信配置');
        }
        await invitationStore(o.database, orgId).markSent(child, new Date());
        await audit(m, 'invitation_verification_sent', { id: child.id, parentId: child.parentId });
        return { verificationRequired: true };
      }
      const { memberId, email, display, teamIds, roleCode, row, m } = result;
      await o.onAccepted?.(orgId, memberId);
      let loginReady = !!result.sub,
        setupSent = false;
      let setupRequired = false;
      async function sendSetup(sub: string) {
        if (!kc) return;
        setupRequired = true;
        await kc.sendSetupPasswordEmail(sub);
        setupSent = true;
      }
      // Only a bound, single-use platform or tenant administrator invitation can retry initial setup.
      async function retrySetup(sub: string) {
        if (result.retrySetup && kc && (await kc.needsInitialSetup(sub, orgId, memberId, email))) {
          await sendSetup(sub);
        }
      }
      if (orgId !== PLATFORM_ORG_ID && kc && result.sub && session?.externalSubject === result.sub) {
        try {
          await kc.enrollOrganization(result.sub, orgId, email);
          if (row.externalProvider && row.externalUserId)
            await ensure(invitationStore(o.database, orgId), m, memberId, email, display, teamIds, roleCode, {
              provider: row.externalProvider,
              subject: row.externalUserId,
            });
        } catch {
          await audit(m, 'invitation_provisioning_failed', { memberId, retryable: true });
        }
      }
      if (result.sub && result.retrySetup) {
        try {
          await retrySetup(result.sub);
        } catch {
          await audit(m, 'invitation_provisioning_failed', { memberId });
        }
      } else if (!loginReady) {
        try {
          const account = await ensure(
            invitationStore(o.database, orgId),
            m,
            memberId,
            email,
            display,
            teamIds,
            roleCode,
            row.externalProvider && row.externalUserId
              ? { provider: row.externalProvider, subject: row.externalUserId }
              : undefined,
          );
          const sub = account.id;
          if (sub) {
            await invitationTransaction(o.database, orgId, async (s) => {
              const current = await s.directory.getMemberById(orgId, memberId);
              const linked = await s.directory.findMemberBySubject(orgId, sub);
              if (
                !current ||
                current.deactivatedAt ||
                (current.externalSubject && current.externalSubject !== sub) ||
                (linked && linked.id !== memberId)
              )
                denied();
              await s.directory.updateMemberExternalSubject(orgId, memberId, sub);
            });
            await audit(m, 'invitation_subject_linked', { memberId });
            if (account.created && !account.linked && kc) {
              await sendSetup(sub);
            } else if (!account.linked) await retrySetup(sub);
            loginReady = true;
          }
        } catch {
          await audit(m, 'invitation_provisioning_failed', { memberId });
        }
      }
      if (setupRequired && !setupSent)
        return { orgId, memberId, loginReady: false, setupSent: false, setupEmailFailed: true };
      return { orgId, memberId, loginReady, setupSent };
    },
  };
}
