import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { teamDashboardLayout as table } from '../infrastructure/schema/dashboard.js';

const payload = z.strictObject({
  layout: z
    .array(
      z.strictObject({
        id: z
          .string()
          .max(180)
          .regex(/^[\w.:-]+$/),
        wide: z.boolean(),
      }),
    )
    .max(100)
    .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length),
});
export function registerDashboardLayout(
  server: FastifyInstance,
  db: OrgScopedDatabaseService,
  audit: AuditService,
  access: (req: FastifyRequest, teamId: string, write: boolean) => Promise<boolean>,
) {
  const url = '/api/entry/v1/teams/:teamId/dashboard-layout';
  for (const method of ['GET', 'PUT'] as const) {
    const write = method === 'PUT';
    server.route({
      method,
      url,
      config: {
        fasrunAuth: { permission: 'authenticated', risk: { readOnly: !write, destructive: false, idempotent: true } },
      },
      async handler(req, reply) {
        const { teamId } = req.params as { teamId: string };
        const p = req.fasrunPrincipal!;
        if (p.serviceScope || !(await access(req, teamId, write)))
          return reply.code(403).send({ code: 'identity.forbidden' });
        const { orgId } = p,
          actorId = p.memberId ?? p.principalId;
        if (!write) {
          const [row] = await db.withOrg(orgId, (tx) =>
            tx
              .select({ layout: table.layout })
              .from(table)
              .where(and(eq(table.orgId, orgId), eq(table.teamId, teamId))),
          );
          return { layout: row?.layout ?? null };
        }
        const data = payload.safeParse(req.body);
        if (!data.success) return reply.code(422).send({ code: 'entry.invalid_layout' });
        const { layout } = data.data;
        await dashboardSettings(db, orgId).save(teamId, layout, actorId);
        await audit.record({ orgId, actorId, requestId: req.id }, 'entry.dashboard_layout_updated', {
          teamId,
          count: layout.length,
        });
        return { layout };
      },
    });
  }
}

export function dashboardSettings(db: OrgScopedDatabaseService, orgId: string) {
  return {
    list: () => db.withOrg(orgId, (tx) => tx.select().from(table).where(eq(table.orgId, orgId))),
    save: (teamId: string, layout: { id: string; wide: boolean }[], createdBy: string) =>
      db.withOrg(orgId, (tx) =>
        tx
          .insert(table)
          .values({ orgId, teamId, layout, createdBy, id: newId('tdl') })
          .onConflictDoUpdate({
            target: [table.orgId, table.teamId],
            set: { layout, updatedAt: new Date(), version: sql`${table.version}+1` },
          }),
      ),
  };
}
