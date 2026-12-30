// Permission-annotated HTTP routes for M5 knowledge: code map, external context sources, legacy onboarding, retrospectives, and change proposals (SF-9 T006, D-6, R-knowledge-002, R-knowledge-003).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  CHANGE_PROPOSAL_STATUSES,
  CONTEXT_SOURCE_KINDS,
  CreateRetrospectiveInputSchema,
  MarkEvalCandidateInputSchema,
  QueryExternalContextInputSchema,
  RegisterContextSourceInputSchema,
  ReviewChangeProposalInputSchema,
  RunLegacyOnboardingInputSchema,
  RunWeeklyRetrospectiveInputSchema,
  UpdateCodeMapInputSchema,
  type ContextSourceKind,
  type KnowledgeChangeProposalStatus,
  type KnowledgeChangeProposalRecord,
} from '@fasrun/plugin-knowledge-common';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';
import type { CodeMapService } from './code-map-engine.js';
import type { ExternalContextSourceService } from './context-source-service.js';
import type { OnboardingAndRetrospectiveService } from './onboarding-retrospective-service.js';

export interface RegisterM5KnowledgeRoutesOptions {
  canEdit?(request: FastifyRequest): Promise<boolean>;
  visibleWorkIds?(request: FastifyRequest, ids: readonly string[], repo?: string): Promise<ReadonlySet<string>>;
  trunk?: (
    request: FastifyRequest,
    input: { repo: string; gateTimeoutHours?: number | undefined },
    onboard: boolean,
  ) => Promise<object>;
  redact?: (text: string) => string;
  checkRepo?: (request: FastifyRequest, repo: string, write: boolean) => Promise<string | undefined>;
  filterProposals?: (
    request: FastifyRequest,
    items: readonly KnowledgeChangeProposalRecord[],
  ) => Promise<readonly KnowledgeChangeProposalRecord[]>;
  reviewProposal?: (
    request: FastifyRequest,
    action: 'approveChangeProposal' | 'rejectChangeProposal',
    input: Parameters<OnboardingAndRetrospectiveService['approveChangeProposal']>[0],
  ) => Promise<KnowledgeChangeProposalRecord>;
  readonly prefix?: string | undefined;
  readonly codeMapService?: CodeMapService | undefined;
  readonly contextSourceService?: ExternalContextSourceService | undefined;
  readonly onboardingRetrospectiveService?: OnboardingAndRetrospectiveService | undefined;
}

function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/knowledge.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'knowledge.validation_failed',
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

