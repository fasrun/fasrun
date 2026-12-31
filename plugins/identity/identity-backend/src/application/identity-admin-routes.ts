import { invitationStore, invitationTransaction } from '../infrastructure/invitation-repository.js';
import { isRestrictedCredential } from './credential-policy.js';
import { checkDelegate, platformGrant } from './membership-grants.js';
import { denied, delegated } from './invitation-service.js';
// Permission-annotated HTTP routes for member/role management, directory sync, service accounts, and 5-step offboarding (SF-8 T002, D-2, R-identity-007).
import type { AuditService, AuthenticatedPrincipal } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import {
  organizationOnlyRoles,
  isPlatformRole,
  type PlatformRole,
  teamOnlyRoles,
  AssignRoleInputSchema,
  ConfirmExternalLinkInputSchema,
  CreateMemberInputSchema,
  CreateServiceAccountInputSchema,
  DeactivateMemberInputSchema,
  IssueServiceAccountTokenInputSchema,
  RotateServiceAccountTokenInputSchema,
  type ServiceAccountScopeType,
} from '@fasrun/plugin-identity-common';
import type {
  AuthzService,
  DirectorySyncService,
  MemberOffboardingService,
  ServiceAccountService,
} from '@fasrun/plugin-identity-node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { connectorDirectory, directoryBatchSchema } from './directory-sync-service.js';
import type { IdentityDirectoryRepository } from '../infrastructure/directory-repository.js';

import { permissionRuleRoutes } from './permission-rule-routes.js';
import { membershipRoutes, type MembershipRoutes } from './membership-routes.js';
export interface RegisterIdentityAdminRoutesOptions {
  membership?: MembershipRoutes;
  onWelcome?: (orgId: string, memberId: string) => Promise<void>;
  readonly prefix?: string;
  readonly directoryRepository: IdentityDirectoryRepository;
  readonly audit?: AuditService;
  readonly authorizeAssignment?: (
    principal: AuthenticatedPrincipal,
    permission: 'member.manage' | 'org.provision' | 'service_account.manage',
  ) => Promise<boolean>;
  readonly isPlatformAdmin?: (actorId: string) => Promise<boolean>;
  readonly authzService: AuthzService;
  readonly serviceAccountService: ServiceAccountService;
  readonly memberOffboardingService: MemberOffboardingService;
  readonly directorySyncService: DirectorySyncService;
}

function sendIdentityError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/identity.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'identity.validation_failed',
        detail: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
  }
  if (error instanceof FasrunError) {
    const status =
      error.code === ErrorCodes.UNAUTHORIZED
        ? 401
        : error.code === ErrorCodes.FORBIDDEN
          ? 403
          : error.code === ErrorCodes.NOT_FOUND
            ? 404
            : error.code === ErrorCodes.CONFLICT
              ? 409
              : error.code === ErrorCodes.VALIDATION_FAILED
                ? 422
                : 500;
    const problemCode = typeof error.details?.['problemCode'] === 'string' ? error.details['problemCode'] : error.code;
    return reply
      .status(status)
      .type('application/problem+json')
      .send({
        type: `https://fasrun.dev/errors/${problemCode}`,
        title: error.message,
        status,
        ...(typeof error.details?.['memberId'] === 'string' ? { memberId: error.details['memberId'] } : {}),
        ...(status === 409 && typeof error.details?.['version'] === 'number'
          ? { version: error.details['version'] }
          : {}),
        code: problemCode,
        detail: error.message,
      });
  }
  throw error;
}

