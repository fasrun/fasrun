// GitHub REST adapter for idempotent writebacks (query-before-write fallback) and reconciliation polling (SF-5 T009, D-9).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  enqueuePullRequest,
  alreadyInMergeQueue,
  type GithubQueueResult,
  appendIdempotencyMarker,
  buildReconcileDeliveryId,
  composeCodePullRequestBody,
  extractIdempotencyMarker,
  type PullRequestReviewState,
  type WorkItemState,
  type WritebackActionPayload,
} from '@fasrun/plugin-connect-common';
import type { ProviderReconcileItem, ProviderWritebackOutcome } from '@fasrun/plugin-connect-node';

interface GitHubCommentResponse {
  readonly id: number;
  readonly body: string;
  readonly authorLogin?: string;
  readonly user?: { readonly login?: string };
  readonly updatedAt?: string;
  readonly updated_at?: string;
}

interface GitHubPullRequestResponse {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly headBranch?: string;
  readonly baseBranch?: string;
  readonly node_id?: string;
  readonly head?: { readonly ref?: string; readonly sha?: string };
  readonly base?: { readonly ref?: string };
  readonly state?: string;
  readonly merged?: boolean;
  readonly mergeCommitSha?: string;
  readonly mergeQueueEnqueued?: boolean;
  readonly ciStatus?: 'pending' | 'success' | 'failure';
  readonly authorLogin?: string;
  readonly user?: { readonly login?: string };
  readonly requestedReviewers?: readonly string[];
  readonly updatedAt?: string;
  readonly updated_at?: string;
}

interface GitHubReconcileSnapshotResponse {
  readonly issues: readonly {
    readonly number: number;
    readonly repo: string;
    readonly title: string;
    readonly body: string;
    readonly authorLogin: string;
    readonly state: WorkItemState;
    readonly assignees: readonly string[];
    readonly labels: readonly string[];
    readonly updatedAt: string;
  }[];
  readonly comments: readonly {
    readonly id: number;
    readonly repo: string;
    readonly issueNumber: number;
    readonly body: string;
    readonly authorLogin: string;
    readonly updatedAt: string;
  }[];
  readonly pullRequests: readonly {
    readonly number: number;
    readonly repo: string;
    readonly title: string;
    readonly body: string;
    readonly headBranch: string;
    readonly baseBranch: string;
    readonly authorLogin: string;
    readonly state: WorkItemState;
    readonly updatedAt: string;
  }[];
  readonly reviews: readonly {
    readonly id: number;
    readonly repo: string;
    readonly pullNumber: number;
    readonly authorLogin: string;
    readonly state: PullRequestReviewState;
    readonly body: string;
    readonly submittedAt: string;
  }[];
}

function resolveApiBaseUrl(config: Readonly<Record<string, unknown>>): string {
  const raw =
    typeof config.apiBaseUrl === 'string' && config.apiBaseUrl.trim() ? config.apiBaseUrl : 'https://api.github.com';
  return raw.replace(/\/+$/, '');
}

