import { it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import { registerConnectAdminRoutes } from './connect-admin-routes.js';
import { registerConnectStoreInternalRoutes } from './connect-store-service.js';
it('re-enters the authenticated inbox pipeline only after claiming a failed delivery in its tenant', async () => {
  const server = Fastify();
  let org = 'org';
  server.addHook('onRequest', (req, _reply, done) => {
    req.fasrunPrincipal = { principalId: 'm', kind: 'member', orgId: org };
    done();
  });
  const row = {
    orgId: 'org',
    integrationId: 'integration',
    provider: 'custom',
    eventType: 'alert',
    deliveryId: 'delivery',
    status: 'received',
    id: 'id',
    payloadSummary: { proactiveSignal: true, token: 'sensitive', replayEnvelope: undefined as unknown },
  };
  const inbox = {
    tryInsertInboxDelivery: () => Promise.resolve({ inserted: true, inboxId: 'id' }),
    markInboxProcessed: () => {
      row.status = 'processed';
      return Promise.resolve();
    },
    markFailed: (_: string, _id: string, envelope: unknown) => {
      row.status = 'failed';
      if (envelope) row.payloadSummary.replayEnvelope = envelope;
      return Promise.resolve();
    },
    listFailed: () => Promise.resolve([row]),
    claimFailed: (tenant: string) => {
      if (row.orgId !== tenant || row.status !== 'failed') return Promise.resolve();
      row.status = 'received';
      return Promise.resolve(row);
    },
  };
  const issue = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue('accepted');
  const audit = { record: vi.fn() };
  let replayInbox: ((tenant: string, id: string) => Promise<boolean>) | undefined;
  registerConnectStoreInternalRoutes(server, {
    internalToken: 'server-only',
    audit,
    inboxRepository: inbox,
    dataRef: { write: vi.fn() },
    events: {},
    repository: { findIntegrationById: () => Promise.resolve({ orgId: 'org' }) },
    onIssue: issue,
    installReplay: (fn: typeof replayInbox) => {
      replayInbox = fn;
    },
  } as never);
  registerConnectAdminRoutes(server, {
    inbox,
    management: { audit },
    replayInbox,
    mcpClientRegistryService: {},
  } as never);
  const res = await server.inject({
    url: '/internal/connect/v1/inbox',
    method: 'POST',
    payload: row,
    headers: { 'x-fasrun-internal-token': 'server-only' },
  });
  expect(res.statusCode).toBe(500);
  expect(row.status).toBe('failed');
  expect(JSON.stringify(row.payloadSummary.replayEnvelope)).not.toContain('sensitive');
  const dead = await server.inject({ url: '/webhook-inbox/dead-letters' });
  expect(dead.body).not.toMatch(/sensitive|ciphertext|replayEnvelope/);
  expect(dead.json<{ items: unknown[] }>().items).toHaveLength(1);
  const retry = () => server.inject({ url: '/webhook-inbox/id/replay', method: 'POST' });
  org = 'other';
  expect((await retry()).statusCode).toBe(409);
  org = 'org';
  issue.mockRejectedValueOnce(Error('offline'));
  expect((await retry()).statusCode).toBeGreaterThanOrEqual(500);
  expect(audit.record).toHaveBeenCalledWith(expect.anything(), 'connect.webhook_inbox.replay_failed', {
    inboxId: 'id',
  });
  expect((await retry()).statusCode).toBe(200);
  expect((await retry()).statusCode).toBe(409);
  expect(issue).toHaveBeenCalledTimes(3);
  expect(audit.record).toHaveBeenCalledWith(expect.anything(), 'connect.webhook_inbox.replayed', { inboxId: 'id' });
  await server.close();
});
