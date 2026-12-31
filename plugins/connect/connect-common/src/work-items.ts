// Unified work item, discussion, webhook inbox, and normalized event contracts (SF-5 T008, D-8, R-connect-002).
import type { IntegrationProvider } from './integrations.js';

export type WorkItemKind = 'issue' | 'pull_request';
export type WorkItemState = 'open' | 'closed' | 'merged';
export type WebhookInboxStatus = 'received' | 'processed' | 'failed';
export type DiscussionMessageKind = 'comment' | 'review';
export type PullRequestReviewState = 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
export type RichMediaKind = 'image' | 'video';

export interface MediaAttachmentInput {
  readonly mediaKind: RichMediaKind;
  readonly sourceUrl?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly filename?: string | undefined;
  readonly altText?: string | undefined;
  /** Optional raw content (text/base64/bytes) to persist directly in object storage instead of URL metadata. */
  readonly rawContent?: string | undefined;
}

/** Immutable DataRef descriptor for ticket/comment rich-media attachments isolated from planner context (R-connect-009.S1). */
export interface MediaAttachmentDataRef {
  readonly dataRef: string;
  readonly kind: 'media_attachment';
  readonly trust: 'untrusted';
  readonly mediaKind: RichMediaKind;
  readonly mimeType: string;
  readonly sha256: string;
  readonly sourceUrl?: string | undefined;
  readonly filename?: string | undefined;
  readonly altText?: string | undefined;
}

export const CONNECT_EVENT_TOPICS = {
  WORK_ITEM_UPSERTED: 'connect.work_item.upserted',
  DISCUSSION_MESSAGE_CREATED: 'connect.discussion.message_created',
  PR_REVIEW_SUBMITTED: 'connect.pr.review_submitted',
} as const;

export interface WebhookInboxEntry {
  readonly id: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly provider: IntegrationProvider;
  readonly deliveryId: string;
  readonly eventType: string;
  readonly status: WebhookInboxStatus;
  readonly payloadSummary: Readonly<Record<string, unknown>>;
  readonly receivedAt: string;
  readonly processedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface UnifiedWorkItem {
  readonly metadata?: Readonly<Record<string, unknown>>;
  externalTicketKey?: string | null;
  externalTicketLabel?: string | null;
  externalTicketProvider?: 'github' | 'gitlab' | 'jira' | 'linear' | null;
  readonly id: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly provider: IntegrationProvider;
  readonly repo: string;
  readonly externalId: string;
  readonly externalNumber: number;
  readonly kind: WorkItemKind;
  readonly title: string;
  /** Immutable `ref://connect/...` data reference tagged with `{ trust: 'untrusted', source }`. */
  readonly bodyDataRef: string;
  readonly authorExternalId: string;
  readonly state: WorkItemState;
  readonly assignees: readonly string[];
  readonly labels: readonly string[];
  readonly headBranch: string | null;
  readonly baseBranch: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface UnifiedDiscussion {
  readonly id: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly workItemId: string;
  readonly externalThreadId: string;
  readonly topic: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface UnifiedDiscussionMessage {
  readonly id: string;
  readonly orgId: string;
  readonly discussionId: string;
  readonly externalMessageId: string;
  readonly authorExternalId: string;
  readonly messageKind: DiscussionMessageKind;
  readonly reviewState: PullRequestReviewState | null;
  /** Immutable `ref://connect/...` data reference tagged with `{ trust: 'untrusted', source }`. */
  readonly bodyDataRef: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

/** Normalized payload sent from fasrun-connect-svc to fasrun-core-svc `POST /internal/connect/v1/inbox`. */
export interface NormalizedWebhookWorkItemInput {
  readonly repo: string;
  readonly externalId: string;
  readonly externalNumber: number;
  readonly kind: WorkItemKind;
  readonly title: string;
  readonly bodyText: string;
  readonly authorExternalId: string;
  readonly state: WorkItemState;
  readonly assignees: readonly string[];
  readonly labels: readonly string[];
  readonly headBranch?: string | null;
  readonly baseBranch?: string | null;
  readonly mediaAttachments?: readonly MediaAttachmentInput[] | undefined;
}

export interface NormalizedWebhookMessageInput {
  readonly externalThreadId: string;
  readonly topic: string;
  readonly externalMessageId: string;
  readonly authorExternalId: string;
  readonly messageKind: DiscussionMessageKind;
  readonly reviewState?: PullRequestReviewState | null;
  readonly bodyText: string;
  readonly mediaAttachments?: readonly MediaAttachmentInput[] | undefined;
}

export interface InternalInboxSubmitRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly provider: IntegrationProvider;
  readonly deliveryId: string;
  readonly eventType: string;
  readonly action?: string;
  readonly payloadSummary: Readonly<Record<string, unknown>>;
  readonly workItem?: NormalizedWebhookWorkItemInput;
  readonly message?: NormalizedWebhookMessageInput;
}

export interface InternalInboxSubmitResult {
  readonly intake?:
    | 'accepted'
    | 'pending'
    | 'duplicate'
    | 'unmanaged'
    | 'auto_work_created'
    | 'observed'
    | 'paused_by_pending_limit'
    | 'ignored_mode_off'
    | 'unmatched';
  readonly inserted: boolean;
  readonly duplicate: boolean;
  readonly inboxId?: string;
  readonly workItemId?: string;
  readonly discussionId?: string;
  readonly messageId?: string;
  readonly bodyDataRef?: string;
  readonly mediaAttachmentRefs?: readonly MediaAttachmentDataRef[] | undefined;
  readonly eventsEmitted: number;
}

/** Domain event emitted over `coreServices.events` after inbox deduplication & normalization. */
export interface NormalizedConnectDomainEvent {
  readonly orgId: string;
  readonly integrationId: string;
  readonly provider: IntegrationProvider;
  readonly deliveryId: string;
  readonly eventType: string;
  readonly action?: string;
  readonly repo: string;
  readonly workItemId: string;
  readonly externalNumber: number;
  readonly kind: WorkItemKind;
  readonly authorExternalId: string;
  readonly assignees: readonly string[];
  readonly bodyDataRef: string;
  readonly mediaAttachmentRefs?: readonly MediaAttachmentDataRef[] | undefined;
  readonly discussionId?: string;
  readonly messageId?: string;
  readonly reviewState?: PullRequestReviewState | null;
}
