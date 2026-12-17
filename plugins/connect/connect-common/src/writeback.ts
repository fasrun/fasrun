// Idempotent outbound writeback receipts and periodic reconciliation contracts (SF-5 T009, D-9, R-connect-003, R-connect-004).
import type { IntegrationProvider } from './integrations.js';

export type WritebackActionKind =
  | 'issue_comment'
  | 'issue_transition'
  | 'pull_request_create'
  | 'pull_request_reviewers'
  | 'code_pull_request_create'
  | 'pull_request_enqueue_merge_queue'
  | 'pull_request_serial_rebase_merge';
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
  readonly issueKey?: string;
  readonly body: string;
}

export interface WritebackIssueTransitionPayload {
  readonly actionKind: 'issue_transition';
  readonly repo: string;
  readonly issueKey: string;
  readonly targetStatus: string;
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

export interface MultiRepoDependencyLink {
  readonly repo: string;
  readonly pullNumber: number;
}

export interface MultiRepoLinkedPrEntry {
  readonly repo: string;
  readonly pullNumber?: number;
  readonly order: number;
  readonly dependsOnRepos?: readonly string[];
}

export interface WritebackCreateCodePullRequestPayload {
  readonly actionKind: 'code_pull_request_create';
  readonly repo: string;
  readonly title: string;
  readonly body: string;
  readonly headBranch: string;
  readonly baseBranch: string;
  readonly requestedReviewers?: readonly string[];
  readonly e2eEvidenceMarkdown?: string;
  readonly dependsOn?: readonly MultiRepoDependencyLink[];
  readonly linkedPullRequests?: readonly MultiRepoLinkedPrEntry[];
}

export interface WritebackEnqueueMergeQueuePayload {
  readonly actionKind: 'pull_request_enqueue_merge_queue';
  readonly repo: string;
  readonly pullNumber: number;
}

export interface WritebackSerialRebaseMergePayload {
  readonly actionKind: 'pull_request_serial_rebase_merge';
  readonly repo: string;
  readonly pullNumber: number;
  readonly expectedHeadSha?: string;
}

export type WritebackActionPayload =
  | WritebackCommentPayload
  | WritebackIssueTransitionPayload
  | WritebackCreatePullRequestPayload
  | WritebackRequestReviewersPayload
  | WritebackCreateCodePullRequestPayload
  | WritebackEnqueueMergeQueuePayload
  | WritebackSerialRebaseMergePayload;

export const MULTI_REPO_MERGE_SECTION_HEADER = '## Multi-Repo Merge Order';

/**
 * Renders the platform-account auto-merge approval explanation citing rule name, rule version,
 * and final risk score breakdown (SF-9 T004, D-4, R-orchestration-012.S2, TC-MRG-003).
 */
export function renderRiskGradedAutoApprovalComment(input: {
  readonly ruleName: string;
  readonly ruleVersion: string;
  readonly finalScore: number;
  readonly deterministicFloor: number;
  readonly aiDelta: number;
  readonly maxRiskScore: number;
  readonly repo: string;
  readonly pullNumber: number;
}): string {
  return [
    `## Platform Risk-Graded Auto-Merge Approval`,
    '',
    `- **Rule**: \`${input.ruleName}\` (v${input.ruleVersion})`,
    `- **Pull Request**: \`${input.repo}#${String(input.pullNumber)}\``,
    `- **Final Risk Score**: **${String(input.finalScore)} / 100** (threshold < ${String(input.maxRiskScore)}, deterministic floor=${String(input.deterministicFloor)}, AI delta=+${String(input.aiDelta)})`,
    `- **Action**: Approved by platform automation account and enqueued into repository merge queue.`,
  ].join('\n');
}

/** Renders `Depends-On: <repo>#<pr>` directives and an ordered cross-repo merge table for linked code PRs (D-8, R-connect-006). */
export function renderMultiRepoDependenciesMarkdown(input: {
  readonly dependsOn?: readonly MultiRepoDependencyLink[];
  readonly linkedPullRequests?: readonly MultiRepoLinkedPrEntry[];
}): string {
  const sections: string[] = [];

  if (input.dependsOn && input.dependsOn.length > 0) {
    sections.push(input.dependsOn.map((dep) => `Depends-On: ${dep.repo}#${String(dep.pullNumber)}`).join('\n'));
  }

  if (input.linkedPullRequests && input.linkedPullRequests.length > 0) {
    const sorted = [...input.linkedPullRequests].sort((a, b) => a.order - b.order);
    const lines = [
      MULTI_REPO_MERGE_SECTION_HEADER,
      '',
      '| Order | Repository | Pull Request | Depends On |',
      '| ---: | --- | --- | --- |',
    ];
    for (const entry of sorted) {
      const prLabel = entry.pullNumber !== undefined ? `${entry.repo}#${String(entry.pullNumber)}` : '_pending_';
      const depsLabel = entry.dependsOnRepos && entry.dependsOnRepos.length > 0 ? entry.dependsOnRepos.join(', ') : '—';
      lines.push(`| ${String(entry.order)} | \`${entry.repo}\` | ${prLabel} | ${depsLabel} |`);
    }
    sections.push(lines.join('\n'));
  }

  return sections.join('\n\n');
}

/** Composes a code PR body with optional E2E evidence Markdown and multi-repo `Depends-On` / merge-order links. */
export function composeCodePullRequestBody(input: {
  readonly body: string;
  readonly e2eEvidenceMarkdown?: string;
  readonly dependsOn?: readonly MultiRepoDependencyLink[];
  readonly linkedPullRequests?: readonly MultiRepoLinkedPrEntry[];
}): string {
  const parts: string[] = [];
  const base = input.body.trimEnd();
  if (base.length > 0) parts.push(base);

  const evidence = input.e2eEvidenceMarkdown?.trim();
  if (evidence && !base.includes(evidence)) {
    parts.push(evidence);
  }

  const multiRepo = renderMultiRepoDependenciesMarkdown({
    ...(input.dependsOn ? { dependsOn: input.dependsOn } : {}),
    ...(input.linkedPullRequests ? { linkedPullRequests: input.linkedPullRequests } : {}),
  });
  if (multiRepo && !base.includes(MULTI_REPO_MERGE_SECTION_HEADER)) {
    parts.push(multiRepo);
  }

  return parts.join('\n\n');
}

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
