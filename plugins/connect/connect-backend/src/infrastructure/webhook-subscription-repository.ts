// PostgreSQL RLS repository for connect.webhook_subscription and connect.webhook_delivery (SF-9 T005, D-5, R-connect-009.S2).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  CloudEventEnvelope,
  EncryptedSecretEnvelopePayload,
  WebhookDeliveryRecord,
  WebhookDeliveryStatus,
  WebhookSubscriptionRecord,
} from '@fasrun/plugin-connect-common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { webhookDelivery, webhookSubscription } from './schema/index.js';

export interface StoredWebhookSubscriptionWithEnvelope {
  readonly subscription: WebhookSubscriptionRecord;
  readonly secretEnvelope: EncryptedSecretEnvelopePayload;
}

function toSubscriptionRecord(row: typeof webhookSubscription.$inferSelect): WebhookSubscriptionRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    targetUrl: row.targetUrl,
    eventTypes: [...row.eventTypes],
    enabled: row.enabled,
    secretFingerprint: row.secretFingerprint,
    maxAttempts: row.maxAttempts,
    initialBackoffMs: row.initialBackoffMs,
    disabledAt: row.disabledAt ? row.disabledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toSubscriptionWithEnvelope(
  row: typeof webhookSubscription.$inferSelect,
): StoredWebhookSubscriptionWithEnvelope {
  return {
    subscription: toSubscriptionRecord(row),
    secretEnvelope: {
      secretKind: 'webhook_secret',
      masterKeyId: row.secretMasterKeyId,
      encryptedDek: row.secretEncryptedDek,
      dekIv: row.secretDekIv,
      dekAuthTag: row.secretDekAuthTag,
      ciphertext: row.secretCiphertext,
      iv: row.secretIv,
      authTag: row.secretAuthTag,
      keyFingerprint: row.secretFingerprint,
    },
  };
}

function toDeliveryRecord(row: typeof webhookDelivery.$inferSelect): WebhookDeliveryRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    subscriptionId: row.subscriptionId,
    eventId: row.eventId,
    eventType: row.eventType,
    workId: row.workId,
    cloudEventPayload: row.cloudEventPayload,
    status: row.status as WebhookDeliveryStatus,
    attemptCount: row.attemptCount,
    maxAttempts: row.maxAttempts,
    lastStatusCode: row.lastStatusCode,
    lastError: row.lastError,
    nextAttemptAt: row.nextAttemptAt ? row.nextAttemptAt.toISOString() : null,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    workflowId: row.workflowId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface WebhookSubscriptionRepository {
  insertSubscription(input: {
    readonly orgId: string;
    readonly name: string;
    readonly targetUrl: string;
    readonly eventTypes: readonly string[];
    readonly secretEnvelope: EncryptedSecretEnvelopePayload;
    readonly maxAttempts: number;
    readonly initialBackoffMs: number;
    readonly createdBy: string;
  }): Promise<WebhookSubscriptionRecord>;

  listSubscriptions(
    orgId: string,
    options?: { readonly includeDisabled?: boolean | undefined },
  ): Promise<readonly WebhookSubscriptionRecord[]>;

  deleteSubscription?(orgId: string, id: string): Promise<boolean>;
  claimFailedDelivery?(
    orgId: string,
    id: string,
    deliveryId: string,
  ): Promise<{ delivery: WebhookDeliveryRecord; record: StoredWebhookSubscriptionWithEnvelope } | undefined>;
  listActiveSubscriptionsWithEnvelopes(orgId: string): Promise<readonly StoredWebhookSubscriptionWithEnvelope[]>;

  getSubscriptionById(orgId: string, subscriptionId: string): Promise<WebhookSubscriptionRecord | undefined>;

  getSubscriptionWithEnvelopeById(
    orgId: string,
    subscriptionId: string,
  ): Promise<StoredWebhookSubscriptionWithEnvelope | undefined>;

  updateSubscription(input: {
    readonly orgId: string;
    readonly subscriptionId: string;
    readonly name?: string | undefined;
    readonly targetUrl?: string | undefined;
    readonly eventTypes?: readonly string[] | undefined;
    readonly secretEnvelope?: EncryptedSecretEnvelopePayload | undefined;
    readonly enabled?: boolean | undefined;
    readonly maxAttempts?: number | undefined;
    readonly initialBackoffMs?: number | undefined;
    readonly disabledAt?: Date | null | undefined;
  }): Promise<WebhookSubscriptionRecord | undefined>;

  upsertDelivery(input: {
    readonly orgId: string;
    readonly subscriptionId: string;
    readonly eventId: string;
    readonly eventType: string;
    readonly workId: string | null;
    readonly cloudEventPayload: CloudEventEnvelope<Record<string, unknown>>;
    readonly maxAttempts: number;
    readonly workflowId: string;
    readonly createdBy: string;
  }): Promise<{ readonly delivery: WebhookDeliveryRecord; readonly created: boolean }>;

  updateDeliveryAttempt(input: {
    readonly orgId: string;
    readonly deliveryId: string;
    readonly status: WebhookDeliveryStatus;
    readonly attemptCount: number;
    readonly lastStatusCode: number | null;
    readonly lastError: string | null;
    readonly nextAttemptAt: Date | null;
    readonly deliveredAt: Date | null;
  }): Promise<WebhookDeliveryRecord | undefined>;

  listDeliveries(orgId: string, subscriptionId: string): Promise<readonly WebhookDeliveryRecord[]>;
}

