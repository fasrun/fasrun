// Unified work item, discussion, webhook inbox, and normalized event contracts (SF-5 T008, D-8, R-connect-002).
import type { IntegrationProvider } from './integrations.js';

export type WorkItemKind = 'issue' | 'pull_request';
export type WorkItemState = 'open' | 'closed' | 'merged';
export type WebhookInboxStatus = 'received' | 'processed' | 'failed';
export type DiscussionMessageKind = 'comment' | 'review';
export type PullRequestReviewState = 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';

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
}

export interface NormalizedWebhookMessageInput {
  readonly externalThreadId: string;
  readonly topic: string;
  readonly externalMessageId: string;
  readonly authorExternalId: string;
  readonly messageKind: DiscussionMessageKind;
  readonly reviewState?: PullRequestReviewState | null;
  readonly bodyText: string;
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
  readonly inserted: boolean;
  readonly duplicate: boolean;
  readonly inboxId?: string;
  readonly workItemId?: string;
  readonly discussionId?: string;
  readonly messageId?: string;
  readonly bodyDataRef?: string;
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
  readonly discussionId?: string;
  readonly messageId?: string;
  readonly reviewState?: PullRequestReviewState | null;
}
