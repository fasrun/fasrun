// Permission-filtered HTTP routes for insight traces, gate metrics, customer usage insights (C13), and 3-level product telemetry (C14) (SF-7 T007, SF-8 T007, D-7, R-insight-002, R-insight-003, R-insight-004).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  TelemetrySpanStatus,
  UpdateTelemetryConfigInput,
  UpsertHoursBaselinesInput,
  UsageInsightQuery,
} from '@fasrun/plugin-insight-common';
import type {
  InsightQueryService,
  ProductTelemetryService,
  UsageInsightScopeContext,
  UsageInsightService,
} from '@fasrun/plugin-insight-node';
import type { FastifyInstance, FastifyReply } from 'fastify';

export type ResolveAllowedObserveTeamsFn = (input: {
  readonly orgId: string;
  readonly principalId: string;
}) => Promise<readonly string[] | undefined> | readonly string[] | undefined;

export type ResolveUsageInsightScopeFn = (input: {
  readonly orgId: string;
  readonly principalId: string;
}) => Promise<UsageInsightScopeContext> | UsageInsightScopeContext;

export interface RegisterInsightRoutesOptions {
  readonly prefix?: string;
  readonly insightQueryService: InsightQueryService;
  /** Returns undefined for org-wide observers (e.g. org_admin/operator/platform_auditor), or teamIds allowlist for team-scoped observers (e.g. team_lead). */
  readonly resolveAllowedTeamIds?: ResolveAllowedObserveTeamsFn;
  readonly usageInsightService?: UsageInsightService;
  readonly resolveUsageScope?: ResolveUsageInsightScopeFn;
  readonly productTelemetryService?: ProductTelemetryService;
}

function sendInsightError(reply: FastifyReply, err: unknown) {
  if (err instanceof FasrunError) {
    const details = err.details as Record<string, unknown> | undefined;
    const customCode = typeof details?.['errorCode'] === 'string' ? details['errorCode'] : err.code;
    const status =
      err.code === ErrorCodes.VALIDATION_FAILED
        ? 422
        : err.code === ErrorCodes.FORBIDDEN
          ? 403
          : err.code === ErrorCodes.NOT_FOUND
            ? 404
            : err.code === ErrorCodes.CONFLICT
              ? 409
              : 400;
    return reply.status(status).send({
      type: `https://fasrun.dev/errors/${customCode}`,
      title: err.code,
      status,
      code: customCode,
      detail: err.message,
    });
  }
  throw err;
}