async function githubJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit = {},
  credential?: string,
): Promise<T> {
  const safeBearer = credential && !/[\r\n]/.test(credential) ? credential : undefined;
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'content-type': 'application/json',
    ...(safeBearer ? { authorization: `Bearer ${safeBearer}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  const res = await fetchImpl(url, { ...init, headers });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `GitHub API returned HTTP ${String(res.status)}: ${body}`, {
      problemCode: 'connect.github_api_error',
      status: res.status,
    });
  }
  return (await res.json()) as T;
}

async function githubJsonAllowConflict<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit = {},
  credential?: string,
): Promise<{ readonly status: number; readonly ok: boolean; readonly data: T }> {
  const safeBearer = credential && !/[\r\n]/.test(credential) ? credential : undefined;
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'content-type': 'application/json',
    ...(safeBearer ? { authorization: `Bearer ${safeBearer}` } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  const res = await fetchImpl(url, { ...init, headers });
  if (!res.ok && res.status !== 409) {
    const body = await res.text().catch(() => '');
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `GitHub API returned HTTP ${String(res.status)}: ${body}`, {
      problemCode: 'connect.github_api_error',
      status: res.status,
    });
  }
  const data = (await res.json()) as T;
  return { status: res.status, ok: res.ok, data };
}

/**
 * Executes a GitHub writeback with mandatory query-before-write fallback so mid-crash retries
 * (where GitHub committed the write before local receipt persistence) reuse the existing external object (R-connect-003.S2).
 */
export async function executeGitHubWriteback(input: {
  readonly config: Readonly<Record<string, unknown>>;
  readonly idempotencyKey: string;
  readonly payload: WritebackActionPayload;
  readonly credential?: string;
  readonly fetchFn?: typeof fetch;
}): Promise<ProviderWritebackOutcome> {
  const baseUrl = resolveApiBaseUrl(input.config);
  const fetchImpl = input.fetchFn ?? fetch;
  const { payload, idempotencyKey, credential } = input;

  if (payload.actionKind === 'issue_comment') {
    const commentsUrl = `${baseUrl}/repos/${payload.repo}/issues/${String(payload.issueNumber)}/comments`;
    // Query-before-write fallback: look for existing comment carrying hidden idempotency marker.
    const existingComments = await githubJson<GitHubCommentResponse[]>(
      fetchImpl,
      commentsUrl,
      { method: 'GET' },
      credential,
    );
    const matched = existingComments.find((c) => extractIdempotencyMarker(c.body) === idempotencyKey);
    if (matched) {
      return {
        externalObjectId: String(matched.id),
        externalNumber: payload.issueNumber,
        recoveredViaFallbackQuery: true,
        responseSummary: { commentId: matched.id, repo: payload.repo, issueNumber: payload.issueNumber },
      };
    }

    const markedBody = appendIdempotencyMarker(payload.body, idempotencyKey);
    const created = await githubJson<GitHubCommentResponse>(
      fetchImpl,
      commentsUrl,
      { method: 'POST', body: JSON.stringify({ body: markedBody }) },
      credential,
    );
    return {
      externalObjectId: String(created.id),
      externalNumber: payload.issueNumber,
      recoveredViaFallbackQuery: false,
      responseSummary: { commentId: created.id, repo: payload.repo, issueNumber: payload.issueNumber },
    };
  }

  if (payload.actionKind === 'pull_request_create' || payload.actionKind === 'code_pull_request_create') {
    const listUrl = `${baseUrl}/repos/${payload.repo}/pulls?head=${encodeURIComponent(payload.headBranch)}`;
    // Query-before-write fallback: reuse existing PR for the deterministic head branch or idempotency marker.
    const existingPrs = await githubJson<GitHubPullRequestResponse[]>(
      fetchImpl,
      listUrl,
      { method: 'GET' },
      credential,
    );
    const matched = existingPrs.find(
      (pr) =>
        (pr.headBranch ?? pr.head?.ref) === payload.headBranch || extractIdempotencyMarker(pr.body) === idempotencyKey,
    );
    if (matched) {
      return {
        externalObjectId: String(matched.number),
        externalNumber: matched.number,
        recoveredViaFallbackQuery: true,
        responseSummary: {
          pullNumber: matched.number,
          repo: payload.repo,
          headBranch: payload.headBranch,
          baseBranch: payload.baseBranch,
          requestedReviewers: matched.requestedReviewers ?? [],
          ...(payload.actionKind === 'code_pull_request_create' ? { prKind: 'code' } : {}),
        },
      };
    }

    const composedBody =
      payload.actionKind === 'code_pull_request_create'
        ? composeCodePullRequestBody({
            body: payload.body,
            ...(payload.e2eEvidenceMarkdown ? { e2eEvidenceMarkdown: payload.e2eEvidenceMarkdown } : {}),
            ...(payload.dependsOn ? { dependsOn: payload.dependsOn } : {}),
            ...(payload.linkedPullRequests ? { linkedPullRequests: payload.linkedPullRequests } : {}),
          })
        : payload.body;
    const markedBody = appendIdempotencyMarker(composedBody, idempotencyKey);
    const created = await githubJson<GitHubPullRequestResponse>(
      fetchImpl,
      `${baseUrl}/repos/${payload.repo}/pulls`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          body: markedBody,
          head: payload.headBranch,
          base: payload.baseBranch,
        }),
      },
      credential,
    );

    let reviewers: readonly string[] = created.requestedReviewers ?? [];
    if (payload.requestedReviewers && payload.requestedReviewers.length > 0) {
      const updated = await githubJson<GitHubPullRequestResponse>(
        fetchImpl,
        `${baseUrl}/repos/${payload.repo}/pulls/${String(created.number)}/requested_reviewers`,
        { method: 'POST', body: JSON.stringify({ reviewers: [...payload.requestedReviewers] }) },
        credential,
      );
      reviewers = updated.requestedReviewers ?? payload.requestedReviewers;
    }

    return {
      externalObjectId: String(created.number),
      externalNumber: created.number,
      recoveredViaFallbackQuery: false,
      responseSummary: {
        pullNumber: created.number,
        repo: payload.repo,
        headBranch: payload.headBranch,
        baseBranch: payload.baseBranch,
        requestedReviewers: reviewers,
        ...(payload.actionKind === 'code_pull_request_create' ? { prKind: 'code' } : {}),
      },
    };
  }

  if (payload.actionKind === 'pull_request_enqueue_merge_queue') {
    const prUrl = `${baseUrl}/repos/${payload.repo}/pulls/${String(payload.pullNumber)}`;
    const existingPr = await githubJson<GitHubPullRequestResponse>(fetchImpl, prUrl, { method: 'GET' }, credential);
    if (existingPr.mergeQueueEnqueued || existingPr.merged) {
      return {
        externalObjectId: String(payload.pullNumber),
        externalNumber: payload.pullNumber,
        recoveredViaFallbackQuery: true,
        responseSummary: {
          status: existingPr.merged ? 'merged' : 'enqueued',
          mode: 'merge_queue',
          repo: payload.repo,
          pullNumber: payload.pullNumber,
          alreadyEnqueued: true,
        },
      };
    }

    if (!existingPr.node_id || !existingPr.head?.sha) throw new Error('GitHub 未返回 PR 节点或提交标识');
    const result = await githubJson<GithubQueueResult>(
      fetchImpl,
      `${baseUrl}/graphql`,
      { method: 'POST', body: JSON.stringify(enqueuePullRequest(existingPr.node_id, existingPr.head.sha)) },
      credential,
    );
    const entry = result.data?.enqueuePullRequest?.mergeQueueEntry;
    const alreadyEnqueued = !!result.errors?.length && result.errors.every((e) => alreadyInMergeQueue(e.message));
    if (!alreadyEnqueued && (result.errors?.length || !entry?.id))
      throw new Error(result.errors?.map((e) => e.message).join(', ') || 'GitHub 未确认入队');
    return {
      externalObjectId: String(payload.pullNumber),
      externalNumber: payload.pullNumber,
      recoveredViaFallbackQuery: alreadyEnqueued,
      responseSummary: {
        status: 'enqueued',
        mode: 'merge_queue',
        repo: payload.repo,
        pullNumber: payload.pullNumber,
        queuePosition: entry?.position ?? null,
        alreadyEnqueued,
      },
    };
  }

  if (payload.actionKind === 'pull_request_serial_rebase_merge') {
    const prUrl = `${baseUrl}/repos/${payload.repo}/pulls/${String(payload.pullNumber)}`;
    const existingPr = await githubJson<GitHubPullRequestResponse>(fetchImpl, prUrl, { method: 'GET' }, credential);
    if (existingPr.merged) {
      return {
        externalObjectId: String(payload.pullNumber),
        externalNumber: payload.pullNumber,
        recoveredViaFallbackQuery: true,
        responseSummary: {
          status: 'merged',
          mode: 'serial_rebase_merge',
          repo: payload.repo,
          pullNumber: payload.pullNumber,
          ...(existingPr.mergeCommitSha ? { mergeCommitSha: existingPr.mergeCommitSha } : {}),
        },
      };
    }

    // 1. Rebase onto latest main; return conflict cleanly for repair loop handoff without merging.
    const rebaseRes = await githubJsonAllowConflict<{
      status: 'rebased' | 'rebase_conflict';
      baseSha?: string;
      ciStatus?: 'pending' | 'success' | 'failure';
      conflictFiles?: string[];
    }>(
      fetchImpl,
      `${baseUrl}/repos/${payload.repo}/pulls/${String(payload.pullNumber)}/rebase`,
      { method: 'POST', body: JSON.stringify({ idempotencyKey }) },
      credential,
    );
    if (!rebaseRes.ok || rebaseRes.data.status === 'rebase_conflict') {
      return {
        externalObjectId: String(payload.pullNumber),
        externalNumber: payload.pullNumber,
        recoveredViaFallbackQuery: false,
        responseSummary: {
          status: 'rebase_conflict',
          mode: 'serial_rebase_merge',
          repo: payload.repo,
          pullNumber: payload.pullNumber,
          conflictFiles: rebaseRes.data.conflictFiles ?? [],
          handoffToRepairLoop: true,
        },
      };
    }

    // 2. Verify latest main CI passed before executing merge.
    if (rebaseRes.data.ciStatus && rebaseRes.data.ciStatus !== 'success') {
      return {
        externalObjectId: String(payload.pullNumber),
        externalNumber: payload.pullNumber,
        recoveredViaFallbackQuery: false,
        responseSummary: {
          status: 'ci_not_passed',
          mode: 'serial_rebase_merge',
          repo: payload.repo,
          pullNumber: payload.pullNumber,
          reason: `CI status is "${rebaseRes.data.ciStatus}" after rebase onto ${rebaseRes.data.baseSha ?? 'main'}`,
        },
      };
    }

    // 3. Merge rebased PR.
    const mergeRes = await githubJsonAllowConflict<{
      status: 'merged' | 'ci_not_passed' | 'merge_failed';
      sha?: string;
      reason?: string;
    }>(
      fetchImpl,
      `${baseUrl}/repos/${payload.repo}/pulls/${String(payload.pullNumber)}/merge`,
      {
        method: 'PUT',
        body: JSON.stringify({
          idempotencyKey,
          mergeMethod: 'rebase',
          ...(payload.expectedHeadSha ? { expectedHeadSha: payload.expectedHeadSha } : {}),
        }),
      },
      credential,
    );
    if (!mergeRes.ok || mergeRes.data.status !== 'merged') {
      return {
        externalObjectId: String(payload.pullNumber),
        externalNumber: payload.pullNumber,
        recoveredViaFallbackQuery: false,
        responseSummary: {
          status: mergeRes.data.status === 'ci_not_passed' ? 'ci_not_passed' : 'merge_failed',
          mode: 'serial_rebase_merge',
          repo: payload.repo,
          pullNumber: payload.pullNumber,
          reason: mergeRes.data.reason ?? `Merge failed on ${payload.repo}#${String(payload.pullNumber)}`,
        },
      };
    }

    return {
      externalObjectId: String(payload.pullNumber),
      externalNumber: payload.pullNumber,
      recoveredViaFallbackQuery: false,
      responseSummary: {
        status: 'merged',
        mode: 'serial_rebase_merge',
        repo: payload.repo,
        pullNumber: payload.pullNumber,
        ...(mergeRes.data.sha ? { mergeCommitSha: mergeRes.data.sha } : {}),
        ...(rebaseRes.data.baseSha ? { rebasedOntoSha: rebaseRes.data.baseSha } : {}),
      },
    };
  }

  if (payload.actionKind !== 'pull_request_reviewers') {
    throw new FasrunError(
      ErrorCodes.SERVICE_NOT_IMPLEMENTED,
      `GitHub provider does not support writeback actionKind "${payload.actionKind}"`,
      { actionKind: payload.actionKind, problemCode: 'connect.github_unsupported_writeback' },
    );
  }

  // pull_request_reviewers
  const pulls = await githubJson<GitHubPullRequestResponse[]>(
    fetchImpl,
    `${baseUrl}/repos/${payload.repo}/pulls`,
    { method: 'GET' },
    credential,
  );
  const existingPr = pulls.find((p) => p.number === payload.pullNumber);
  const currentReviewers = new Set(existingPr?.requestedReviewers ?? []);
  const missingReviewers = payload.reviewers.filter((r) => !currentReviewers.has(r));

  if (existingPr && missingReviewers.length === 0) {
    return {
      externalObjectId: String(payload.pullNumber),
      externalNumber: payload.pullNumber,
      recoveredViaFallbackQuery: true,
      responseSummary: {
        pullNumber: payload.pullNumber,
        repo: payload.repo,
        requestedReviewers: [...currentReviewers],
      },
    };
  }

  const updated = await githubJson<GitHubPullRequestResponse>(
    fetchImpl,
    `${baseUrl}/repos/${payload.repo}/pulls/${String(payload.pullNumber)}/requested_reviewers`,
    { method: 'POST', body: JSON.stringify({ reviewers: [...payload.reviewers] }) },
    credential,
  );
  return {
    externalObjectId: String(payload.pullNumber),
    externalNumber: payload.pullNumber,
    recoveredViaFallbackQuery: false,
    responseSummary: {
      pullNumber: payload.pullNumber,
      repo: payload.repo,
      requestedReviewers: updated.requestedReviewers ?? payload.reviewers,
    },
  };
}

