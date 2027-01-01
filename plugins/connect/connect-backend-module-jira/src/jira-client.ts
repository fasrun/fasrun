// Jira Cloud REST v3 client for idempotent writebacks (comments + transitions), health checks, and JQL reconciliation (SF-8 T005, D-5, R-connect-008).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  appendIdempotencyMarker,
  buildReconcileDeliveryId,
  extractIdempotencyMarker,
  type WritebackActionPayload,
} from '@fasrun/plugin-connect-common';
import type { ProviderReconcileItem, ProviderWritebackOutcome } from '@fasrun/plugin-connect-node';
import { normalizeJiraWebhookPayload } from './webhook.js';

interface JiraCommentDto {
  readonly id: string;
  readonly body: unknown;
  readonly author?: { readonly accountId?: string; readonly displayName?: string };
  readonly updated?: string;
  readonly created?: string;
}

interface JiraIssueDto {
  readonly id: string;
  readonly key: string;
  readonly fields: Record<string, unknown>;
}

interface JiraSearchResponseDto {
  readonly nextPageToken?: string;
  readonly total: number;
  readonly issues: readonly JiraIssueDto[];
}

interface JiraTransitionsResponseDto {
  readonly transitions: readonly {
    readonly id: string;
    readonly name: string;
    readonly to?: { readonly name?: string };
  }[];
}

function resolveSiteUrl(config: Readonly<Record<string, unknown>>): string {
  const raw = typeof config['siteUrl'] === 'string' ? config['siteUrl'].trim() : '';
  if (!raw) {
    throw new FasrunError(ErrorCodes.CONFIG_INVALID, 'Jira integration configuration is missing siteUrl', {
      problemCode: 'connect.jira_site_url_missing',
    });
  }
  return raw.replace(/\/+$/, '');
}

export function createJiraAuthHeader(
  accountEmail: string | undefined,
  apiToken: string | undefined,
): string | undefined {
  if (!apiToken || /[\r\n]/.test(apiToken)) return undefined;
  if (accountEmail && accountEmail.trim().length > 0 && !/[\r\n]/.test(accountEmail)) {
    const encoded = Buffer.from(`${accountEmail.trim()}:${apiToken}`, 'utf8').toString('base64');
    return `Basic ${encoded}`;
  }
  return `Bearer ${apiToken}`;
}

