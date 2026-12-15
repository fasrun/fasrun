// In-memory & local HTTP Jira Cloud REST v3 simulator for connect & orchestration tests (SF-8 T005, D-5, R-connect-008).
// Strictly binds to 127.0.0.1; never touches any real Jira Cloud environment.
import { createHmac, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { extractIdempotencyKey } from './github-simulator.js';

export interface SimulatedJiraComment {
  readonly id: string;
  readonly issueKey: string;
  readonly body: string;
  readonly authorAccountId: string;
  readonly authorDisplayName: string;
  readonly idempotencyKey?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SimulatedJiraIssue {
  readonly id: string;
  readonly key: string;
  readonly projectKey: string;
  readonly summary: string;
  readonly description: string;
  readonly issueType: string;
  readonly priority: string;
  status: string;
  assigneeAccountId: string | null;
  assigneeDisplayName: string | null;
  readonly reporterAccountId: string;
  readonly labels: string[];
  readonly customFields: Record<string, unknown>;
  readonly createdAt: string;
  updatedAt: string;
}

export interface JiraRecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly idempotencyKey?: string;
  readonly body?: unknown;
  readonly timestamp: string;
}

export interface SimulatedJiraWebhookDelivery {
  readonly deliveryId: string;
  readonly webhookEvent: string;
  readonly rawBody: string;
  readonly signature: string;
  readonly dropped: boolean;
  readonly statusCode?: number;
  readonly timestamp: string;
}

export interface JiraWebhookTarget {
  readonly url: string;
  readonly webhookSecret: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly fetchFn?: typeof fetch;
}

export interface JiraSimulatorOptions {
  readonly accountEmail?: string;
  readonly apiToken?: string;
  readonly webhookSecret?: string;
  readonly availableStatuses?: readonly string[];
  readonly clock?: () => Date;
}

export interface JiraSimulatorHttpServer {
  readonly url: string;
  readonly port: number;
  close(): Promise<void>;
}

const DEFAULT_JIRA_STATUSES = ['To Do', 'In Progress', 'In Review', 'Done'] as const;

function extractBodyText(body: unknown): string {
  if (typeof body === 'string') return body;
  if (body && typeof body === 'object') {
    // Support Atlassian Document Format (ADF) text extraction as well as simple { text } shapes.
    const rec = body as Record<string, unknown>;
    if (typeof rec['text'] === 'string') return rec['text'];
    if (Array.isArray(rec['content'])) {
      const parts: string[] = [];
      const walk = (nodes: unknown[]) => {
        for (const n of nodes) {
          if (!n || typeof n !== 'object') continue;
          const node = n as Record<string, unknown>;
          if (typeof node['text'] === 'string') parts.push(node['text']);
          if (Array.isArray(node['content'])) walk(node['content']);
        }
      };
      walk(rec['content']);
      return parts.join('\n');
    }
  }
  return '';
}

function parseJqlFilters(jql: string): { projectKey?: string; updatedSinceMs?: number } {
  const projectMatch = /\bproject\s*=\s*["']?([A-Za-z0-9_-]+)["']?/i.exec(jql);
  const updatedMatch = /\bupdated\s*>=\s*["']([^"']+)["']/i.exec(jql);
  const result: { projectKey?: string; updatedSinceMs?: number } = {};
  if (projectMatch?.[1]) result.projectKey = projectMatch[1];
  if (updatedMatch?.[1]) {
    const raw = updatedMatch[1].trim();
    const isoCandidate = raw.includes('T') ? raw : raw.replace(' ', 'T') + (raw.endsWith('Z') ? '' : 'Z');
    const parsed = Date.parse(isoCandidate);
    if (Number.isFinite(parsed)) result.updatedSinceMs = parsed;
  }
  return result;
}

export interface JiraSimulator {
  readonly accountEmail: string;
  readonly apiToken: string;
  readonly webhookSecret: string;
  setWebhookTarget(target: JiraWebhookTarget | undefined): void;
  signWebhookPayload(rawBody: string, secret?: string): string;
  createIssue(input: {
    readonly projectKey: string;
    readonly summary: string;
    readonly description: string;
    readonly issueType?: string;
    readonly priority?: string;
    readonly status?: string;
    readonly assigneeAccountId?: string | null;
    readonly assigneeDisplayName?: string | null;
    readonly reporterAccountId?: string;
    readonly labels?: readonly string[];
    readonly customFields?: Readonly<Record<string, unknown>>;
    readonly dropWebhook?: boolean;
  }): Promise<{ readonly issue: SimulatedJiraIssue; readonly delivery?: SimulatedJiraWebhookDelivery }>;
  updateIssueStatus(input: {
    readonly issueKey: string;
    readonly status: string;
    readonly dropWebhook?: boolean;
  }): Promise<{ readonly issue: SimulatedJiraIssue; readonly delivery?: SimulatedJiraWebhookDelivery }>;
  addComment(input: {
    readonly issueKey: string;
    readonly body: string;
    readonly authorAccountId?: string;
    readonly authorDisplayName?: string;
    readonly dropWebhook?: boolean;
  }): Promise<{ readonly comment: SimulatedJiraComment; readonly delivery?: SimulatedJiraWebhookDelivery }>;
  getIssue(issueKey: string): SimulatedJiraIssue | undefined;
  listIssues(projectKey?: string): readonly SimulatedJiraIssue[];
  listComments(issueKey: string): readonly SimulatedJiraComment[];
  listDeliveries(): readonly SimulatedJiraWebhookDelivery[];
  redeliverWebhook(deliveryId: string): Promise<SimulatedJiraWebhookDelivery>;
  deliverOutOfOrder(deliveryIds: readonly string[]): Promise<readonly SimulatedJiraWebhookDelivery[]>;
  getRecordedRequests(): readonly JiraRecordedRequest[];
  startHttpServer(port?: number): Promise<JiraSimulatorHttpServer>;
}

export function createJiraSimulator(options: JiraSimulatorOptions = {}): JiraSimulator {
  const accountEmail = options.accountEmail ?? 'fasrun-bot@xinghe.test';
  const apiToken = options.apiToken ?? 'jira-sim-api-token-test';
  const webhookSecret = options.webhookSecret ?? 'jira-sim-webhook-secret-test';
  const statuses = [...(options.availableStatuses ?? DEFAULT_JIRA_STATUSES)];
  const clock = options.clock ?? (() => new Date());

  const issues = new Map<string, SimulatedJiraIssue>();
  const commentsByIssue = new Map<string, SimulatedJiraComment[]>();
  const projectSeq = new Map<string, number>();
  const deliveries: SimulatedJiraWebhookDelivery[] = [];
  const recordedRequests: JiraRecordedRequest[] = [];
  let nextNumericId = 10000;
  let nextCommentId = 50000;
  let webhookTarget: JiraWebhookTarget | undefined;

  const signWebhookPayload = (rawBody: string, secret = webhookSecret): string => {
    const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    return `sha256=${digest}`;
  };

  const toJiraRestIssue = (issue: SimulatedJiraIssue) => {
    const issueComments = commentsByIssue.get(issue.key) ?? [];
    return {
      id: issue.id,
      key: issue.key,
      fields: {
        project: { key: issue.projectKey },
        summary: issue.summary,
        description: issue.description,
        issuetype: { name: issue.issueType },
        priority: { name: issue.priority },
        status: { name: issue.status },
        assignee: issue.assigneeAccountId
          ? { accountId: issue.assigneeAccountId, displayName: issue.assigneeDisplayName ?? issue.assigneeAccountId }
          : null,
        reporter: { accountId: issue.reporterAccountId, displayName: issue.reporterAccountId },
        labels: [...issue.labels],
        created: issue.createdAt,
        updated: issue.updatedAt,
        comment: {
          comments: issueComments.map((c) => ({
            id: c.id,
            body: c.body,
            author: { accountId: c.authorAccountId, displayName: c.authorDisplayName },
            created: c.createdAt,
            updated: c.updatedAt,
          })),
        },
        ...issue.customFields,
      },
    };
  };

  const emitWebhook = async (
    webhookEvent: string,
    payload: Record<string, unknown>,
    dropWebhook = false,
  ): Promise<SimulatedJiraWebhookDelivery | undefined> => {
    const rawBody = JSON.stringify({
      timestamp: clock().getTime(),
      webhookEvent,
      ...payload,
    });
    const deliveryId = `jira-dlv-${randomUUID()}`;
    const secret = webhookTarget?.webhookSecret ?? webhookSecret;
    const signature = signWebhookPayload(rawBody, secret);

    if (dropWebhook || !webhookTarget) {
      const droppedDelivery: SimulatedJiraWebhookDelivery = {
        deliveryId,
        webhookEvent,
        rawBody,
        signature,
        dropped: true,
        timestamp: clock().toISOString(),
      };
      deliveries.push(droppedDelivery);
      return droppedDelivery;
    }

    const fetchImpl = webhookTarget.fetchFn ?? fetch;
    const res = await fetchImpl(webhookTarget.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-atlassian-webhook-identifier': deliveryId,
        'x-jira-event': webhookEvent,
        'x-hub-signature-256': signature,
        ...(webhookTarget.headers ?? {}),
      },
      body: rawBody,
    });
    const delivered: SimulatedJiraWebhookDelivery = {
      deliveryId,
      webhookEvent,
      rawBody,
      signature,
      dropped: false,
      statusCode: res.status,
      timestamp: clock().toISOString(),
    };
    deliveries.push(delivered);
    return delivered;
  };

  const verifyAuthHeader = (authHeader: string | undefined): boolean => {
    if (!authHeader) return false;
    if (authHeader.startsWith('Basic ')) {
      const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
      return decoded === `${accountEmail}:${apiToken}`;
    }
    if (authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7) === apiToken;
    }
    return false;
  };

  const simulator: JiraSimulator = {
    accountEmail,
    apiToken,
    webhookSecret,

    setWebhookTarget(target) {
      webhookTarget = target;
    },

    signWebhookPayload,

    async createIssue(input) {
      const seq = (projectSeq.get(input.projectKey) ?? 0) + 1;
      projectSeq.set(input.projectKey, seq);
      const nowIso = clock().toISOString();
      const key = `${input.projectKey}-${String(seq)}`;
      const issue: SimulatedJiraIssue = {
        id: String(++nextNumericId),
        key,
        projectKey: input.projectKey,
        summary: input.summary,
        description: input.description,
        issueType: input.issueType ?? 'Story',
        priority: input.priority ?? 'Medium',
        status: input.status ?? 'To Do',
        assigneeAccountId: input.assigneeAccountId ?? null,
        assigneeDisplayName: input.assigneeDisplayName ?? input.assigneeAccountId ?? null,
        reporterAccountId: input.reporterAccountId ?? 'jira-reporter-1',
        labels: [...(input.labels ?? [])],
        customFields: { ...(input.customFields ?? {}) },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      issues.set(key, issue);
      commentsByIssue.set(key, []);
      const delivery = await emitWebhook(
        'jira:issue_created',
        { issue: toJiraRestIssue(issue) },
        input.dropWebhook === true,
      );
      return { issue, ...(delivery ? { delivery } : {}) };
    },

    async updateIssueStatus(input) {
      const issue = issues.get(input.issueKey);
      if (!issue) throw new Error(`Simulated Jira issue "${input.issueKey}" not found`);
      const previousStatus = issue.status;
      issue.status = input.status;
      issue.updatedAt = clock().toISOString();
      const delivery = await emitWebhook(
        'jira:issue_updated',
        {
          issue: toJiraRestIssue(issue),
          changelog: {
            items: [{ field: 'status', fromString: previousStatus, toString: input.status }],
          },
        },
        input.dropWebhook === true,
      );
      return { issue, ...(delivery ? { delivery } : {}) };
    },

    async addComment(input) {
      const issue = issues.get(input.issueKey);
      if (!issue) throw new Error(`Simulated Jira issue "${input.issueKey}" not found`);
      const nowIso = clock().toISOString();
      const idempotencyKey = extractIdempotencyKey(input.body);
      const comment: SimulatedJiraComment = {
        id: String(++nextCommentId),
        issueKey: issue.key,
        body: input.body,
        authorAccountId: input.authorAccountId ?? 'jira-user-1',
        authorDisplayName: input.authorDisplayName ?? input.authorAccountId ?? 'Jira User',
        ...(idempotencyKey ? { idempotencyKey } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const list = commentsByIssue.get(issue.key) ?? [];
      list.push(comment);
      commentsByIssue.set(issue.key, list);
      issue.updatedAt = nowIso;
      const delivery = await emitWebhook(
        'comment_created',
        {
          issue: toJiraRestIssue(issue),
          comment: {
            id: comment.id,
            body: comment.body,
            author: { accountId: comment.authorAccountId, displayName: comment.authorDisplayName },
            created: comment.createdAt,
            updated: comment.updatedAt,
          },
        },
        input.dropWebhook === true,
      );
      return { comment, ...(delivery ? { delivery } : {}) };
    },

    getIssue(issueKey) {
      return issues.get(issueKey);
    },

    listIssues(projectKey) {
      return [...issues.values()].filter((i) => !projectKey || i.projectKey === projectKey);
    },

    listComments(issueKey) {
      return [...(commentsByIssue.get(issueKey) ?? [])];
    },

    listDeliveries() {
      return [...deliveries];
    },

    async redeliverWebhook(deliveryId) {
      if (!webhookTarget) throw new Error('No webhookTarget configured on JiraSimulator');
      const existing = deliveries.find((d) => d.deliveryId === deliveryId);
      if (!existing) throw new Error(`Webhook delivery "${deliveryId}" not found`);
      const fetchImpl = webhookTarget.fetchFn ?? fetch;
      const res = await fetchImpl(webhookTarget.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-atlassian-webhook-identifier': existing.deliveryId,
          'x-jira-event': existing.webhookEvent,
          'x-hub-signature-256': existing.signature,
          ...(webhookTarget.headers ?? {}),
        },
        body: existing.rawBody,
      });
      const redelivered: SimulatedJiraWebhookDelivery = {
        ...existing,
        dropped: false,
        statusCode: res.status,
        timestamp: clock().toISOString(),
      };
      deliveries.push(redelivered);
      return redelivered;
    },

    async deliverOutOfOrder(deliveryIds) {
      const out: SimulatedJiraWebhookDelivery[] = [];
      for (const id of deliveryIds) {
        out.push(await simulator.redeliverWebhook(id));
      }
      return out;
    },

    getRecordedRequests() {
      return [...recordedRequests];
    },

    async startHttpServer(port = 0): Promise<JiraSimulatorHttpServer> {
      const app: FastifyInstance = Fastify({ logger: false });

      app.addHook('preHandler', (req, reply, done) => {
        const rawAuth = req.headers.authorization;
        const authHeader = typeof rawAuth === 'string' ? rawAuth : undefined;
        if (!verifyAuthHeader(authHeader)) {
          void reply.status(401).send({ errorMessages: ['Unauthorized Jira API credentials'] });
          return;
        }
        const bodyText =
          req.body && typeof req.body === 'object' && 'body' in (req.body as Record<string, unknown>)
            ? extractBodyText((req.body as Record<string, unknown>)['body'])
            : '';
        const idempotencyKey =
          (typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined) ??
          extractIdempotencyKey(bodyText);
        recordedRequests.push({
          method: req.method,
          path: req.url,
          ...(idempotencyKey ? { idempotencyKey } : {}),
          ...(req.body !== undefined ? { body: req.body } : {}),
          timestamp: clock().toISOString(),
        });
        done();
      });

      app.get('/rest/api/3/myself', (_req, reply) => {
        return reply.send({ accountId: 'jira-sim-bot', emailAddress: accountEmail, displayName: 'Fasrun Jira Bot' });
      });

      app.get('/rest/api/3/issue/:issueKey', (req, reply) => {
        const { issueKey } = req.params as { issueKey: string };
        const issue = issues.get(issueKey);
        if (!issue) return reply.status(404).send({ errorMessages: [`Issue ${issueKey} not found`] });
        return reply.send(toJiraRestIssue(issue));
      });

      app.post('/rest/api/3/issue', async (req, reply) => {
        const body = req.body as {
          fields?: {
            project?: { key?: string };
            summary?: string;
            description?: unknown;
            issuetype?: { name?: string };
            priority?: { name?: string };
            labels?: string[];
          };
        };
        const projectKey = body.fields?.project?.key ?? 'XINGHE';
        const { issue } = await simulator.createIssue({
          projectKey,
          summary: body.fields?.summary ?? 'Untitled',
          description: extractBodyText(body.fields?.description),
          ...(body.fields?.issuetype?.name ? { issueType: body.fields.issuetype.name } : {}),
          ...(body.fields?.priority?.name ? { priority: body.fields.priority.name } : {}),
          ...(body.fields?.labels ? { labels: body.fields.labels } : {}),
          dropWebhook: true,
        });
        return reply.status(201).send(toJiraRestIssue(issue));
      });

      app.get('/rest/api/3/issue/:issueKey/comment', (req, reply) => {
        const { issueKey } = req.params as { issueKey: string };
        if (!issues.has(issueKey)) return reply.status(404).send({ errorMessages: [`Issue ${issueKey} not found`] });
        const list = commentsByIssue.get(issueKey) ?? [];
        return reply.send({
          total: list.length,
          comments: list.map((c) => ({
            id: c.id,
            body: c.body,
            author: { accountId: c.authorAccountId, displayName: c.authorDisplayName },
            created: c.createdAt,
            updated: c.updatedAt,
          })),
        });
      });

      app.post('/rest/api/3/issue/:issueKey/comment', async (req, reply) => {
        const { issueKey } = req.params as { issueKey: string };
        if (!issues.has(issueKey)) return reply.status(404).send({ errorMessages: [`Issue ${issueKey} not found`] });
        const payload = req.body as { body?: unknown };
        const text = extractBodyText(payload.body);
        const { comment } = await simulator.addComment({
          issueKey,
          body: text,
          authorAccountId: 'jira-sim-bot',
          authorDisplayName: 'Fasrun Bot',
          dropWebhook: true,
        });
        return reply.status(201).send({
          id: comment.id,
          body: comment.body,
          author: { accountId: comment.authorAccountId, displayName: comment.authorDisplayName },
          created: comment.createdAt,
          updated: comment.updatedAt,
        });
      });

      app.get('/rest/api/3/issue/:issueKey/transitions', (req, reply) => {
        const { issueKey } = req.params as { issueKey: string };
        if (!issues.has(issueKey)) return reply.status(404).send({ errorMessages: [`Issue ${issueKey} not found`] });
        return reply.send({
          transitions: statuses.map((name, idx) => ({
            id: String((idx + 1) * 11),
            name,
            to: { name },
          })),
        });
      });

      app.post('/rest/api/3/issue/:issueKey/transitions', async (req, reply) => {
        const { issueKey } = req.params as { issueKey: string };
        const issue = issues.get(issueKey);
        if (!issue) return reply.status(404).send({ errorMessages: [`Issue ${issueKey} not found`] });
        const payload = req.body as { transition?: { id?: string; name?: string } };
        const byIdIndex = payload.transition?.id
          ? statuses.findIndex((_s, idx) => String((idx + 1) * 11) === payload.transition?.id)
          : -1;
        const targetStatus =
          (byIdIndex >= 0 ? statuses[byIdIndex] : undefined) ??
          statuses.find((s) => s.toLowerCase() === payload.transition?.name?.toLowerCase());
        if (!targetStatus) {
          return reply.status(400).send({ errorMessages: ['Invalid Jira transition'] });
        }
        await simulator.updateIssueStatus({ issueKey, status: targetStatus, dropWebhook: true });
        return reply.status(204).send();
      });

      const handleSearch = (jql: string) => {
        const { projectKey, updatedSinceMs } = parseJqlFilters(jql);
        const matched = [...issues.values()].filter((issue) => {
          if (projectKey && issue.projectKey !== projectKey) return false;
          if (updatedSinceMs !== undefined && Date.parse(issue.updatedAt) < updatedSinceMs) return false;
          return true;
        });
        return {
          total: matched.length,
          issues: matched.map((i) => toJiraRestIssue(i)),
        };
      };

      app.get('/rest/api/3/search', (req, reply) => {
        const query = req.query as { jql?: string };
        return reply.send(handleSearch(query.jql ?? ''));
      });

      app.post('/rest/api/3/search/jql', (req, reply) => {
        const body = (req.body ?? {}) as { jql?: string };
        return reply.send(handleSearch(body.jql ?? ''));
      });

      // Strictly bind to 127.0.0.1 per Fasfile security constraint.
      const address = await app.listen({ host: '127.0.0.1', port });
      const addrInfo = app.server.address();
      const boundPort = typeof addrInfo === 'object' && addrInfo ? addrInfo.port : port;
      return {
        url: address,
        port: boundPort,
        close: () => app.close(),
      };
    },
  };

  return simulator;
}
