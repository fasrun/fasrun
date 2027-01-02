import { matchesIntegrationScope } from '@fasrun/plugin-connect-common';
// Edge gateway service for fasrun-connect-svc: ZERO database access, local AES-256-GCM envelope crypto (SF-5 T007, D-7, R-connect-001).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DEFAULT_RECONCILE_INTERVAL_MS,
  INTEGRATION_SECRET_KINDS,
  type EncryptedSecretEnvelope,
  type EncryptedSecretEnvelopePayload,
  type ExecuteWritebackRequest,
  type ExecuteWritebackResult,
  type ExternalIntegration,
  type IntegrationProvider,
  type IntegrationSecretKind,
  type InternalCreateIntegrationRequest,
  type InternalInboxSubmitRequest,
  type InternalInboxSubmitResult,
  type ReconcileRepositoryRequest,
  type ReconcileRepositoryResult,
  type ReconciliationCursor,
  type ReconciliationRunStatus,
  type RegisterExternalIntegrationInput,
  type WritebackActionKind,
  type WritebackReceipt,
} from '@fasrun/plugin-connect-common';
import type { ConnectProviderAdapter } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { decryptSecretEnvelope, encryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

/** Transport interface used by connectPlugin to persist opaque ciphertext envelopes in fasrun-core-svc. */
export interface ConnectStoreClient {
  reconciliationTask?: (input: {
    orgId: string;
    actorId: string;
    id?: string;
    status: 'start' | 'running' | 'succeeded' | 'failed';
    progress?: number;
  }) => Promise<{ id: string; active: boolean }>;
  createIntegration(input: InternalCreateIntegrationRequest): Promise<ExternalIntegration>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  getIntegration(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  disableIntegration(orgId: string, integrationId: string, actorId: string): Promise<ExternalIntegration>;
  listEnvelopes(orgId: string, integrationId: string): Promise<readonly EncryptedSecretEnvelope[]>;
  releaseFeishuClaim(orgId: string, integrationId: string, inboxId: string): Promise<void>;
  submitInbox(input: InternalInboxSubmitRequest): Promise<InternalInboxSubmitResult>;
  findWritebackReceipt(orgId: string, idempotencyKey: string): Promise<WritebackReceipt | undefined>;
  recordWritebackReceipt(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly idempotencyKey: string;
    readonly actionKind: WritebackActionKind;
    readonly repo: string;
    readonly externalObjectId: string;
    readonly externalNumber?: number | null;
    readonly responseSummary: Readonly<Record<string, unknown>>;
    readonly actorId: string;
  }): Promise<WritebackReceipt>;
  getReconciliationCursor(
    orgId: string,
    integrationId: string,
    repo: string,
  ): Promise<ReconciliationCursor | undefined>;
  upsertReconciliationCursor(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly repo: string;
    readonly lastSyncedAt: string;
    readonly lastRunStatus: ReconciliationRunStatus;
    readonly lastRunEventsEmitted: number;
    readonly actorId?: string;
  }): Promise<ReconciliationCursor>;
}

