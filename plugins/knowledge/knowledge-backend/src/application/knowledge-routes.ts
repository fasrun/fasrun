// Permission-annotated HTTP routes for B9 knowledge/processes/templates/read-only Fasfile and B10 repo project settings (SF-8 T006, D-6, R-knowledge-001).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  CreateProcessTemplateInputSchema,
  CreateSpecTemplateInputSchema,
  SPEC_TEMPLATE_LAYERS,
  UpsertOrgGuidelineInputSchema,
  UpsertRepoSettingInputSchema,
  type SpecTemplateLayer,
} from '@fasrun/plugin-knowledge-common';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z, ZodError } from 'zod';
import type { KnowledgeGovernanceService } from './knowledge-service.js';

const repositoryInput = UpsertRepoSettingInputSchema.partial().extend({
  repo: z.string().trim().min(1),
  integrationId: z.string().optional(),
  provider: z.enum(['github', 'gitlab', 'gitee', 'custom']).optional(),
});
export interface RegisterKnowledgeRoutesOptions {
  unbind?: (input: Omit<Parameters<KnowledgeGovernanceService['unbindRepo']>[0], 'hasActiveWorks'>) => Promise<void>;
  redact?: (text: string) => string;
  canEdit?: (request: FastifyRequest, teamId?: string | null) => Promise<boolean>;
  visibleTeams?: (request: FastifyRequest) => Promise<readonly string[] | undefined>;
  syncRepository?: (
    orgId: string,
    actorId: string,
    requestId: string,
    input: z.infer<typeof repositoryInput>,
    connect: boolean,
    team?: string | null,
    visibleTeams?: readonly string[],
  ) => Promise<unknown>;
  processUsage?: (
    orgId: string,
    teamId: string | null | undefined,
    items: Awaited<ReturnType<KnowledgeGovernanceService['listProcessTemplates']>>,
  ) => Promise<readonly object[]>;
  repoOptions?: (orgId: string, repos: ReadonlySet<string>) => Promise<object>;
  teamScope?: (request: FastifyRequest) => string | null | undefined;
  readonly prefix?: string;
  readonly knowledgeService: KnowledgeGovernanceService;
}

