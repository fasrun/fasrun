// Control-plane HTTP routes for external checks and CloudEvents 1.0 webhook subscriptions (SF-9 T005, D-5, R-connect-009).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  CreateWebhookSubscriptionInputSchema,
  DispatchWorkStatusEventInputSchema,
  EvaluateExternalChecksInputSchema,
  UpdateWebhookSubscriptionInputSchema,
} from '@fasrun/plugin-connect-common';
import type { ExternalCheckService, WebhookSubscriptionService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

export interface RegisterConnectExtensibilityRoutesOptions {
  canEvaluate?(request: FastifyRequest, workId: string, repo: string): Promise<boolean>;
  readonly prefix?: string | undefined;
  readonly externalCheckService?: ExternalCheckService | undefined;
  readonly webhookSubscriptionService?: WebhookSubscriptionService | undefined;
}

function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/connect.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'connect.validation_failed',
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

export function registerConnectExtensibilityRoutes(
  server: FastifyInstance,
  options: RegisterConnectExtensibilityRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  if (options.externalCheckService) {
    const checkService = options.externalCheckService;

    server.get(
      `${prefix}/external-checks/adapters`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists registered external check adapters available for PR governance gates',
          },
        },
      },
      (request, reply) => {
        if (!request.fasrunPrincipal) {
          return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        }
        const items = checkService.listAdapters();
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/external-checks/evaluate`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Evaluates configured external checks for a PR and returns standardized pass/warn/fail results',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = EvaluateExternalChecksInputSchema.parse(request.body);
          if (options.canEvaluate && !(await options.canEvaluate(request, payload.workId, payload.repo)))
            return reply.code(403).send({ code: 'identity.forbidden' });
          const result = await checkService.evaluateChecks({
            orgId: principal.orgId,
            workId: payload.workId,
            repo: payload.repo,
            ...(payload.pullNumber !== undefined ? { pullNumber: payload.pullNumber } : {}),
            ...(payload.headSha ? { headSha: payload.headSha } : {}),
            ...(payload.branch ? { branch: payload.branch } : {}),
            ...(payload.changedFiles ? { changedFiles: payload.changedFiles } : {}),
            ...(payload.adapterKeys ? { adapterKeys: payload.adapterKeys } : {}),
            ...(payload.integrationId ? { integrationId: payload.integrationId } : {}),
            ...(payload.checkConfig ? { checkConfig: payload.checkConfig } : {}),
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send(result);
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );
  }

  if (options.webhookSubscriptionService) {
    const webhookService = options.webhookSubscriptionService;

    server.get(
      `${prefix}/webhook-subscriptions`,
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists CloudEvents 1.0 external webhook subscriptions for the organization',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const query = request.query as { includeDisabled?: string };
        const includeDisabled = query.includeDisabled !== 'false';
        const items = await webhookService.listSubscriptions(principal.orgId, { includeDisabled });
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/webhook-subscriptions`,
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: 'Registers a CloudEvents 1.0 HMAC-signed external webhook subscription',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = CreateWebhookSubscriptionInputSchema.parse(request.body);
          const subscription = await webhookService.createSubscription({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(201).send({ subscription });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.put(
      `${prefix}/webhook-subscriptions/:id`,
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary:
              'Updates an external webhook subscription target, event filters, retry settings, or signing secret',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const params = request.params as { id: string };
          const payload = UpdateWebhookSubscriptionInputSchema.parse(request.body ?? {});
          const subscription = await webhookService.updateSubscription({
            orgId: principal.orgId,
            subscriptionId: params.id,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ subscription });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.post(
      `${prefix}/webhook-subscriptions/:id/disable`,
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: false, destructive: true, idempotent: true },
            summary: 'Disables an external webhook subscription so it no longer receives events',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const params = request.params as { id: string };
          const subscription = await webhookService.disableSubscription({
            orgId: principal.orgId,
            subscriptionId: params.id,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ subscription });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.get(
      `${prefix}/webhook-subscriptions/:id/deliveries`,
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists durable CloudEvents delivery attempts for an external webhook subscription',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const params = request.params as { id: string };
        const items = await webhookService.listDeliveries(principal.orgId, params.id);
        return reply.status(200).send({ items, count: items.length });
      },
    );

    for (const method of ['DELETE', 'POST'] as const) {
      const remove = method === 'DELETE';
      server.route({
        method,
        url: prefix + '/webhook-subscriptions/:id' + (remove ? '' : '/deliveries/:deliveryId/retry'),
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            scopeMode: 'organization',
            summary: remove ? 'Delete subscription and delivery history' : 'Retry failed webhook delivery',
            risk: { readOnly: false, destructive: remove, idempotent: remove },
          },
        },
        async handler(req, reply) {
          const p = req.fasrunPrincipal;
          if (!p || p.serviceScope) return reply.code(403).send();
          const { id, deliveryId } = req.params as { id: string; deliveryId: string };
          const context = {
            orgId: p.orgId,
            subscriptionId: id,
            actorId: p.memberId ?? p.principalId,
            requestId: req.id,
          };
          try {
            if (remove) {
              if (!webhookService.deleteSubscription) return reply.code(503).send();
              await webhookService.deleteSubscription(context);
              return { deleted: true };
            }
            if (!(await webhookService.retryDelivery?.({ ...context, deliveryId })))
              return reply.code(503).send({ status: 503 });
            return { delivered: true };
          } catch (error) {
            return sendError(reply, error);
          }
        },
      });
    }
    server.post(
      `${prefix}/webhook-subscriptions/dispatch`,
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Dispatches a work status change CloudEvents 1.0 notification to matching subscriptions',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = DispatchWorkStatusEventInputSchema.parse(request.body);
          const deliveries = await webhookService.dispatchWorkStatusChanged({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ deliveries, count: deliveries.length });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );
  }
}
