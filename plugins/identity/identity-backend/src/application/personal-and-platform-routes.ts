// Permission-annotated HTTP routes for personal settings four pages (B19), <= 90-day PAT, logout, and platform administration (/platform/*) (SF-8 T003, D-3, R-identity-008, R-identity-009).
import { requirePlatformScope } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ApprovePlatformReleaseInputSchema,
  CreatePatInputSchema,
  CreatePlatformReleaseInputSchema,
  ProvisionOrganizationInputSchema,
  UpdateMemberPreferenceInputSchema,
  UpdatePlatformBackupStatusInputSchema,
  UpdatePlatformSettingsInputSchema,
} from '@fasrun/plugin-identity-common';
import type { PersonalSettingsService, PlatformAdminService } from '@fasrun/plugin-identity-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

export interface RegisterPersonalAndPlatformRoutesOptions {
  readonly prefix?: string;
  readonly personalSettingsService: PersonalSettingsService;
  readonly platformAdminService: PlatformAdminService;
}

function sendRouteError(reply: FastifyReply, error: unknown): FastifyReply {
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
        code: problemCode,
        detail: error.message,
      });
  }
  throw error;
}

function extractBearerToken(headerValue: string | string[] | undefined): string {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw) return '';
  const trimmed = raw.trim();
  return trimmed.toLowerCase().startsWith('bearer ') ? trimmed.slice(7).trim() : trimmed;
}

