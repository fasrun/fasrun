// Permission-annotated HTTP routes for B8 current-spec catalog and three-source drift detection (SF-8 T006, D-6, R-spec-009).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  CreateDriftFixWorkInputSchema,
  DRIFT_SOURCE_KINDS,
  DRIFT_STATUSES,
  IndexArchivedDesignInputSchema,
  RunDriftScanInputSchema,
  type DriftSourceKind,
  type DriftStatus,
  type TestTraceEntry,
} from '@fasrun/plugin-spec-common';
import type { ArchivedDesignIndexService, SpecDriftDetectionService } from '@fasrun/plugin-spec-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';

export type ResolveRepoSpecSnapshotFn = (
  orgId: string,
  repo: string,
) => Promise<{
  readonly specFiles: Readonly<Record<string, string>>;
  readonly testFileSources?: Readonly<Record<string, string>>;
  readonly testTraces?: readonly TestTraceEntry[];
}>;

export interface RegisterSpecRoutesOptions {
  readonly prefix?: string;
  readonly driftService: SpecDriftDetectionService;
  readonly archivedDesignIndexService?: ArchivedDesignIndexService | undefined;
  readonly resolveRepoSpecSnapshot?: ResolveRepoSpecSnapshotFn;
}

function sendSpecError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/spec.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'spec.validation_failed',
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

export function registerSpecRoutes(server: FastifyInstance, options: RegisterSpecRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  for (const path of ['catalog', 'current'])
    server.get(
      prefix + '/' + path,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Returns B8 current-spec capability tree, scenario details, and test traceability status',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const query = request.query as { repo?: string };
        const repo = query.repo?.trim() || 'default';
        const snapshot = options.resolveRepoSpecSnapshot
          ? await options.resolveRepoSpecSnapshot(principal.orgId, repo)
          : { specFiles: {} };
        const catalog = await options.driftService.getSpecCatalog({
          orgId: principal.orgId,
          repo,
          specFiles: snapshot.specFiles,
          ...(snapshot.testFileSources ? { testFileSources: snapshot.testFileSources } : {}),
          ...(snapshot.testTraces ? { testTraces: snapshot.testTraces } : {}),
        });
        return reply.status(200).send(catalog);
      },
    );

  server.get(
    `${prefix}/drifts`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists detected spec drift findings filtered by repo, capability, sourceKind, or status',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { repo?: string; capability?: string; sourceKind?: string; status?: string };
      const sourceKind = DRIFT_SOURCE_KINDS.includes(query.sourceKind as DriftSourceKind)
        ? (query.sourceKind as DriftSourceKind)
        : undefined;
      const status = DRIFT_STATUSES.includes(query.status as DriftStatus) ? (query.status as DriftStatus) : undefined;
      const items = await options.driftService.listDrifts(principal.orgId, {
        ...(query.repo ? { repo: query.repo } : {}),
        ...(query.capability ? { capability: query.capability } : {}),
        ...(sourceKind ? { sourceKind } : {}),
        ...(status ? { status } : {}),
      });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/drifts/scan`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.create',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Runs three-source spec drift detection (missing test trace, untracked change, periodic audit)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = RunDriftScanInputSchema.parse(request.body);
        const result = await options.driftService.scanDrifts({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendSpecError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/drifts/:id/create-work`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.create',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Creates a confirmed fix work from a detected spec drift finding',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = CreateDriftFixWorkInputSchema.parse(request.body ?? {});
        const result = await options.driftService.createFixWorkFromDrift({
          orgId: principal.orgId,
          driftId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send(result);
      } catch (error) {
        return sendSpecError(reply, error);
      }
    },
  );

  if (options.archivedDesignIndexService) {
    const designIdxSvc = options.archivedDesignIndexService;

    server.get(
      `${prefix}/archived-designs`,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary:
              'Queries archived historical design.md entries by capability domain as trusted read-only references',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        const q = request.query as { capability?: string; repo?: string; limit?: string };
        const parsedLimit = q.limit ? Number(q.limit) : undefined;
        const limit = parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined;
        const items = q.capability?.trim()
          ? await designIdxSvc.queryByCapability(principal.orgId, q.capability.trim(), {
              ...(q.repo ? { repo: q.repo } : {}),
              ...(limit !== undefined ? { limit } : {}),
            })
          : await designIdxSvc.listArchivedDesigns(principal.orgId, {
              ...(q.repo ? { repo: q.repo } : {}),
              ...(limit !== undefined ? { limit } : {}),
            });
        return reply.status(200).send({ items, count: items.length });
      },
    );

    server.post(
      `${prefix}/archived-designs`,
      {
        config: {
          fasrunAuth: {
            permission: 'spec.write',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Indexes an archived design.md document by capability domain for historical planning reference',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = IndexArchivedDesignInputSchema.parse(request.body);
          const entry = await designIdxSvc.indexArchivedDesign({
            orgId: principal.orgId,
            payload,
            actorId: principal.memberId ?? principal.principalId,
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
          });
          return reply.status(201).send({ entry });
        } catch (error) {
          return sendSpecError(reply, error);
        }
      },
    );
  }
}
