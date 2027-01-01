// CloudEvents 1.0 HMAC-SHA256 external webhook subscription service, durable exponential-backoff retry delivery, and gateway internal routes (SF-9 T005, D-5, R-connect-009.S2, TC-EXT-002).
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  buildWorkStatusCloudEvent,
  CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
  CreateWebhookSubscriptionInputSchema,
  DispatchWorkStatusEventInputSchema,
  FASRUN_WEBHOOK_DELIVERY_ID_HEADER,
  FASRUN_WEBHOOK_EVENT_ID_HEADER,
  FASRUN_WEBHOOK_SIGNATURE_HEADER,
  UpdateWebhookSubscriptionInputSchema,
  type CloudEventEnvelope,
  type EncryptedSecretEnvelopePayload,
  type WebhookDeliveryRecord,
  type WebhookSubscriptionRecord,
} from '@fasrun/plugin-connect-common';
import type { WebhookSubscriptionService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WebhookSubscriptionRepository } from '../infrastructure/webhook-subscription-repository.js';
import { decryptSecretEnvelope, encryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

const DEFAULT_MAX_BACKOFF_MS = 60_000;
const SIGNATURE_PREFIX = 'sha256=';

/** Computes `sha256=<hex>` HMAC-SHA256 signature over exact raw UTF-8 CloudEvents JSON bytes. */
export function signCloudEventPayload(rawBody: Buffer | string, signingSecret: string): string {
  const digest = createHmac('sha256', signingSecret).update(rawBody).digest('hex');
  return `${SIGNATURE_PREFIX}${digest}`;
}

/** Verifies `X-Fasrun-Signature-256: sha256=<hex>` in constant time against exact raw CloudEvents bytes. */
export function verifyCloudEventSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  signingSecret: string,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith(SIGNATURE_PREFIX)) return false;
  const expected = signCloudEventPayload(rawBody, signingSecret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

/** Computes exponential backoff delay: `min(maxBackoffMs, initialBackoffMs * 2^(attemptNumber - 1))`. */
export function computeExponentialBackoffMs(
  attemptNumber: number,
  initialBackoffMs: number,
  maxBackoffMs = DEFAULT_MAX_BACKOFF_MS,
): number {
  const exp = Math.max(0, attemptNumber - 1);
  return Math.min(maxBackoffMs, initialBackoffMs * 2 ** exp);
}

export interface SignedWebhookDeliveryAttemptInput {
  readonly targetUrl: string;
  readonly deliveryId: string;
  readonly eventId: string;
  readonly rawBody: string;
  readonly secretEnvelope: EncryptedSecretEnvelopePayload;
}

export interface SignedWebhookDeliveryAttemptResult {
  readonly ok: boolean;
  readonly statusCode: number | null;
  readonly error?: string | undefined;
}

export interface WebhookGatewayCryptoClient {
  encryptWebhookSecret(plaintextSecret: string): Promise<EncryptedSecretEnvelopePayload>;
  deliverSignedWebhook(input: SignedWebhookDeliveryAttemptInput): Promise<SignedWebhookDeliveryAttemptResult>;
}

/** In-process gateway crypto & delivery adapter using local `MasterKeyring` (for connect-gateway or tests). */
export function createLocalWebhookGatewayClient(options: {
  readonly keyring: MasterKeyring;
  readonly fetchFn?: typeof fetch | undefined;
  readonly timeoutMs?: number | undefined;
}): WebhookGatewayCryptoClient {
  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;

  return {
    encryptWebhookSecret(plaintextSecret: string): Promise<EncryptedSecretEnvelopePayload> {
      return Promise.resolve(encryptSecretEnvelope(options.keyring, 'webhook_secret', plaintextSecret));
    },

    async deliverSignedWebhook(input: SignedWebhookDeliveryAttemptInput): Promise<SignedWebhookDeliveryAttemptResult> {
      const signingSecret = decryptSecretEnvelope(options.keyring, input.secretEnvelope);
      const signature = signCloudEventPayload(input.rawBody, signingSecret);
      try {
        const response = await fetchImpl(input.targetUrl, {
          method: 'POST',
          headers: {
            'content-type': 'application/cloudevents+json; charset=utf-8',
            [FASRUN_WEBHOOK_SIGNATURE_HEADER]: signature,
            [FASRUN_WEBHOOK_EVENT_ID_HEADER]: input.eventId,
            [FASRUN_WEBHOOK_DELIVERY_ID_HEADER]: input.deliveryId,
          },
          body: input.rawBody,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) {
          return { ok: true, statusCode: response.status };
        }
        const errText = await response.text().catch(() => '');
        return {
          ok: false,
          statusCode: response.status,
          error: `HTTP ${String(response.status)}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
        };
      } catch (error) {
        return {
          ok: false,
          statusCode: null,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    },
  };
}

/** HTTP client from fasrun-core-svc to fasrun-connect-svc internal webhook endpoints (core never sees master keys). */
export function createHttpWebhookGatewayClient(options: {
  readonly connectGatewayUrl: string;
  readonly internalToken: string;
  readonly fetchFn?: typeof fetch | undefined;
}): WebhookGatewayCryptoClient {
  const baseUrl = options.connectGatewayUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;

  return {
    async encryptWebhookSecret(plaintextSecret: string): Promise<EncryptedSecretEnvelopePayload> {
      const res = await fetchImpl(`${baseUrl}/internal/connect/v1/webhooks/encrypt`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
        },
        body: JSON.stringify({ signingSecret: plaintextSecret }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Connect gateway secret encryption failed with HTTP ${String(res.status)}`,
          { problemCode: 'connect.webhook_gateway_encrypt_failed' },
        );
      }
      return (await res.json()) as EncryptedSecretEnvelopePayload;
    },

    async deliverSignedWebhook(input: SignedWebhookDeliveryAttemptInput): Promise<SignedWebhookDeliveryAttemptResult> {
      const res = await fetchImpl(`${baseUrl}/internal/connect/v1/webhooks/deliver`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
        },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        return {
          ok: false,
          statusCode: res.status,
          error: `Connect gateway delivery relay returned HTTP ${String(res.status)}`,
        };
      }
      return (await res.json()) as SignedWebhookDeliveryAttemptResult;
    },
  };
}

export type DurableWebhookRetryRunner = <T>(workflowId: string, fn: () => Promise<T>) => Promise<T>;

export interface CreateWebhookSubscriptionServiceOptions {
  readonly repository: WebhookSubscriptionRepository;
  readonly gatewayClient: WebhookGatewayCryptoClient;
  readonly audit: AuditService;
  readonly clock?: (() => Date) | undefined;
  readonly sleepFn?: ((delayMs: number) => Promise<void>) | undefined;
  /** Optional DBOS durable workflow wrapper (`DBOS.startWorkflow` / `DBOS.runStep`). */
  readonly durableWorkflowRunner?: DurableWebhookRetryRunner | undefined;
  readonly maxBackoffMs?: number | undefined;
}

function subscriptionMatchesEventType(eventTypes: readonly string[], eventType: string): boolean {
  return eventTypes.includes('*') || eventTypes.includes(eventType);
}

export function createWebhookSubscriptionService(
  options: CreateWebhookSubscriptionServiceOptions,
): WebhookSubscriptionService {
  const clock = options.clock ?? (() => new Date());
  const sleepFn =
    options.sleepFn ??
    ((delayMs: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, delayMs);
      }));
  const runDurable: DurableWebhookRetryRunner = options.durableWorkflowRunner ?? ((_workflowId, fn) => fn());
  const maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;

  return {
    async createSubscription(input): Promise<WebhookSubscriptionRecord> {
      const parsed = CreateWebhookSubscriptionInputSchema.parse(input.payload);
      const envelope = await options.gatewayClient.encryptWebhookSecret(parsed.signingSecret);

      const created = await options.repository.insertSubscription({
        orgId: input.orgId,
        name: parsed.name,
        targetUrl: parsed.targetUrl,
        eventTypes: parsed.eventTypes,
        secretEnvelope: envelope,
        maxAttempts: parsed.maxAttempts,
        initialBackoffMs: parsed.initialBackoffMs,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.webhook_subscription.created',
        {
          subscriptionId: created.id,
          name: created.name,
          targetUrl: created.targetUrl,
          eventTypes: created.eventTypes,
          secretFingerprint: created.secretFingerprint,
          maxAttempts: created.maxAttempts,
        },
      );

      return created;
    },

    listSubscriptions(orgId, listOpts) {
      return options.repository.listSubscriptions(orgId, listOpts);
    },

    getSubscription(orgId, subscriptionId) {
      return options.repository.getSubscriptionById(orgId, subscriptionId);
    },

    async updateSubscription(input): Promise<WebhookSubscriptionRecord> {
      const parsed = UpdateWebhookSubscriptionInputSchema.parse(input.payload);
      const existing = await options.repository.getSubscriptionById(input.orgId, input.subscriptionId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Webhook subscription "${input.subscriptionId}" not found`, {
          subscriptionId: input.subscriptionId,
          problemCode: 'connect.webhook_subscription_not_found',
        });
      }

      const nextEnvelope = parsed.signingSecret
        ? await options.gatewayClient.encryptWebhookSecret(parsed.signingSecret)
        : undefined;

      const updated =
        (await options.repository.updateSubscription({
          orgId: input.orgId,
          subscriptionId: existing.id,
          ...(parsed.name !== undefined ? { name: parsed.name } : {}),
          ...(parsed.targetUrl !== undefined ? { targetUrl: parsed.targetUrl } : {}),
          ...(parsed.eventTypes !== undefined ? { eventTypes: parsed.eventTypes } : {}),
          ...(nextEnvelope ? { secretEnvelope: nextEnvelope } : {}),
          ...(parsed.enabled !== undefined
            ? { enabled: parsed.enabled, disabledAt: parsed.enabled ? null : clock() }
            : {}),
          ...(parsed.maxAttempts !== undefined ? { maxAttempts: parsed.maxAttempts } : {}),
          ...(parsed.initialBackoffMs !== undefined ? { initialBackoffMs: parsed.initialBackoffMs } : {}),
        })) ?? existing;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.webhook_subscription.updated',
        {
          subscriptionId: updated.id,
          enabled: updated.enabled,
          secretRotated: nextEnvelope !== undefined,
          secretFingerprint: updated.secretFingerprint,
        },
      );

      return updated;
    },

    async deleteSubscription({ orgId, subscriptionId, actorId, requestId }) {
      if (!(await options.repository.deleteSubscription?.(orgId, subscriptionId)))
        throw new FasrunError(ErrorCodes.CONFLICT, '订阅不存在或仍在投递');
      await options.audit.record({ orgId, actorId, requestId }, 'connect.webhook_subscription.deleted', {
        subscriptionId,
      });
    },
    async retryDelivery({ orgId, subscriptionId, deliveryId, actorId, requestId }) {
      const claim = await options.repository.claimFailedDelivery?.(orgId, subscriptionId, deliveryId);
      if (!claim) throw new FasrunError(ErrorCodes.CONFLICT, '订阅不可用或投递已处理');
      const { delivery: row, record } = claim;
      const result = await options.gatewayClient
        .deliverSignedWebhook({
          targetUrl: record.subscription.targetUrl,
          deliveryId,
          eventId: row.eventId,
          rawBody: JSON.stringify(row.cloudEventPayload),
          secretEnvelope: record.secretEnvelope,
        })
        .catch(() => ({ ok: false, statusCode: null }));
      await options.repository.updateDeliveryAttempt({
        orgId,
        deliveryId,
        status: result.ok ? 'delivered' : 'failed',
        attemptCount: row.attemptCount + 1,
        lastStatusCode: result.statusCode,
        lastError: result.ok ? null : 'delivery_failed',
        nextAttemptAt: null,
        deliveredAt: result.ok ? clock() : null,
      });
      await options.audit.record({ orgId, actorId, requestId }, 'connect.webhook.retried', {
        subscriptionId,
        deliveryId,
        ok: result.ok,
      });
      return result.ok;
    },
    async disableSubscription(input): Promise<WebhookSubscriptionRecord> {
      const existing = await options.repository.getSubscriptionById(input.orgId, input.subscriptionId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Webhook subscription "${input.subscriptionId}" not found`, {
          subscriptionId: input.subscriptionId,
          problemCode: 'connect.webhook_subscription_not_found',
        });
      }
      const updated =
        (await options.repository.updateSubscription({
          orgId: input.orgId,
          subscriptionId: existing.id,
          enabled: false,
          disabledAt: clock(),
        })) ?? existing;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.webhook_subscription.disabled',
        { subscriptionId: updated.id, name: updated.name },
      );

      return updated;
    },

    listDeliveries(orgId, subscriptionId) {
      return options.repository.listDeliveries(orgId, subscriptionId);
    },

    async dispatchWorkStatusChanged(input): Promise<readonly WebhookDeliveryRecord[]> {
      const parsed = DispatchWorkStatusEventInputSchema.parse(input.payload);
      const nowIso = clock().toISOString();
      const eventId = parsed.eventId ?? newId('evt');
      const cloudEvent: CloudEventEnvelope<Record<string, unknown>> = buildWorkStatusCloudEvent({
        eventId,
        orgId: input.orgId,
        time: nowIso,
        data: {
          workId: parsed.workId,
          orgId: input.orgId,
          ...(parsed.projectId ? { projectId: parsed.projectId } : {}),
          ...(parsed.teamId !== undefined ? { teamId: parsed.teamId } : {}),
          ...(parsed.repo !== undefined ? { repo: parsed.repo } : {}),
          ...(parsed.previousStatus ? { previousStatus: parsed.previousStatus } : {}),
          status: parsed.status,
          ...(parsed.phase ? { phase: parsed.phase } : {}),
          updatedAt: nowIso,
        },
      }) as unknown as CloudEventEnvelope<Record<string, unknown>>;

      const activeSubs = await options.repository.listActiveSubscriptionsWithEnvelopes(input.orgId);
      const matchingSubs = activeSubs.filter((entry) =>
        subscriptionMatchesEventType(entry.subscription.eventTypes, CLOUDEVENT_WORK_STATUS_CHANGED_TYPE),
      );

      const finalDeliveries: WebhookDeliveryRecord[] = [];
      const rawBody = JSON.stringify(cloudEvent);

      for (const { subscription, secretEnvelope } of matchingSubs) {
        const workflowId = `wh-deliver:${subscription.id}:${eventId}`;
        const { delivery: initialDelivery } = await options.repository.upsertDelivery({
          orgId: input.orgId,
          subscriptionId: subscription.id,
          eventId,
          eventType: CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
          workId: parsed.workId,
          cloudEventPayload: cloudEvent,
          maxAttempts: subscription.maxAttempts,
          workflowId,
          createdBy: input.actorId,
        });

        // Already delivered for this (subscription, eventId): preserve idempotency without re-sending.
        if (initialDelivery.status === 'delivered') {
          finalDeliveries.push(initialDelivery);
          continue;
        }

        const completed = await runDurable(workflowId, async () => {
          let current = initialDelivery;
          const maxAttempts = subscription.maxAttempts;

          for (let attempt = current.attemptCount + 1; attempt <= maxAttempts; attempt += 1) {
            const outcome = await options.gatewayClient.deliverSignedWebhook({
              targetUrl: subscription.targetUrl,
              deliveryId: current.id,
              eventId,
              rawBody,
              secretEnvelope,
            });

            if (outcome.ok) {
              const deliveredAt = clock();
              current =
                (await options.repository.updateDeliveryAttempt({
                  orgId: input.orgId,
                  deliveryId: current.id,
                  status: 'delivered',
                  attemptCount: attempt,
                  lastStatusCode: outcome.statusCode,
                  lastError: null,
                  nextAttemptAt: null,
                  deliveredAt,
                })) ?? current;

              await options.audit.record(
                { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
                'connect.webhook.delivered',
                {
                  subscriptionId: subscription.id,
                  deliveryId: current.id,
                  eventId,
                  workId: parsed.workId,
                  attemptCount: attempt,
                  statusCode: outcome.statusCode,
                },
              );
              return current;
            }

            const hasMoreAttempts = attempt < maxAttempts;
            const delayMs = computeExponentialBackoffMs(attempt, subscription.initialBackoffMs, maxBackoffMs);
            const nextAttemptAt = hasMoreAttempts ? new Date(clock().getTime() + delayMs) : null;

            current =
              (await options.repository.updateDeliveryAttempt({
                orgId: input.orgId,
                deliveryId: current.id,
                status: hasMoreAttempts ? 'retrying' : 'failed',
                attemptCount: attempt,
                lastStatusCode: outcome.statusCode,
                lastError: outcome.error ?? 'Webhook delivery failed',
                nextAttemptAt,
                deliveredAt: null,
              })) ?? current;

            if (hasMoreAttempts) {
              await sleepFn(delayMs);
            } else {
              await options.audit.record(
                { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
                'connect.webhook.delivery_failed',
                {
                  subscriptionId: subscription.id,
                  deliveryId: current.id,
                  eventId,
                  workId: parsed.workId,
                  attemptCount: attempt,
                  lastStatusCode: outcome.statusCode,
                  lastError: current.lastError,
                },
              );
            }
          }

          return current;
        });

        finalDeliveries.push(completed);
      }

      return finalDeliveries;
    },
  };
}

function readInternalHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

const INTERNAL_ROUTE_AUTH_CONFIG = {
  fasrunAuth: {
    permission: 'public',
    risk: { readOnly: false, destructive: false, idempotent: false },
    summary: 'Internal connect-gateway webhook crypto/delivery endpoint protected by X-Fasrun-Internal-Token',
  },
} as const;

/** Registers gateway-side `/internal/connect/v1/webhooks/encrypt` and `/deliver` on fasrun-connect-svc (zero DB; uses local MasterKeyring). */
export function registerWebhookGatewayInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly internalToken: string;
    readonly keyring: MasterKeyring;
    readonly fetchFn?: typeof fetch | undefined;
  },
): void {
  const localClient = createLocalWebhookGatewayClient({
    keyring: options.keyring,
    ...(options.fetchFn ? { fetchFn: options.fetchFn } : {}),
  });

  server.post(
    '/internal/connect/v1/webhooks/encrypt',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const body = request.body as { signingSecret?: string };
      if (!body?.signingSecret || body.signingSecret.length < 16) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'signingSecret must be at least 16 characters', {
          problemCode: 'connect.webhook_secret_invalid',
        });
      }
      const envelope = await localClient.encryptWebhookSecret(body.signingSecret);
      return reply.status(200).send(envelope);
    },
  );

  server.post(
    '/internal/connect/v1/webhooks/deliver',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const body = request.body as SignedWebhookDeliveryAttemptInput;
      const outcome = await localClient.deliverSignedWebhook(body);
      return reply.status(200).send(outcome);
    },
  );
}
