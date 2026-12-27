// Permission-annotated HTTP routes for third-party plugin distribution, security-review SoD, approval,
// lifecycle management, hierarchical config, and trusted publishers (SF-9 T001, D-1, R-platform-023).
import { requirePlatformScope } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ApprovePluginRequestInputSchema,
  PluginLifecycleTransitionInputSchema,
  RegisterTrustedPublisherInputSchema,
  RequestPluginGovernanceInputSchema,
  SecurityReviewPluginInputSchema,
  UpsertPluginConfigInputSchema,
} from '@fasrun/plugin-governance-common';
import type { PluginGovernanceService } from '@fasrun/plugin-governance-node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

function sendPluginError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/governance.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'governance.validation_failed',
        detail: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
  }
  if (error instanceof FasrunError) {
    const status =
      error.code === ErrorCodes.FORBIDDEN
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

export function registerPluginGovernanceRoutes(
  server: FastifyInstance,
  options: {
    canViewTeam?: (request: FastifyRequest, id: string) => Promise<boolean>;
    teamScope?: ((request: FastifyRequest) => string | null | undefined) | undefined;
    readonly prefix?: string;
    readonly pluginGovernanceService: PluginGovernanceService;
  },
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.pluginGovernanceService;

  server.get(
    `${prefix}/plugins`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List installed third-party plugins for the organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await svc.listInstallations(principal.orgId);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/plugins/requests`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.request',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List plugin install/upgrade/uninstall review requests',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await svc.listReviewRequests(principal.orgId);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/plugins/requests`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.request',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Submit a third-party plugin install, upgrade, disable, or uninstall request',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = RequestPluginGovernanceInputSchema.parse(request.body);
        const created = await svc.submitRequest({
          orgId: principal.orgId,
          payload,
          requestedBy: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ request: created });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/plugins/requests/:id/security-review`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.security_review',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Perform independent security review of a plugin request (forbidden for requester)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = SecurityReviewPluginInputSchema.parse(request.body);
        const updated = await svc.securityReviewRequest({
          orgId: principal.orgId,
          reviewRequestId: params.id,
          payload,
          reviewerId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ request: updated });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/plugins/requests/:id/approve`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.approve',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Approve or reject a security-reviewed plugin request and grant custom permission points',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = ApprovePluginRequestInputSchema.parse(request.body);
        const result = await svc.approveRequest({
          orgId: principal.orgId,
          reviewRequestId: params.id,
          payload,
          approverId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/plugins/:id/lifecycle`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.approve',
          risk: { readOnly: false, destructive: true, idempotent: false },
          summary: 'Transition an installed plugin lifecycle state or roll back to previous version',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = PluginLifecycleTransitionInputSchema.parse(request.body);
        const installation = await svc.transitionLifecycle({
          orgId: principal.orgId,
          installationId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ installation });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/plugins/:id/config`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Resolve hierarchical effective configuration for an installed plugin',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const query = request.query as { teamId?: string; projectId?: string };
        const selected = options.teamScope?.(request);
        if (selected && query.teamId && selected !== query.teamId)
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const teamId = selected ?? query.teamId;
        if (teamId && options.canViewTeam && !(await options.canViewTeam(request, teamId)))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const resolved = await svc.resolveEffectiveConfig({
          orgId: principal.orgId,
          installationId: params.id,
          ...(teamId ? { teamId } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
        });
        return reply.status(200).send(resolved);
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.put(
    `${prefix}/plugins/:id/config`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.approve',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Upsert organization, team, or project scoped plugin configuration',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = UpsertPluginConfigInputSchema.parse(request.body);
        const config = await svc.upsertConfig({
          orgId: principal.orgId,
          installationId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ config });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/platform/trusted-publishers`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List platform trusted plugin publishers allowed for in_process runtime after review',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await svc.listTrustedPublishers();
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/platform/trusted-publishers`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Register a platform trusted plugin publisher (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = RegisterTrustedPublisherInputSchema.parse(request.body);
        const publisher = await svc.registerTrustedPublisher({
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ publisher });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );
}
