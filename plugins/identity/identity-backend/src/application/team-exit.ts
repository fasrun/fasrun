import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  teamMember,
  teamDepartment,
  teamUserGroup,
  invitation,
  serviceAccount,
  serviceAccountToken,
} from '../infrastructure/schema/index.js';
import { invitationStore, type InvitationStore } from '../infrastructure/invitation-repository.js';
import { denied, type Manager } from './invitation-service.js';
import type { MembershipRoutes } from './membership-routes.js';
import { approvalRoles } from './rbac-evaluator.js';

// Recheck after commit: direct or inherited grants in another scope can still require the credential.
export async function checkApprovers(
  o: MembershipRoutes,
  orgId: string,
  ids: readonly string[],
  lost?: readonly string[],
) {
  if (!o.revokeGithub || !ids.length || lost?.length === 0) return;
  const { roles } = invitationStore(o.database, orgId);
  const grants = approvalRoles(await roles.listOrgPermissionRules(orgId), 'pr.merge');
  if (lost && !lost.some((code) => grants.has(code))) return;
  const assignments =
    ids.length === 1
      ? await roles.listActiveRoleAssignments(orgId, ids[0]!)
      : await roles.listAllActiveRoleAssignments(orgId);
  const retained = new Set(
    assignments
      .filter(
        (r) =>
          grants.has(r.roleCode) &&
          ((r.scopeType === 'organization' && r.scopeRefId === orgId) ||
            r.scopeType === 'team' ||
            r.scopeType === 'project'),
      )
      .map((r) => r.memberId),
  );
  for (const id of new Set(ids)) if (!retained.has(id)) await o.revokeGithub(orgId, id);
}

export async function deactivateTeam(s: InvitationStore, m: Manager, id: string) {
  if (!m.teams.includes(id)) denied();
  if ((await s.directory.listTeams(m.orgId)).filter((t) => !t.deactivatedAt).length <= 1)
    throw new FasrunError(ErrorCodes.CONFLICT, '至少保留一个活跃团队');
  const grants = approvalRoles(await s.roles.listOrgPermissionRules(m.orgId), 'pr.merge');
  const approvers: string[] = [];
  for (const r of await s.roles.listAllActiveRoleAssignments(m.orgId))
    if (r.scopeType === 'team' && r.scopeRefId === id) {
      if (r.source !== 'group') await s.roles.revokeRoleAssignment(m.orgId, r.id);
      if (grants.has(r.roleCode)) approvers.push(r.memberId);
    }
  await s.db.withOrg(m.orgId, async (tx) => {
    await tx.delete(teamMember).where(and(eq(teamMember.orgId, m.orgId), eq(teamMember.teamId, id)));
    const now = new Date();
    await tx
      .update(teamDepartment)
      .set({ leadMemberId: null, archivedAt: now, updatedAt: now, version: sql`${teamDepartment.version}+1` })
      .where(and(eq(teamDepartment.orgId, m.orgId), eq(teamDepartment.teamId, id)));
    await tx.delete(teamUserGroup).where(and(eq(teamUserGroup.orgId, m.orgId), eq(teamUserGroup.teamId, id)));
    await tx
      .update(invitation)
      .set({
        status: sql`case when jsonb_array_length(${invitation.teamIds})=1 then 'revoked' else 'pending' end`,
        teamIds: sql`case when jsonb_array_length(${invitation.teamIds})=1 then ${invitation.teamIds} else ${invitation.teamIds} - ${id}::text end`,
        departmentId: null,
        updatedAt: now,
        version: sql`${invitation.version}+1`,
      })
      .where(and(eq(invitation.orgId, m.orgId), eq(invitation.status, 'pending'), sql`${invitation.teamIds} ? ${id}`));
    const affected = await tx
      .update(serviceAccount)
      .set({ deactivatedAt: now, updatedAt: now })
      .where(
        and(eq(serviceAccount.orgId, m.orgId), eq(serviceAccount.scopeType, 'team'), eq(serviceAccount.scopeRefId, id)),
      )
      .returning({ id: serviceAccount.id });
    if (affected.length)
      await tx
        .update(serviceAccountToken)
        .set({ revokedAt: now })
        .where(
          and(
            eq(serviceAccountToken.orgId, m.orgId),
            inArray(
              serviceAccountToken.serviceAccountId,
              affected.map((a) => a.id),
            ),
            isNull(serviceAccountToken.revokedAt),
          ),
        );
  });
  const team = await s.directory.deactivateTeam(m.orgId, id);

  return { team, approvers };
}

export async function finishTeamExit(
  o: MembershipRoutes,
  m: Manager,
  teamId: string,
  approvers: string[],
  memberId?: string,
) {
  await checkApprovers(o, m.orgId, approvers);
  await o.onTeamExit?.(m, teamId, memberId);
}
