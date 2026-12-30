// GitHub webhook HMAC-SHA256 verification and payload normalization (SF-5 T008, D-8, R-connect-002).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { inboundTicketMapping } from '@fasrun/plugin-connect-common';
import type {
  NormalizedWebhookMessageInput,
  NormalizedWebhookWorkItemInput,
  PullRequestReviewState,
  WorkItemState,
} from '@fasrun/plugin-connect-common';

/** Verifies GitHub's `X-Hub-Signature-256` HMAC-SHA256 header against exact raw request bytes using `timingSafeEqual`. */
export function verifyGitHubWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  webhookSecret: string,
): boolean {
  if (!signatureHeader || !webhookSecret || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const providedHex = signatureHeader.slice('sha256='.length);
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) {
    return false;
  }
  const expectedHex = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.byteLength !== expectedBuf.byteLength) return false;
  return timingSafeEqual(providedBuf, expectedBuf);
}

export interface NormalizedGitHubWebhook {
  readonly eventType: string;
  readonly action?: string;
  readonly payloadSummary: Readonly<Record<string, unknown>>;
  readonly workItem?: NormalizedWebhookWorkItemInput;
  readonly message?: NormalizedWebhookMessageInput;
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

function asString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function asNumber(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function asIdString(val: unknown, fallback: string): string {
  if (typeof val === 'string' && val.length > 0) return val;
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return fallback;
}

function extractRepo(payload: Record<string, unknown>): string {
  const repository = asRecord(payload.repository);
  const fullName = asString(repository.full_name);
  if (fullName) return fullName;
  const repoDirect = asString(payload.repo);
  return repoDirect || 'unknown/repo';
}

function extractLogin(obj: unknown, fallback = 'unknown'): string {
  if (typeof obj === 'string' && obj.length > 0) return obj;
  const rec = asRecord(obj);
  return asString(rec.login) || asString(rec.id) || fallback;
}

function extractStringArray(val: unknown, key?: string): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === 'string') {
      out.push(item);
    } else if (key && item && typeof item === 'object') {
      const extracted = asString((item as Record<string, unknown>)[key]);
      if (extracted) out.push(extracted);
    }
  }
  return out;
}

function normalizeState(raw: string, merged?: boolean): WorkItemState {
  if (merged) return 'merged';
  if (raw === 'closed' || raw === 'merged') return raw;
  return 'open';
}

