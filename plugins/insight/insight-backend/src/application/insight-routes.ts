import { applyFieldRedaction, requirePlatformScope } from '@fasrun/backend-defaults';
// Permission-filtered HTTP routes for insight traces, gate metrics, customer usage insights (C13), and 3-level product telemetry (C14) (SF-7 T007, SF-8 T007, D-7, R-insight-002, R-insight-003, R-insight-004).
import { parseDisplayCode, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { Level1PreviewSchema } from '@fasrun/plugin-insight-common';
import type {
  PersonalInsightQuery,
  PersonalDetails,
  PersonalInsightScopeSummary,
  SubmitWorkFeedbackInput,
  TelemetrySpanStatus,
  UpdateTelemetryConfigInput,
  UpsertHoursBaselinesInput,
  UsageInsightQuery,
} from '@fasrun/plugin-insight-common';
import type {
  InsightQueryService,
  M5InsightService,
  PersonalInsightScopeContext,
  ProductTelemetryService,
  UsageInsightScopeContext,
  UsageInsightService,
} from '@fasrun/plugin-insight-node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export type ResolveAllowedObserveTeamsFn = (input: {
  readonly orgId: string;
  readonly principalId: string;
}) => Promise<readonly string[] | undefined> | readonly string[] | undefined;

export type ResolveUsageInsightScopeFn = (input: {
  readonly request: FastifyRequest;
  readonly orgId: string;
  readonly principalId: string;
}) => Promise<UsageInsightScopeContext> | UsageInsightScopeContext;

export type ResolvePersonalInsightScopeFn = (input: {
  readonly request: FastifyRequest;
  readonly costs: boolean;
  readonly orgId: string;
  readonly principalId: string;
}) => Promise<PersonalInsightScopeContext> | PersonalInsightScopeContext;

type TraceIds = {
  executionIds?: string[];
  workIds?: string[];
  workId?: string;
  executionId?: string;
  traceId?: string;
};
export interface RegisterInsightRoutesOptions {
  readonly resolveTraceCode?: (orgId: string, code: string) => Promise<TraceIds | undefined>;
  readonly labelsFor?: (
    orgId: string,
    items: readonly { workId: string | null; executionId?: string | null; teamId: string | null }[],
  ) => Promise<{ workKey?: string; workTitle?: string; executionCode?: string }[]>;
  readonly prefix?: string;
  readonly insightQueryService: InsightQueryService;
  /** Returns undefined for org-wide observers (e.g. org_admin/operator/platform_auditor), or teamIds allowlist for team-scoped observers (e.g. team_lead). */
  readonly resolveAllowedTeamIds?: ResolveAllowedObserveTeamsFn;
  readonly usageInsightService?: UsageInsightService;
  readonly canViewCost?: (request: FastifyRequest, teamId?: string) => Promise<boolean>;
  readonly resolveUsageScope?: ResolveUsageInsightScopeFn;
  readonly productTelemetryService?: ProductTelemetryService;
  readonly m5InsightService?: M5InsightService;
  readonly personalDetails?: (
    request: FastifyRequest,
    page: 'analytics' | 'costs' | 'activity',
    scope: PersonalInsightScopeSummary,
  ) => Promise<PersonalDetails>;
  readonly teamScope?: (request: FastifyRequest) => string | null | undefined;
  readonly resolvePersonalScope?: ResolvePersonalInsightScopeFn;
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

      const grants = options.resolveAllowedTeamIds
        ? await options.resolveAllowedTeamIds({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          })
        : undefined;

