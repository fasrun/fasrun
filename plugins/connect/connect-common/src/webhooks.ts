// CloudEvents 1.0 external webhook subscription & delivery contracts (SF-9 T005, D-5, R-connect-009.S2, TC-EXT-002).
import { z } from 'zod';

export const CLOUDEVENTS_SPEC_VERSION = '1.0' as const;
export const CLOUDEVENTS_DATA_CONTENT_TYPE = 'application/json' as const;
export const FASRUN_WEBHOOK_SIGNATURE_HEADER = 'x-fasrun-signature-256' as const;
export const FASRUN_WEBHOOK_EVENT_ID_HEADER = 'x-fasrun-event-id' as const;
export const FASRUN_WEBHOOK_DELIVERY_ID_HEADER = 'x-fasrun-delivery-id' as const;

export const CLOUDEVENT_WORK_STATUS_CHANGED_TYPE = 'dev.fasrun.work.status.changed' as const;

export const WEBHOOK_DELIVERY_STATUSES = ['pending', 'retrying', 'delivered', 'failed'] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

export interface CloudEventEnvelope<T = Record<string, unknown>> {
  readonly specversion: typeof CLOUDEVENTS_SPEC_VERSION;
  readonly id: string;
  readonly source: string;
  readonly type: string;
  readonly time: string;
  readonly datacontenttype: typeof CLOUDEVENTS_DATA_CONTENT_TYPE;
  readonly subject?: string | undefined;
  readonly data: T;
}

export interface WorkStatusChangedEventData {
  readonly workId: string;
  readonly orgId: string;
  readonly projectId?: string | undefined;
  readonly teamId?: string | null | undefined;
  readonly repo?: string | null | undefined;
  readonly previousStatus?: string | undefined;
  readonly status: string;
  readonly phase?: string | undefined;
  readonly updatedAt: string;
}

export interface WebhookSubscriptionRecord {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly targetUrl: string;
  readonly eventTypes: readonly string[];
  readonly enabled: boolean;
  /** Non-reversible SHA-256 fingerprint prefix of the envelope-encrypted signing secret. */
  readonly secretFingerprint: string;
  readonly maxAttempts: number;
  readonly initialBackoffMs: number;
  readonly disabledAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface WebhookDeliveryRecord {
  readonly id: string;
  readonly orgId: string;
  readonly subscriptionId: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly workId: string | null;
  readonly cloudEventPayload: CloudEventEnvelope<Record<string, unknown>>;
  readonly status: WebhookDeliveryStatus;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly lastStatusCode: number | null;
  readonly lastError: string | null;
  readonly nextAttemptAt: string | null;
  readonly deliveredAt: string | null;
  readonly workflowId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const CreateWebhookSubscriptionInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  targetUrl: z
    .string()
    .trim()
    .url()
    .refine((v) => v.startsWith('https://') || v.startsWith('http://127.0.0.1') || v.startsWith('http://localhost'), {
      message: 'targetUrl must use https:// (or loopback http://127.0.0.1 / http://localhost for local testing)',
    }),
  eventTypes: z.array(z.string().trim().min(1).max(128)).min(1).max(32).default([CLOUDEVENT_WORK_STATUS_CHANGED_TYPE]),
  signingSecret: z.string().min(16).max(512),
  maxAttempts: z.number().int().min(1).max(20).optional().default(5),
  initialBackoffMs: z.number().int().min(10).max(60_000).optional().default(1_000),
});

export type CreateWebhookSubscriptionInput = z.infer<typeof CreateWebhookSubscriptionInputSchema>;

export const UpdateWebhookSubscriptionInputSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  targetUrl: z
    .string()
    .trim()
    .url()
    .refine((v) => v.startsWith('https://') || v.startsWith('http://127.0.0.1') || v.startsWith('http://localhost'), {
      message: 'targetUrl must use https:// (or loopback http://127.0.0.1 / http://localhost for local testing)',
    })
    .optional(),
  eventTypes: z.array(z.string().trim().min(1).max(128)).min(1).max(32).optional(),
  signingSecret: z.string().min(16).max(512).optional(),
  enabled: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(20).optional(),
  initialBackoffMs: z.number().int().min(10).max(60_000).optional(),
});

export type UpdateWebhookSubscriptionInput = z.infer<typeof UpdateWebhookSubscriptionInputSchema>;

export const DispatchWorkStatusEventInputSchema = z.object({
  eventId: z.string().trim().min(1).max(128).optional(),
  workId: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128).optional(),
  teamId: z.string().trim().min(1).max(128).nullable().optional(),
  repo: z.string().trim().min(1).max(256).nullable().optional(),
  previousStatus: z.string().trim().min(1).max(64).optional(),
  status: z.string().trim().min(1).max(64),
  phase: z.string().trim().min(1).max(64).optional(),
});

export type DispatchWorkStatusEventInput = z.infer<typeof DispatchWorkStatusEventInputSchema>;

/** Builds a standardized CloudEvents 1.0 JSON envelope for work status transitions. */
export function buildWorkStatusCloudEvent(input: {
  readonly eventId: string;
  readonly orgId: string;
  readonly time: string;
  readonly data: WorkStatusChangedEventData;
}): CloudEventEnvelope<WorkStatusChangedEventData> {
  return {
    specversion: CLOUDEVENTS_SPEC_VERSION,
    id: input.eventId,
    source: `https://fasrun.dev/orgs/${input.orgId}`,
    type: CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
    time: input.time,
    datacontenttype: CLOUDEVENTS_DATA_CONTENT_TYPE,
    subject: input.data.workId,
    data: input.data,
  };
}