/** HTTP client calling fasrun-core-svc `/internal/connect/v1/*` with `X-Fasrun-Internal-Token`. */
export function createHttpConnectStoreClient(options: {
  readonly coreUrl: string;
  readonly internalToken: string;
  readonly fetchFn?: typeof fetch;
}): ConnectStoreClient {
  const baseUrl = options.coreUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;

  async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(35000),
      ...init,
      headers: {
        'content-type': 'application/json',
        [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (response.status === 404) {
      await response.text();
      throw new FasrunError(ErrorCodes.NOT_FOUND, 'Connect store resource not found', {
        problemCode: 'connect.integration_not_found',
      });
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new FasrunError(
        response.status === 401 ? ErrorCodes.UNAUTHORIZED : ErrorCodes.VALIDATION_FAILED,
        `Connect core store returned HTTP ${String(response.status)}: ${text}`,
        { problemCode: 'connect.store_request_failed', status: response.status },
      );
    }
    return (await response.json()) as T;
  }

  return {
    reconciliationTask: (body) =>
      requestJson('/internal/connect/v1/reconciliation/task', { method: 'POST', body: JSON.stringify(body) }),
    createIntegration(input) {
      return requestJson<ExternalIntegration>('/internal/connect/v1/integrations', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },

    async listIntegrations(orgId) {
      const res = await requestJson<{ items: ExternalIntegration[] }>(
        `/internal/connect/v1/integrations?orgId=${encodeURIComponent(orgId)}`,
      );
      return res.items;
    },

    async getIntegration(orgId, integrationId) {
      try {
        return await requestJson<ExternalIntegration>(
          `/internal/connect/v1/integrations/${encodeURIComponent(integrationId)}?orgId=${encodeURIComponent(orgId)}`,
        );
      } catch (err) {
        if (err instanceof FasrunError && err.code === ErrorCodes.NOT_FOUND) return undefined;
        throw err;
      }
    },

    disableIntegration(orgId, integrationId, actorId) {
      return requestJson<ExternalIntegration>(
        `/internal/connect/v1/integrations/${encodeURIComponent(integrationId)}/disable`,
        {
          method: 'POST',
          body: JSON.stringify({ orgId, actorId }),
        },
      );
    },

    async listEnvelopes(orgId, integrationId) {
      const res = await requestJson<{ envelopes: EncryptedSecretEnvelope[] }>(
        `/internal/connect/v1/integrations/${encodeURIComponent(integrationId)}/envelopes?orgId=${encodeURIComponent(orgId)}`,
      );
      return res.envelopes;
    },

    async releaseFeishuClaim(orgId, integrationId, inboxId) {
      await requestJson('/internal/connect/v1/inbox/release-feishu', {
        method: 'POST',
        body: JSON.stringify({ orgId, integrationId, inboxId }),
      });
    },
    submitInbox(input) {
      return requestJson<InternalInboxSubmitResult>('/internal/connect/v1/inbox', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },

    async findWritebackReceipt(orgId, idempotencyKey) {
      try {
        return await requestJson<WritebackReceipt>(
          `/internal/connect/v1/writebacks/by-key?orgId=${encodeURIComponent(orgId)}&idempotencyKey=${encodeURIComponent(idempotencyKey)}`,
        );
      } catch (err) {
        if (err instanceof FasrunError && err.code === ErrorCodes.NOT_FOUND) return undefined;
        throw err;
      }
    },

    recordWritebackReceipt(input) {
      return requestJson<WritebackReceipt>('/internal/connect/v1/writebacks', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },

    async getReconciliationCursor(orgId, integrationId, repo) {
      try {
        return await requestJson<ReconciliationCursor>(
          `/internal/connect/v1/reconciliation/cursor?orgId=${encodeURIComponent(orgId)}&integrationId=${encodeURIComponent(integrationId)}&repo=${encodeURIComponent(repo)}`,
        );
      } catch (err) {
        if (err instanceof FasrunError && err.code === ErrorCodes.NOT_FOUND) return undefined;
        throw err;
      }
    },

    upsertReconciliationCursor(input) {
      return requestJson<ReconciliationCursor>('/internal/connect/v1/reconciliation/cursor', {
        method: 'PUT',
        body: JSON.stringify(input),
      });
    },
  };
}

export interface ConnectGatewayService {
  registerIntegration(input: {
    readonly verified?: boolean;
    readonly orgId: string;
    readonly actorId: string;
    readonly payload: RegisterExternalIntegrationInput;
  }): Promise<ExternalIntegration>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  getIntegration(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  disableIntegration(orgId: string, integrationId: string, actorId: string): Promise<ExternalIntegration>;
  /** Fetches opaque envelope from core store and decrypts strictly in-memory inside fasrun-connect-svc. */
  resolveDecryptedSecret(
    orgId: string,
    integrationId: string,
    secretKind: IntegrationSecretKind,
  ): Promise<string | undefined>;
  /** Verifies GitHub HMAC-SHA256 signature on exact raw bytes locally and forwards normalized event to core inbox. */
  receiveGitHubWebhook(input: {
    readonly integrationId: string;
    readonly orgId?: string;
    readonly deliveryId: string | undefined;
    readonly eventType: string | undefined;
    readonly signatureHeader: string | undefined;
    readonly rawBody: Buffer;
  }): Promise<InternalInboxSubmitResult>;
  /** Verifies Jira Cloud HMAC-SHA256 signature locally and forwards field/status-mapped event to core inbox (SF-8 T005, R-connect-008). */
  receiveJiraWebhook(input: {
    readonly integrationId: string;
    readonly orgId?: string;
    readonly deliveryId: string | undefined;
    readonly eventType: string | undefined;
    readonly signatureHeader: string | undefined;
    readonly rawBody: Buffer;
  }): Promise<InternalInboxSubmitResult>;
  /** Executes an idempotent outbound writeback with receipt lookup + query-before-write fallback (D-9, R-connect-003). */
  executeWriteback(request: ExecuteWritebackRequest): Promise<ExecuteWritebackResult>;
  /** Runs reconciliation for a repository since cursor, feeding missed objects through the inbox dedup pipeline (D-9, R-connect-004). */
  reconcileRepository(
    request: ReconcileRepositoryRequest,
    mode?: 'manual' | 'scheduled',
    actorId?: string,
  ): Promise<ReconcileRepositoryResult>;
}

const DEFAULT_ENVELOPE_CACHE_TTL_MS = 60_000;

export function createConnectGatewayService(options: {
  readonly keyring: MasterKeyring;
  readonly storeClient: ConnectStoreClient;
  readonly providers: ReadonlyMap<IntegrationProvider, ConnectProviderAdapter>;
  readonly envelopeCacheTtlMs?: number;
  readonly resolveJiraOrg?: (integrationId: string) => Promise<string | undefined>;
}): ConnectGatewayService {
  const cacheTtlMs = options.envelopeCacheTtlMs ?? DEFAULT_ENVELOPE_CACHE_TTL_MS;
  const integrationOrgCache = new Map<string, string>();
  const envelopeCache = new Map<
    string,
    { readonly expiresAt: number; readonly envelopes: readonly EncryptedSecretEnvelope[] }
  >();
  // Per-repository async serial lock on fasrun-connect-svc so serial rebase+merge never overlaps on the same repo (D-8).
  const repoMergeTails = new Map<string, Promise<void>>();

  async function withRepoSerialLock<T>(orgId: string, repo: string, fn: () => Promise<T>): Promise<T> {
    const lockKey = `${orgId}:${repo}`;
    const prev = repoMergeTails.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => next);
    repoMergeTails.set(lockKey, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (repoMergeTails.get(lockKey) === tail) {
        repoMergeTails.delete(lockKey);
      }
    }
  }

  async function getCachedEnvelopes(orgId: string, integrationId: string): Promise<readonly EncryptedSecretEnvelope[]> {
    if (cacheTtlMs === 0) return options.storeClient.listEnvelopes(orgId, integrationId);
    const key = `${orgId}:${integrationId}`;
    const now = Date.now();
    const cached = envelopeCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.envelopes;
    }
    const envelopes = await options.storeClient.listEnvelopes(orgId, integrationId);
    envelopeCache.set(key, { expiresAt: now + cacheTtlMs, envelopes });
    return envelopes;
  }

  return {
    async registerIntegration({ orgId, actorId, payload, verified }) {
      const name = payload.name.trim();
      if (!name) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Integration name must be non-empty', {
          problemCode: 'connect.invalid_integration_name',
        });
      }
      const adapter = options.providers.get(payload.provider);
      if (!adapter) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Unsupported or unregistered integration provider "${payload.provider}"`,
          { problemCode: 'connect.provider_not_registered', provider: payload.provider },
        );
      }

      const providedSecretKinds: IntegrationSecretKind[] = [];
      for (const kind of INTEGRATION_SECRET_KINDS) {
        const val = payload.secrets[kind];
        if (typeof val === 'string' && val.length > 0) {
          providedSecretKinds.push(kind);
        }
      }

      const validation = adapter.validateConfig({
        scope: payload.scope,
        config: payload.config,
        providedSecretKinds,
      });
      if (!validation.valid) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Invalid ${payload.provider} integration configuration: ${validation.errors.join('; ')}`,
          { problemCode: 'connect.invalid_provider_config', errors: validation.errors },
        );
      }

      // Encrypt every secret locally inside fasrun-connect-svc; only opaque ciphertext leaves the gateway.
      const envelopes: EncryptedSecretEnvelopePayload[] = providedSecretKinds.map((kind) =>
        encryptSecretEnvelope(options.keyring, kind, payload.secrets[kind]!),
      );

      // Only trusted onboarding code can attest a successful remote check.
      const config = { ...payload.config };
      if (config.kind === 'plugin_secret') throw new FasrunError(ErrorCodes.FORBIDDEN, '请通过插件凭据接口登记');
      for (const key of ['checks', 'probeLeaseUntil', 'lastIssueSyncAt']) delete config[key];
      if (verified) config.checks = [{ at: new Date().toISOString(), status: 'healthy', source: 'registration' }];

      const created = await options.storeClient.createIntegration({
        orgId,
        provider: payload.provider,
        name,
        scope: payload.scope,
        config,
        healthStatus: verified ? 'healthy' : 'unknown',
        envelopes,
        actorId,
      });
      integrationOrgCache.set(created.id, created.orgId);
      envelopeCache.delete(`${created.orgId}:${created.id}`);
      return created;
    },

    listIntegrations(orgId) {
      return options.storeClient.listIntegrations(orgId);
    },

    async getIntegration(orgId, integrationId) {
      const item = await options.storeClient.getIntegration(orgId, integrationId);
      if (item) integrationOrgCache.set(item.id, item.orgId);
      return item;
    },

    disableIntegration(orgId, integrationId, actorId) {
      envelopeCache.delete(`${orgId}:${integrationId}`);
      return options.storeClient.disableIntegration(orgId, integrationId, actorId);
    },

    async resolveDecryptedSecret(orgId, integrationId, secretKind) {
      const envelopes = await getCachedEnvelopes(orgId, integrationId);
      const target = envelopes.find((e) => e.secretKind === secretKind);
      if (!target) return undefined;
      return decryptSecretEnvelope(options.keyring, target);
    },

    async receiveGitHubWebhook(input) {
      const adapter = options.providers.get('github');
      if (!adapter?.verifyWebhookSignature || !adapter.normalizeWebhook) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'GitHub webhook adapter is not registered', {
          problemCode: 'connect.github_adapter_missing',
        });
      }

      const orgId = input.orgId ?? integrationOrgCache.get(input.integrationId);
      if (!orgId) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Unknown integration or missing organization context', {
          problemCode: 'connect.webhook_unknown_integration',
        });
      }

      const envelopes = await getCachedEnvelopes(orgId, input.integrationId);
      const webhookEnvelope = envelopes.find((e) => e.secretKind === 'webhook_secret');
      if (!webhookEnvelope) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Webhook secret is not configured for this integration', {
          problemCode: 'connect.webhook_secret_missing',
        });
      }

      const webhookSecret = decryptSecretEnvelope(options.keyring, webhookEnvelope);
      const signatureOk = adapter.verifyWebhookSignature(input.rawBody, input.signatureHeader, webhookSecret);
      if (!signatureOk) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid GitHub webhook HMAC signature', {
          problemCode: 'connect.webhook_signature_invalid',
        });
      }

      const deliveryId = input.deliveryId?.trim();
      const eventType = input.eventType?.trim();
      if (!deliveryId || !eventType) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'Missing required X-GitHub-Delivery or X-GitHub-Event header',
          { problemCode: 'connect.webhook_headers_missing' },
        );
      }

      let parsedPayload: Record<string, unknown>;
      try {
        parsedPayload = JSON.parse(input.rawBody.toString('utf8')) as Record<string, unknown>;
      } catch (err) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Webhook body is not valid JSON', {
          problemCode: 'connect.webhook_invalid_json',
          cause: err,
        });
      }

      const binding = await options.storeClient.getIntegration(orgId, input.integrationId);
      const normalized = adapter.normalizeWebhook(eventType, parsedPayload, binding?.config);
      if (
        !binding ||
        binding.disabledAt ||
        binding.provider !== 'github' ||
        (normalized.payloadSummary.proactiveSignal === true &&
          !matchesIntegrationScope(binding.scope, String(normalized.payloadSummary.repo).toLowerCase())) ||
        (binding.config.credentialType &&
          normalized.workItem &&
          !matchesIntegrationScope(binding.scope, normalized.workItem.repo.toLowerCase()))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Invalid GitHub repository binding');

      return options.storeClient.submitInbox({
        orgId,
        integrationId: input.integrationId,
        provider: 'github',
        deliveryId,
        eventType: normalized.eventType,
        ...(normalized.action ? { action: normalized.action } : {}),
        payloadSummary: normalized.payloadSummary,
        ...(normalized.workItem ? { workItem: normalized.workItem } : {}),
        ...(normalized.message ? { message: normalized.message } : {}),
      });
    },

    async receiveJiraWebhook(input) {
      const adapter = options.providers.get('jira');
      if (!adapter?.verifyWebhookSignature || !adapter.normalizeWebhook) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'Jira webhook adapter is not registered', {
          problemCode: 'connect.jira_adapter_missing',
        });
      }

      const orgId =
        input.orgId ??
        integrationOrgCache.get(input.integrationId) ??
        (input.signatureHeader && /^(?:sha256=)?[a-fA-F0-9]{64}$/.test(input.signatureHeader.trim())
          ? await options.resolveJiraOrg?.(input.integrationId)
          : undefined);
      if (!orgId) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Unknown integration or missing organization context', {
          problemCode: 'connect.webhook_unknown_integration',
        });
      }

      const [integration, envelopes] = await Promise.all([
        options.storeClient.getIntegration(orgId, input.integrationId),
        getCachedEnvelopes(orgId, input.integrationId),
      ]);
      const webhookEnvelope = envelopes.find((e) => e.secretKind === 'webhook_secret');
      if (!webhookEnvelope) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Webhook secret is not configured for this integration', {
          problemCode: 'connect.webhook_secret_missing',
        });
      }

      const webhookSecret = decryptSecretEnvelope(options.keyring, webhookEnvelope);
      const signatureOk = adapter.verifyWebhookSignature(input.rawBody, input.signatureHeader, webhookSecret);
      if (!signatureOk) {
        throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid Jira webhook HMAC signature', {
          problemCode: 'connect.webhook_signature_invalid',
        });
      }

      let parsedPayload: Record<string, unknown>;
      try {
        parsedPayload = JSON.parse(input.rawBody.toString('utf8')) as Record<string, unknown>;
      } catch (err) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Webhook body is not valid JSON', {
          problemCode: 'connect.webhook_invalid_json',
          cause: err,
        });
      }

      const deliveryId = input.deliveryId?.trim();
      const eventType =
        input.eventType?.trim() ||
        (typeof parsedPayload['webhookEvent'] === 'string' ? parsedPayload['webhookEvent'].trim() : '');
      if (!deliveryId || !eventType) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'Missing required X-Atlassian-Webhook-Identifier or Jira webhookEvent',
          { problemCode: 'connect.webhook_headers_missing' },
        );
      }

      if (!integration || integration.disabledAt || integration.provider !== 'jira')
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Inactive Jira connector');
      integrationOrgCache.set(input.integrationId, orgId);
      const normalized = adapter.normalizeWebhook(eventType, parsedPayload, integration.config);
      if (integration.config.projectKey && normalized.workItem && !integration.scope.includes(normalized.workItem.repo))
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Project outside connector scope');
      return options.storeClient.submitInbox({
        orgId,
        integrationId: input.integrationId,
        provider: 'jira',
        deliveryId,
        eventType: normalized.eventType,
        ...(normalized.action ? { action: normalized.action } : {}),
        payloadSummary: normalized.payloadSummary,
        ...(normalized.workItem ? { workItem: normalized.workItem } : {}),
        ...(normalized.message ? { message: normalized.message } : {}),
      });
    },

    async executeWriteback(request) {
      // 1) Local receipt lookup via core store: hit returns recorded external ID with zero external calls.
      const existingReceipt = await options.storeClient.findWritebackReceipt(request.orgId, request.idempotencyKey);
      if (existingReceipt) {
        return {
          receiptId: existingReceipt.id,
          idempotencyKey: existingReceipt.idempotencyKey,
          actionKind: existingReceipt.actionKind,
          externalObjectId: existingReceipt.externalObjectId,
          externalNumber: existingReceipt.externalNumber,
          deduplicated: true,
          recoveredViaFallbackQuery: false,
          responseSummary: existingReceipt.responseSummary,
        };
      }

      const integration = await options.storeClient.getIntegration(request.orgId, request.integrationId);
      if (!integration) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${request.integrationId}" not found`, {
          problemCode: 'connect.integration_not_found',
        });
      }
      const adapter = options.providers.get(integration.provider);
      if (
        integration.disabledAt ||
        (integration.config.policies as { readOnly?: boolean } | undefined)?.readOnly ||
        (integration.config.projectKey && !integration.scope.includes(request.payload.repo)) ||
        ((integration.provider === 'gitlab' || integration.config.credentialType) &&
          !matchesIntegrationScope(integration.scope, request.payload.repo))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Connector writeback is restricted');
      if (!adapter?.executeWriteback) {
        throw new FasrunError(
          ErrorCodes.SERVICE_NOT_IMPLEMENTED,
          `Provider "${integration.provider}" does not implement outbound writeback`,
          { problemCode: 'connect.writeback_not_supported' },
        );
      }

      // 2) Decrypt credential strictly locally inside fasrun-connect-svc before calling external API.
      const envelopes = await getCachedEnvelopes(request.orgId, request.integrationId);
      const tokenEnvelope =
        integration.provider === 'feishu'
          ? envelopes.find((e) => e.secretKind === 'app_secret')
          : (envelopes.find((e) => e.secretKind === 'access_token') ??
            envelopes.find((e) => e.secretKind === 'private_key'));
      const credential = tokenEnvelope ? decryptSecretEnvelope(options.keyring, tokenEnvelope) : undefined;

      const runProviderWriteback = () =>
        adapter.executeWriteback!({
          config: integration.config,
          idempotencyKey: request.idempotencyKey,
          payload: request.payload,
          ...(credential ? { credential } : {}),
        });

      const outcome =
        request.payload.actionKind === 'pull_request_serial_rebase_merge'
          ? await withRepoSerialLock(request.orgId, request.payload.repo, runProviderWriteback)
          : await runProviderWriteback();

      // Do not freeze an idempotency receipt on non-terminal rebase conflict / CI pending / merge failure so repair-loop retries can re-execute cleanly.
      const outcomeStatus = outcome.responseSummary['status'];
      const isNonTerminalMergeFailure =
        request.payload.actionKind === 'pull_request_serial_rebase_merge' &&
        (outcomeStatus === 'rebase_conflict' || outcomeStatus === 'ci_not_passed' || outcomeStatus === 'merge_failed');

      if (isNonTerminalMergeFailure) {
        return {
          receiptId: '',
          idempotencyKey: request.idempotencyKey,
          actionKind: request.payload.actionKind,
          externalObjectId: outcome.externalObjectId,
          externalNumber: outcome.externalNumber ?? null,
          deduplicated: false,
          recoveredViaFallbackQuery: outcome.recoveredViaFallbackQuery,
          responseSummary: outcome.responseSummary,
        };
      }

      // 3) Persist writeback receipt in core store.
      const receipt = await options.storeClient.recordWritebackReceipt({
        orgId: request.orgId,
        integrationId: request.integrationId,
        idempotencyKey: request.idempotencyKey,
        actionKind: request.payload.actionKind,
        repo: request.payload.repo,
        externalObjectId: outcome.externalObjectId,
        externalNumber: outcome.externalNumber ?? null,
        responseSummary: outcome.responseSummary,
        actorId: request.actorId,
      });

      return {
        receiptId: receipt.id,
        idempotencyKey: receipt.idempotencyKey,
        actionKind: receipt.actionKind,
        externalObjectId: receipt.externalObjectId,
        externalNumber: receipt.externalNumber,
        deduplicated: false,
        recoveredViaFallbackQuery: outcome.recoveredViaFallbackQuery,
        responseSummary: receipt.responseSummary,
      };
    },

    async reconcileRepository(request, mode = 'manual', actorId) {
      const integration = await options.storeClient.getIntegration(request.orgId, request.integrationId);
      if (!integration) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${request.integrationId}" not found`, {
          problemCode: 'connect.integration_not_found',
        });
      }
      const adapter = options.providers.get(integration.provider);
      if (
        integration.disabledAt ||
        (integration.config.policies as { reconciliation?: boolean } | undefined)?.reconciliation === false ||
        (integration.config.projectKey && !integration.scope.includes(request.repo)) ||
        ((integration.provider === 'gitlab' || integration.config.credentialType) &&
          !matchesIntegrationScope(integration.scope, request.repo))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Connector reconciliation is restricted');
      if (!adapter?.fetchReconciliationItems) {
        throw new FasrunError(
          ErrorCodes.SERVICE_NOT_IMPLEMENTED,
          `Provider "${integration.provider}" does not implement reconciliation`,
          { problemCode: 'connect.reconcile_not_supported' },
        );
      }

      const track = options.storeClient.reconciliationTask;
      const actor = actorId && mode === 'manual' && track ? { actorId, orgId: request.orgId } : undefined;
      const task = actor && track ? await track({ ...actor, status: 'start' }) : undefined;
      async function update(status: 'running' | 'succeeded' | 'failed', progress?: number) {
        if (!task || !track || !actor) return;
        const result = await track({ ...actor, id: task.id, status, ...(progress ? { progress } : {}) });
        if (!result.active && status !== 'failed') throw new FasrunError(ErrorCodes.CONFLICT, '对账任务已取消');
      }
      try {
        const existingCursor = await options.storeClient.getReconciliationCursor(
          request.orgId,
          request.integrationId,
          request.repo,
        );
        // Manual first sync backfills history. Scheduled sync should not auto-admit issues predating onboarding.
        const initialCursor = mode === 'scheduled' ? integration.createdAt : undefined;
        const cursorBefore =
          request.sinceIso ?? existingCursor?.lastSyncedAt ?? initialCursor ?? new Date(0).toISOString();

        const envelopes = await getCachedEnvelopes(request.orgId, request.integrationId);
        const tokenEnvelope =
          envelopes.find((e) => e.secretKind === 'access_token') ??
          envelopes.find((e) => e.secretKind === 'private_key');
        const credential = tokenEnvelope ? decryptSecretEnvelope(options.keyring, tokenEnvelope) : undefined;
        const startedAt = Date.now();
        const items = await adapter.fetchReconciliationItems({
          config: integration.config,
          repo: request.repo,
          sinceIso: cursorBefore,
          ...(credential ? { credential } : {}),
        });

        let emittedCount = 0;
        let deduplicatedCount = 0;
        let maxUpdatedMs = Date.parse(cursorBefore);

        for (const [i, item] of items.entries()) {
          if (i % 25 === 0) await update('running', 10 + Math.floor((80 * i) / items.length));
          const ts = Date.parse(item.updatedAt);
          if (Number.isFinite(ts) && ts > maxUpdatedMs) maxUpdatedMs = ts;

          // Feed every reconciled object into the exact same inbox deduplication pipeline as webhooks (D-9).
          const inboxRes = await options.storeClient.submitInbox({
            orgId: request.orgId,
            integrationId: request.integrationId,
            provider: integration.provider,
            deliveryId: item.deliveryId,
            eventType: item.eventType,
            ...(item.action ? { action: item.action } : {}),
            payloadSummary: item.payloadSummary,
            ...(item.workItem ? { workItem: item.workItem } : {}),
            ...(item.message ? { message: item.message } : {}),
          });
          if (inboxRes.inserted) {
            emittedCount += inboxRes.eventsEmitted;
          } else {
            deduplicatedCount += 1;
          }
        }

        const cursorAfter = new Date(Math.max(maxUpdatedMs, startedAt)).toISOString();
        await update('running', 95);
        await options.storeClient.upsertReconciliationCursor({
          orgId: request.orgId,
          integrationId: request.integrationId,
          repo: request.repo,
          lastSyncedAt: cursorAfter,
          lastRunStatus: 'ok',
          lastRunEventsEmitted: emittedCount,
          actorId: 'connect-reconciler',
        });

        await update('succeeded');
        return {
          integrationId: request.integrationId,
          provider: integration.provider,
          repo: request.repo,
          cursorBefore,
          cursorAfter,
          inspectedCount: items.length,
          emittedCount,
          deduplicatedCount,
        };
      } catch (error) {
        await update('failed').catch(() => undefined);
        throw error;
      }
    },
  };
}

