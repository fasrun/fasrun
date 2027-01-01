import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { newId, PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { notificationTemplateOverride as t } from '../infrastructure/schema/index.js';
import {
  notificationDefaults,
  notificationScenarios,
  notificationVariables,
  renderOverride,
} from './email-templates.js';

const key = z.strictObject({
  channel: z.enum(['email', 'feishu']),
  scenario: z.enum(notificationScenarios),
  locale: z.enum(['zh-CN', 'zh-TW', 'en']),
});
type Key = z.infer<typeof key>;
const valid = (s: string) =>
  !/[{}]/.test(
    s.replace(/\{\{([a-z]+)\}\}/g, (full: string, k: string) =>
      notificationVariables.some((name) => name === k) ? '' : full,
    ),
  );
const template = key.extend({
  subjectTemplate: z
    .string()
    .trim()
    .min(1)
    .max(240)
    .regex(/^[^\r\n]+$/)
    .refine(valid),
  bodyTemplate: z.string().trim().min(1).max(4000).refine(valid),
  enabled: z.boolean().default(true),
});
const preview = template.extend({
  vars: z
    .record(
      z.string().refine((k) => notificationVariables.some((n) => n === k)),
      z.union([z.string().max(240), z.number()]),
    )
    .default({}),
});
const where = (org: string, k: Key) =>
  and(eq(t.orgId, org), eq(t.channel, k.channel), eq(t.locale, k.locale), eq(t.scenario, k.scenario));

export async function loadNotificationTemplate(db: OrgScopedDatabaseService, org: string, k: Key) {
  try {
    const [row] = await db.withOrg(org, (tx) =>
      tx
        .select()
        .from(t)
        .where(and(where(org, k), eq(t.enabled, true)))
        .limit(1),
    );
    if (row)
      return template.safeParse({ ...k, subjectTemplate: row.subjectTemplate, bodyTemplate: row.bodyTemplate }).data;
  } catch {
    /* Notification delivery must remain available during rolling upgrades. */
  }
  return undefined;
}
export function registerNotificationTemplates(
  server: FastifyInstance,
  db: OrgScopedDatabaseService,
  audit: AuditService,
  manage: (req: FastifyRequest) => Promise<boolean>,
) {
  for (const method of ['GET', 'PUT', 'DELETE', 'POST'] as const) {
    const readOnly = method === 'GET' || method === 'POST';
    server.route({
      method,
      url: '/api/entry/v1/notification-templates' + (method === 'POST' ? '/preview' : ''),
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          scopeMode: 'organization',
          risk: { readOnly, destructive: method === 'DELETE', idempotent: true },
        },
      },
      async handler(req, reply) {
        const p = req.fasrunPrincipal;
        if (!p || p.serviceScope || p.kind !== 'member' || p.orgId === PLATFORM_ORG_ID || !(await manage(req)))
          return reply.code(403).send();
        const { orgId } = p,
          actorId = p.memberId ?? p.principalId;
        if (method === 'GET') {
          const rows = await db.withOrg(orgId, (tx) => tx.select().from(t).where(eq(t.orgId, orgId)));
          const items = [];
          for (const channel of key.shape.channel.options)
            for (const scenario of notificationScenarios)
              for (const locale of key.shape.locale.options) {
                const defaults = notificationDefaults(scenario, locale, channel);
                const row = rows.find((r) => r.channel === channel && r.scenario === scenario && r.locale === locale);
                items.push({
                  channel,
                  scenario,
                  locale,
                  defaults,
                  overridden: !!row,
                  enabled: row?.enabled ?? true,
                  subjectTemplate: row?.subjectTemplate ?? defaults.subjectTemplate,
                  bodyTemplate: row?.bodyTemplate ?? defaults.bodyTemplate,
                });
              }
          return { items, variables: notificationVariables };
        }
        if (method === 'POST') {
          const data = preview.safeParse(req.body).data;
          if (!data) return reply.code(422).send();
          return renderOverride(
            data,
            {
              title: notificationDefaults(data.scenario, data.locale, 'email').bodyTemplate,
              organization: '示例组织',
              reference: 'WRK-101',
              count: 1,
              scenario: data.scenario,
              ...data.vars,
            },
            data.channel === 'email',
          );
        }
        const k = method === 'DELETE' ? key.safeParse(req.query).data : template.safeParse(req.body).data;
        if (!k) return reply.code(422).send();
        const { channel, scenario, locale } = k;
        if (method === 'PUT') {
          const { subjectTemplate, bodyTemplate, enabled } = template.parse(req.body);
          await db.withOrg(orgId, (tx) =>
            tx
              .insert(t)
              .values({ ...k, subjectTemplate, bodyTemplate, enabled, orgId, id: newId('nto'), createdBy: actorId })
              .onConflictDoUpdate({
                target: [t.orgId, t.channel, t.scenario, t.locale],
                set: { subjectTemplate, bodyTemplate, enabled, updatedAt: new Date(), version: sql`${t.version}+1` },
              }),
          );
        } else await db.withOrg(orgId, (tx) => tx.delete(t).where(where(orgId, k)));
        await audit.record({ orgId, actorId, requestId: req.id }, 'entry.notification_template_updated', {
          channel,
          scenario,
          locale,
          reset: method === 'DELETE',
        });
        return { ok: true };
      },
    });
  }
}
