// Internal Jira Cloud gateway routes on FASRUN-CONNECT-SVC (/internal/connect/v1/jira/{comment,transition,reconcile}) (SF-8 T005, D-5, R-connect-008).
import { timingSafeEqual } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  ExecuteWritebackRequest,
  ExecuteWritebackResult,
  JiraCommentWritebackRequest,
  JiraReconcileRequest,
  JiraTransitionWritebackRequest,
  ReconcileRepositoryRequest,
  ReconcileRepositoryResult,
} from '@fasrun/plugin-connect-common';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export const JIRA_INTERNAL_TOKEN_HEADER = 'x-fasrun-internal-token';

export interface RegisterJiraInternalRoutesOptions {
  readonly internalToken: string;
  readonly executeWriteback: (request: ExecuteWritebackRequest) => Promise<ExecuteWritebackResult>;
  readonly reconcileRepository: (request: ReconcileRepositoryRequest) => Promise<ReconcileRepositoryResult>;
}

function verifyInternalToken(expected: string, provided: string | undefined): void {
  if (!provided) {
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing internal token header', {
      problemCode: 'connect.internal_unauthorized',
    });
  }
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid internal token', {
      problemCode: 'connect.internal_unauthorized',
    });
  }
}

function readTokenHeader(req: FastifyRequest): string | undefined {
  const val = req.headers[JIRA_INTERNAL_TOKEN_HEADER];
  return Array.isArray(val) ? val[0] : val;
}

function extractProjectAndNumber(issueKey: string): { repo: string; issueNumber: number } {
  const match = /^([A-Za-z0-9_]+)-(\d+)$/.exec(issueKey.trim());
  if (!match?.[1] || !match[2]) {
    throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid Jira issueKey "${issueKey}"`, {
      issueKey,
      problemCode: 'connect.jira_invalid_issue_key',
    });
  }
  return { repo: match[1], issueNumber: Number.parseInt(match[2], 10) };
}

/** Registers `/internal/connect/v1/jira/{comment,transition,reconcile}` on FASRUN-CONNECT-SVC. */
export function registerJiraInternalRoutes(server: FastifyInstance, options: RegisterJiraInternalRoutesOptions): void {
  const internalConfig = {
    fasrunAuth: {
      permission: 'public',
      risk: { readOnly: false, destructive: false, idempotent: true },
      summary: 'Internal Jira Cloud connect gateway endpoint protected by X-Fasrun-Internal-Token',
    },
  } as const;

  server.post('/internal/connect/v1/jira/comment', { config: internalConfig }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readTokenHeader(request));
    const body = request.body as JiraCommentWritebackRequest;
    const { repo, issueNumber } = extractProjectAndNumber(body.issueKey);
    const result = await options.executeWriteback({
      orgId: body.orgId,
      integrationId: body.integrationId,
      idempotencyKey: body.idempotencyKey,
      actorId: body.actorId,
      payload: {
        actionKind: 'issue_comment',
        repo,
        issueNumber,
        issueKey: body.issueKey,
        body: body.body,
      },
    });
    return reply.status(200).send(result);
  });

  server.post('/internal/connect/v1/jira/transition', { config: internalConfig }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readTokenHeader(request));
    const body = request.body as JiraTransitionWritebackRequest;
    const { repo } = extractProjectAndNumber(body.issueKey);
    const result = await options.executeWriteback({
      orgId: body.orgId,
      integrationId: body.integrationId,
      idempotencyKey: body.idempotencyKey,
      actorId: body.actorId,
      payload: {
        actionKind: 'issue_transition',
        repo,
        issueKey: body.issueKey,
        targetStatus: body.targetStatus,
      },
    });
    return reply.status(200).send(result);
  });

  server.post('/internal/connect/v1/jira/reconcile', { config: internalConfig }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readTokenHeader(request));
    const body = request.body as JiraReconcileRequest;
    const result = await options.reconcileRepository({
      orgId: body.orgId,
      integrationId: body.integrationId,
      repo: body.projectKey,
      ...(body.sinceIso ? { sinceIso: body.sinceIso } : {}),
    });
    return reply.status(200).send(result);
  });
}
