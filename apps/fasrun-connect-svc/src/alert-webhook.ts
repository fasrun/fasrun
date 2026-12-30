import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { FastifyInstance } from 'fastify';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { ConnectStoreClient } from '@fasrun/plugin-connect-backend';

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
function text(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim().slice(0, 240) : '';
}
export function signedAlert(raw: Buffer, signature: unknown, secret: string) {
  if (!secret || typeof signature !== 'string' || !/^(?:sha256=)?[a-f0-9]{64}$/i.test(signature)) return;
  const digest = createHmac('sha256', secret).update(raw).digest();
  if (!timingSafeEqual(digest, Buffer.from(signature.slice(-64), 'hex'))) return;
  let payload;
  try {
    payload = record(JSON.parse(raw.toString('utf8')));
  } catch {
    return;
  }
  const data = record(payload.data),
    event = record(data.event ?? data.issue ?? payload.event ?? payload);
  const title = text(event.title ?? event.message),
    project = text(record(event.project).slug ?? event.project ?? payload.project_slug ?? payload.project);
  if (!title) return;
  const culprit = text(event.culprit),
    severity = text(event.severity ?? event.level).toLowerCase() || 'unknown';
  const priority = text(event.priority);
  const fp = event.fingerprint;
  const hash = (v: string) => createHash('sha256').update(v).digest('hex');
  const fingerprint = Array.isArray(fp)
    ? hash(JSON.stringify(fp))
    : text(fp) || text(event.groupID) || hash(JSON.stringify([project, culprit, title]));
  return {
    deliveryId: 'alert:' + hash(raw.toString('utf8')),
    payloadSummary: {
      proactiveSignal: true,
      title,
      project,
      culprit,
      severity,
      ...(priority ? { priority } : {}),
      fingerprint,
    },
  };
}

export function registerAlertWebhook(
  server: FastifyInstance,
  store: Pick<ConnectStoreClient, 'getIntegration' | 'submitInbox'>,
  resolve: (org: string, id: string) => Promise<string | undefined>,
) {
  server.register((app, _opts, done) => {
    app.removeAllContentTypeParsers();
    app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    app.post(
      '/webhooks/alert/:orgId/:integrationId',
      {
        bodyLimit: 524288,
        config: {
          fasrunAuth: {
            permission: 'public',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: '接收 HMAC 签名告警',
          },
        },
      },
      async (req, reply) => {
        const { orgId, integrationId } = req.params as { orgId: string; integrationId: string };
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(orgId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(integrationId))
          return reply.code(400).send();
        try {
          const i = await store.getIntegration(orgId, integrationId);
          if (
            !i ||
            i.id !== integrationId ||
            i.orgId !== orgId ||
            i.provider !== 'custom' ||
            i.config.provider !== 'alert' ||
            !i.config.teamId ||
            typeof i.config.repo !== 'string' ||
            !i.scope.includes(i.config.repo) ||
            i.disabledAt ||
            i.healthStatus !== 'healthy'
          )
            return reply.code(403).send();
          const alert = signedAlert(
            req.body as Buffer,
            req.headers['x-hub-signature-256'] ?? req.headers['sentry-hook-signature'],
            (await resolve(orgId, integrationId)) ?? '',
          );
          if (!alert || (i.config.project && i.config.project !== alert.payloadSummary.project))
            return reply.code(403).send();
          await store.submitInbox({
            orgId,
            integrationId,
            provider: 'custom',
            eventType: 'alert',
            deliveryId: alert.deliveryId,
            payloadSummary: { ...alert.payloadSummary, repo: i.config.repo },
          });
          return { ok: true };
        } catch (error) {
          if (error instanceof FasrunError && (error.code === ErrorCodes.FORBIDDEN || error.details['status'] === 403))
            return reply.code(403).send();
          throw error;
        }
      },
    );
    done();
  });
}