async function jiraFetchJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  authHeader: string | undefined,
): Promise<T> {
  const headers: Record<string, string> = {
    accept: 'application/json',
    'content-type': 'application/json',
    ...(authHeader ? { authorization: authHeader } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  const response = await fetchImpl(url, { ...init, headers });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new FasrunError(
      response.status === 401 || response.status === 403
        ? ErrorCodes.UNAUTHORIZED
        : response.status === 404
          ? ErrorCodes.NOT_FOUND
          : ErrorCodes.VALIDATION_FAILED,
      `Jira Cloud REST API returned HTTP ${String(response.status)}: ${text}`,
      { problemCode: 'connect.jira_api_error', status: response.status },
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function extractCommentText(body: unknown): string {
  if (typeof body === 'string') return body;
  if (body && typeof body === 'object' && 'text' in body && typeof (body as { text?: unknown }).text === 'string') {
    return (body as { text: string }).text;
  }
  return '';
}

/** Verifies Jira Cloud credentials & endpoint connectivity via GET /rest/api/3/myself. */
export async function checkJiraHealth(input: {
  /** Verification gateways must classify transport failures before sanitizing the response. */
  readonly throwOnError?: boolean;
  readonly config: Readonly<Record<string, unknown>>;
  readonly credential?: string;
  readonly fetchFn?: typeof fetch;
}): Promise<{ readonly healthy: boolean; readonly accountId?: string; readonly error?: string }> {
  const fetchImpl = input.fetchFn ?? fetch;
  try {
    const siteUrl = resolveSiteUrl(input.config);
    const email = typeof input.config['accountEmail'] === 'string' ? input.config['accountEmail'] : undefined;
    const authHeader = createJiraAuthHeader(email, input.credential);
    const me = await jiraFetchJson<{ accountId?: string }>(
      fetchImpl,
      `${siteUrl}/rest/api/3/myself`,
      { method: 'GET' },
      authHeader,
    );
    return { healthy: true, ...(me.accountId ? { accountId: me.accountId } : {}) };
  } catch (err) {
    if (input.throwOnError) throw err;
    return { healthy: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Executes idempotent Jira Cloud outbound writebacks:
 * - `issue_comment`: checks existing comments for `<!-- fasrun-idempotency:<key> -->` before posting.
 * - `issue_transition`: checks current status before invoking `POST /rest/api/3/issue/:issueKey/transitions`.
 */
export async function executeJiraWriteback(input: {
  readonly config: Readonly<Record<string, unknown>>;
  readonly idempotencyKey: string;
  readonly payload: WritebackActionPayload;
  readonly credential?: string;
  readonly fetchFn?: typeof fetch;
}): Promise<ProviderWritebackOutcome> {
  const fetchImpl = input.fetchFn ?? fetch;
  const siteUrl = resolveSiteUrl(input.config);
  const email = typeof input.config['accountEmail'] === 'string' ? input.config['accountEmail'] : undefined;
  const authHeader = createJiraAuthHeader(email, input.credential);

  if (input.payload.actionKind === 'issue_comment') {
    const issueKey = input.payload.issueKey ?? `${input.payload.repo}-${String(input.payload.issueNumber)}`;
    // Query-before-write fallback: look for existing comment carrying our exact idempotency marker.
    const existing = await jiraFetchJson<{ comments: readonly JiraCommentDto[] }>(
      fetchImpl,
      `${siteUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
      { method: 'GET' },
      authHeader,
    );
    const matched = existing.comments.find(
      (c) => extractIdempotencyMarker(extractCommentText(c.body)) === input.idempotencyKey,
    );
    if (matched) {
      return {
        externalObjectId: matched.id,
        externalNumber: input.payload.issueNumber,
        recoveredViaFallbackQuery: true,
        responseSummary: {
          provider: 'jira',
          issueKey,
          commentId: matched.id,
          idempotencyKey: input.idempotencyKey,
        },
      };
    }

    const markedBody = appendIdempotencyMarker(input.payload.body, input.idempotencyKey);
    const created = await jiraFetchJson<JiraCommentDto>(
      fetchImpl,
      `${siteUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`,
      {
        method: 'POST',
        headers: { 'x-idempotency-key': input.idempotencyKey },
        body: JSON.stringify({ body: markedBody }),
      },
      authHeader,
    );

    return {
      externalObjectId: created.id,
      externalNumber: input.payload.issueNumber,
      recoveredViaFallbackQuery: false,
      responseSummary: {
        provider: 'jira',
        issueKey,
        commentId: created.id,
        idempotencyKey: input.idempotencyKey,
      },
    };
  }

  if (input.payload.actionKind === 'issue_transition') {
    const { issueKey, targetStatus } = input.payload;
    const current = await jiraFetchJson<JiraIssueDto>(
      fetchImpl,
      `${siteUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`,
      { method: 'GET' },
      authHeader,
    );
    const statusObj = current.fields['status'] as { name?: string } | undefined;
    if (statusObj?.name && statusObj.name.trim().toLowerCase() === targetStatus.trim().toLowerCase()) {
      return {
        externalObjectId: issueKey,
        recoveredViaFallbackQuery: true,
        responseSummary: {
          provider: 'jira',
          issueKey,
          status: statusObj.name,
          alreadyInTargetStatus: true,
        },
      };
    }

    const available = await jiraFetchJson<JiraTransitionsResponseDto>(
      fetchImpl,
      `${siteUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`,
      { method: 'GET' },
      authHeader,
    );
    const targetLower = targetStatus.trim().toLowerCase();
    const transition = available.transitions.find(
      (t) => t.name.trim().toLowerCase() === targetLower || t.to?.name?.trim().toLowerCase() === targetLower,
    );
    if (!transition) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Jira issue "${issueKey}" has no available transition to "${targetStatus}"`,
        { issueKey, targetStatus, problemCode: 'connect.jira_transition_not_found' },
      );
    }

    await jiraFetchJson<void>(
      fetchImpl,
      `${siteUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`,
      {
        method: 'POST',
        headers: { 'x-idempotency-key': input.idempotencyKey },
        body: JSON.stringify({ transition: { id: transition.id } }),
      },
      authHeader,
    );

    return {
      externalObjectId: issueKey,
      recoveredViaFallbackQuery: false,
      responseSummary: {
        provider: 'jira',
        issueKey,
        transitionId: transition.id,
        status: transition.to?.name ?? transition.name,
      },
    };
  }

  throw new FasrunError(
    ErrorCodes.SERVICE_NOT_IMPLEMENTED,
    `Jira provider does not support writeback actionKind "${input.payload.actionKind}"`,
    { actionKind: input.payload.actionKind, problemCode: 'connect.jira_unsupported_writeback' },
  );
}

/**
 * Pulls Jira Cloud issues updated since `sinceIso` via JQL `project = "<repo>" AND updated >= "<sinceIso>"`
 * and converts every issue & recent comment into inbox-ready reconciliation items (D-5, R-connect-008.S1).
 */
export async function fetchJiraReconciliationItems(input: {
  readonly config: Readonly<Record<string, unknown>>;
  readonly repo: string;
  readonly sinceIso: string;
  readonly credential?: string;
  readonly fetchFn?: typeof fetch;
}): Promise<readonly ProviderReconcileItem[]> {
  const fetchImpl = input.fetchFn ?? fetch;
  const siteUrl = resolveSiteUrl(input.config);
  const email = typeof input.config['accountEmail'] === 'string' ? input.config['accountEmail'] : undefined;
  const authHeader = createJiraAuthHeader(email, input.credential);

  const projectKey = input.repo.trim();
  const sinceMs = Date.parse(input.sinceIso);
  if (!/^[a-z0-9_]+$/i.test(projectKey) || !Number.isFinite(sinceMs)) throw new Error('Invalid reconciliation scope');
  const minutes = Math.max(1, Math.ceil((Date.now() - sinceMs) / 60000) + 1);
  const jql = 'project = "' + projectKey + '" AND updated >= "-' + minutes + 'm" ORDER BY updated ASC';
  const items: ProviderReconcileItem[] = [];
  const tokens = new Set<string>();
  let nextPageToken: string | undefined;
  do {
    const searchRes: JiraSearchResponseDto = await jiraFetchJson<JiraSearchResponseDto>(
      fetchImpl,
      siteUrl + '/rest/api/3/search/jql',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ jql, fields: ['*all'], maxResults: 100, nextPageToken }),
      },
      authHeader,
    );
    nextPageToken = searchRes.nextPageToken;
    if (nextPageToken) {
      if (tokens.has(nextPageToken)) throw Error('Repeated Jira cursor');
      tokens.add(nextPageToken);
    }
    for (const issue of searchRes.issues) {
      const updatedAt =
        typeof issue.fields['updated'] === 'string' ? issue.fields['updated'] : new Date().toISOString();
      if (Date.parse(updatedAt) < sinceMs) continue;
      const normalizedIssue = normalizeJiraWebhookPayload('jira:issue_updated', { issue }, input.config);
      items.push({
        deliveryId: buildReconcileDeliveryId('issue', projectKey, issue.key, updatedAt),
        eventType: normalizedIssue.eventType,
        ...(normalizedIssue.action ? { action: normalizedIssue.action } : {}),
        updatedAt,
        payloadSummary: { ...normalizedIssue.payloadSummary, reconciled: true },
        ...(normalizedIssue.workItem ? { workItem: normalizedIssue.workItem } : {}),
      });

      const commentContainer = issue.fields['comment'] as { comments?: readonly JiraCommentDto[] } | undefined;
      for (const c of commentContainer?.comments ?? []) {
        const cUpdated = c.updated ?? c.created ?? updatedAt;
        if (Number.isFinite(sinceMs) && Date.parse(cUpdated) < sinceMs) continue;
        const normalizedComment = normalizeJiraWebhookPayload('comment_created', { issue, comment: c }, input.config);
        items.push({
          deliveryId: buildReconcileDeliveryId('comment', projectKey, `${issue.key}:${c.id}`, cUpdated),
          eventType: normalizedComment.eventType,
          ...(normalizedComment.action ? { action: normalizedComment.action } : {}),
          updatedAt: cUpdated,
          payloadSummary: { ...normalizedComment.payloadSummary, reconciled: true },
          ...(normalizedComment.workItem ? { workItem: normalizedComment.workItem } : {}),
          ...(normalizedComment.message ? { message: normalizedComment.message } : {}),
        });
      }
    }
  } while (nextPageToken);
  return items;
}