/** Fetches updated issues, comments, PRs, and reviews since `sinceIso` and maps them to deterministic inbox items (D-9). */
export async function fetchGitHubReconciliationItems(input: {
  readonly config: Readonly<Record<string, unknown>>;
  readonly repo: string;
  readonly sinceIso: string;
  readonly credential?: string;
  readonly fetchFn?: typeof fetch;
}): Promise<readonly ProviderReconcileItem[]> {
  const baseUrl = resolveApiBaseUrl(input.config);
  const fetchImpl = input.fetchFn ?? fetch;
  const snapshot = await githubJson<GitHubReconcileSnapshotResponse>(
    fetchImpl,
    `${baseUrl}/repos/${input.repo}/reconcile?since=${encodeURIComponent(input.sinceIso)}`,
    { method: 'GET' },
    input.credential,
  );

  const items: ProviderReconcileItem[] = [];
  const issueByNumber = new Map(snapshot.issues.map((i) => [i.number, i]));
  const prByNumber = new Map(snapshot.pullRequests.map((p) => [p.number, p]));

  for (const issue of snapshot.issues) {
    items.push({
      deliveryId: buildReconcileDeliveryId('issue', issue.repo, String(issue.number), issue.updatedAt),
      eventType: 'issues',
      action: 'reconciled',
      updatedAt: issue.updatedAt,
      payloadSummary: { source: 'reconcile', repo: issue.repo, number: issue.number, kind: 'issue' },
      workItem: {
        repo: issue.repo,
        externalId: `${issue.repo}#${String(issue.number)}`,
        externalNumber: issue.number,
        kind: 'issue',
        title: issue.title,
        bodyText: issue.body,
        authorExternalId: issue.authorLogin,
        state: issue.state,
        assignees: [...issue.assignees],
        labels: [...issue.labels],
      },
    });
  }

  for (const comment of snapshot.comments) {
    const parent = issueByNumber.get(comment.issueNumber);
    items.push({
      deliveryId: buildReconcileDeliveryId('comment', comment.repo, String(comment.id), comment.updatedAt),
      eventType: 'issue_comment',
      action: 'reconciled',
      updatedAt: comment.updatedAt,
      payloadSummary: { source: 'reconcile', repo: comment.repo, number: comment.issueNumber, commentId: comment.id },
      workItem: {
        repo: comment.repo,
        externalId: `${comment.repo}#${String(comment.issueNumber)}`,
        externalNumber: comment.issueNumber,
        kind: 'issue',
        title: parent?.title ?? `Issue #${String(comment.issueNumber)}`,
        bodyText: parent?.body ?? '',
        authorExternalId: parent?.authorLogin ?? comment.authorLogin,
        state: parent?.state ?? 'open',
        assignees: parent ? [...parent.assignees] : [],
        labels: parent ? [...parent.labels] : [],
      },
      message: {
        externalThreadId: `${comment.repo}#${String(comment.issueNumber)}`,
        topic: parent?.title ?? `Issue #${String(comment.issueNumber)}`,
        externalMessageId: String(comment.id),
        authorExternalId: comment.authorLogin,
        messageKind: 'comment',
        bodyText: comment.body,
      },
    });
  }

  for (const pr of snapshot.pullRequests) {
    items.push({
      deliveryId: buildReconcileDeliveryId('pull_request', pr.repo, String(pr.number), pr.updatedAt),
      eventType: 'pull_request',
      action: 'reconciled',
      updatedAt: pr.updatedAt,
      payloadSummary: { source: 'reconcile', repo: pr.repo, number: pr.number, kind: 'pull_request' },
      workItem: {
        repo: pr.repo,
        externalId: `${pr.repo}!${String(pr.number)}`,
        externalNumber: pr.number,
        kind: 'pull_request',
        title: pr.title,
        bodyText: pr.body,
        authorExternalId: pr.authorLogin,
        state: pr.state,
        assignees: [],
        labels: [],
        headBranch: pr.headBranch,
        baseBranch: pr.baseBranch,
      },
    });
  }

  for (const review of snapshot.reviews) {
    const parent = prByNumber.get(review.pullNumber);
    items.push({
      deliveryId: buildReconcileDeliveryId('review', review.repo, String(review.id), review.submittedAt),
      eventType: 'pull_request_review',
      action: 'submitted',
      updatedAt: review.submittedAt,
      payloadSummary: {
        source: 'reconcile',
        repo: review.repo,
        number: review.pullNumber,
        reviewId: review.id,
        reviewState: review.state,
      },
      workItem: {
        repo: review.repo,
        externalId: `${review.repo}!${String(review.pullNumber)}`,
        externalNumber: review.pullNumber,
        kind: 'pull_request',
        title: parent?.title ?? `PR #${String(review.pullNumber)}`,
        bodyText: parent?.body ?? '',
        authorExternalId: parent?.authorLogin ?? review.authorLogin,
        state: parent?.state ?? 'open',
        assignees: [],
        labels: [],
        headBranch: parent?.headBranch ?? null,
        baseBranch: parent?.baseBranch ?? null,
      },
      message: {
        externalThreadId: `${review.repo}!${String(review.pullNumber)}`,
        topic: parent?.title ?? `PR #${String(review.pullNumber)}`,
        externalMessageId: String(review.id),
        authorExternalId: review.authorLogin,
        messageKind: 'review',
        reviewState: review.state,
        bodyText: review.body,
      },
    });
  }

  return items;
}
