// Idempotent outbound writeback receipts and periodic reconciliation contracts (SF-5 T009, D-9, R-connect-003, R-connect-004).
import type { IntegrationProvider } from './integrations.js';

export type WritebackActionKind = 'issue_comment' | 'pull_request_create' | 'pull_request_reviewers';
export type ReconciliationRunStatus = 'idle' | 'ok' | 'failed';

export const IDEMPOTENCY_MARKER_REGEX = /<!--\s*fasrun-idempotency:([^\s>]+)\s*-->/;
export const DEFAULT_RECONCILE_INTERVAL_MS = 15 * 60 * 1000;

export function formatIdempotencyMarker(idempotencyKey: string): string {
  return `<!-- fasrun-idempotency:${idempotencyKey} -->`;
}

export function appendIdempotencyMarker(body: string, idempotencyKey: string): string {
  const marker = formatIdempotencyMarker(idempotencyKey);
  if (body.includes(marker)) return body;
  return body.length > 0 ? `${body}\n\n${marker}` : marker;
}

export function extractIdempotencyMarker(body: string): string | undefined {
  return IDEMPOTENCY_MARKER_REGEX.exec(body)?.[1];
}

/** Deterministic synthetic delivery ID so reconciliation feeds the same inbox dedup pipeline as webhooks (D-9). */
export function buildReconcileDeliveryId(
  kind: 'issue' | 'comment' | 'pull_request' | 'review',
  repo: string,
  externalId: string,
  updatedAt: string,
): string {
  return `reconcile:${kind}:${repo}:${externalId}:${updatedAt}`;
}

export interface WritebackReceipt {
  readonly id: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly idempotencyKey: string;
  readonly actionKind: WritebackActionKind;
  readonly repo: string;
  readonly externalObjectId: string;
  readonly externalNumber: number | null;
  readonly responseSummary: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface WritebackCommentPayload {
  readonly actionKind: 'issue_comment';
  readonly repo: string;
  readonly issueNumber: number;
  readonly body: string;
}

export interface WritebackCreatePullRequestPayload {
  readonly actionKind: 'pull_request_create';
  readonly repo: string;
  readonly title: string;
  readonly body: string;
  readonly headBranch: string;
  readonly baseBranch: string;
  readonly requestedReviewers?: readonly string[];
}

export interface WritebackRequestReviewersPayload {
  readonly actionKind: 'pull_request_reviewers';
  readonly repo: string;
  readonly pullNumber: number;
  readonly reviewers: readonly string[];
}

export type WritebackActionPayload =
  WritebackCommentPayload | WritebackCreatePullRequestPayload | WritebackRequestReviewersPayload;

export interface ExecuteWritebackRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly idempotencyKey: string;
  readonly actorId: string;
  readonly payload: WritebackActionPayload;
}

export interface ExecuteWritebackResult {
  readonly receiptId: string;
  readonly idempotencyKey: string;
  readonly actionKind: WritebackActionKind;
  readonly externalObjectId: string;
  readonly externalNumber: number | null;
  readonly deduplicated: boolean;
  readonly recoveredViaFallbackQuery: boolean;
  readonly responseSummary: Readonly<Record<string, unknown>>;
}

export interface ReconciliationCursor {
  readonly id: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly repo: string;
  readonly lastSyncedAt: string;
  readonly lastRunStatus: ReconciliationRunStatus;
  readonly lastRunEventsEmitted: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ReconcileRepositoryRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly repo: string;
  /** Optional override cursor ISO timestamp (defaults to persisted reconciliation_cursor.lastSyncedAt). */
  readonly sinceIso?: string;
}

export interface ReconcileRepositoryResult {
  readonly integrationId: string;
  readonly provider: IntegrationProvider;
  readonly repo: string;
  readonly cursorBefore: string;
  readonly cursorAfter: string;
  readonly inspectedCount: number;
  readonly emittedCount: number;
  readonly deduplicatedCount: number;
}
