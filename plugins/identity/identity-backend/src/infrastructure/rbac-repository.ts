// Infrastructure repository for identity.role_assignment and identity.permission_rule (SF-5 T005, D-4).
// Row types stay strictly inside infrastructure/; methods return @fasrun/plugin-identity-common contracts.
import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, FasrunError, ErrorCodes } from '@fasrun/contracts-core';
import type {
  BuiltInRoleCode,
  DynamicPrincipalDomain,
  PermissionRule,
  RoleAssignment,
  RoleScopeType,
} from '@fasrun/plugin-identity-common';
import type { ConditionExpression } from '@fasrun/plugin-orchestration-common';
import { and, eq, isNull, sql, inArray } from 'drizzle-orm';
import {
  permissionRule,
  roleAssignment,
  member,
  team,
  teamMember,
  teamUserGroup as groups,
  teamUserGroupMember as links,
  teamUserGroupRole as grants,
} from './schema/index.js';

export function isDefaultOrgAdmin(role: RoleAssignment) {
  return (
    role.roleCode === 'org_admin' &&
    role.scopeType === 'organization' &&
    role.scopeRefId === role.orgId &&
    role.createdBy === 'system:startup'
  );
}
export function guardDefaultOrgAdmin(role: RoleAssignment) {
  if (isDefaultOrgAdmin(role))
    throw new FasrunError(ErrorCodes.CONFLICT, '系统默认组织管理员不可移除', {
      problemCode: 'identity.default_org_admin',
    });
}

