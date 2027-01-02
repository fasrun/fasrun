import { evaluateFilterAst, parseViewFilter } from '@fasrun/contracts-core';
// Permission-annotated HTTP routes for B6 workbench work creation, scheduled task rules, offboarding work transfer, and C1 dispatch controls (SF-8 T004, D-4, R-orchestration-010).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  StepExecutorSchema,
  type StepExecutor,
  CreateScheduleRuleInputSchema,
  CreateWorkbenchWorkInputSchema,
  DispatchBudgetReleaseInputSchema,
  DispatchReorderInputSchema,
  TransferWorkInputSchema,
  TRIAGE_CONFIDENCE_LEVELS,
  UpdateScheduleRuleInputSchema,
  WORK_SORT_MODES,
  type WorkCreateOptions,
  type WorkSortMode,
  type WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import type {
  ProactiveWorkService,
  RiskGradedMergeService,
  ScheduleRuleService,
  TeamOrchestrationService,
} from '@fasrun/plugin-orchestration-node';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z, ZodError } from 'zod';

const cursorSchema = z
  .object({
    r: z.number().int().min(0).max(3),
    p: z.number().int().min(-2147483648).max(2147483647),
    t: z
      .string()
      .datetime()
      .refine((value) => !value.startsWith('0000-') && !Number.isNaN(Date.parse(value))),
    id: z.string().regex(/^[A-Za-z0-9_-]{1,96}$/),
  })
  .strict();

function decodeCursor(encoded: string) {
  try {
    const bytes = Buffer.from(encoded, 'base64url');
    if (bytes.toString('base64url') !== encoded) return;
    return cursorSchema.parse(JSON.parse(bytes.toString('utf8')));
  } catch {
    return;
  }
}

function encodeCursor(item: WorkRecord, sort?: WorkSortMode) {
  const r =
    sort === 'confidence' && item.triageConfidence ? TRIAGE_CONFIDENCE_LEVELS.indexOf(item.triageConfidence) + 1 : 0;
  return Buffer.from(JSON.stringify({ r, p: item.dispatchPriority ?? 0, t: item.updatedAt, id: item.id })).toString(
    'base64url',
  );
}

const RecordTriageConfidenceInputSchema = z.object({
  confidence: z.enum(TRIAGE_CONFIDENCE_LEVELS),
  reason: z.string().trim().min(1).max(1000),
});
import { managementScope, type ManagementScope } from './management-scope.js';
import { registerProactiveWorkRoutes } from './proactive-work-routes.js';
import { registerRiskMergeRoutes } from './risk-merge-routes.js';

const EditWorkDetails = z
  .object({
    title: CreateWorkbenchWorkInputSchema.shape.title,
    description: z.string().trim().max(4000),
    version: z.number().int().positive(),
    configuration: CreateWorkbenchWorkInputSchema.pick({
      workType: true,
      callMode: true,
      maxReplans: true,
      processTemplateId: true,
      launch: true,
    })
      .required()
      .strict()
      .optional(),
  })
  .strict();

export interface RegisterOrchestrationRoutesOptions extends ManagementScope {
  control?: (req: FastifyRequest, id: string, action: 'takeover' | 'handback', note: string) => Promise<unknown>;
  canWriteWorks?: (
    request: FastifyRequest,
    ids: readonly string[],
    permission: 'work.create' | 'work.transfer' | 'schedule.dispatch',
  ) => Promise<boolean>;
  canRelease?: (request: FastifyRequest, releaseId: string) => Promise<boolean>;

