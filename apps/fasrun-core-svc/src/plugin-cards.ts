import { applyFieldRedaction } from '@fasrun/backend-defaults';
import { DeclarativeCardSchema, allowedExtensionSlot } from '@fasrun/frontend-plugin-api';
import {
  DependencyGraph,
  PluginManifestSchema,
  validSettings,
  type ExtendedCapabilityRegistry,
} from '@fasrun/plugin-runtime';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { PluginInstallationRecord as Installation } from '@fasrun/plugin-governance-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AuditService } from '@fasrun/backend-plugin-api';
type Manifest = Installation['manifest'];
const point = 'entry.workbench_card';
function invalid(): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '插件依赖、设置分区或卡片声明不合法');
}
const shape = PluginManifestSchema.shape;
function declarations(manifest: Manifest) {
  const extensions = shape.extensions.safeParse(manifest.extensions);
  if (!extensions.success) return invalid();
  const ids = new Set<string>();
  return (extensions.data ?? [])
    .filter((e) => e.kind === 'workbench_card' && e.card)
    .map((e) => {
      const parsed = DeclarativeCardSchema.safeParse(e.card);
      if (
        !e.id ||
        e.id === '.' ||
        e.id === '..' ||
        !allowedExtensionSlot(e) ||
        !/^[-\w.]{1,100}$/.test(e.id) ||
        ids.has(e.id) ||
        !parsed.success
      )
        return invalid();
      ids.add(e.id);
      return { key: e.id, required: e.requiredPermissions ?? [], card: parsed.data };
    });
}
export function validateManifest(m: Manifest) {
  if (m.assistantTools !== undefined) {
    const tools = shape.assistantTools.safeParse(m.assistantTools).data;
    const caps = shape.capabilities.safeParse(m.capabilities).data;
    if (
      !tools ||
      new Set(tools.map((t) => t.name)).size !== tools.length ||
      tools.some((t) => !caps?.some((c) => c.capabilityId === t.capabilityId && Object.hasOwn(c.methodMap, t.method)))
    )
      invalid();
  }
  if (!shape.pluginDependencies.safeParse(m.pluginDependencies).success) invalid();
  if (m.settingsSections !== undefined) {
    const sections = shape.settingsSections.safeParse(m.settingsSections);
    if (
      !sections.success ||
      !validSettings({
        settingsSections: sections.data,
        configSchema: (m.configSchema ?? []) as { key: string; scopes?: string[] }[],
        permissionPoints: (m.permissionPoints ?? []) as { code: string }[],
      })
    )
      invalid();
  }
  if (m.extensions) {
    for (const { card } of declarations(m)) {
      const ids = new Set<string>();
      for (const section of card.sections)
        if (section.type === 'actions')
          for (const action of section.items) {
            if (ids.has(action.actionId)) invalid();
            ids.add(action.actionId);
            if (
              action.kind === 'invoke_capability' &&
              (!Array.isArray(m.capabilities) ||
                !m.capabilities.some((cap: unknown) => {
                  const c = cap as { extensionPoint?: string; methodMap?: Record<string, string> };
                  return c.extensionPoint === point && Object.hasOwn(c.methodMap ?? {}, action.actionId);
                }))
            )
              invalid();
          }
    }
  }
}
export function checkDependencies(installed: readonly Installation[], manifest: Manifest, action: string) {
  const name = String(manifest.name);
  const nodes = installed.map((p) => ({
    name: p.pluginName,
    version: p.version,
    state: p.status,
    pluginDependencies: (p.manifest.pluginDependencies ?? {}) as Record<string, string>,
  }));
  if (['stop', 'disable', 'uninstall'].includes(action)) return new DependencyGraph(nodes).guardRemoval(name);
  const next = {
    name,
    version: String(manifest.version),
    pluginDependencies: (manifest.pluginDependencies ?? {}) as Record<string, string>,
  };
  new DependencyGraph([...nodes, next]).order([
    name,
    ...nodes.filter((n) => ['running', 'enabled'].includes(n.state)).map((n) => n.name),
  ]);
}
type Access = (
  req: FastifyRequest,
  item: Installation,
  team: string | undefined,
  permission: string,
) => Promise<boolean>;
// Manifest defaults may supply ordinary values but never authorize interpolation.
export async function resolvePluginConfig(
  effectiveValues: Readonly<Record<string, unknown>>,
  records: readonly { values: Readonly<Record<string, unknown>> }[],
  resolve: (input: Record<string, unknown>) => Promise<{ resolved: unknown; usedSecrets: string[] }>,
) {
  const configured = Object.fromEntries(
    Object.entries(effectiveValues).filter(([key, value]) =>
      records.some((r) => Object.hasOwn(r.values, key) && JSON.stringify(r.values[key]) === JSON.stringify(value)),
    ),
  );
  const defaults = Object.fromEntries(
    Object.entries(effectiveValues).filter(
      ([key, value]) => !Object.hasOwn(configured, key) && !JSON.stringify(value)?.includes('${{'),
    ),
  );
  const { resolved, usedSecrets } = await resolve(configured);
  return { resolved: { ...defaults, ...(resolved as Record<string, unknown>) }, usedSecrets };
}

