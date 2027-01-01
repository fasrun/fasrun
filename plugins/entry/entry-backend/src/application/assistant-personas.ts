import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { ASSISTANT_PERSONAS, OrganizationPersonasSchema, TeamPersonasSchema } from '@fasrun/plugin-entry-common';
import { eq, and, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { assistantPersonaSetting as table } from '../infrastructure/schema/personas.js';
export function registerAssistantPersonas(
  server: FastifyInstance,
  db: OrgScopedDatabaseService,
  audit: AuditService,
  manage: (req: FastifyRequest, team?: string) => Promise<boolean>,
) {
  async function load(orgId: string, scopeRef: string) {
    const [row] = await db.withOrg(orgId, (tx) =>
      tx
        .select({ settings: table.settings })
        .from(table)
        .where(and(eq(table.orgId, orgId), eq(table.scopeRef, scopeRef))),
    );
    return row?.settings ?? {};
  }
  async function organization(org: string) {
    return OrganizationPersonasSchema.parse(await load(org, org));
  }
  async function team(org: string, id: string) {
    return TeamPersonasSchema.parse(await load(org, id));
  }
  const url = '/api/entry/v1/assistant/personas';
  server.get(
    url,
    {
      config: {
        fasrunAuth: { permission: 'authenticated', risk: { readOnly: true, destructive: false, idempotent: true } },
      },
    },
    async (req) => {
      const settings = await organization(req.fasrunPrincipal!.orgId);
      return {
        enabled: ASSISTANT_PERSONAS.filter((p) => p.id === 'general' || settings[p.id]?.enabled !== false).map(
          (p) => p.id,
        ),
      };
    },
  );
  for (const method of ['GET', 'PUT'] as const) {
    const write = method === 'PUT';
    server.route({
      method,
      url: url + '/settings/:scope',
      config: {
        fasrunAuth: { permission: 'authenticated', risk: { readOnly: !write, destructive: false, idempotent: true } },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal!;
        const { scope } = req.params as { scope: string };
        const id = scope === 'organization' ? undefined : scope;
        if (p.serviceScope || id === p.orgId || !(await manage(req, id))) return reply.code(403).send();
        const { orgId } = p,
          scopeRef = id ?? orgId,
          actorId = p.memberId ?? p.principalId;
        if (!write) return load(orgId, scopeRef);
        const parsed = (id ? TeamPersonasSchema : OrganizationPersonasSchema).safeParse(req.body);
        if (!parsed.success) return reply.code(422).send();
        const settings = parsed.data;
        await db.withOrg(orgId, (tx) =>
          tx
            .insert(table)
            .values({ id: newId('aps'), orgId, scopeRef, settings, createdBy: actorId })
            .onConflictDoUpdate({
              target: [table.orgId, table.scopeRef],
              set: { settings, updatedAt: new Date(), version: sql`${table.version}+1` },
            }),
        );
        await audit.record({ orgId, actorId, requestId: req.id }, 'entry.assistant_personas_updated', {
          scopeRef,
          personas: Object.keys(settings),
        });
        return settings;
      },
    });
  }
  return { organization, team };
}
