// Permission-annotated HTTP routes for third-party plugin distribution, security-review SoD, approval,
// lifecycle management, hierarchical config, and trusted publishers (SF-9 T001, D-1, R-platform-023).
import { requirePlatformScope } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  ApprovePluginRequestInputSchema,
  PluginLifecycleTransitionInputSchema,
  RegisterTrustedPublisherInputSchema,
  RequestPluginGovernanceInputSchema,
  SecurityReviewPluginInputSchema,
  UpsertPluginConfigInputSchema,
} from '@fasrun/plugin-governance-common';
import type { PluginGovernanceService } from '@fasrun/plugin-governance-node';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PluginInstallationRecord as Installed } from '@fasrun/plugin-governance-common';
import { configFields, safeLinks } from './plugin-config.js';
import { ZodError } from 'zod';

function sendPluginError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/governance.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'governance.validation_failed',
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

export interface PluginReadOptions {
  pluginAccess?:
    | ((request: FastifyRequest, item: Installed, teamId: string | undefined, point: string) => Promise<boolean>)
    | undefined;
  cardDeclarations?:
    | ((
        request: FastifyRequest,
        item: Installed,
        teamId?: string,
      ) => Promise<readonly { id: string; title: string; card: unknown }[] | undefined>)
    | undefined;
  canReadPlugins?:
    ((request: FastifyRequest, mode: 'read' | 'requests' | 'cards', teamId?: string) => Promise<boolean>) | undefined;
  activePluginTeam?: ((orgId: string, id: string) => Promise<boolean>) | undefined;
  memberNames?: ((orgId: string, ids: readonly string[]) => Promise<Map<string, string>>) | undefined;
}
export function registerPluginGovernanceRoutes(
  server: FastifyInstance,
  options: PluginReadOptions & {
    teamScope?: ((request: FastifyRequest) => string | null | undefined) | undefined;
    readonly prefix?: string;
    readonly pluginGovernanceService: PluginGovernanceService;
  },
): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const svc = options.pluginGovernanceService;
  const forbidden = (reply: FastifyReply) => reply.status(403).send({ status: 403, code: 'identity.forbidden' });
  const readAuth = {
    permission: 'authenticated',
    risk: { readOnly: true, destructive: false, idempotent: true },
  } as const;
  async function fieldAccess(request: FastifyRequest, id: string, team: string | undefined, scope: string) {
    const item = (await svc.listInstallations(request.fasrunPrincipal!.orgId)).find((i) => i.id === id);
    if (
      !item ||
      item.status === 'uninstalled' ||
      (team && (item.targetProjectIds.length || (item.targetTeamIds.length && !item.targetTeamIds.includes(team))))
    )
      throw new FasrunError(ErrorCodes.NOT_FOUND, '插件不存在');
    const sections = item.manifest['settingsSections'] as
      { scope: string; fieldKeys: string[]; permissionPoint?: string }[] | undefined;
    const allowed = new Set<string>();
    for (const section of sections ?? []) {
      if (
        section.scope !== scope ||
        (section.permissionPoint && !(await options.pluginAccess?.(request, item, team, section.permissionPoint)))
      )
        continue;
      section.fieldKeys.forEach((k) => allowed.add(k));
    }
    const visible = configFields(item.manifest).filter((f) => !sections?.length || allowed.has(f.key));
    const writable = visible.filter(
      (f) => (!f.scopes || f.scopes.includes(scope)) && (scope === 'organization' || f.overridable === true),
    );
    return { item, visible: new Set(visible.map((f) => f.key)), writable: new Set(writable.map((f) => f.key)) };
  }
  server.get(
    `${prefix}/plugins/catalog`,
    { config: { fasrunAuth: { ...readAuth, summary: 'List available plugin templates' } } },
    async (request, reply) => {
      if (!(await options.canReadPlugins?.(request, 'requests'))) return forbidden(reply);
      return { items: await svc.listCatalog(request.fasrunPrincipal!.orgId) };
    },
  );
  server.get(
    `${prefix}/plugins/workbench-cards`,
    { config: { fasrunAuth: { ...readAuth, summary: 'Read enabled workbench cards' } } },
    async (request, reply) => {
      const selected = options.teamScope?.(request);
      const target = (request.query as { teamId?: string }).teamId;
      if (selected && target && selected !== target) return forbidden(reply);
      const teamId = selected ?? target;
      if (teamId && !(await options.activePluginTeam?.(request.fasrunPrincipal!.orgId, teamId)))
        return forbidden(reply);
      if (!(await options.canReadPlugins?.(request, 'cards', teamId ?? undefined))) return forbidden(reply);
      const orgId = request.fasrunPrincipal!.orgId;
      const cards = (await svc.listInstallations(orgId)).filter(
        (p) =>
          ['running', 'enabled'].includes(p.status) &&
          (!p.targetTeamIds.length || (teamId && p.targetTeamIds.includes(teamId))) &&
          !p.targetProjectIds.length &&
          ((Array.isArray(p.manifest['extensions']) &&
            p.manifest['extensions'].some((e: { kind?: string }) => e?.kind === 'workbench_card')) ||
            (Array.isArray(p.manifest['capabilities']) &&
              p.manifest['capabilities'].some(
                (c: string | { extensionPoint?: string }) =>
                  (typeof c === 'string' ? c : c?.extensionPoint) === 'entry.workbench_card',
              ))),
      );
      const items = await Promise.all(
        cards.map(async (p) => {
          const declarations = await options.cardDeclarations?.(request, p, teamId ?? undefined);
          if (declarations !== undefined)
            return declarations.map((c) => ({ ...c, pluginName: p.pluginName, installationId: p.id }));
          const { effectiveValues: v } = await svc.resolveEffectiveConfig({
            orgId,
            installationId: p.id,
            ...(teamId ? { teamId } : {}),
          });
          const text = (key: string, n: number) => (typeof v[key] === 'string' ? v[key].slice(0, n) : '');
          return [
            {
              id: p.id,
              pluginName: p.pluginName,
              title:
                text('cardTitle', 60) ||
                (typeof p.manifest['displayName'] === 'string' ? p.manifest['displayName'] : p.pluginName),
              summary: text('summary', 400),
              badgeText: text('badgeText', 24),
              highlightTone: text('highlightTone', 10),
              quickLinks: safeLinks(v['quickLinks']),
              requireZeroHighRiskFindings: v['requireZeroHighRiskFindings'] === true,
              requireSpecFreshness: v['requireSpecFreshness'] === true,
              warnChangedFiles: typeof v['warnChangedFiles'] === 'number' ? v['warnChangedFiles'] : 30,
            },
          ];
        }),
      );
      return { items: items.flat() };
    },
  );

  server.get(
    `${prefix}/plugins`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List installed third-party plugins for the organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      if (!(await options.canReadPlugins?.(request, 'read'))) return forbidden(reply);
      const team = options.teamScope?.(request);
      const items = (await svc.listInstallations(principal.orgId)).filter(
        (p) => !team || (!p.targetProjectIds.length && (!p.targetTeamIds.length || p.targetTeamIds.includes(team))),
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/plugins/requests`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List plugin install/upgrade/uninstall review requests',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      if (!(await options.canReadPlugins?.(request, 'requests'))) return forbidden(reply);
      const rows = await svc.listReviewRequests(principal.orgId);
      const names = await options.memberNames?.(principal.orgId, [
        ...new Set(
          rows.flatMap((r) => [r.requestedBy, r.securityReviewedBy, r.approvedBy].filter((v): v is string => !!v)),
        ),
      ]);
      const items = rows.map((r) => ({
        ...r,
        requestedByName: names?.get(r.requestedBy),
        securityReviewedByName: r.securityReviewedBy && names?.get(r.securityReviewedBy),
        approvedByName: r.approvedBy && names?.get(r.approvedBy),
      }));
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/plugins/requests`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.request',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Submit a third-party plugin install, upgrade, disable, or uninstall request',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = RequestPluginGovernanceInputSchema.parse(request.body);
        const created = await svc.submitRequest({
          orgId: principal.orgId,
          payload,
          requestedBy: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ request: created });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/plugins/requests/:id/security-review`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.security_review',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Perform independent security review of a plugin request (forbidden for requester)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = SecurityReviewPluginInputSchema.parse(request.body);
        const updated = await svc.securityReviewRequest({
          orgId: principal.orgId,
          reviewRequestId: params.id,
          payload,
          reviewerId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ request: updated });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/plugins/requests/:id/approve`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.approve',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Approve or reject a security-reviewed plugin request and grant custom permission points',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = ApprovePluginRequestInputSchema.parse(request.body);
        const result = await svc.approveRequest({
          orgId: principal.orgId,
          reviewRequestId: params.id,
          payload,
          approverId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(result);
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/plugins/:id/lifecycle`,
    {
      config: {
        fasrunAuth: {
          permission: 'plugin.approve',
          risk: { readOnly: false, destructive: true, idempotent: false },
          summary: 'Transition an installed plugin lifecycle state or roll back to previous version',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = PluginLifecycleTransitionInputSchema.parse(request.body);
        const installation = await svc.transitionLifecycle({
          orgId: principal.orgId,
          installationId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ installation });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/plugins/:id/config`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Resolve hierarchical effective configuration for an installed plugin',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const query = request.query as { teamId?: string; projectId?: string };
        const selected = options.teamScope?.(request);
        if (selected && query.teamId && selected !== query.teamId)
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const teamId = selected ?? query.teamId;
        if (
          !(await options.canReadPlugins?.(request, 'read', teamId)) ||
          (teamId && !(await options.activePluginTeam?.(principal.orgId, teamId)))
        )
          return reply.status(403).send({ status: 403, code: 'identity.forbidden' });
        const resolved = await svc.resolveEffectiveConfig({
          orgId: principal.orgId,
          installationId: params.id,
          ...(teamId ? { teamId } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
        });
        const { visible } = await fieldAccess(
          request,
          params.id,
          teamId,
          query.projectId ? 'project' : teamId ? 'team' : 'organization',
        );
        const filter = (values: Readonly<Record<string, unknown>>) =>
          Object.fromEntries(Object.entries(values).filter(([k]) => visible.has(k)));
        return reply.status(200).send({
          visibleKeys: [...visible],
          effectiveValues: filter(resolved.effectiveValues),
          records: resolved.records.map((r) => ({ ...r, values: filter(r.values) })),
        });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.put(
    `${prefix}/plugins/:id/config`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Upsert organization, team, or project scoped plugin configuration',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = UpsertPluginConfigInputSchema.parse(request.body);
        const selected = options.teamScope?.(request);
        if (
          payload.scopeType === 'team' &&
          ((selected && selected !== payload.scopeRefId) ||
            !(await options.activePluginTeam?.(principal.orgId, payload.scopeRefId)))
        )
          return forbidden(reply);
        const team = payload.scopeType === 'team' ? payload.scopeRefId : undefined;
        if (selected && !team) return forbidden(reply);
        const { item, writable } = await fieldAccess(request, params.id, team, payload.scopeType);
        if (
          !(await options.pluginAccess?.(request, item, team, 'plugin.approve')) &&
          (!team || !(await options.pluginAccess?.(request, item, team, 'automation.manage')))
        )
          return forbidden(reply);
        if (Object.keys(payload.values).some((k) => !writable.has(k))) return forbidden(reply);
        const previous = await svc.resolveEffectiveConfig({
          orgId: principal.orgId,
          installationId: params.id,
          ...(team ? { teamId: team } : {}),
          ...(payload.scopeType === 'project' ? { projectId: payload.scopeRefId } : {}),
        });
        const existing = previous.records.find(
          (r) => r.scopeType === payload.scopeType && r.scopeRefId === payload.scopeRefId,
        );
        const retained = Object.fromEntries(Object.entries(existing?.values ?? {}).filter(([k]) => !writable.has(k)));
        const config = await svc.upsertConfig({
          orgId: principal.orgId,
          installationId: params.id,
          payload: { ...payload, values: { ...retained, ...payload.values } },
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ config: { ...config, values: payload.values } });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/platform/trusted-publishers`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List platform trusted plugin publishers allowed for in_process runtime after review',
        },
      },
    },
    async (request, reply) => {
      if (!request.fasrunPrincipal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await svc.listTrustedPublishers();
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/platform/trusted-publishers`,
    {
      preHandler: requirePlatformScope,
      config: {
        fasrunAuth: {
          permission: 'org.provision',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Register a platform trusted plugin publisher (platform_admin only)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = RegisterTrustedPublisherInputSchema.parse(request.body);
        const publisher = await svc.registerTrustedPublisher({
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ publisher });
      } catch (error) {
        return sendPluginError(reply, error);
      }
    },
  );
}