export type RuntimeConfig = (
  item: Installation,
  team?: string,
) => Promise<{ resolved: unknown; usedSecrets: string[] }>;
export function sanitizeCapabilityOutput(raw: unknown, secrets: readonly string[] = []) {
  const response = applyFieldRedaction(raw, ['secret_material']);
  const text = JSON.stringify(response);
  if (secrets.some((secret) => text?.includes(JSON.stringify(secret).slice(1, -1))))
    throw new FasrunError(ErrorCodes.FORBIDDEN, '禁止回显运行时密钥');
  return response;
}
export function registerCardGateway(
  server: FastifyInstance,
  options: {
    runtimeConfig?: RuntimeConfig;
    registry: (org: string) => ExtendedCapabilityRegistry;
    access: Access;
    installation: (org: string, id: string) => Promise<Installation | null | undefined>;
    audit: AuditService;
  },
) {
  async function list(req: FastifyRequest, item: Installation, team?: string) {
    const result = [];
    const entries = declarations(item.manifest);
    if (!entries.length) return undefined;
    for (const e of entries) {
      if (!(await Promise.all(e.required.map((p) => options.access(req, item, team, p)))).every(Boolean)) continue;
      const sections = [];
      for (const s of e.card.sections) {
        if (s.type !== 'actions') {
          sections.push(s);
          continue;
        }
        const items = [];
        for (const a of s.items)
          if (!a.permissionPoint || (await options.access(req, item, team, a.permissionPoint))) items.push(a);
        sections.push({ ...s, items });
      }
      result.push({
        id: item.id + ':' + e.key,
        title: e.card.title,
        card: { ...e.card, sections },
        // Only these scoped grants were checked by the host for this card.
        actionPermissions: sections.flatMap((section) =>
          section.type === 'actions'
            ? section.items.flatMap((a) => (a.permissionPoint ? [a.permissionPoint] : []))
            : [],
        ),
        required: e.required,
      });
    }
    return result;
  }
  for (const method of ['GET', 'POST'] as const) {
    const read = method === 'GET';
    server.route({
      url: '/api/governance/v1/plugins/:id/cards/:key',
      method,
      config: {
        fasrunAuth: { permission: 'authenticated', risk: { readOnly: read, idempotent: read, destructive: false } },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal!,
          team = req.fasrunScope?.teamId ?? undefined;
        const { id, key } = req.params as { id: string; key: string };
        const item = await options.installation(p.orgId, id);
        const denied = () => reply.code(403).send({ code: 'plugin.card_forbidden' });
        if (
          !item ||
          item.orgId !== p.orgId ||
          p.serviceScope ||
          !['enabled', 'running'].includes(item.status) ||
          item.targetProjectIds.length ||
          (item.targetTeamIds.length && (!team || !item.targetTeamIds.includes(team))) ||
          !(await options.access(req, item, team, 'work.view'))
        )
          return denied();
        const entry = (await list(req, item, team))?.find((c) => c.id === id + ':' + key);
        if (!entry || (entry.card.dataBinding?.teamScoped && !team)) return denied();
        const action = (req.body as { actionId?: unknown } | undefined)?.actionId;
        const act = entry.card.sections
          .flatMap((s) => (s.type === 'actions' ? s.items : []))
          .find((a) => a.kind === 'invoke_capability' && a.actionId === action);
        if (read ? !entry.card.dataBinding : !act) return denied();
        const op = read ? 'read' : act!.actionId;
        const registry = options.registry(p.orgId);
        const declared = (item.manifest.capabilities ?? []) as {
          capabilityId?: string;
          extensionPoint?: string;
          methodMap?: Record<string, string>;
        }[];
        const capability = registry
          .listCapabilities(point)
          .find(
            (c) =>
              c.pluginName === item.pluginName &&
              c.pluginVersion === item.version &&
              declared.some(
                (d) =>
                  d.extensionPoint === point &&
                  d.capabilityId === c.capabilityId &&
                  Object.hasOwn(d.methodMap ?? {}, op),
              ),
          );
        const unavailable = () => reply.code(503).send({ code: 'plugin.card_unavailable' });
        if (!capability) return unavailable();
        const meta = req.headers;
        try {
          const config = await options.runtimeConfig?.(item, team);
          const raw = await registry.invokeCapability(
            point,
            capability.capabilityId,
            op,
            {
              ...(config ? { config: config.resolved } : {}),
              cardId: key,
              teamId: team ?? null,
              locale: meta['x-fasrun-locale'],
              timeZone: meta['x-fasrun-time-zone'],
              ...(read ? { endpoint: entry.card.dataBinding!.endpoint } : {}),
            },
            {
              orgId: p.orgId,
              requestId: req.id,
              caller: {
                orgId: p.orgId,
                principalId: p.principalId,
                ...(p.memberId ? { memberId: p.memberId } : {}),
                roles: [],
                grantedPermissions: [...entry.required, ...(act?.permissionPoint ? [act.permissionPoint] : [])],
              },
            },
          );
          const response = sanitizeCapabilityOutput(raw, config?.usedSecrets);
          if (!read) {
            await options.audit.record(
              { orgId: p.orgId, actorId: p.memberId ?? p.principalId, requestId: req.id },
              'governance.plugin.card_invoked',
              { installationId: id, cardId: key, actionId: op, teamId: team ?? null },
            );
            return { ok: true };
          }
          const result = Array.isArray(response) ? response : (response as { sections?: unknown } | null)?.sections;
          if (response === null || (Array.isArray(result) && !result.length)) return [];
          const sections = DeclarativeCardSchema.shape.sections.parse(result);
          if (sections.some((s) => s.type === 'actions')) return unavailable();
          return sections;
        } catch (err) {
          if (err instanceof FasrunError && err.details?.problemCode === 'plugin.circuit_open')
            return reply.code(503).send({ code: 'plugin.circuit_open' });
          return unavailable();
        }
      },
    });
  }
  return list;
}