/** Starts periodic reconciliation loop on fasrun-connect-svc (default every 15 minutes, D-9). */
export function startPeriodicReconciliation(options: {
  readonly intervalMs?: number;
  readonly runOnce: () => Promise<void>;
  readonly onError?: (err: unknown) => void;
}): { stop(): void } {
  const intervalMs = options.intervalMs ?? DEFAULT_RECONCILE_INTERVAL_MS;
  const timer = setInterval(() => {
    void options.runOnce().catch((err: unknown) => options.onError?.(err));
  }, intervalMs);
  timer.unref();
  return {
    stop() {
      clearInterval(timer);
    },
  };
}

/** Registers `/api/connect/v1/integrations*` routes on fasrun-connect-svc protected by `integration.manage` (R-connect-001.S1/S2). */
export function registerConnectGatewayRoutes(app: FastifyInstance, resolveGateway: () => ConnectGatewayService): void {
  app.post(
    '/integrations',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Registers an external integration and encrypts credentials via local AES-256-GCM envelope crypto',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const payload = request.body as RegisterExternalIntegrationInput;
      const created = await resolveGateway().registerIntegration({
        orgId: principal.orgId,
        actorId: principal.principalId,
        payload,
      });
      return reply.status(201).send(created);
    },
  );

  app.get(
    '/integrations',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Lists sanitized external integrations for the caller organization',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const items = await resolveGateway().listIntegrations(principal.orgId);
      return reply.send({ items });
    },
  );

  app.get(
    '/integrations/:id',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Retrieves sanitized details for one external integration without exposing secrets',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const params = request.params as { id: string };
      const item = await resolveGateway().getIntegration(principal.orgId, params.id);
      if (!item) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `External integration "${params.id}" not found`, {
          integrationId: params.id,
          problemCode: 'connect.integration_not_found',
        });
      }
      return reply.send(item);
    },
  );

  app.post(
    '/integrations/:id/disable',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: true, idempotent: true },
          summary: 'Disables an external integration',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const params = request.params as { id: string };
      const disabled = await resolveGateway().disableIntegration(principal.orgId, params.id, principal.principalId);
      return reply.send(disabled);
    },
  );

  // Manual / post-recovery reconciliation trigger on fasrun-connect-svc (R-connect-004, D-9).
  app.post(
    '/integrations/:id/reconcile',
    {
      config: {
        fasrunAuth: {
          permission: 'integration.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          summary: 'Triggers on-demand reconciliation for a repository against the external provider',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) {
        return reply.status(401).send({ status: 401, code: 'identity.unauthorized', detail: 'Missing principal' });
      }
      const params = request.params as { id: string };
      const body = (request.body ?? {}) as { repo?: string; sinceIso?: string };
      if (!body.repo) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Request body field "repo" is required', {
          problemCode: 'connect.repo_required',
        });
      }
      const result = await resolveGateway().reconcileRepository(
        {
          orgId: principal.orgId,
          integrationId: params.id,
          repo: body.repo,
          ...(body.sinceIso ? { sinceIso: body.sinceIso } : {}),
        },
        'manual',
        principal.memberId ?? principal.principalId,
      );
      return reply.status(200).send(result);
    },
  );

  // Encapsulated raw-body plugin so HMAC verification hashes the exact wire bytes without touching other routes (D-8).
  void app.register((webhookApp) => {
    webhookApp.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => {
      done(null, body);
    });

    webhookApp.post(
      '/webhooks/github/:integrationId',
      {
        config: {
          fasrunAuth: {
            // GitHub authenticates webhook requests via X-Hub-Signature-256 HMAC-SHA256 verified inside the handler.
            permission: 'public',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Receives and HMAC-verifies GitHub webhooks before forwarding to core inbox deduplication',
          },
        },
      },
      async (request, reply) => {
        const params = request.params as { integrationId: string };
        const query = request.query as { orgId?: string };
        const rawBody = Buffer.isBuffer(request.body)
          ? request.body
          : Buffer.from(typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {}), 'utf8');

        const headerStr = (name: string): string | undefined => {
          const val = request.headers[name];
          return Array.isArray(val) ? val[0] : val;
        };

        const orgId = query.orgId ?? headerStr('x-fasrun-org-id');
        const result = await resolveGateway().receiveGitHubWebhook({
          integrationId: params.integrationId,
          ...(orgId ? { orgId } : {}),
          deliveryId: headerStr('x-github-delivery'),
          eventType: headerStr('x-github-event'),
          signatureHeader: headerStr('x-hub-signature-256'),
          rawBody,
        });
        return reply.status(200).send(result);
      },
    );

    return Promise.resolve();
  });
  registerJiraWebhook(app, resolveGateway);
}

