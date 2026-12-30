// Read-only external context source adapter extension point, diagnostic readonly guard, content-exclusion filter, and audit service (SF-9 T006, D-6, R-knowledge-002.S2, TC-EXT-003).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, formatDataRef, sha256Hex } from '@fasrun/contracts-core';
import {
  isDiagnosticSourceKind,
  QueryExternalContextInputSchema,
  RegisterContextSourceInputSchema,
  type ContextSourceKind,
  type ContextSourceRecord,
  type ExternalContextItem,
  type ExternalContextQueryResult,
  type QueryExternalContextInput,
  type RegisterContextSourceInput,
  type TriageInvestigationReport,
} from '@fasrun/plugin-knowledge-common';
import type { M5KnowledgeRepository } from '../infrastructure/m5-knowledge-repository.js';
import { matchesCodeMapExcludedPath } from './code-map-engine.js';

export interface ExternalContextAdapterQueryInput {
  readonly orgId: string;
  readonly signal?: AbortSignal | undefined;
  readonly source: ContextSourceRecord;
  readonly query: string;
  readonly serviceName?: string | undefined;
  readonly credential?: string | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}

export interface ExternalContextAdapterQueryOutput {
  readonly items: readonly ExternalContextItem[];
  readonly fetchedAt: string;
}

/** Read-only external context source adapter contract registered via extension point (R-knowledge-002.S2). */
export interface ExternalContextSourceAdapter {
  readonly key: string;
  readonly displayName: string;
  queryReadOnly(input: ExternalContextAdapterQueryInput): Promise<ExternalContextAdapterQueryOutput>;
}

export interface ExternalContextSourceExtensionPoint {
  registerContextSourceAdapter(adapter: ExternalContextSourceAdapter): void;
}

export const externalContextSourceExtensionPoint = createExtensionPoint<ExternalContextSourceExtensionPoint>({
  id: 'knowledge.externalContextSource',
});

/** Default HTTP GET read-only adapter for external service catalogs and online diagnostic endpoints (credentials resolved by connect gateway). */
export function createHttpReadOnlyContextAdapter(key = 'http-readonly'): ExternalContextSourceAdapter {
  return {
    key,
    displayName: 'HTTP Read-Only External Context Adapter',
    async queryReadOnly(input) {
      const fetchImpl = input.fetchFn ?? fetch;
      const url = new URL(input.source.endpointUrl);
      url.searchParams.set('query', input.query);
      if (input.serviceName) url.searchParams.set('service', input.serviceName);
      url.searchParams.set('kind', input.source.sourceKind);

      const safeBearer = input.credential && !/[\r\n]/.test(input.credential) ? input.credential : undefined;
      const response = await fetchImpl(url.toString(), {
        method: 'GET',
        headers: {
          accept: 'application/json',
          'x-fasrun-readonly': 'true',
          ...(safeBearer ? { authorization: `Bearer ${safeBearer}` } : {}),
        },
        signal: input.signal
          ? AbortSignal.any([input.signal, AbortSignal.timeout(10_000)])
          : AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `External context source "${input.source.name}" returned HTTP ${String(response.status)}: ${text.slice(0, 200)}`,
          { sourceId: input.source.id, problemCode: 'knowledge.external_context_upstream_error' },
        );
      }

      const body = (await response.json()) as {
        items?: readonly ExternalContextItem[];
        fetchedAt?: string;
      };
      return {
        items: Array.isArray(body.items) ? body.items : [],
        fetchedAt: typeof body.fetchedAt === 'string' ? body.fetchedAt : new Date().toISOString(),
      };
    },
  };
}

