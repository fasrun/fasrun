// Unit tests for external checks, rich-media DataRef isolation, and CloudEvents 1.0 HMAC webhook retries (SF-9 T005, R-connect-009, TC-EXT-001, TC-EXT-002).
import { randomBytes } from 'node:crypto';
import type { AuditService, DataRefService } from '@fasrun/backend-plugin-api';
import { createDataRefService, createLocalFileStorage } from '@fasrun/backend-defaults';
import { FasrunError, newId } from '@fasrun/contracts-core';
import {
  CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
  type EncryptedSecretEnvelopePayload,
  type WebhookDeliveryRecord,
  type WebhookSubscriptionRecord,
} from '@fasrun/plugin-connect-common';
import { createExternalCheckSimulator, createWebhookReceiverStub } from '@fasrun/test-utils';
import Fastify from 'fastify';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  StoredWebhookSubscriptionWithEnvelope,
  WebhookSubscriptionRepository,
} from '../infrastructure/webhook-subscription-repository.js';
import { registerConnectExtensibilityRoutes } from './connect-extensibility-routes.js';
import { parseMasterKeyring } from './envelope-crypto.js';
import {
  createExternalCheckService,
  createHttpExternalCheckAdapter,
  registerExternalCheckInternalRoutes,
} from './external-check-service.js';
import { CONNECT_INTERNAL_TOKEN_HEADER } from './internal-auth.js';
import { extractRichMediaFromText, persistRichMediaAttachments } from './rich-media-isolation.js';
import {
  computeExponentialBackoffMs,
  createHttpWebhookGatewayClient,
  createLocalWebhookGatewayClient,
  createWebhookSubscriptionService,
  registerWebhookGatewayInternalRoutes,
  signCloudEventPayload,
  verifyCloudEventSignature,
} from './webhook-delivery-service.js';

function createMemoryAudit(): { audit: AuditService; events: Array<{ event: string; payload: unknown }> } {
  const events: Array<{ event: string; payload: unknown }> = [];
  const audit: AuditService = {
    record(_ctx, event, payload) {
      events.push({ event, payload });
      return Promise.resolve();
    },
  };
  return { audit, events };
}

