// Jira Cloud webhook HMAC-SHA256 verification and configurable field/status normalization (SF-8 T005, D-5, R-connect-008).
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  inboundTicketMapping,
  mapJiraUnifiedStatusToWorkItemState,
  resolveJiraUnifiedStatus,
  type JiraFieldMapping,
  type JiraTeamStatusMap,
  type NormalizedWebhookMessageInput,
  type NormalizedWebhookWorkItemInput,
} from '@fasrun/plugin-connect-common';
import type { NormalizedProviderWebhook } from '@fasrun/plugin-connect-node';

export type NormalizedJiraWebhook = NormalizedProviderWebhook;

/** Constant-time HMAC-SHA256 verification against exact raw Jira webhook bytes (`sha256=<hex>`). */
export function verifyJiraWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  webhookSecret: string,
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const trimmed = signatureHeader.trim();
  const providedHex = trimmed.startsWith('sha256=') ? trimmed.slice('sha256='.length) : trimmed;
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) return false;

  const expectedHex = createHmac('sha256', webhookSecret)
    .update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8'))
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : undefined;
}

function extractText(val: unknown): string {
  if (typeof val === 'string') return val;
  const rec = asRecord(val);
  if (!rec) return '';
  if (typeof rec['text'] === 'string') return rec['text'];
  if (Array.isArray(rec['content'])) {
    const parts: string[] = [];
    const walk = (nodes: unknown[]) => {
      for (const n of nodes) {
        const obj = asRecord(n);
        if (!obj) continue;
        if (typeof obj['text'] === 'string') parts.push(obj['text']);
        if (Array.isArray(obj['content'])) walk(obj['content']);
      }
    };
    walk(rec['content']);
    return parts.join('\n');
  }
  return '';
}

function readNamedField(fields: Record<string, unknown>, fieldKey: string): string | undefined {
  const val = fields[fieldKey];
  if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  const rec = asRecord(val);
  if (rec) {
    if (typeof rec['name'] === 'string' && rec['name'].trim().length > 0) return rec['name'].trim();
    if (typeof rec['value'] === 'string' && rec['value'].trim().length > 0) return rec['value'].trim();
    if (typeof rec['displayName'] === 'string' && rec['displayName'].trim().length > 0)
      return rec['displayName'].trim();
    if (typeof rec['accountId'] === 'string' && rec['accountId'].trim().length > 0) return rec['accountId'].trim();
  }
  return undefined;
}

function parseIssueNumber(issueKey: string, fallbackId: string): number {
  const match = /-(\d+)$/.exec(issueKey);
  if (match?.[1]) {
    const num = Number.parseInt(match[1], 10);
    if (Number.isInteger(num) && num >= 1) return num;
  }
  const numericFallback = Number.parseInt(fallbackId.replace(/\D/g, ''), 10);
  return Number.isInteger(numericFallback) && numericFallback >= 1 ? numericFallback : 1;
}

/**
 * Normalizes a Jira Cloud webhook payload (`jira:issue_created`, `jira:issue_updated`, `comment_created`)
 * into unified work-item & discussion inputs. Raw description/comment bodies are forwarded strictly as
 * text to be stored via `DataRef` with `trust = 'untrusted'` in core inbox (R-connect-008.S2).
 */
