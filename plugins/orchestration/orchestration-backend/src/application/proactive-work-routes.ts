// Permission-annotated HTTP routes for proactive work policies, rules, event evaluation,
// and observation triage closure (SF-9 T003, D-3, R-orchestration-011).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ConvertProactiveObservationInputSchema,
  CreateProactiveRuleInputSchema,
  EvaluateProactiveEventInputSchema,
  IgnoreProactiveObservationInputSchema,
  PROACTIVE_OBSERVATION_STATUSES,
  UpdateProactiveRuleInputSchema,
  UpsertProactivePolicyInputSchema,
  type ProactiveObservationStatus,
} from '@fasrun/plugin-orchestration-common';
import type { ProactiveWorkService } from '@fasrun/plugin-orchestration-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { managementScope, type ManagementScope } from './management-scope.js';
import { ZodError } from 'zod';

function sendProactiveError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/orchestration.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'orchestration.validation_failed',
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

export function registerProactiveWorkRoutes(
  server: FastifyInstance,
  options: ManagementScope & { readonly prefix?: string; readonly proactiveWorkService: ProactiveWorkService },
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.proactiveWorkService;

  server.get(
    `${prefix}/proactive/policy`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List organization and team proactive reception mode policies',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const scope = await managementScope(request, options);
      if (scope.forbidden) return reply.status(403).send();
      const items = (await svc.listPolicies(principal.orgId)).filter(scope.policy);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.put(
    `${prefix}/proactive/policy`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Upsert organization ceiling or team proactive reception mode policy',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpsertProactivePolicyInputSchema.parse(request.body);
        const scope = await managementScope(request, options);
        if (payload.scopeType === 'organization' && payload.scopeRefId !== principal.orgId)
          return reply.status(403).send();
        const teamId = payload.scopeType === 'team' ? payload.scopeRefId : null;
        if (scope.forbidden || !(await scope.write('automation.manage', teamId))) return reply.status(403).send();
        const principalRoles = (principal as { roles?: readonly string[] }).roles ?? [];
        const policy = await svc.upsertPolicy({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          actorRoles: principalRoles,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ policy });
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/proactive/rules`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List team proactive work rules',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });

      const scope = await managementScope(request, options);
      if (scope.forbidden) return reply.status(403).send();
      const items = (await svc.listRules(principal.orgId, scope.teamId ? { teamId: scope.teamId } : undefined)).filter(
        scope.includes,
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/proactive/rules`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Create a pre-authorized team proactive work rule',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreateProactiveRuleInputSchema.parse(request.body);
        const scope = await managementScope(request, options);
        const teamId = payload.teamId;
        if (scope.forbidden || !(await scope.write('automation.manage', teamId))) return reply.status(403).send();
        const rule = await svc.createRule({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ rule });
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );

  server.patch(
    `${prefix}/proactive/rules/:id`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Update a team proactive work rule',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = UpdateProactiveRuleInputSchema.parse(request.body);
        const scope = await managementScope(request, options);
        const record = svc.getRule
          ? await svc.getRule(principal.orgId, params.id)
          : (await svc.listRules(principal.orgId)).find((r) => r.id === params.id);
        if (!record) return reply.status(404).send();
        const teamId = record.teamId;
        if (scope.forbidden || !(await scope.write('automation.manage', teamId))) return reply.status(403).send();
        const rule = await svc.updateRule({
          orgId: principal.orgId,
          ruleId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ rule });
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );

  for (const route of ['/proactive/events/evaluate', '/proactive/evaluate'])
    server.post(
      prefix + route,
      {
        config: {
          fasrunAuth: {
            permission: 'automation.manage',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: 'Evaluate an incoming external event against proactive work rules and reception mode',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = EvaluateProactiveEventInputSchema.parse(request.body);
          const scope = await managementScope(request, options);
          const teamId = payload.teamId;
          if (scope.forbidden || !(await scope.write('automation.manage', teamId))) return reply.status(403).send();
          const evaluation = await svc.evaluateIncomingEvent({
            orgId: principal.orgId,
            payload,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send(evaluation);
        } catch (error) {
          return sendProactiveError(reply, error);
        }
      },
    );

  server.get(
    `${prefix}/proactive/observations`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List proactive work observation records for C10 review',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { teamId?: string; status?: string };
      const status =
        query.status && (PROACTIVE_OBSERVATION_STATUSES as readonly string[]).includes(query.status)
          ? (query.status as ProactiveObservationStatus)
          : undefined;
      const scope = await managementScope(request, options);
      if (scope.forbidden) return reply.status(403).send();
      const items = (
        await svc.listObservations(principal.orgId, {
          ...(scope.teamId ? { teamId: scope.teamId } : {}),
          ...(status ? { status } : {}),
        })
      ).filter(scope.includes);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/proactive/observations/:id/convert`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Convert a pending proactive observation into an authorized work item',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = ConvertProactiveObservationInputSchema.parse(request.body ?? {});
        const scope = await managementScope(request, options);
        const record = svc.getObservation
          ? await svc.getObservation(principal.orgId, params.id)
          : (await svc.listObservations(principal.orgId)).find((r) => r.id === params.id);
        if (!record) return reply.status(404).send();
        const teamId = record.teamId;
        if (scope.forbidden || !(await scope.write('automation.manage', teamId))) return reply.status(403).send();
        const result = await svc.convertObservation({
          orgId: principal.orgId,
          observationId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/proactive/observations/:id/ignore`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Ignore a pending proactive observation with audit record',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = IgnoreProactiveObservationInputSchema.parse(request.body);
        const scope = await managementScope(request, options);
        const record = svc.getObservation
          ? await svc.getObservation(principal.orgId, params.id)
          : (await svc.listObservations(principal.orgId)).find((r) => r.id === params.id);
        if (!record) return reply.status(404).send();
        const teamId = record.teamId;
        if (scope.forbidden || !(await scope.write('automation.manage', teamId))) return reply.status(403).send();
        const observation = await svc.ignoreObservation({
          orgId: principal.orgId,
          observationId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ observation });
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );
}
