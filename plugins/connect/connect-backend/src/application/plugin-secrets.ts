import { availableFeishu } from './plugin-references.js';
import { createHash } from 'node:crypto';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import type { AuditService } from '@fasrun/backend-plugin-api';
import type { EncryptedSecretEnvelopePayload, ExternalIntegration } from '@fasrun/plugin-connect-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createConnectStoreRepository } from '../infrastructure/connect-store-repository.js';
import { externalIntegration as integrations, integrationSecret as secrets } from '../infrastructure/schema/index.js';
import { CONNECT_INTERNAL_TOKEN_HEADER } from './internal-auth.js';

const ref = z
  .string()
  .regex(/^[a-zA-Z][a-zA-Z0-9_.:/-]{0,127}$/)
  .refine((v) => !v.toLowerCase().startsWith('feishu:'));
const registration = z
  .object({
    secretRef: ref,
    label: z.string().trim().min(1).max(120),
    secretValue: z
      .string()
      .min(1)
      .max(8192)
      .regex(/^[!-~]+$/),
    allowedDomains: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .max(253)
          .regex(/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z][a-z0-9-]*$/),
      )
      .max(32)
      .default([]),
  })
  .strict();
function references(items: readonly ExternalIntegration[]) {
  return items.flatMap((i) => {
    if (i.disabledAt || i.healthStatus !== 'healthy') return [];
    if (availableFeishu(i))
      return [
        {
          secretRef: 'feishu:' + i.id,
          label: '复用账号集成 · ' + i.name,
          kind: 'feishu_integration',
          allowedDomains: ['open.feishu.cn'],
          updatedAt: i.updatedAt,
          maskedHint: '••••',
        },
      ];
    const { kind, secretRef, label, allowedDomains, maskedHint } = i.config;
    if (
      i.provider !== 'custom' ||
      kind !== 'plugin_secret' ||
      !i.secretConfigured ||
      typeof secretRef !== 'string' ||
      typeof label !== 'string'
    )
      return [];
    return [
      {
        secretRef,
        label,
        kind,
        allowedDomains: Array.isArray(allowedDomains) ? (allowedDomains as string[]) : [],
        maskedHint: typeof maskedHint === 'string' ? maskedHint : '••••',
        updatedAt: i.updatedAt,
      },
    ];
  });
}
export function registerPluginSecretRoutes(
  server: FastifyInstance,
  options: {
    database: OrgScopedDatabaseService;
    audit: AuditService;
    gateway: string | undefined;
    internalToken: string | undefined;
    allow: (req: FastifyRequest) => Promise<boolean>;
  },
) {
  const { database, audit, gateway, internalToken } = options;
  const base = '/api/connect/v1/plugin-secrets';
  const config = (readOnly: boolean, destructive = false) =>
    ({
      fasrunAuth: {
        permission: 'authenticated',
        risk: { readOnly, destructive, idempotent: readOnly || destructive },
        summary: 'Manage gateway plugin credentials',
      },
    }) as const;
  async function mutate(
    orgId: string,
    secretRef: string,
    actor: string,
    input?: { label: string; allowedDomains: string[]; envelope: EncryptedSecretEnvelopePayload },
  ) {
    return database.withOrg(orgId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId + ':plugin-secrets'},0))`);
      const target = and(
        eq(integrations.orgId, orgId),
        eq(integrations.provider, 'custom'),
        sql`${integrations.config}->>'kind'='plugin_secret' AND ${integrations.config}->>'secretRef'=${secretRef}`,
      );
      const [row] = await tx.select().from(integrations).where(target);
      if (!input) {
        if (!row) return false;
        await tx.delete(secrets).where(and(eq(secrets.orgId, orgId), eq(secrets.integrationId, row.id)));
        // Preserve the foreign keys of previous webhook deliveries and tickets. A later
        // registration of this name must not inherit access to those historical rows.
        await tx
          .update(integrations)
          .set({
            name: 'retired:' + row.id,
            config: { kind: 'plugin_secret' },
            disabledAt: new Date(),
            healthStatus: 'disabled',
            updatedAt: new Date(),
            version: row.version + 1,
          })
          .where(target);
        return true;
      }
      const { label, allowedDomains, envelope } = input;
      const metadata = { kind: 'plugin_secret', secretRef, label, allowedDomains, maskedHint: '••••' };
      if (row) {
        const [changed] = await tx
          .update(secrets)
          .set({ ...envelope, version: sql`${secrets.version}+1`, updatedAt: new Date() })
          .where(
            and(eq(secrets.orgId, orgId), eq(secrets.integrationId, row.id), eq(secrets.secretKind, 'access_token')),
          )
          .returning({ id: secrets.id });
        if (!changed) throw Error('Missing credential envelope');
        await tx
          .update(integrations)
          .set({
            config: metadata,
            disabledAt: null,
            healthStatus: 'healthy',
            updatedAt: new Date(),
            version: row.version + 1,
          })
          .where(target);
      } else {
        const repo = createConnectStoreRepository({ ...database, withOrg: (_, fn) => fn(tx) });
        await repo.createIntegrationWithEnvelopes({
          orgId,
          provider: 'custom',
          name: 'plugin-secret:' + createHash('sha256').update(secretRef).digest('hex'),
          scope: [],
          config: metadata,
          healthStatus: 'healthy',
          createdBy: actor,
          envelopes: [envelope],
        });
      }
      return true;
    });
  }
  server.get(base, { config: config(true) }, async (req, reply) => {
    if (!(await options.allow(req))) return reply.code(403).send({ code: 'identity.forbidden' });
    const items = references(await createConnectStoreRepository(database).listIntegrations(req.fasrunPrincipal!.orgId));
    return { items, count: items.length };
  });
  server.post(base, { config: config(false) }, async (req, reply) => {
    if (!(await options.allow(req))) return reply.code(403).send({ code: 'identity.forbidden' });
    const parsed = registration.safeParse(req.body);
    if (!parsed.success)
      return reply
        .code(422)
        .send({ code: 'connect.invalid_plugin_secret', detail: '请检查凭据引用名、备注、密钥和域名' });
    const { orgId, principalId, memberId } = req.fasrunPrincipal!;
    const actorId = memberId ?? principalId;
    const { secretRef, label, allowedDomains, secretValue } = parsed.data;
    if (
      [secretRef, label, ...allowedDomains].some(
        (v) => v === secretValue || (secretValue.length >= 8 && v.includes(secretValue)),
      )
    )
      return reply.code(422).send({ code: 'connect.invalid_plugin_secret' });
    if (!gateway || !internalToken) return reply.code(503).send({ code: 'connect.gateway_unavailable' });
    const envelope = await fetch(new URL('/internal/connect/v1/plugins/seal', gateway), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken },
      body: JSON.stringify({ secretValue }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
      .then(async (res) => (res.ok ? ((await res.json()) as EncryptedSecretEnvelopePayload) : null))
      .catch(() => null);
    if (!envelope || envelope.secretKind !== 'access_token')
      return reply.code(502).send({ code: 'connect.gateway_unavailable' });
    await mutate(orgId, secretRef, actorId, { label, allowedDomains, envelope });
    await audit.record({ orgId, actorId, requestId: req.id }, 'connect.plugin_secret.upserted', {
      secretRef,
      label,
      allowedDomains,
    });
    return { secretRef, label, allowedDomains, kind: 'plugin_secret', maskedHint: '••••' };
  });
  server.delete(base + '/:secretRef', { config: config(false, true) }, async (req, reply) => {
    if (!(await options.allow(req))) return reply.code(403).send({ code: 'identity.forbidden' });
    const parsed = ref.safeParse((req.params as { secretRef: string }).secretRef);
    if (!parsed.success) return reply.code(422).send({ code: 'connect.invalid_plugin_secret' });
    const { orgId, memberId, principalId } = req.fasrunPrincipal!;
    const actorId = memberId ?? principalId;
    if (!(await mutate(orgId, parsed.data, actorId)))
      return reply.code(404).send({ code: 'connect.plugin_secret_not_found' });
    await audit.record({ orgId, actorId, requestId: req.id }, 'connect.plugin_secret.deleted', {
      secretRef: parsed.data,
    });
    return { deleted: true };
  });
}
