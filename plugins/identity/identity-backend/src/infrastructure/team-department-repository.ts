import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { member, team, teamDepartment, teamMember } from './schema/index.js';

export function teamDepartments(db: OrgScopedDatabaseService, orgId: string, teamId: string) {
  const scope = and(eq(teamDepartment.orgId, orgId), eq(teamDepartment.teamId, teamId));
  const roster = and(eq(teamMember.orgId, orgId), eq(teamMember.teamId, teamId));
  const active = and(eq(team.orgId, orgId), eq(team.id, teamId), isNull(team.deactivatedAt));
  const fields = { id: teamDepartment.id, name: teamDepartment.name };
  function conflict(): never {
    throw new FasrunError(ErrorCodes.CONFLICT, '团队、部门或成员已变化，请刷新后重试');
  }
  // Serialize with team membership changes and validate the whole selection before writing.
  async function mutate<T>(run: (tx: DatabaseTransaction) => Promise<T>) {
    return db.withOrg(orgId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':membership'},0))`);
      if (!(await tx.select({ id: team.id }).from(team).where(active).for('share')).length) conflict();
      return run(tx);
    });
  }
  return {
    read: () =>
      db.withOrg(orgId, async (tx) => {
        const [current] = await tx.select({ id: team.id, name: team.name, slug: team.slug }).from(team).where(active);
        if (!current) return conflict();
        const departments = await tx
          .select(fields)
          .from(teamDepartment)
          .where(scope)
          .orderBy(teamDepartment.createdAt, teamDepartment.id);
        const members = await tx
          .select({
            id: member.id,
            name: member.name,
            memberVersion: member.version,
            email: member.email,
            source: member.source,
            deactivatedAt: member.deactivatedAt,
            departmentId: teamMember.departmentId,
            membershipId: teamMember.id,
            version: teamMember.version,
          })
          .from(teamMember)
          .innerJoin(member, and(eq(teamMember.memberId, member.id), eq(teamMember.orgId, member.orgId)))
          .where(roster)
          .orderBy(member.name, member.id);
        return { current, departments, members };
      }),
    renameMember: (memberId: string, membershipId: string, memberVersion: number, name: string) =>
      mutate(async (tx) => {
        const [link] = await tx
          .select({ id: teamMember.id })
          .from(teamMember)
          .where(and(roster, eq(teamMember.id, membershipId), eq(teamMember.memberId, memberId)))
          .for('share');
        if (!link) return conflict();
        const [updated] = await tx
          .update(member)
          .set({ name, updatedAt: new Date(), version: sql`${member.version} + 1` })
          .where(
            and(
              eq(member.orgId, orgId),
              eq(member.id, memberId),
              eq(member.version, memberVersion),
              isNull(member.deactivatedAt),
            ),
          )
          .returning({ id: member.id });
        if (!updated) return conflict();
        return updated;
      }),
    create: (name: string, actorId: string) =>
      mutate(async (tx) => {
        const [created] = await tx
          .insert(teamDepartment)
          .values({ id: newId('dep'), orgId, teamId, name, createdBy: actorId })
          .onConflictDoNothing()
          .returning(fields);
        if (!created) throw new FasrunError(ErrorCodes.CONFLICT, '本团队已有同名部门');
        return created;
      }),
    assign: (departmentId: string | null, selection: { membershipId: string; version: number }[]) =>
      mutate(async (tx) => {
        if (
          departmentId &&
          !(
            await tx
              .select(fields)
              .from(teamDepartment)
              .where(and(scope, eq(teamDepartment.id, departmentId)))
          ).length
        )
          conflict();
        const ids = selection.map((s) => s.membershipId);
        const where = and(roster, inArray(teamMember.id, ids));
        const rows = await tx
          .select({ id: teamMember.id, memberId: member.id, version: teamMember.version })
          .from(teamMember)
          .innerJoin(member, and(eq(member.orgId, teamMember.orgId), eq(member.id, teamMember.memberId)))
          .where(and(where, isNull(member.deactivatedAt)))
          .for('update');
        const versions = new Map(rows.map((r) => [r.id, r.version]));
        if (rows.length !== selection.length || selection.some((s) => versions.get(s.membershipId) !== s.version))
          conflict();
        await tx
          .update(teamMember)
          .set({ departmentId, updatedAt: new Date(), version: sql`${teamMember.version} + 1` })
          .where(where);
        return rows.map((r) => r.memberId);
      }),
  };
}