export function normalizeJiraWebhookPayload(
  eventType: string,
  payload: Record<string, unknown>,
  config?: Readonly<Record<string, unknown>>,
): NormalizedJiraWebhook {
  const issue = asRecord(payload['issue']);
  const fields = asRecord(issue?.['fields']);
  const comment = asRecord(payload['comment']);
  const fieldMapping = asRecord(config?.['fieldMapping']) as JiraFieldMapping | undefined;
  const teamStatusMap = asRecord(config?.['teamStatusMap']) as JiraTeamStatusMap | undefined;
  const teamId = typeof config?.['teamId'] === 'string' ? config['teamId'] : undefined;

  const issueKey = typeof issue?.['key'] === 'string' && issue['key'].trim() ? issue['key'].trim() : undefined;
  const issueId = typeof issue?.['id'] === 'string' && issue['id'].trim() ? issue['id'].trim() : '1';
  const projectObj = asRecord(fields?.['project']);
  const projectKey =
    (typeof projectObj?.['key'] === 'string' && projectObj['key'].trim() ? projectObj['key'].trim() : undefined) ??
    (issueKey?.includes('-') ? issueKey.split('-')[0] : undefined) ??
    (typeof config?.['projectKey'] === 'string' ? config['projectKey'] : 'JIRA');

  const payloadSummary: Record<string, unknown> = {
    webhookEvent: eventType,
    projectKey,
    ...(issueKey ? { issueKey } : {}),
  };

  if (!issue || !fields || !issueKey) {
    return {
      eventType,
      payloadSummary,
    };
  }

  const mapping = inboundTicketMapping(config);
  const issueTypeKey = mapping.field('type', fieldMapping?.issueTypeField ?? 'issuetype');
  const priorityKey = mapping.field('priority', fieldMapping?.priorityField ?? 'priority');
  const labelsKey = fieldMapping?.labelsField ?? 'labels';
  const assigneeKey = mapping.field('assignee', fieldMapping?.assigneeField ?? 'assignee');

  const issueType = readNamedField(fields, issueTypeKey) ?? 'Task';
  const priority = readNamedField(fields, priorityKey) ?? 'Medium';
  const rawStatus = readNamedField(fields, mapping.field('status', 'status')) ?? 'To Do';
  const unifiedStatus =
    mapping.status(rawStatus) ??
    resolveJiraUnifiedStatus(rawStatus, {
      ...(teamId ? { teamId } : {}),
      projectKey,
      ...(teamStatusMap ? { teamStatusMap } : {}),
    });
  const state = mapJiraUnifiedStatusToWorkItemState(unifiedStatus);

  const rawLabels = fields[labelsKey];
  const baseLabels = Array.isArray(rawLabels) ? rawLabels.filter((l): l is string => typeof l === 'string') : [];
  const enrichedLabels = [
    ...new Set([
      ...baseLabels,
      `jira:type:${issueType.toLowerCase()}`,
      `jira:priority:${priority.toLowerCase()}`,
      `jira:status:${unifiedStatus}`,
    ]),
  ];

  const assigneeField = fields[assigneeKey];
  const assigneeRec = asRecord(assigneeField);
  const assigneeId =
    (typeof assigneeRec?.['accountId'] === 'string' ? assigneeRec['accountId'] : undefined) ??
    (typeof assigneeRec?.['displayName'] === 'string' ? assigneeRec['displayName'] : undefined) ??
    (typeof assigneeField === 'string' && assigneeField.trim().length > 0 ? assigneeField.trim() : undefined);

  const reporterRec = asRecord(fields['reporter']);
  const authorExternalId =
    (typeof reporterRec?.['accountId'] === 'string' ? reporterRec['accountId'] : undefined) ??
    (typeof reporterRec?.['displayName'] === 'string' ? reporterRec['displayName'] : undefined) ??
    'jira-unknown';

  const title = fields[mapping.field('title', 'summary')];
  const summary = typeof title === 'string' && title.trim() ? title.trim() : issueKey;
  const description = extractText(fields[mapping.field('description', 'description')]);

  payloadSummary['jiraStatus'] = rawStatus;
  payloadSummary['unifiedStatus'] = unifiedStatus;
  payloadSummary['issueType'] = issueType;
  payloadSummary['priority'] = priority;
  if (Array.isArray(fields.components))
    payloadSummary.components = fields.components
      .slice(0, 40)
      .map((c) => asRecord(c)?.name)
      .filter((x) => typeof x === 'string');
  const changes = asRecord(payload.changelog)?.items;
  if (
    assigneeId &&
    assigneeRec?.accountId === assigneeId &&
    Array.isArray(changes) &&
    changes.some((c) => asRecord(c)?.field === 'assignee' && asRecord(c)?.to === assigneeId)
  ) {
    payloadSummary.assignedTo = assigneeId;
    payloadSummary.assignedBy = asRecord(payload.user)?.accountId;
  }
  payloadSummary.senderType = asRecord(payload.user)?.accountType;
  if (assigneeId) payloadSummary['assignee'] = assigneeId;

  const workItem: NormalizedWebhookWorkItemInput = {
    repo: projectKey,
    externalId: issueKey,
    externalNumber: parseIssueNumber(issueKey, issueId),
    kind: 'issue',
    title: summary,
    bodyText: description,
    authorExternalId,
    state,
    assignees: assigneeId ? [assigneeId] : [],
    labels: enrichedLabels,
  };

  let message: NormalizedWebhookMessageInput | undefined;
  if (comment) {
    const commentId =
      typeof comment['id'] === 'string' || typeof comment['id'] === 'number' ? String(comment['id']) : '';
    const commentAuthorRec = asRecord(comment['author']);
    const commentAuthor =
      (typeof commentAuthorRec?.['accountId'] === 'string' ? commentAuthorRec['accountId'] : undefined) ??
      (typeof commentAuthorRec?.['displayName'] === 'string' ? commentAuthorRec['displayName'] : undefined) ??
      authorExternalId;
    if (commentId) {
      message = {
        externalThreadId: `jira-issue:${issueKey}`,
        topic: summary,
        externalMessageId: commentId,
        authorExternalId: commentAuthor,
        messageKind: 'comment',
        bodyText: extractText(comment['body']),
      };
      payloadSummary['commentId'] = commentId;
    }
  }

  const action =
    eventType === 'jira:issue_created'
      ? 'created'
      : eventType === 'jira:issue_updated'
        ? 'updated'
        : eventType === 'comment_created'
          ? 'commented'
          : eventType;

  return {
    eventType,
    action,
    payloadSummary,
    workItem,
    ...(message ? { message } : {}),
  };
}
