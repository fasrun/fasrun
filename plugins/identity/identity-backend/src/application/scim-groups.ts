import { z } from 'zod';
import { and, eq, inArray } from 'drizzle-orm';
import { newId } from '@fasrun/contracts-core';
import type { Team } from '@fasrun/plugin-identity-common';
import { invitationStore, invitationTransaction } from '../infrastructure/invitation-repository.js';
import { teamMember } from '../infrastructure/schema/index.js';
import { approvalRoles } from './rbac-evaluator.js';
import { deactivateTeam, finishTeamExit } from './team-exit.js';
import { groupSchema, operations, invalid, conflict, missing, ScimError } from './scim-protocol.js';
import type { ScimContext } from './scim-routes.js';

const label = z.string().trim().min(1).max(200);
const refs = z.array(z.object({ value: z.string().min(1).max(64) }));
const full = z.object({
  displayName: label,
  externalId: z.string().trim().min(1).max(256).optional(),
  members: refs.optional(),
});
function resource(t: Team, members: string[]) {
  return {
    schemas: [groupSchema],
    id: t.id,
    externalId: t.externalGroupId ?? undefined,
    displayName: t.name,
    members: members.map((value) => ({ value, $ref: '/scim/v2/Users/' + value })),
    meta: {
      resourceType: 'Group',
      created: t.createdAt,
      lastModified: t.updatedAt,
      location: '/scim/v2/Groups/' + t.id,
    },
  };
}
export async function groups({ orgId, db }: ScimContext, id?: string) {
  const teams = (await invitationStore(db, orgId).directory.listTeams(orgId)).filter(
    (t) => !t.deactivatedAt && t.syncSource === 'scim' && (!id || t.id === id),
  );
  if (id && !teams.length) missing();
  if (!teams.length) return [];
  const roster = new Map<string, string[]>();
  for (const row of await db.withOrg(orgId, (tx) =>
    tx
      .select({ teamId: teamMember.teamId, memberId: teamMember.memberId })
      .from(teamMember)
      .where(
        and(
          eq(teamMember.orgId, orgId),
          inArray(
            teamMember.teamId,
            teams.map((t) => t.id),
          ),
        ),
      ),
  )) {
    const ids = roster.get(row.teamId) ?? [];
    ids.push(row.memberId);
    roster.set(row.teamId, ids);
  }
  return teams.map((t) => resource(t, roster.get(t.id) ?? []));
}
function patchGroup(team: Team, current: Set<string>, body: unknown) {
  let name = team.name;
  for (const { op, path, value } of operations(body)) {
    if (path.toLowerCase() === 'displayname' && op !== 'remove') {
      name = label.parse(value);
      continue;
    }
    const filter = /^members\s*\[\s*value\s+eq\s+"([^"]+)"\s*\]$/i.exec(path);
    if (filter && op === 'remove') {
      current.delete(filter[1]!);
      continue;
    }
    if (path.toLowerCase() !== 'members') invalid('不支持的群组属性', 'invalidPath');
    if (op === 'replace' || (op === 'remove' && value === undefined)) current.clear();
    if (op === 'remove' && value === undefined) continue;
    for (const ref of refs.parse(value))
      if (op === 'remove') current.delete(ref.value);
      else current.add(ref.value);
  }
  return name;
}
export async function writeGroup(ctx: ScimContext, method: string, body: unknown, id?: string) {
  const { orgId, db, actorId, requestId, options } = ctx;
  const actor = { orgId, actorId, requestId, teams: [] as string[], admin: true };
  const data = method === 'POST' || method === 'PUT' ? full.parse(body) : undefined;
  const result = await invitationTransaction(db, orgId, async (s) => {
    const teams = await s.directory.listTeams(orgId);
    let team = teams.find((t) => (id ? t.id === id : !!data?.externalId && t.externalGroupId === data.externalId));
    if (id && (!team || team.deactivatedAt)) missing();
    if (team && team.syncSource !== 'scim') throw new ScimError(403, '禁止修改非 SCIM 团队');
    if (team && (team.deactivatedAt || (data?.externalId && data.externalId !== team.externalGroupId))) conflict();
    const created = !team;
    if (!team) {
      if (!data) missing();
      team = await s.directory.createTeam({
        orgId,
        name: data.displayName,
        slug: 'scim-' + newId('tem').slice(4).toLowerCase(),
        syncSource: 'scim',
        createdBy: actorId,
        ...(data.externalId ? { externalGroupId: data.externalId } : {}),
      });
    }
    const teamId = team.id;
    actor.teams = [teamId];
    if (method === 'DELETE') {
      const { approvers } = await deactivateTeam(s, actor, teamId);
      return { teamId, approvers, removed: [] as string[] };
    }
    const current = new Set((await s.directory.listMembersInTeam(orgId, teamId)).map((m) => m.id));
    const next = new Set(method === 'PUT' ? [] : current);
    const name = data?.displayName ?? patchGroup(team, next, body);
    for (const ref of data?.members ?? []) next.add(ref.value);
    if (team.name !== name) await s.directory.updateTeam(orgId, teamId, { name });
    const added = [...next].filter((memberId) => !current.has(memberId));
    const removed = [...current].filter((memberId) => !next.has(memberId));
    for (const memberId of added) {
      const member = await s.directory.getMemberById(orgId, memberId);
      if (!member || member.deactivatedAt) invalid('成员不存在或已停用');
      await s.directory.addMemberToTeam({ orgId, teamId, memberId, createdBy: actorId });
      await s.roles.insertRoleAssignment({
        orgId,
        memberId,
        roleCode: 'member',
        scopeType: 'team',
        scopeRefId: teamId,
        createdBy: actorId,
      });
    }
    const grants = approvalRoles(await s.roles.listOrgPermissionRules(orgId), 'pr.merge');
    const approvers: string[] = [];
    for (const memberId of removed) {
      if (
        (await s.roles.listActiveRoleAssignments(orgId, memberId)).some(
          (r) => grants.has(r.roleCode) && r.scopeType === 'team' && r.scopeRefId === teamId,
        )
      )
        approvers.push(memberId);
      await s.directory.removeMemberFromTeam(orgId, teamId, memberId);
    }
    return { teamId, approvers, removed, created };
  });
  const { teamId, approvers, removed } = result;
  if (method === 'DELETE') await finishTeamExit(options.membership, actor, teamId, approvers);
  else
    for (const member of removed)
      await finishTeamExit(options.membership, actor, teamId, approvers.includes(member) ? [member] : [], member);
  if (result.created) await options.membership.onTeamCreated?.(orgId, teamId, requestId);
  await ctx.audit('group', teamId);
  return teamId;
}
