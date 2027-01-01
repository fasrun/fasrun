import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { inQuietHours, newId } from '@fasrun/contracts-core';
import { mandatoryDelivery, RoutingPolicySchema, type RoutingPolicy } from '@fasrun/plugin-entry-common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { notificationRoutingPolicy as t } from '../infrastructure/schema/index.js';

export function routeNotification(policies: RoutingPolicy[], topic: string, severity: string, now: Date) {
  if (mandatoryDelivery(topic)) return;
  for (const p of policies) {
    const rule = p.rules
      .filter(
        (r) =>
          (r.topic === '*' || topic === r.topic || topic.startsWith(r.topic + '.')) &&
          (r.severity === '*' || severity === r.severity),
      )
      .sort((a, b) => b.topic.length - a.topic.length || Number(a.severity === '*') - Number(b.severity === '*'))[0];
    if (inQuietHours(p.quietHours, now)) return { channels: ['in_app'] };
    if (rule) return { channels: rule.channels, chat: rule.channels.includes('feishu') ? p.dutyChatId : undefined };
  }
}
export function registerNotificationRouting(
  server: FastifyInstance,
  db: OrgScopedDatabaseService,
  audit: AuditService,
  manage: (req: FastifyRequest, team?: string) => Promise<boolean>,
  chatAllowed: (org: string, id: string) => Promise<boolean>,
) {
  async function load(org: string, team?: string | null) {
    const rows = await db.withOrg(org, (tx) =>
      tx
        .select()
        .from(t)
        .where(and(eq(t.orgId, org), inArray(t.scopeRef, team ? [team, org] : [org]))),
    );
    return rows.sort((a, b) => Number(a.scopeRef === org) - Number(b.scopeRef === org));
  }
  for (const method of ['GET', 'PUT'] as const)
    server.route({
      method,
      url: '/api/entry/v1/notification-routing/:scope',
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: method === 'GET', destructive: false, idempotent: true },
        },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal!;
        const { scope } = req.params as { scope: string },
          team = scope === 'organization' ? undefined : scope;
        if (p.serviceScope || scope === p.orgId || !(await manage(req, team))) return reply.code(403).send();
        const orgId = p.orgId,
          actorId = p.memberId ?? p.principalId,
          scopeRef = team ?? orgId;
        if (method === 'GET')
          return (await load(orgId, team)).find((r) => r.scopeRef === scopeRef)?.settings ?? { rules: [] };
        const settings = RoutingPolicySchema.safeParse(req.body).data;
        if (!settings || (settings.dutyChatId && (!team || !(await chatAllowed(orgId, settings.dutyChatId)))))
          return reply.code(422).send();
        await db.withOrg(orgId, (tx) =>
          tx
            .insert(t)
            .values({ orgId, scopeRef, settings, createdBy: actorId, id: newId('nrp') })
            .onConflictDoUpdate({
              target: [t.orgId, t.scopeRef],
              set: { settings, updatedAt: new Date(), version: sql`${t.version}+1` },
            }),
        );
        await audit.record({ orgId, actorId, requestId: req.id }, 'entry.notification_routing_updated', {
          scopeRef,
          count: settings.rules.length,
        });
        return settings;
      },
    });
  return async (org: string, team: string | null, topic: string, severity: string, now: Date) =>
    routeNotification(
      (await load(org, team)).map((r) => RoutingPolicySchema.parse(r.settings)),
      topic,
      severity,
      now,
    );
}
