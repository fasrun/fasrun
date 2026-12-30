import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  team,
  teamUserGroup as groups,
  teamUserGroupRole as grants,
  teamUserGroupMember as links,
  member,
  teamMember,
} from './schema/index.js';
import { teamDepartments } from './team-department-repository.js';

export function teamUserGroups(db: OrgScopedDatabaseService, orgId: string, teamId: string) {
  const scope = and(eq(groups.orgId, orgId), eq(groups.teamId, teamId));
  const own = and(eq(links.orgId, orgId), eq(links.teamId, teamId));
  const changed = () => new FasrunError(ErrorCodes.CONFLICT, '团队、用户组或成员已变化，请刷新后重试');
  return {
    async read() {
      const { departments, members } = await teamDepartments(db, orgId, teamId).read();
      const people = members
        .filter((m) => !m.deactivatedAt)
        .map(({ id, name, email, departmentId, secondaryDepartmentIds, suspended }) => ({
          departmentId,
          secondaryDepartmentIds,
          suspended,
          id,
          name,
          email,
          department: departments.find((d) => d.id === departmentId)?.name ?? null,
        }));
      const active = new Set(people.map((m) => m.id));
      const items = await db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: groups.id, name: groups.name })
          .from(groups)
          .where(scope)
          .orderBy(groups.createdAt, groups.id);
        const byGroup = new Map(
          rows.map((row) => [row.id, { ...row, memberIds: [] as string[], roleCodes: [] as string[] }]),
        );
        for (const link of await tx.select({ groupId: links.groupId, memberId: links.memberId }).from(links).where(own))
          if (active.has(link.memberId)) byGroup.get(link.groupId)?.memberIds.push(link.memberId);
        for (const grant of await tx
          .select()
          .from(grants)
          .where(and(eq(grants.orgId, orgId), eq(grants.teamId, teamId))))
          byGroup.get(grant.groupId)?.roleCodes.push(grant.roleCode);
        return [...byGroup.values()];
      });
      return {
        orgId,
        teamId,
        items,
        people,
        departments: departments.map(({ id, name, parentId }) => ({ id, name, parentId })),
      };
    },
    // Called under the same membership transaction as team member removal.
    save: (
      actorId: string,
      id: string,
      change: { name: string } | { add: string[] } | { remove: string } | { delete: true } | { roles: string[] },
    ) =>
      db.withOrg(orgId, async (tx) => {
        const target = and(scope, eq(groups.id, id));
        const [current] = await tx
          .select({ id: team.id })
          .from(team)
          .where(and(eq(team.orgId, orgId), eq(team.id, teamId), isNull(team.deactivatedAt)))
          .for('share');
        if (!current) throw changed();
        const row = { orgId, teamId, createdBy: actorId };
        if ('delete' in change) {
          const [removed] = await tx.delete(groups).where(target).returning({ id: groups.id });
          if (!removed) throw changed();
          return;
        }
        if ('name' in change) {
          const [duplicate] = await tx
            .select({ id: groups.id })
            .from(groups)
            .where(and(scope, eq(groups.name, change.name)));
          if (duplicate && duplicate.id !== id) throw new FasrunError(ErrorCodes.CONFLICT, '团队内已有同名用户组');
          if (!id) {
            const groupId = newId('tug');
            await tx.insert(groups).values({ ...row, id: groupId, name: change.name });
            return groupId;
          }
        }
        const [updated] = await tx
          .update(groups)
          .set({
            ...('name' in change ? { name: change.name } : {}),
            version: sql`${groups.version}+1`,
            updatedAt: new Date(),
          })
          .where(target)
          .returning({ id: groups.id });
        if (!updated) throw changed();
        if ('roles' in change) {
          await tx
            .delete(grants)
            .where(and(eq(grants.orgId, orgId), eq(grants.teamId, teamId), eq(grants.groupId, id)));
          if (change.roles.length)
            await tx
              .insert(grants)
              .values(
                [...new Set(change.roles)].map((roleCode) => ({ ...row, id: newId('tgr'), groupId: id, roleCode })),
              );
        }
        if ('remove' in change)
          await tx.delete(links).where(and(own, eq(links.groupId, id), eq(links.memberId, change.remove)));
        if ('add' in change) {
          const ids = [...new Set(change.add)];
          const eligible = await tx
            .select({ id: member.id })
            .from(teamMember)
            .innerJoin(member, and(eq(member.orgId, orgId), eq(member.id, teamMember.memberId)))
            .where(
              and(
                eq(teamMember.orgId, orgId),
                eq(teamMember.teamId, teamId),
                isNull(member.deactivatedAt),
                inArray(member.id, ids),
              ),
            );
          if (eligible.length !== ids.length) throw changed();
          await tx
            .insert(links)
            .values(ids.map((memberId) => ({ ...row, id: newId('tgm'), groupId: id, memberId })))
            .onConflictDoNothing();
        }
        return id;
      }),
  };
}