export interface ExternalContextSourceService {
  registerAdapter(adapter: ExternalContextSourceAdapter): void;
  registerSource(input: {
    readonly orgId: string;
    readonly payload: RegisterContextSourceInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ContextSourceRecord>;
  listSources(orgId: string, kind?: ContextSourceKind): Promise<readonly ContextSourceRecord[]>;
  queryContext(input: {
    readonly orgId: string;
    readonly signal?: AbortSignal;
    readonly payload: QueryExternalContextInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExternalContextQueryResult>;
  /** Produces a read-only triage investigation report using external context without modifying any code (R-knowledge-002.S2). */
  buildReadOnlyTriageReport(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly repo: string;
    readonly confidence: 'high' | 'medium' | 'low';
    readonly confidenceReason: string;
    readonly contextResults: readonly ExternalContextQueryResult[];
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TriageInvestigationReport>;
}

export const externalContextSourceServiceRef = createServiceRef<ExternalContextSourceService>({
  id: 'knowledge.externalContextSourceService',
  scope: 'root',
});

export interface CreateExternalContextSourceServiceOptions {
  readonly repository: M5KnowledgeRepository;
  readonly audit: AuditService;
  readonly adapters?: readonly ExternalContextSourceAdapter[] | undefined;
  readonly resolveGatewayCredential?:
    ((orgId: string, integrationId: string) => Promise<string | undefined>) | undefined;
  readonly resolveOrgExclusions?:
    | ((
        orgId: string,
      ) => Promise<{ readonly excludedPaths: readonly string[]; readonly excludedRepos: readonly string[] }>)
    | undefined;
  readonly fetchFn?: typeof fetch | undefined;
  readonly clock?: (() => Date) | undefined;
}

export function createExternalContextSourceService(
  options: CreateExternalContextSourceServiceOptions,
): ExternalContextSourceService {
  const clock = options.clock ?? (() => new Date());
  const adapters = new Map<string, ExternalContextSourceAdapter>();
  const defaultAdapter = createHttpReadOnlyContextAdapter();
  adapters.set(defaultAdapter.key, defaultAdapter);
  for (const adapter of options.adapters ?? []) {
    adapters.set(adapter.key, adapter);
  }

  return {
    registerAdapter(adapter) {
      adapters.set(adapter.key, adapter);
    },

    async registerSource(input): Promise<ContextSourceRecord> {
      const parsed = RegisterContextSourceInputSchema.parse(input.payload);
      if (isDiagnosticSourceKind(parsed.sourceKind) && !parsed.readOnly) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Diagnostic context source "${parsed.name}" (${parsed.sourceKind}) must strictly enforce readOnly: true`,
          { sourceKind: parsed.sourceKind, problemCode: 'knowledge.diagnostic_source_must_be_readonly' },
        );
      }

      const created = await options.repository.insertContextSource({
        orgId: input.orgId,
        name: parsed.name,
        sourceKind: parsed.sourceKind,
        adapterKey: parsed.adapterKey,
        endpointUrl: parsed.endpointUrl,
        integrationId: parsed.integrationId ?? null,
        readOnly: true,
        cacheTtlSeconds: parsed.cacheTtlSeconds,
        config: parsed.config,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.context_source.registered',
        {
          sourceId: created.id,
          name: created.name,
          sourceKind: created.sourceKind,
          readOnly: created.readOnly,
          integrationId: created.integrationId,
        },
      );

      return created;
    },

    listSources(orgId, kind) {
      return options.repository.listContextSources(orgId, kind);
    },

    async queryContext(input): Promise<ExternalContextQueryResult> {
      const parsed = QueryExternalContextInputSchema.parse(input.payload);
      const source = await options.repository.getContextSourceById(input.orgId, parsed.sourceId);
      if (!source || !source.enabled) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Context source "${parsed.sourceId}" not found or disabled`, {
          sourceId: parsed.sourceId,
          problemCode: 'knowledge.context_source_not_found',
        });
      }

      // Unconditional read-only guard: reject any non-read operation with 403 knowledge.diagnostic_source_readonly (TC-EXT-003).
      if (parsed.operation !== 'read') {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'knowledge.diagnostic_context.write_denied',
          {
            sourceId: source.id,
            sourceKind: source.sourceKind,
            attemptedOperation: parsed.operation,
            workId: parsed.workId ?? null,
          },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Context source "${source.name}" is strictly read-only; operation "${parsed.operation}" is forbidden`,
          {
            sourceId: source.id,
            sourceKind: source.sourceKind,
            attemptedOperation: parsed.operation,
            problemCode: 'knowledge.diagnostic_source_readonly',
          },
        );
      }

      const now = clock();
      const queryKey = sha256Hex(
        new TextEncoder().encode(JSON.stringify({ query: parsed.query, serviceName: parsed.serviceName ?? '' })),
      ).slice(0, 32);

      // Check fresh cache if not bypassed
      if (!parsed.bypassCache) {
        const cached = await options.repository.getContextCache(input.orgId, source.id, queryKey);
        if (cached && new Date(cached.expiresAt).getTime() > now.getTime()) {
          if (isDiagnosticSourceKind(source.sourceKind)) {
            await options.audit.record(
              { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
              'knowledge.diagnostic_context.queried',
              {
                sourceId: source.id,
                sourceName: source.name,
                sourceKind: source.sourceKind,
                query: parsed.query,
                serviceName: parsed.serviceName ?? null,
                workId: parsed.workId ?? null,
                dataRef: cached.dataRef,
                cached: true,
                excludedCount: cached.excludedCount,
              },
            );
          }
          const cachedItems = Array.isArray(cached.payloadSummary['items'])
            ? (cached.payloadSummary['items'] as ExternalContextItem[])
            : [];
          return {
            sourceId: source.id,
            sourceName: source.name,
            sourceKind: source.sourceKind,
            dataRef: cached.dataRef,
            trust: 'untrusted',
            readOnly: true,
            sourceLabel: cached.sourceLabel,
            fetchedAt: cached.fetchedAt,
            cached: true,
            excludedCount: cached.excludedCount,
            items: cachedItems,
          };
        }
      }

      const adapter = adapters.get(source.adapterKey);
      if (!adapter) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Context source adapter "${source.adapterKey}" not registered`, {
          adapterKey: source.adapterKey,
          problemCode: 'knowledge.context_adapter_not_found',
        });
      }

      const credential =
        source.integrationId && options.resolveGatewayCredential
          ? await options.resolveGatewayCredential(input.orgId, source.integrationId)
          : undefined;

      input.signal?.throwIfAborted();
      const raw = await adapter.queryReadOnly({
        orgId: input.orgId,
        source,
        signal: input.signal,
        query: parsed.query,
        serviceName: parsed.serviceName,
        credential,
        fetchFn: options.fetchFn,
      });

      input.signal?.throwIfAborted();
      // Apply organization content-exclusion policy to strip excluded repos/paths (TC-EXT-003).
      const exclusions = options.resolveOrgExclusions
        ? await options.resolveOrgExclusions(input.orgId)
        : { excludedPaths: [], excludedRepos: [] };
      const excludedRepoSet = new Set(exclusions.excludedRepos.map((r) => r.toLowerCase()));

      const filteredItems: ExternalContextItem[] = [];
      let excludedCount = 0;
      for (const item of raw.items) {
        const hitRepo = item.repo ? excludedRepoSet.has(item.repo.toLowerCase()) : false;
        const hitPath = item.path ? matchesCodeMapExcludedPath(item.path, exclusions.excludedPaths) : false;
        if (hitRepo || hitPath) {
          excludedCount += 1;
          continue;
        }
        filteredItems.push(item);
      }

      const sourceLabel = `context_source:${source.sourceKind}:${source.name}`;
      const fetchedAt = raw.fetchedAt || now.toISOString();
      const payloadSummary = {
        sourceId: source.id,
        sourceName: source.name,
        sourceKind: source.sourceKind,
        query: parsed.query,
        fetchedAt,
        trust: 'untrusted',
        items: filteredItems,
      };
      const digest = sha256Hex(new TextEncoder().encode(JSON.stringify(payloadSummary)));
      const dataRef = formatDataRef({
        plugin: 'knowledge',
        kind: 'external_context',
        id: `${source.id}_${queryKey.slice(0, 12)}`,
        version: digest,
      });

      const expiresAt = new Date(now.getTime() + source.cacheTtlSeconds * 1000);
      await options.repository.upsertContextCache({
        orgId: input.orgId,
        sourceId: source.id,
        queryKey,
        dataRef,
        sourceLabel,
        fetchedAt: new Date(fetchedAt),
        expiresAt,
        payloadSummary,
        excludedCount,
        createdBy: input.actorId,
      });

      if (isDiagnosticSourceKind(source.sourceKind)) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'knowledge.diagnostic_context.queried',
          {
            sourceId: source.id,
            sourceName: source.name,
            sourceKind: source.sourceKind,
            query: parsed.query,
            serviceName: parsed.serviceName ?? null,
            workId: parsed.workId ?? null,
            dataRef,
            cached: false,
            itemCount: filteredItems.length,
            excludedCount,
          },
        );
      }

      return {
        sourceId: source.id,
        sourceName: source.name,
        sourceKind: source.sourceKind,
        dataRef,
        trust: 'untrusted',
        readOnly: true,
        sourceLabel,
        fetchedAt,
        cached: false,
        excludedCount,
        items: filteredItems,
      };
    },

    async buildReadOnlyTriageReport(input): Promise<TriageInvestigationReport> {
      const findings = input.contextResults.flatMap((res) =>
        res.items.map((item) => `[${res.sourceKind}/${res.sourceName}] ${item.title}`),
      );
      const contextDataRefs = input.contextResults.map((res) => res.dataRef);
      const report: TriageInvestigationReport = {
        workId: input.workId,
        repo: input.repo,
        confidence: input.confidence,
        confidenceReason: input.confidenceReason,
        summary: `只读分诊调查报告（置信度：${input.confidence}）：采集 ${String(contextDataRefs.length)} 份只读外部上下文，命中 ${String(findings.length)} 条线索，未修改任何代码。`,
        findings,
        contextDataRefs,
        readOnly: true,
        codeModified: false,
        generatedAt: clock().toISOString(),
      };
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'knowledge.triage_report.generated',
        {
          workId: input.workId,
          repo: input.repo,
          confidence: input.confidence,
          contextDataRefCount: contextDataRefs.length,
          readOnly: true,
          codeModified: false,
        },
      );
      return report;
    },
  };
}
