// HTTP routes for context-aware assistant (B7) and Feishu read-only Q&A (SF-8 T009, D-9, R-entry-008).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ConfirmAssistantActionInputSchema,
  FeishuQaRequestInputSchema,
  SendAssistantMessageInputSchema,
} from '@fasrun/plugin-entry-common';
import type { ContextAssistantService } from '@fasrun/plugin-entry-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

export interface RegisterEntryAssistantRoutesOptions {
  readonly prefix?: string;
  readonly assistantService: ContextAssistantService;
  readonly resolveActorName?: (orgId: string, memberId: string) => Promise<string | undefined>;
}

function sendAssistantError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/entry.assistant_validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'entry.assistant_validation_failed',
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

export function registerEntryAssistantRoutes(
  server: FastifyInstance,
  options: RegisterEntryAssistantRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.assistantService;

  server.get(
    `${prefix}/assistant/conversations`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List personal non-expired assistant conversations (strictly owner-isolated, 30-day retention)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const ownerMemberId = principal.memberId ?? principal.principalId;
      const items = await svc.listConversations({ orgId: principal.orgId, ownerMemberId });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/assistant/conversations/:id`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Fetch a personal assistant conversation and its messages (owner-only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const ownerMemberId = principal.memberId ?? principal.principalId;
        const result = await svc.getConversation({
          orgId: principal.orgId,
          ownerMemberId,
          conversationId: params.id,
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendAssistantError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/assistant/messages`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Send a contextual assistant message (read-only query or confirmation/proposal card generation)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = SendAssistantMessageInputSchema.parse(request.body);
        const actorId = principal.memberId ?? principal.principalId;
        const actorDisplay =
          principal.actorDisplay || (await options.resolveActorName?.(principal.orgId, actorId)) || actorId;
        const result = await svc.sendMessage({
          orgId: principal.orgId,
          actorId,
          actorDisplay,
          payload,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send(result);
      } catch (error) {
        return sendAssistantError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/assistant/actions/:id/confirm`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary:
            'Explicitly confirm or reject an assistant action card or draft proposal as the authenticated member',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = ConfirmAssistantActionInputSchema.parse(request.body ?? {});
        const actorId = principal.memberId ?? principal.principalId;
        const actorDisplay =
          principal.actorDisplay || (await options.resolveActorName?.(principal.orgId, actorId)) || actorId;
        const result = await svc.confirmAction({
          orgId: principal.orgId,
          actorId,
          actorDisplay,
          actionId: params.id,
          payload,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendAssistantError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/assistant/feishu-qa`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Handle Feishu private/group @Fasrun strictly read-only Q&A with group permission intersection',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = FeishuQaRequestInputSchema.parse(request.body);
        const result = await svc.answerFeishuQuestion({
          orgId: principal.orgId,
          payload,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendAssistantError(reply, error);
      }
    },
  );
}