/** Normalizes GitHub webhook events (`issues`, `issue_comment`, `pull_request`, `pull_request_review`) into unified connect inputs. */
export function normalizeGitHubWebhookPayload(
  eventType: string,
  rawPayload: Record<string, unknown>,
  config?: Readonly<Record<string, unknown>>,
): NormalizedGitHubWebhook {
  const action = asString(rawPayload.action) || undefined;
  const repo = extractRepo(rawPayload);

  function ticketContent(issue: Record<string, unknown>, number: number) {
    const mapping = inboundTicketMapping(config);
    const rawState = asString(issue[mapping.field('status', 'state')], 'open');
    const status = mapping.status(rawState);
    const state: WorkItemState = status ? (status === 'done' ? 'closed' : 'open') : normalizeState(rawState);
    return {
      title: asString(issue[mapping.field('title', 'title')], `Issue #${String(number)}`),
      bodyText: asString(issue[mapping.field('description', 'body')], ''),
      authorExternalId: extractLogin(issue.user ?? issue.authorLogin),
      state,
      assignees: extractStringArray(issue[mapping.field('assignee', 'assignees')], 'login'),
      labels: extractStringArray(issue[mapping.field('priority', 'labels')], 'name'),
    };
  }

  if (eventType === 'issues') {
    const issue = asRecord(rawPayload.issue);
    const number = asNumber(issue.number, 1);
    const externalId = asIdString(issue.id, `${repo}#${String(number)}`);
    const workItem: NormalizedWebhookWorkItemInput = {
      repo,
      externalId,
      externalNumber: number,
      kind: 'issue',
      ...ticketContent(issue, number),
    };
    return {
      eventType,
      ...(action ? { action } : {}),
      payloadSummary: {
        repo,
        number,
        senderType: asString(asRecord(rawPayload.sender).type),
        githubUserId: asIdString(asRecord(issue.user).id, ''),
        ...(action === 'assigned'
          ? {
              assignedBy: asIdString(asRecord(rawPayload.sender).id, ''),
              assignedTo: extractLogin(rawPayload.assignee),
            }
          : {}),
        kind: 'issue',
        action: action ?? 'unknown',
      },
      workItem,
    };
  }

  if (eventType === 'issue_comment') {
    const issue = asRecord(rawPayload.issue);
    const comment = asRecord(rawPayload.comment);
    const number = asNumber(issue.number, 1);
    const externalId = asIdString(issue.id, `${repo}#${String(number)}`);
    const workItem: NormalizedWebhookWorkItemInput = {
      repo,
      externalId,
      externalNumber: number,
      kind: issue.pull_request ? 'pull_request' : 'issue',
      ...ticketContent(issue, number),
    };
    const commentId = asIdString(comment.id, `comment-${String(Date.now())}`);
    const message: NormalizedWebhookMessageInput = {
      externalThreadId: `${repo}#${String(number)}`,
      topic: workItem.title,
      externalMessageId: commentId,
      authorExternalId: extractLogin(comment.user ?? comment.authorLogin),
      messageKind: 'comment',
      bodyText: asString(comment.body, ''),
    };
    return {
      eventType,
      ...(action ? { action } : {}),
      payloadSummary: {
        repo,
        number,
        githubUserId: asIdString(asRecord(comment.user).id, ''),
        commentId,
        action: action ?? 'created',
      },
      workItem,
      message,
    };
  }

  if (eventType === 'check_run' && action === 'completed') {
    const check = asRecord(rawPayload.check_run);
    if (
      ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'].includes(
        asString(check.conclusion),
      ) &&
      Array.isArray(check.pull_requests)
    ) {
      const pr = check.pull_requests
        .map(asRecord)
        .find((item) => /^fasrun\/WRK-\d+(?:-spec|-attempt-\d+)?$/.test(asString(asRecord(item.head).ref)));
      if (pr && pr.number && pr.id) {
        const normalized = normalizeGitHubWebhookPayload('pull_request', { ...rawPayload, pull_request: pr }, config);
        return { ...normalized, eventType };
      }
    }
  }
  const senderType = asString(asRecord(rawPayload.sender).type);
  if (
    action &&
    ((eventType === 'dependabot_alert' && ['created', 'reintroduced'].includes(action)) ||
      (eventType === 'code_scanning_alert' && ['created', 'reopened', 'reopened_by_user'].includes(action)))
  ) {
    const alert = asRecord(rawPayload.alert),
      rule = asRecord(alert.rule),
      advisory = asRecord(alert.security_advisory);
    const number = asNumber(alert.number, 0),
      dep = eventType === 'dependabot_alert';
    const pkg = asRecord(asRecord(alert.dependency).package);
    if (number > 0 && repo)
      return {
        eventType,
        action,
        payloadSummary: {
          proactiveSignal: true,
          repo,
          senderType,
          action,
          number,
          state: asString(alert.state, 'open'),
          branch: asString(asRecord(alert.most_recent_instance).ref).replace(/^refs\/heads\//, ''),
          title: asString(dep ? advisory.summary : rule.description, dep ? '依赖安全告警' : '代码扫描告警').slice(
            0,
            200,
          ),
          severity: asString(dep ? advisory.severity : (rule.security_severity_level ?? rule.severity)).toLowerCase(),
          packageEcosystem: asString(pkg.ecosystem),
          packageName: asString(pkg.name),
          fingerprint: (dep ? 'dependabot:' : 'code_scanning:') + repo + ':' + number,
        },
      };
  }
  if ((eventType === 'workflow_run' || eventType === 'check_run') && action === 'completed') {
    const run = asRecord(rawPayload[eventType]),
      repository = asRecord(rawPayload.repository);
    const branch = asString(run.head_branch ?? asRecord(run.check_suite).head_branch);
    const conclusion = asString(run.conclusion),
      workflowName = asString(run.name, eventType).slice(0, 150);
    const headRepo = asString(asRecord(run.head_repository).full_name);
    const noPullRequests = (prs: unknown) => prs === undefined || (Array.isArray(prs) && prs.length === 0);
    const trunkRun =
      noPullRequests(run.pull_requests) &&
      (eventType === 'workflow_run'
        ? run.event === 'push' && headRepo === repo
        : noPullRequests(asRecord(run.check_suite).pull_requests) && (!headRepo || headRepo === repo));
    if (
      repo &&
      branch &&
      branch === repository.default_branch &&
      !branch.startsWith('fasrun/WRK-') &&
      trunkRun &&
      ['failure', 'timed_out', 'startup_failure'].includes(conclusion)
    )
      return {
        eventType,
        action,
        payloadSummary: {
          proactiveSignal: true,
          repo,
          senderType,
          action,
          branch,
          workflowName,
          conclusion,
          title: '主干 CI 失败 · ' + workflowName,
          severity: 'high',
          fingerprint: ['ci', repo, branch, workflowName].join(':'),
        },
      };
  }
  if (eventType === 'pull_request') {
    const pr = asRecord(rawPayload.pull_request);
    const number = asNumber(pr.number, 1);
    const externalId = asIdString(pr.id, `${repo}!${String(number)}`);
    const head = asRecord(pr.head);
    const base = asRecord(pr.base);
    const workItem: NormalizedWebhookWorkItemInput = {
      repo,
      externalId,
      externalNumber: number,
      kind: 'pull_request',
      title: asString(pr.title, `PR #${String(number)}`),
      bodyText: asString(pr.body, ''),
      authorExternalId: extractLogin(pr.user ?? pr.authorLogin),
      state: normalizeState(asString(pr.state, 'open'), Boolean(pr.merged)),
      assignees: extractStringArray(pr.assignees, 'login'),
      labels: extractStringArray(pr.labels, 'name'),
      headBranch: asString(head.ref) || asString(pr.headBranch) || null,
      baseBranch: asString(base.ref) || asString(pr.baseBranch) || null,
    };
    return {
      eventType,
      ...(action ? { action } : {}),
      payloadSummary: { repo, number, kind: 'pull_request', action: action ?? 'unknown' },
      workItem,
    };
  }

  if (eventType === 'pull_request_review') {
    const pr = asRecord(rawPayload.pull_request);
    const review = asRecord(rawPayload.review);
    const number = asNumber(pr.number, 1);
    const externalId = asIdString(pr.id, `${repo}!${String(number)}`);
    const head = asRecord(pr.head);
    const base = asRecord(pr.base);
    const rawReviewState = asString(review.state, 'COMMENTED').toUpperCase();
    const reviewState: PullRequestReviewState =
      rawReviewState === 'APPROVED' || rawReviewState === 'CHANGES_REQUESTED' ? rawReviewState : 'COMMENTED';
    const workItem: NormalizedWebhookWorkItemInput = {
      repo,
      externalId,
      externalNumber: number,
      kind: 'pull_request',
      title: asString(pr.title, `PR #${String(number)}`),
      bodyText: asString(pr.body, ''),
      authorExternalId: extractLogin(pr.user ?? pr.authorLogin),
      state: normalizeState(asString(pr.state, 'open'), Boolean(pr.merged)),
      assignees: extractStringArray(pr.assignees, 'login'),
      labels: extractStringArray(pr.labels, 'name'),
      headBranch: asString(head.ref) || asString(pr.headBranch) || null,
      baseBranch: asString(base.ref) || asString(pr.baseBranch) || null,
    };
    const reviewId = asIdString(review.id, `review-${String(Date.now())}`);
    const message: NormalizedWebhookMessageInput = {
      externalThreadId: `${repo}!${String(number)}`,
      topic: workItem.title,
      externalMessageId: reviewId,
      authorExternalId: extractLogin(review.user ?? review.authorLogin),
      messageKind: 'review',
      reviewState,
      bodyText: asString(review.body, ''),
    };
    return {
      eventType,
      ...(action ? { action } : {}),
      payloadSummary: { repo, number, reviewId, reviewState, action: action ?? 'submitted' },
      workItem,
      message,
    };
  }

  return {
    eventType,
    ...(action ? { action } : {}),
    payloadSummary: { repo, eventType, action: action ?? 'unknown' },
  };
}
