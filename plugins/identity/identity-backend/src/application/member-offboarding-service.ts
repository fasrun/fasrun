// Five-step member offboarding & deactivation orchestrator (SF-8 T002, D-2, R-identity-007.S2, TC-ID-002).
// Steps execute in strict idempotent order and record per-step audit entries; team API keys & service accounts are NEVER touched.
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type { BuiltInRoleCode, MemberOffboardingResult, RoleAssignment } from '@fasrun/plugin-identity-common';
import type {
  MemberOffboardingService,
  OffboardingNodeRevocationHook,
  OffboardingSessionRevocationHook,
  OffboardingTodoReassignHook,
  OffboardingWorkPauseHook,
} from '@fasrun/plugin-identity-node';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';
import { guardDefaultOrgAdmin, type RbacRepository } from '../infrastructure/rbac-repository.js';

import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { invitationTransaction } from '../infrastructure/invitation-repository.js';
import { createAuthzService } from './rbac-evaluator.js';

export async function guardLastAdmin(
  directory: IdentityDirectoryRepository,
  roles: RbacRepository,
  orgId: string,
  memberId: string,
) {
  const assignments = await roles.listAllActiveRoleAssignments(orgId);
  for (const role of assignments) if (role.memberId === memberId) guardDefaultOrgAdmin(role);
  const admins = new Set(
    assignments
      .filter(
        (r) =>
          r.roleCode === (orgId === PLATFORM_ORG_ID ? 'platform_admin' : 'org_admin') &&
          r.scopeType === (orgId === PLATFORM_ORG_ID ? 'platform' : 'organization') &&
          r.scopeRefId === orgId,
      )
      .map((r) => r.memberId),
  );
  if (!admins.has(memberId)) return;
  const active = (await directory.listMembers(orgId)).filter((m) => !m.deactivatedAt && admins.has(m.id));
  if (active.length === 1 && active[0]?.id === memberId)
    throw new FasrunError(
      ErrorCodes.CONFLICT,
      orgId === PLATFORM_ORG_ID ? '至少保留一名活跃平台管理员' : '组织内至少保留一名活跃组织管理员',
      {
        problemCode: orgId === PLATFORM_ORG_ID ? 'identity.last_platform_admin' : 'identity.last_org_admin',
      },
    );
}
export interface CreateMemberOffboardingServiceOptions {
  readonly database?: OrgScopedDatabaseService;
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly rbacRepository: RbacRepository;
  readonly audit: AuditService;
  readonly syncOffboardingIdP?: (input: Parameters<OffboardingSessionRevocationHook>[0]) => Promise<void>;
  readonly revokeSessionsAndCredentials?: OffboardingSessionRevocationHook;
  readonly revokeMemberNodes?: OffboardingNodeRevocationHook;
  readonly pauseTriggeredWorks?: OffboardingWorkPauseHook;
  readonly reassignPendingTodos?: OffboardingTodoReassignHook;
  readonly clock?: () => Date;
}

const TODO_KIND_ROLE_MAPPING: Readonly<Record<string, readonly BuiltInRoleCode[]>> = {
  spec_review: ['requirement_reviewer', 'design_reviewer'],
  code_review: ['design_reviewer', 'member'],
  merge_approval: ['merge_approver'],
  acceptance: ['team_lead', 'member'],
  release_approval: ['team_lead', 'budget_admin'],
  policy_confirm: ['security_admin'],
  plugin_review: ['security_admin', 'org_admin'],
};

function matchesTeamOrOrgScope(assignment: RoleAssignment, orgId: string, teamId?: string): boolean {
  if (assignment.scopeType === 'organization' && assignment.scopeRefId === orgId) return true;
  if (teamId && assignment.scopeType === 'team' && assignment.scopeRefId === teamId) return true;
  return false;
}