export function createWebhookSubscriptionRepository(db: OrgScopedDatabaseService): WebhookSubscriptionRepository {
  return {
    deleteSubscription(org, id) {
      return db.withOrg(org, async (tx) => {
        const s = webhookSubscription,
          d = webhookDelivery;
        const where = and(eq(s.orgId, org), eq(s.id, id));
        if (!(await tx.select({ id: s.id }).from(s).where(where).for('update')).length) return false;
        const deliveries = and(eq(d.orgId, org), eq(d.subscriptionId, id));
        const active = await tx
          .select({ id: d.id })
          .from(d)
          .where(and(deliveries, inArray(d.status, ['pending', 'retrying'])))
          .limit(1);
        if (active.length) return false;
        await tx.delete(d).where(deliveries);
        await tx.delete(s).where(where);
        return true;
      });
    },
    claimFailedDelivery(org, id, deliveryId) {
      return db.withOrg(org, async (tx) => {
        // Lock in the same order as deletion. Use the current endpoint and key for the entire claim.
        const s = webhookSubscription;
        const [current] = await tx
          .select()
          .from(s)
          .where(and(eq(s.orgId, org), eq(s.id, id), eq(s.enabled, true)))
          .for('update');
        if (!current) return undefined;
        const d = webhookDelivery;
        const [row] = await tx
          .update(d)
          .set({ status: 'retrying', updatedAt: new Date(), version: sql`${d.version}+1` })
          .where(and(eq(d.orgId, org), eq(d.subscriptionId, id), eq(d.id, deliveryId), eq(d.status, 'failed')))
          .returning();
        return row ? { delivery: toDeliveryRecord(row), record: toSubscriptionWithEnvelope(current) } : undefined;
      });
    },
    async insertSubscription(input) {
      const id = newId('whs');
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .insert(webhookSubscription)
          .values({
            id,
            orgId: input.orgId,
            name: input.name,
            targetUrl: input.targetUrl,
            eventTypes: [...input.eventTypes],
            enabled: true,
            secretMasterKeyId: input.secretEnvelope.masterKeyId,
            secretEncryptedDek: input.secretEnvelope.encryptedDek,
            secretDekIv: input.secretEnvelope.dekIv,
            secretDekAuthTag: input.secretEnvelope.dekAuthTag,
            secretCiphertext: input.secretEnvelope.ciphertext,
            secretIv: input.secretEnvelope.iv,
            secretAuthTag: input.secretEnvelope.authTag,
            secretFingerprint: input.secretEnvelope.keyFingerprint,
            maxAttempts: input.maxAttempts,
            initialBackoffMs: input.initialBackoffMs,
            createdBy: input.createdBy,
          })
          .returning();
        return toSubscriptionRecord(rows[0]!);
      });
    },

    listSubscriptions(orgId, options) {
      return db.withOrg(orgId, async (tx) => {
        const whereClause =
          options?.includeDisabled === false
            ? and(eq(webhookSubscription.orgId, orgId), eq(webhookSubscription.enabled, true))
            : eq(webhookSubscription.orgId, orgId);
        const rows = await tx
          .select()
          .from(webhookSubscription)
          .where(whereClause)
          .orderBy(desc(webhookSubscription.createdAt));
        return rows.map(toSubscriptionRecord);
      });
    },

    listActiveSubscriptionsWithEnvelopes(orgId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(webhookSubscription)
          .where(and(eq(webhookSubscription.orgId, orgId), eq(webhookSubscription.enabled, true)))
          .orderBy(desc(webhookSubscription.createdAt));
        return rows.map(toSubscriptionWithEnvelope);
      });
    },

    getSubscriptionById(orgId, subscriptionId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(webhookSubscription)
          .where(and(eq(webhookSubscription.orgId, orgId), eq(webhookSubscription.id, subscriptionId)));
        return rows[0] ? toSubscriptionRecord(rows[0]) : undefined;
      });
    },

    getSubscriptionWithEnvelopeById(orgId, subscriptionId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(webhookSubscription)
          .where(and(eq(webhookSubscription.orgId, orgId), eq(webhookSubscription.id, subscriptionId)));
        return rows[0] ? toSubscriptionWithEnvelope(rows[0]) : undefined;
      });
    },

    updateSubscription(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .update(webhookSubscription)
          .set({
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.targetUrl !== undefined ? { targetUrl: input.targetUrl } : {}),
            ...(input.eventTypes !== undefined ? { eventTypes: [...input.eventTypes] } : {}),
            ...(input.secretEnvelope !== undefined
              ? {
                  secretMasterKeyId: input.secretEnvelope.masterKeyId,
                  secretEncryptedDek: input.secretEnvelope.encryptedDek,
                  secretDekIv: input.secretEnvelope.dekIv,
                  secretDekAuthTag: input.secretEnvelope.dekAuthTag,
                  secretCiphertext: input.secretEnvelope.ciphertext,
                  secretIv: input.secretEnvelope.iv,
                  secretAuthTag: input.secretEnvelope.authTag,
                  secretFingerprint: input.secretEnvelope.keyFingerprint,
                }
              : {}),
            ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
            ...(input.maxAttempts !== undefined ? { maxAttempts: input.maxAttempts } : {}),
            ...(input.initialBackoffMs !== undefined ? { initialBackoffMs: input.initialBackoffMs } : {}),
            ...(input.disabledAt !== undefined ? { disabledAt: input.disabledAt } : {}),
            updatedAt: new Date(),
            version: sql`${webhookSubscription.version} + 1`,
          })
          .where(and(eq(webhookSubscription.orgId, input.orgId), eq(webhookSubscription.id, input.subscriptionId)))
          .returning();
        return rows[0] ? toSubscriptionRecord(rows[0]) : undefined;
      });
    },

    upsertDelivery(input) {
      const id = newId('whd');
      return db.withOrg(input.orgId, async (tx) => {
        const inserted = await tx
          .insert(webhookDelivery)
          .values({
            id,
            orgId: input.orgId,
            subscriptionId: input.subscriptionId,
            eventId: input.eventId,
            eventType: input.eventType,
            workId: input.workId,
            cloudEventPayload: input.cloudEventPayload,
            status: 'pending',
            attemptCount: 0,
            maxAttempts: input.maxAttempts,
            workflowId: input.workflowId,
            createdBy: input.createdBy,
          })
          .onConflictDoNothing({
            target: [webhookDelivery.orgId, webhookDelivery.subscriptionId, webhookDelivery.eventId],
          })
          .returning();

        if (inserted[0]) {
          return { delivery: toDeliveryRecord(inserted[0]), created: true };
        }
        const existing = await tx
          .select()
          .from(webhookDelivery)
          .where(
            and(
              eq(webhookDelivery.orgId, input.orgId),
              eq(webhookDelivery.subscriptionId, input.subscriptionId),
              eq(webhookDelivery.eventId, input.eventId),
            ),
          );
        return { delivery: toDeliveryRecord(existing[0]!), created: false };
      });
    },

    updateDeliveryAttempt(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .update(webhookDelivery)
          .set({
            status: input.status,
            attemptCount: input.attemptCount,
            lastStatusCode: input.lastStatusCode,
            lastError: input.lastError,
            nextAttemptAt: input.nextAttemptAt,
            deliveredAt: input.deliveredAt,
            updatedAt: new Date(),
            version: sql`${webhookDelivery.version} + 1`,
          })
          .where(and(eq(webhookDelivery.orgId, input.orgId), eq(webhookDelivery.id, input.deliveryId)))
          .returning();
        return rows[0] ? toDeliveryRecord(rows[0]) : undefined;
      });
    },

    listDeliveries(orgId, subscriptionId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(webhookDelivery)
          .where(and(eq(webhookDelivery.orgId, orgId), eq(webhookDelivery.subscriptionId, subscriptionId)))
          .orderBy(desc(webhookDelivery.createdAt));
        return rows.map(toDeliveryRecord);
      });
    },
  };
}