export function registerJiraWebhook(app: FastifyInstance, resolveGateway: () => ConnectGatewayService) {
  void app.register((webhookApp) => {
    webhookApp.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    webhookApp.post(
      '/webhooks/jira/:integrationId',
      {
        config: {
          fasrunAuth: {
            // Jira Cloud authenticates webhook requests via X-Hub-Signature-256 HMAC-SHA256 verified inside the handler.
            permission: 'public',
            risk: { readOnly: false, destructive: false, idempotent: true },
            summary: 'Receives and HMAC-verifies Jira Cloud webhooks before forwarding to core inbox deduplication',
          },
        },
      },
      async (request, reply) => {
        const params = request.params as { integrationId: string };
        const query = request.query as { orgId?: string };
        if (!Buffer.isBuffer(request.body)) return reply.code(400).send();
        const rawBody = request.body;
        const headerStr = (name: string): string | undefined => {
          const val = request.headers[name];
          return Array.isArray(val) ? val[0] : val;
        };

        const orgId = query.orgId ?? headerStr('x-fasrun-org-id');
        const result = await resolveGateway().receiveJiraWebhook({
          integrationId: params.integrationId,
          ...(orgId ? { orgId } : {}),
          deliveryId: headerStr('x-atlassian-webhook-identifier') ?? headerStr('x-jira-delivery'),
          eventType: headerStr('x-jira-event'),
          signatureHeader: headerStr('x-hub-signature-256'),
          rawBody,
        });
        return reply.status(200).send(result);
      },
    );
    return Promise.resolve();
  });
}

function readGatewayInternalHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

/** Registers internal `/internal/connect/v1/*` writeback & reconcile routes on fasrun-connect-svc (D-9). */
export function registerConnectGatewayInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly resolveGateway: () => ConnectGatewayService;
    readonly internalToken: string;
  },
): void {
  const internalConfig = {
    fasrunAuth: {
      permission: 'public',
      risk: { readOnly: false, destructive: false, idempotent: true },
      summary: 'Internal gateway endpoint protected by X-Fasrun-Internal-Token',
    },
  } as const;

  server.post('/internal/connect/v1/writebacks/execute', { config: internalConfig }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readGatewayInternalHeader(request));
    const body = request.body as ExecuteWritebackRequest;
    const result = await options.resolveGateway().executeWriteback(body);
    return reply.status(200).send(result);
  });

  server.post('/internal/connect/v1/reconcile/execute', { config: internalConfig }, async (request, reply) => {
    verifyInternalToken(options.internalToken, readGatewayInternalHeader(request));
    const body = request.body as ReconcileRepositoryRequest;
    const result = await options.resolveGateway().reconcileRepository(body);
    return reply.status(200).send(result);
  });
}
