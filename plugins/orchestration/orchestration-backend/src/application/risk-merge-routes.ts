// Permission-annotated HTTP routes for risk-graded auto-merge rules and PR assessments (SF-9 T004, D-4, R-orchestration-012).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  EvaluateMergeRiskInputSchema,
  RecordMergeOutcomeTrackingInputSchema,
  UpsertMergeAutoRuleInputSchema,
} from '@fasrun/plugin-orchestration-common';
import type { RiskGradedMergeService } from '@fasrun/plugin-orchestration-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

function sendRiskMergeError(reply: FastifyReply, error: unknown): FastifyReply {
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

export function registerRiskMergeRoutes(
  server: FastifyInstance,
  options: { readonly prefix?: string; readonly riskGradedMergeService: RiskGradedMergeService },
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.riskGradedMergeService;

  server.get(
    `${prefix}/merge-rules`,
    {
      config: {
        fasrunAuth: {
          permission: 'merge.auto_rule',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List organization and team risk-graded auto-merge rules',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await svc.listRules(principal.orgId);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.put(
    `${prefix}/merge-rules`,
    {
      config: {
        fasrunAuth: {
          permission: 'merge.auto_rule',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Create or update an organization or team risk-graded auto-merge rule',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpsertMergeAutoRuleInputSchema.parse(request.body);
        const roles = (principal as { roles?: readonly string[] }).roles ?? [];
        const rule = await svc.upsertRule({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          actorRoles: roles,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ rule });
      } catch (error) {
        return sendRiskMergeError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/merge-assessments`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List risk-graded merge assessments for C12 and work detail review tabs',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { teamId?: string; workId?: string };
      const items = await svc.listAssessments(principal.orgId, {
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(query.workId ? { workId: query.workId } : {}),
      });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/merge-assessments/evaluate`,
    {
      config: {
        fasrunAuth: {
          permission: 'merge.auto_rule',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Evaluate a PR risk score, AI review findings, and mandatory manual guards',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = EvaluateMergeRiskInputSchema.parse(request.body);
        const result = await svc.evaluatePullRequest({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendRiskMergeError(reply, error);
      }
    },
  );

  server.patch(
    `${prefix}/merge-assessments/:id/outcome`,
    {
      config: {
        fasrunAuth: {
          permission: 'merge.auto_rule',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Record revert or linked defect tracking on a merge risk assessment',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = RecordMergeOutcomeTrackingInputSchema.parse(request.body);
        const assessment = await svc.recordOutcomeTracking({
          orgId: principal.orgId,
          assessmentId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ assessment });
      } catch (error) {
        return sendRiskMergeError(reply, error);
      }
    },
  );
}