  editWorkDetails?: (id: string, details: z.infer<typeof EditWorkDetails>, request: FastifyRequest) => Promise<unknown>;
  intervene?: (input: {
    orgId: string;
    workId: string;
    teamId: string | null;
    action: 'pause' | 'resume' | 'retry' | 'cancel';
    override?: StepExecutor;
    actorId: string;
    requestId: string;
  }) => Promise<unknown>;
  runLogs?: (orgId: string, workId: string, runId: string, teamId: string | null, memberId: string) => Promise<unknown>;
  workSummaries?: (
    request: FastifyRequest,
    items: readonly WorkRecord[],
  ) => Promise<
    ReadonlyMap<
      string,
      {
        executionCodes?: string[];
        executionIds?: string[];
        externalTicketKey?: string | null;
        externalTicketLabel?: string | null;
      }
    >
  >;
  workCreateOptions?: (request: FastifyRequest, teamId: string, repo: string) => Promise<WorkCreateOptions>;
  createManagedWork?: (
    input: Parameters<TeamOrchestrationService['createWorkFromWorkbench']>[0],
    request: FastifyRequest,
  ) => ReturnType<TeamOrchestrationService['createWorkFromWorkbench']>;
  relatedWorkIds?: (orgId: string, q: string, teams: readonly string[] | undefined) => Promise<readonly string[]>;
  workListScope?: (
    request: FastifyRequest,
  ) => Promise<{ visibleTeamIds: readonly string[] | undefined; activeWorks: number; scopeVersion: string }>;

  readonly prefix?: string;
  readonly teamOrchestrationService: TeamOrchestrationService;
  readonly scheduleRuleService: ScheduleRuleService;
  readonly proactiveWorkService?: ProactiveWorkService;
  readonly riskGradedMergeService?: RiskGradedMergeService;
}

