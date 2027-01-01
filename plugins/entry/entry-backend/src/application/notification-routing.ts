import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { inQuietHours, newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { z } from 'zod';
import {
  defaultNotificationChannels,
  normalizeNotificationEventType,
  mandatoryDelivery,
  RoutingPolicySchema,
  type RoutingPolicy,
} from '@fasrun/plugin-entry-common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { notificationRoutingPolicy as t } from '../infrastructure/schema/index.js';

function decide(policies: RoutingPolicy[], topic: string, severity: string, now: Date) {
  const mandatory = mandatoryDelivery(topic);
  const defaults = defaultNotificationChannels(mandatory ? topic : normalizeNotificationEventType(topic)).map((c) =>
    c === 'workbench' ? 'in_app' : c,
  );
  if (mandatory)
    return {
      index: -1,
      mandatory,
      inQuietHours: policies.some((p) => inQuietHours(p.quietHours, now)),
      channels: defaults,
      explanation: '强制安全通知不受静默或渠道关闭影响，保留站内与邮件通知。',
    };
  for (const [index, p] of policies.entries()) {
    const rule = p.rules
      .filter(
        (r) =>
          (r.topic === '*' || topic === r.topic || topic.startsWith(r.topic + '.')) &&
          (r.severity === '*' || severity === r.severity),
      )
      .sort((a, b) => b.topic.length - a.topic.length || Number(a.severity === '*') - Number(b.severity === '*'))[0];
    const quiet = inQuietHours(p.quietHours, now);
    if (quiet || rule)
      return {
        index,
        mandatory,
        inQuietHours: quiet,
        channels: quiet ? ['in_app'] : rule!.channels,
        ...(rule ? { matchedRule: rule } : {}),
        ...(!quiet && rule?.channels.includes('feishu') && p.dutyChatId ? { dutyChatId: p.dutyChatId } : {}),
        explanation: quiet
          ? '处于静默时段，仅保留站内通知。'
          : '按匹配规则选择渠道，实际送达还取决于成员偏好和渠道可用性。',
      };
  }
  return {
    index: -1,
    mandatory,
    inQuietHours: false,
    channels: defaults,
    explanation: '未命中路由，使用系统默认渠道。',
  };
}
export function routeNotification(policies: RoutingPolicy[], topic: string, severity: string, now: Date) {
  const result = decide(policies, topic, severity, now);
  if (result.index < 0) return;
  return { channels: result.channels, chat: 'dutyChatId' in result ? result.dutyChatId : undefined };
}
export function simulateNotification(
  rows: { scopeRef: string; settings: unknown }[],
  org: string,
  topic: string,
  severity: string,
  now: Date,
) {
  const { index, ...decision } = decide(
    rows.map((r) => RoutingPolicySchema.parse(r.settings)),
    topic,
    severity,
    now,
  );
  return {
    ...decision,
    matchedScope: decision.mandatory
      ? 'mandatory'
      : index < 0
        ? 'default'
        : rows[index]?.scopeRef === org
          ? 'organization'
          : 'team',
  };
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
  server.post(
    '/api/entry/v1/notification-routing/:scope/simulate',
    {
      config: {
        fasrunAuth: { permission: 'authenticated', risk: { readOnly: true, destructive: false, idempotent: true } },
      },
    },
    async (req, reply) => {
      const p = req.fasrunPrincipal,
        { scope } = req.params as { scope: string },
        team = scope === 'organization' ? undefined : scope;
      if (
        !p ||
        p.serviceScope ||
        p.kind !== 'member' ||
        p.orgId === PLATFORM_ORG_ID ||
        scope === p.orgId ||
        !(await manage(req, team))
      )
        return reply.code(403).send();
      const input = z
        .strictObject({
          topic: z.string().regex(/^[a-z][a-z0-9_.-]{0,100}$/),
          severity: z.enum(['info', 'warning', 'error']),
          atIso: z.iso.datetime({ offset: true }).optional(),
        })
        .safeParse(req.body).data;
      if (!input) return reply.code(422).send();
      return simulateNotification(
        await load(p.orgId, team),
        p.orgId,
        input.topic,
        input.severity,
        input.atIso ? new Date(input.atIso) : new Date(),
      );
    },
  );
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
        const p = req.fasrunPrincipal;
        const { scope } = req.params as { scope: string },
          team = scope === 'organization' ? undefined : scope;
        if (
          !p ||
          p.serviceScope ||
          p.kind !== 'member' ||
          p.orgId === PLATFORM_ORG_ID ||
          scope === p.orgId ||
          !(await manage(req, team))
        )
          return reply.code(403).send();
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
