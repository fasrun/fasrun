import { requirePlatformScope } from '@fasrun/backend-defaults';
import { PLATFORM_ROLES, emailAddress } from '@fasrun/plugin-identity-common';
import { platformAssignment } from './platform-grants.js';
import { saveOrganizationMail, testOrganizationMail, type OrgMailTransport } from './organization-mail.js';
import { visibleMemberEmail } from './search-provider.js';
import { manageScim, directoryLogs } from './scim-admin.js';
import { approvalRoles } from './rbac-evaluator.js';
import { checkApprovers, deactivateTeam, finishTeamExit } from './team-exit.js';
import { organizationMailReady, TEAM_GROUP_ROLES } from '@fasrun/plugin-identity-common';
import { isDefaultOrgAdmin, reconcileTeamLead } from '../infrastructure/rbac-repository.js';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  externalAccountLink,
  member as people,
  memberPreference,
  team as teamsTable,
  teamMember,
  teamDepartment,
  teamUserGroup,
  teamUserGroupMember,
  organization,
} from '../infrastructure/schema/index.js';
import { isRestrictedCredential } from './credential-policy.js';
import { roleSet, batch, changeRoles, platformGrant, checkDelegate } from './membership-grants.js';
import { delegated, authorizeGrant, validateDepartment } from './invitation-service.js';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { ErrorCodes, FasrunError, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { CreateMemberInputSchema, personName, tenantGrant, type Member } from '@fasrun/plugin-identity-common';
import { z } from 'zod';
import { teamUserGroups } from '../infrastructure/team-user-groups.js';
import { teamInfoFields, organizationInfoFields } from '../infrastructure/directory-repository.js';
import { renameOrganizationMember, teamDepartments } from '../infrastructure/team-department-repository.js';
import { invitationStore, invitationTransaction } from '../infrastructure/invitation-repository.js';
import { createInvitationService, denied, grant, type Manager, type MembershipOptions } from './invitation-service.js';
import type { RegisterIdentityAdminRoutesOptions } from './identity-admin-routes.js';
import { guardLastAdmin } from './member-offboarding-service.js';
export interface MembershipRoutes extends MembershipOptions {
  onTeamCreated?: (orgId: string, teamId: string, requestId: string) => Promise<void>;
  onTeamExit?: (m: Manager, teamId: string, memberId?: string) => Promise<void>;
  revokeGithub?: (org: string, member: string) => Promise<void>;

  mail?: OrgMailTransport;
  sealSmsSecret?: (value: string) => unknown;
  oidcConfigured?: boolean;
  feishuRedirectUrl?: string;
  accountIntegrations?: {
    list: (orgId: string) => Promise<unknown>;
    save: (actor: Manager, provider: 'feishu' | 'slack', body: unknown) => Promise<unknown>;
    remove: (actor: Manager, provider: 'feishu' | 'slack') => Promise<unknown>;
    verify: (actor: Manager, provider: 'feishu' | 'slack') => Promise<unknown>;
  };
  feishuConnectionStatus?: (orgId: string) => Promise<unknown>;
  sendFeishuTestMessage?: (orgId: string, openId: string) => Promise<void>;
  accountBindings?: (org: string) => Promise<string[]>;
  githubGrants?: (org: string, ids: string[]) => Promise<Map<string, string | null>>;
  assets?: (
    org: string,
    id: string,
  ) => Promise<{ ownedNodes: unknown[]; activeWorks: unknown[]; pendingTodoCount: number }>;
  session: (token: string) => Promise<Member | undefined>;
  stats: (orgId: string) => Promise<(id: string) => { repoCount: number; nodeCount: number }>;
}
const name = z.string().trim().min(1).max(200);
const teamName = z
  .string()
  .refine((value) => !/\p{Cc}/u.test(value), '团队名称不能包含控制字符')
  .pipe(z.string().trim().min(1));
const shortName = (value: string) => Array.from(value).length <= 64;
const slug = z
  .string()
  .trim()
  .regex(
    /^[a-z0-9][a-z0-9_-]{0,63}$/,
    '团队标识须以小写字母或数字开头，仅支持小写字母、数字、短横线和下划线，最多 64 字符',
  );
const logoSchema = z
  .string()
  .max(174764)
  .refine((encoded) => {
    if (encoded.length > 174764) return false;
    const png = Buffer.from(encoded, 'base64');
    if (png.length < 57 || png.length > 128 * 1024 || png.toString('base64') !== encoded) return false;
    if (
      png.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
      png.toString('hex', png.length - 12) !== '0000000049454e44ae426082'
    )
      return false;
    return [png.readUInt32BE(16), png.readUInt32BE(20)].every((size) => size > 0 && size <= 2048);
  }, '请上传 128 KB 以内、宽高不超过 2048 像素的 PNG 图片');
const teamForm = z.object({
  name: teamName.refine(shortName, '团队名称最多 64 字符'),
  slug,
  leadMemberId: z.string().optional(),
});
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
  async function mailReady(orgId: string) {
    if (!o.mail?.configured || !o.mail.portalConfigured) return false;
    const [row] = await db.withOrg(orgId, (tx) =>
      tx
        .select({
          config: organizationInfoFields.mailConfig,
          smtp: organizationInfoFields.mailSmtpPasswordConfigured,
          http: organizationInfoFields.mailHttpSecretConfigured,
        })
        .from(organization)
        .where(currentOrg(orgId)),
    );
    return !!row && organizationMailReady(row.config, row.smtp, row.http);
  }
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
  type Ctx = {
    reply: FastifyReply;
    m: Manager;
    body: unknown;
    id: string;
    req: FastifyRequest;
    store: ReturnType<typeof invitationStore>;
  };
  function route(
    method: 'PUT' | 'GET' | 'POST' | 'DELETE' | 'PATCH',
    path: string,
    access: 'admin' | 'lead' | 'view' | 'directory',
    run: (ctx: Ctx) => Promise<unknown>,
  ) {
    server.route({
      method,
      url: prefix + path,
      ...(path.startsWith('/platform/') ? { preHandler: requirePlatformScope } : {}),
      config: {
        fasrunAuth: {
          permission: path.startsWith('/platform/')
            ? 'org.provision'
            : access === 'admin'
              ? 'member.manage'
              : 'authenticated',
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
            (access === 'view' || (method === 'GET' && path === '/teams')) &&
            isRestrictedCredential(principal) &&
            !principal.scopes?.includes('work.view')
          )
            denied();
          // Authenticated directory endpoints also accept OIDC team leads. PATs still require member.manage.
          const { scopes } = principal;
          const restricted = isRestrictedCredential(principal);
          if (access === 'directory' && restricted && !scopes?.includes('member.manage')) denied();
          const { orgId } = principal,
            actorId = principal.memberId ?? principal.principalId;
          const store = invitationStore(db, orgId);
          const assignments = await store.roles.listActiveRoleAssignments(orgId, actorId);
          if (path.startsWith('/platform/')) {
            if (
              restricted ||
              !(await options.isPlatformAdmin?.(actorId)) ||
              (options.authorizeAssignment && !(await options.authorizeAssignment(principal, 'org.provision')))
            )
              denied();
            return await run({
              m: { actorId, orgId, admin: true, teams: [], requestId: String(req.id) },
              req,
              reply,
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
                req.fasrunScope?.teamId === r.scopeRefId,
            )
            .map((r) => r.scopeRefId);
          const viewingTeamLogo = path === '/teams/:id/logo';
          const allTeamLogos =
            viewingTeamLogo &&
            assignments.some(
              (a) =>
                a.scopeType === 'organization' &&
                a.scopeRefId === orgId &&
                ['org_admin', 'operator', 'budget_admin'].includes(a.roleCode),
            );
          const active = (await dir.listTeams(orgId))
            .filter(
              (t) =>
                !t.deactivatedAt &&
                (admin ||
                  teams.includes(t.id) ||
                  allTeamLogos ||
                  (viewingTeamLogo && joined.some((j) => j.id === t.id))),
            )
            .map((t) => t.id);
          if (!admin && access !== 'view' && (access === 'admin' || !active.length || restricted)) denied();
          const m = { orgId, actorId, admin, teams: active, requestId: String(req.id) };
          const result = await run({ m, req, reply, store, body: req.body, id: (req.params as { id: string }).id });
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
  async function teamRoster(
    orgId: string,
    teamId: string,
    designated: string | null | undefined,
    assignments: readonly { memberId: string; roleCode: string; scopeType: string; scopeRefId: string }[],
  ) {
    const ids = new Set(
      assignments
        .filter((r) => r.scopeType === 'team' && r.scopeRefId === teamId && r.roleCode === 'team_lead')
        .map((r) => r.memberId),
    );
    const members = await db.withOrg(orgId, (tx) =>
      tx
        .select({ id: people.id, name: people.name, email: people.email })
        .from(teamMember)
        .innerJoin(people, and(eq(people.id, teamMember.memberId), eq(people.orgId, orgId)))
        .where(
          and(
            eq(teamMember.orgId, orgId),
            eq(teamMember.teamId, teamId),
            isNull(people.deactivatedAt),
            eq(people.suspended, false),
          ),
        )
        .orderBy(people.name, people.id),
    );
    const leads = members.filter((p) => ids.has(p.id)).map((p) => ({ ...p, primary: p.id === designated }));
    return { leads, memberCount: members.length };
  }
  const departmentCountFor = (orgId: string, teamId: string) =>
    and(eq(teamDepartment.orgId, orgId), eq(teamDepartment.teamId, teamId), isNull(teamDepartment.archivedAt));
  route('GET', '/teams', 'lead', async ({ m, store }) => {
    const stats = await o.stats(m.orgId);
    const teams = (await dir.listTeams(m.orgId)).filter((t) => m.teams.includes(t.id));
    const roles = await store.roles.listAllActiveRoleAssignments(m.orgId);
    async function teamInfo(teamId: string, designated?: string | null) {
      const [{ leads, memberCount }, departmentCount] = await Promise.all([
        teamRoster(m.orgId, teamId, designated, roles),
        db.withOrg(m.orgId, async (tx) => await tx.$count(teamDepartment, departmentCountFor(m.orgId, teamId))),
      ]);
      const lead = leads.find((p) => p.primary);
      return { leadMemberId: lead?.id, leadName: lead?.name, departmentCount, memberCount };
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
  function selectedTeam({ m, id }: Ctx) {
    // The manager's team list is already restricted to the selected, active lead membership.
    if (!id || !m.teams.includes(id)) denied();
    return teamDepartments(db, m.orgId, id);
  }
  const currentOrg = (id: string) =>
    and(eq(organization.id, id), isNull(organization.archivedAt), isNull(organization.deactivatedAt));
  for (const kind of ['org', 'team'] as const) {
    route('GET', kind === 'org' ? '/organization/logo' : '/teams/:id/logo', 'view', async ({ m, id, req, reply }) => {
      const missing = () => new FasrunError(ErrorCodes.NOT_FOUND, '未设置 Logo');
      if (kind === 'team' && !m.teams.includes(id)) throw missing();
      const [image] = await db.withOrg(m.orgId, async (tx) => {
        const member = and(eq(people.orgId, m.orgId), eq(people.id, m.actorId), isNull(people.deactivatedAt));
        if (kind === 'org')
          return tx
            .select({ logo: organization.logoPng, version: organization.version })
            .from(organization)
            .innerJoin(people, member)
            .where(currentOrg(m.orgId));
        return tx
          .select({ logo: teamsTable.logoPng, version: teamsTable.version })
          .from(teamsTable)
          .innerJoin(organization, currentOrg(m.orgId))
          .innerJoin(people, member)
          .where(and(eq(teamsTable.orgId, m.orgId), eq(teamsTable.id, id), isNull(teamsTable.deactivatedAt)));
      });
      if (!image?.logo) throw missing();
      const tag = '"' + kind + '-logo-' + image.version + '"';
      reply
        .header('etag', 'W/' + tag)
        .header('cache-control', 'private, max-age=300')
        .header('x-content-type-options', 'nosniff');
      if (
        req.headers['if-none-match']?.split(',').some((v) => v.trim() === '*' || v.trim().replace(/^W\//, '') === tag)
      ) {
        reply.code(304);
        return null;
      }
      reply.type('image/png');
      return Buffer.from(image.logo, 'base64');
    });
  }
  route('GET', '/organization/info', 'admin', async ({ m }) => {
    const [info] = await db.withOrg(m.orgId, (tx) =>
      tx
        .select({
          ...organizationInfoFields,
          stats: {
            teamCount: tx.$count(teamsTable, and(eq(teamsTable.orgId, m.orgId), isNull(teamsTable.deactivatedAt))),
            memberCount: tx.$count(people, and(eq(people.orgId, m.orgId), isNull(people.deactivatedAt))),
          },
        })
        .from(organization)
        .where(currentOrg(m.orgId)),
    );
    if (!info) denied();
    return {
      ...info,
      mailService: {
        encryptionConfigured: o.mail?.configured ?? false,
        portalUrlConfigured: o.mail?.portalConfigured ?? false,
        mailConfig: info.mailConfig,
        mailSmtpPasswordConfigured: info.mailSmtpPasswordConfigured,
        mailHttpSecretConfigured: info.mailHttpSecretConfigured,
      },
      oidcConfigured: !!o.oidcConfigured,
      feishuRedirectUrl: o.feishuRedirectUrl,
      accountBindings: await o.accountBindings?.(m.orgId),
      accountIntegrations: await o.accountIntegrations?.list(m.orgId),
    };
  });
  route('PUT', '/organization/mail-service', 'admin', async ({ m, body, reply }) => {
    const result = await saveOrganizationMail(db, m.orgId, body, o.mail);
    if ('status' in result) {
      reply.code(result.status);
      return result;
    }
    await service.audit(m, 'organization_mail_service_updated', {
      provider: result.mailConfig?.provider,
      version: result.version,
    });
    return result;
  });
  route('POST', '/organization/mail-service/test', 'admin', async ({ m, body, reply }) => {
    const result = await testOrganizationMail(db, m.orgId, body, o.mail);
    if ('status' in result) {
      reply.code(result.status);
      return result;
    }
    await service.audit(m, 'organization_mail_service_tested', result);
    return result;
  });
  const scim = '/organization/scim';
  route('GET', scim, 'admin', ({ m }) => manageScim(db, o.audit, m, 'get'));
  route('POST', scim, 'admin', ({ m, body }) => manageScim(db, o.audit, m, 'enable', body));
  route('PATCH', scim, 'admin', ({ m, body }) => manageScim(db, o.audit, m, 'edit', body));
  route('DELETE', scim, 'admin', ({ m }) => manageScim(db, o.audit, m, 'delete'));
  route('POST', scim + '/tokens/refresh', 'admin', ({ m }) => manageScim(db, o.audit, m, 'refresh'));
  route('POST', scim + '/tokens/:id/revoke', 'admin', ({ m, id }) =>
    manageScim(db, o.audit, m, 'revoke', undefined, id),
  );
  route('GET', '/organization/directory-sync/logs', 'admin', ({ m, req }) => directoryLogs(db, m.orgId, req.query));
  const accounts = o.accountIntegrations;
  if (accounts) {
    const path = '/organization/account-integrations/:id';
    const provider = z.enum(['feishu', 'slack']);
    route('PUT', path, 'admin', ({ m, id, body }) => accounts.save(m, provider.parse(id), body));
    route('POST', path + '/verify', 'admin', ({ m, id }) => accounts.verify(m, provider.parse(id)));
    route('DELETE', path, 'admin', ({ m, id }) => accounts.remove(m, provider.parse(id)));
    route(
      'GET',
      '/organization/account-integrations/feishu/connection-status',
      'admin',
      ({ m }) => o.feishuConnectionStatus?.(m.orgId) ?? Promise.resolve({ state: 'unavailable' }),
    );
    const testTimes = new Map<string, number[]>();
    route('POST', '/organization/account-integrations/feishu/test-message', 'admin', async ({ m, reply, body }) => {
      z.strictObject({}).parse(body ?? {});
      const send = o.sendFeishuTestMessage;
      if (!send) return reply.code(503).send({ detail: '飞书消息服务尚未配置' });
      const links = await dir.listExternalAccountLinksForMember(m.orgId, m.actorId);
      const link = links.find((l) => l.provider === 'feishu' && l.status === 'linked');
      if (!link?.externalUserId)
        return reply.code(422).send({ detail: '当前账号尚未关联飞书，请先同步飞书通讯录或通过飞书登录关联' });
      const now = Date.now();
      for (const [key, times] of testTimes) if (times[times.length - 1]! <= now - 60000) testTimes.delete(key);
      const key = m.orgId + ':' + m.actorId;
      const times = (testTimes.get(key) ?? []).filter((t) => t > now - 60000);
      if (times.length >= 5) return reply.code(429).send({ detail: '每分钟最多发送 5 条测试消息，请稍后重试' });
      testTimes.set(key, [...times, now]);
      await send(m.orgId, link.externalUserId);
      await service.audit(m, 'feishu_test_message_sent', {});
      return { sent: true };
    });
  }
  const mailLabel = z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[^<>\r\n]+$/);
  const expected = z.number().int().positive().optional();
  const staleOrganization = (version: number) =>
    new FasrunError(ErrorCodes.CONFLICT, '组织配置已被其他管理员更新，请刷新后重试', { version });
  route('PATCH', '/organization', 'admin', async ({ m, body }) => {
    const { expectedVersion, ...input } = z
      .object({
        expectedVersion: expected,
        name: z
          .string()
          .trim()
          .min(1)
          .refine((v) => Array.from(v).length <= 64)
          .optional(),
        logoPng: logoSchema.nullish(),
        notificationMailEnabled: z.boolean().optional(),
        smsSignature: z.string().trim().min(1).max(40).nullish(),
        smsTemplateId: z
          .string()
          .trim()
          .regex(/^[a-zA-Z0-9_.-]{1,100}$/)
          .nullish(),
        memberPatDays: z.number().int().min(1).max(90).nullish(),
        watermarkEnabled: z.boolean().optional(),
        mailSubject: mailLabel.optional(),
        mailSenderName: mailLabel.optional(),
        watermark: z
          .object({
            name: z.boolean(),
            email: z.boolean(),
            custom: z.string().trim().max(64),
            opacity: z.number().int().min(1).max(50),
            timestamp: z.boolean().optional(),
          })
          .strict()
          .refine((v) => v.name || v.email || !!v.timestamp || !!v.custom)
          .optional(),
        memberSecurity: z
          .object({
            passwordDays: z.number().int().min(1).max(3650).nullable().default(null),
            idleMinutes: z.number().int().min(1).max(525600).nullable(),
            durationHours: z.number().int().min(1).max(8760).nullable(),
            twoStep: z.boolean().default(false),
            maskEmail: z.boolean(),
            searchOnly: z.boolean(),
            projectOnly: z.boolean().default(false),
          })
          .strict()
          .refine((v) => !v.idleMinutes || !v.durationHours || v.idleMinutes <= 60 * v.durationHours)
          .optional(),
        accountProviders: z
          .object({ feishu: z.boolean().optional(), slack: z.literal(false).optional() })
          .strict()
          .optional(),
        timezone: z
          .string()
          .min(1)
          .max(80)
          .refine((zone) => {
            try {
              new Intl.DateTimeFormat('zh-CN', { timeZone: zone });
              return true;
            } catch {
              return false;
            }
          })
          .optional(),
      })
      .strict()
      .refine((value) => Object.keys(value).some((k) => k !== 'expectedVersion'))
      .parse(body);
    if (input.accountProviders?.feishu && !(await o.accountBindings?.(m.orgId))?.includes('feishu')) denied();
    const row = await db.withOrg(m.orgId, async (tx) => {
      // Resolve legacy rows against the old default before changing it for the first time.
      if (input.timezone) {
        const [previous] = await tx
          .select({ timezone: organization.timezone })
          .from(organization)
          .where(currentOrg(m.orgId))
          .for('update');
        if (previous && previous.timezone !== input.timezone)
          await tx
            .update(memberPreference)
            .set({
              options: sql`${memberPreference.options} || jsonb_build_object('timezoneExplicit', ${memberPreference.timezone} <> ${previous.timezone})`,
            })
            .where(
              and(eq(memberPreference.orgId, m.orgId), sql`not (${memberPreference.options} ? 'timezoneExplicit')`),
            );
      }
      const [updated] = await tx
        .update(organization)
        .set({
          ...input,
          // A Feishu-only toggle must preserve the Slack setting (including startup bindings).
          ...(input.accountProviders?.feishu !== undefined && input.accountProviders.slack === undefined
            ? {
                accountProviders: sql`coalesce(${organization.accountProviders}, '{}'::jsonb) || ${JSON.stringify(input.accountProviders)}::jsonb`,
              }
            : {}),
          updatedAt: new Date(),
          version: sql`${organization.version}+1`,
        })
        .where(
          and(
            currentOrg(m.orgId),
            expectedVersion === undefined ? undefined : eq(organization.version, expectedVersion),
            input.memberPatDays ? sql`${organization.maxPatDays} >= ${input.memberPatDays}` : undefined,
          ),
        )
        .returning({ id: organization.id, version: organization.version });
      if (updated) return updated;
      if (expectedVersion !== undefined) {
        const [current] = await tx
          .select({ version: organization.version })
          .from(organization)
          .where(currentOrg(m.orgId));
        if (current && current.version !== expectedVersion) throw staleOrganization(current.version);
      }
      return denied();
    });
    const { logoPng, ...fields } = input;
    await service.audit(m, 'organization_updated', { ...fields, logoChanged: logoPng !== undefined });
    return row;
  });
  route('PUT', '/organization/sms', 'admin', async ({ m, body }) => {
    const input = z
      .discriminatedUnion('binding', [
        z.object({ binding: z.literal(false), expectedVersion: expected }).strict(),
        z
          .object({
            binding: z.literal(true),
            expectedVersion: expected,
            notifications: z.boolean(),
            endpoint: z
              .string()
              .trim()
              .max(1024)
              .url()
              .refine((value) => {
                try {
                  const url = new URL(value);
                  return (
                    ['https:', 'http:'].includes(url.protocol) &&
                    !url.username &&
                    !url.password &&
                    !url.search &&
                    !url.hash
                  );
                } catch {
                  return false;
                }
              }),
            token: z.string().trim().min(1).max(2048).optional(),
          })
          .strict(),
      ])
      .parse(body);
    const version = await db.withOrg(m.orgId, async (tx) => {
      const [row] = await tx
        .select({
          version: organization.version,
          endpoint: organization.smsEndpoint,
          configured: organizationInfoFields.smsTokenConfigured,
        })
        .from(organization)
        .where(currentOrg(m.orgId))
        .for('update');
      if (!row) denied();
      if (input.expectedVersion !== undefined && row.version !== input.expectedVersion)
        throw staleOrganization(row.version);
      if (input.binding && !input.token && (!row.configured || row.endpoint !== input.endpoint)) denied();
      const secret = input.binding && input.token ? o.sealSmsSecret?.(input.token) : undefined;
      if (input.binding && input.token && !secret) denied();
      await tx
        .update(organization)
        .set({
          smsBindingEnabled: input.binding,
          ...(input.binding ? { smsEndpoint: input.endpoint, smsNotificationsEnabled: input.notifications } : {}),
          ...(secret ? { smsTokenEnvelope: secret } : {}),
          updatedAt: new Date(),
          version: sql`${organization.version}+1`,
        })
        .where(currentOrg(m.orgId));
      return row.version + 1;
    });
    await service.audit(m, 'organization_sms_updated', {
      binding: input.binding,
      notifications: input.binding && input.notifications,
    });
    return { id: m.orgId, version };
  });
  route('PUT', '/members/manager', 'admin', async ({ m, body }) => {
    const { memberIds, managerMemberId } = z
      .object({
        memberIds: z.array(z.string().min(1).max(64)).min(1).max(200),
        managerMemberId: z.string().min(1).max(64).nullable(),
      })
      .strict()
      .parse(body);
    await db.withOrg(m.orgId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${m.orgId + ':membership'},0))`);
      const rows = await tx
        .select({ id: people.id, parent: people.managerMemberId })
        .from(people)
        .where(and(eq(people.orgId, m.orgId), isNull(people.deactivatedAt)));
      const parents = new Map(rows.map((v) => [v.id, v.parent]));
      if (memberIds.some((id) => !parents.has(id))) denied();
      const seen = new Set(memberIds);
      for (let id = managerMemberId; id; id = parents.get(id) ?? null) {
        if (seen.has(id) || !parents.has(id)) denied();
        seen.add(id);
      }
      await tx
        .update(people)
        .set({ managerMemberId, updatedAt: new Date(), version: sql`${people.version}+1` })
        .where(and(eq(people.orgId, m.orgId), inArray(people.id, memberIds)));
    });
    await service.audit(m, 'member_manager_updated', { memberIds, managerMemberId });
    return { count: memberIds.length };
  });
  const groupPath = '/teams/:id/user-groups';
  route('GET', groupPath, 'lead', async ({ m, id }) => {
    if (!m.teams.includes(id)) denied();
    const directory = await teamUserGroups(db, m.orgId, id).read();
    const mask = (await dir.getOrganization(m.orgId))?.memberSecurity?.maskEmail;
    return {
      ...directory,
      people: directory.people.map((p) => ({ ...p, email: visibleMemberEmail(p, m.actorId, !!mask) })),
      canAdmin: m.admin,
    };
  });
  const groupName = z.object({ name: z.string().trim().min(1).max(64) }).strict();
  const memberId = z.string().min(1).max(64);
  for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
    route(method, method === 'POST' ? groupPath : groupPath + '/:groupId', 'lead', async ({ m, id, req, body }) => {
      if (!m.teams.includes(id)) denied();
      const groupId =
        method === 'POST' ? '' : z.object({ groupId: z.string().min(1).max(64) }).parse(req.params).groupId;
      const change =
        method === 'POST'
          ? groupName.parse(body)
          : method === 'DELETE'
            ? { delete: true as const }
            : z
                .union([
                  groupName,
                  z.object({ roles: z.array(z.enum(TEAM_GROUP_ROLES)).max(6) }).strict(),
                  z.object({ add: z.array(memberId).min(1).max(200) }).strict(),
                  z.object({ remove: memberId }).strict(),
                ])
                .parse(body);
      const result = await invitationTransaction(db, m.orgId, async (s) => {
        const groups = teamUserGroups(s.db, m.orgId, id);
        const before = groupId ? (await groups.read()).items.find((g) => g.id === groupId) : undefined;
        const old = before?.roleCodes ?? [];
        const next = 'roles' in change ? change.roles : 'delete' in change ? [] : old;
        const members = before?.memberIds ?? [];
        const affected =
          'add' in change
            ? [...new Set(change.add)].filter((v) => !members.includes(v))
            : 'remove' in change
              ? members.filter((v) => v === change.remove)
              : members;
        if (!('name' in change) && (old.length || next.length)) {
          if (!m.admin && [...old, ...next].some((code) => !delegated.has(code))) denied();
          for (const key of affected) await checkDelegate(s, m, id, key);
        }
        const saved = await groups.save(m.actorId, groupId, change);
        if ([...old, ...next].includes('team_lead'))
          await s.db.withOrg(m.orgId, (tx) => reconcileTeamLead(tx, m.orgId, id));
        const lost = old.filter((v) => 'remove' in change || !next.includes(v));
        const gained = next.filter((v) => 'add' in change || !old.includes(v));
        return { id: saved ?? groupId, lost, gained, affected };
      });
      const { lost, gained, affected } = result;
      await checkApprovers(o, m.orgId, affected, lost);
      await service.audit(
        m,
        method === 'POST' ? 'team_group_created' : method === 'DELETE' ? 'team_group_deleted' : 'team_group_updated',
        { teamId: id, groupId: result.id, ...change },
      );
      if ('roles' in change || lost.length || gained.length) {
        await service.audit(m, 'team_group_roles_updated', { teamId: id, groupId, affected, gained, lost });
        for (const memberId of affected)
          for (const roleCode of [...lost, ...gained])
            await service.audit(m, lost.includes(roleCode) ? 'role_revoked' : 'role_assigned', {
              memberId,
              roleCode,
              groupId,
              scopeType: 'team',
              scopeRefId: id,
            });
      }
      return { id: result.id };
    });
  }
  route('GET', '/teams/:id/info', 'lead', async ({ m, id, store }) => {
    if (!m.teams.includes(id)) denied();
    const [[info], resources, roles] = await Promise.all([
      db.withOrg(m.orgId, async (tx) =>
        tx
          .select({
            ...teamInfoFields,
            designated: teamsTable.leadMemberId,
            security: organization.memberSecurity,
            departmentCount: tx.$count(teamDepartment, departmentCountFor(m.orgId, id)),
          })
          .from(teamsTable)
          .innerJoin(organization, eq(organization.id, teamsTable.orgId))
          .where(and(eq(teamsTable.orgId, m.orgId), eq(teamsTable.id, id), isNull(teamsTable.deactivatedAt))),
      ),
      o.stats(m.orgId),
      store.roles.listAllActiveRoleAssignments(m.orgId),
    ]);
    if (!info) denied();
    const { designated, security, departmentCount, ...team } = info;
    const roster = await teamRoster(m.orgId, id, designated, roles);
    const leads = roster.leads.map((p) => ({ ...p, email: visibleMemberEmail(p, m.actorId, !!security?.maskEmail) }));
    const primary = leads.find((p) => p.primary);
    return {
      ...team,
      leads,
      lead: primary ? { id: primary.id, name: primary.name, email: primary.email } : null,
      stats: { memberCount: roster.memberCount, departmentCount, ...resources(id) },
    };
  });
  route('GET', '/teams/:id/directory', 'directory', async (ctx) => {
    const { m, id, store } = ctx;
    const [{ current, departments, members }, assignments, invites, groups] = await Promise.all([
      selectedTeam(ctx).read(),
      store.roles.listAllActiveRoleAssignments(m.orgId),
      service.list(m),
      db.withOrg(m.orgId, (tx) =>
        tx
          .select({ id: teamUserGroup.id, memberId: teamUserGroupMember.memberId, name: teamUserGroup.name })
          .from(teamUserGroup)
          .leftJoin(
            teamUserGroupMember,
            and(
              eq(teamUserGroupMember.groupId, teamUserGroup.id),
              eq(teamUserGroupMember.orgId, teamUserGroup.orgId),
              eq(teamUserGroupMember.teamId, teamUserGroup.teamId),
            ),
          )
          .where(and(eq(teamUserGroup.orgId, m.orgId), eq(teamUserGroup.teamId, id)))
          .orderBy(teamUserGroup.name),
      ),
    ]);
    const rosterIds = new Set(members.map((member) => member.id));
    const groupNames = new Map<string, string[]>();
    const userGroups = new Map<string, { id: string; name: string; memberIds: string[] }>();
    for (const group of groups) {
      const item = userGroups.get(group.id) ?? { id: group.id, name: group.name, memberIds: [] as string[] };
      userGroups.set(group.id, item);
      if (!group.memberId || !rosterIds.has(group.memberId)) continue;
      item.memberIds.push(group.memberId);
      const names = groupNames.get(group.memberId) ?? [];
      names.push(group.name);
      groupNames.set(group.memberId, names);
    }
    const bindings = await external(
      m.orgId,
      members.map((p) => p.id),
    );
    const mask = (await dir.getOrganization(m.orgId))?.memberSecurity?.maskEmail;
    const visible = assignments.filter(
      (r) =>
        (r.scopeType === 'team' && r.scopeRefId === id) ||
        (m.admin && r.scopeType === 'organization' && r.scopeRefId === m.orgId),
    );
    return {
      orgId: m.orgId,
      teamId: id,
      canAdmin: m.admin,
      mailReady: await mailReady(m.orgId),
      departments,
      userGroups: [...userGroups.values()],
      teams: [{ ...current, canManage: true, memberCount: members.filter((v) => !v.deactivatedAt).length }],
      members: members.map((v) => ({
        ...bindings(v.id),
        groupNames: groupNames.get(v.id) ?? [],
        protectedMember:
          !m.admin &&
          assignments.some((r) => r.memberId === v.id && (r.roleCode === 'org_admin' || r.roleCode === 'team_lead')),
        ...v,
        managerMemberId: v.managerMemberId && rosterIds.has(v.managerMemberId) ? v.managerMemberId : null,
        canResetPassword: m.admin && !!o.keycloak && v.oidcLinked && !v.deactivatedAt && v.source !== 'idp',
        email: visibleMemberEmail(v, m.actorId, !!mask),
        status: v.deactivatedAt ? 'deactivated' : 'active',
        teams: [current],
        roles: visible
          .filter((r) => r.memberId === v.id)
          .map((r) => ({
            assignmentId: r.id,
            source: r.source,
            groupId: r.groupId,
            groupName: r.groupName,
            ...(isDefaultOrgAdmin(r) ? { systemDefault: true } : {}),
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
  const profileInput = z
    .object({
      name: name.refine((value) => !!personName(value) && !/\p{Cc}/u.test(value), '请输入有效的成员姓名'),
      title: z.string().trim().min(1).max(120).nullable().optional(),
      memberVersion: z.number().int().positive(),
    })
    .strict();
  async function rename(ctx: Ctx, team: boolean) {
    if (!ctx.m.admin) denied();
    const { memberId } = z.object({ memberId: z.string().min(1).max(64) }).parse(ctx.req.params);
    const { m } = ctx;
    const input = team
      ? profileInput.extend({ membershipId: z.string().min(1).max(64) }).parse(ctx.body)
      : profileInput.parse(ctx.body);
    const updated =
      'membershipId' in input && typeof input.membershipId === 'string'
        ? await selectedTeam(ctx).renameMember(
            memberId,
            input.membershipId,
            input.memberVersion,
            input.name,
            input.title,
          )
        : await db.withOrg(m.orgId, (tx) =>
            renameOrganizationMember(tx, m.orgId, memberId, input.memberVersion, input.name, input.title),
          );
    await service.audit(m, 'member_renamed', { ...(team ? { teamId: ctx.id } : {}), memberId });
    const member = await syncMember(ctx, updated);
    return { ...member, member };
  }
  async function syncMember(ctx: Ctx, updated: Awaited<ReturnType<typeof renameOrganizationMember>>) {
    const { m } = ctx;
    const memberId = updated.id;
    const { externalSubject, email, ...member } = updated;
    if (o.keycloak && externalSubject && z.string().uuid().safeParse(externalSubject).success) {
      try {
        await o.keycloak.syncProfile(externalSubject, m.orgId, email, updated.name);
      } catch {
        ctx.req.log.warn({ orgId: m.orgId, memberId }, 'Keycloak member profile sync failed after rename');
      }
    }
    return member;
  }
  route('PATCH', '/members/:memberId/name', 'admin', (ctx) => rename(ctx, false));
  route('PATCH', '/teams/:id/members/:memberId/name', 'directory', (ctx) => rename(ctx, true));
  const deptId = z.string().min(1).max(64);
  const teamField = (max: number) =>
    z
      .string()
      .trim()
      .min(1)
      .max(max)
      .regex(/^[^\p{Cc}]+$/u)
      .nullable();
  route('PATCH', '/teams/:id/members/:memberId/profile', 'directory', async (ctx) => {
    const { m, id, store } = ctx;
    const repo = selectedTeam(ctx);
    const { memberId } = z.object({ memberId: deptId }).parse(ctx.req.params);
    const input = z
      .strictObject({
        membershipId: deptId,
        version: z.number().int().positive(),
        companyName: teamField(120),
        employeeNumber: teamField(64),
        departments: z.strictObject({ primary: deptId.nullable(), secondary: z.array(deptId).max(200) }).optional(),
        identity: profileInput.optional(),
      })
      .parse(ctx.body);
    if (input.identity && !m.admin) denied();
    await checkDelegate(store, m, id, memberId);
    const result = await repo.updateProfile(m.actorId, memberId, input);
    await service.audit(m, 'team_member_profile_updated', {
      teamId: id,
      memberId,
      identityChanged: !!input.identity,
      departmentsChanged: !!input.departments,
    });
    return { version: result.version, ...(result.person ? { member: await syncMember(ctx, result.person) } : {}) };
  });
  const resetTimes = new Map<string, number>();
  route('POST', '/teams/:id/members/:memberId/password-reset', 'admin', async (ctx) => {
    const { m, id, reply, req } = ctx;
    selectedTeam(ctx);
    if (isRestrictedCredential(req.fasrunPrincipal!)) denied();
    const { memberId } = z.object({ memberId: deptId }).parse(req.params);
    z.strictObject({}).parse(ctx.body ?? {});
    if (!o.keycloak) return reply.code(503).send({ detail: '尚未配置系统登录密码服务' });
    const [person] = await db.withOrg(m.orgId, (tx) =>
      tx
        .select({ subject: people.externalSubject, email: people.email, source: people.source })
        .from(teamMember)
        .innerJoin(people, and(eq(people.id, teamMember.memberId), eq(people.orgId, m.orgId)))
        .where(
          and(
            eq(teamMember.orgId, m.orgId),
            eq(teamMember.teamId, id),
            eq(teamMember.memberId, memberId),
            isNull(people.deactivatedAt),
            eq(people.suspended, false),
          ),
        ),
    );
    if (!person || person.source === 'idp' || !person.subject || !z.string().uuid().safeParse(person.subject).success)
      denied();
    const now = Date.now();
    for (const [key, time] of resetTimes) if (time <= now - 60000) resetTimes.delete(key);
    if (resetTimes.has(memberId)) return reply.code(429).send({ detail: '请在一分钟后重新发送' });
    resetTimes.set(memberId, now);
    await o.keycloak.sendPasswordResetEmail(person.subject, m.orgId, person.email);
    await service.audit(m, 'member_password_reset_requested', { teamId: id, memberId });
    return { sent: true };
  });
  const department = z
    .object({
      name: z.string().trim().min(1).max(255),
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
    const repo = selectedTeam(ctx);
    const input = z
      .union([
        z
          .object({
            departmentId: z.string().min(1).max(64).nullable(),
            append: z.literal(true).optional(),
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
    if ('selection' in input && input.append && !departmentId)
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请选择部门');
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
      'selection' in input && !!input.append,
    );
    await service.audit(ctx.m, 'department_members_assigned', {
      append: 'selection' in input && !!input.append,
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
        .select({
          id: people.id,
          title: people.title,
          lastActiveAt: people.lastActiveAt,
          ...(m.admin ? { managerMemberId: people.managerMemberId } : {}),
        })
        .from(people)
        .where(eq(people.orgId, m.orgId)),
    );
    const mask = (await dir.getOrganization(m.orgId))?.memberSecurity?.maskEmail;
    const items = all
      .map((v) => ({
        ...profiles.find((p) => p.id === v.id),
        id: v.id,
        oidcLinked: 'oidcLinked' in v ? v.oidcLinked : !!v.externalSubject,
        ...(teamId || links.length === 1
          ? links.find((l) => !teamId || l.team.id === teamId)?.members.find((p) => p.id === v.id)
          : {}),
        email: visibleMemberEmail(v, m.actorId, !!mask),
        name: v.name,
        memberVersion: 'memberVersion' in v ? v.memberVersion : v.version,
        source: v.source,
        deactivatedAt: v.deactivatedAt,
        suspended: v.suspended,
        status: v.deactivatedAt ? 'deactivated' : 'active',
        teams: links.flatMap((l) => {
          const p = l.members.find((x) => x.id === v.id);
          return p
            ? [
                {
                  ...l.team,
                  membershipId: p.membershipId,
                  version: p.version,
                  memberVersion: p.memberVersion,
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
            source: a.source,
            groupId: a.groupId,
            groupName: a.groupName,
            ...(isDefaultOrgAdmin(a) ? { systemDefault: true } : {}),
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
      items: items.map((v) => {
        const links = bindings(v.id);
        return { ...v, ...links, externalBindings: { ...links, oidcLinked: v.oidcLinked } };
      }),
      departments: links.flatMap((l) => l.departments.map((d) => ({ ...d, teamId: l.team.id }))),
      count: items.length,
      canAdmin: m.admin,
      mailReady: await mailReady(m.orgId),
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
      if (prev?.suspended) throw new FasrunError(ErrorCodes.CONFLICT, '该成员已禁用，请从成员详情重新激活');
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
  // Both states block access via deactivatedAt. Only a temporary suspension retains grants.
  for (const action of ['disable', 'enable'] as const) {
    route('POST', '/members/:id/' + action, 'admin', async ({ m, id }) =>
      invitationTransaction(db, m.orgId, async (s) => {
        const member = await s.directory.getMemberById(m.orgId, id);
        const suspend = action === 'disable';
        if (!member || id === m.actorId || (suspend ? member.deactivatedAt : !member.suspended)) denied();
        if (suspend) await guardLastAdmin(s.directory, s.roles, m.orgId, id);
        const now = new Date();
        const [updated] = await s.db.withOrg(m.orgId, (tx) =>
          tx
            .update(people)
            .set({
              suspended: suspend,
              deactivatedAt: suspend ? now : null,
              sessionsRevokedAt: now,
              updatedAt: now,
              version: sql`${people.version}+1`,
            })
            .where(
              and(
                eq(people.orgId, m.orgId),
                eq(people.id, id),
                eq(people.version, member.version),
                eq(people.suspended, !suspend),
              ),
            )
            .returning({ id: people.id }),
        );
        if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '成员状态已变更，请刷新后重试');
        await service.audit(m, suspend ? 'member_disabled' : 'member_reactivated', { memberId: id, temporary: true });
        return { ok: true };
      }),
    );
  }
  route('POST', '/members/:id/reactivate', 'admin', async ({ m, id, body }) => {
    const candidate = await dir.getMemberById(m.orgId, id);
    if (!candidate?.deactivatedAt || candidate.suspended) denied();
    const requested = tenantGrant.parse(body ?? {});
    await service.validate(invitationStore(db, m.orgId), m, requested.teamIds, requested.roleCode);
    if (candidate.externalSubject && o.keycloak) {
      try {
        await o.keycloak.enableUser(candidate.externalSubject, m.orgId);
      } catch (error) {
        await service.audit(m, 'reactivation_idp_sync_failed', { memberId: id, retryable: true, severity: 'high' });
        if (error instanceof FasrunError) throw error;
        throw new FasrunError(ErrorCodes.CONFLICT, 'Keycloak 同步失败，请重试');
      }
    }
    const result = await invitationTransaction(db, m.orgId, async (s) => {
      const input = requested;
      await service.validate(s, m, input.teamIds, input.roleCode);
      const old = await s.directory.getMemberById(m.orgId, id);
      if (!old?.deactivatedAt || old.externalSubject !== candidate.externalSubject || old.version !== candidate.version)
        denied();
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
    return result;
  });
  route('POST', '/roles/:id/revoke', 'lead', async ({ m, id }) => {
    const role = await invitationTransaction(db, m.orgId, async (s) => {
      const target = (await s.roles.listAllActiveRoleAssignments(m.orgId)).find(
        (a) => a.source !== 'group' && a.id === id,
      );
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
    await checkApprovers(o, m.orgId, [role.memberId], [role.roleCode]);
    await service.audit(m, 'role_revoked', {
      assignmentId: id,
      memberId: role.memberId,
      roleCode: role.roleCode,
      scopeType: role.scopeType,
      scopeRefId: role.scopeRefId,
    });
    return { ok: true };
  });
  route('POST', '/teams', 'admin', async ({ m, body }) => {
    const result = await invitationTransaction(db, m.orgId, async (s) => {
      const input = teamForm.parse(body);
      if ((await s.directory.listTeams(m.orgId)).some((t) => t.slug === input.slug))
        throw new FasrunError(ErrorCodes.CONFLICT, '团队标识已存在');
      let team = await s.directory.createTeam({
        name: input.name,
        slug: input.slug,
        orgId: m.orgId,
        createdBy: m.actorId,
      });
      if (input.leadMemberId) {
        const lead = await s.directory.getMemberById(m.orgId, input.leadMemberId);
        if (!lead || lead.deactivatedAt) denied();
        await grant(s, m, lead.id, 'team_lead', [team.id]);
        team = (await s.directory.updateTeam(m.orgId, team.id, { leadMemberId: lead.id })) ?? denied();
      }
      await service.audit(m, 'team_created', { id: team.id, leadMemberId: input.leadMemberId ?? null });
      return { team };
    });
    await o.onTeamCreated?.(m.orgId, result.team.id, m.requestId);
    return result;
  });
  route('PATCH', '/teams/:id', 'lead', async ({ m, id, body }) => {
    const { team, roleChanges } = await invitationTransaction(db, m.orgId, async (s) => {
      const roleChanges: { action: 'role_assigned' | 'role_revoked'; memberId: string; assignmentId: string }[] = [];
      if (!m.teams.includes(id)) denied();
      if (!m.admin && body && typeof body === 'object' && Object.hasOwn(body, 'slug')) denied();
      const input = teamForm
        .partial()
        .extend({
          name: teamName.optional(),
          logoPng: logoSchema.nullish(),
          leadMemberId: z.string().min(1).nullish(),
          revokePreviousLead: z.boolean().optional(),
          expectedVersion: z.number().int().positive().optional(),
        })
        .strict()
        .parse(body);
      if (input.name && !shortName(input.name)) {
        const current = (await s.directory.listTeams(m.orgId)).find((t) => t.id === id);
        if (current?.name !== input.name) teamForm.shape.name.parse(input.name);
      }
      if ((input.leadMemberId !== undefined || input.revokePreviousLead) && !m.admin) denied();
      if (input.leadMemberId !== undefined) {
        let added = false;
        if (input.leadMemberId) {
          const person = await s.directory.getMemberById(m.orgId, input.leadMemberId);
          if (!person || person.deactivatedAt || person.suspended) denied();
          const hasRole = (await s.roles.listActiveRoleAssignments(m.orgId, person.id)).some(
            (a) => a.roleCode === 'team_lead' && a.scopeType === 'team' && a.scopeRefId === id,
          );
          if (!hasRole) await grant(s, m, person.id, 'team_lead', [id]);
          added = !hasRole;
        }
        const leads = (await s.roles.listAllActiveRoleAssignments(m.orgId)).filter(
          (a) => a.roleCode === 'team_lead' && a.scopeType === 'team' && a.scopeRefId === id,
        );
        const assigned = added && leads.find((a) => a.memberId === input.leadMemberId);
        if (assigned)
          roleChanges.push({ action: 'role_assigned', memberId: assigned.memberId, assignmentId: assigned.id });
        const designated = (await s.directory.listTeams(m.orgId)).find((t) => t.id === id)?.leadMemberId;
        const roster = await teamDepartments(s.db, m.orgId, id).read();
        const activeLeads = roster.members.filter((p) => !p.deactivatedAt && leads.some((a) => a.memberId === p.id));
        const previous = activeLeads.find((p) => p.id === designated);
        if (input.revokePreviousLead && previous && previous.id !== input.leadMemberId) {
          const assignment = leads.find((a) => a.memberId === previous.id)!;
          if (assignment.source === 'group') denied();
          await s.roles.revokeRoleAssignment(m.orgId, assignment.id);
          roleChanges.push({ action: 'role_revoked', assignmentId: assignment.id, memberId: previous.id });
        }
      }
      if (input.slug && (await s.directory.listTeams(m.orgId)).some((t) => t.id !== id && t.slug === input.slug))
        throw new FasrunError(ErrorCodes.CONFLICT, '团队标识已存在');
      const team = await s.directory.updateTeam(
        m.orgId,
        id,
        {
          ...(input.name ? { name: input.name } : {}),
          ...(input.slug ? { slug: input.slug } : {}),
          ...(input.logoPng !== undefined ? { logoPng: input.logoPng } : {}),
          ...(input.leadMemberId !== undefined ? { leadMemberId: input.leadMemberId } : {}),
        },
        input.expectedVersion,
      );
      if (!team) {
        if (
          input.expectedVersion !== undefined &&
          (await s.directory.listTeams(m.orgId)).some((t) => t.id === id && !t.deactivatedAt)
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '团队信息已被其他管理员更新，请刷新后重试');
        denied();
      }
      const { logoPng, ...changes } = input;
      await service.audit(m, 'team_updated', {
        id,
        ...changes,
        ...(logoPng !== undefined ? { logoChanged: true } : {}),
      });
      return { team, roleChanges };
    });
    for (const { action, ...fields } of roleChanges)
      await service.audit(m, action, { ...fields, scopeType: 'team', scopeRefId: id, roleCode: 'team_lead' });
    return { team };
  });
  route('POST', '/teams/:id/deactivate', 'admin', async ({ m, id }) => {
    const result = await invitationTransaction(db, m.orgId, async (s) => {
      const { team, approvers } = await deactivateTeam(s, m, id);
      await service.audit(m, 'team_deactivated', { id });
      return { team, approvers };
    });
    await finishTeamExit(o, m, id, result.approvers);
    return { team: result.team };
  });
  for (const remove of [true, false])
    route(
      remove ? 'DELETE' : 'POST',
      '/teams/:id/members' + (remove ? '/:memberId' : ''),
      'lead',
      async ({ m, id, body, req }) => {
        const result = await invitationTransaction(db, m.orgId, async (s) => {
          const key = z.object({ memberId: z.string().trim() }).parse(remove ? req.params : body).memberId;
          const memberId = !remove && key.includes('@') ? (await s.directory.findMemberByEmail(m.orgId, key))?.id : key;
          if (!memberId) denied();
          const member = await s.directory.getMemberById(m.orgId, memberId);
          if (!m.teams.includes(id) || !member || member.deactivatedAt) denied();
          const roles = await s.roles.listActiveRoleAssignments(m.orgId, memberId);
          const local = roles.filter((a) => a.scopeType === 'team' && a.scopeRefId === id);
          if (!m.admin && roles.some((a) => a.roleCode === 'team_lead' || a.roleCode === 'org_admin')) denied();
          if (!m.admin && local.some((a) => !delegated.has(a.roleCode))) denied();
          if (remove) {
            if (!(await s.directory.listTeamsForMember(m.orgId, memberId)).some((t) => t.id === id)) denied();
            await s.directory.removeMemberFromTeam(m.orgId, id, memberId);
          } else if (!(await s.directory.listTeamsForMember(m.orgId, memberId)).some((t) => t.id === id)) {
            if (roles.some((a) => a.scopeType === 'organization') || local.length)
              await s.directory.addMemberToTeam({ orgId: m.orgId, teamId: id, memberId, createdBy: m.actorId });
            else await grant(s, m, memberId, roles.some((a) => a.roleCode === 'member') ? 'member' : 'viewer', [id]);
          }
          await service.audit(m, remove ? 'team_member_removed' : 'team_member_added', { teamId: id, memberId });
          const grants = remove ? approvalRoles(await s.roles.listOrgPermissionRules(m.orgId), 'pr.merge') : undefined;
          return { memberId, approver: local.some((a) => grants?.has(a.roleCode)) };
        });
        if (remove) {
          await finishTeamExit(o, m, id, result.approver ? [result.memberId] : [], result.memberId);
        }
        return { ok: true };
      },
    );
  route('GET', '/invitations', 'lead', async ({ m }) => ({
    ...(await service.list(m)),
    mailReady: await mailReady(m.orgId),
  }));
  route('GET', '/invitations/:id/link', 'lead', ({ m, id }) => service.readLink(m, id));
  route('POST', '/invitations/:id/reset', 'lead', ({ m, id }) => service.resetLink(m, id));
  route('POST', '/invitations', 'lead', ({ m, body }) => service.create(m, body));
  for (const action of ['resend', 'revoke'])
    route('POST', '/invitations/:id/' + action, 'lead', ({ m, id }) => service.change(m, id, action === 'resend'));
  route('GET', '/directory-candidates', 'lead', async ({ m, req }) => ({
    items: (
      await o.candidates(m.orgId, z.object({ provider: z.enum(['feishu', 'slack']) }).parse(req.query).provider)
    ).filter((p) => p.active !== false),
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
        for (const { action, ...fields } of changes) {
          if (action === 'role_revoked') await checkApprovers(o, m.orgId, [fields.memberId], [fields.roleCode]);
          await service.audit(m, action, fields);
        }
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
    let blockedReason = member.deactivatedAt && !member.suspended ? '成员已停用' : undefined;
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
    if (principalId !== m.actorId && (!req.fasrunPrincipal || isRestrictedCredential(req.fasrunPrincipal))) denied();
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
        !(await dir.listMembersInTeam(m.orgId, scopeRefId)).some((p) => p.id === principalId))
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
  route('POST', '/platform/members/invite', 'lead', async ({ m, body, reply }) => {
    const input = z
      .object({ name: z.string().trim().min(1).max(200), email: emailAddress, roleCode: z.enum(PLATFORM_ROLES) })
      .strict()
      .parse(body);
    const result = await service.invitePlatformMember(m, input);
    reply.code(201);
    return result;
  });
  route('GET', '/platform/roles', 'lead', async ({ m, store }) => ({
    invitations: (await store.list())
      .filter((i) => i.status === 'pending' && i.expiresAt.getTime() > Date.now())
      .map(({ id, email, roleCode, status, expiresAt }) => ({ id, email, roleCode, status, expiresAt })),
    members: (await dir.listMembers(m.orgId))
      .filter((p) => !p.deactivatedAt && !p.suspended)
      .map(({ id, name, email }) => ({ id, name, email })),
    items: (await store.roles.listAllActiveRoleAssignments(m.orgId)).filter(platformAssignment),
  }));
  route('POST', '/platform/roles/assign', 'lead', async ({ m, body }) => {
    const input = z
      .object({ memberId: z.string(), roleCode: z.enum(PLATFORM_ROLES) })
      .strict()
      .parse(body);
    const assignment = await invitationTransaction(db, m.orgId, (s) => platformGrant(s, m.actorId, input));
    await service.audit(m, 'platform_role_assigned', input);
    return { assignment };
  });
  route('POST', '/platform/roles/:id/revoke', 'lead', async ({ m, id }) => {
    const target = await invitationTransaction(db, m.orgId, async (s) => {
      const role = (await s.roles.listAllActiveRoleAssignments(m.orgId)).find(
        (a) => a.id === id && platformAssignment(a),
      );
      if (!role) denied();
      if (role.roleCode === 'platform_admin') await guardLastAdmin(s.directory, s.roles, m.orgId, role.memberId);
      for (const i of await s.list())
        if (i.acceptedMemberId === role.memberId && i.roleCode === role.roleCode && i.status === 'pending')
          await s.update(i.id, { status: 'revoked' });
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