export function registerM5KnowledgeRoutes(server: FastifyInstance, options: RegisterM5KnowledgeRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  if (options.codeMapService) {
    const codeMapSvc = options.codeMapService;

    server.post(
      `${prefix}/code-map/update`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Deterministically builds or incrementally updates a repository trunk code map without LLM',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          if (options.trunk && !Object.hasOwn(request.body ?? {}, 'files'))
            return reply.send(
              await options.trunk(
                request,
                z
                  .object({ repo: z.string().trim().min(1) })
                  .strict()
                  .parse(request.body),
                false,
              ),
            );
          const payload = UpdateCodeMapInputSchema.parse(request.body);
          await options.checkRepo?.(request, payload.repo, true);
          const codeMap = await codeMapSvc.updateCodeMap({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ codeMap });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.get(
      `${prefix}/code-map`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Queries the latest trunk code map by repository, module path, symbol name, or spec reference',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const q = request.query as {
            repo?: string;
            branch?: string;
            modulePath?: string;
            symbolName?: string;
            specRef?: string;
          };
          const branch = await options.checkRepo?.(request, z.string().trim().min(1).parse(q.repo), false);
          const result = await codeMapSvc.queryCodeMap(principal.orgId, {
            repo: q.repo?.trim() ?? '',
            ...(branch || q.branch ? { branch: branch ?? q.branch! } : {}),
            ...(q.modulePath ? { modulePath: q.modulePath } : {}),
            ...(q.symbolName ? { symbolName: q.symbolName } : {}),
            ...(q.specRef ? { specRef: q.specRef } : {}),
          });
          const redact = options.redact;
          // Imports may contain URLs or inline credentials. The portal needs identifiers, not source.
          if (redact)
            return reply.send({
              ...result,
              buildCommands: result.buildCommands.map(redact),
              testCommands: result.testCommands.map(redact),
              modules: result.modules.map((m) => ({
                ...m,
                imports: m.imports.map(redact),
                exportedSymbols: m.exportedSymbols.map((s) => ({ ...s, signature: redact(s.signature) })),
              })),
            });
          return reply.status(200).send(result);
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );
  }

  if (options.contextSourceService) {
    const ctxSvc = options.contextSourceService;

    server.get(
      `${prefix}/context-sources`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists registered read-only external context sources (service catalog & diagnostic sources)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const q = request.query as { sourceKind?: string };
        const kind = CONTEXT_SOURCE_KINDS.includes(q.sourceKind as ContextSourceKind)
          ? (q.sourceKind as ContextSourceKind)
          : undefined;
        const items = await ctxSvc.listSources(principal.orgId, kind);
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/context-sources`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: 'Registers a read-only external service catalog or online diagnostic context source',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          if (options.canEdit && !(await options.canEdit(request)))
            return reply.code(403).send({ code: 'identity.forbidden' });
          const payload = RegisterContextSourceInputSchema.parse(request.body);
          const source = await ctxSvc.registerSource({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(201).send({ source });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.post(
      `${prefix}/context-sources/query`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary:
              'Queries an external context or diagnostic source in strict read-only mode with content exclusion and audit',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = QueryExternalContextInputSchema.parse(request.body);
          const result = await ctxSvc.queryContext({
            orgId: principal.orgId,
            payload,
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

  if (options.onboardingRetrospectiveService) {
    const svc = options.onboardingRetrospectiveService;
    const review: NonNullable<RegisterM5KnowledgeRoutesOptions['reviewProposal']> =
      options.reviewProposal ?? ((_, action, input) => svc[action](input));

    server.post(
      `${prefix}/onboarding/draft`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary:
              'Runs legacy repository onboarding to draft Fasfile/fasrun.yaml PR and per-capability current spec PRs',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          if (options.trunk && !Object.hasOwn(request.body ?? {}, 'files'))
            return reply.send(
              await options.trunk(
                request,
                z
                  .object({
                    repo: z.string().trim().min(1),
                    gateTimeoutHours: z.number().int().min(12).max(168).optional(),
                  })
                  .strict()
                  .parse(request.body),
                true,
              ),
            );
          const payload = RunLegacyOnboardingInputSchema.parse(request.body);
          await options.checkRepo?.(request, payload.repo, true);
          const onboarding = await svc.runLegacyOnboarding({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ onboarding });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.get(
      `${prefix}/retrospectives`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists work archive retrospective summaries with optional eval-candidate filter',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const q = request.query as { evalCandidateOnly?: string };
        const rows = await svc.listRetrospectives(principal.orgId, {
          ...(q.evalCandidateOnly === 'true' ? { evalCandidateOnly: true } : {}),
        });
        const visible = await options.visibleWorkIds?.(
          request,
          rows.map((r) => r.workId),
        );
        const items = visible ? rows.filter((r) => visible.has(r.workId)) : rows;
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/retrospectives`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Creates a work archive retrospective summary and optional untrusted knowledge change proposals',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = CreateRetrospectiveInputSchema.parse(request.body);
          if (
            options.visibleWorkIds &&
            !(await options.visibleWorkIds(request, [payload.workId], payload.repo)).has(payload.workId)
          )
            return reply.code(403).send({ code: 'identity.forbidden' });
          const result = await svc.createArchiveRetrospective({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(201).send(result);
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.post(
      `${prefix}/retrospectives/:id/eval-candidate`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Marks or unmarks a retrospective work for export to the evaluation benchmark dataset',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const params = request.params as { id: string };
          const payload = MarkEvalCandidateInputSchema.parse(request.body);
          if (options.visibleWorkIds) {
            const row = (await svc.listRetrospectives(principal.orgId, {})).find((r) => r.id === params.id);
            if (!row || !(await options.visibleWorkIds(request, [row.workId], row.repo)).has(row.workId))
              return reply.code(403).send({ code: 'identity.forbidden' });
          }
          const retrospective = await svc.markEvalCandidate({
            orgId: principal.orgId,
            retrospectiveId: params.id,
            evalCandidate: payload.evalCandidate,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ retrospective });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.post(
      `${prefix}/retrospectives/weekly-report`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Runs the weekly retrospective aggregation report without modifying code or opening code PRs',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = RunWeeklyRetrospectiveInputSchema.parse(request.body ?? {});
          const report = await svc.runWeeklyRetrospective({
            visibleWorkIds: options.visibleWorkIds ? (ids) => options.visibleWorkIds!(request, ids) : undefined,
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ report });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.get(
      `${prefix}/change-proposals`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Lists knowledge change proposals filtered by optional status',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const q = request.query as { status?: string };
        const status =
          q.status === 'pending'
            ? 'proposed'
            : CHANGE_PROPOSAL_STATUSES.includes(q.status as KnowledgeChangeProposalStatus)
              ? (q.status as KnowledgeChangeProposalStatus)
              : undefined;
        const rows = await svc.listChangeProposals(principal.orgId, status);
        const items = options.filterProposals ? await options.filterProposals(request, rows) : rows;
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/change-proposals/:id/approve`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary:
              'Approves a pending knowledge change proposal (creates new process template version or pending Fasfile PR draft)',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const params = request.params as { id: string };
          const payload = ReviewChangeProposalInputSchema.parse(request.body ?? {});
          const proposal = await review(request, 'approveChangeProposal', {
            orgId: principal.orgId,
            proposalId: params.id,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ proposal });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );

    server.post(
      `${prefix}/change-proposals/:id/reject`,
      {
        config: {
          fasrunAuth: {
            permission: 'knowledge.edit',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Rejects a pending knowledge change proposal without applying any change',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const params = request.params as { id: string };
          const payload = ReviewChangeProposalInputSchema.parse(request.body ?? {});
          const proposal = await review(request, 'rejectChangeProposal', {
            orgId: principal.orgId,
            proposalId: params.id,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(200).send({ proposal });
        } catch (error) {
          return sendError(reply, error);
        }
      },
    );
  }
}
