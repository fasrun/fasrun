import { createHash, timingSafeEqual } from 'node:crypto';
import { redactSecretString } from '@fasrun/contracts-core';
import { matchesIntegrationScope, type ExternalIntegration } from '@fasrun/plugin-connect-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { decryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';
import type { ConnectStoreClient } from './connect-gateway-service.js';

const event = z.object({
  object_kind: z.enum(['merge_request', 'issue']),
  project: z.object({ web_url: z.string().url() }),
  object_attributes: z.object({
    iid: z.number().int().positive(),
    action: z.string().regex(/^[a-z_]{1,40}$/),
    title: z.string().optional(),
    description: z.string().nullish(),
    author_id: z.number().optional(),
    state: z.string().optional(),
    updated_at: z.string().max(64).optional(),
  }),
});
const digest = (value: string) => createHash('sha256').update(value).digest();
export function registerGitlabWebhook(
  server: FastifyInstance,
  store: Pick<ConnectStoreClient, 'listIntegrations' | 'listEnvelopes' | 'submitInbox'>,
  keyring: MasterKeyring,
) {
  // Authenticate headers before Fastify parses potentially malformed or unsupported event bodies.
  const verified = new WeakMap<FastifyRequest, ExternalIntegration[]>();
  server.post(
    '/webhooks/gitlab/:orgId',
    {
      bodyLimit: 524288,
      config: { fasrunAuth: { permission: 'public', risk: { readOnly: false, destructive: false, idempotent: true } } },
      async onRequest(req, reply) {
        const supplied = req.headers['x-gitlab-token'];
        const { orgId } = req.params as { orgId: string };
        if (typeof supplied !== 'string' || !supplied || !/^org_[0-9A-HJKMNP-TV-Z]{26}$/.test(orgId))
          return reply.code(401).send();
        const authenticated: ExternalIntegration[] = [];
        for (const item of await store.listIntegrations(orgId).catch(() => [])) {
          if (
            item.orgId !== orgId ||
            item.disabledAt ||
            item.healthStatus === 'disabled' ||
            item.provider !== 'gitlab' ||
            item.config.kind === 'plugin_secret'
          )
            continue;
          try {
            const secret = (await store.listEnvelopes(orgId, item.id)).find(
              (e) => e.secretKind === 'webhook_secret' && e.orgId === orgId && e.integrationId === item.id,
            );
            if (secret && timingSafeEqual(digest(supplied), digest(decryptSecretEnvelope(keyring, secret))))
              authenticated.push(item);
          } catch {
            continue;
          }
        }
        if (!authenticated.length) return reply.code(401).send();
        verified.set(req, authenticated);
      },
    },
    async (req, reply) => {
      const supplied = req.headers['x-gitlab-token'] as string;
      const kind = z.object({ object_kind: z.string().min(1) }).safeParse(req.body).data?.object_kind;
      if (kind && kind !== 'issue' && kind !== 'merge_request') return { ignored: true };
      const payload = event.safeParse(req.body).data;
      if (!payload) return reply.code(400).send();
      const url = new URL(payload.project.web_url);
      if (url.protocol !== 'https:' || url.username || url.password) return reply.code(401).send();
      const repo = url.host + url.pathname.replace(/\/+$/, '');
      for (const item of verified.get(req) ?? []) {
        if (!matchesIntegrationScope(item.scope, repo)) continue;
        const orgId = item.orgId;
        const clean = (s: string) => redactSecretString(s.replaceAll(supplied, '[REDACTED]'));
        const { title, description, author_id, state } = payload.object_attributes;
        const { iid, action, updated_at } = payload.object_attributes;
        const delivery = req.headers['x-gitlab-event-uuid'] || JSON.stringify(payload);
        await store.submitInbox({
          orgId,
          integrationId: item.id,
          provider: 'gitlab',
          eventType: payload.object_kind,
          action,
          deliveryId: 'gitlab:' + digest(JSON.stringify([item.id, delivery])).toString('hex'),
          workItem: {
            repo,
            externalId: payload.object_kind + ':' + iid,
            externalNumber: iid,
            kind: payload.object_kind === 'issue' ? 'issue' : 'pull_request',
            state:
              state === 'merged' || action === 'merge'
                ? 'merged'
                : state === 'closed' || action === 'close'
                  ? 'closed'
                  : 'open',
            title: clean(title || payload.object_kind + ' #' + iid).slice(0, 480),
            bodyText: clean(description ?? title ?? '').slice(0, 16000),
            authorExternalId: String(author_id ?? 'gitlab'),
            assignees: [],
            labels: [],
          },
          payloadSummary: { repo, iid, action, updatedAt: clean(updated_at ?? '') },
        });
        return { ok: true };
      }
      return reply.code(401).send();
    },
  );
}