function sendOrchestrationError(reply: FastifyReply, error: unknown): FastifyReply {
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

export function githubIssueUrl(sourceEventKey: string) {
  const match = /^github:issue:([\w.-]+\/[\w.-]+)#(\d+)$/.exec(sourceEventKey);
  return match ? 'https://github.com/' + match[1] + '/issues/' + match[2] : null;
}
export function registerOrchestrationRoutes(
  server: FastifyInstance,
  options: RegisterOrchestrationRoutesOptions,
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  const control = options.control;
  if (control)
    for (const action of ['takeover', 'handback'] as const)
      server.post(
        prefix + '/works/:id/' + action,
        {
          config: {
            fasrunAuth: {
              permission: 'work.intervene',
              risk: { readOnly: false, destructive: false, idempotent: false },
              summary: action === 'takeover' ? '人工接管执行' : '交还执行',
            },
          },
        },
        async (req, reply) => {
          const parsed = z
            .strictObject({ note: z.string().max(2000).optional(), reason: z.string().max(2000).optional() })
            .safeParse(req.body ?? {});
          if (!parsed.success) return reply.status(422).send({ status: 422 });
          try {
            return await control(
              req,
              (req.params as { id: string }).id,
              action,
              parsed.data.note ?? parsed.data.reason ?? '',
            );
          } catch (err) {
            return sendOrchestrationError(reply, err);
          }
        },
      );
  const loadOptions = options.workCreateOptions;
  if (loadOptions)
    server.get(
      prefix + '/work-create-options',
      {
        config: {
          fasrunAuth: {
            permission: 'work.create',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists authorized work creation choices for a team and repository',
          },
        },
      },
      async (request, reply) => {
        if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const { teamId, repo } = z
            .object({ teamId: z.string().trim().min(1).max(128), repo: z.string().trim().min(1).max(256) })
            .parse(request.query);
          if (options.teamScope?.(request) && options.teamScope(request) !== teamId)
            throw new FasrunError(ErrorCodes.FORBIDDEN, '团队范围不匹配');
          return reply.header('Cache-Control', 'private, no-store').send(await loadOptions(request, teamId, repo));
        } catch (e) {
          return sendOrchestrationError(reply, e);
        }
      },
    );
  if (options.editWorkDetails) {
    server.put(
      prefix + '/works/:id/details',
      {
        config: {
          fasrunAuth: {
            permission: 'work.intervene',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Edit the title and description of an existing work',
          },
        },
      },
      async (request, reply) => {
        if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401 });
        try {
          return reply.send(
            await options.editWorkDetails!(
              (request.params as { id: string }).id,
              EditWorkDetails.parse(request.body),
              request,
            ),
          );
        } catch (error) {
          return sendOrchestrationError(reply, error);
        }
      },
    );
  }
  if (options.intervene)
    for (const action of ['pause', 'resume', 'cancel', 'retry'] as const) {
      server.post(
        prefix + '/works/:id/' + action,
        {
          config: {
            fasrunAuth: {
              permission: 'work.intervene',
              risk: { readOnly: false, destructive: action === 'cancel', idempotent: false },
              summary: 'Work intervention ' + action,
            },
          },
        },
        async (request, reply) => {
          const actor = request.fasrunPrincipal;
          if (!actor) return reply.status(401).send({ status: 401 });
          try {
            return reply.send(
              await options.intervene!({
                ...(action === 'retry' && (request.body as { override?: unknown } | undefined)?.override !== undefined
                  ? { override: StepExecutorSchema.parse((request.body as { override: unknown }).override) }
                  : {}),
                orgId: actor.orgId,
                teamId: options.teamScope?.(request) ?? null,
                actorId: actor.memberId ?? actor.principalId,
                requestId: request.id,
                action,
                workId: (request.params as { id: string }).id,
              }),
            );
          } catch (error) {
            return sendOrchestrationError(reply, error);
          }
        },
      );
    }
  if (options.runLogs)
    server.get(
      prefix + '/works/:id/runs/:runId/logs',
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Redacted execution log fragments',
          },
        },
      },
      async (request, reply) => {
        const actor = request.fasrunPrincipal;
        if (!actor) return reply.status(401).send({ status: 401 });
        const { id, runId } = request.params as { id: string; runId: string };
        try {
          return reply
            .header('Cache-Control', 'private, no-store')
            .send(
              await options.runLogs!(
                actor.orgId,
                id,
                runId,
                options.teamScope?.(request) ?? null,
                actor.memberId ?? actor.principalId,
              ),
            );
        } catch (error) {
          return sendOrchestrationError(reply, error);
        }
      },
    );
  // --- Works & B6 Workbench Work Start ---
  server.get(
    `${prefix}/works`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'Lists organization works ordered by dispatch priority and recency',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const parsed = z
        .object({
          filterAst: z.string().optional(),
          sort: z.string().optional(),
          q: z.string().optional(),
          limit: z.coerce.number().int().min(1).max(200).default(200),
          cursor: z
            .string()
            .regex(/^[a-zA-Z0-9_-]{1,256}$/)
            .optional(),
        })
        .safeParse(request.query);
      if (!parsed.success) return reply.status(400).send({ status: 400, code: 'orchestration.invalid_page' });
      const query = parsed.data;
      let ast;
      try {
        ast = query.filterAst === undefined ? undefined : parseViewFilter(query.filterAst, 'works');
      } catch {
        return reply.status(422).send({ status: 422, code: 'orchestration.invalid_filter' });
      }
      let after = query.cursor ? decodeCursor(query.cursor) : undefined;
      if (query.cursor && !after) return reply.status(400).send({ status: 400, code: 'orchestration.invalid_cursor' });
      const sort = WORK_SORT_MODES.includes(query.sort as WorkSortMode) ? (query.sort as WorkSortMode) : undefined;
      const teamId = options.teamScope?.(request);
      const scope = await options.workListScope?.(request);
      const visibleTeamIds = scope?.visibleTeamIds;
      const q = query.q
        ?.trim()
        .toLowerCase()
        .replace(/^run-(?=\d)/, 'exe-');
      const memberId = principal.memberId ?? principal.principalId;
      const relatedWorkIds =
        q && !/^wrk-\d+$/.test(q)
          ? await options.relatedWorkIds?.(principal.orgId, q, teamId ? [teamId] : visibleTeamIds)
          : undefined;
      const batchSize = ast ? 200 : query.limit;
      const load = async () => {
        const works = await options.teamOrchestrationService.listWorks(principal.orgId, {
          sort,
          teamId,
          visibleTeamIds,
          limit: batchSize + 1,
          after,
          memberId,
          q,
          relatedWorkIds,
        });
        const page = (ast ? works.slice(0, batchSize) : works).filter(
          (w) =>
            (!teamId || w.teamId === teamId) &&
            (!visibleTeamIds || (w.teamId ? visibleTeamIds.includes(w.teamId) : w.triggerMemberId === memberId)),
        );
        const items = (ast ? page : page.slice(0, query.limit)).map((work) => ({
          ...work,
          externalUrl: githubIssueUrl(work.sourceEventKey),
        }));
        const summaries = items.length ? await options.workSummaries?.(request, items) : undefined;
        const matches = items
          .map((item) => ({ ...item, ...summaries?.get(item.id) }))
          .filter((w) => {
            if (
              ast &&
              !evaluateFilterAst(ast, { ...w, priority: w.dispatchPriority, hasAutopilot: !!w.autopilotSummary })
            )
              return false;
            if (!q) return true;
            if (/^(wrk|exe)-\d+(-\d+)?$/.test(q))
              return w.workKey.toLowerCase() === q || w.executionCodes?.includes(q.toUpperCase());
            return [
              w.title,
              w.externalTicketKey,
              w.externalTicketLabel,
              w.repo,
              w.id,
              w.workKey,
              ...(w.executionIds ?? []),
            ].some((s) => s?.toLowerCase().includes(q));
          });
        return { matches, items, works, hasMore: page.length > query.limit };
      };
      let batches = 1;
      let pageResult = await load();
      const matches = pageResult.matches;
      if (ast)
        while (matches.length <= query.limit && pageResult.works.length > batchSize && batches < 10) {
          batches++;
          const next = decodeCursor(encodeCursor(pageResult.works[batchSize - 1]!, sort));
          if (!next || JSON.stringify(after) === JSON.stringify(next)) break;
          after = next;
          pageResult = await load();
          matches.push(...pageResult.matches);
        }
      const truncated = !!ast && matches.length <= query.limit && pageResult.works.length > batchSize;
      const hasMore = ast ? matches.length > query.limit || truncated : pageResult.hasMore;
      if (ast) matches.splice(query.limit);
      const last = truncated ? pageResult.works[batchSize - 1] : (ast ? matches : pageResult.items).at(-1);
      return reply.status(200).send({
        items: matches,
        count: matches.length,
        activeWorks: scope?.activeWorks,
        scopeVersion: scope?.scopeVersion,
        hasMore,
        nextCursor: hasMore && last ? encodeCursor(last, sort) : null,
      });
    },
  );

  server.post(
    `${prefix}/works/:id/triage-confidence`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.create',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary:
            'Records structured clarification triage confidence (low confidence enters clarification loop without reducing gates)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = RecordTriageConfidenceInputSchema.parse(request.body);
        if (options.canWriteWorks && !(await options.canWriteWorks(request, [params.id], 'work.create')))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const result = await options.teamOrchestrationService.recordTriageConfidence({
          orgId: principal.orgId,
          workId: params.id,
          confidence: payload.confidence,
          reason: payload.reason,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/works`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.create',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Creates a new work from the B6 workbench form with immutable authorization record',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreateWorkbenchWorkInputSchema.parse(request.body);
        const rawIdemHeader = request.headers['idempotency-key'];
        const idempotencyKey =
          typeof rawIdemHeader === 'string'
            ? rawIdemHeader.trim() || undefined
            : Array.isArray(rawIdemHeader)
              ? rawIdemHeader[0]?.trim() || undefined
              : undefined;
        if (options.teamScope?.(request) && options.teamScope?.(request) !== payload.teamId)
          throw new FasrunError(ErrorCodes.FORBIDDEN, '团队范围不匹配');
        const created = await (options.createManagedWork ?? options.teamOrchestrationService.createWorkFromWorkbench)(
          {
            orgId: principal.orgId,
            payload,
            triggerMemberId: principal.memberId ?? principal.principalId,
            principalKind: principal.kind === 'service' ? 'service' : 'member',
            ...(principal.scopes ? { grantedScopes: principal.scopes } : {}),
            ...(idempotencyKey ? { idempotencyKey } : {}),
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          },
          request,
        );
        if (idempotencyKey) {
          void reply.header('Idempotency-Key', idempotencyKey);
        }
        if (created.deduplicated) {
          void reply.header('X-Idempotency-Replayed', 'true');
          return reply.status(200).send(created);
        }
        return reply.status(201).send(created);
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  // --- Offboarding Work Transfer / Cancel ---
  server.post(
    `${prefix}/works/:id/transfer`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.transfer',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Transfers a paused work to a new trigger member with fresh authorization record or cancels it',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = TransferWorkInputSchema.parse(request.body ?? {});
        if (options.canWriteWorks && !(await options.canWriteWorks(request, [params.id], 'work.transfer')))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const result = await options.teamOrchestrationService.transferWork({
          orgId: principal.orgId,
          workId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  // --- Scheduled Task Rules (DBOS + Service Account + Team API) ---
  server.delete(
    prefix + '/schedules/:id',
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
        const rule = await options.scheduleRuleService.getRule(principal.orgId, id);
        if (!rule) return reply.code(404).send();
        if (scope.forbidden || !scope.includes(rule) || !(await scope.write('automation.manage', rule.teamId)))
          return reply.code(403).send();
        await options.scheduleRuleService.deleteRule({
          orgId: principal.orgId,
          ruleId: id,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? request.id),
        });
        return reply.send({ ok: true });
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );
  server.get(
    `${prefix}/schedules`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists scheduled task rules for the organization or a team',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const scope = await managementScope(request, options);
      if (scope.forbidden) return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
      const items = (
        await options.scheduleRuleService.listRules(
          principal.orgId,
          scope.teamId ? { teamId: scope.teamId } : undefined,
        )
      ).filter(scope.includes);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/schedules`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Creates a pre-authorized scheduled task rule bound to a service account',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreateScheduleRuleInputSchema.parse(request.body);
        const scope = await managementScope(request, options);
        if (scope.forbidden) return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        if (!scope.includes(payload) || !(await scope.write('automation.manage', payload.teamId)))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const rule = await options.scheduleRuleService.createRule({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ rule });
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  server.put(
    `${prefix}/schedules/:id`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Updates or toggles a scheduled task rule',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = UpdateScheduleRuleInputSchema.parse(request.body ?? {});
        const scope = await managementScope(request, options);
        if (scope.forbidden) return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const current = await options.scheduleRuleService.getRule(principal.orgId, params.id);
        if (!current || !scope.includes(current) || !(await scope.write('automation.manage', current.teamId)))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const rule = await options.scheduleRuleService.updateRule({
          orgId: principal.orgId,
          ruleId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ rule });
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/schedules/:id/trigger`,
    {
      config: {
        fasrunAuth: {
          permission: 'automation.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Triggers a scheduled task rule respecting pending-decision limits and skip-if-active guards',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const scope = await managementScope(request, options);
        if (scope.forbidden) return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const current = await options.scheduleRuleService.getRule(principal.orgId, params.id);
        if (!current || !scope.includes(current) || !(await scope.write('automation.manage', current.teamId)))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const outcome = await options.scheduleRuleService.triggerScheduledRule({
          orgId: principal.orgId,
          ruleId: params.id,
          triggeredBy: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(outcome);
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  // --- C1 Dispatch Queue Reorder & Budget Release ---
  server.post(
    `${prefix}/dispatch/reorder`,
    {
      config: {
        fasrunAuth: {
          permission: 'schedule.dispatch',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Reorders queued work dispatch priorities in C1 dispatch console',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = DispatchReorderInputSchema.parse(request.body);
        if (
          options.canWriteWorks &&
          !(await options.canWriteWorks(request, payload.orderedWorkIds, 'schedule.dispatch'))
        )
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const result = await options.teamOrchestrationService.reorderDispatchQueue({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/dispatch/budget-release`,
    {
      config: {
        fasrunAuth: {
          permission: 'budget.release',
          risk: { readOnly: false, destructive: false, idempotent: true },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'Approves or rejects an over-budget execution release in C1 dispatch console',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = DispatchBudgetReleaseInputSchema.parse(request.body);
        if (options.canRelease && !(await options.canRelease(request, payload.releaseId)))
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const result = await options.teamOrchestrationService.releaseBudgetBlockedExecution({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendOrchestrationError(reply, error);
      }
    },
  );

  if (options.proactiveWorkService) {
    registerProactiveWorkRoutes(server, { ...options, prefix, proactiveWorkService: options.proactiveWorkService });
  }
  if (options.riskGradedMergeService) {
    registerRiskMergeRoutes(server, { ...options, prefix, riskGradedMergeService: options.riskGradedMergeService });
  }
}