export function registerIdentityAdminRoutes(
  server: FastifyInstance,
  options: RegisterIdentityAdminRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  const organizationOnly = async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.fasrunPrincipal?.serviceScope?.scopeType === 'team')
      return reply.code(403).send({ status: 403, code: 'identity.scope_forbidden' });
  };
  if (options.membership) permissionRuleRoutes(server, prefix, options.membership, sendIdentityError);
  if (options.membership) membershipRoutes(server, prefix, options, options.membership, sendIdentityError);
  else {
    // --- Members & Role Management ---
    server.get(
      `${prefix}/members`,
      {
        preHandler: organizationOnly,
        config: {
          fasrunAuth: {
            permission: 'member.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'List organization members including deactivated accounts',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const items = await options.directoryRepository.listMembers(principal.orgId);
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/members`,
      {
        preHandler: organizationOnly,
        config: {
          fasrunAuth: {
            permission: 'member.manage',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: 'Create or invite an organization member and attach optional teams',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = CreateMemberInputSchema.parse(request.body);
          if (payload.teamIds.length) {
            const active = new Set(
              (await options.directoryRepository.listTeams(principal.orgId))
                .filter((t) => t.deactivatedAt === null)
                .map((t) => t.id),
            );
            if (payload.teamIds.some((id) => !active.has(id)))
              throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid team');
          }
          const actorId = principal.memberId ?? principal.principalId;
          const created = await options.directoryRepository.createMember({
            orgId: principal.orgId,
            name: payload.name,
            email: payload.email,
            source: payload.source,
            ...(payload.externalSubject !== undefined ? { externalSubject: payload.externalSubject } : {}),
            createdBy: actorId,
          });
          for (const teamId of payload.teamIds) {
            await options.directoryRepository.addMemberToTeam({
              orgId: principal.orgId,
              teamId,
              memberId: created.id,
              createdBy: actorId,
            });
          }
          await options.onWelcome?.(principal.orgId, created.id);
          return reply.status(201).send({ member: created });
        } catch (error) {
          return sendIdentityError(reply, error);
        }
      },
    );
  }
  server.post(
    `${prefix}/members/:id/deactivate`,
    {
      preHandler: organizationOnly,
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Deactivate a member and execute the five-step offboarding workflow',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = DeactivateMemberInputSchema.parse(request.body ?? {});
        const result = await options.memberOffboardingService.offboardMember({
          orgId: principal.orgId,
          memberId: params.id,
          triggeredBy: 'manual',
          ...(body.handoverMemberId ? { handoverMemberId: body.handoverMemberId } : {}),
          ...(body.reason ? { reason: body.reason } : {}),
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ offboarding: result });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/roles/assign`,
    {
      config: {
        fasrunAuth: {
          // The host checks the target-specific permission after validating the assignment.
          permission: options.authorizeAssignment ? 'authenticated' : 'member.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Assign a built-in role with separation-of-duties and service-account human-role enforcement',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        if (principal.kind !== 'member' || isRestrictedCredential(principal)) denied();
        const payload = AssignRoleInputSchema.parse(request.body);
        if (payload.roleCode === 'machine_owner' || payload.scopeType === 'project' || payload.scopeType === 'personal')
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '不支持静态授予该角色或范围');
        const actorId = principal.memberId ?? principal.principalId;
        const requestId = String(request.headers['x-request-id'] ?? newId('req'));
        const platform =
          payload.scopeType === 'platform' ||
          payload.roleCode === 'platform_admin' ||
          payload.roleCode === 'platform_auditor';
        if (
          (platform &&
            (principal.orgId !== PLATFORM_ORG_ID ||
              payload.scopeType !== 'platform' ||
              payload.scopeRefId !== PLATFORM_ORG_ID ||
              !isPlatformRole(payload.roleCode) ||
              !(await options.isPlatformAdmin?.(actorId)))) ||
          (payload.scopeType === 'organization' && payload.scopeRefId !== principal.orgId)
        ) {
          await options.audit?.record(
            { orgId: principal.orgId, actorId, requestId },
            'identity.role_assignment_denied_platform_escalation',
            {
              memberId: payload.memberId,
              scopeType: payload.scopeType,
              scopeRefId: payload.scopeRefId,
              roleCode: payload.roleCode,
            },
          );
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'Role assignment outside authorized scope', {
            problemCode: 'identity.scope_forbidden',
          });
        }
        if (
          options.authorizeAssignment &&
          !(await options.authorizeAssignment(principal, platform ? 'org.provision' : 'member.manage'))
        ) {
          if (
            !options.membership ||
            !delegated.has(payload.roleCode) ||
            payload.scopeType !== 'team' ||
            (request.fasrunScope?.teamId && request.fasrunScope.teamId !== payload.scopeRefId)
          )
            denied();
          await checkDelegate(
            invitationStore(options.membership.database, principal.orgId),
            { orgId: principal.orgId, actorId, admin: false, requestId, teams: [payload.scopeRefId] },
            payload.scopeRefId,
            payload.memberId,
          );
        }
        if (!payload.memberId.startsWith('sac_')) {
          if (
            (!platform &&
              organizationOnlyRoles.has(payload.roleCode) &&
              (payload.scopeType !== 'organization' || payload.scopeRefId !== principal.orgId)) ||
            (teamOnlyRoles.has(payload.roleCode) && payload.scopeType !== 'team')
          )
            throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '角色与授权范围不匹配');
          const target = await options.directoryRepository.getMemberById(principal.orgId, payload.memberId);
          if (!target)
            throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid member', { problemCode: 'identity.scope_forbidden' });
          if (target.deactivatedAt)
            throw new FasrunError(ErrorCodes.CONFLICT, '已离职成员不可授予角色', {
              problemCode: 'identity.member_deactivated',
              memberId: target.id,
            });
        }
        if (payload.memberId.startsWith('sac_')) {
          await options.serviceAccountService.assertAssignableRole({
            orgId: principal.orgId,
            serviceAccountId: payload.memberId,
            roleCode: payload.roleCode,
            actorId,
            requestId,
          });
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            'Service accounts use scoped tokens rather than human member role assignments',
            {
              serviceAccountId: payload.memberId,
              problemCode: 'identity.service_account_role_unsupported',
            },
          );
        }
        if (
          payload.scopeType === 'team' &&
          !(await options.directoryRepository.listTeams(principal.orgId)).some(
            (t) => t.id === payload.scopeRefId && t.deactivatedAt === null,
          )
        )
          throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid team');
        if (
          payload.scopeType === 'team' &&
          !payload.memberId.startsWith('sac_') &&
          !(await options.directoryRepository.listTeamsForMember(principal.orgId, payload.memberId)).some(
            (t) => t.id === payload.scopeRefId && !t.deactivatedAt,
          )
        )
          throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请先将目标成员加入团队');
        if (platform && options.membership) {
          if (principal.kind !== 'member') denied();
          const assignment = await invitationTransaction(options.membership.database, principal.orgId, (s) =>
            platformGrant(s, actorId, {
              memberId: payload.memberId,
              roleCode: payload.roleCode as PlatformRole,
            }),
          );
          await options.audit?.record(
            { orgId: principal.orgId, actorId, requestId },
            'identity.platform_role_assigned',
            { ...payload },
          );
          return reply.status(201).send({ assignment });
        }
        const assignment = await options.authzService.assignRole({
          orgId: principal.orgId,
          memberId: payload.memberId,
          roleCode: payload.roleCode,
          scopeType: payload.scopeType,
          scopeRefId: payload.scopeRefId,
          actorId,
          requestId,
        });
        return reply.status(201).send({ assignment });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  // --- Directory Sync & Pending External Account Links ---
  server.post(
    `${prefix}/directory-sync`,
    {
      preHandler: organizationOnly,
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary:
            'Synchronize members from an external identity directory and trigger offboarding for deactivated accounts',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const source = request.body as { provider?: string; fromConnector?: boolean; deactivateMissing?: boolean };
        let trustedDirectory = false;
        let data = request.body;
        if (source?.fromConnector === true && options.membership) {
          const provider = source.provider;
          if (provider !== 'feishu' && provider !== 'slack')
            throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '无效目录来源');
          const sync = await connectorDirectory(
            options.membership,
            principal.orgId,
            provider,
            source.deactivateMissing === true,
          );
          trustedDirectory = sync.trustedDirectory;
          data = sync.payload;
        }
        const payload = directoryBatchSchema.parse(data);
        const result = await options.directorySyncService.syncDirectory({
          trustedDirectory,
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/directory-sync/runs`,
    {
      preHandler: organizationOnly,
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List historical identity directory synchronization runs',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await options.directorySyncService.listSyncRuns(principal.orgId);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/external-links/pending`,
    {
      preHandler: organizationOnly,
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List unlinked or ambiguous external account links awaiting organization admin confirmation',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await options.directorySyncService.listPendingExternalLinks(principal.orgId);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.delete(
    `${prefix}/external-links/:id`,
    {
      preHandler: organizationOnly,
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Ignore a pending link or unlink an external account',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.code(401).send();
      try {
        const { orgId } = principal;
        if (principal.kind !== 'member' || isRestrictedCredential(principal)) denied();
        const link = await options.directoryRepository.deleteExternalAccountLink?.(
          orgId,
          (request.params as { id: string }).id,
        );
        if (!link) return reply.code(404).send();
        if (link.provider === 'github' && link.memberId) await options.membership?.revokeGithub?.(orgId, link.memberId);
        await options.audit?.record(
          { orgId, actorId: principal.memberId ?? principal.principalId, requestId: request.id },
          'identity.external_account_removed',
          { linkId: link.id, provider: link.provider, memberId: link.memberId },
        );
        return reply.code(204).send();
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/external-links/:id/confirm`,
    {
      preHandler: organizationOnly,
      config: {
        fasrunAuth: {
          permission: 'member.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Confirm and bind a pending external account link to an active organization member',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = ConfirmExternalLinkInputSchema.parse(request.body);
        const link = await options.directorySyncService.confirmExternalLink({
          orgId: principal.orgId,
          linkId: params.id,
          memberId: body.memberId,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ link });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  const serviceScope = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      if (!options.membership || !options.authorizeAssignment) return;
      const p = request.fasrunPrincipal;
      if (!p || p.kind !== 'member' || isRestrictedCredential(p)) denied();
      if (await options.authorizeAssignment(p, 'service_account.manage')) return;
      const { id } = request.params as { id?: string };
      const account = id
        ? await options.serviceAccountService.getServiceAccount(p.orgId, id)
        : ((request.method === 'GET' ? request.query : request.body) as
            { scopeType?: string; scopeRefId?: string } | undefined);
      const teamId = account?.scopeRefId;
      if (
        !teamId ||
        account?.scopeType !== 'team' ||
        (request.fasrunScope?.teamId && request.fasrunScope.teamId !== teamId)
      )
        denied();
      const actor = p.memberId ?? p.principalId;
      const s = invitationStore(options.membership.database, p.orgId);
      if (
        !(await s.directory.listTeamsForMember(p.orgId, actor)).some((t) => !t.deactivatedAt && t.id === teamId) ||
        !(await s.roles.listActiveRoleAssignments(p.orgId, actor)).some(
          (r) => r.scopeType === 'team' && r.scopeRefId === teamId && r.roleCode === 'team_lead',
        )
      )
        denied();
    } catch (e) {
      return sendIdentityError(reply, e);
    }
  };
  // --- Service Accounts & Tokens ---
  server.get(
    `${prefix}/service-accounts`,
    {
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List organization and team service accounts',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as {
        scopeType?: ServiceAccountScopeType;
        scopeRefId?: string;
        includeDeactivated?: string;
      };
      const items = await options.serviceAccountService.listServiceAccounts(principal.orgId, {
        ...(query.scopeType ? { scopeType: query.scopeType } : {}),
        ...(query.scopeRefId ? { scopeRefId: query.scopeRefId } : {}),
        includeDeactivated: query.includeDeactivated === 'true',
      });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/service-accounts`,
    {
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Create an organization or team service account',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreateServiceAccountInputSchema.parse(request.body);
        const serviceAccount = await options.serviceAccountService.createServiceAccount({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ serviceAccount });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/service-accounts/:id/deactivate`,
    {
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Deactivate a service account (soft deactivation, revokes all active tokens)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const serviceAccount = await options.serviceAccountService.deactivateServiceAccount({
          orgId: principal.orgId,
          serviceAccountId: params.id,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ serviceAccount });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/service-accounts/:id/tokens`,
    {
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List non-secret token metadata for a service account',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const params = request.params as { id: string };
      const items = await options.serviceAccountService.listTokens(principal.orgId, params.id);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/service-accounts/:id/tokens`,
    {
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Issue a scoped, expiring token for a service account (plaintext returned once)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = IssueServiceAccountTokenInputSchema.parse(request.body);
        const issued = await options.serviceAccountService.issueToken({
          orgId: principal.orgId,
          serviceAccountId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send(issued);
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/service-accounts/:id/tokens/:tokenId/rotate`,
    {
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Rotate a service account token (issues new token and revokes previous token by default)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string; tokenId: string };
        const payload = RotateServiceAccountTokenInputSchema.parse(request.body ?? {});
        const rotated = await options.serviceAccountService.rotateToken({
          orgId: principal.orgId,
          serviceAccountId: params.id,
          tokenId: params.tokenId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send(rotated);
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );

  for (const method of ['POST', 'DELETE'] as const)
    server.route({
      method,
      url: `${prefix}/service-accounts/:id/tokens/:tokenId` + (method === 'POST' ? '/revoke' : ''),
      preHandler: serviceScope,
      config: {
        fasrunAuth: {
          permission: options.membership && options.authorizeAssignment ? 'authenticated' : 'service_account.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Immediately revoke a service account token',
        },
      },
      async handler(request, reply) {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const params = request.params as { id: string; tokenId: string };
          const token = await options.serviceAccountService.revokeToken({
            orgId: principal.orgId,
            serviceAccountId: params.id,
            tokenId: params.tokenId,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ token });
        } catch (error) {
          return sendIdentityError(reply, error);
        }
      },
    });

  server.post(
    `${prefix}/service-accounts/:id/interactive-login`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Explicitly rejects interactive login attempts for service accounts with audit logging',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        await options.serviceAccountService.rejectInteractiveLogin({
          orgId: principal.orgId,
          serviceAccountId: params.id,
          channel: 'interactive_login',
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(403).send({ status: 403, code: 'identity.service_account_interactive_login_forbidden' });
      } catch (error) {
        return sendIdentityError(reply, error);
      }
    },
  );
}
