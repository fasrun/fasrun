import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { PLATFORM_ORG_ID, FILTER_FIELDS, parseViewFilter, newId } from '@fasrun/contracts-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, desc, ne, sql, eq, or, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { savedView as t } from '../infrastructure/schema/index.js';
class ViewConflict extends Error {}
const target = z.enum(['works', 'audit']);
const fields = z
  .object({
    name: z.string().trim().min(1).max(80),
    filterAst: z.unknown(),
    sort: z.record(z.string(), z.enum(['asc', 'desc'])).optional(),
    isDefault: z.boolean().optional(),
  })
  .strict();
const create = fields.extend({ scope: z.enum(['team', 'personal']), teamId: z.string().min(1).optional(), target });
const project = ({ filterAstJson, sortJson, ...row }: typeof t.$inferSelect) => ({
  ...row,
  filterAst: filterAstJson,
  sort: sortJson,
});
export function registerSavedViews(
  server: FastifyInstance,
  db: OrgScopedDatabaseService,
  audit: AuditService,
  visible: (req: FastifyRequest) => Promise<string[]>,
  manage: (req: FastifyRequest, teamId: string) => Promise<boolean>,
) {
  const url = '/api/entry/v1/saved-views';
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE'] as const) {
    const byId = method === 'DELETE' || method === 'PATCH';
    server.route({
      method,
      url: url + (byId ? '/:id' : ''),
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          summary: method + ' scoped saved views',
          risk: { readOnly: method === 'GET', destructive: method === 'DELETE', idempotent: method !== 'POST' },
        },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal;
        if (!p || p.orgId === PLATFORM_ORG_ID || p.kind !== 'member' || p.serviceScope)
          return reply.code(403).send({ status: 403 });
        const { orgId } = p,
          actorId = p.memberId ?? p.principalId;
        const teams = await visible(req);
        const invalid = () => reply.code(422).send({ status: 422, code: 'entry.invalid_view' });
        const deny = () => reply.code(403).send({ status: 403 });
        if (method === 'GET') {
          const q = z.object({ target, teamId: z.string().min(1).optional() }).safeParse(req.query);
          if (!q.success) return invalid();
          const team =
            q.data.teamId ?? (req as FastifyRequest & { fasrunScope?: { teamId?: string | null } }).fasrunScope?.teamId;
          if (team && !teams.includes(team)) return deny();
          const rows = await db.withOrg(orgId, (tx) =>
            tx
              .select()
              .from(t)
              .where(
                and(
                  eq(t.orgId, orgId),
                  eq(t.target, q.data.target),
                  or(
                    and(eq(t.scope, 'personal'), eq(t.ownerMemberId, actorId)),
                    and(eq(t.scope, 'team'), inArray(t.teamId, team ? [team] : teams)),
                  ),
                ),
              )
              .orderBy(desc(t.isDefault), asc(t.createdAt), asc(t.id)),
          );
          return { items: rows.map(project) };
        }
        const id = byId ? (req.params as { id: string }).id : newId('svw');
        const where = and(eq(t.orgId, orgId), eq(t.id, id));
        const old = byId ? (await db.withOrg(orgId, (tx) => tx.select().from(t).where(where)))[0] : undefined;
        if (byId && !old) return reply.code(404).send({ status: 404 });
        const input = create.safeParse(req.body);
        const scope = old?.scope ?? input.data?.scope;
        const teamId = old?.teamId ?? input.data?.teamId ?? '';
        const resource = target.safeParse(old?.target ?? input.data?.target);
        if (!scope || !resource.success) return invalid();
        if (scope === 'team') {
          if (!teamId || !teams.includes(teamId) || !(await manage(req, teamId))) return deny();
        } else if (teamId || (old && old.ownerMemberId !== actorId)) return deny();
        const current = and(where, old ? eq(t.version, old.version) : undefined);
        const save = async () => {
          if (method === 'DELETE') return db.withOrg(orgId, (tx) => tx.delete(t).where(current).returning());
          const patch = old ? fields.partial().safeParse(req.body).data : input.data;
          if (!patch) return;
          const sortJson = patch.sort ?? old?.sortJson ?? {};
          if (Object.keys(sortJson).some((k) => !(FILTER_FIELDS[resource.data] as readonly string[]).includes(k)))
            return;
          let filterAstJson;
          try {
            filterAstJson = parseViewFilter(
              patch.filterAst === undefined ? old?.filterAstJson : patch.filterAst,
              resource.data,
            );
          } catch {
            return;
          }
          const values = {
            name: patch.name ?? old!.name,
            sortJson,
            filterAstJson,
            isDefault: patch.isDefault ?? old?.isDefault ?? false,
            updatedAt: new Date(),
          };
          return db.withOrg(orgId, async (tx) => {
            if (patch.isDefault) {
              const owner = scope === 'personal' ? actorId : teamId;
              const bucket = JSON.stringify([orgId, resource.data, scope, owner]);
              await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${bucket},0))`);
              await tx
                .update(t)
                .set({ isDefault: false, version: sql`${t.version}+1`, updatedAt: values.updatedAt })
                .where(
                  and(
                    eq(t.orgId, orgId),
                    eq(t.target, resource.data),
                    eq(t.scope, scope),
                    eq(scope === 'personal' ? t.ownerMemberId : t.teamId, owner),
                    eq(t.isDefault, true),
                    ne(t.id, id),
                  ),
                );
            }
            const result = old
              ? await tx
                  .update(t)
                  .set({ ...values, version: old.version + 1 })
                  .where(current)
                  .returning()
              : await tx
                  .insert(t)
                  .values({
                    ...values,
                    id,
                    orgId,
                    teamId,
                    scope,
                    target: resource.data,
                    ownerMemberId: actorId,
                    createdBy: actorId,
                  })
                  .returning();
            if (!result.length) throw new ViewConflict();
            return result;
          });
        };
        const result = await save().catch((error: unknown) => {
          if (error instanceof ViewConflict) return [];
          throw error;
        });
        if (!result) return invalid();
        if (!result[0]) return reply.code(409).send({ status: 409 });
        await audit.record(
          { orgId, actorId, requestId: req.id },
          'entry.saved_view.' + { POST: 'created', PATCH: 'updated', DELETE: 'deleted' }[method],
          { id, scope, target: resource.data, teamId },
        );
        return method === 'DELETE' ? { deleted: true } : project(result[0]);
      },
    });
  }
}