      const team = options.teamScope?.(request);
      const allowedTeamIds = team ? (grants && !grants.includes(team) ? [] : [team]) : grants;
      const query = request.query as {
        q?: string;
        traceId?: string;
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

      const ids: TraceIds = query.traceId ? { traceId: query.traceId } : {};
      for (const key of ['workId', 'executionId', 'q'] as const) {
        const value = query[key]?.trim();
        if (!value) continue;
        let resolved: TraceIds | undefined;
        const parsed = parseDisplayCode(value);
        if (parsed && parsed.kind !== 'ulid' && parsed.kind !== 'trace') {
          resolved = await options.resolveTraceCode?.(principal.orgId, parsed.code);
        } else if (parsed?.kind === 'ulid' && parsed.code.startsWith('wrk_')) resolved = { workId: parsed.code };
        else if (parsed?.kind === 'ulid' && parsed.code.startsWith('run_')) resolved = { executionId: parsed.code };
        else if (parsed?.kind === 'ulid' && parsed.code.startsWith('nod_'))
          resolved = await options.resolveTraceCode?.(principal.orgId, parsed.code);
        else if (key !== 'q') resolved = { [key]: value };
        else if (value.startsWith('wrk_')) resolved = { workId: value };
        else if (value.startsWith('run_')) resolved = { executionId: value };
        else if (/^[a-f0-9]{32}$/i.test(value)) resolved = { traceId: value };
        if (
          !resolved ||
          Object.entries(resolved).some(([k, v]) => ids[k as keyof TraceIds] && ids[k as keyof TraceIds] !== v)
        )
          return reply.status(200).send({ items: [], count: 0 });
        Object.assign(ids, resolved);
      }
      const items = await options.insightQueryService.searchTraces({
        orgId: principal.orgId,
        ...ids,
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(allowedTeamIds !== undefined ? { allowedTeamIds } : {}),
        ...(status ? { status } : {}),
        ...(fromMs !== undefined ? { fromMs } : {}),
        ...(toMs !== undefined ? { toMs } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      const labels = await options.labelsFor?.(principal.orgId, items);
      return reply.status(200).send({ items: items.map((t, n) => ({ ...t, ...labels?.[n] })), count: items.length });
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

      const grants = options.resolveAllowedTeamIds
        ? await options.resolveAllowedTeamIds({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          })
        : undefined;

      const team = options.teamScope?.(request);
      const allowedTeamIds = team ? (grants && !grants.includes(team) ? [] : [team]) : grants;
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
      const labels = await options.labelsFor?.(principal.orgId, [detail]);
      return reply.status(200).send({ ...detail, ...labels?.[0] });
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

      const grants = options.resolveAllowedTeamIds
        ? await options.resolveAllowedTeamIds({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          })
        : undefined;

      const query = request.query as { workId?: string; executionId?: string; teamId?: string; limit?: string };
      const teamId = options.teamScope?.(request) ?? query.teamId;
      if (teamId && ((query.teamId && teamId !== query.teamId) || (grants && !grants.includes(teamId))))
        return reply.code(403).send({ code: 'identity.scope_forbidden' });
      const allowedTeamIds = teamId ? [teamId] : grants;
      const limit = query.limit && Number.isFinite(Number(query.limit)) ? Number(query.limit) : undefined;
      const summary = await options.insightQueryService.getGateMetrics({
        orgId: principal.orgId,
        ...(query.workId ? { workId: query.workId } : {}),
        ...(query.executionId ? { executionId: query.executionId } : {}),
        ...(teamId ? { teamId } : {}),
        ...(allowedTeamIds !== undefined ? { allowedTeamIds } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      return reply.status(200).send(summary);
    },
  );

  async function canReadCost(request: FastifyRequest, teamId?: string) {
    try {
      return (await options.canViewCost?.(request, teamId)) === true;
    } catch {
      return false;
    }
  }
  async function allCosts(request: FastifyRequest, teams: readonly string[] | null) {
    if (teams === null) return canReadCost(request);
    return teams.length > 0 && (await Promise.all(teams.map((id) => canReadCost(request, id)))).every(Boolean);
  }
  // --- Customer-Side Usage Insights Routes (C13, R-insight-003, strictly separate from OTel) ---

  if (options.usageInsightService) {
    const usageService = options.usageInsightService;

    const getScope = async (
      request: FastifyRequest,
      orgId: string,
      principalId: string,
    ): Promise<UsageInsightScopeContext> => {
      if (options.resolveUsageScope) {
        return options.resolveUsageScope({ request, orgId, principalId });
      }
      return { mode: 'organization', isOrgAdmin: true };
    };

    server.get(
      `${prefix}/usage`,
      {
        config: {
          fasrunAuth: {
            redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
            permission: options.resolveUsageScope ? 'authenticated' : 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Query customer-side usage insights (value, reliance, adoption, cost) bounded by org/team scope',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const scope = await getScope(request, principal.orgId, principal.memberId ?? principal.principalId);
          const requested = request.query as UsageInsightQuery;
          const selected = options.teamScope?.(request);
          if (selected && requested.teamId && selected !== requested.teamId)
            return reply.code(403).send({ code: 'identity.scope_forbidden' });
          const q = selected ? { ...requested, teamId: selected } : requested;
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
          const teams = report.scope.teamIds;
          // Authorize the actual report scope, never a caller-selected header.
          const send = (payload: unknown) => {
            request.fasrunRedactionScope = { skipPolicies: ['cost_money'] };
            return reply.status(200).send(payload);
          };
          if (!teams && (await canReadCost(request))) return send(report);
          const ids = new Set(
            teams ?? [
              ...report.dailySeries.map((r) => r.teamId),
              ...report.value.attribution.byTeam.map((r) => r.key),
              ...(report.m5Attribution?.byTeam ?? []).map((r) => r.key),
            ],
          );
          const visible = new Set<string>();
          await Promise.all(
            [...ids].map(async (id) => {
              if (id && (await canReadCost(request, id))) visible.add(id);
            }),
          );
          if (teams?.length && visible.size === ids.size) return send(report);
          const strip = (v: unknown) => applyFieldRedaction(v, ['cost_money']);
          const safe = strip(report) as typeof report;
          const byTeam = (rows: readonly { key: string }[]) => rows.map((r) => (visible.has(r.key) ? r : strip(r)));
          return send({
            ...safe,
            costAndOutcome: strip(report.costAndOutcome),
            dailySeries: report.dailySeries.map((r) => (visible.has(r.teamId) ? r : strip(r))),
            value: {
              ...safe.value,
              attribution: { ...safe.value.attribution, byTeam: byTeam(report.value.attribution.byTeam) },
            },
            ...(report.m5Attribution
              ? { m5Attribution: { ...safe.m5Attribution, byTeam: byTeam(report.m5Attribution.byTeam) } }
              : {}),
          });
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
            redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
            permission: options.resolveUsageScope ? 'authenticated' : 'insight.usage_view',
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
          const scope = await getScope(request, principal.orgId, actorId);
          const requested = (request.body ?? {}) as UsageInsightQuery;
          const selected = options.teamScope?.(request);
          if (selected && requested.teamId && selected !== requested.teamId)
            return reply.code(403).send({ code: 'identity.scope_forbidden' });
          const body = selected ? { ...requested, teamId: selected } : requested;
          const teams = body.teamId
            ? [body.teamId]
            : scope.mode === 'organization'
              ? null
              : (scope.allowedTeamIds ?? []);
          const exported = await usageService.exportUsageInsightCsv({
            includeCost: await allCosts(request, teams),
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
          const scope = await getScope(request, principal.orgId, principal.memberId ?? principal.principalId);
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
          const scope = await getScope(request, principal.orgId, actorId);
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
          const teamId = (request.body as { teamId?: unknown } | null)?.teamId;
          const selected = options.teamScope?.(request);
          if (teamId != null) {
            const grants = await options.resolveAllowedTeamIds?.({ orgId: principal.orgId, principalId: actorId });
            if (typeof teamId !== 'string' || (selected && selected !== teamId) || (grants && !grants.includes(teamId)))
              return reply.code(403).send({ code: 'identity.scope_forbidden' });
          }
          const claimed = (request.body as { orgId?: unknown } | null)?.orgId;
          if (claimed !== undefined && claimed !== principal.orgId)
            return reply.code(403).send({ code: 'identity.scope_forbidden' });
          const rawBody =
            request.body && typeof request.body === 'object' && !Array.isArray(request.body)
              ? { ...(request.body as Record<string, unknown>), orgId: principal.orgId }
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
        preHandler: requirePlatformScope,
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
        preHandler: requirePlatformScope,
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
        preHandler: requirePlatformScope,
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
          const levelOne = Level1PreviewSchema.safeParse(request.body).success;
          const report = await telemetryService.previewTelemetryReport({
            ...(levelOne ? { previewLevel: 1 as const } : { request: request.body ?? {} }),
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
        preHandler: requirePlatformScope,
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
        preHandler: requirePlatformScope,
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

  // --- M5 Lightweight Work Feedback & Personal Workbench Insights (B13-B15, R-insight-005) ---

  if (options.m5InsightService) {
    const m5Service = options.m5InsightService;

    const getPersonalScope = async (
      request: FastifyRequest,
      orgId: string,
      principalId: string,
      costs: boolean,
    ): Promise<PersonalInsightScopeContext> => {
      if (options.resolvePersonalScope) {
        return options.resolvePersonalScope({ request, orgId, principalId, costs });
      }
      if (options.resolveUsageScope) {
        const usageScope = await options.resolveUsageScope({ request, orgId, principalId });
        if (usageScope.mode === 'forbidden' || usageScope.isPurePlatformAdmin) {
          return {
            mode: 'forbidden',
            memberId: principalId,
            isOrgAdmin: false,
            isPurePlatformAdmin: true,
          };
        }
        return {
          mode: usageScope.mode === 'organization' ? 'organization' : 'team',
          memberId: principalId,
          ...(usageScope.allowedTeamIds ? { allowedTeamIds: usageScope.allowedTeamIds } : {}),
          isOrgAdmin: usageScope.isOrgAdmin,
        };
      }
      return { mode: 'organization', memberId: principalId, isOrgAdmin: true };
    };

    const selectedScope = async (
      request: FastifyRequest,
      orgId: string,
      memberId: string,
      costs = false,
    ): Promise<PersonalInsightScopeContext> => {
      const scope = await getPersonalScope(request, orgId, memberId, costs);
      const team = options.teamScope?.(request);
      if (!team || scope.mode === 'forbidden') return scope;
      if (scope.mode !== 'organization' && !scope.allowedTeamIds?.includes(team))
        throw new FasrunError(ErrorCodes.FORBIDDEN, '团队范围不匹配');
      return { ...scope, mode: scope.mode === 'organization' ? 'team' : scope.mode, allowedTeamIds: [team] };
    };
    const parsePersonalQueryParams = (raw: Record<string, unknown>): PersonalInsightQuery => {
      const fromDate = typeof raw['fromDate'] === 'string' && raw['fromDate'].length > 0 ? raw['fromDate'] : undefined;
      const toDate = typeof raw['toDate'] === 'string' && raw['toDate'].length > 0 ? raw['toDate'] : undefined;
      const limitRaw = raw['limit'];
      const limit =
        typeof limitRaw === 'string' && limitRaw.length > 0 && Number.isFinite(Number(limitRaw))
          ? Number(limitRaw)
          : typeof limitRaw === 'number' && Number.isFinite(limitRaw)
            ? limitRaw
            : undefined;
      return {
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
        ...(limit !== undefined ? { limit } : {}),
      };
    };

    server.post(
      `${prefix}/works/:id/feedback`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary:
              'Submit lightweight satisfaction feedback for a completed work (free-text comment never enters product_event)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const memberId = principal.memberId ?? principal.principalId;
          const scope = await selectedScope(request, principal.orgId, memberId);
          if (scope.mode === 'forbidden' || scope.isPurePlatformAdmin) {
            return reply.status(403).send({
              type: 'https://fasrun.dev/errors/insight.usage_platform_admin_forbidden',
              title: 'Forbidden',
              status: 403,
              code: 'insight.usage_platform_admin_forbidden',
              detail: 'Pure platform administrators cannot submit tenant work feedback',
            });
          }
          const params = request.params as { id: string };
          const feedback = await m5Service.submitWorkFeedback({
            orgId: principal.orgId,
            workId: params.id,
            memberId,
            payload: request.body as SubmitWorkFeedbackInput,
            requestId: request.id,
          });
          return reply.status(201).send(feedback);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/works/:id/feedback`,
      {
        config: {
          fasrunAuth: {
            permission: 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Read lightweight feedback summary and retrospective context for a work within authorized scope',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const memberId = principal.memberId ?? principal.principalId;
          const scope = await selectedScope(request, principal.orgId, memberId);
          const params = request.params as { id: string };
          const ctx = await m5Service.getWorkFeedbackForRetrospective({
            orgId: principal.orgId,
            workId: params.id,
            scope,
          });
          return reply.status(200).send(ctx);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/me/analytics`,
      {
        config: {
          fasrunAuth: {
            redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
            permission: options.resolvePersonalScope ? 'authenticated' : 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary:
              'B13 Personal workbench analytics (personal delivery and own-team summary, strictly scope-bounded)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const memberId = principal.memberId ?? principal.principalId;
          const scope = await selectedScope(request, principal.orgId, memberId);
          const result = await m5Service.getPersonalAnalytics({
            orgId: principal.orgId,
            scope,
            query: parsePersonalQueryParams((request.query ?? {}) as Record<string, unknown>),
          });
          if (options.personalDetails && (request.query as { details?: string })?.details === '1') {
            const details = await options.personalDetails(request, 'analytics', result.scope);
            return reply.status(200).send({ ...result, details });
          }
          return reply.status(200).send(result);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/me/costs`,
      {
        config: {
          fasrunAuth: {
            redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
            permission: options.resolvePersonalScope ? 'authenticated' : 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary:
              'B14 Personal workbench costs (personal and own-team API costs; personal subscriptions count-only with null cost)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const memberId = principal.memberId ?? principal.principalId;
          const scope = await selectedScope(request, principal.orgId, memberId, true);
          const result = await m5Service.getPersonalCosts({
            orgId: principal.orgId,
            scope,
            query: parsePersonalQueryParams((request.query ?? {}) as Record<string, unknown>),
          });
          if (result.scope.memberId !== memberId || result.orgId !== principal.orgId) return reply.code(403).send();
          const allowed = await allCosts(request, result.scope.teamIds);
          const safe = applyFieldRedaction(result, ['cost_money']) as typeof result;
          const data = allowed
            ? result
            : {
                ...safe,
                personal: result.personal,
                teamSummary: { ...safe.teamSummary, personalSubscriptionCostUsd: null },
                byRepository: safe.byRepository.map((row) => ({ ...row, personalSubscriptionCostUsd: null })),
                byProject: safe.byProject.map((row) => ({ ...row, personalSubscriptionCostUsd: null })),
                dailySeries: result.dailySeries.map((row, index) => ({
                  ...safe.dailySeries[index],
                  personalTeamApiCostUsd: row.personalTeamApiCostUsd,
                  personalSubscriptionCostUsd: null,
                })),
              };
          // The host authorizes each detail (including team budgets) independently.
          const details =
            options.personalDetails && (request.query as { details?: string })?.details === '1'
              ? await options.personalDetails(request, 'costs', result.scope)
              : undefined;
          request.fasrunRedactionScope = { skipPolicies: ['cost_money'] };
          return reply.status(200).send(details ? { ...data, details } : data);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );

    server.get(
      `${prefix}/me/activity`,
      {
        config: {
          fasrunAuth: {
            redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
            permission: options.resolvePersonalScope ? 'authenticated' : 'insight.usage_view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'B15 Personal workbench activity timeline (personal and own-team recent work/PR/feedback events)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const memberId = principal.memberId ?? principal.principalId;
          const scope = await selectedScope(request, principal.orgId, memberId);
          const params = (request.query ?? {}) as Record<string, unknown>;
          const page = await m5Service.getPersonalActivity({
            orgId: principal.orgId,
            scope,
            query: {
              ...parsePersonalQueryParams(params),
              ...(params['offset'] === undefined ? {} : { offset: Number(params['offset']) }),
            },
          });
          const labels = await options.labelsFor?.(principal.orgId, page.items);
          const result = { ...page, items: page.items.map((t, n) => ({ ...t, ...labels?.[n] })) };
          if (options.personalDetails && (request.query as { details?: string })?.details === '1') {
            const details = await options.personalDetails(request, 'activity', result.scope);
            return reply.status(200).send({ ...result, details });
          }
          return reply.status(200).send(result);
        } catch (err) {
          return sendInsightError(reply, err);
        }
      },
    );
  }
}
