import { registerLifecycle, type LifecyclePort } from './lifecycle.js';
// Permission-annotated HTTP routes for B8 current-spec catalog and three-source drift detection (SF-8 T006, D-6, R-spec-009).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  changeDirectorySchema,
  repoChanges,
  CreateDriftFixWorkInputSchema,
  CreateFixRequestSchema,
  ScanRepoRequestSchema,
  DRIFT_SOURCE_KINDS,
  DRIFT_STATUSES,
  IndexArchivedDesignInputSchema,
  RunDriftScanInputSchema,
  type DriftSourceKind,
  type DriftStatus,
  type MainlineCheck,
  type TestTraceEntry,
} from '@fasrun/plugin-spec-common';
import type { ArchivedDesignIndexService, SpecDriftDetectionService } from '@fasrun/plugin-spec-node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { createCatalogReader, CatalogScope } from '../infrastructure/catalog-reader.js';
import { z, ZodError } from 'zod';

export type ResolveRepoSpecSnapshotFn = (
  orgId: string,
  repo: string,
  scanActor?: string,
) => Promise<{
  readonly branch?: string;
  readonly revision?: string;
  readonly specFiles: Readonly<Record<string, string>>;
  readonly testFileSources?: Readonly<Record<string, string>>;
  readonly testTraces?: readonly TestTraceEntry[];
  preConfirmCapabilities?: string[];
  mainline?: MainlineCheck;
}>;

export interface RegisterSpecRoutesOptions {
  fixWorkKeys?: (orgId: string, ids: string[]) => Promise<Map<string, { workKey: string; teamId?: string | null }>>;
  readonly lifecycle?: LifecyclePort;
  archiveChange?: (input: {
    orgId: string;
    actorId: string;
    requestId: string;
    repo: string;
    teamId: string;
    changeDir: string;
  }) => Promise<{ archivePath: string; prNumber: number; prUrl: string; indexed: boolean }>;
  readonly teamScope?: (request: FastifyRequest) => string | null | undefined;
  readonly reader?: ReturnType<typeof createCatalogReader>;
  readonly resolveTeams?: (orgId: string, memberId: string, team?: string | null) => Promise<string[] | undefined>;
  readonly binding?: (scope: CatalogScope, repo: string) => Promise<{ teamId: string | null } | undefined>;
  readonly visibleRepos?: (scope: CatalogScope) => Promise<Set<string>>;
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