function toRoleAssignment(row: typeof roleAssignment.$inferSelect): RoleAssignment {
  return {
    source: 'direct',
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    roleCode: row.roleCode as BuiltInRoleCode,
    scopeType: row.scopeType as RoleScopeType,
    scopeRefId: row.scopeRefId,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toPermissionRule(row: typeof permissionRule.$inferSelect): PermissionRule {
  return {
    id: row.id,
    orgId: row.orgId,
    ruleKey: row.ruleKey,
    permission: row.permission,
    grantedRoles: row.grantedRoles,
    dynamicDomains: row.dynamicDomains,
    additionalCheck: row.additionalCheck,
    additionalCheckNote: row.additionalCheckNote,
    isBuiltin: row.isBuiltin,
    isCustomized: row.isCustomized,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

export interface RbacRepository {
  isMemberActive?(orgId: string, memberId: string): Promise<boolean>;
  listActiveRoleAssignments(orgId: string, memberId: string): Promise<readonly RoleAssignment[]>;
  listAllActiveRoleAssignments(orgId: string): Promise<readonly RoleAssignment[]>;
  insertRoleAssignment(input: {
    orgId: string;
    memberId: string;
    roleCode: BuiltInRoleCode;
    scopeType: RoleScopeType;
    scopeRefId: string;
    createdBy: string;
  }): Promise<RoleAssignment>;
  revokeRoleAssignment(orgId: string, assignmentId: string): Promise<RoleAssignment | undefined>;
  listOrgPermissionRules(orgId: string): Promise<readonly PermissionRule[]>;
  resetPermissionRule?(orgId: string, ruleKey: string): Promise<void>;
  upsertPermissionRule(input: {
    orgId: string;
    ruleKey: string;
    permission: string;
    grantedRoles: readonly BuiltInRoleCode[];
    dynamicDomains: readonly DynamicPrincipalDomain[];
    additionalCheck?: ConditionExpression | null;
    additionalCheckNote?: string | null;
    enabled?: boolean;
    createdBy: string;
  }): Promise<PermissionRule>;
}

// Serialize the projection on the team row. Keep a valid incumbent when there are multiple leads.
function activeGroups(tx: DatabaseTransaction, orgId: string) {
  return tx
    .select({ groupId: links.groupId, groupName: groups.name, teamId: links.teamId, memberId: links.memberId })
    .from(groups)
    .innerJoin(links, and(eq(links.orgId, groups.orgId), eq(links.teamId, groups.teamId), eq(links.groupId, groups.id)))
    .innerJoin(
      teamMember,
      and(
        eq(teamMember.orgId, links.orgId),
        eq(teamMember.teamId, links.teamId),
        eq(teamMember.memberId, links.memberId),
      ),
    )
    .innerJoin(team, and(eq(team.orgId, groups.orgId), eq(team.id, groups.teamId), isNull(team.deactivatedAt)))
    .innerJoin(member, and(eq(member.orgId, links.orgId), eq(member.id, links.memberId), isNull(member.deactivatedAt)))
    .where(eq(groups.orgId, orgId))
    .as('active_groups');
}
async function inherited(
  tx: DatabaseTransaction,
  orgId: string,
  memberId?: string,
  leadTeam?: string,
): Promise<RoleAssignment[]> {
  const active = activeGroups(tx, orgId);
  const rows = await tx
    .select({ role: grants, memberId: active.memberId, groupName: active.groupName })
    .from(grants)
    .innerJoin(active, and(eq(active.groupId, grants.groupId), eq(active.teamId, grants.teamId)))
    .where(
      and(
        eq(grants.orgId, orgId),
        memberId ? eq(active.memberId, memberId) : undefined,
        leadTeam ? and(eq(grants.teamId, leadTeam), eq(grants.roleCode, 'team_lead')) : undefined,
      ),
    )
    .orderBy(grants.createdAt, active.memberId);
  return rows.map(({ role, memberId, groupName }) => ({
    ...toRoleAssignment({ ...role, memberId, scopeType: 'team', scopeRefId: role.teamId, revokedAt: null }),
    source: 'group',
    groupId: role.groupId,
    groupName,
  }));
}
export async function expandTeamGroups(
  database: OrgScopedDatabaseService,
  orgId: string,
  teamId: string,
  groupIds: readonly string[],
) {
  return database.withOrg(orgId, async (tx) => {
    const active = activeGroups(tx, orgId);
    const rows = await tx
      .selectDistinct({ id: active.memberId })
      .from(active)
      .where(and(eq(active.teamId, teamId), inArray(active.groupId, [...groupIds])));
    return rows.map((row) => row.id);
  });
}
export async function reconcileTeamLead(tx: DatabaseTransaction, orgId: string, teamId: string) {
  const scope = and(eq(team.orgId, orgId), eq(team.id, teamId), isNull(team.deactivatedAt));
  const [current] = await tx.select({ lead: team.leadMemberId }).from(team).where(scope).for('update');
  if (!current) return;
  const [next] = await tx
    .select({ id: member.id })
    .from(roleAssignment)
    .innerJoin(member, and(eq(member.orgId, roleAssignment.orgId), eq(member.id, roleAssignment.memberId)))
    .where(
      and(
        eq(roleAssignment.orgId, orgId),
        eq(roleAssignment.scopeType, 'team'),
        eq(roleAssignment.scopeRefId, teamId),
        eq(roleAssignment.roleCode, 'team_lead'),
        isNull(roleAssignment.revokedAt),
        isNull(member.deactivatedAt),
      ),
    )
    .orderBy(sql`${member.id} = ${current.lead} desc`, roleAssignment.createdAt, member.id)
    .limit(1);
  const fallback = next ? [] : await inherited(tx, orgId, undefined, teamId);
  const leadMemberId =
    next?.id ?? fallback.find((r) => r.memberId === current.lead)?.memberId ?? fallback[0]?.memberId ?? null;
  if (current.lead !== leadMemberId)
    await tx
      .update(team)
      .set({ leadMemberId, updatedAt: new Date(), version: sql`${team.version}+1` })
      .where(scope);
}

export function createRbacRepository(database: OrgScopedDatabaseService): RbacRepository {
  return {
    async isMemberActive(orgId, memberId) {
      return database.withOrg(
        orgId,
        async (tx) =>
          (
            await tx
              .select({ id: member.id })
              .from(member)
              .where(and(eq(member.orgId, orgId), eq(member.id, memberId), isNull(member.deactivatedAt)))
          ).length > 0,
      );
    },
    async listActiveRoleAssignments(orgId, memberId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(roleAssignment)
          .where(
            and(
              eq(roleAssignment.orgId, orgId),
              eq(roleAssignment.memberId, memberId),
              isNull(roleAssignment.revokedAt),
            ),
          );
        return rows.map(toRoleAssignment).concat(await inherited(tx, orgId, memberId));
      });
    },

    async listAllActiveRoleAssignments(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(roleAssignment)
          .where(and(eq(roleAssignment.orgId, orgId), isNull(roleAssignment.revokedAt)));
        return rows.map(toRoleAssignment).concat(await inherited(tx, orgId));
      });
    },

    async insertRoleAssignment(input) {
      return database.withOrg(input.orgId, async (tx) => {
        // Reactivate if a revoked assignment exists for the exact tuple; otherwise insert fresh row.
        const [existing] = await tx
          .select()
          .from(roleAssignment)
          .where(
            and(
              eq(roleAssignment.orgId, input.orgId),
              eq(roleAssignment.memberId, input.memberId),
              eq(roleAssignment.roleCode, input.roleCode),
              eq(roleAssignment.scopeType, input.scopeType),
              eq(roleAssignment.scopeRefId, input.scopeRefId),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(roleAssignment)
            .set({ revokedAt: null, updatedAt: new Date(), version: existing.version + 1 })
            .where(and(eq(roleAssignment.orgId, input.orgId), eq(roleAssignment.id, existing.id)))
            .returning();
          if (input.roleCode === 'team_lead' && input.scopeType === 'team')
            await reconcileTeamLead(tx, input.orgId, input.scopeRefId);
          return toRoleAssignment(updated!);
        }
        const [inserted] = await tx
          .insert(roleAssignment)
          .values({
            id: newId('ras'),
            orgId: input.orgId,
            memberId: input.memberId,
            roleCode: input.roleCode,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            createdBy: input.createdBy,
          })
          .returning();
        if (input.roleCode === 'team_lead' && input.scopeType === 'team')
          await reconcileTeamLead(tx, input.orgId, input.scopeRefId);
        return toRoleAssignment(inserted!);
      });
    },

    async revokeRoleAssignment(orgId, assignmentId) {
      return database.withOrg(orgId, async (tx) => {
        const now = new Date();
        const [existing] = await tx
          .select()
          .from(roleAssignment)
          .where(and(eq(roleAssignment.orgId, orgId), eq(roleAssignment.id, assignmentId)));
        if (!existing) return undefined;
        guardDefaultOrgAdmin(toRoleAssignment(existing));
        const [updated] = await tx
          .update(roleAssignment)
          .set({ revokedAt: now, updatedAt: now, version: existing.version + 1 })
          .where(and(eq(roleAssignment.orgId, orgId), eq(roleAssignment.id, assignmentId)))
          .returning();
        if (existing.roleCode === 'team_lead' && existing.scopeType === 'team')
          await reconcileTeamLead(tx, existing.orgId, existing.scopeRefId);
        return updated ? toRoleAssignment(updated) : undefined;
      });
    },

    async listOrgPermissionRules(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx.select().from(permissionRule).where(eq(permissionRule.orgId, orgId));
        return rows.map(toPermissionRule);
      });
    },

    async resetPermissionRule(orgId, ruleKey) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .delete(permissionRule)
          .where(
            and(
              eq(permissionRule.orgId, orgId),
              eq(permissionRule.ruleKey, ruleKey),
              eq(permissionRule.isCustomized, true),
            ),
          );
      });
    },
    async upsertPermissionRule(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(permissionRule)
          .where(and(eq(permissionRule.orgId, input.orgId), eq(permissionRule.ruleKey, input.ruleKey)));
        if (existing) {
          const [updated] = await tx
            .update(permissionRule)
            .set({
              permission: input.permission,
              grantedRoles: [...input.grantedRoles],
              dynamicDomains: [...input.dynamicDomains],
              additionalCheck: input.additionalCheck ?? null,
              additionalCheckNote: input.additionalCheckNote ?? null,
              enabled: input.enabled ?? true,
              isCustomized: true,
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(permissionRule.id, existing.id))
            .returning();
          return toPermissionRule(updated!);
        }
        const [inserted] = await tx
          .insert(permissionRule)
          .values({
            id: newId('prm'),
            orgId: input.orgId,
            ruleKey: input.ruleKey,
            permission: input.permission,
            grantedRoles: [...input.grantedRoles],
            dynamicDomains: [...input.dynamicDomains],
            additionalCheck: input.additionalCheck ?? null,
            additionalCheckNote: input.additionalCheckNote ?? null,
            isBuiltin: false,
            enabled: input.enabled ?? true,
            isCustomized: true,
            createdBy: input.createdBy,
          })
          .returning();
        return toPermissionRule(inserted!);
      });
    },
  };
}
