// Permission-annotated HTTP routes for proactive work policies, rules, event evaluation,
// and observation triage closure (SF-9 T003, D-3, R-orchestration-011).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ProactiveRunDecisionSchema,
  BUILTIN_PROACTIVE_RULE_PRESETS,
  ConvertProactiveObservationInputSchema,
  CreateProactiveRuleInputSchema,
  EvaluateProactiveEventInputSchema,
  IgnoreProactiveObservationInputSchema,
  PROACTIVE_OBSERVATION_STATUSES,
  UpdateFeishuGroupSchema,
  UpdateProactiveRuleInputSchema,
  UpsertProactivePolicyInputSchema,
  type ProactiveObservationStatus,
} from '@fasrun/plugin-orchestration-common';
import type { ProactiveWorkService } from '@fasrun/plugin-orchestration-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { managementScope, type ManagementScope } from './management-scope.js';
import { z, ZodError } from 'zod';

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
  for (const read of [true, false]) {
    server.route({
      method: read ? 'GET' : 'POST',
      url: prefix + '/proactive/' + (read ? 'organization-summary' : 'organization-emergency-stop'),
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: read, destructive: !read, idempotent: true },
          summary: read ? 'Organization proactive work summary' : 'Stop automatic work across organization',
        },
      },
      async handler(request, reply) {
        const p = request.fasrunPrincipal;
        if (!p) return reply.code(401).send();
        if (p.serviceScope || options.teamScope?.(request)) return reply.code(403).send();
        try {
          const actor = p.memberId ?? p.principalId;
          return reply.send(
            read
              ? await svc.organizationSummary(p.orgId, actor)
              : await svc.emergencyStop(p.orgId, actor, String(request.id)),
          );
        } catch (error) {
          return sendProactiveError(reply, error);
        }
      },
    });
  }
  server.put(
    prefix + '/proactive/feishu-groups',
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Manage the team Feishu observation allowlist',
        },
      },
    },
    async (request, reply) => {
      const p = request.fasrunPrincipal;
      if (!p) return reply.code(401).send();
      if (!svc.updateFeishuGroup) return reply.code(503).send();
      try {
        const change = UpdateFeishuGroupSchema.parse(request.body);
        const scope = await managementScope(request, options);
        if (scope.forbidden || !scope.includes(change) || !(await scope.write('automation.manage', change.teamId)))
          return reply.code(403).send();
        await svc.updateFeishuGroup({
          orgId: p.orgId,
          actorId: p.memberId ?? p.principalId,
          requestId: String(request.id),
          change,
        });
        return reply.send({ ok: true });
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );
  server.get(
    prefix + '/proactive/sources',
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Check team event sources',
        },
      },
    },
    async (request, reply) => {
      const p = request.fasrunPrincipal;
      if (!p) return reply.code(401).send();
      const scope = await managementScope(request, options);
      if (!scope.teamId || scope.forbidden || !(await scope.write('automation.manage', scope.teamId)))
        return reply.code(403).send();
      return reply.send(await svc.teamSources(p.orgId, scope.teamId));
    },
  );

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
      const calibration =
        scope.teamId && scope.includes({ teamId: scope.teamId })
          ? await svc.calibration(principal.orgId, scope.teamId)
          : undefined;
      return reply.status(200).send({ items, count: items.length, calibration });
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

  server.delete(
    prefix + '/proactive/rules/:id',
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Delete automation rule',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.code(401).send();
      try {
        const { id } = request.params as { id: string };
        const scope = await managementScope(request, options);
        const rule = svc.getRule
          ? await svc.getRule(principal.orgId, id)
          : (await svc.listRules(principal.orgId)).find((r) => r.id === id);
        if (!rule) return reply.code(404).send();
        if (scope.forbidden || !scope.includes(rule) || !(await scope.write('automation.manage', rule.teamId)))
          return reply.code(403).send();
        await svc.deleteRule({
          orgId: principal.orgId,
          ruleId: id,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? request.id),
        });
        return reply.send({ ok: true });
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );
  server.post(
    prefix + '/proactive/rule-runs/:id/replay',
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Replay a historical signal against the current rule',
        },
      },
    },
    async (req, reply) => {
      const p = req.fasrunPrincipal;
      if (!p) return reply.code(401).send();
      if (p.serviceScope) return reply.code(403).send();
      const scope = await managementScope(req, options);
      if (scope.forbidden) return reply.code(403).send();
      try {
        return await svc.replayRuleRun(
          p.orgId,
          (req.params as { id: string }).id,
          async (teamId) => scope.includes({ teamId }) && (await scope.write('automation.manage', teamId)),
        );
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );
  server.get(
    prefix + '/proactive/runs',
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List proactive rule runs',
        },
      },
    },
    async (request, reply) => {
      const p = request.fasrunPrincipal;
      if (!p) return reply.code(401).send();
      const q = z
        .strictObject({
          teamId: z.string().min(1).optional(),
          ruleId: z.string().min(1).optional(),
          decision: ProactiveRunDecisionSchema.optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .safeParse(request.query);
      if (!q.success) return reply.code(400).send();
      const scope = await managementScope(request, options);
      if (scope.forbidden) return reply.code(403).send();
      const rule = q.data.ruleId ? await svc.getRule?.(p.orgId, q.data.ruleId) : undefined;
      const teamId = scope.teamId ?? rule?.teamId;
      if (
        (q.data.ruleId && (!rule || !scope.includes(rule))) ||
        !(await scope.write('automation.manage', teamId ?? null))
      )
        return reply.code(403).send();
      return { items: (await svc.listRuleRuns(p.orgId, { ...q.data, teamId })).filter(scope.includes) };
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
    prefix + '/proactive/rules/presets',
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Import missing team rule presets',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.code(401).send();
      try {
        const { teamId, presetKeys } = z
          .object({
            teamId: z.string().trim().min(1).max(128),
            presetKeys: z
              .array(z.string().refine((k) => BUILTIN_PROACTIVE_RULE_PRESETS.some((p) => p.key === k)))
              .min(1)
              .max(BUILTIN_PROACTIVE_RULE_PRESETS.length)
              .refine((keys) => new Set(keys).size === keys.length, '预设规则不能重复')
              .optional(),
          })
          .strict()
          .parse(request.body);
        const scope = await managementScope(request, options);
        if (scope.forbidden || !scope.includes({ teamId }) || !(await scope.write('automation.manage', teamId)))
          return reply.code(403).send();
        return reply.send(
          await svc.seedTeamPresets({
            orgId: principal.orgId,
            teamId,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
            onlyKeys: presetKeys,
          }),
        );
      } catch (error) {
        return sendProactiveError(reply, error);
      }
    },
  );
  server.post(
    `${prefix}/proactive/rules/dry-run`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Replay up to 200 team events without creating work',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.code(401).send();
      try {
        const draft = CreateProactiveRuleInputSchema.parse(request.body);
        const scope = await managementScope(request, options);
        if (scope.forbidden || !(await scope.write('automation.manage', draft.teamId))) return reply.code(403).send();
        return reply.send(await svc.dryRun(principal.orgId, draft));
      } catch (error) {
        return sendProactiveError(reply, error);
      }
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
          permission: 'work.view',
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