export function registerInsightRoutes(server: FastifyInstance, options: RegisterInsightRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  // --- Operational Observability Routes (OTel pipeline, R-insight-002) ---

  server.get(
    `${prefix}/traces`,
    {
      config: {
        fasrunAuth: {
          permission: 'observe.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Search execution traces filtered by org RLS, team scope, workId, executionId, and status',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });

      const allowedTeamIds = options.resolveAllowedTeamIds
        ? await options.resolveAllowedTeamIds({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          })
        : undefined;

      const query = request.query as {
        workId?: string;
        executionId?: string;
        teamId?: string;
        status?: string;
        fromMs?: string;
        toMs?: string;
        limit?: string;
      };
      const status: TelemetrySpanStatus | undefined =
        query.status === 'ok' || query.status === 'error' || query.status === 'unset' ? query.status : undefined;
      const fromMs = query.fromMs && Number.isFinite(Number(query.fromMs)) ? Number(query.fromMs) : undefined;
      const toMs = query.toMs && Number.isFinite(Number(query.toMs)) ? Number(query.toMs) : undefined;
      const limit = query.limit && Number.isFinite(Number(query.limit)) ? Number(query.limit) : undefined;

      const items = await options.insightQueryService.searchTraces({
        orgId: principal.orgId,
        ...(query.workId ? { workId: query.workId } : {}),
        ...(query.executionId ? { executionId: query.executionId } : {}),
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(allowedTeamIds !== undefined ? { allowedTeamIds } : {}),
        ...(status ? { status } : {}),
        ...(fromMs !== undefined ? { fromMs } : {}),
        ...(toMs !== undefined ? { toMs } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/traces/:traceId`,
    {
      config: {
        fasrunAuth: {
          permission: 'observe.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary:
            'Inspect a single execution trace with span tree, events, correlated logs, token/subscription usage, and audit reconciliation',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });

      const allowedTeamIds = options.resolveAllowedTeamIds
        ? await options.resolveAllowedTeamIds({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          })
        : undefined;

      const params = request.params as { traceId: string };
      const detail = await options.insightQueryService.getTraceDetail({
        orgId: principal.orgId,
        traceId: params.traceId,
        ...(allowedTeamIds !== undefined ? { allowedTeamIds } : {}),
      });
      if (!detail) {
        return reply.status(404).send({
          type: 'https://fasrun.dev/errors/insight.trace_not_found',
          title: 'Trace not found',
          status: 404,
          code: 'insight.trace_not_found',
          detail: `Trace "${params.traceId}" was not found in the authorized organization/team scope.`,
        });
      }
      return reply.status(200).send(detail);
    },
  );

  server.get(
    `${prefix}/metrics/gates`,
    {
      config: {
        fasrunAuth: {
          permission: 'observe.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Query fasrun.gate.wait_duration human gate wait metrics scoped by org and team permissions',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });

      const allowedTeamIds = options.resolveAllowedTeamIds
        ? await options.resolveAllowedTeamIds({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          })
        : undefined;

      const query = request.query as { workId?: string; executionId?: string; teamId?: string; limit?: string };
      const limit = query.limit && Number.isFinite(Number(query.limit)) ? Number(query.limit) : undefined;
      const summary = await options.insightQueryService.getGateMetrics({
        orgId: principal.orgId,
        ...(query.workId ? { workId: query.workId } : {}),
        ...(query.executionId ? { executionId: query.executionId } : {}),
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(allowedTeamIds !== undefined ? { allowedTeamIds } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      return reply.status(200).send(summary);
    },
  );

  // --- Customer-Side Usage Insights Routes (C13, R-insight-003, strictly separate from OTel) ---

  if (options.usageInsightService) {
    const usageService = options.usageInsightService;

    const getScope = async (orgId: string, principalId: string): Promise<UsageInsightScopeContext> => {
      if (options.resolveUsageScope) {
        return options.resolveUsageScope({ orgId, principalId });
      }
      return { mode: 'organization', isOrgAdmin: true };
    };

    server.get(
      `${prefix}/usage`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Query customer-side usage insights (value, reliance, adoption, cost) bounded by org/team scope',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const scope = await getScope(principal.orgId, principal.memberId ?? principal.principalId);
          const q = request.query as UsageInsightQuery;
          const report = await usageService.queryUsageInsight({
            orgId: principal.orgId,
            query: {
              ...(q.fromDate ? { fromDate: q.fromDate } : {}),
              ...(q.toDate ? { toDate: q.toDate } : {}),
              ...(q.teamId ? { teamId: q.teamId } : {}),
              ...(q.projectId ? { projectId: q.projectId } : {}),
            },
            scope,
          });
          return reply.status(200).send(report);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.post(
      `${prefix}/usage/export`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Export scoped customer-side usage insights as CSV and append an audit record',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const actorId = principal.memberId ?? principal.principalId;
          const scope = await getScope(principal.orgId, actorId);
          const body = (request.body ?? {}) as UsageInsightQuery;
          const exported = await usageService.exportUsageInsightCsv({
            orgId: principal.orgId,
            query: {
              ...(body.fromDate ? { fromDate: body.fromDate } : {}),
              ...(body.toDate ? { toDate: body.toDate } : {}),
              ...(body.teamId ? { teamId: body.teamId } : {}),
              ...(body.projectId ? { projectId: body.projectId } : {}),
            },
            scope,
            actorId,
            requestId: request.id,
          });
          return reply.status(200).send(exported);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/usage/baselines`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'List organization workType x workScale estimated saved-hours baselines',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const scope = await getScope(principal.orgId, principal.memberId ?? principal.principalId);
          if (scope.mode === 'forbidden' || scope.isPurePlatformAdmin) {
            return reply.status(403).send({
              type: 'https://fasrun.dev/errors/insight.usage_platform_admin_forbidden',
              title: 'Forbidden',
              status: 403,
              code: 'insight.usage_platform_admin_forbidden',
              detail: 'Pure platform administrators cannot access tenant usage baselines',
            });
          }
          const items = await usageService.getHoursBaselines(principal.orgId);
          return reply.status(200).send({ items, count: items.length });
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.put(
      `${prefix}/usage/baselines`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Update organization custom workType x workScale estimated saved-hours baselines (org_admin only)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const actorId = principal.memberId ?? principal.principalId;
          const scope = await getScope(principal.orgId, actorId);
          if (!scope.isOrgAdmin) {
            return reply.status(403).send({
              type: 'https://fasrun.dev/errors/insight.hours_baseline_org_admin_required',
              title: 'Forbidden',
              status: 403,
              code: 'insight.hours_baseline_org_admin_required',
              detail: 'Only organization administrators may customize estimated saved-hours baselines',
            });
          }
          const items = await usageService.upsertHoursBaselines({
            orgId: principal.orgId,
            payload: request.body as UpsertHoursBaselinesInput,
            actorId,
            requestId: request.id,
          });
          return reply.status(200).send({ items, count: items.length });
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );
  }

  // --- Product Event Whitelist & 3-Level Product Telemetry Routes (C14, R-insight-004) ---

  if (options.productTelemetryService) {
    const telemetryService = options.productTelemetryService;

    server.post(
      `${prefix}/product-events`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary:
              'Record a strictly whitelisted append-only product analytics event (rejects any free text with 422)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const actorId = principal.memberId ?? principal.principalId;
          const rawBody =
            request.body && typeof request.body === 'object' && !Array.isArray(request.body)
              ? { orgId: principal.orgId, ...(request.body as Record<string, unknown>) }
              : request.body;
          const record = await telemetryService.recordProductEvent(rawBody, actorId);
          return reply.status(201).send(record);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/platform/telemetry`,
      {
        config: {
          fasrunAuth: {
            permission: 'telemetry.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Get platform-level 3-tier product telemetry configuration and read-only endpoint',
          },
        },
      },
      async (request, reply) => {
        if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const config = await telemetryService.getTelemetryConfig();
          return reply.status(200).send(config);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.put(
      `${prefix}/platform/telemetry`,
      {
        config: {
          fasrunAuth: {
            permission: 'telemetry.manage',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Update platform-level product telemetry tier (0/1/2) and data agreement registration',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const updated = await telemetryService.updateTelemetryConfig({
            payload: request.body as UpdateTelemetryConfigInput,
            actorId: principal.memberId ?? principal.principalId,
            requestId: request.id,
          });
          return reply.status(200).send(updated);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.post(
      `${prefix}/platform/telemetry/preview`,
      {
        config: {
          fasrunAuth: {
            permission: 'telemetry.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Preview the exact Level 1 summary or Level 2 pseudonymized telemetry payload before sending',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const report = await telemetryService.previewTelemetryReport({
            request: request.body ?? {},
            actorId: principal.memberId ?? principal.principalId,
          });
          return reply.status(200).send(report);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.post(
      `${prefix}/platform/telemetry/send`,
      {
        config: {
          fasrunAuth: {
            permission: 'telemetry.manage',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary:
              'Send current period product telemetry report (zero outbound at level 0; drop without backlog if unreachable)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const report = await telemetryService.sendTelemetryReport({
            request: request.body ?? {},
            actorId: principal.memberId ?? principal.principalId,
            requestId: request.id,
          });
          return reply.status(200).send(report);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/platform/telemetry/reports`,
      {
        config: {
          fasrunAuth: {
            permission: 'telemetry.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'List historical product telemetry preview/sent/dropped reports',
          },
        },
      },
      async (request, reply) => {
        if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const q = request.query as { limit?: string };
          const limit = q.limit && Number.isFinite(Number(q.limit)) ? Number(q.limit) : undefined;
          const items = await telemetryService.listTelemetryReports(limit);
          return reply.status(200).send({ items, count: items.length });
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );
  }
}