  async function scope(request: FastifyRequest) {
    const p = request.fasrunPrincipal!;
    return {
      orgId: p.orgId,
      teams: await options.resolveTeams?.(p.orgId, p.memberId ?? p.principalId, options.teamScope?.(request)),
    };
  }
  const missing = (reply: FastifyReply) => reply.status(404).send({ code: 'spec.repo_not_found', status: 404 });
  for (const path of ['repos/summary', 'search']) {
    server.get(
      prefix + '/' + path,
      {
        config: {
          fasrunAuth: {
            permission: 'work.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary:
              path === 'search' ? 'Search visible current requirements' : 'Summarize visible repository catalogs',
          },
        },
      },
      async (request, reply) => {
        if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401 });
        if (!options.reader) return reply.status(501).send({ status: 501 });
        try {
          const access = await scope(request);
          if (path === 'repos/summary') return await options.reader.summary(access);
          const query = z
            .object({
              q: z.string().trim().min(1).max(256),
              repo: z.string().trim().min(1).max(256).optional(),
              limit: z.coerce.number().int().min(1).max(100).default(20),
              offset: z.coerce.number().int().min(0).max(2147483647).default(0),
            })
            .parse(request.query);
          return await options.reader.search({ ...access, ...query });
        } catch (error) {
          return sendSpecError(reply, error);
        }
      },
    );
  }

  const archive = options.archiveChange;
  if (archive)
    server.post(
      prefix + '/changes/archive',
      {
        config: {
          fasrunAuth: {
            permission: 'work.create',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: 'Open an archive PR for a completed mainline change',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401 });
        try {
          const { repo, changeDir } = z
            .object({ repo: z.string().trim().min(1).max(200), changeDir: changeDirectorySchema })
            .strict()
            .parse(request.body);
          const access = await scope(request);
          const binding = await options.binding?.(access, repo);
          if (!binding?.teamId) return missing(reply);
          return await archive({
            orgId: access.orgId,
            teamId: binding.teamId,
            actorId: principal.memberId ?? principal.principalId,
            requestId: newId('req'),
            repo,
            changeDir,
          });
        } catch (error) {
          return sendSpecError(reply, error);
        }
      },
    );

  async function lookup(request: FastifyRequest, repo: string) {
    const access = await scope(request);
    const binding = await options.binding?.(access, repo);
    if (options.binding && !binding) return undefined;
    const snapshot = options.resolveRepoSpecSnapshot
      ? await options.resolveRepoSpecSnapshot(access.orgId, repo)
      : { specFiles: {} };
    const catalog = await options.driftService.getSpecCatalog({
      orgId: access.orgId,
      repo,
      specFiles: snapshot.specFiles,
      ...(snapshot.testFileSources ? { testFileSources: snapshot.testFileSources } : {}),
      ...(snapshot.testTraces ? { testTraces: snapshot.testTraces } : {}),
    });
    return {
      catalog: {
        ...catalog,
        ...(snapshot.preConfirmCapabilities ? { preConfirmCapabilities: snapshot.preConfirmCapabilities } : {}),
        ...(snapshot.branch ? { branch: snapshot.branch } : {}),
        ...(snapshot.mainline && snapshot.mainline.revision === snapshot.revision
          ? { mainline: snapshot.mainline }
          : {}),
      },
      teamId: binding?.teamId ?? null,
      revision: snapshot.revision ?? '',
      repoChanges: repoChanges(snapshot.specFiles),
    };
  }
  if (options.lifecycle) registerLifecycle(server, prefix, options.lifecycle, lookup, sendSpecError);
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
        const current = await lookup(request, repo);
        if (!current) return missing(reply);
        const { catalog, teamId, revision } = current;
        return reply.status(200).send(
          options.lifecycle && revision
            ? {
                ...catalog,
                lifecycle: {
                  ...(await options.lifecycle.read(principal.orgId, repo, teamId, revision)),
                  repoChanges: current.repoChanges,
                },
              }
            : catalog,
        );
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
      const access = await scope(request);
      if (query.repo && options.binding && !(await options.binding(access, query.repo))) return missing(reply);
      const visible = !query.repo && access.teams ? await options.visibleRepos?.(access) : undefined;
      const rows = await options.driftService.listDrifts(principal.orgId, {
        ...(query.repo ? { repo: query.repo } : {}),
        ...(query.capability ? { capability: query.capability } : {}),
        ...(sourceKind ? { sourceKind } : {}),
        ...(status ? { status } : {}),
      });
      const scoped = visible ? rows.filter((r) => visible.has(r.repo)) : rows;
      const keys = await options.fixWorkKeys?.(
        principal.orgId,
        scoped.flatMap((r) => (r.linkedWorkId ? [r.linkedWorkId] : [])),
      );
      const items = scoped.map((r) => {
        const w = r.linkedWorkId ? keys?.get(r.linkedWorkId) : undefined;
        return {
          ...r,
          fixWorkKey:
            w && (!access.teams || (w.teamId && Array.from(access.teams).includes(w.teamId))) ? w.workKey : null,
        };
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
        const { includePeriodicAudit, ...body } = ScanRepoRequestSchema.parse(request.body);
        if (options.binding && !(await options.binding(await scope(request), body.repo))) return missing(reply);
        const snapshot =
          body.specFiles === undefined
            ? await options.resolveRepoSpecSnapshot?.(
                principal.orgId,
                body.repo,
                principal.memberId ?? principal.principalId,
              )
            : undefined;
        if (!body.specFiles && (!snapshot || (!snapshot.testFileSources && !snapshot.testTraces))) {
          throw new FasrunError(ErrorCodes.CONFLICT, '尚未采集完整测试追溯，请重新同步仓库后再核对', {
            problemCode: 'spec.trace_unavailable',
          });
        }
        const payload = RunDriftScanInputSchema.parse({
          ...(snapshot
            ? {
                repo: body.repo,
                specFiles: snapshot.specFiles,
                testTraces: snapshot.testTraces,
                testFileSources: snapshot.testFileSources,
              }
            : body),
          runPeriodicAudit: includePeriodicAudit ?? body.runPeriodicAudit,
        });
        const result = await options.driftService.scanDrifts({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({
          ...result,
          findingCount: result.findings.length,
          traceVerified: !!(payload.testFileSources || payload.testTraces),
        });
      } catch (error) {
        return sendSpecError(reply, error);
      }
    },
  );

  for (const action of ['dismiss', 'reopen'] as const) {
    server.post(
      prefix + '/drifts/:id/' + action,
      {
        config: {
          fasrunAuth: {
            permission: 'work.create',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: action === 'dismiss' ? '忽略规格漂移' : '重新激活规格漂移',
          },
        },
      },
      async (request, reply) => {
        const p = request.fasrunPrincipal;
        if (!p) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const { id } = request.params as { id: string };
          const access = await scope(request);
          const finding = await options.driftService.getDrift(p.orgId, id);
          if (!finding) return missing(reply);
          const binding = await options.binding?.(access, finding.repo);
          if (
            (options.binding && !binding) ||
            (access.teams && (!binding?.teamId || !access.teams.includes(binding.teamId)))
          )
            return missing(reply);
          const dismissal =
            action === 'dismiss'
              ? z
                  .object({ category: z.string().trim().min(1).max(100), reason: z.string().trim().min(10).max(2000) })
                  .strict()
                  .parse(request.body)
              : undefined;
          return reply.send(
            await options.driftService.changeDismissal({
              orgId: p.orgId,
              actorId: p.memberId ?? p.principalId,
              teamId: binding?.teamId ?? null,
              requestId: String(request.headers['x-request-id'] ?? newId('req')),
              driftId: id,
              ...(dismissal ? { dismissal } : {}),
            }),
          );
        } catch (error) {
          return sendSpecError(reply, error);
        }
      },
    );
  }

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
        const body = CreateFixRequestSchema.parse(request.body ?? {});
        const finding = await options.driftService.getDrift(principal.orgId, params.id);
        if (!finding) return missing(reply);
        const access = await scope(request);
        const binding = await options.binding?.(access, finding.repo);
        if (options.binding && !binding) return missing(reply);
        const teamId = body.teamId ?? binding?.teamId;
        if (
          teamId &&
          ((binding?.teamId && teamId !== binding.teamId) || (access.teams && !access.teams.includes(teamId)))
        )
          throw new FasrunError(ErrorCodes.FORBIDDEN, '团队范围不匹配');
        const payload = CreateDriftFixWorkInputSchema.parse({
          ...body,
          teamId,
          projectId: body.projectId ?? finding.repo,
        });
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
        const access = await scope(request);
        if (q.repo && options.binding && !(await options.binding(access, q.repo))) return missing(reply);
        const visible = !q.repo && access.teams ? await options.visibleRepos?.(access) : undefined;
        const parsedLimit = q.limit ? Number(q.limit) : undefined;
        const limit = parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined;
        const records = q.capability?.trim()
          ? await designIdxSvc.queryByCapability(principal.orgId, q.capability.trim(), {
              ...(q.repo ? { repo: q.repo } : {}),
              ...(limit !== undefined ? { limit } : {}),
            })
          : await designIdxSvc.listArchivedDesigns(principal.orgId, {
              ...(q.repo ? { repo: q.repo } : {}),
              ...(limit !== undefined ? { limit } : {}),
            });
        const items = visible ? records.filter((item) => visible.has(item.repo)) : records;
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
          if (options.binding && !(await options.binding(await scope(request), payload.repo))) return missing(reply);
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
