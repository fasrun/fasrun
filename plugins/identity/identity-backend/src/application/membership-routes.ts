import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  externalAccountLink,
  member as people,
  serviceAccount,
  serviceAccountToken,
  teamMember,
} from '../infrastructure/schema/index.js';
import { roleSet, batch, changeRoles, platformGrant, checkDelegate } from './membership-grants.js';
import { delegated, authorizeGrant, validateDepartment } from './invitation-service.js';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { ErrorCodes, FasrunError, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { CreateMemberInputSchema, personName, tenantGrant, type Member } from '@fasrun/plugin-identity-common';
import { z } from 'zod';
import { teamDepartments } from '../infrastructure/team-department-repository.js';
import { invitationStore, invitationTransaction } from '../infrastructure/invitation-repository.js';
import { createInvitationService, denied, grant, type Manager, type MembershipOptions } from './invitation-service.js';
import type { RegisterIdentityAdminRoutesOptions } from './identity-admin-routes.js';
import { guardLastAdmin } from './member-offboarding-service.js';
export interface MembershipRoutes extends MembershipOptions {
  githubGrants?: (org: string, ids: string[]) => Promise<Map<string, string | null>>;
  assets?: (
    org: string,
    id: string,
  ) => Promise<{ ownedNodes: unknown[]; activeWorks: unknown[]; pendingTodoCount: number }>;
  session: (token: string) => Promise<Member | undefined>;
  stats: (orgId: string) => Promise<(id: string) => { repoCount: number; nodeCount: number }>;
}
const name = z.string().trim().min(1).max(200),
  slug = z.string().trim().min(1).max(100);
const teamForm = z.object({ name, slug, leadMemberId: z.string().optional() });
export function membershipRoutes(
  server: FastifyInstance,
  prefix: string,
  options: RegisterIdentityAdminRoutesOptions,
  o: MembershipRoutes,
  fail: (reply: FastifyReply, error: unknown) => unknown,
) {
  const service = createInvitationService(o);
  const db = o.database;
  const dir = options.directoryRepository;
  const publicRoute = {
    fasrunAuth: {
      permission: 'public',
      risk: { readOnly: true, destructive: false, idempotent: true },
      summary: 'Preview a hashed invitation capability',
    },
  };
  server.get(prefix + '/invitations/preview', { config: publicRoute }, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    try {
      return await service.preview(z.object({ token: z.string().max(160) }).parse(req.query).token);
    } catch (e) {
      return fail(reply, e);
    }
  });
  server.post(
    prefix + '/invitations/accept',
    {
      config: {
        fasrunAuth: {
          permission: 'public',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Redeem a bounded invitation',
        },
      },
    },
    async (req, reply) => {
      reply.header('cache-control', 'no-store');
      try {
        const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
        const session = bearer ? await o.session(bearer).catch(() => undefined) : undefined;
        return await service.accept(req.body, session);
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  type Ctx = { m: Manager; body: unknown; id: string; req: FastifyRequest; store: ReturnType<typeof invitationStore> };
  function route(
    method: 'PUT' | 'GET' | 'POST' | 'DELETE' | 'PATCH',
    path: string,
    access: 'admin' | 'lead' | 'view' | 'directory',
    run: (ctx: Ctx) => Promise<unknown>,
  ) {
    server.route({
      method,
      url: prefix + path,
      config: {
        fasrunAuth: {
          permission: access === 'admin' ? 'member.manage' : 'authenticated',
          risk: { readOnly: method === 'GET', destructive: method === 'DELETE', idempotent: method === 'GET' },
          summary: method + ' ' + path,
        },
      },
      async handler(req, reply) {
        reply.header('cache-control', 'no-store');
        try {
          const principal = req.fasrunPrincipal;
          if (
            !principal ||
            principal.kind !== 'member' ||
            (principal.orgId === PLATFORM_ORG_ID) !== path.startsWith('/platform/')
          )
            denied();
          if (
            access === 'view' &&
            principal.credentialKind !== 'oidc' &&
            principal.scopes?.length &&
            !principal.scopes.includes('work.view')
          )
            denied();
          // Authenticated directory endpoints also accept OIDC team leads. PATs still require member.manage.
          const { credentialKind, scopes } = principal;
          const restricted =
            credentialKind === 'pat' ||
            (credentialKind !== 'oidc' && scopes?.length && !scopes.includes('openid') && !scopes.includes('*'));
          if (access === 'directory' && restricted && !scopes?.includes('member.manage')) denied();
          const { orgId } = principal,
            actorId = principal.memberId ?? principal.principalId;
          const store = invitationStore(db, orgId);
          const assignments = await store.roles.listActiveRoleAssignments(orgId, actorId);
          if (path.startsWith('/platform/')) {
            if (
              !(await options.isPlatformAdmin?.(actorId)) ||
              (options.authorizeAssignment && !(await options.authorizeAssignment(principal, 'org.provision')))
            )
              denied();
            return await run({
              m: { actorId, orgId, admin: true, teams: [], requestId: String(req.id) },
              req,
              store,
              body: req.body,
              id: (req.params as { id: string }).id,
            });
          }
          const joined = await dir.listTeamsForMember(orgId, actorId);
          const admin =
            assignments.some(
              (r) => r.roleCode === 'org_admin' && r.scopeType === 'organization' && r.scopeRefId === orgId,
            ) &&
            (!options.authorizeAssignment || (await options.authorizeAssignment(principal, 'member.manage')));
          const teams = assignments
            .filter(
              (r) =>
                r.roleCode === 'team_lead' &&
                joined.some((t) => t.id === r.scopeRefId) &&
                r.scopeType === 'team' &&
                (!req.fasrunScope?.teamId || req.fasrunScope.teamId === r.scopeRefId),
            )
            .map((r) => r.scopeRefId);
          const active = (await dir.listTeams(orgId))
            .filter((t) => !t.deactivatedAt && (admin || teams.includes(t.id)))
            .map((t) => t.id);
          if (
            !admin &&
            access !== 'view' &&
            (access === 'admin' || !active.length || (restricted && !principal.scopes?.includes('member.manage')))
          )
            denied();
          const m = { orgId, actorId, admin, teams: active, requestId: String(req.id) };
          const result = await run({ m, req, store, body: req.body, id: (req.params as { id: string }).id });
          if (method === 'POST' && ['/teams', '/members', '/invitations'].includes(path)) reply.code(201);
          return result;
        } catch (error) {
          return fail(reply, error);
        }
      },
    });
  }
  async function external(org: string, ids: string[]) {
    const l = externalAccountLink;
    const [links, grants] = await Promise.all([
      ids.length
        ? db.withOrg(org, (tx) =>
            tx
              .select({
                memberId: l.memberId,
                provider: l.provider,
                externalUserId: l.externalUserId,
                externalUsername: l.externalUsername,
              })
              .from(l)
              .where(and(eq(l.orgId, org), eq(l.status, 'linked'), inArray(l.memberId, ids))),
          )
        : [],
      o.githubGrants?.(org, ids),
    ]);
    const groups = Map.groupBy(links, (r) => r.memberId);
    return (id: string) => {
      const rows = groups.get(id) ?? [],
        github = rows.find((r) => r.provider === 'github');
      return {
        githubUsername: github?.externalUsername ?? null,
        githubOAuth: !!github && grants?.get(id) === github.externalUserId,
        linkedProviders: rows.map((l) => l.provider),
      };
    };
  }
  route('GET', '/teams', 'view', async ({ m, req }) => {
    const stats = await o.stats(m.orgId);
    const mine = await dir.listTeamsForMember(m.orgId, m.actorId);
    const teams = (await dir.listTeams(m.orgId)).filter(
      (t) =>
        !t.deactivatedAt &&
        (m.admin ||
          m.teams.includes(t.id) ||
          (mine.some((v) => v.id === t.id) && (!req.fasrunScope?.teamId || t.id === req.fasrunScope.teamId))),
    );
    const roles = await invitationStore(db, m.orgId).roles.listAllActiveRoleAssignments(m.orgId);
    async function teamInfo(teamId: string, designated?: string | null) {
      const { members, departments } = await teamDepartments(db, m.orgId, teamId).read();
      const leads = members.filter(
        (p) =>
          !p.deactivatedAt &&
          roles.some(
            (r) =>
              r.scopeType === 'team' && r.scopeRefId === teamId && r.roleCode === 'team_lead' && r.memberId === p.id,
          ),
      );
      const lead = leads.find((p) => p.id === designated) ?? leads[0];
      return {
        leadMemberId: lead?.id,
        leadName: lead?.name,
        departmentCount: departments.length,
        memberCount: members.filter((p) => !p.deactivatedAt).length,
      };
    }
    const items = await Promise.all(
      teams.map(async (t) => ({
        ...t,
        ...stats(t.id),
        canManage: m.admin || m.teams.includes(t.id),
        ...(await teamInfo(t.id, t.leadMemberId)),
      })),
    );
    return { items, count: items.length };
  });
  function selectedTeam({ m, id, req }: Ctx, allowOrgAssignment = false) {
    const selected = req.fasrunScope?.teamId;
    const allTeams = allowOrgAssignment && m.admin && selected === null;
    if (!id || (!allTeams && selected !== id) || !m.teams.includes(id)) denied();
    return teamDepartments(db, m.orgId, id);
  }
  route('GET', '/teams/:id/directory', 'directory', async (ctx) => {
    const { m, id, store } = ctx;
    const [{ current, departments, members }, assignments, invites] = await Promise.all([
      selectedTeam(ctx).read(),
      store.roles.listAllActiveRoleAssignments(m.orgId),
      service.list(m),
    ]);
    const bindings = await external(
      m.orgId,
      members.map((p) => p.id),
    );
    const visible = assignments.filter(
      (r) =>
        (r.scopeType === 'team' && r.scopeRefId === id) ||
        (m.admin && r.scopeType === 'organization' && r.scopeRefId === m.orgId),
    );
    return {
      orgId: m.orgId,
      teamId: id,
      canAdmin: m.admin,
      departments,
      teams: [{ ...current, canManage: true, memberCount: members.filter((v) => !v.deactivatedAt).length }],
      members: members.map((v) => ({
        ...bindings(v.id),
        protectedMember:
          !m.admin &&
          assignments.some((r) => r.memberId === v.id && (r.roleCode === 'org_admin' || r.roleCode === 'team_lead')),
        ...v,
        status: v.deactivatedAt ? 'deactivated' : 'active',
        teams: [current],
        roles: visible
          .filter((r) => r.memberId === v.id)
          .map((r) => ({
            assignmentId: r.id,
            roleCode: r.roleCode,
            scopeType: r.scopeType,
            scopeRefId: r.scopeRefId,
            scopeName: r.scopeType === 'team' ? current.name : '全组织',
          })),
      })),
      invitations: invites.items
        .filter((v) => v.teamIds.includes(id))
        .map((v) => ({ ...v, teamIds: [id], canManage: v.canManage && v.teamIds.length === 1 })),
    };
  });
  route('PATCH', '/teams/:id/members/:memberId/name', 'directory', async (ctx) => {
    // Names belong to the organization member, even when edited from a team directory.
    if (!ctx.m.admin) denied();
    const repo = selectedTeam(ctx);
    const { memberId } = z.object({ memberId: z.string().min(1).max(64) }).parse(ctx.req.params);
    const input = z
      .object({
        name: name.refine((value) => !!personName(value) && !/\p{Cc}/u.test(value), '请输入有效的成员姓名'),
        title: z.string().trim().min(1).max(120).nullable().optional(),
        membershipId: z.string().min(1).max(64),
        memberVersion: z.number().int().positive(),
      })
      .strict()
      .parse(ctx.body);
    const updated = await repo.renameMember(memberId, input.membershipId, input.memberVersion, input.name, input.title);
    await service.audit(ctx.m, 'member_renamed', { teamId: ctx.id, memberId });
    return updated;
  });
  const deptId = z.string().min(1).max(64);
  const department = z
    .object({
      name: z.string().trim().min(1).max(80),
      parentId: deptId.nullish(),
      leadMemberId: deptId.nullish(),
      sortOrder: z.number().int().min(0).max(2147483647).optional(),
    })
    .strict();
  route('POST', '/teams/:id/departments', 'directory', async (ctx) => {
    const repo = selectedTeam(ctx),
      input = department.parse(ctx.body);
    const created = await repo.create(input.name, ctx.m.actorId, input);
    await service.audit(ctx.m, 'department_created', { teamId: ctx.id, departmentId: created.id });
    return created;
  });
  for (const method of ['PATCH', 'DELETE'] as const)
    route(method, '/teams/:id/departments/:deptId', 'directory', async (ctx) => {
      const repo = selectedTeam(ctx),
        id = z.object({ deptId }).parse(ctx.req.params).deptId;
      const result =
        method === 'PATCH'
          ? await repo.update(id, department.partial().parse(ctx.body), ctx.m.actorId)
          : await repo.archive(id);
      await service.audit(ctx.m, method === 'PATCH' ? 'department_updated' : 'department_archived', {
        teamId: ctx.id,
        departmentId: id,
      });
      return { department: result };
    });
  route('POST', '/teams/:id/departments/assign', 'directory', async (ctx) => {
    const repo = selectedTeam(ctx, true);
    const input = z
      .union([
        z
          .object({
            departmentId: z.string().min(1).max(64).nullable(),
            selection: z
              .array(
                z
                  .object({
                    membershipId: z.string().min(1).max(64),
                    version: z.number().int().positive(),
                  })
                  .strict(),
              )
              .min(1)
              .max(200),
          })
          .strict(),
        z
          .object({
            memberId: deptId.optional(),
            memberIds: z.array(deptId).min(1).max(200).optional(),
            primaryDepartmentId: deptId.nullable(),
            secondaryDepartmentIds: z.array(deptId).max(200).optional(),
          })
          .strict()
          .refine((v) => !!v.memberId !== !!v.memberIds),
      ])
      .parse(ctx.body);
    const departmentId = 'selection' in input ? input.departmentId : input.primaryDepartmentId;
    const protectedIds = ctx.m.admin
      ? []
      : (await ctx.store.roles.listAllActiveRoleAssignments(ctx.m.orgId))
          .filter((r) => r.roleCode === 'org_admin' || (r.roleCode === 'team_lead' && r.memberId !== ctx.m.actorId))
          .map((r) => r.memberId);
    const memberIds = await repo.assign(
      departmentId,
      'selection' in input ? input.selection : [...new Set(input.memberIds ?? [input.memberId!])],
      ctx.m.actorId,
      'selection' in input ? undefined : input.secondaryDepartmentIds,
      protectedIds,
    );
    await service.audit(ctx.m, 'department_members_assigned', {
      teamId: ctx.id,
      departmentId,
      memberIds,
      secondaryDepartmentIds: 'selection' in input ? undefined : input.secondaryDepartmentIds,
    });
    return { count: memberIds.length };
  });
  route('GET', '/members', 'lead', async ({ m, store, req }) => {
    const { q, teamId, status } = req.query as Record<string, string>;
    if (teamId && !m.teams.includes(teamId)) denied();
    const teams = (await dir.listTeams(m.orgId)).filter((t) => m.teams.includes(t.id));
    const links = await Promise.all(
      teams.map(async (t) => ({
        team: { id: t.id, name: t.name },
        ...(await teamDepartments(db, m.orgId, t.id).read()),
      })),
    );
    const all = m.admin
      ? await dir.listMembers(m.orgId)
      : [...new Map(links.flatMap((l) => l.members.map((v) => [v.id, v] as const))).values()];
    const assignments = await store.roles.listAllActiveRoleAssignments(m.orgId);
    const profiles = await db.withOrg(m.orgId, (tx) =>
      tx
        .select({ id: people.id, title: people.title, lastActiveAt: people.lastActiveAt })
        .from(people)
        .where(eq(people.orgId, m.orgId)),
    );
    const items = all
      .map((v) => ({
        ...profiles.find((p) => p.id === v.id),
        id: v.id,
        oidcLinked: 'oidcLinked' in v ? v.oidcLinked : !!v.externalSubject,
        ...(teamId || links.length === 1
          ? links.find((l) => !teamId || l.team.id === teamId)?.members.find((p) => p.id === v.id)
          : {}),
        email: v.email,
        name: v.name,
        source: v.source,
        deactivatedAt: v.deactivatedAt,
        status: v.deactivatedAt ? 'deactivated' : 'active',
        teams: links.flatMap((l) => {
          const p = l.members.find((x) => x.id === v.id);
          return p
            ? [
                {
                  ...l.team,
                  primaryDepartmentId: p.primaryDepartmentId,
                  secondaryDepartmentIds: p.secondaryDepartmentIds,
                },
              ]
            : [];
        }),
        roles: assignments
          .filter((a) => a.memberId === v.id && (m.admin || (a.scopeType === 'team' && m.teams.includes(a.scopeRefId))))
          .map((a) => ({
            assignmentId: a.id,
            roleCode: a.roleCode,
            scopeType: a.scopeType,
            scopeRefId: a.scopeRefId,
            scopeName:
              teams.find((t) => t.id === a.scopeRefId)?.name ??
              (a.scopeType === 'organization' ? '全组织' : a.scopeRefId),
          })),
      }))
      .filter(
        (v) =>
          (!q || (v.name + ' ' + v.email).toLowerCase().includes(q.toLowerCase())) &&
          (!status || v.status === status) &&
          (!teamId || v.teams.some((t) => t.id === teamId)),
      );
    const bindings = await external(
      m.orgId,
      items.map((v) => v.id),
    );
    return {
      items: items.map((v) => ({ ...v, ...bindings(v.id) })),
      departments: links.flatMap((l) => l.departments.map((d) => ({ ...d, teamId: l.team.id }))),
      count: items.length,
      canAdmin: m.admin,
    };
  });
  route('POST', '/members', 'admin', async ({ m, body }) => {
    const input = CreateMemberInputSchema.parse(body);
    const id = newId('mem');
    const initial = invitationStore(db, m.orgId);
    for (const role of input.roleCodes) authorizeGrant(m, input.teamIds, role);
    await validateDepartment(initial, m, input.teamIds, input.departmentId);
    const prior = await initial.directory.findMemberByEmail(m.orgId, input.email);
    const account = prior
      ? undefined
      : await service.ensure(initial, m, id, input.email, input.name, input.teamIds, input.roleCode);
    const created = await invitationTransaction(db, m.orgId, async (s) => {
      const prev = await s.directory.findMemberByEmail(m.orgId, input.email);
      if (prev)
        throw new FasrunError(ErrorCodes.CONFLICT, prev.deactivatedAt ? '成员已离职，请重新激活' : '成员已存在', {
          problemCode: prev.deactivatedAt ? 'identity.member_deactivated' : 'identity.member_exists',
          memberId: prev.id,
        });
      const sub = account?.id;
      const member = await s.directory.createMember({
        id,
        orgId: m.orgId,
        name: input.name,
        email: input.email,
        externalSubject: sub ?? input.externalSubject ?? null,
        source: input.source,
        createdBy: m.actorId,
      });
      await grant(s, m, id, input.roleCode, input.teamIds, input.roleCodes, input.departmentId);
      if (input.title)
        await s.db.withOrg(m.orgId, (tx) =>
          tx
            .update(people)
            .set({ title: input.title })
            .where(and(eq(people.orgId, m.orgId), eq(people.id, id))),
        );
      await service.audit(m, 'member_created', {
        memberId: id,
        teamIds: input.teamIds,
        roleCode: input.roleCode,
        roleCodes: input.roleCodes,
      });
      return member;
    });
    await options.onWelcome?.(m.orgId, created.id);
    return { member: created };
  });
  route('POST', '/members/:id/reactivate', 'admin', async ({ m, id, body }) => {
    const result = await invitationTransaction(db, m.orgId, async (s) => {
      const input = tenantGrant.parse(body ?? {});
      await service.validate(s, m, input.teamIds, input.roleCode);
      const old = await s.directory.getMemberById(m.orgId, id);
      if (!old?.deactivatedAt) denied();
      // Reactivation must not resurrect former admin grants or old team access.
      for (const role of await s.roles.listActiveRoleAssignments(m.orgId, id))
        await s.roles.revokeRoleAssignment(m.orgId, role.id);
      for (const team of await s.directory.listTeamsForMember(m.orgId, id))
        await s.directory.removeMemberFromTeam(m.orgId, team.id, id);

      const member = await s.directory.reactivateMember(m.orgId, id, m.actorId);
      await grant(s, m, id, input.roleCode, input.teamIds, input.roleCodes, input.departmentId);
      await service.audit(m, 'member_reactivated', { memberId: id, ...input });
      return { member };
    });
    if (result.member?.externalSubject) await o.keycloak?.enableUser(result.member.externalSubject, m.orgId);
    return result;
  });
  route('POST', '/roles/:id/revoke', 'lead', async ({ m, id }) => {
    const role = await invitationTransaction(db, m.orgId, async (s) => {
      const target = (await s.roles.listAllActiveRoleAssignments(m.orgId)).find((a) => a.id === id);
      if (!target || target.scopeType === 'platform' || target.roleCode.startsWith('platform_')) denied();
      if (!m.admin) {
        if (target.scopeType !== 'team' || !delegated.has(target.roleCode)) denied();
        await checkDelegate(s, m, target.scopeRefId, target.memberId);
      }
      if (target.roleCode === 'org_admin' && target.scopeType === 'organization' && target.scopeRefId === m.orgId)
        await guardLastAdmin(s.directory, s.roles, m.orgId, target.memberId);
      await s.roles.revokeRoleAssignment(m.orgId, id);
      return target;
    });
    await service.audit(m, 'role_revoked', { assignmentId: id, memberId: role.memberId, roleCode: role.roleCode });
    return { ok: true };
  });
  route('POST', '/teams', 'admin', async ({ m, body }) =>
    invitationTransaction(db, m.orgId, async (s) => {
      const input = teamForm.parse(body);
      if ((await s.directory.listTeams(m.orgId)).some((t) => t.slug === input.slug))
        throw new FasrunError(ErrorCodes.CONFLICT, '团队标识已存在');
      const team = await s.directory.createTeam({
        name: input.name,
        slug: input.slug,
        orgId: m.orgId,
        createdBy: m.actorId,
      });
      if (input.leadMemberId) {
        const lead = await s.directory.getMemberById(m.orgId, input.leadMemberId);
        if (!lead || lead.deactivatedAt) denied();
        await grant(s, m, lead.id, 'team_lead', [team.id]);
        await s.directory.updateTeam(m.orgId, team.id, { leadMemberId: lead.id });
      }
      await service.audit(m, 'team_created', { id: team.id, leadMemberId: input.leadMemberId ?? null });
      return { team };
    }),
  );
  route('PATCH', '/teams/:id', 'lead', async ({ m, id, body }) =>
    invitationTransaction(db, m.orgId, async (s) => {
      if (!m.teams.includes(id)) denied();
      const input = teamForm.partial().extend({ revokePreviousLead: z.boolean().optional() }).strict().parse(body);
      if (input.leadMemberId) {
        if (!m.admin) denied();
        const person = await s.directory.getMemberById(m.orgId, input.leadMemberId);
        if (!person || person.deactivatedAt) denied();
        const leads = (await s.roles.listAllActiveRoleAssignments(m.orgId)).filter(
          (a) => a.roleCode === 'team_lead' && a.scopeType === 'team' && a.scopeRefId === id,
        );
        const designated = (await s.directory.listTeams(m.orgId)).find((t) => t.id === id)?.leadMemberId;
        const roster = await teamDepartments(s.db, m.orgId, id).read();
        const activeLeads = roster.members.filter((p) => !p.deactivatedAt && leads.some((a) => a.memberId === p.id));
        const previous = activeLeads.find((p) => p.id === designated) ?? activeLeads[0];
        await grant(s, m, person.id, 'team_lead', [id]);
        if (input.revokePreviousLead && previous && previous.id !== person.id) {
          const assignment = leads.find((a) => a.memberId === previous.id)!;
          await s.roles.revokeRoleAssignment(m.orgId, assignment.id);
          await service.audit(m, 'role_revoked', {
            assignmentId: assignment.id,
            memberId: previous.id,
            scopeRefId: id,
            roleCode: 'team_lead',
          });
        }
      }
      if (input.slug && (await s.directory.listTeams(m.orgId)).some((t) => t.id !== id && t.slug === input.slug))
        throw new FasrunError(ErrorCodes.CONFLICT, '团队标识已存在');
      const team = await s.directory.updateTeam(m.orgId, id, {
        ...(input.name ? { name: input.name } : {}),
        ...(input.slug ? { slug: input.slug } : {}),
        ...(input.leadMemberId ? { leadMemberId: input.leadMemberId } : {}),
      });
      await service.audit(m, 'team_updated', { id, ...input });
      return { team };
    }),
  );
  route('POST', '/teams/:id/deactivate', 'admin', async ({ m, id }) =>
    invitationTransaction(db, m.orgId, async (s) => {
      if (!m.teams.includes(id)) denied();
      for (const r of await s.roles.listAllActiveRoleAssignments(m.orgId))
        if (r.scopeType === 'team' && r.scopeRefId === id) await s.roles.revokeRoleAssignment(m.orgId, r.id);
      if ((await s.directory.listTeams(m.orgId)).filter((t) => !t.deactivatedAt).length <= 1)
        throw new FasrunError(ErrorCodes.CONFLICT, '至少保留一个活跃团队');
      await s.db.withOrg(m.orgId, async (tx) => {
        await tx.delete(teamMember).where(and(eq(teamMember.orgId, m.orgId), eq(teamMember.teamId, id)));
        const now = new Date();
        const affected = await tx
          .update(serviceAccount)
          .set({ deactivatedAt: now, updatedAt: now })
          .where(
            and(
              eq(serviceAccount.orgId, m.orgId),
              eq(serviceAccount.scopeType, 'team'),
              eq(serviceAccount.scopeRefId, id),
            ),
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
      await service.audit(m, 'team_deactivated', { id });
      return { team };
    }),
  );
  for (const remove of [true, false])
    route(
      remove ? 'DELETE' : 'POST',
      '/teams/:id/members' + (remove ? '/:memberId' : ''),
      'lead',
      async ({ m, id, body, req }) =>
        invitationTransaction(db, m.orgId, async (s) => {
          const key = z.object({ memberId: z.string().trim() }).parse(remove ? req.params : body).memberId;
          const memberId = !remove && key.includes('@') ? (await s.directory.findMemberByEmail(m.orgId, key))?.id : key;
          if (!memberId) denied();
          const member = await s.directory.getMemberById(m.orgId, memberId);
          if (!m.teams.includes(id) || !member || member.deactivatedAt) denied();
          const roles = await s.roles.listActiveRoleAssignments(m.orgId, memberId);
          const local = roles.filter((a) => a.scopeType === 'team' && a.scopeRefId === id);
          if (!m.admin && roles.some((a) => a.roleCode === 'team_lead' || a.roleCode === 'org_admin')) denied();
          if (!m.admin && local.some((a) => !['viewer', 'member'].includes(a.roleCode))) denied();
          if (remove) {
            for (const a of local) await s.roles.revokeRoleAssignment(m.orgId, a.id);
            await s.directory.removeMemberFromTeam(m.orgId, id, memberId);
          } else if (!(await s.directory.listTeamsForMember(m.orgId, memberId)).some((t) => t.id === id)) {
            if (roles.some((a) => a.scopeType === 'organization') || local.length)
              await s.directory.addMemberToTeam({ orgId: m.orgId, teamId: id, memberId, createdBy: m.actorId });
            else await grant(s, m, memberId, roles.some((a) => a.roleCode === 'member') ? 'member' : 'viewer', [id]);
          }
          await service.audit(m, remove ? 'team_member_removed' : 'team_member_added', { teamId: id, memberId });
          return { ok: true };
        }),
    );
  route('GET', '/invitations', 'lead', ({ m }) => service.list(m));
  route('POST', '/invitations', 'lead', ({ m, body }) => service.create(m, body));
  for (const action of ['resend', 'revoke'])
    route('POST', '/invitations/:id/' + action, 'lead', ({ m, id }) => service.change(m, id, action === 'resend'));
  route('GET', '/directory-candidates', 'lead', async ({ m, req }) => ({
    items: await o.candidates(m.orgId, z.object({ provider: z.enum(['feishu', 'slack']) }).parse(req.query).provider),
  }));

  for (const replace of [true, false])
    route(
      replace ? 'PUT' : 'POST',
      replace ? '/members/:id/roles' : '/roles/assign-batch',
      'lead',
      async ({ m, id, body, store }) => {
        const input = replace ? { ...roleSet.parse(body), memberIds: [id] } : batch.parse(body);
        const ids = [...new Set(input.memberIds)];
        const changes = await invitationTransaction(db, m.orgId, async (s) => {
          const result = [];
          for (const memberId of ids) result.push(...(await changeRoles(s, m, memberId, input, replace)));
          return result;
        });
        for (const { action, ...fields } of changes) await service.audit(m, action, fields);
        return {
          count: ids.length,
          roles: (await store.roles.listAllActiveRoleAssignments(m.orgId)).filter(
            (a) => ids.includes(a.memberId) && a.scopeType === input.scopeType && a.scopeRefId === input.scopeRefId,
          ),
        };
      },
    );
  route('GET', '/members/:id/offboarding-preview', 'admin', async ({ m, id, store }) => {
    const member = await dir.getMemberById(m.orgId, id);
    if (!member) denied();
    let blockedReason = member.deactivatedAt ? '成员已停用' : undefined;
    try {
      await guardLastAdmin(dir, store.roles, m.orgId, id);
    } catch (e) {
      if (!(e instanceof FasrunError)) throw e;
      blockedReason = e.message;
    }
    const [roles, teams, members, assets] = await Promise.all([
      store.roles.listActiveRoleAssignments(m.orgId, id),
      dir.listTeamsForMember(m.orgId, id),
      dir.listMembers(m.orgId),
      o.assets?.(m.orgId, id),
    ]);
    return {
      canOffboard: !blockedReason,
      blockedReason,
      activeRoleCount: roles.length,
      teams,
      ...assets,
      suggestedHandoverMembers: members
        .filter((v) => v.id !== id && !v.deactivatedAt)
        .map(({ id, name, email }) => ({ id, name, email })),
    };
  });
  route('GET', '/effective-permissions', 'view', async ({ m, req }) => {
    const q = z
      .object({
        memberId: z.string().optional(),
        scopeType: z.enum(['team', 'organization', 'personal']).default('organization'),
        scopeRefId: z.string().optional(),
        teamId: z.string().optional(),
      })
      .parse(req.query);
    const principalId = q.memberId ?? m.actorId;
    const scopeRefId =
      q.scopeRefId ?? (q.scopeType === 'team' ? q.teamId : q.scopeType === 'personal' ? principalId : m.orgId);
    if (
      !scopeRefId ||
      (q.scopeType === 'organization' && scopeRefId !== m.orgId) ||
      (q.scopeType === 'personal' && scopeRefId !== principalId)
    )
      denied();
    if (q.scopeType === 'team' && !(await dir.listTeams(m.orgId)).some((t) => t.id === scopeRefId && !t.deactivatedAt))
      denied();
    if (
      principalId !== m.actorId &&
      !m.admin &&
      (q.scopeType !== 'team' ||
        !m.teams.includes(scopeRefId) ||
        !(await dir.listMembersInTeam(m.orgId, scopeRefId)).some((p) => p.id === principalId) ||
        req.fasrunPrincipal?.credentialKind === 'pat')
    )
      denied();
    if (!(await dir.getMemberById(m.orgId, principalId))) denied();
    return options.authzService.getEffectivePermissions({
      orgId: m.orgId,
      principalId,
      principalKind: 'member',
      scopeType: q.scopeType,
      scopeRefId,
      ...(q.scopeType === 'team' ? { teamId: scopeRefId } : {}),
    });
  });
  route('GET', '/platform/roles', 'lead', async ({ m, store }) => ({
    members: (await dir.listMembers(m.orgId))
      .filter((p) => !p.deactivatedAt)
      .map(({ id, name, email }) => ({ id, name, email })),
    items: (await store.roles.listAllActiveRoleAssignments(m.orgId)).filter(
      (a) => a.scopeType === 'platform' && a.roleCode.startsWith('platform_'),
    ),
  }));
  route('POST', '/platform/roles/assign', 'lead', async ({ m, body }) => {
    const input = z
      .object({ memberId: z.string(), roleCode: z.enum(['platform_admin', 'platform_auditor']) })
      .strict()
      .parse(body);
    const assignment = await invitationTransaction(db, m.orgId, (s) => platformGrant(s, m.actorId, input));
    await service.audit(m, 'platform_role_assigned', input);
    return { assignment };
  });
  route('POST', '/platform/roles/:id/revoke', 'lead', async ({ m, id }) => {
    const target = await invitationTransaction(db, m.orgId, async (s) => {
      const role = (await s.roles.listAllActiveRoleAssignments(m.orgId)).find(
        (a) => a.id === id && a.scopeType === 'platform' && a.roleCode.startsWith('platform_'),
      );
      if (!role) denied();
      await guardLastAdmin(s.directory, s.roles, m.orgId, role.memberId);
      await s.roles.revokeRoleAssignment(m.orgId, id);
      return role;
    });
    await service.audit(m, 'platform_role_revoked', {
      assignmentId: id,
      memberId: target.memberId,
      roleCode: target.roleCode,
    });
    return { ok: true };
  });
}
