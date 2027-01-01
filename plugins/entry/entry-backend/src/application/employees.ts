import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, PLATFORM_ORG_ID, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  ASSISTANT_PERSONAS,
  CreateAssistantEmployeeSchema,
  CustomAssistantEmployeeSchema,
  UpdateAssistantEmployeeSchema,
  type CustomAssistantEmployee,
} from '@fasrun/plugin-entry-common';
import { assistantEmployee as t } from '../infrastructure/schema/personas.js';
import { createAssistantToolBus, type ToolScope } from './assistant-tool-bus.js';
import type { CreateContextAssistantServiceOptions } from './assistant-service.js';

function parse(row: typeof t.$inferSelect) {
  const {
    id,
    version,
    slug,
    name,
    description,
    enabled,
    readOnlyOnly,
    model,
    allowedToolNames,
    skillPolicies,
    recommendedPages,
    shortcutTasks,
    visibleTeamIds,
    instructions,
  } = row;
  return CustomAssistantEmployeeSchema.parse({
    id,
    version,
    slug,
    name,
    description,
    enabled,
    readOnlyOnly,
    model,
    allowedToolNames,
    skillPolicies,
    recommendedPages,
    shortcutTasks,
    visibleTeamIds,
    instructions,
  });
}
export function employeeDirectory(db: OrgScopedDatabaseService) {
  const list = (org: string) =>
    db.withOrg(org, async (tx) => (await tx.select().from(t).where(eq(t.orgId, org))).map(parse));
  async function load(org: string, team: string, id: string) {
    const row = await db.withOrg(
      org,
      async (tx) =>
        (
          await tx
            .select()
            .from(t)
            .where(and(eq(t.orgId, org), eq(t.id, id)))
        )[0],
    );
    const item = row && parse(row);
    if (
      !item?.enabled ||
      org === PLATFORM_ORG_ID ||
      !team ||
      team === org ||
      (item.visibleTeamIds.length && !item.visibleTeamIds.includes(team))
    )
      throw new FasrunError(ErrorCodes.FORBIDDEN, '员工不在当前团队范围');
    return item;
  }
  return { list, load };
}
export function validSkills(
  employee: Pick<CustomAssistantEmployee, 'allowedToolNames' | 'skillPolicies' | 'readOnlyOnly' | 'shortcutTasks'>,
  tools: readonly { name: string; readOnly: boolean; requiresSecondApprover: boolean }[],
) {
  const names = new Set(employee.allowedToolNames);
  if (
    Object.keys(employee.skillPolicies).some((n) => !names.has(n)) ||
    employee.shortcutTasks.some((t) => t.toolHint && !names.has(t.toolHint))
  )
    return false;
  return [...names].every((n) => {
    const tool = tools.find((x) => x.name === n);
    return (
      !!tool &&
      ((tool.readOnly && !tool.requiresSecondApprover) ||
        (!employee.readOnlyOnly && employee.skillPolicies[n] !== 'allow'))
    );
  });
}
export function registerEmployees(
  app: FastifyInstance,
  db: OrgScopedDatabaseService,
  opts: CreateContextAssistantServiceOptions,
  manage: (req: FastifyRequest) => Promise<boolean>,
) {
  const dir = employeeDirectory(db),
    bus = createAssistantToolBus(opts);
  const base = '/api/entry/v1/assistant/';
  for (const action of ['employees', 'tools/catalog'] as const)
    for (const method of action === 'employees' ? (['GET', 'POST', 'PATCH', 'DELETE'] as const) : (['GET'] as const)) {
      const write = method !== 'GET';
      app.route({
        method,
        url: base + action + (['PATCH', 'DELETE'].includes(method) ? '/:id' : ''),
        config: {
          fasrunAuth: {
            permission: 'authenticated',
            risk: { readOnly: !write, idempotent: !write, destructive: method === 'DELETE' },
          },
        },
        async handler(req, reply) {
          const p = req.fasrunPrincipal!,
            org = p.orgId,
            actorId = p.memberId ?? p.principalId;
          const admin = await manage(req);
          const query = req.query as { teamId?: string; page?: string };
          const selected = (req as FastifyRequest & { fasrunScope?: { teamId?: string } }).fasrunScope?.teamId;
          if (
            org === PLATFORM_ORG_ID ||
            p.serviceScope ||
            p.scopes ||
            (write && !admin) ||
            (selected && query.teamId && selected !== query.teamId)
          )
            return reply.code(403).send();
          const team = selected ?? query.teamId ?? (await opts.resolveMemberTeamId?.(org, actorId)) ?? '';
          if (team) await opts.assertTeamAccess?.(org, actorId, team);
          const scope: ToolScope = {
            orgId: org,
            teamId: team,
            actorId,
            actorDisplay: actorId,
            personaId: 'general',
            requestId: req.id,
          };
          if (action === 'tools/catalog') return { items: await bus.listToolSpecs(scope) };
          const records = await dir.list(org);
          if (!write) {
            const settings = await opts.personas?.organization(org),
              overrides = team ? await opts.personas?.team(org, team) : undefined;
            const applies = (x: { pages: string[] }) =>
              !query.page || !x.pages.length || x.pages.includes(query.page.split(/[?#]/)[0]!);
            const items: unknown[] = [];
            for (const persona of ASSISTANT_PERSONAS) {
              const id = persona.id;
              if (id !== 'general' && settings?.[id]?.enabled === false) continue;
              if (
                persona.requiredPermission &&
                !(
                  await opts.authorize({
                    orgId: org,
                    memberId: actorId,
                    permission: persona.requiredPermission,
                    ...(team ? { teamId: team } : {}),
                  })
                ).allowed
              )
                continue;
              const tasks = [
                ...persona.shortcutTasks,
                ...(id !== 'general' ? (overrides?.[id]?.shortcutTasks ?? []) : []),
              ];
              items.push({
                ...persona,
                shortcutTasks: [...new Map(tasks.map((t) => [t.id, t])).values()].filter(applies),
              });
            }
            for (const employee of records) {
              if (
                (!employee.enabled && !admin) ||
                (employee.visibleTeamIds.length && !employee.visibleTeamIds.includes(team))
              )
                continue;
              const { id, name, description, recommendedPages, readOnlyOnly } = employee;
              items.push({
                ...(admin ? employee : { id, name, description, recommendedPages, readOnlyOnly }),
                shortcutTasks: employee.shortcutTasks.filter(applies),
              });
            }
            return { items };
          }
          const id = method === 'POST' ? newId('aem') : (req.params as { id: string }).id;
          const old = records.find((r) => r.id === id);
          if (!old && method !== 'POST') return reply.code(404).send();
          const ctx = { orgId: org, actorId, requestId: req.id };
          const where = and(eq(t.orgId, org), eq(t.id, id), eq(t.version, old?.version ?? 0));
          if (method === 'DELETE') {
            const deleted = await db.withOrg(org, (tx) => tx.delete(t).where(where).returning({ id: t.id }));
            if (!deleted.length) return reply.code(409).send();
            await opts.audit.record(ctx, 'entry.assistant_employee_deleted', { employeeId: id });
            return { deleted: true };
          }
          const patch = UpdateAssistantEmployeeSchema.safeParse(req.body);
          if (!patch.success) return reply.code(422).send();
          // Merge the raw, strictly validated PATCH to avoid injecting schema defaults.
          const parsed = old
            ? CustomAssistantEmployeeSchema.safeParse({ ...old, ...(req.body as object) })
            : CreateAssistantEmployeeSchema.safeParse(req.body);
          if (!parsed.success) return reply.code(422).send();
          const employee = parsed.data;
          for (const target of employee.visibleTeamIds) await opts.assertTeamAccess?.(org, actorId, target);
          const targets = employee.visibleTeamIds.length ? employee.visibleTeamIds : [team];
          for (const teamId of targets)
            if (!validSkills(employee, await bus.listToolSpecs({ ...scope, teamId })))
              return reply.code(422).send({ code: 'entry.invalid_skill_policy' });
          const values = { ...employee, version: (old?.version ?? 0) + 1, updatedAt: new Date() };
          const rows = await db.withOrg(org, (tx) =>
            old
              ? tx.update(t).set(values).where(where).returning()
              : tx
                  .insert(t)
                  .values({ ...values, id, orgId: org, createdBy: actorId })
                  .onConflictDoNothing()
                  .returning(),
          );
          if (!rows[0]) return reply.code(409).send();
          await opts.audit.record(ctx, old ? 'entry.assistant_employee_updated' : 'entry.assistant_employee_created', {
            employeeId: id,
            version: values.version,
          });
          return parse(rows[0]);
        },
      });
    }
}
