import { z } from 'zod';
import { BUILT_IN_ROLE_CODES, organizationOnlyRoles, teamOnlyRoles } from '@fasrun/plugin-identity-common';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type { InvitationStore } from '../infrastructure/invitation-repository.js';
import { delegated, denied, type Manager } from './invitation-service.js';
import { guardLastAdmin } from './member-offboarding-service.js';

export const roleSet = z.object({
  scopeType: z.enum(['organization', 'team']),
  scopeRefId: z.string().min(1),
  roleCodes: z.array(z.enum(BUILT_IN_ROLE_CODES)).max(BUILT_IN_ROLE_CODES.length),
});
export const batch = roleSet.extend({
  memberIds: z.array(z.string().min(1)).min(1).max(200),
  roleCodes: roleSet.shape.roleCodes.min(1),
});
export async function checkDelegate(s: InvitationStore, m: Manager, team: string, memberId: string) {
  if (m.admin) return;
  if (!m.teams.includes(team)) denied();
  const members = (await s.directory.listMembersInTeam(m.orgId, team)).filter((v) => !v.deactivatedAt);
  if (!members.some((v) => v.id === m.actorId) || !members.some((v) => v.id === memberId)) denied();
  if (
    !(await s.roles.listActiveRoleAssignments(m.orgId, m.actorId)).some(
      (r) => r.roleCode === 'team_lead' && r.scopeType === 'team' && r.scopeRefId === team,
    )
  )
    denied();
  if (
    (await s.roles.listActiveRoleAssignments(m.orgId, memberId)).some(
      (r) => r.roleCode === 'org_admin' || r.roleCode === 'team_lead',
    )
  )
    denied();
}
export async function changeRoles(
  s: InvitationStore,
  m: Manager,
  memberId: string,
  input: z.infer<typeof roleSet>,
  replace: boolean,
) {
  const { scopeType, scopeRefId } = input;
  const { orgId } = m;
  const person = await s.directory.getMemberById(orgId, memberId);
  if (!person || person.deactivatedAt) denied();
  if (scopeType === 'organization') {
    if (!m.admin || scopeRefId !== orgId) denied();
  } else {
    if (
      !m.teams.includes(scopeRefId) ||
      !(await s.directory.listTeamsForMember(orgId, memberId)).some((t) => t.id === scopeRefId && !t.deactivatedAt)
    )
      denied();
    await checkDelegate(s, m, scopeRefId, memberId);
  }
  const allowed = (code: string) =>
    code !== 'machine_owner' &&
    !code.startsWith('platform_') &&
    (m.admin || delegated.has(code)) &&
    !(scopeType === 'team' ? organizationOnlyRoles : teamOnlyRoles).has(code);
  const current = (await s.roles.listActiveRoleAssignments(orgId, memberId)).filter(
    (a) => a.source !== 'group' && a.scopeType === scopeType && a.scopeRefId === scopeRefId,
  );
  const next = new Set(input.roleCodes);
  const changes = [];
  for (const roleCode of next) {
    if (!allowed(roleCode)) denied();
    if (!current.some((a) => a.roleCode === roleCode)) {
      await s.roles.insertRoleAssignment({ orgId, memberId, roleCode, scopeType, scopeRefId, createdBy: m.actorId });
      changes.push({ action: 'role_assigned', memberId, roleCode, scopeType, scopeRefId });
    }
  }
  if (replace)
    for (const role of current) {
      if (!allowed(role.roleCode) || next.has(role.roleCode)) continue;
      if (role.roleCode === 'org_admin') await guardLastAdmin(s.directory, s.roles, orgId, memberId);
      await s.roles.revokeRoleAssignment(orgId, role.id);
      changes.push({ action: 'role_revoked', memberId, roleCode: role.roleCode, scopeType, scopeRefId });
    }
  return changes;
}
export async function platformGrant(
  s: InvitationStore,
  actorId: string,
  input: { memberId: string; roleCode: 'platform_admin' | 'platform_auditor' },
) {
  const orgId = PLATFORM_ORG_ID;
  const person = await s.directory.getMemberById(orgId, input.memberId);
  if (!person || person.deactivatedAt) denied();
  const current = (await s.roles.listActiveRoleAssignments(orgId, input.memberId)).filter(
    (r) => r.scopeType === 'platform' && r.roleCode.startsWith('platform_'),
  );
  if (current.some((r) => r.roleCode !== input.roleCode))
    throw new FasrunError(ErrorCodes.CONFLICT, '平台管理员与平台审计员互斥');
  return (
    current[0] ??
    s.roles.insertRoleAssignment({ ...input, orgId, scopeType: 'platform', scopeRefId: orgId, createdBy: actorId })
  );
}