function createInMemoryWebhookRepo(): WebhookSubscriptionRepository {
  const subs = new Map<string, StoredWebhookSubscriptionWithEnvelope>();
  const deliveries = new Map<string, WebhookDeliveryRecord>();

  return {
    insertSubscription(input) {
      const now = new Date().toISOString();
      const record: WebhookSubscriptionRecord = {
        id: newId('whs'),
        orgId: input.orgId,
        name: input.name,
        targetUrl: input.targetUrl,
        eventTypes: [...input.eventTypes],
        enabled: true,
        secretFingerprint: input.secretEnvelope.keyFingerprint,
        maxAttempts: input.maxAttempts,
        initialBackoffMs: input.initialBackoffMs,
        disabledAt: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      subs.set(`${input.orgId}:${record.id}`, { subscription: record, secretEnvelope: input.secretEnvelope });
      return Promise.resolve(record);
    },
    listSubscriptions(orgId, options) {
      const list = [...subs.values()]
        .map((s) => s.subscription)
        .filter((s) => s.orgId === orgId && (options?.includeDisabled === false ? s.enabled : true));
      return Promise.resolve(list);
    },
    listActiveSubscriptionsWithEnvelopes(orgId) {
      return Promise.resolve(
        [...subs.values()].filter((s) => s.subscription.orgId === orgId && s.subscription.enabled),
      );
    },
    getSubscriptionById(orgId, subscriptionId) {
      return Promise.resolve(subs.get(`${orgId}:${subscriptionId}`)?.subscription);
    },
    getSubscriptionWithEnvelopeById(orgId, subscriptionId) {
      return Promise.resolve(subs.get(`${orgId}:${subscriptionId}`));
    },
    updateSubscription(input) {
      const key = `${input.orgId}:${input.subscriptionId}`;
      const existing = subs.get(key);
      if (!existing) return Promise.resolve(undefined);
      const updated: WebhookSubscriptionRecord = {
        ...existing.subscription,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.targetUrl !== undefined ? { targetUrl: input.targetUrl } : {}),
        ...(input.eventTypes !== undefined ? { eventTypes: [...input.eventTypes] } : {}),
        ...(input.secretEnvelope !== undefined ? { secretFingerprint: input.secretEnvelope.keyFingerprint } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.maxAttempts !== undefined ? { maxAttempts: input.maxAttempts } : {}),
        ...(input.initialBackoffMs !== undefined ? { initialBackoffMs: input.initialBackoffMs } : {}),
        ...(input.disabledAt !== undefined
          ? { disabledAt: input.disabledAt ? input.disabledAt.toISOString() : null }
          : {}),
        updatedAt: new Date().toISOString(),
        version: existing.subscription.version + 1,
      };
      subs.set(key, {
        subscription: updated,
        secretEnvelope: input.secretEnvelope ?? existing.secretEnvelope,
      });
      return Promise.resolve(updated);
    },
    upsertDelivery(input) {
      for (const existing of deliveries.values()) {
        if (
          existing.orgId === input.orgId &&
          existing.subscriptionId === input.subscriptionId &&
          existing.eventId === input.eventId
        ) {
          return Promise.resolve({ delivery: existing, created: false });
        }
      }
      const now = new Date().toISOString();
      const record: WebhookDeliveryRecord = {
        id: newId('whd'),
        orgId: input.orgId,
        subscriptionId: input.subscriptionId,
        eventId: input.eventId,
        eventType: input.eventType,
        workId: input.workId,
        cloudEventPayload: input.cloudEventPayload,
        status: 'pending',
        attemptCount: 0,
        maxAttempts: input.maxAttempts,
        lastStatusCode: null,
        lastError: null,
        nextAttemptAt: null,
        deliveredAt: null,
        workflowId: input.workflowId,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      deliveries.set(`${input.orgId}:${record.id}`, record);
      return Promise.resolve({ delivery: record, created: true });
    },
    updateDeliveryAttempt(input) {
      const key = `${input.orgId}:${input.deliveryId}`;
      const existing = deliveries.get(key);
      if (!existing) return Promise.resolve(undefined);
      const updated: WebhookDeliveryRecord = {
        ...existing,
        status: input.status,
        attemptCount: input.attemptCount,
        lastStatusCode: input.lastStatusCode,
        lastError: input.lastError,
        nextAttemptAt: input.nextAttemptAt ? input.nextAttemptAt.toISOString() : null,
        deliveredAt: input.deliveredAt ? input.deliveredAt.toISOString() : null,
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      deliveries.set(key, updated);
      return Promise.resolve(updated);
    },
    listDeliveries(orgId, subscriptionId) {
      return Promise.resolve(
        [...deliveries.values()].filter((d) => d.orgId === orgId && d.subscriptionId === subscriptionId),
      );
    },
  };
}

describe('SF-9 T005 connect extensibility (external checks, rich-media isolation, CloudEvents webhooks)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('TC-EXT-001 evaluates external checks via local 127.0.0.1 simulator: fail blocks with detailsUrl, warn/pass allows', async () => {
    const sim = await createExternalCheckSimulator({
      expectedBearerToken: 'scorecard-token-123',
      initialVerdict: {
        status: 'fail',
        checkName: 'portal-scorecard-gate',
        summary: 'Service maturity score 62/100 below threshold 80',
        reason: 'Missing SLO alert definition',
      },
    });

    try {
      const { audit, events } = createMemoryAudit();
      const adapter = createHttpExternalCheckAdapter({
        key: 'scorecard',
        displayName: 'Developer Portal Scorecard',
        description: 'Evaluates repository service maturity scorecard before merge',
        endpointUrl: sim.evaluateUrl,
      });

      const service = createExternalCheckService({
        adapters: [adapter],
        resolveCredential: () => Promise.resolve('scorecard-token-123'),
        audit,
      });

      expect(service.listAdapters()).toHaveLength(1);
      expect(() => service.registerAdapter(adapter)).toThrowError(FasrunError);
      expect(() =>
        service.registerAdapter({ key: '   ', displayName: 'Invalid', evaluate: () => Promise.reject(new Error('x')) }),
      ).toThrowError(FasrunError);

      const orgId = newId('org');
      const workId = newId('wrk');
      const failed = await service.evaluateChecks({
        orgId,
        workId,
        repo: 'xinghe/billing-api',
        pullNumber: 42,
        integrationId: newId('int'),
        actorId: newId('usr'),
        requestId: newId('req'),
      });
      expect(failed.passed).toBe(false);
      expect(failed.blockingFailures).toHaveLength(1);
      expect(failed.results[0]?.status).toBe('fail');
      expect(failed.results[0]?.detailsUrl).toContain(sim.baseUrl);
      expect(failed.summaryMarkdown).toContain('BLOCKED');
      expect(failed.summaryMarkdown).toContain(failed.results[0]!.detailsUrl!);

      // Warn does not block
      sim.setVerdict({
        status: 'warn',
        checkName: 'portal-scorecard-gate',
        summary: 'Scorecard passed with minor warning',
        reason: 'Deprecated dependency detected',
      });
      const warned = await service.evaluateChecks({
        orgId,
        workId,
        repo: 'xinghe/billing-api',
        pullNumber: 42,
        integrationId: newId('int'),
        actorId: newId('usr'),
        requestId: newId('req'),
      });
      expect(warned.passed).toBe(true);
      expect(warned.blockingFailures).toHaveLength(0);

      // Pass allows merge
      sim.setVerdict({
        status: 'pass',
        checkName: 'portal-scorecard-gate',
        summary: 'Scorecard score 92/100 meets threshold',
      });
      const passed = await service.evaluateChecks({
        orgId,
        workId,
        repo: 'xinghe/billing-api',
        pullNumber: 42,
        integrationId: newId('int'),
        actorId: newId('usr'),
        requestId: newId('req'),
      });
      expect(passed.passed).toBe(true);
      expect(passed.results[0]?.status).toBe('pass');
      expect(passed.summaryMarkdown).toContain('PASSED');
      expect(events.filter((e) => e.event === 'connect.external_check.evaluated')).toHaveLength(3);

      // Missing adapter key throws NOT_FOUND
      await expect(
        service.evaluateChecks({
          orgId,
          workId,
          repo: 'xinghe/billing-api',
          adapterKeys: ['nonexistent'],
          actorId: newId('usr'),
          requestId: newId('req'),
        }),
      ).rejects.toThrowError(FasrunError);
    } finally {
      await sim.close();
    }
  });

  it('TC-EXT-001 isolates ticket images and videos into untrusted media_attachment DataRefs with SHA-256 hashes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fasrun-media-test-'));
    tempDirs.push(dir);
    const { audit } = createMemoryAudit();
    const dataRefService: DataRefService = createDataRefService({
      fileStorage: createLocalFileStorage(dir),
      audit,
    });

    const ticketText = [
      'Crash when clicking checkout button.',
      'Screenshot: ![checkout error](https://files.xinghe.local/uploads/crash.png)',
      'Screen recording: https://files.xinghe.local/uploads/repro.mp4?token=abc',
      '<video src="https://files.xinghe.local/uploads/clip.webm"></video>',
      'Inline thumbnail: data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    ].join('\n');

    const extracted = extractRichMediaFromText(ticketText);
    expect(extracted.attachments).toHaveLength(4);
    expect(extracted.sanitizedText).not.toContain('crash.png');
    expect(extracted.sanitizedText).not.toContain('repro.mp4');
    expect(extracted.sanitizedText).not.toContain('data:image/png;base64');
    expect(extracted.sanitizedText).toContain('[media_attachment:1]');

    const orgId = newId('org');
    const persisted = await persistRichMediaAttachments({
      orgId,
      provider: 'jira',
      eventType: 'jira:issue_created',
      text: ticketText,
      explicitAttachments: [
        { mediaKind: 'image', sourceUrl: 'https://files.xinghe.local/uploads/crash.png', filename: 'crash.png' }, // duplicate URL skipped
        { mediaKind: 'video', sourceUrl: 'https://files.xinghe.local/uploads/extra.mov', filename: 'extra.mov' },
      ],
      dataRefService,
      createdBy: 'connect-gateway',
    });

    expect(persisted.mediaAttachmentRefs).toHaveLength(5);
    for (const ref of persisted.mediaAttachmentRefs) {
      expect(ref.kind).toBe('media_attachment');
      expect(ref.trust).toBe('untrusted');
      expect(ref.dataRef).toMatch(/^ref:\/\/connect\/media_attachment\//);
      expect(ref.sha256).toMatch(/^[a-f0-9]{64}$/);
      const readBack = await dataRefService.readWithLabels!(ref.dataRef, {
        orgId,
        actorId: 'tester',
        requestId: newId('req'),
      });
      expect(readBack.labels.trust).toBe('untrusted');
      expect(readBack.labels.tags?.['sha256']).toBe(ref.sha256);
    }
  });

  it('TC-EXT-002 signs CloudEvents 1.0 webhooks with HMAC-SHA256, retries 503 with exponential backoff, and deduplicates by event ID', async () => {
    const signingSecret = 'whsec_xinghe_super_secret_key_001';
    const receiver = await createWebhookReceiverStub({
      signingSecret,
      failFirstCount: 2,
      failureStatusCode: 503,
    });

    try {
      const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
      const repo = createInMemoryWebhookRepo();
      const { audit, events } = createMemoryAudit();
      const sleepCalls: number[] = [];
      const workflowIds: string[] = [];

      const service = createWebhookSubscriptionService({
        repository: repo,
        gatewayClient: createLocalWebhookGatewayClient({ keyring }),
        audit,
        sleepFn: (ms) => {
          sleepCalls.push(ms);
          return Promise.resolve();
        },
        durableWorkflowRunner: (wfId, fn) => {
          workflowIds.push(wfId);
          return fn();
        },
      });

      const orgId = newId('org');
      const actorId = newId('usr');
      const sub = await service.createSubscription({
        orgId,
        payload: {
          name: 'External CI Workflow Notifier',
          targetUrl: receiver.webhookUrl,
          eventTypes: [CLOUDEVENT_WORK_STATUS_CHANGED_TYPE],
          signingSecret,
          maxAttempts: 4,
          initialBackoffMs: 25,
        },
        actorId,
        requestId: newId('req'),
      });

      // Signing secret is stored strictly as AES-256-GCM envelope; plaintext never leaks into subscription record
      expect(sub.secretFingerprint).toMatch(/^sha256:/);
      const stored = await repo.getSubscriptionWithEnvelopeById(orgId, sub.id);
      expect(stored?.secretEnvelope.ciphertext).not.toContain(signingSecret);

      const workId = newId('wrk');
      const stableEventId = newId('evt');
      const deliveries = await service.dispatchWorkStatusChanged({
        orgId,
        payload: {
          eventId: stableEventId,
          workId,
          projectId: 'prj_1',
          repo: 'xinghe/billing-api',
          previousStatus: 'executing',
          status: 'completed',
          phase: 'execution',
        },
        actorId,
        requestId: newId('req'),
      });

      expect(deliveries).toHaveLength(1);
      expect(deliveries[0]?.status).toBe('delivered');
      expect(deliveries[0]?.attemptCount).toBe(3);
      expect(deliveries[0]?.lastStatusCode).toBe(200);
      expect(deliveries[0]?.eventId).toBe(stableEventId);
      expect(sleepCalls).toEqual([25, 50]);
      expect(workflowIds[0]).toBe(`wh-deliver:${sub.id}:${stableEventId}`);

      expect(receiver.attempts).toHaveLength(3);
      expect(receiver.attempts[0]?.statusCodeReturned).toBe(503);
      expect(receiver.attempts[1]?.statusCodeReturned).toBe(503);
      expect(receiver.attempts[2]?.statusCodeReturned).toBe(200);
      for (const att of receiver.attempts) {
        expect(att.signatureValid).toBe(true);
        expect(att.eventId).toBe(stableEventId);
        expect(att.parsedBody['specversion']).toBe('1.0');
        expect(att.parsedBody['type']).toBe(CLOUDEVENT_WORK_STATUS_CHANGED_TYPE);
      }
      expect(receiver.uniqueAcceptedEventIds.size).toBe(1);
      expect(receiver.uniqueAcceptedEventIds.has(stableEventId)).toBe(true);

      // Re-dispatching the exact same eventId does not send a duplicate HTTP call
      const replay = await service.dispatchWorkStatusChanged({
        orgId,
        payload: {
          eventId: stableEventId,
          workId,
          status: 'completed',
        },
        actorId,
        requestId: newId('req'),
      });
      expect(replay[0]?.id).toBe(deliveries[0]?.id);
      expect(receiver.attempts).toHaveLength(3);

      // HMAC verify negative cases & backoff clamping
      const raw = JSON.stringify({ hello: 'world' });
      const sig = signCloudEventPayload(raw, signingSecret);
      expect(verifyCloudEventSignature(raw, sig, signingSecret)).toBe(true);
      expect(verifyCloudEventSignature(raw, sig, 'wrong-secret')).toBe(false);
      expect(verifyCloudEventSignature(raw, 'invalid', signingSecret)).toBe(false);
      expect(computeExponentialBackoffMs(10, 1000, 15_000)).toBe(15_000);

      // Update & disable subscription lifecycle
      const updated = await service.updateSubscription({
        orgId,
        subscriptionId: sub.id,
        payload: { maxAttempts: 3 },
        actorId,
        requestId: newId('req'),
      });
      expect(updated.maxAttempts).toBe(3);

      const disabled = await service.disableSubscription({
        orgId,
        subscriptionId: sub.id,
        actorId,
        requestId: newId('req'),
      });
      expect(disabled.enabled).toBe(false);
      expect(disabled.disabledAt).not.toBeNull();
      expect(events.some((e) => e.event === 'connect.webhook.delivered')).toBe(true);
    } finally {
      await receiver.close();
    }
  });

  it('TC-EXT-002 relays webhook crypto/delivery through connect-gateway internal HTTP routes and serves control-plane routes', async () => {
    const signingSecret = 'whsec_gateway_relay_secret_002';
    const receiver = await createWebhookReceiverStub({ signingSecret, failFirstCount: 0 });
    const sim = await createExternalCheckSimulator({
      initialVerdict: { status: 'pass', checkName: 'gw-scorecard', summary: 'All clear' },
    });
    const gatewayServer = Fastify();
    const coreServer = Fastify();

    try {
      const internalToken = 'internal-test-token-t005';
      const keyring = parseMasterKeyring(randomBytes(32).toString('base64'));
      const externalCheckService = createExternalCheckService({
        adapters: [
          createHttpExternalCheckAdapter({
            key: 'scorecard',
            displayName: 'Scorecard',
            endpointUrl: sim.evaluateUrl,
          }),
        ],
      });

      registerExternalCheckInternalRoutes(gatewayServer, { internalToken, externalCheckService });
      registerWebhookGatewayInternalRoutes(gatewayServer, { internalToken, keyring });
      const gatewayUrl = await gatewayServer.listen({ host: '127.0.0.1', port: 0 });

      const gatewayClient = createHttpWebhookGatewayClient({ connectGatewayUrl: gatewayUrl, internalToken });
      const encrypted: EncryptedSecretEnvelopePayload = await gatewayClient.encryptWebhookSecret(signingSecret);
      expect(encrypted.ciphertext).not.toContain(signingSecret);

      const orgId = newId('org');
      const actorId = newId('usr');
      const repo = createInMemoryWebhookRepo();
      const { audit } = createMemoryAudit();
      const webhookSubscriptionService = createWebhookSubscriptionService({
        repository: repo,
        gatewayClient,
        audit,
        sleepFn: () => Promise.resolve(),
      });

      coreServer.addHook('preHandler', (req, _reply, done) => {
        req.fasrunPrincipal = {
          principalId: actorId,
          memberId: actorId,
          orgId,
          kind: 'member',
        };
        done();
      });
      registerConnectExtensibilityRoutes(coreServer, {
        prefix: '/api/connect/v1',
        externalCheckService,
        webhookSubscriptionService,
      });

      const adaptersRes = await coreServer.inject({ method: 'GET', url: '/api/connect/v1/external-checks/adapters' });
      expect(adaptersRes.statusCode).toBe(200);
      expect(adaptersRes.json<{ count: number }>().count).toBe(1);

      const evalRes = await coreServer.inject({
        method: 'POST',
        url: '/api/connect/v1/external-checks/evaluate',
        payload: { workId: newId('wrk'), repo: 'xinghe/billing-api', pullNumber: 7 },
      });
      expect(evalRes.statusCode).toBe(200);
      expect(evalRes.json<{ passed: boolean }>().passed).toBe(true);

      // Also verify internal gateway external-check endpoint
      const gwEval = await fetch(`${gatewayUrl}/internal/connect/v1/external-checks/evaluate`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [CONNECT_INTERNAL_TOKEN_HEADER]: internalToken,
        },
        body: JSON.stringify({ orgId, workId: newId('wrk'), repo: 'xinghe/billing-api' }),
      });
      expect(gwEval.status).toBe(200);

      const createSubRes = await coreServer.inject({
        method: 'POST',
        url: '/api/connect/v1/webhook-subscriptions',
        payload: {
          name: 'Gateway Relayed Sub',
          targetUrl: receiver.webhookUrl,
          eventTypes: [CLOUDEVENT_WORK_STATUS_CHANGED_TYPE],
          signingSecret,
        },
      });
      expect(createSubRes.statusCode).toBe(201);
      const subId = createSubRes.json<{ subscription: WebhookSubscriptionRecord }>().subscription.id;

      const dispatchRes = await coreServer.inject({
        method: 'POST',
        url: '/api/connect/v1/webhook-subscriptions/dispatch',
        payload: { workId: newId('wrk'), status: 'completed' },
      });
      expect(dispatchRes.statusCode).toBe(200);
      expect(receiver.attempts).toHaveLength(1);
      expect(receiver.attempts[0]?.signatureValid).toBe(true);

      const deliveriesRes = await coreServer.inject({
        method: 'GET',
        url: `/api/connect/v1/webhook-subscriptions/${subId}/deliveries`,
      });
      expect(deliveriesRes.statusCode).toBe(200);
      expect(deliveriesRes.json<{ count: number }>().count).toBe(1);
    } finally {
      await coreServer.close();
      await gatewayServer.close();
      await sim.close();
      await receiver.close();
    }
  });
});