export function createMemberOffboardingService(
  options: CreateMemberOffboardingServiceOptions,
): MemberOffboardingService {
  const clock = options.clock ?? (() => new Date());
  const permissions = createAuthzService({ repository: options.rbacRepository, audit: options.audit });

  const resolveActiveTeamLeads = async (
    orgId: string,
    excludeMemberId: string,
    teamId?: string,
  ): Promise<readonly string[]> => {
    const [members, assignments] = await Promise.all([
      options.directoryRepository.listMembers(orgId),
      options.rbacRepository.listAllActiveRoleAssignments(orgId),
    ]);
    const activeMemberIds = new Set(
      members.filter((m) => m.deactivatedAt === null && m.id !== excludeMemberId).map((m) => m.id),
    );

    const teamLeads = new Set<string>();
    for (const a of assignments) {
      if (!activeMemberIds.has(a.memberId)) continue;
      if (a.roleCode === 'team_lead' && a.scopeType === 'team' && a.scopeRefId === teamId) {
        teamLeads.add(a.memberId);
      }
    }
    if (teamLeads.size > 0) return [...teamLeads];

    // Fallback to org_admin when a team has no active team_lead.
    const orgAdmins = new Set<string>();
    for (const a of assignments) {
      if (!activeMemberIds.has(a.memberId)) continue;
      if (a.roleCode === 'org_admin' && a.scopeType === 'organization' && a.scopeRefId === orgId) {
        orgAdmins.add(a.memberId);
      }
    }
    return [...orgAdmins];
  };

  const resolveReplacementAssigneesForTodo = async (
    orgId: string,
    offboardedMemberId: string,
    todo: {
      readonly todoId: string;
      readonly teamId: string;
      readonly kind: string;
      readonly currentAssignees: readonly string[];
      readonly triggerMemberId?: string | undefined;
      readonly approvalCandidates?: readonly string[] | undefined;
    },
    handover?: string,
  ): Promise<{ readonly assigneeMemberIds: readonly string[]; readonly escalatedToTeamLead: boolean }> => {
    const [members, teamMembers, assignments] = await Promise.all([
      options.directoryRepository.listMembers(orgId),
      options.directoryRepository.listMembersInTeam(orgId, todo.teamId),
      options.rbacRepository.listAllActiveRoleAssignments(orgId),
    ]);
    const activeMemberIds = new Set(
      members.filter((m) => m.deactivatedAt === null && m.id !== offboardedMemberId).map((m) => m.id),
    );
    const activeTeamMemberIds = new Set(
      teamMembers.filter((m) => m.deactivatedAt === null && m.id !== offboardedMemberId).map((m) => m.id),
    );

    const preferredRoles = TODO_KIND_ROLE_MAPPING[todo.kind] ?? [];
    const eligible = (id: string) =>
      activeMemberIds.has(id) &&
      (!preferredRoles.length ||
        (id !== todo.triggerMemberId &&
          (todo.approvalCandidates
            ? todo.approvalCandidates.includes(id)
            : assignments.some(
                (a) =>
                  a.memberId === id &&
                  preferredRoles.includes(a.roleCode) &&
                  matchesTeamOrOrgScope(a, orgId, todo.teamId) &&
                  (a.scopeType !== 'team' || activeTeamMemberIds.has(id)),
              ))));
    // 1. Keep any remaining active co-assignees already on the todo.
    const remainingCoAssignees = todo.currentAssignees.filter(eligible);
    if (handover && eligible(handover))
      return { assigneeMemberIds: [...new Set([...remainingCoAssignees, handover])], escalatedToTeamLead: false };
    if (remainingCoAssignees.length > 0) {
      return { assigneeMemberIds: remainingCoAssignees, escalatedToTeamLead: false };
    }

    // 2. Reassign to other active members holding the same principal-domain role in the team/org.
    const domainPeers = new Set<string>();
    if (todo.approvalCandidates) {
      for (const id of todo.approvalCandidates) if (eligible(id)) domainPeers.add(id);
    } else if (preferredRoles.length > 0) {
      for (const a of assignments) {
        if (!eligible(a.memberId)) continue;
        if (!preferredRoles.includes(a.roleCode)) continue;
        if (matchesTeamOrOrgScope(a, orgId, todo.teamId)) {
          // Prefer members within the same team when the role is team-scoped or member belongs to the team.
          if (
            a.scopeType === 'team' ||
            activeTeamMemberIds.has(a.memberId) ||
            preferredRoles.includes('security_admin')
          ) {
            domainPeers.add(a.memberId);
          }
        }
      }
    }
    if (domainPeers.size > 0) {
      return { assigneeMemberIds: [...domainPeers], escalatedToTeamLead: false };
    }

    // 3. Reassign to another active member in the same team (non-team_lead peer first, then escalate if none).
    let teamLeads = (await resolveActiveTeamLeads(orgId, offboardedMemberId, todo.teamId)).filter(
      (id) => !preferredRoles.length || id !== todo.triggerMemberId,
    );
    if (!teamLeads.length)
      teamLeads = assignments
        .filter(
          (a) =>
            a.roleCode === 'org_admin' &&
            a.scopeType === 'organization' &&
            a.scopeRefId === orgId &&
            activeMemberIds.has(a.memberId) &&
            a.memberId !== todo.triggerMemberId,
        )
        .map((a) => a.memberId);
    const teamLeadSet = new Set(teamLeads);
    const otherTeamPeers = [...activeTeamMemberIds].filter((id) => !teamLeadSet.has(id));
    if (otherTeamPeers.length > 0 && preferredRoles.length === 0) {
      return { assigneeMemberIds: otherTeamPeers, escalatedToTeamLead: false };
    }

    // 4. No peer available in the same domain/team -> escalate to team_lead (or org_admin fallback).
    return {
      assigneeMemberIds: teamLeads,
      escalatedToTeamLead: true,
    };
  };

  return {
    async offboardMember(input): Promise<MemberOffboardingResult> {
      const existing = await options.directoryRepository.getMemberById(input.orgId, input.memberId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Member "${input.memberId}" not found`, {
          memberId: input.memberId,
          problemCode: 'identity.member_not_found',
        });
      }

      const alreadyDeactivated = existing.deactivatedAt !== null;
      const reason = input.reason?.trim() || `member_offboarded:${input.triggeredBy}`;
      const handover = input.handoverMemberId;
      if (handover) {
        const person = await options.directoryRepository.getMemberById(input.orgId, handover);
        if (!person || person.deactivatedAt || handover === existing.id)
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '交接人必须是本组织的其他活跃成员');
      }

      // Step 1: Deactivate account & revoke all sessions, PATs, and authorized OAuth clients.
      async function deactivate(directory: IdentityDirectoryRepository, roles: RbacRepository) {
        await guardLastAdmin(directory, roles, input.orgId, input.memberId);
        return directory.deactivateMember(input.orgId, input.memberId);
      }
      const deactivatedMember = alreadyDeactivated
        ? existing
        : ((options.database
            ? await invitationTransaction(options.database, input.orgId, (s) => deactivate(s.directory, s.roles))
            : await deactivate(options.directoryRepository, options.rbacRepository)) ?? existing);
      const deactivatedAt = deactivatedMember.deactivatedAt ?? clock().toISOString();

      const sessionRevocation = options.revokeSessionsAndCredentials
        ? await options.revokeSessionsAndCredentials({
            orgId: input.orgId,
            memberId: existing.id,
            actorId: input.actorId,
            requestId: input.requestId,
          })
        : {
            revokedSessionCount: 0,
            revokedPatCount: 0,
            revokedClientCount: 0,
            revokedAgentTokenCount: 0,
          };

      const warnings = [...(sessionRevocation.warnings ?? [])];
      try {
        await options.syncOffboardingIdP?.(input);
      } catch {
        warnings.push('identity.offboarding_idp_sync_failed');
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'identity.offboarding_idp_sync_failed',
          { severity: 'high', memberId: existing.id, retryable: true },
        );
      }
      const step1 = {
        memberDeactivated: true,
        deactivatedAt,
        revokedSessionCount: sessionRevocation.revokedSessionCount,
        revokedPatCount: sessionRevocation.revokedPatCount,
        revokedClientCount: sessionRevocation.revokedClientCount,
        revokedAgentTokenCount: sessionRevocation.revokedAgentTokenCount ?? 0,
      };
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.offboarding.step1_account_revoked',
        {
          memberId: existing.id,
          triggeredBy: input.triggeredBy,
          alreadyDeactivated,
          ...step1,
        },
      );

      // Step 2: Revoke all node certificates owned by this member, remove from teams, disconnect streams & requeue runs.
      const step2 = options.revokeMemberNodes
        ? await options.revokeMemberNodes({
            orgId: input.orgId,
            memberId: existing.id,
            reason,
            actorId: input.actorId,
            requestId: input.requestId,
          })
        : {
            revokedNodeIds: [],
            disconnectedNodeIds: [],
            requeuedRunIds: [],
          };
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.offboarding.step2_nodes_revoked',
        {
          memberId: existing.id,
          ...step2,
        },
      );

      // Step 3: Pause all unfinished works triggered by this member and create work_transfer todos for team leads.
      const step3 = options.pauseTriggeredWorks
        ? await options.pauseTriggeredWorks({
            orgId: input.orgId,
            memberId: existing.id,
            reason,
            actorId: input.actorId,
            requestId: input.requestId,
            resolveTeamLeads: async (teamId) => {
              if (
                handover &&
                ((teamId &&
                  (await options.directoryRepository.listTeamsForMember(input.orgId, handover)).some(
                    (t) => t.id === teamId && !t.deactivatedAt,
                  )) ||
                  (
                    await permissions.check({
                      orgId: input.orgId,
                      principalId: handover,
                      scope: { orgId: input.orgId, ...(teamId ? { teamId } : {}) },
                      permission: 'work.transfer',
                      requestId: input.requestId,
                    })
                  ).allowed)
              )
                return [handover];
              return resolveActiveTeamLeads(input.orgId, existing.id, teamId);
            },
          })
        : {
            pausedWorkIds: [],
            createdTransferTodoIds: [],
          };
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.offboarding.step3_works_paused',
        {
          memberId: existing.id,
          ...step3,
        },
      );

      // Step 4: Reassign pending todos assigned to this member to active same-domain peers or escalate to team_lead.
      const step4 = options.reassignPendingTodos
        ? await options.reassignPendingTodos({
            orgId: input.orgId,
            memberId: existing.id,
            actorId: input.actorId,
            requestId: input.requestId,
            resolveReplacementAssignees: (todo) =>
              resolveReplacementAssigneesForTodo(input.orgId, existing.id, todo, handover),
          })
        : {
            reassignedTodoIds: [],
            escalatedTodoIds: [],
            unaffectedTodoCount: 0,
          };
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.offboarding.step4_todos_reassigned',
        {
          memberId: existing.id,
          ...step4,
        },
      );

      // Step 5: Preserve historical works, audit, and metrics; NEVER touch team API keys or service accounts.
      const step5 = {
        historyPreserved: true as const,
        teamApiKeysUntouched: true as const,
        serviceAccountsUntouched: true as const,
      };
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.offboarding.step5_preserved',
        {
          memberId: existing.id,
          ...step5,
        },
      );

      const result: MemberOffboardingResult = {
        memberId: existing.id,
        orgId: input.orgId,
        triggeredBy: input.triggeredBy,
        alreadyDeactivated,
        ...(warnings.length ? { warnings } : {}),
        step1AccountAndCredentials: step1,
        step2Nodes: step2,
        step3Works: step3,
        step4Todos: step4,
        step5Preservation: step5,
      };

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'identity.member_offboarded',
        {
          memberId: existing.id,
          triggeredBy: input.triggeredBy,
          revokedNodeCount: step2.revokedNodeIds.length,
          pausedWorkCount: step3.pausedWorkIds.length,
          createdTransferTodoCount: step3.createdTransferTodoIds.length,
          reassignedTodoCount: step4.reassignedTodoIds.length,
          escalatedTodoCount: step4.escalatedTodoIds.length,
        },
      );

      return result;
    },
  };
}
