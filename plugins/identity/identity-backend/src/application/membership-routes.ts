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
    method: 'GET' | 'POST' | 'DELETE' | 'PATCH',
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
          if (!principal || principal.kind !== 'member' || principal.orgId === PLATFORM_ORG_ID) denied();
          if (access === 'view' && principal.scopes?.length && !principal.scopes.includes('work.view')) denied();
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
          const admin =
            assignments.some(
              (r) => r.roleCode === 'org_admin' && r.scopeType === 'organization' && r.scopeRefId === orgId,
            ) &&
            (!options.authorizeAssignment || (await options.authorizeAssignment(principal, 'member.manage')));
          const teams = assignments
            .filter(
              (r) =>
                r.roleCode === 'team_lead' &&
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
            (access === 'admin' ||
              !active.length ||
              (access !== 'directory' && principal.scopes?.length && !principal.scopes.includes('member.manage')))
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
    const items = await Promise.all(
      teams.map(async (t) => ({
        ...t,
        ...stats(t.id),
        canManage: m.admin || m.teams.includes(t.id),
        memberCount: (await dir.listMembersInTeam(m.orgId, t.id)).filter((v) => !v.deactivatedAt).length,
      })),
    );
    return { items, count: items.length };
  });
  function selectedTeam({ m, id, req }: Ctx) {
    if (!id || req.fasrunScope?.teamId !== id || !m.teams.includes(id)) denied();
    return teamDepartments(db, m.orgId, id);
  }
  route('GET', '/teams/:id/directory', 'directory', async (ctx) => {
    const { m, id, store } = ctx;
    const [{ current, departments, members }, assignments, invites] = await Promise.all([
      selectedTeam(ctx).read(),
      store.roles.listAllActiveRoleAssignments(m.orgId),
      service.list(m),
    ]);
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
        membershipId: z.string().min(1).max(64),
        memberVersion: z.number().int().positive(),
      })
      .strict()
      .parse(ctx.body);
    const updated = await repo.renameMember(memberId, input.membershipId, input.memberVersion, input.name);
    await service.audit(ctx.m, 'member_renamed', { teamId: ctx.id, memberId });
    return updated;
  });
  route('POST', '/teams/:id/departments', 'directory', async (ctx) => {
    const repo = selectedTeam(ctx);
    const input = z
      .object({ name: z.string().trim().min(1).max(80) })
      .strict()
      .parse(ctx.body);
    const created = await repo.create(input.name, ctx.m.actorId);
    await service.audit(ctx.m, 'department_created', { teamId: ctx.id, departmentId: created.id });
    return created;
  });
  route('POST', '/teams/:id/departments/assign', 'directory', async (ctx) => {
    const repo = selectedTeam(ctx);
    const { departmentId, selection } = z
      .object({
        departmentId: z.string().min(1).max(64).nullable(),
        selection: z
          .array(z.object({ membershipId: z.string().min(1).max(64), version: z.number().int().positive() }).strict())
          .min(1)
          .max(200),
      })
      .strict()
      .parse(ctx.body);
    const memberIds = await repo.assign(departmentId, selection);
    await service.audit(ctx.m, 'department_members_assigned', { teamId: ctx.id, departmentId, memberIds });
    return { count: memberIds.length };
  });
  route('GET', '/members', 'lead', async ({ m, store, req }) => {
    const { q, teamId, status } = req.query as Record<string, string>;
    if (teamId && !m.teams.includes(teamId)) denied();
    const teams = (await dir.listTeams(m.orgId)).filter((t) => m.teams.includes(t.id));
    const links = await Promise.all(
      teams.map(async (t) => ({
        team: { id: t.id, name: t.name },
        members: await dir.listMembersInTeam(m.orgId, t.id),
      })),
    );
    const all = m.admin
      ? await dir.listMembers(m.orgId)
      : [...new Map(links.flatMap((l) => l.members.map((v) => [v.id, v] as const))).values()];
    const assignments = await store.roles.listAllActiveRoleAssignments(m.orgId);
    const items = all
      .map((v) => ({
        id: v.id,
        email: v.email,
        name: v.name,
        source: v.source,
        deactivatedAt: v.deactivatedAt,
        status: v.deactivatedAt ? 'deactivated' : 'active',
        teams: links.filter((l) => l.members.some((x) => x.id === v.id)).map((l) => l.team),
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
    return { items, count: items.length, canAdmin: m.admin };
  });
  route('POST', '/members', 'admin', async ({ m, body }) => {
    const input = CreateMemberInputSchema.parse(body);
    const id = newId('mem');
    const initial = invitationStore(db, m.orgId);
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
      await grant(s, m, id, input.roleCode, input.teamIds);
      await service.audit(m, 'member_created', { memberId: id, teamIds: input.teamIds, roleCode: input.roleCode });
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
      await grant(s, m, id, input.roleCode, input.teamIds);
      await service.audit(m, 'member_reactivated', { memberId: id, ...input });
      return { member };
    });
    if (result.member?.externalSubject) await o.keycloak?.enableUser(result.member.externalSubject, m.orgId);
    return result;
  });
  route('POST', '/roles/:id/revoke', 'admin', async ({ m, id }) => {
    const role = await invitationTransaction(db, m.orgId, async (s) => {
      const target = (await s.roles.listAllActiveRoleAssignments(m.orgId)).find((a) => a.id === id);
      if (!target || target.scopeType === 'platform' || target.roleCode.startsWith('platform_')) denied();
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
      }
      await service.audit(m, 'team_created', { id: team.id, leadMemberId: input.leadMemberId ?? null });
      return { team };
    }),
  );
  route('PATCH', '/teams/:id', 'admin', async ({ m, id, body }) => {
    if (!m.teams.includes(id)) denied();
    const input = teamForm.pick({ name: true, slug: true }).partial().parse(body);
    if (input.slug && (await dir.listTeams(m.orgId)).some((t) => t.id !== id && t.slug === input.slug))
      throw new FasrunError(ErrorCodes.CONFLICT, '团队标识已存在');
    const team = await dir.updateTeam(m.orgId, id, {
      ...(input.name ? { name: input.name } : {}),
      ...(input.slug ? { slug: input.slug } : {}),
    });
    await service.audit(m, 'team_updated', { id });
    return { team };
  });
  route('POST', '/teams/:id/deactivate', 'admin', async ({ m, id }) =>
    invitationTransaction(db, m.orgId, async (s) => {
      if (!m.teams.includes(id)) denied();
      for (const r of await s.roles.listAllActiveRoleAssignments(m.orgId))
        if (r.scopeType === 'team' && r.scopeRefId === id) await s.roles.revokeRoleAssignment(m.orgId, r.id);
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
}
