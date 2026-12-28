// In-memory & local HTTP GitHub simulator for connect & orchestration tests (SF-5 T002, D-16, R-connect-002..004).
import { createHmac, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';

export const IDEMPOTENCY_MARKER_RE = /<!--\s*fasrun-idempotency:([^\s>]+)\s*-->/;

export interface SimulatedIssue {
  readonly number: number;
  readonly repo: string;
  readonly title: string;
  readonly body: string;
  readonly authorLogin: string;
  readonly state: 'open' | 'closed';
  readonly assignees: string[];
  readonly labels: string[];
  readonly createdAt: string;
  updatedAt: string;
}

export interface SimulatedComment {
  readonly id: number;
  readonly repo: string;
  readonly issueNumber: number;
  readonly body: string;
  readonly authorLogin: string;
  readonly idempotencyKey?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SimulatedBranch {
  readonly repo: string;
  readonly name: string;
  readonly sha: string;
  readonly files: Record<string, string>;
}

export type SimulatedCiStatus = 'pending' | 'success' | 'failure';

export interface SimulatedRepoConfig {
  readonly repo: string;
  mergeQueueEnabled: boolean;
  baseSha: string;
  readonly mergeQueue: number[];
}

export interface SimulatedPullRequest {
  readonly number: number;
  readonly repo: string;
  readonly title: string;
  readonly body: string;
  readonly headBranch: string;
  readonly baseBranch: string;
  readonly authorLogin: string;
  state: 'open' | 'closed' | 'merged';
  merged: boolean;
  mergedAt?: string;
  mergeCommitSha?: string;
  mergeQueueEnqueued: boolean;
  ciStatus: SimulatedCiStatus;
  rebasedOntoSha?: string;
  rebaseConflictFiles?: string[];
  mergeFailureReason?: string;
  readonly requestedReviewers: string[];
  readonly idempotencyKey?: string;
  readonly createdAt: string;
  updatedAt: string;
}

export interface SimulatedMergeRecord {
  readonly repo: string;
  readonly pullNumber: number;
  readonly mode: 'merge_queue' | 'serial_rebase_merge';
  readonly mergeCommitSha?: string;
  readonly timestamp: string;
}

export interface SimulatedReview {
  readonly id: number;
  readonly repo: string;
  readonly pullNumber: number;
  readonly authorLogin: string;
  readonly state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
  readonly body: string;
  readonly submittedAt: string;
}

export interface GitHubRecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly idempotencyKey?: string;
  readonly body?: unknown;
  readonly timestamp: string;
}

export interface SimulatedWebhookDelivery {
  readonly deliveryId: string;
  readonly event: string;
  readonly rawBody: string;
  readonly signature: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface GitHubWebhookTarget {
  (delivery: SimulatedWebhookDelivery): Promise<{ status: number; body?: unknown }>;
}

export interface GitHubReconciliationSnapshot {
  readonly issues: readonly SimulatedIssue[];
  readonly comments: readonly SimulatedComment[];
  readonly pullRequests: readonly SimulatedPullRequest[];
  readonly reviews: readonly SimulatedReview[];
}

export interface GitHubSimulatorOptions {
  readonly webhookSecret?: string;
}

export interface GitHubSimulatorHttpServer {
  readonly baseUrl: string;
  stop(): Promise<void>;
}

export interface GitHubSimulator {
  readonly webhookSecret: string;
  readonly requests: readonly GitHubRecordedRequest[];
  readonly droppedDeliveries: readonly SimulatedWebhookDelivery[];

  /** Injects a one-shot fault: next write commits in GitHub state, then throws before returning to simulate mid-crash. */
  failNextWriteAfterCommit(errorMessage?: string): void;

  /** Computes GitHub's X-Hub-Signature-256 HMAC header for a raw payload string. */
  signWebhookPayload(rawBody: string, secret?: string): string;
  /** Builds a signed webhook delivery envelope. */
  createWebhookDelivery(
    event: string,
    payload: unknown,
    options?: { deliveryId?: string; secret?: string },
  ): SimulatedWebhookDelivery;
  /** Delivers the same webhook twice with identical deliveryId (idempotency test). */
  deliverDuplicate(
    delivery: SimulatedWebhookDelivery,
    target: GitHubWebhookTarget,
  ): Promise<Array<{ status: number; body?: unknown }>>;
  /** Records a webhook as dropped without delivering it (reconciliation test). */
  dropWebhook(delivery: SimulatedWebhookDelivery): void;
  /** Delivers webhooks in reversed order (out-of-order resilience test). */
  deliverOutOfOrder(
    deliveries: readonly SimulatedWebhookDelivery[],
    target: GitHubWebhookTarget,
  ): Promise<Array<{ status: number; body?: unknown }>>;

  createIssue(input: {
    repo: string;
    title: string;
    body: string;
    authorLogin: string;
    assignees?: readonly string[];
    labels?: readonly string[];
    updatedAt?: string;
  }): SimulatedIssue;
  addIssueComment(input: {
    repo: string;
    issueNumber: number;
    body: string;
    authorLogin: string;
    idempotencyKey?: string;
    updatedAt?: string;
  }): SimulatedComment;
  findCommentByIdempotencyKey(repo: string, issueNumber: number, key: string): SimulatedComment | undefined;

  createBranch(input: { repo: string; name: string; sha?: string; files?: Record<string, string> }): SimulatedBranch;
  createPullRequest(input: {
    repo: string;
    title: string;
    body: string;
    headBranch: string;
    baseBranch: string;
    authorLogin: string;
    requestedReviewers?: readonly string[];
    idempotencyKey?: string;
    updatedAt?: string;
  }): SimulatedPullRequest;
  findPullRequestByBranch(repo: string, headBranch: string): SimulatedPullRequest | undefined;
  requestReviewers(repo: string, pullNumber: number, reviewers: readonly string[]): SimulatedPullRequest;
  submitReview(input: {
    repo: string;
    pullNumber: number;
    authorLogin: string;
    state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
    body?: string;
    submittedAt?: string;
  }): SimulatedReview;

  listUpdatedSince(repo: string, sinceIso: string): GitHubReconciliationSnapshot;
  getIssueComments(repo: string, issueNumber: number): readonly SimulatedComment[];
  getPullRequests(repo: string): readonly SimulatedPullRequest[];
  getPullRequest(repo: string, pullNumber: number): SimulatedPullRequest | undefined;
  getReviews(repo: string, pullNumber: number): readonly SimulatedReview[];

  /** Configures repository-level merge settings (platform merge queue & base branch SHA) (SF-6 T008, D-8). */
  configureRepo(repo: string, config: { mergeQueueEnabled?: boolean; baseSha?: string }): SimulatedRepoConfig;
  getRepoConfig(repo: string): SimulatedRepoConfig;
  setPullRequestCiStatus(repo: string, pullNumber: number, status: SimulatedCiStatus): SimulatedPullRequest;
  injectRebaseConflict(repo: string, pullNumber: number, conflictFiles: readonly string[]): SimulatedPullRequest;
  clearRebaseConflict(repo: string, pullNumber: number): SimulatedPullRequest;
  injectMergeFailure(repo: string, pullNumber: number, reason: string): SimulatedPullRequest;
  enqueueMergeQueue(
    repo: string,
    pullNumber: number,
  ): {
    readonly enqueued: boolean;
    readonly alreadyEnqueued: boolean;
    readonly queuePosition: number;
    readonly pullRequest: SimulatedPullRequest;
  };
  rebasePullRequest(
    repo: string,
    pullNumber: number,
  ):
    | {
        readonly status: 'rebased';
        readonly baseSha: string;
        readonly ciStatus: SimulatedCiStatus;
        readonly pullRequest: SimulatedPullRequest;
      }
    | {
        readonly status: 'rebase_conflict';
        readonly conflictFiles: readonly string[];
        readonly pullRequest: SimulatedPullRequest;
      };
  mergePullRequest(
    repo: string,
    pullNumber: number,
  ):
    | { readonly status: 'merged'; readonly mergeCommitSha: string; readonly pullRequest: SimulatedPullRequest }
    | {
        readonly status: 'ci_not_passed' | 'merge_failed';
        readonly reason: string;
        readonly pullRequest: SimulatedPullRequest;
      };
  getMergeQueue(repo: string): readonly number[];
  getMergedOrder(): readonly SimulatedMergeRecord[];

  /** Starts a local HTTP server bound strictly to 127.0.0.1 for live connect-svc integration tests. */
  startHttpServer(): Promise<GitHubSimulatorHttpServer>;
}

export function extractIdempotencyKey(text: string): string | undefined {
  return IDEMPOTENCY_MARKER_RE.exec(text)?.[1];
}

export function createGitHubSimulator(options: GitHubSimulatorOptions = {}): GitHubSimulator {
  const webhookSecret = options.webhookSecret ?? 'sim-webhook-secret';
  const requests: GitHubRecordedRequest[] = [];
  const droppedDeliveries: SimulatedWebhookDelivery[] = [];
  const issues: SimulatedIssue[] = [];
  const comments: SimulatedComment[] = [];
  const branches: SimulatedBranch[] = [];
  const pullRequests: SimulatedPullRequest[] = [];
  const reviews: SimulatedReview[] = [];
  const repoConfigs = new Map<string, SimulatedRepoConfig>();
  const mergedOrder: SimulatedMergeRecord[] = [];

  function ensureRepoConfig(repo: string): SimulatedRepoConfig {
    let cfg = repoConfigs.get(repo);
    if (!cfg) {
      cfg = {
        repo,
        mergeQueueEnabled: false,
        baseSha: randomUUID().replaceAll('-', '').slice(0, 40),
        mergeQueue: [],
      };
      repoConfigs.set(repo, cfg);
    }
    return cfg;
  }

  function requirePullRequest(repo: string, pullNumber: number): SimulatedPullRequest {
    const pr = pullRequests.find((p) => p.repo === repo && p.number === pullNumber);
    if (!pr) throw new Error(`Pull request #${String(pullNumber)} not found in ${repo}`);
    return pr;
  }

  let nextNumber = 1;
  let nextCommentId = 1000;
  let nextReviewId = 5000;
  let pendingPostCommitError: string | undefined;

  function record(method: string, path: string, body?: unknown, idempotencyKey?: string): void {
    requests.push({
      method,
      path,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(body !== undefined ? { body } : {}),
      timestamp: new Date().toISOString(),
    });
  }

  function maybeThrowAfterCommit(): void {
    if (pendingPostCommitError !== undefined) {
      const message = pendingPostCommitError;
      pendingPostCommitError = undefined;
      throw new Error(message);
    }
  }

  function signWebhookPayload(rawBody: string, secret = webhookSecret): string {
    const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    return `sha256=${digest}`;
  }

  function createWebhookDelivery(
    event: string,
    payload: unknown,
    deliveryOptions: { deliveryId?: string; secret?: string } = {},
  ): SimulatedWebhookDelivery {
    const deliveryId = deliveryOptions.deliveryId ?? `gh-del-${randomUUID()}`;
    const rawBody = JSON.stringify(payload);
    const signature = signWebhookPayload(rawBody, deliveryOptions.secret ?? webhookSecret);
    return {
      deliveryId,
      event,
      rawBody,
      signature,
      headers: {
        'content-type': 'application/json',
        'x-github-delivery': deliveryId,
        'x-github-event': event,
        'x-hub-signature-256': signature,
      },
    };
  }

  const sim: GitHubSimulator = {
    webhookSecret,
    requests,
    droppedDeliveries,

    failNextWriteAfterCommit(errorMessage = 'Simulated crash after GitHub commit before local checkpoint') {
      pendingPostCommitError = errorMessage;
    },

    signWebhookPayload,
    createWebhookDelivery,

    async deliverDuplicate(delivery, target) {
      const first = await target(delivery);
      const second = await target(delivery);
      return [first, second];
    },

    dropWebhook(delivery) {
      droppedDeliveries.push(delivery);
    },

    async deliverOutOfOrder(deliveries, target) {
      const results: Array<{ status: number; body?: unknown }> = [];
      for (const delivery of [...deliveries].reverse()) {
        results.push(await target(delivery));
      }
      return results;
    },

    createIssue(input) {
      const now = input.updatedAt ?? new Date().toISOString();
      const issue: SimulatedIssue = {
        number: nextNumber++,
        repo: input.repo,
        title: input.title,
        body: input.body,
        authorLogin: input.authorLogin,
        state: 'open',
        assignees: [...(input.assignees ?? [])],
        labels: [...(input.labels ?? [])],
        createdAt: now,
        updatedAt: now,
      };
      issues.push(issue);
      record('POST', `/repos/${input.repo}/issues`, input);
      maybeThrowAfterCommit();
      return issue;
    },

    addIssueComment(input) {
      const now = input.updatedAt ?? new Date().toISOString();
      const key = input.idempotencyKey ?? extractIdempotencyKey(input.body);
      const comment: SimulatedComment = {
        id: nextCommentId++,
        repo: input.repo,
        issueNumber: input.issueNumber,
        body: input.body,
        authorLogin: input.authorLogin,
        ...(key ? { idempotencyKey: key } : {}),
        createdAt: now,
        updatedAt: now,
      };
      comments.push(comment);
      const issue = issues.find((i) => i.repo === input.repo && i.number === input.issueNumber);
      if (issue) issue.updatedAt = now;
      record('POST', `/repos/${input.repo}/issues/${input.issueNumber}/comments`, input, key);
      maybeThrowAfterCommit();
      return comment;
    },

    findCommentByIdempotencyKey(repo, issueNumber, key) {
      record('GET', `/repos/${repo}/issues/${issueNumber}/comments`, undefined, key);
      return comments.find(
        (c) =>
          c.repo === repo &&
          c.issueNumber === issueNumber &&
          (c.idempotencyKey === key || extractIdempotencyKey(c.body) === key),
      );
    },

    createBranch(input) {
      const existing = branches.find((b) => b.repo === input.repo && b.name === input.name);
      const branch: SimulatedBranch = {
        repo: input.repo,
        name: input.name,
        sha: input.sha ?? randomUUID().replaceAll('-', '').slice(0, 40),
        files: { ...(existing?.files ?? {}), ...(input.files ?? {}) },
      };
      if (existing) {
        branches[branches.indexOf(existing)] = branch;
      } else {
        branches.push(branch);
      }
      record('POST', `/repos/${input.repo}/git/refs`, input);
      maybeThrowAfterCommit();
      return branch;
    },

    createPullRequest(input) {
      const now = input.updatedAt ?? new Date().toISOString();
      const key = input.idempotencyKey ?? extractIdempotencyKey(input.body);
      const pr: SimulatedPullRequest = {
        number: nextNumber++,
        repo: input.repo,
        title: input.title,
        body: input.body,
        headBranch: input.headBranch,
        baseBranch: input.baseBranch,
        authorLogin: input.authorLogin,
        state: 'open',
        merged: false,
        mergeQueueEnqueued: false,
        ciStatus: 'success',
        requestedReviewers: [...(input.requestedReviewers ?? [])],
        ...(key ? { idempotencyKey: key } : {}),
        createdAt: now,
        updatedAt: now,
      };
      pullRequests.push(pr);
      record('POST', `/repos/${input.repo}/pulls`, input, key);
      maybeThrowAfterCommit();
      return pr;
    },

    findPullRequestByBranch(repo, headBranch) {
      record('GET', `/repos/${repo}/pulls?head=${headBranch}`);
      return pullRequests.find((pr) => pr.repo === repo && pr.headBranch === headBranch);
    },

    requestReviewers(repo, pullNumber, reviewers) {
      const pr = pullRequests.find((p) => p.repo === repo && p.number === pullNumber);
      if (!pr) throw new Error(`Pull request #${pullNumber} not found in ${repo}`);
      for (const reviewer of reviewers) {
        if (!pr.requestedReviewers.includes(reviewer)) pr.requestedReviewers.push(reviewer);
      }
      pr.updatedAt = new Date().toISOString();
      record('POST', `/repos/${repo}/pulls/${pullNumber}/requested_reviewers`, { reviewers });
      maybeThrowAfterCommit();
      return pr;
    },

    submitReview(input) {
      const pr = pullRequests.find((p) => p.repo === input.repo && p.number === input.pullNumber);
      if (!pr) throw new Error(`Pull request #${input.pullNumber} not found in ${input.repo}`);
      const now = input.submittedAt ?? new Date().toISOString();
      const review: SimulatedReview = {
        id: nextReviewId++,
        repo: input.repo,
        pullNumber: input.pullNumber,
        authorLogin: input.authorLogin,
        state: input.state,
        body: input.body ?? '',
        submittedAt: now,
      };
      reviews.push(review);
      pr.updatedAt = now;
      record('POST', `/repos/${input.repo}/pulls/${input.pullNumber}/reviews`, input);
      return review;
    },

    listUpdatedSince(repo, sinceIso) {
      const sinceMs = Date.parse(sinceIso);
      record('GET', `/repos/${repo}/reconcile?since=${sinceIso}`);
      return {
        issues: issues.filter((i) => i.repo === repo && Date.parse(i.updatedAt) >= sinceMs),
        comments: comments.filter((c) => c.repo === repo && Date.parse(c.updatedAt) >= sinceMs),
        pullRequests: pullRequests.filter((p) => p.repo === repo && Date.parse(p.updatedAt) >= sinceMs),
        reviews: reviews.filter((r) => r.repo === repo && Date.parse(r.submittedAt) >= sinceMs),
      };
    },

    getIssueComments: (repo, issueNumber) => comments.filter((c) => c.repo === repo && c.issueNumber === issueNumber),
    getPullRequests: (repo) => pullRequests.filter((p) => p.repo === repo),
    getPullRequest: (repo, pullNumber) => pullRequests.find((p) => p.repo === repo && p.number === pullNumber),
    getReviews: (repo, pullNumber) => reviews.filter((r) => r.repo === repo && r.pullNumber === pullNumber),

    configureRepo(repo, config) {
      const cfg = ensureRepoConfig(repo);
      if (config.mergeQueueEnabled !== undefined) cfg.mergeQueueEnabled = config.mergeQueueEnabled;
      if (config.baseSha !== undefined) cfg.baseSha = config.baseSha;
      return cfg;
    },

    getRepoConfig: (repo) => ensureRepoConfig(repo),

    setPullRequestCiStatus(repo, pullNumber, status) {
      const pr = requirePullRequest(repo, pullNumber);
      pr.ciStatus = status;
      pr.updatedAt = new Date().toISOString();
      return pr;
    },

    injectRebaseConflict(repo, pullNumber, conflictFiles) {
      const pr = requirePullRequest(repo, pullNumber);
      pr.rebaseConflictFiles = [...conflictFiles];
      pr.updatedAt = new Date().toISOString();
      return pr;
    },

    clearRebaseConflict(repo, pullNumber) {
      const pr = requirePullRequest(repo, pullNumber);
      delete pr.rebaseConflictFiles;
      pr.updatedAt = new Date().toISOString();
      return pr;
    },

    injectMergeFailure(repo, pullNumber, reason) {
      const pr = requirePullRequest(repo, pullNumber);
      pr.mergeFailureReason = reason;
      pr.updatedAt = new Date().toISOString();
      return pr;
    },

    enqueueMergeQueue(repo, pullNumber) {
      const cfg = ensureRepoConfig(repo);
      const pr = requirePullRequest(repo, pullNumber);
      if (!cfg.mergeQueueEnabled) {
        throw new Error(`Platform merge queue is not enabled for ${repo}`);
      }
      const existingIdx = cfg.mergeQueue.indexOf(pullNumber);
      if (existingIdx !== -1 || pr.mergeQueueEnqueued) {
        record('POST', '/graphql', { alreadyEnqueued: true });
        return {
          enqueued: true,
          alreadyEnqueued: true,
          queuePosition: existingIdx !== -1 ? existingIdx + 1 : cfg.mergeQueue.length,
          pullRequest: pr,
        };
      }
      cfg.mergeQueue.push(pullNumber);
      pr.mergeQueueEnqueued = true;
      const now = new Date().toISOString();
      pr.updatedAt = now;
      mergedOrder.push({ repo, pullNumber, mode: 'merge_queue', timestamp: now });
      record('POST', '/graphql', {
        queuePosition: cfg.mergeQueue.length,
      });
      maybeThrowAfterCommit();
      return {
        enqueued: true,
        alreadyEnqueued: false,
        queuePosition: cfg.mergeQueue.length,
        pullRequest: pr,
      };
    },

    rebasePullRequest(repo, pullNumber) {
      const cfg = ensureRepoConfig(repo);
      const pr = requirePullRequest(repo, pullNumber);
      record('POST', `/repos/${repo}/pulls/${String(pullNumber)}/rebase`, { baseSha: cfg.baseSha });
      if (pr.rebaseConflictFiles && pr.rebaseConflictFiles.length > 0) {
        return {
          status: 'rebase_conflict',
          conflictFiles: [...pr.rebaseConflictFiles],
          pullRequest: pr,
        };
      }
      pr.rebasedOntoSha = cfg.baseSha;
      pr.updatedAt = new Date().toISOString();
      return {
        status: 'rebased',
        baseSha: cfg.baseSha,
        ciStatus: pr.ciStatus,
        pullRequest: pr,
      };
    },

    mergePullRequest(repo, pullNumber) {
      const cfg = ensureRepoConfig(repo);
      const pr = requirePullRequest(repo, pullNumber);
      record('PUT', `/repos/${repo}/pulls/${String(pullNumber)}/merge`, { rebasedOntoSha: pr.rebasedOntoSha });
      if (pr.merged && pr.mergeCommitSha) {
        return {
          status: 'merged',
          mergeCommitSha: pr.mergeCommitSha,
          pullRequest: pr,
        };
      }
      if (pr.ciStatus !== 'success') {
        return {
          status: 'ci_not_passed',
          reason: `CI status is "${pr.ciStatus}" on ${repo}#${String(pullNumber)}`,
          pullRequest: pr,
        };
      }
      if (pr.mergeFailureReason) {
        return {
          status: 'merge_failed',
          reason: pr.mergeFailureReason,
          pullRequest: pr,
        };
      }
      const mergeCommitSha = randomUUID().replaceAll('-', '').slice(0, 40);
      const now = new Date().toISOString();
      pr.merged = true;
      pr.state = 'merged';
      pr.mergedAt = now;
      pr.mergeCommitSha = mergeCommitSha;
      pr.updatedAt = now;
      cfg.baseSha = mergeCommitSha;
      mergedOrder.push({ repo, pullNumber, mode: 'serial_rebase_merge', mergeCommitSha, timestamp: now });
      maybeThrowAfterCommit();
      return {
        status: 'merged',
        mergeCommitSha,
        pullRequest: pr,
      };
    },

    getMergeQueue: (repo) => [...ensureRepoConfig(repo).mergeQueue],
    getMergedOrder: () => [...mergedOrder],

    async startHttpServer(): Promise<GitHubSimulatorHttpServer> {
      const server: FastifyInstance = Fastify({ logger: false });

      server.get('/repos/:owner/:repo/issues/:number/comments', (req) => {
        const params = req.params as { owner: string; repo: string; number: string };
        return sim.getIssueComments(`${params.owner}/${params.repo}`, Number(params.number));
      });

      server.post('/repos/:owner/:repo/issues/:number/comments', (req, reply) => {
        const params = req.params as { owner: string; repo: string; number: string };
        const body = req.body as { body: string; authorLogin?: string };
        const comment = sim.addIssueComment({
          repo: `${params.owner}/${params.repo}`,
          issueNumber: Number(params.number),
          body: body.body,
          authorLogin: body.authorLogin ?? 'fasrun-dev[bot]',
        });
        return reply.status(201).send(comment);
      });

      server.get('/repos/:owner/:repo/pulls', (req) => {
        const params = req.params as { owner: string; repo: string };
        const query = req.query as { head?: string };
        const repo = `${params.owner}/${params.repo}`;
        const all = sim.getPullRequests(repo);
        return query.head ? all.filter((p) => p.headBranch === query.head) : all;
      });

      server.post('/repos/:owner/:repo/pulls', (req, reply) => {
        const params = req.params as { owner: string; repo: string };
        const body = req.body as {
          title: string;
          body: string;
          head: string;
          base: string;
          authorLogin?: string;
        };
        const pr = sim.createPullRequest({
          repo: `${params.owner}/${params.repo}`,
          title: body.title,
          body: body.body,
          headBranch: body.head,
          baseBranch: body.base,
          authorLogin: body.authorLogin ?? 'fasrun-dev[bot]',
        });
        return reply.status(201).send(pr);
      });

      server.post('/repos/:owner/:repo/pulls/:number/requested_reviewers', (req, reply) => {
        const params = req.params as { owner: string; repo: string; number: string };
        const body = req.body as { reviewers: string[] };
        const pr = sim.requestReviewers(`${params.owner}/${params.repo}`, Number(params.number), body.reviewers);
        return reply.status(201).send(pr);
      });

      server.get('/repos/:owner/:repo/pulls/:number', (req, reply) => {
        const params = req.params as { owner: string; repo: string; number: string };
        const pr = sim.getPullRequest(`${params.owner}/${params.repo}`, Number(params.number));
        if (!pr) return reply.status(404).send({ message: 'Not Found' });
        return {
          ...pr,
          node_id: 'PR_' + pr.number,
          head: { ref: pr.headBranch, sha: sim.getRepoConfig(pr.repo).baseSha },
        };
      });

      server.get('/repos/:owner/:repo/merge-queue', (req) => {
        const params = req.params as { owner: string; repo: string };
        const cfg = sim.getRepoConfig(`${params.owner}/${params.repo}`);
        return { enabled: cfg.mergeQueueEnabled, entries: [...cfg.mergeQueue] };
      });

      server.post('/graphql', (req) => {
        const { query, variables } = req.body as {
          query: string;
          variables: { pullRequestId: string; expectedHeadOid: string };
        };
        const pr = pullRequests.find((p) => 'PR_' + p.number === variables.pullRequestId);
        if (
          !query.includes('enqueuePullRequest(') ||
          !pr ||
          variables.expectedHeadOid !== sim.getRepoConfig(pr.repo).baseSha
        )
          return { errors: [{ message: 'Unexpected mutation or stale head' }] };
        const result = sim.enqueueMergeQueue(pr.repo, pr.number);
        return {
          data: {
            enqueuePullRequest: {
              mergeQueueEntry: { id: 'entry_' + pr.number, position: result.queuePosition, state: 'QUEUED' },
            },
          },
        };
      });

      server.post('/repos/:owner/:repo/pulls/:number/rebase', (req, reply) => {
        const params = req.params as { owner: string; repo: string; number: string };
        const res = sim.rebasePullRequest(`${params.owner}/${params.repo}`, Number(params.number));
        if (res.status === 'rebase_conflict') {
          return reply.status(409).send({ status: 'rebase_conflict', conflictFiles: res.conflictFiles });
        }
        return reply.status(200).send({
          status: 'rebased',
          baseSha: res.baseSha,
          ciStatus: res.ciStatus,
        });
      });

      server.put('/repos/:owner/:repo/pulls/:number/merge', (req, reply) => {
        const params = req.params as { owner: string; repo: string; number: string };
        const res = sim.mergePullRequest(`${params.owner}/${params.repo}`, Number(params.number));
        if (res.status !== 'merged') {
          return reply.status(409).send({ status: res.status, reason: res.reason });
        }
        return reply.status(200).send({
          status: 'merged',
          sha: res.mergeCommitSha,
          pullNumber: Number(params.number),
        });
      });

      server.get('/repos/:owner/:repo/reconcile', (req) => {
        const params = req.params as { owner: string; repo: string };
        const query = req.query as { since?: string };
        return sim.listUpdatedSince(`${params.owner}/${params.repo}`, query.since ?? new Date(0).toISOString());
      });

      const address = await server.listen({ host: '127.0.0.1', port: 0 });
      return {
        baseUrl: address,
        stop: () => server.close(),
      };
    },
  };

  return sim;
}