export function registerPersonalAndPlatformRoutes(
  server: FastifyInstance,
  options: RegisterPersonalAndPlatformRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  // =========================================================================
  // Personal Settings (B19 four tabs) & Interactive Session Logout (R-identity-008)
  // =========================================================================

  server.get(
    `${prefix}/me/profile`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns read-only member profile synced from IdP along with organizations, teams, and machines',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const profile = await options.personalSettingsService.getProfile({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
        });
        return reply.status(200).send(profile);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/me/permissions`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns read-only roles grouped by scope and effective permissions with source rules',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const query = request.query as { teamId?: string; projectId?: string };
        const result = await options.personalSettingsService.getPermissions({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
          ...(query.teamId ? { teamId: query.teamId } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/me/preferences`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns member preferences (timezone, theme, default org/team scope)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const preferences = await options.personalSettingsService.getPreferences(
        principal.orgId,
        principal.memberId ?? principal.principalId,
      );
      return reply.status(200).send({ preferences });
    },
  );

  server.put(
    `${prefix}/me/preferences`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Updates local member preferences without writing back to Keycloak',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpdateMemberPreferenceInputSchema.parse(request.body ?? {});
        const preferences = await options.personalSettingsService.updatePreferences({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
          payload,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ preferences });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/me/connections`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns external links, notification preferences, personal access tokens, and authorized clients',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const connections = await options.personalSettingsService.getConnections(
          principal.orgId,
          principal.memberId ?? principal.principalId,
        );
        return reply.status(200).send(connections);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/me/tokens`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists non-secret metadata for the caller personal access tokens',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await options.personalSettingsService.listPats(
        principal.orgId,
        principal.memberId ?? principal.principalId,
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/me/tokens`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Creates a personal access token (<= 90 days) returning plaintext and CLI usage once',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreatePatInputSchema.parse(request.body);
        const issued = await options.personalSettingsService.createPat({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
          payload,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send(issued);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.delete(
    `${prefix}/me/tokens/:id`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Revokes one of the caller personal access tokens immediately',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const token = await options.personalSettingsService.revokePat({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
          tokenId: params.id,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ token });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/me/clients`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists OAuth/MCP clients authorized by the caller',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await options.personalSettingsService.listAuthorizedClients(
        principal.orgId,
        principal.memberId ?? principal.principalId,
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.delete(
    `${prefix}/me/clients/:clientId`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Revokes an OAuth/MCP client previously authorized by the caller',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { clientId: string };
        const client = await options.personalSettingsService.revokeAuthorizedClient({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
          clientId: params.clientId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ client });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  for (const path of ['/auth/logout', '/me/logout'])
    server.post(
      prefix + path,
      {
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Terminates the current interactive session without revoking PATs or authorized clients',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const token = extractBearerToken(request.headers.authorization);
        const result = await options.personalSettingsService.logoutSession({
          orgId: principal.orgId,
          memberId: principal.memberId ?? principal.principalId,
          sessionToken: token,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      },
    );

  // =========================================================================
  // Platform-Level Organization Provisioning & Platform Settings (R-identity-009)
  // =========================================================================

  server.get(
    `${prefix}/platform/organizations`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists all provisioned tenant organizations (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const { q, status } = request.query as { q?: string; status?: string };
      const items = (await options.platformAdminService.listOrganizations()).filter(
        (o) =>
          (!status || status === o.status) &&
          (!q || [o.name, o.slug, o.orgId].join(' ').toLowerCase().includes(q.toLowerCase())),
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  for (const reactivate of [true, false])
    server.route({
      method: reactivate ? 'POST' : 'PATCH',
      url: prefix + '/platform/organizations/:id' + (reactivate ? '/reactivate' : ''),
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Edit organization or restore a deactivated tenant',
        },
      },
      async handler(request, reply) {
        try {
          const p = request.fasrunPrincipal;
          if (!p || p.kind !== 'member' || !options.platformAdminService.updateOrganization)
            throw new FasrunError(ErrorCodes.FORBIDDEN, '仅限平台管理员');
          const patch = reactivate
            ? {}
            : ProvisionOrganizationInputSchema.pick({ name: true, initialMonthlyBudgetUsd: true, maxPatDays: true })
                .partial()
                .strict()
                .parse(request.body);
          const organization = await options.platformAdminService.updateOrganization({
            ...patch,
            reactivate,
            orgId: (request.params as { id: string }).id,
            actorId: p.memberId ?? p.principalId,
            requestId: String(request.id),
          });
          return { organization };
        } catch (e) {
          return sendRouteError(reply, e);
        }
      },
    });
  server.post(
    `${prefix}/platform/organizations`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Provisions a new organization, its first org_admin, and initial budget cap (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = ProvisionOrganizationInputSchema.parse(request.body);
        const created = await options.platformAdminService.provisionOrganization({
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send(created);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/platform/organizations/:id/resend-admin-invite`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Rotate the first administrator invitation for a tenant',
        },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      const p = request.fasrunPrincipal;
      if (!p || p.kind !== 'member') return reply.code(403).send({ code: 'identity.forbidden' });
      try {
        return await options.platformAdminService.resendFirstAdminInvite({
          orgId: (request.params as { id: string }).id,
          actorId: p.memberId ?? p.principalId,
          requestId: String(request.id),
        });
      } catch (e) {
        return sendRouteError(reply, e);
      }
    },
  );
  server.post(
    `${prefix}/platform/organizations/:id/deactivate`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Deactivates a tenant organization (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = (request.body ?? {}) as { reason?: string };
        const organization = await options.platformAdminService.deactivateOrganization({
          orgId: params.id,
          ...(body.reason ? { reason: body.reason } : {}),
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ organization });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/platform/organizations/:id/archive`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Archives a tenant organization with retention cleanup window while preserving audit records',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = (request.body ?? {}) as { reason?: string };
        const organization = await options.platformAdminService.archiveOrganization({
          orgId: params.id,
          ...(body.reason ? { reason: body.reason } : {}),
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ organization });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/platform/settings`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Reads five-category platform configuration (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const settings = await options.platformAdminService.getSettings();
      return reply.status(200).send({ settings });
    },
  );

  server.put(
    `${prefix}/platform/settings`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Updates platform settings enforcing mandatory data retention floors and immutable audit retention',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpdatePlatformSettingsInputSchema.parse(request.body ?? {});
        const settings = await options.platformAdminService.updateSettings({
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ settings });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/platform/settings/notifications/test`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Sends a test probe on a platform notification channel (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const body = (request.body ?? {}) as { channel?: 'email' | 'feishu'; recipientEmail?: string };
      const channel = body.channel === 'feishu' ? 'feishu' : 'email';
      try {
        const result = await options.platformAdminService.testNotificationChannel({
          ...(typeof body.recipientEmail === 'string' ? { recipientEmail: body.recipientEmail } : {}),
          channel,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/platform/releases`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists platform release records and out-of-range execution nodes (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const result = await options.platformAdminService.listReleases();
      return reply.status(200).send(result);
    },
  );

  server.post(
    `${prefix}/platform/releases`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Creates a platform release candidate record (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreatePlatformReleaseInputSchema.parse(request.body);
        const release = await options.platformAdminService.createRelease({
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ release });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/platform/releases/:id/approve`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Approves a platform release after enforcing staging acceptance for minor/major releases',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = ApprovePlatformReleaseInputSchema.parse(request.body ?? {});
        const release = await options.platformAdminService.approveRelease({
          releaseId: params.id,
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ release });
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/platform/backups`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.backup_view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Reads platform backup health, WAL archive failed count, and critical alert banner state',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const report = await options.platformAdminService.getBackupStatus();
      return reply.status(200).send(report);
    },
  );

  server.put(
    `${prefix}/platform/backups`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'platform.upgrade',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Updates platform backup and drill status (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpdatePlatformBackupStatusInputSchema.parse(request.body ?? {});
        const report = await options.platformAdminService.updateBackupStatus({
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(report);
      } catch (error) {
        return sendRouteError(reply, error);
      }
    },
  );
}
