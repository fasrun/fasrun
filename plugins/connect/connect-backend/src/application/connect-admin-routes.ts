import { discoverIntegration } from './source-discovery.js';
import type { ConnectInboxRepository } from '../infrastructure/connect-inbox-repository.js';
import { applyFieldRedaction } from '@fasrun/backend-defaults';
import { externalSource } from './external-sources.js';
import { GithubUnavailable, unavailableProblem } from './github-transport.js';
import { authorizedBinding, mappingSchema, defaultMappings } from '@fasrun/plugin-connect-common';
import { mappingPreviewInputSchema, type ConnectorMappings } from '@fasrun/plugin-connect-common';
import { registerConnectorManagement, type ManagementOptions } from './connector-management.js';
// Control-plane C9 HTTP routes for external integration health overview and MCP pre-registered client management (SF-8 T005, D-5, R-connect-008, TC-MCP-001).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import { alertRegistration, type collaborationClient } from './collaboration-onboarding.js';
import {
  collaborationRegistration,
  CreateMcpClientInputSchema,
  UpdateMcpClientInputSchema,
} from '@fasrun/plugin-connect-common';
import type { McpClientRegistryService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { gitPlatforms, gitRegistration } from './git-remote.js';
import { githubRegistration, githubRepo, type githubClient } from './github-onboarding.js';
import { z, ZodError } from 'zod';

export interface RegisterConnectAdminRoutesOptions {
  inbox?: Pick<ConnectInboxRepository, 'listFailed'>;
  replayInbox?: (org: string, id: string) => Promise<boolean>;
  manageTeam?: (req: FastifyRequest, teamId: string) => Promise<boolean>;
  syncSources?: (
    org: string,
  ) => Promise<{ id: string; name: string; scope: string[]; table?: { appToken: unknown; tableId: unknown } }[]>;
  management?: ManagementOptions;
  ownsAlertRepo?: (orgId: string, teamId: string, repo: string) => Promise<boolean>;
  collaboration?: ReturnType<typeof collaborationClient>;
  findProvider?: (orgId: string, id: string) => Promise<string | undefined>;
  github?: ReturnType<typeof githubClient>;
  recordIntegrationHealth?: (orgId: string, id: string, status: 'healthy' | 'degraded') => Promise<void>;
  syncCollaborationIssues?: (
    request: FastifyRequest,
    repo: string,
    id: string,
  ) => Promise<{ accepted: number; duplicates: number; pending: number }>;
  authorizePull?: (request: FastifyRequest, repo: string, id: string) => Promise<void>;
  readonly prefix?: string;
  readonly mcpClientRegistryService: McpClientRegistryService;
}

function sendConnectAdminError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof GithubUnavailable) return reply.code(503).send(unavailableProblem);
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/connect.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'connect.validation_failed',
        detail: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
  }
  if (error instanceof FasrunError) {
    const status =
      error.code === ErrorCodes.UPSTREAM_UNAVAILABLE
        ? 503
        : error.code === ErrorCodes.UNAUTHORIZED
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

export function registerConnectAdminRoutes(server: FastifyInstance, options: RegisterConnectAdminRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  server.get(
    prefix + '/webhook-inbox/dead-letters',
    {
      config: {
        fasrunAuth: {
          scopeMode: 'organization',
          permission: 'integration.manage',
          redactPolicies: ['secret_material'],
          summary: 'List failed webhook deliveries',
          risk: { readOnly: true, destructive: false, idempotent: true },
        },
      },
    },
    async (req, reply) => {
      const p = req.fasrunPrincipal;
      if (!p || p.serviceScope) return reply.code(403).send();
      const { provider, limit = '50' } = req.query as { provider?: string; limit?: string };
      if (
        (provider !== undefined && (typeof provider !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(provider))) ||
        typeof limit !== 'string' ||
        !/^([1-9][0-9]?|100)$/.test(limit)
      )
        return reply.code(422).send({ status: 422 });
      if (!options.inbox?.listFailed) return reply.code(503).send();
      const rows = await options.inbox.listFailed(p.orgId, Number(limit), provider);
      return {
        items: rows.map(
          ({ id, provider, deliveryId, integrationId, eventType, status, receivedAt, payloadSummary }) => ({
            id,
            provider,
            deliveryId,
            integrationId,
            eventType,
            status,
            receivedAt,
            payloadSummary: applyFieldRedaction(payloadSummary, ['secret_material']),
          }),
        ),
      };
    },
  );
  server.post(
    prefix + '/webhook-inbox/:id/replay',
    {
      config: {
        fasrunAuth: {
          scopeMode: 'organization',
          permission: 'integration.manage',
          summary: 'Replay failed webhook once',
          risk: { readOnly: false, destructive: false, idempotent: true },
        },
      },
    },
    async (req, reply) => {
      const p = req.fasrunPrincipal;
      if (!p || p.serviceScope) return reply.code(403).send();
      const { id } = req.params as { id: string };
      if (!options.management || !options.replayInbox) return reply.code(503).send();
      try {
        if (!(await options.replayInbox(p.orgId, id))) return reply.code(409).send({ status: 409 });
      } catch (error) {
        await options.management.audit.record(
          { orgId: p.orgId, actorId: p.memberId ?? p.principalId, requestId: req.id },
          'connect.webhook_inbox.replay_failed',
          { inboxId: id },
        );
        throw error;
      }
      await options.management.audit.record(
        { orgId: p.orgId, actorId: p.memberId ?? p.principalId, requestId: req.id },
        'connect.webhook_inbox.replayed',
        { inboxId: id },
      );
      return { replayed: true };
    },
  );
  async function validateTeams(orgId: string, data: { provider?: string; mappings?: ConnectorMappings | undefined }) {
    if (!data.mappings) return;
    const teams = new Set(['default', ...((await options.management?.teamIds(orgId)) ?? [])]);
    if (data.mappings.teamStatusMapping.some((row) => !teams.has(row.teamId)))
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查团队映射。');
  }
  if (options.management) registerConnectorManagement(server, prefix, options.management);
  const management = options.management;
  if (management && options.syncSources)
    server.get(
      prefix + '/integrations/sync-sources',
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            scopeMode: 'organization',
            risk: { readOnly: true, destructive: false, idempotent: true },
          },
        },
      },
      async (req, reply) => {
        const p = req.fasrunPrincipal;
        if (!p || p.serviceScope) return reply.code(403).send();
        const sources = await options.syncSources!(p.orgId);
        const items = [];
        for (const { id, name, scope } of sources) {
          const item = await management.repository.findIntegrationById(p.orgId, id);
          if (!item || item.orgId !== p.orgId || item.disabledAt || item.healthStatus === 'disabled') continue;
          const { fieldMapping, teamStatusMapping } = item.config;
          const mappings =
            mappingSchema.safeParse({ fieldMapping, teamStatusMapping }).data ?? defaultMappings(item.provider);
          items.push({ id, name, scope, provider: item.provider, ...mappings });
        }
        return { items };
      },
    );
  if (management)
    for (const method of ['GET', 'PUT'] as const) {
      const write = method === 'PUT';
      server.route({
        method,
        url: prefix + '/integrations/:id/team-bindings/:teamId',
        config: {
          fasrunAuth: { permission: 'authenticated', risk: { readOnly: !write, destructive: false, idempotent: true } },
        },
        async handler(req, reply) {
          const p = req.fasrunPrincipal;
          if (!p || p.serviceScope) return reply.code(403).send();
          const { id, teamId } = req.params as { id: string; teamId: string };
          const { orgId } = p;
          if (!(await options.manageTeam?.(req, teamId)) || !(await management.teamIds(orgId)).includes(teamId))
            return reply.code(403).send();
          const item = await management.repository.findIntegrationById(orgId, id);
          if (!item || item.orgId !== orgId || item.disabledAt || item.healthStatus === 'disabled')
            return reply.code(404).send();
          const pluginSource =
            item.config.kind === 'plugin_secret' || item.provider === 'feishu'
              ? (await options.syncSources?.(orgId))?.find((s) => s.id === id)
              : undefined;
          if (item.config.kind === 'plugin_secret' && !pluginSource) return reply.code(404).send();
          const scope = pluginSource?.scope ?? item.scope;
          const saved = item.config.teamBindings as Record<string, unknown> | undefined;
          if (!write) return { binding: authorizedBinding(scope, teamId, saved?.[teamId]) ?? null };
          const binding = authorizedBinding(scope, teamId, req.body);
          if (!binding) return reply.code(422).send({ code: 'connect.invalid_team_binding' });
          if (!(await management.repository.saveTeamBinding?.(item, binding))) return reply.code(409).send();
          await management.audit.record(
            { orgId, actorId: p.memberId ?? p.principalId, requestId: req.id },
            'connect.team_binding_updated',
            { integrationId: id, teamId },
          );
          return { binding };
        },
      });
    }
  if (management)
    server.post(
      prefix + '/integrations/:id/discover-schema',
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            redactPolicies: ['secret_material'],
            scopeMode: 'organization',
            risk: { readOnly: true, destructive: false, idempotent: true },
          },
        },
      },
      async (req, reply) => {
        const p = req.fasrunPrincipal;
        if (!p || p.serviceScope) return reply.code(403).send();
        const { id } = req.params as { id: string };
        const item = await management.repository.findIntegrationById(p.orgId, id);
        if (!item || item.orgId !== p.orgId || item.disabledAt || item.healthStatus === 'disabled')
          return reply.code(404).send();
        const pluginSource =
          item.config.kind === 'plugin_secret' || item.provider === 'feishu'
            ? (await options.syncSources?.(p.orgId))?.find((s) => s.id === id)
            : undefined;
        if (item.config.kind === 'plugin_secret' && !pluginSource) return reply.code(404).send();
        return discoverIntegration(management, item, pluginSource?.table);
      },
    );
  if (management)
    server.post(
      prefix + '/integrations/:id/mappings/preview',
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: true, destructive: false, idempotent: true },
            redactPolicies: ['secret_material'],
            summary: 'Preview inbound mapping without saving',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.code(401).send();
        const parsed = mappingPreviewInputSchema.safeParse(request.body);
        if (!parsed.success) return reply.code(422).send({ code: 'connect.invalid_mapping' });
        const { orgId } = principal,
          { id } = request.params as { id: string };
        const item = await management.repository.findIntegrationById(orgId, id);
        if (
          !item ||
          (item.config.kind === 'plugin_secret' && !(await options.syncSources?.(orgId))?.some((s) => s.id === id))
        )
          return reply.code(404).send();
        try {
          await validateTeams(orgId, { provider: item.provider, mappings: parsed.data.mappings });
        } catch (error) {
          return sendConnectAdminError(reply, error);
        }
        const recent = parsed.data.sample ? undefined : await management.repository.recentMappingSample(orgId, id);
        const signal = recent?.proactive;
        const eventTeam = signal && typeof signal === 'object' && 'teamId' in signal ? signal.teamId : undefined;
        const target =
          parsed.data.teamId ?? parsed.data.sample?.teamId ?? recent?.teamId ?? eventTeam ?? item.config.teamId;
        const teamId =
          typeof target === 'string' && (await management.teamIds(orgId)).includes(target) ? target : undefined;
        if ((parsed.data.teamId || parsed.data.sample?.teamId) && !teamId)
          return reply.code(422).send({ code: 'connect.invalid_team' });
        return externalSource(item.provider).previewMapping(
          {
            orgId,
            integrationId: id,
            ...(recent &&
            (!parsed.data.teamId || (!eventTeam && !recent.teamId) || (recent.teamId ?? eventTeam) === teamId)
              ? { recent }
              : {}),
            ...(teamId ? { teamId } : {}),
          },
          parsed.data,
        );
      },
    );
  const collaboration = options.collaboration;
  if (collaboration && options.ownsAlertRepo)
    server.post(
      prefix + '/integrations/alert',
      {
        config: {
          fasrunAuth: {
            permission: 'integration.manage',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: '注册团队签名告警 Webhook',
          },
        },
      },
      async (request, reply) => {
        const p = request.fasrunPrincipal;
        if (!p) return reply.code(401).send();
        const input = alertRegistration.safeParse(request.body);
        if (!input.success || !(await options.ownsAlertRepo?.(p.orgId, input.data.teamId, input.data.repo)))
          return reply.code(422).send({ detail: '请检查团队、仓库及签名密钥' });
        try {
          return reply
            .code(201)
            .send(await collaboration(p.orgId, p.memberId ?? p.principalId, { action: 'alert', payload: input.data }));
        } catch (err) {
          return sendConnectAdminError(reply, err);
        }
      },
    );
  if (collaboration)
    for (const provider of ['jira', 'feishu'] as const) {
      server.post(
        prefix + '/integrations/' + provider,
        {
          config: {
            fasrunAuth: {
              permission: 'integration.manage',
              risk: { readOnly: false, destructive: false, idempotent: false },
              summary: 'Register ' + provider + ' integration',
            },
          },
        },
        async (request, reply) => {
          const principal = request.fasrunPrincipal;
          if (!principal) return reply.status(401).send();
          try {
            const parsed = collaborationRegistration.safeParse({ ...(request.body as object), provider });
            if (!parsed.success) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查连接器配置和凭据。');
            if (
              parsed.data.provider === 'jira' &&
              parsed.data.teamId &&
              !(await options.management?.teamIds(principal.orgId))?.includes(parsed.data.teamId)
            )
              throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查团队归属');
            await validateTeams(principal.orgId, parsed.data);
            return reply.status(parsed.data.testOnly ? 200 : 201).send(
              await collaboration(principal.orgId, principal.memberId ?? principal.principalId, {
                action: 'register',
                payload: parsed.data,
              }),
            );
          } catch (error) {
            return sendConnectAdminError(reply, error);
          }
        },
      );
    }
  const github = options.github;
  if (github)
    for (const action of ['register', 'verify', 'issues', ...gitPlatforms] as const) {
      const path =
        action === 'register'
          ? 'github'
          : action === 'verify'
            ? ':id/verify'
            : action === 'issues'
              ? ':id/sync-issues'
              : action;
      server.post(
        prefix + '/integrations/' + path,
        {
          config: {
            fasrunAuth: {
              permission: action === 'issues' ? 'authenticated' : 'integration.manage',
              risk: { readOnly: false, destructive: false, idempotent: action === 'verify' || action === 'issues' },
              redactPolicies: ['secret_material'],
              summary: 'Repository integration ' + action,
            },
          },
        },
        async (request, reply) => {
          const principal = request.fasrunPrincipal;
          if (!principal) return reply.status(401).send();
          const actor = principal.memberId ?? principal.principalId;
          try {
            if (action === 'register') {
              const parsed = githubRegistration.safeParse(request.body);
              if (!parsed.success) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查仓库和 GitHub 凭据。');
              await validateTeams(principal.orgId, parsed.data);
              return reply
                .status(parsed.data.testOnly ? 200 : 201)
                .send(await github(principal.orgId, actor, { action, payload: parsed.data }));
            }
            if (action !== 'verify' && action !== 'issues') {
              const parsed = gitRegistration.safeParse({ ...(request.body as object), provider: action });
              if (!parsed.success) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请检查仓库地址和 HTTPS 凭据。');
              await validateTeams(principal.orgId, parsed.data);
              return reply
                .status(parsed.data.testOnly ? 200 : 201)
                .send(await github(principal.orgId, actor, { action: 'registerGit', payload: parsed.data }));
            }
            const { id } = request.params as { id: string };
            if (action === 'verify') {
              const current = await options.management?.repository.findIntegrationById(principal.orgId, id);
              if (current?.config.kind === 'plugin_secret') return reply.code(404).send({ code: 'connect.not_found' });
              const provider = current?.provider ?? (await options.findProvider?.(principal.orgId, id));
              const start = Date.now();
              const record = (status: 'healthy' | 'degraded', transient?: boolean) =>
                current && options.management
                  ? options.management.repository.recordIntegrationHealth(principal.orgId, id, status, {
                      version: current.version,
                      ...(transient ? { transient: true } : {}),
                      durationMs: Date.now() - start,
                    })
                  : options.recordIntegrationHealth?.(principal.orgId, id, status);
              const execute =
                collaboration && (provider === 'jira' || provider === 'feishu')
                  ? collaboration(principal.orgId, actor, { action, id })
                  : github(principal.orgId, actor, { action, id });
              const result = await execute.catch(async (error: unknown) => {
                const transient = externalSource(provider ?? 'custom').isTransient(error);
                await record('degraded', transient);
                if (transient && !(error instanceof GithubUnavailable)) {
                  throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '连接探测暂时不可达', {
                    problemCode: 'connect.gateway_unavailable',
                  });
                }
                throw error;
              });
              await record('healthy');
              return reply.send(result);
            }
            const { repo, labels } = z
              .object({ repo: githubRepo, labels: z.array(z.string().trim().min(1).max(50)).max(20).optional() })
              .parse(request.body);
            if (!options.authorizePull) throw new FasrunError(ErrorCodes.FORBIDDEN, '缺少同步权限');
            await options.authorizePull(request, repo, id);
            const result =
              options.syncCollaborationIssues &&
              ['jira', 'feishu'].includes((await options.findProvider?.(principal.orgId, id)) ?? '')
                ? await options.syncCollaborationIssues(request, repo, id)
                : await github(principal.orgId, actor, { action, id, repo, labels });
            await options.management?.repository.recordIssueSync(principal.orgId, id);
            return reply.send(result);
          } catch (error) {
            return sendConnectAdminError(reply, error);
          }
        },
      );
    }
  server.get(
    `${prefix}/integrations`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          redactPolicies: ['secret_material'],
          summary: 'Lists external integrations with health status and last reconciliation summary for C9',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const overview = await options.mcpClientRegistryService.getIntegrationsHealth(principal.orgId);
      return reply.status(200).send(overview);
    },
  );

  server.get(
    `${prefix}/mcp-clients`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists pre-registered MCP OAuth clients for the caller organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { includeDisabled?: string };
      const includeDisabled = query.includeDisabled !== 'false';
      const items = await options.mcpClientRegistryService.listClients(principal.orgId, { includeDisabled });
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/mcp-clients`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Pre-registers a new MCP OAuth client allowed to request tokens in this organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = CreateMcpClientInputSchema.parse(request.body);
        const client = await options.mcpClientRegistryService.registerClient({
          orgId: principal.orgId,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ client });
      } catch (error) {
        return sendConnectAdminError(reply, error);
      }
    },
  );

  server.put(
    `${prefix}/mcp-clients/:id`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Updates scopes, groups, metadata, or enabled state of a pre-registered MCP client',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = UpdateMcpClientInputSchema.parse(request.body ?? {});
        const client = await options.mcpClientRegistryService.updateClient({
          orgId: principal.orgId,
          id: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ client });
      } catch (error) {
        return sendConnectAdminError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/mcp-clients/:id/disable`,
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Disables a pre-registered MCP OAuth client so it can no longer obtain tokens',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const client = await options.mcpClientRegistryService.disableClient({
          orgId: principal.orgId,
          id: params.id,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ client });
      } catch (error) {
        return sendConnectAdminError(reply, error);
      }
    },
  );
}
