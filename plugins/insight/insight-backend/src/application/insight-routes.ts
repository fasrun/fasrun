// Permission-filtered HTTP routes for insight traces, span trees, correlated logs, and gate metrics (SF-7 T007, D-7, R-insight-002).
import type { TelemetrySpanStatus } from '@fasrun/plugin-insight-common';
import type { InsightQueryService } from '@fasrun/plugin-insight-node';
import type { FastifyInstance } from 'fastify';

export type ResolveAllowedObserveTeamsFn = (input: {
  readonly orgId: string;
  readonly principalId: string;
}) => Promise<readonly string[] | undefined> | readonly string[] | undefined;

export interface RegisterInsightRoutesOptions {
  readonly prefix?: string;
  readonly insightQueryService: InsightQueryService;
  /** Returns undefined for org-wide observers (e.g. org_admin/operator/platform_auditor), or teamIds allowlist for team-scoped observers (e.g. team_lead). */
  readonly resolveAllowedTeamIds?: ResolveAllowedObserveTeamsFn;
}

export function registerInsightRoutes(server: FastifyInstance, options: RegisterInsightRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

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
}
