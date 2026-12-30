import type { DatabaseTransaction, OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  invitation,
  member,
  team,
  teamMemberDepartment as placements,
  teamDepartment,
  teamMember,
} from './schema/index.js';

export async function renameOrganizationMember(
  tx: DatabaseTransaction,
  orgId: string,
  memberId: string,
  memberVersion: number,
  name: string,
  title?: string | null,
) {
  const [updated] = await tx
    .update(member)
    .set({
      name,
      ...(title !== undefined ? { title } : {}),
      updatedAt: new Date(),
      version: sql`${member.version} + 1`,
    })
    .where(
      and(
        eq(member.orgId, orgId),
        eq(member.id, memberId),
        eq(member.version, memberVersion),
        isNull(member.deactivatedAt),
      ),
    )
    .returning({
      id: member.id,
      name: member.name,
      title: member.title,
      version: member.version,
      email: member.email,
      externalSubject: member.externalSubject,
    });
  if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '成员信息已变化，请刷新后重试');
  return updated;
}

export function teamDepartments(db: OrgScopedDatabaseService, orgId: string, teamId: string) {
  const scope = and(
    eq(teamDepartment.orgId, orgId),
    eq(teamDepartment.teamId, teamId),
    isNull(teamDepartment.archivedAt),
  );
  const roster = and(eq(teamMember.orgId, orgId), eq(teamMember.teamId, teamId));
  const active = and(eq(team.orgId, orgId), eq(team.id, teamId), isNull(team.deactivatedAt));
  const own = and(eq(placements.orgId, orgId), eq(placements.teamId, teamId));
  const fields = {
    parentId: teamDepartment.parentId,
    leadMemberId: teamDepartment.leadMemberId,
    sortOrder: teamDepartment.sortOrder,
    id: teamDepartment.id,
    name: teamDepartment.name,
  };
  function conflict(): never {
    throw new FasrunError(ErrorCodes.CONFLICT, '团队、部门或成员已变化，请刷新后重试');
  }
  function validateTree(parents: Map<string, string | null>, key: string, parentId: string | null) {
    parents.set(key, parentId);
    for (const start of parents.keys()) {
      let curr: string | null = start;
      const path = new Set<string>();
      while (curr) {
        if (path.has(curr) || path.size >= 6) throw new FasrunError(ErrorCodes.CONFLICT, '部门不能成环且最多为六级');
        path.add(curr);
        const next = parents.get(curr);
        if (next === undefined) return conflict();
        curr = next;
      }
    }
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
    async syncFeishu(path: { id: string; name: string }[], memberId: string, actorId: string) {
      // Called inside invitationTransaction so the whole hierarchy and placement commit together.
      const primary = await mutate(async (tx) => {
        const rows = await tx.select().from(teamDepartment).where(scope);
        let parentId: string | null = null;
        const parents = new Map(rows.map((row) => [row.id, row.parentId]));
        const visited = new Set<string>();
        for (const entry of path.slice(0, 6)) {
          if (visited.has(entry.id)) conflict();
          visited.add(entry.id);
          const name = entry.name.trim();
          const external = rows.find((row) => row.syncSource === 'feishu' && row.externalDeptId === entry.id);
          const sibling = rows.find((row) => row.parentId === parentId && row.name === name);
          if (
            sibling &&
            sibling !== external &&
            (external || sibling.syncSource !== 'manual' || sibling.externalDeptId)
          )
            conflict();
          const existing = external ?? sibling;
          if (existing) {
            if (!external || existing.name !== name || existing.parentId !== parentId) {
              validateTree(parents, existing.id, parentId);
              await tx
                .update(teamDepartment)
                .set({
                  name,
                  parentId,
                  syncSource: 'feishu',
                  externalDeptId: entry.id,
                  updatedAt: new Date(),
                  version: sql`${teamDepartment.version}+1`,
                })
                .where(and(scope, eq(teamDepartment.id, existing.id)));
            }
            parentId = existing.id;
          } else {
            const id = newId('dep');
            parents.set(id, parentId);
            await tx.insert(teamDepartment).values({
              orgId,
              teamId,
              id,
              parentId,
              name,
              syncSource: 'feishu',
              externalDeptId: entry.id,
              createdBy: actorId,
            });
            parentId = id;
          }
        }
        const [row] = await tx
          .select({ id: teamMember.departmentId })
          .from(teamMember)
          .where(and(roster, eq(teamMember.memberId, memberId)));
        return row?.id === parentId ? null : parentId;
      });
      if (primary) await assign(primary, [memberId], actorId);
    },
    isArchived: (id: string) =>
      db.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select({ archivedAt: teamDepartment.archivedAt })
          .from(teamDepartment)
          .where(and(eq(teamDepartment.orgId, orgId), eq(teamDepartment.teamId, teamId), eq(teamDepartment.id, id)));
        return !!row?.archivedAt;
      }),
    read: () =>
      db.withOrg(orgId, async (tx) => {
        const [current] = await tx.select({ id: team.id, name: team.name, slug: team.slug }).from(team).where(active);
        if (!current) return conflict();
        const departments = await tx
          .select(fields)
          .from(teamDepartment)
          .where(scope)
          .orderBy(teamDepartment.sortOrder, teamDepartment.createdAt, teamDepartment.id);
        const members = await tx
          .select({
            id: member.id,
            name: member.name,
            oidcLinked: sql<boolean>`${member.externalSubject} is not null`,
            memberVersion: member.version,
            lastActiveAt: member.lastActiveAt,
            title: member.title,
            managerMemberId: member.managerMemberId,
            companyName: teamMember.companyName,
            employeeNumber: teamMember.employeeNumber,
            email: member.email,
            source: member.source,
            deactivatedAt: member.deactivatedAt,
            suspended: member.suspended,
            departmentId: teamMember.departmentId,
            membershipId: teamMember.id,
            version: teamMember.version,
          })
          .from(teamMember)
          .innerJoin(member, and(eq(teamMember.memberId, member.id), eq(teamMember.orgId, member.orgId)))
          .where(roster)
          .orderBy(member.name, member.id);
        const secondary = await tx
          .select()
          .from(placements)
          .where(and(own, eq(placements.isPrimary, false)));
        return {
          current,
          departments,
          members: members.map((m) => ({
            ...m,
            primaryDepartmentId: m.departmentId,
            secondaryDepartmentIds: secondary.filter((r) => r.memberId === m.id).map((r) => r.departmentId),
          })),
        };
      }),
    updateProfile: (
      actorId: string,
      memberId: string,
      input: {
        membershipId: string;
        version: number;
        companyName: string | null;
        employeeNumber: string | null;
        departments?: { primary: string | null; secondary: string[] } | undefined;
        identity?: { memberVersion: number; name: string; title?: string | null | undefined } | undefined;
      },
    ) =>
      mutate(async (tx) => {
        const [link] = await tx
          .select({ id: teamMember.id })
          .from(teamMember)
          .innerJoin(member, and(eq(member.orgId, orgId), eq(member.id, teamMember.memberId)))
          .where(
            and(
              roster,
              eq(teamMember.memberId, memberId),
              eq(teamMember.id, input.membershipId),
              eq(teamMember.version, input.version),
              isNull(member.deactivatedAt),
              eq(member.suspended, false),
            ),
          )
          .for('update');
        if (!link) return conflict();
        if (input.departments) {
          await assignInTransaction(
            tx,
            input.departments.primary,
            [memberId],
            actorId,
            input.departments.secondary,
            [],
          );
        }
        const [updated] = await tx
          .update(teamMember)
          .set({
            companyName: input.companyName,
            employeeNumber: input.employeeNumber,
            updatedAt: new Date(),
            ...(input.departments ? {} : { version: sql`${teamMember.version}+1` }),
          })
          .where(and(roster, eq(teamMember.id, link.id)))
          .returning({ version: teamMember.version });
        const profile = input.identity;
        const person = profile
          ? await renameOrganizationMember(tx, orgId, memberId, profile.memberVersion, profile.name, profile.title)
          : null;
        return { version: updated!.version, person };
      }),
    renameMember: (
      memberId: string,
      membershipId: string,
      memberVersion: number,
      name: string,
      title?: string | null,
    ) =>
      mutate(async (tx) => {
        const [link] = await tx
          .select({ id: teamMember.id })
          .from(teamMember)
          .where(and(roster, eq(teamMember.id, membershipId), eq(teamMember.memberId, memberId)))
          .for('share');
        if (!link) return conflict();
        return renameOrganizationMember(tx, orgId, memberId, memberVersion, name, title);
      }),
    create: (name: string, actorId: string, input: DepartmentPatch = {}) => save({ ...input, name }, actorId),
    update: (id: string, input: DepartmentPatch, actorId: string) => save(input, actorId, id),
    archive: (id: string) =>
      mutate(async (tx) => {
        if (
          (
            await tx
              .select(fields)
              .from(teamDepartment)
              .where(and(scope, eq(teamDepartment.parentId, id)))
          ).length
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '请先移动或归档子部门');
        const now = new Date();
        const [row] = await tx
          .update(teamDepartment)
          .set({ archivedAt: now, updatedAt: now, version: sql`${teamDepartment.version}+1` })
          .where(and(scope, eq(teamDepartment.id, id)))
          .returning(fields);
        if (!row) return conflict();
        await tx
          .update(invitation)
          .set({ departmentId: null, updatedAt: now, version: sql`${invitation.version}+1` })
          .where(and(eq(invitation.orgId, orgId), eq(invitation.departmentId, id), eq(invitation.status, 'pending')));
        const removed = await tx
          .delete(placements)
          .where(and(own, eq(placements.departmentId, id)))
          .returning({ id: placements.memberId });
        await tx
          .update(teamMember)
          .set({
            departmentId: sql`case when ${teamMember.departmentId}=${id} then null else ${teamMember.departmentId} end`,
            updatedAt: now,
            version: sql`${teamMember.version}+1`,
          })
          .where(
            and(
              roster,
              inArray(
                teamMember.memberId,
                removed.map((r) => r.id),
              ),
            ),
          );
        return row;
      }),
    assign,
  };
  type DepartmentPatch = {
    name?: string | undefined;
    parentId?: string | null | undefined;
    leadMemberId?: string | null | undefined;
    sortOrder?: number | undefined;
  };
  function save(input: DepartmentPatch, actorId: string, id?: string) {
    return mutate(async (tx) => {
      const rows = await tx.select(fields).from(teamDepartment).where(scope);
      const old = rows.find((r) => r.id === id);
      if (id && !old) return conflict();
      const key = id ?? newId('dep');
      const name = input.name ?? old?.name;
      if (!name) return conflict();
      const parentId = input.parentId === undefined ? (old?.parentId ?? null) : input.parentId;
      const leadMemberId = input.leadMemberId === undefined ? (old?.leadMemberId ?? null) : input.leadMemberId;
      if (rows.some((r) => r.id !== key && r.name === name && r.parentId === parentId))
        throw new FasrunError(ErrorCodes.CONFLICT, '同级已有同名部门');
      validateTree(new Map(rows.map((r) => [r.id, r.parentId])), key, parentId);
      if (
        leadMemberId &&
        leadMemberId !== old?.leadMemberId &&
        !(
          await tx
            .select({ id: member.id })
            .from(teamMember)
            .innerJoin(member, and(eq(member.orgId, orgId), eq(member.id, teamMember.memberId)))
            .where(and(roster, eq(member.id, leadMemberId), isNull(member.deactivatedAt)))
            .for('share')
        ).length
      )
        return conflict();
      const values = { name, parentId, leadMemberId, sortOrder: input.sortOrder ?? old?.sortOrder ?? 0 };
      const [saved] = id
        ? await tx
            .update(teamDepartment)
            .set({ ...values, updatedAt: new Date(), version: sql`${teamDepartment.version}+1` })
            .where(and(scope, eq(teamDepartment.id, id)))
            .returning(fields)
        : await tx
            .insert(teamDepartment)
            .values({ ...values, id: key, orgId, teamId, createdBy: actorId })
            .returning(fields);
      return saved ?? conflict();
    });
  }
  function assign(
    departmentId: string | null,
    selection: { membershipId: string; version: number }[] | string[],
    actorId?: string,
    secondary?: string[],
    protectedIds: string[] = [],
    append = false,
  ) {
    return mutate((tx) => assignInTransaction(tx, departmentId, selection, actorId, secondary, protectedIds, append));
  }
  async function assignInTransaction(
    tx: DatabaseTransaction,
    departmentId: string | null,
    selection: { membershipId: string; version: number }[] | string[],
    actorId: string | undefined,
    secondary: string[] | undefined,
    protectedIds: string[],
    append = false,
  ) {
    const others = [...new Set(secondary)].filter((id) => id !== departmentId);
    const departments = departmentId ? [departmentId, ...others] : others;
    if (
      (
        await tx
          .select(fields)
          .from(teamDepartment)
          .where(and(scope, inArray(teamDepartment.id, departments)))
      ).length !== departments.length
    )
      conflict();
    const ids = selection.map((s) => (typeof s === 'string' ? s : s.membershipId));
    const where = and(roster, inArray(typeof selection[0] === 'string' ? teamMember.memberId : teamMember.id, ids));
    const rows = await tx
      .select({ id: teamMember.id, memberId: member.id, version: teamMember.version, primary: teamMember.departmentId })
      .from(teamMember)
      .innerJoin(member, and(eq(member.orgId, teamMember.orgId), eq(member.id, teamMember.memberId)))
      .where(and(where, isNull(member.deactivatedAt), append ? eq(member.suspended, false) : undefined))
      .for('update');
    const versions = new Map(rows.map((r) => [r.id, r.version]));
    if (
      rows.length !== selection.length ||
      selection.some((s) => typeof s !== 'string' && versions.get(s.membershipId) !== s.version)
    )
      conflict();
    const members = rows.map((r) => r.memberId);
    if (members.some((id) => protectedIds.includes(id)))
      throw new FasrunError(ErrorCodes.FORBIDDEN, '不可调整管理员或其他团队负责人的部门');
    // Adding to a department preserves all previous memberships and the existing primary.
    if (append && departmentId) {
      await tx
        .update(teamMember)
        .set({
          departmentId: sql`coalesce(${teamMember.departmentId},${departmentId})`,
          updatedAt: new Date(),
          version: sql`${teamMember.version}+1`,
        })
        .where(where);
      await tx
        .insert(placements)
        .values(
          rows.map((row) => ({
            id: newId('tmd'),
            orgId,
            teamId,
            memberId: row.memberId,
            departmentId,
            isPrimary: !row.primary || row.primary === departmentId,
            createdBy: actorId ?? row.memberId,
          })),
        )
        .onConflictDoUpdate({
          target: [placements.orgId, placements.teamId, placements.memberId, placements.departmentId],
          set: { isPrimary: sql`excluded.is_primary` },
        });
      return members;
    }
    await tx
      .update(teamMember)
      .set({ departmentId, updatedAt: new Date(), version: sql`${teamMember.version}+1` })
      .where(where);
    await tx
      .delete(placements)
      .where(
        and(
          own,
          inArray(placements.memberId, members),
          departmentId && secondary === undefined
            ? sql`(${placements.isPrimary} or ${placements.departmentId}=${departmentId})`
            : undefined,
        ),
      );
    if (departments.length)
      await tx.insert(placements).values(
        members.flatMap((memberId) =>
          departments.map((id) => ({
            id: newId('tmd'),
            orgId,
            teamId,
            memberId,
            departmentId: id,
            isPrimary: id === departmentId,
            createdBy: actorId ?? memberId,
          })),
        ),
      );
    await tx
      .update(teamDepartment)
      .set({ leadMemberId: null, updatedAt: new Date(), version: sql`${teamDepartment.version}+1` })
      .where(
        and(
          scope,
          inArray(teamDepartment.leadMemberId, members),
          sql`not exists (select 1 from ${placements}
        where ${placements.orgId}=${teamDepartment.orgId} and ${placements.teamId}=${teamDepartment.teamId}
        and ${placements.departmentId}=${teamDepartment.id} and ${placements.memberId}=${teamDepartment.leadMemberId})`,
        ),
      );
    return members;
  }
}

export function memberActivityTracker(db: OrgScopedDatabaseService) {
  const touched = new Map<string, number>();
  return (org: string, id: string) => {
    const key = org + ':' + id,
      now = Date.now();
    if ((touched.get(key) ?? 0) > now) return;
    // Refresh insertion order only when the throttle expires. Keep eviction
    // O(1) even when more than 10,000 members are active within five minutes.
    touched.delete(key);
    if (touched.size >= 10000) touched.delete(touched.keys().next().value!);
    touched.set(key, now + 300000);
    void db
      .withOrg(org, (tx) =>
        tx
          .update(member)
          .set({ lastActiveAt: new Date(now) })
          .where(
            and(
              eq(member.orgId, org),
              eq(member.id, id),
              isNull(member.deactivatedAt),
              sql`(${member.lastActiveAt} is null or ${member.lastActiveAt}<now()-interval '5 minutes')`,
            ),
          ),
      )
      .catch(() => touched.delete(key));
  };
}