function sendKnowledgeError(reply: FastifyReply, error: unknown): FastifyReply {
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

export function registerKnowledgeRoutes(server: FastifyInstance, options: RegisterKnowledgeRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  // --- Process Templates ---
  server.get(
    `${prefix}/processes`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists versioned organization workflow process templates (including 2.17 defaults)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const templates = await options.knowledgeService.listProcessTemplates(principal.orgId);
      const items =
        options.processUsage && (request.query as { usage?: string }).usage === '30d'
          ? await options.processUsage(principal.orgId, options.teamScope?.(request), templates)
          : templates;
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/processes`,
    {
      config: {
        fasrunAuth: {
          permission: 'knowledge.edit',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Creates a new version of an organization workflow process template',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        if (options.canEdit && !(await options.canEdit(request)))
          return reply.status(403).send({ code: 'knowledge.organization_forbidden' });
        const payload = CreateProcessTemplateInputSchema.parse(request.body);
        const template = await options.knowledgeService.createProcessTemplate({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ template });
      } catch (error) {
        return sendKnowledgeError(reply, error);
      }
    },
  );

  // --- Additive-Only Spec Templates ---
  server.get(
    `${prefix}/spec-templates`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists versioned organization spec templates by optional layer',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { layer?: string };
      const layer = SPEC_TEMPLATE_LAYERS.includes(query.layer as SpecTemplateLayer)
        ? (query.layer as SpecTemplateLayer)
        : undefined;
      const items = await options.knowledgeService.listSpecTemplates(principal.orgId, layer);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/spec-templates`,
    {
      config: {
        fasrunAuth: {
          permission: 'knowledge.edit',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Creates a new additive-only spec template version; rejects removal of required sections',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        if (options.canEdit && !(await options.canEdit(request)))
          return reply.status(403).send({ code: 'knowledge.organization_forbidden' });
        const payload = CreateSpecTemplateInputSchema.parse(request.body);
        const template = await options.knowledgeService.createSpecTemplate({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ template });
      } catch (error) {
        return sendKnowledgeError(reply, error);
      }
    },
  );

  // --- Organization Guidelines ---
  server.get(
    `${prefix}/guidelines`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists organization and team engineering guidelines',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { category?: string; teamId?: string };
      const scope = options.teamScope?.(request);
      const teams = await options.visibleTeams?.(request);
      if (query.teamId && ((scope && scope !== query.teamId) || (teams && !teams.includes(query.teamId))))
        return reply.status(403).send({ code: 'knowledge.team_forbidden' });
      const target = scope ?? query.teamId;
      const rows = await options.knowledgeService.listGuidelines(principal.orgId, {
        ...(query.category ? { category: query.category } : {}),
      });
      const items = rows.filter(
        (row) => !row.teamId || ((!target || row.teamId === target) && (!teams || teams.includes(row.teamId))),
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/guidelines`,
    {
      config: {
        fasrunAuth: {
          permission: 'knowledge.edit',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Creates or updates an organization engineering guideline',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpsertOrgGuidelineInputSchema.parse(request.body);
        const scope = options.teamScope?.(request);
        const teams = await options.visibleTeams?.(request);
        if (
          (payload.teamId && ((scope && scope !== payload.teamId) || (teams && !teams.includes(payload.teamId)))) ||
          (options.canEdit ? !(await options.canEdit(request, payload.teamId)) : scope && !payload.teamId)
        )
          return reply.status(403).send({ code: 'knowledge.team_forbidden' });
        const guideline = await options.knowledgeService.upsertGuideline({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ guideline });
      } catch (error) {
        return sendKnowledgeError(reply, error);
      }
    },
  );

  // --- Main-Branch Read-Only Fasfile Cache (Strictly Read-Only: NO Portal Edit Endpoint) ---
  server.get(
    `${prefix}/fasfile`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Returns read-only cached main-branch Fasfile snapshot(s) and PR review links',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { repo?: string };
      const team = options.teamScope?.(request);
      const teams = await options.visibleTeams?.(request);
      const allowed =
        team || teams
          ? new Set(
              (await options.knowledgeService.listRepoSettings(principal.orgId))
                .filter((r) => (!team || r.teamId === team) && (!teams || (r.teamId && teams.includes(r.teamId))))
                .map((r) => r.repo),
            )
          : undefined;
      // Spec sources are provided by the current catalog, not the Fasfile view.
      const publicCache = (cache: Awaited<ReturnType<KnowledgeGovernanceService['listFasfileCaches']>>[number]) => ({
        ...cache,
        rawContent: options.redact?.(cache.rawContent) ?? cache.rawContent,
        parsedSummary: {
          missing: cache.parsedSummary.missing,
          valid: cache.parsedSummary.valid,
          maxAutonomyLevel: cache.parsedSummary.maxAutonomyLevel,
          reviewRuleCount: cache.parsedSummary.reviewRuleCount,
          constraintsSummary:
            typeof cache.parsedSummary.constraintsSummary === 'string' && options.redact
              ? options.redact(cache.parsedSummary.constraintsSummary)
              : cache.parsedSummary.constraintsSummary,
        },
      });
      if (query.repo) {
        const latest = await options.knowledgeService.getLatestFasfileCache(principal.orgId, query.repo);
        if (!latest || (allowed && !allowed.has(query.repo))) {
          return sendKnowledgeError(
            reply,
            new FasrunError(ErrorCodes.NOT_FOUND, `No cached main-branch Fasfile found for repo "${query.repo}"`, {
              repo: query.repo,
              problemCode: 'knowledge.fasfile_not_found',
            }),
          );
        }
        return reply.status(200).send({ fasfile: publicCache(latest), readOnly: true });
      }
      const items = (await options.knowledgeService.listFasfileCaches(principal.orgId))
        .filter((r) => !allowed || allowed.has(r.repo))
        .map(publicCache);
      return reply.status(200).send({ items, count: items.length, readOnly: true });
    },
  );

  const sync = options.syncRepository;
  if (sync)
    for (const action of ['connect', 'sync']) {
      server.post(
        prefix + '/repos/' + action,
        {
          config: {
            fasrunAuth: {
              permission: 'repo.settings',
              risk: { readOnly: false, destructive: false, idempotent: true },
              summary: 'GitHub repository ' + action,
            },
          },
        },
        async (request, reply) => {
          const principal = request.fasrunPrincipal;
          if (!principal) return reply.status(401).send();
          try {
            const result = await sync(
              principal.orgId,
              principal.memberId ?? principal.principalId,
              request.id,
              repositoryInput.parse(request.body),
              action === 'connect',
              options.teamScope?.(request),
              await options.visibleTeams?.(request),
            );
            return reply.send(result);
          } catch (error) {
            return sendKnowledgeError(reply, error);
          }
        },
      );
    }
  // --- Repository Project Settings (Default Process, Env Template, Bounded Autonomy Level) ---
  server.get(
    `${prefix}/repo-settings`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists repository project settings or retrieves settings for one repository',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { repo?: string };
      const teams = await options.visibleTeams?.(request);
      if (query.repo) {
        const setting = await options.knowledgeService.getRepoSetting(principal.orgId, query.repo);
        if (
          !setting ||
          (teams && (!setting.teamId || !teams.includes(setting.teamId))) ||
          (options.teamScope?.(request) && options.teamScope(request) !== setting.teamId)
        ) {
          return sendKnowledgeError(
            reply,
            new FasrunError(ErrorCodes.NOT_FOUND, `Repository setting for "${query.repo}" not found`, {
              repo: query.repo,
              problemCode: 'knowledge.repo_setting_not_found',
            }),
          );
        }
        return reply.status(200).send({ setting });
      }
      const items = await options.knowledgeService.listRepoSettings(principal.orgId);
      const visible = items.filter(
        (item) =>
          (!teams || (item.teamId && teams.includes(item.teamId))) &&
          (!options.teamScope?.(request) || options.teamScope?.(request) === item.teamId),
      );
      return reply.send({
        items: visible,
        count: visible.length,
        ...(await options.repoOptions?.(principal.orgId, new Set(visible.map((item) => item.repo)))),
      });
    },
  );

  server.delete(
    prefix + '/repo-settings',
    {
      config: {
        fasrunAuth: {
          permission: 'repo.settings',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: '安全解绑仓库及只读缓存',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const { repo } = z.object({ repo: z.string().trim().min(1).max(256) }).parse(request.query);
        const teams = await options.visibleTeams?.(request);
        const setting = await options.knowledgeService.getRepoSetting(principal.orgId, repo);
        const team = options.teamScope?.(request);
        if (
          !setting ||
          (team && setting.teamId !== team) ||
          (teams && (!setting.teamId || !teams.includes(setting.teamId)))
        )
          return reply.status(404).send({ code: 'knowledge.repo_setting_not_found' });
        if (!options.unbind) throw new FasrunError(ErrorCodes.FORBIDDEN, '无法核对在途工作');
        await options.unbind({
          orgId: principal.orgId,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
          teamId: setting.teamId,
          repo,
        });
        return reply.status(204).send();
      } catch (error) {
        return sendKnowledgeError(reply, error);
      }
    },
  );
  server.put(
    `${prefix}/repo-settings`,
    {
      config: {
        fasrunAuth: {
          permission: 'repo.settings',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary:
            'Saves repository default process, execution environment template, and autonomy level bounded by org ceiling',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpsertRepoSettingInputSchema.parse(request.body);
        const team = options.teamScope?.(request);
        const teams = await options.visibleTeams?.(request);
        if (team || teams) {
          const previous = await options.knowledgeService.getRepoSetting(principal.orgId, payload.repo);
          const allowed = (id: string | null | undefined) =>
            !!id && (!team || team === id) && (!teams || teams.includes(id));
          if (!allowed(payload.teamId) || (previous && !allowed(previous.teamId)))
            return reply.status(403).send({ code: 'knowledge.team_forbidden' });
        }
        const setting = await options.knowledgeService.upsertRepoSetting({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ setting });
      } catch (error) {
        return sendKnowledgeError(reply, error);
      }
    },
  );
}
