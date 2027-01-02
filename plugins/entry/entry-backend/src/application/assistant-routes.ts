// HTTP routes for context-aware assistant (B7) and Feishu read-only Q&A (SF-8 T009, D-9, R-entry-008).
import type { CreateContextAssistantServiceOptions } from './assistant-service.js';
import type { registerAssistantPersonas } from './assistant-personas.js';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ConfirmAssistantActionInputSchema,
  FeishuQaRequestInputSchema,
  SendAssistantMessageInputSchema,
} from '@fasrun/plugin-entry-common';
import type { ContextAssistantService } from '@fasrun/plugin-entry-node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export interface RegisterEntryAssistantRoutesOptions {
  readonly prefix?: string;
  readonly employee?: CreateContextAssistantServiceOptions['employee'];
  readonly personas?: ReturnType<typeof registerAssistantPersonas>;
  readonly selectedTeam?: (request: FastifyRequest) => string | null | undefined;
  readonly interactiveMember?: (request: FastifyRequest) => Promise<boolean>;
  readonly actionInTeam?: (orgId: string, teamId: string, actionId: string) => Promise<boolean>;
  readonly assistantGateway?: (
    orgId: string,
    memberId: string,
    teamId: string,
  ) => Promise<
    | { status: 'ready'; models: readonly { provider: string; modelId: string }[] }
    | { status: 'unavailable' | 'unconfigured' }
  >;
  readonly assistantService: ContextAssistantService;
  readonly resolveActorName?: (orgId: string, memberId: string) => Promise<string | undefined>;
}

export function sendAssistantError(reply: FastifyReply, error: unknown): FastifyReply {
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
      error.platformCode === ErrorCodes.UPSTREAM_UNAVAILABLE
        ? 503
        : error.code === ErrorCodes.UNAUTHORIZED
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
        ...(problemCode === 'entry.todo_already_resolved'
          ? { resolvedByName: error.details.resolvedByName, resolvedChannel: error.details.resolvedChannel }
          : {}),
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
      const conversations = await svc.listConversations({ orgId: principal.orgId, ownerMemberId });
      const teamId = options.selectedTeam?.(request);
      const items = teamId ? conversations.filter((c) => c.contextRef.teamId === teamId) : conversations;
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
        if (
          options.selectedTeam?.(request) &&
          result.conversation.contextRef.teamId !== options.selectedTeam?.(request)
        )
          return reply.status(403).send({ status: 403 });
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
        const teamId = options.selectedTeam?.(request);
        if (teamId && payload.contextRef.teamId && teamId !== payload.contextRef.teamId)
          return reply.status(403).send({ status: 403 });
        if (teamId) payload.contextRef.teamId = teamId;
        if (payload.employeeId) {
          const employee = await options.employee?.(
            principal.orgId,
            payload.contextRef.teamId ?? '',
            payload.employeeId,
          );
          if (!employee) return reply.code(403).send();
          if (employee.model) {
            payload.modelProvider = employee.model.provider;
            payload.modelId = employee.model.modelId;
          }
        }
        if (payload.personaId && payload.personaId !== 'general') {
          const policy = (await options.personas?.organization(principal.orgId))?.[payload.personaId];
          if (policy?.enabled === false) return reply.code(403).send();
          if (policy?.model) {
            payload.modelProvider = policy.model.provider;
            payload.modelId = policy.model.modelId;
          }
        }
        // Unconfigured legacy hosts may use their built-in default, never a client-supplied binding.
        if (options.selectedTeam && !options.assistantGateway && (payload.modelProvider || payload.modelId))
          return reply.status(503).send({ status: 503, detail: '该团队尚未接入模型。' });
        if (options.assistantGateway) {
          if (!teamId) return reply.status(403).send({ status: 403 });
          const gateway = await options.assistantGateway(
            principal.orgId,
            principal.memberId ?? principal.principalId,
            teamId,
          );
          if (gateway.status !== 'ready')
            return reply.status(503).send({ status: 503, detail: '团队网关暂不可用，请重新检查。' });
          // Older clients omit both fields. Never substitute a different model for a selection.
          const selected =
            payload.modelProvider === undefined && payload.modelId === undefined
              ? gateway.models[0]
              : gateway.models.find((m) => m.provider === payload.modelProvider && m.modelId === payload.modelId);
          if (!selected) return reply.status(403).send({ status: 403, detail: '所选模型不可用，请重新选择。' });
          payload.modelProvider = selected.provider;
          payload.modelId = selected.modelId;
        }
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
        const selected = options.selectedTeam?.(request);
        if (selected && options.actionInTeam && !(await options.actionInTeam(principal.orgId, selected, params.id)))
          return reply.status(403).send({ status: 403 });
        const payload = ConfirmAssistantActionInputSchema.parse(request.body ?? {});
        const actorId = principal.memberId ?? principal.principalId;
        const actorDisplay =
          principal.actorDisplay || (await options.resolveActorName?.(principal.orgId, actorId)) || actorId;
        const result = await svc.confirmAction({
          orgId: principal.orgId,
          actorId,
          actorDisplay,
          actionId: params.id,
          interactiveMember:
            principal.kind === 'member' &&
            !!principal.memberId &&
            !principal.agentIdentityId &&
            !principal.serviceScope &&
            (options.interactiveMember
              ? await options.interactiveMember(request)
              : (!principal.credentialKind || principal.credentialKind === 'oidc') && !principal.scopes),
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
        if ((request.body as { chatType?: string } | null)?.chatType === 'group')
          return reply.code(403).send({ code: 'identity.scope_forbidden' });
        const payload = FeishuQaRequestInputSchema.parse(request.body);
        if (
          payload.senderMemberId !== (principal.memberId ?? principal.principalId) ||
          payload.participantMemberIds.length
        )
          return reply.code(403).send({ code: 'identity.scope_forbidden' });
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
