import { sanitizeCapabilityOutput, type RuntimeConfig } from './plugin-cards.js';
import type { RuntimeVariableResolver } from '@fasrun/plugin-workflow-node';
import { ErrorCodes, FasrunError, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { mcpInputSchema } from '@fasrun/plugin-entry-backend';
import type { AssistantTools, AssistantTool, McpToolRegistry } from '@fasrun/plugin-entry-backend';
import type { PluginInstallationRecord } from '@fasrun/plugin-governance-common';
import { PluginManifestSchema, type ExtendedCapabilityRegistry } from '@fasrun/plugin-runtime';
import {
  createGraphRunner,
  type createWorkflowCatalogs,
  type WorkflowRepository,
} from '@fasrun/plugin-workflow-backend';

// A manifest hint must never downgrade governance operations to a one-person action.
const requiresReview = (permission: string) =>
  ['policy.propose', 'policy.confirm', 'plugin.security_review', 'plugin.approve'].includes(permission);

const guardedReads = new Set([
  'orchestration.get_work',
  'orchestration.get_task_status',
  'orchestration.read_data_ref',
  'spec.get_spec_layer',
  'knowledge.query_code_map',
  'spec.query_archived_designs',
]);
export function hostAssistantTools(opts: {
  checkContent?: (
    scope: Parameters<AssistantTools>[0],
    tool: string,
    args: Record<string, unknown>,
    output: unknown,
  ) => Promise<void>;
  collaboration?: AssistantTools;
  runtimeConfig?: RuntimeConfig;
  resolveVariables?: RuntimeVariableResolver;
  installations: (org: string) => Promise<readonly PluginInstallationRecord[]>;
  registry: (org: string) => ExtendedCapabilityRegistry;
  mcp: McpToolRegistry;
  catalogs: ReturnType<typeof createWorkflowCatalogs>;
  repository: WorkflowRepository;
  runner?: ReturnType<typeof createGraphRunner>;
}): AssistantTools {
  const runner =
    opts.runner ??
    createGraphRunner({
      ...opts.catalogs,
      resolveVariables: opts.resolveVariables,
      repository: opts.repository,
    });
  return async (scope) => {
    const { orgId, actorId, actorDisplay, requestId, teamId } = scope;
    if (orgId === PLATFORM_ORG_ID) return [];
    const tools: AssistantTool[] = [...((await opts.collaboration?.(scope)) ?? [])];
    for (const installation of await opts.installations(orgId)) {
      if (
        installation.orgId !== orgId ||
        !['running', 'enabled'].includes(installation.status) ||
        installation.targetProjectIds.length ||
        (installation.targetTeamIds.length && !installation.targetTeamIds.includes(teamId))
      )
        continue;
      const { pluginName, manifest, version } = installation;
      const declarations = PluginManifestSchema.shape.assistantTools.safeParse(manifest.assistantTools).data;
      if (!declarations?.length) continue;
      const capabilities = PluginManifestSchema.shape.capabilities.safeParse(manifest.capabilities).data;
      const registry = opts.registry(orgId);
      for (const t of declarations) {
        const cap = capabilities?.find(
          (c) => c.capabilityId === t.capabilityId && Object.hasOwn(c.methodMap, t.method),
        );
        if (
          !cap ||
          !registry
            .listCapabilities(cap.extensionPoint)
            .some(
              (c) => c.pluginName === pluginName && c.pluginVersion === version && c.capabilityId === cap.capabilityId,
            )
        )
          continue;
        const permissions = [t.requiredPermission ?? (t.readOnly ? 'work.view' : 'plugin.approve')];
        const review = !!t.requiredPermission && requiresReview(t.requiredPermission);
        tools.push({
          source: 'plugin',
          name: 'plugin:' + pluginName + ':' + t.name,
          title: t.title,
          description: t.description,
          readOnly: t.readOnly && !review && !/\.(create|write|update|delete|manage|intervene)$/.test(permissions[0]!),
          requiresSecondApprover: review,
          version: installation.id + ':' + installation.versionLock,
          categories: t.categories ?? ['plugin'],
          permissions,
          execute: async (args) => {
            const config = await opts.runtimeConfig?.(installation, teamId);
            try {
              const result = await registry.invokeCapability(
                cap.extensionPoint,
                t.capabilityId,
                t.method,
                { ...args, teamId, ...(config ? { config: config.resolved } : {}) },
                {
                  orgId,
                  requestId,
                  caller: {
                    orgId,
                    principalId: actorId,
                    memberId: actorId,
                    roles: [],
                    grantedPermissions: permissions,
                  },
                },
              );
              return sanitizeCapabilityOutput(result, config?.usedSecrets);
            } catch {
              throw new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '插件调用失败');
            }
          },
        });
      }
    }
    // Only registered member-facing tools with scoped handlers. Human-only MCP approvals stay in the workbench.
    for (const t of opts.mcp.listMcpTools({ includeAdmin: false })) {
      if (
        t.requiresHumanConfirmation ||
        (!guardedReads.has(t.name) &&
          ![
            'entry.list_todos',
            'entry.list_notifications',
            'entry.search',
            'entry.search_docs',
            'knowledge.list_guidelines',
            'spec.list_drifts',
            'orchestration.start_work',
          ].includes(t.name))
      )
        continue;
      const readOnly = t.risk.readOnly && !t.risk.destructive;
      const inputJsonSchema = mcpInputSchema(t.inputSchema);
      // Scope is injected by the host, never supplied by the model.
      const properties = inputJsonSchema.properties as Record<string, unknown>;
      for (const name of ['teamId', 'orgId', 'memberId', 'actorId', 'principalId']) delete properties[name];
      tools.push({
        source: 'mcp',
        name: 'mcp:' + t.name,
        inputJsonSchema,
        description: t.description ?? t.name,
        title: t.title ?? t.name,
        readOnly,
        version: '1',
        permissions: [t.permission],
        categories: [t.name.startsWith('spec.') ? 'spec' : t.name.startsWith('knowledge.') ? 'knowledge' : 'work'],
        async execute(args) {
          const parsed = t.inputSchema.safeParse(args);
          if (!parsed.success) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '工具参数不符合契约');
          const result = await t.execute(parsed.data as Record<string, unknown>, {
            orgId,
            principalId: actorId,
            actorDisplay,
            teamId,
            visibleTeamIds: [teamId],
            requestId,
            permissions: [t.permission],
            readOnlyMode: readOnly,
          });
          const output: unknown = t.outputSchema.parse(result);
          if (guardedReads.has(t.name)) {
            if (!opts.checkContent) throw new FasrunError(ErrorCodes.FORBIDDEN, '无法核验内容排除策略');
            await opts.checkContent(scope, t.name, parsed.data as Record<string, unknown>, output);
          }
          return output;
        },
      });
    }
    for (const row of await opts.repository.definitions(orgId)) {
      const definition = row.published;
      if (
        row.status === 'archived' ||
        !definition ||
        row.orgId !== orgId ||
        definition.teamId !== teamId ||
        definition.status !== 'published'
      )
        continue;
      const inspection = await runner.inspect(orgId, definition).catch(() => undefined);
      if (!inspection) continue;
      const permissions = new Set(['automation.manage', ...inspection.permissions]);
      let readOnly = true;
      for (const n of [definition, ...Object.values(inspection.children)].flatMap((d) => d.graph.nodes)) {
        if (n.kind !== 'step') continue;
        const step = opts.catalogs.stepCatalog.getStep(n.catalogKey, n.catalogVersion);
        // No explicit read permission is not proof of purity.
        if (!step?.requiredPermissions?.length || !step.requiredPermissions.every((p) => /\.(view|read|list)$/.test(p)))
          readOnly = false;
        for (const p of step?.requiredPermissions ?? []) permissions.add(p);
      }
      tools.push({
        source: 'workflow',
        name: 'workflow:' + definition.id,
        title: definition.name,
        version: Object.keys(inspection.children).length
          ? JSON.stringify(inspection.versions)
          : String(definition.version),
        categories: ['workflow'],
        requiresSecondApprover: [...permissions].some(requiresReview),
        permissions: [...permissions],
        readOnly,
        async execute(args) {
          const { run } = await runner.run({
            orgId,
            actorId,
            definition,
            pinnedVersions: inspection.versions,
            inputs: args,
          });
          return { id: run.id, status: run.status };
        },
      });
    }
    return tools;
  };
}
