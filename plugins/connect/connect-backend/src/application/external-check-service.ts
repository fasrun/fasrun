// External check extension point service, HTTP scorecard adapter, and connect-gateway internal route (SF-9 T005, D-5, R-connect-009.S1, TC-EXT-001).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  ExternalCheckStatusSchema,
  renderExternalCheckSummaryMarkdown,
  type ExternalCheckAdapterDescriptor,
  type ExternalCheckEvaluationSummary,
  type ExternalCheckRequest,
  type ExternalCheckResult,
} from '@fasrun/plugin-connect-common';
import type { ExternalCheckAdapter, ExternalCheckService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

export interface CreateHttpExternalCheckAdapterOptions {
  readonly key: string;
  readonly displayName: string;
  readonly description?: string | undefined;
  readonly endpointUrl: string;
  readonly timeoutMs?: number | undefined;
  readonly defaultCheckName?: string | undefined;
}

/** Creates an ExternalCheckAdapter backed by an external HTTP governance / scorecard endpoint (zero DB access; credentials injected by connect gateway). */
export function createHttpExternalCheckAdapter(options: CreateHttpExternalCheckAdapterOptions): ExternalCheckAdapter {
  const timeoutMs = options.timeoutMs ?? 10_000;
  return {
    key: options.key,
    displayName: options.displayName,
    ...(options.description ? { description: options.description } : {}),
    async evaluate(input: ExternalCheckRequest): Promise<ExternalCheckResult> {
      const fetchImpl = input.fetchFn ?? fetch;
      const safeBearer = input.credential && !/[\r\n]/.test(input.credential) ? input.credential : undefined;
      const response = await fetchImpl(options.endpointUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(safeBearer ? { authorization: `Bearer ${safeBearer}` } : {}),
        },
        body: JSON.stringify({
          orgId: input.orgId,
          workId: input.workId,
          repo: input.repo,
          ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
          ...(input.headSha ? { headSha: input.headSha } : {}),
          ...(input.branch ? { branch: input.branch } : {}),
          ...(input.changedFiles ? { changedFiles: input.changedFiles } : {}),
          ...(input.checkConfig ? { checkConfig: input.checkConfig } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        return {
          adapterKey: options.key,
          checkName: options.defaultCheckName ?? options.displayName,
          status: 'fail',
          summary: `External check endpoint returned HTTP ${String(response.status)}`,
          reason: text.slice(0, 300) || `HTTP ${String(response.status)}`,
          checkedAt: new Date().toISOString(),
        };
      }

      const raw = (await response.json()) as Record<string, unknown>;
      const parsedStatus = ExternalCheckStatusSchema.safeParse(raw['status']);
      const status = parsedStatus.success ? parsedStatus.data : 'fail';
      const checkName =
        typeof raw['checkName'] === 'string' && raw['checkName'].trim().length > 0
          ? raw['checkName'].trim()
          : (options.defaultCheckName ?? options.displayName);
      const summary =
        typeof raw['summary'] === 'string' && raw['summary'].trim().length > 0
          ? raw['summary'].trim()
          : status === 'pass'
            ? 'External check passed'
            : status === 'warn'
              ? 'External check returned warning'
              : 'External check failed';
      const detailsUrl =
        typeof raw['detailsUrl'] === 'string' && raw['detailsUrl'].trim().length > 0
          ? raw['detailsUrl'].trim()
          : undefined;
      const reason =
        typeof raw['reason'] === 'string' && raw['reason'].trim().length > 0 ? raw['reason'].trim() : undefined;

      return {
        adapterKey: options.key,
        checkName,
        status,
        summary,
        ...(detailsUrl ? { detailsUrl } : {}),
        ...(reason ? { reason } : {}),
        checkedAt:
          typeof raw['checkedAt'] === 'string' && raw['checkedAt'].trim().length > 0
            ? raw['checkedAt']
            : new Date().toISOString(),
        ...(raw['metadata'] && typeof raw['metadata'] === 'object' && !Array.isArray(raw['metadata'])
          ? { metadata: raw['metadata'] as Record<string, unknown> }
          : {}),
      };
    },
  };
}

export interface CreateExternalCheckServiceOptions {
  readonly qualityGate?: (input: ExternalCheckRequest) => Promise<ExternalCheckResult | undefined>;
  readonly adapters?: readonly ExternalCheckAdapter[] | undefined;
  readonly resolveCredential?: ((orgId: string, integrationId: string) => Promise<string | undefined>) | undefined;
  readonly audit?: AuditService | undefined;
  readonly clock?: (() => Date) | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}

export function createExternalCheckService(options: CreateExternalCheckServiceOptions = {}): ExternalCheckService {
  const registry = new Map<string, ExternalCheckAdapter>();
  const clock = options.clock ?? (() => new Date());

  const registerAdapter = (adapter: ExternalCheckAdapter): void => {
    if (!adapter.key.trim()) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'External check adapter key must be non-empty', {
        problemCode: 'connect.external_check_invalid_key',
      });
    }
    if (registry.has(adapter.key)) {
      throw new FasrunError(
        ErrorCodes.FEATURE_CONFLICT,
        `External check adapter "${adapter.key}" is already registered`,
        { adapterKey: adapter.key, problemCode: 'connect.external_check_duplicate_adapter' },
      );
    }
    registry.set(adapter.key, adapter);
  };

  for (const adapter of options.adapters ?? []) {
    registerAdapter(adapter);
  }

  return {
    registerAdapter,

    listAdapters(): readonly ExternalCheckAdapterDescriptor[] {
      return [...registry.values()].map((a) => ({
        key: a.key,
        displayName: a.displayName,
        ...(a.description ? { description: a.description } : {}),
      }));
    },

    async evaluateChecks(input): Promise<ExternalCheckEvaluationSummary> {
      const selectedKeys = input.adapterKeys && input.adapterKeys.length > 0 ? input.adapterKeys : [...registry.keys()];
      const builtin = 'fasrun.builtin.external-quality-gate';
      const results: ExternalCheckResult[] = [];
      if (options.qualityGate && (!input.adapterKeys?.length || selectedKeys.includes(builtin))) {
        const check = await options.qualityGate(input);
        if (check) results.push(check);
      }
      if (!results.length && selectedKeys.length === 0) {
        return {
          passed: true,
          results: [],
          blockingFailures: [],
          summaryMarkdown: renderExternalCheckSummaryMarkdown([]),
        };
      }

      const credential =
        input.integrationId && options.resolveCredential
          ? await options.resolveCredential(input.orgId, input.integrationId)
          : undefined;

      for (const key of selectedKeys) {
        if (key === builtin && options.qualityGate) continue;
        const adapter = registry.get(key);
        if (!adapter) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `External check adapter "${key}" is not registered`, {
            adapterKey: key,
            problemCode: 'connect.external_check_adapter_not_found',
          });
        }
        const rawResult = await adapter.evaluate({
          orgId: input.orgId,
          workId: input.workId,
          repo: input.repo,
          ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
          ...(input.headSha ? { headSha: input.headSha } : {}),
          ...(input.branch ? { branch: input.branch } : {}),
          ...(input.changedFiles ? { changedFiles: input.changedFiles } : {}),
          ...(input.integrationId ? { integrationId: input.integrationId } : {}),
          ...(input.checkConfig ? { checkConfig: input.checkConfig } : {}),
          ...(credential ? { credential } : {}),
          ...(options.fetchFn ? { fetchFn: options.fetchFn } : {}),
        });
        results.push({
          ...rawResult,
          adapterKey: adapter.key,
          checkedAt: rawResult.checkedAt || clock().toISOString(),
        });
      }

      const blockingFailures = results.filter((r) => r.status === 'fail');
      const passed = blockingFailures.length === 0;
      const summaryMarkdown = renderExternalCheckSummaryMarkdown(results);

      if (options.audit && results.length) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'connect.external_check.evaluated',
          {
            workId: input.workId,
            repo: input.repo,
            ...(input.pullNumber !== undefined ? { pullNumber: input.pullNumber } : {}),
            passed,
            totalChecks: results.length,
            blockingFailureCount: blockingFailures.length,
            checks: results.map((r) => ({
              adapterKey: r.adapterKey,
              checkName: r.checkName,
              status: r.status,
              ...(r.detailsUrl ? { detailsUrl: r.detailsUrl } : {}),
            })),
          },
        );
      }

      return {
        passed,
        results,
        blockingFailures,
        summaryMarkdown,
      };
    },
  };
}

function readInternalHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

const INTERNAL_ROUTE_AUTH_CONFIG = {
  fasrunAuth: {
    permission: 'public',
    risk: { readOnly: false, destructive: false, idempotent: true },
    summary: 'Internal connect-gateway external check evaluation endpoint protected by X-Fasrun-Internal-Token',
  },
} as const;

/** Registers gateway-side `/internal/connect/v1/external-checks/evaluate` on fasrun-connect-svc (zero DB; uses local keyring for credentials). */
export function registerExternalCheckInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly internalToken: string;
    readonly externalCheckService: ExternalCheckService;
  },
): void {
  server.post(
    '/internal/connect/v1/external-checks/evaluate',
    { config: INTERNAL_ROUTE_AUTH_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalHeader(request));
      const body = request.body as {
        orgId: string;
        workId: string;
        repo: string;
        pullNumber?: number;
        headSha?: string;
        branch?: string;
        changedFiles?: readonly string[];
        adapterKeys?: readonly string[];
        integrationId?: string;
        checkConfig?: Readonly<Record<string, unknown>>;
        actorId?: string;
        requestId?: string;
      };
      const summary = await options.externalCheckService.evaluateChecks({
        orgId: body.orgId,
        workId: body.workId,
        repo: body.repo,
        ...(body.pullNumber !== undefined ? { pullNumber: body.pullNumber } : {}),
        ...(body.headSha ? { headSha: body.headSha } : {}),
        ...(body.branch ? { branch: body.branch } : {}),
        ...(body.changedFiles ? { changedFiles: body.changedFiles } : {}),
        ...(body.adapterKeys ? { adapterKeys: body.adapterKeys } : {}),
        ...(body.integrationId ? { integrationId: body.integrationId } : {}),
        ...(body.checkConfig ? { checkConfig: body.checkConfig } : {}),
        actorId: body.actorId ?? 'connect-gateway',
        requestId: body.requestId ?? request.id,
      });
      return reply.status(200).send(summary);
    },
  );
}
