import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { conflictsWithPlatformRole, isPlatformRole, type PlatformRole } from '@fasrun/plugin-identity-common';
import type { InvitationStore } from '../infrastructure/invitation-repository.js';

export function platformAssignment(a: {
  scopeType: string;
  scopeRefId: string;
  roleCode: string;
  revokedAt: string | null;
}) {
  return a.scopeType === 'platform' && a.scopeRefId === PLATFORM_ORG_ID && !a.revokedAt && isPlatformRole(a.roleCode);
}

// Call under the membership lock, both at issuance and at redemption.
export async function checkPlatformRole(s: InvitationStore, memberId: string, roleCode: PlatformRole) {
  const member = await s.directory.getMemberById(PLATFORM_ORG_ID, memberId);
  if (!member || member.deactivatedAt || member.suspended || !isPlatformRole(roleCode))
    throw new FasrunError(ErrorCodes.FORBIDDEN, '仅可操作活跃平台成员');
  const current = (await s.roles.listActiveRoleAssignments(PLATFORM_ORG_ID, memberId)).filter(platformAssignment);
  if (current.some((a) => conflictsWithPlatformRole(a.roleCode, roleCode)))
    throw new FasrunError(ErrorCodes.CONFLICT, '平台管理员与平台审计员互斥');
  return current.find((a) => a.roleCode === roleCode);
}

export async function platformGrant(
  s: InvitationStore,
  actorId: string,
  input: { memberId: string; roleCode: PlatformRole },
) {
  const existing = await checkPlatformRole(s, input.memberId, input.roleCode);
  return (
    existing ??
    s.roles.insertRoleAssignment({
      ...input,
      orgId: PLATFORM_ORG_ID,
      scopeType: 'platform',
      scopeRefId: PLATFORM_ORG_ID,
      createdBy: actorId,
    })
  );
}
