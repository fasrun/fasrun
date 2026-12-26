// TokenHub model gateway adapter running on fasrun-connect-svc (zero DB dependency): decrypts admin token locally, enforces provider & excluded-data policies, issues/revokes short-lived scoped keys, and writes usage back to connect.model_call_record (SF-6 T006, D-7, R-connect-005).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  EncryptedSecretEnvelopePayload,
  IssuedScopedModelKey,
  IssueScopedModelKeyInput,
  ModelCallRecord,
  RevokedScopedModelKeyResult,
  RevokeScopedModelKeyInput,
} from '@fasrun/plugin-connect-common';
import type { ModelGatewayService } from '@fasrun/plugin-connect-node';
import { decryptSecretEnvelope, type MasterKeyring } from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER } from './internal-auth.js';

export const DEFAULT_SCOPED_KEY_TTL_SECONDS = 3600;

export interface ModelCallStoreClient {
  createRecord(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly executionRunId: string;
    readonly provider: string;
    readonly model: string;
    readonly scopedKeyId: string | null;
    readonly status: 'active' | 'rejected';
    readonly actorId: string;
  }): Promise<ModelCallRecord>;
  finalizeRecord(input: {
    readonly orgId: string;
    readonly recordId: string;
    readonly status: 'completed' | 'revoked';
    readonly revokedAt: string;
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly estimatedCostCents: number;
  }): Promise<ModelCallRecord>;
  listRecords(orgId: string, workId?: string): Promise<readonly ModelCallRecord[]>;
}

/** Dual-host HTTP client used by fasrun-connect-svc to persist connect.model_call_record on fasrun-core-svc without DB access. */
export function createHttpModelCallStoreClient(options: {
  readonly coreUrl: string;
  readonly internalToken: string;
  readonly fetchFn?: typeof fetch;
}): ModelCallStoreClient {
  const baseUrl = options.coreUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;

  async function requestJson<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new FasrunError(
        res.status === 401 ? ErrorCodes.UNAUTHORIZED : ErrorCodes.VALIDATION_FAILED,
        `Core model-call store returned HTTP ${String(res.status)}: ${text}`,
        { problemCode: 'connect.model_call_store_error', status: res.status },
      );
    }
    return (await res.json()) as T;
  }

  return {
    createRecord(input) {
      return requestJson<ModelCallRecord>('POST', '/internal/connect/v1/model-calls', input);
    },
    finalizeRecord(input) {
      return requestJson<ModelCallRecord>(
        'PATCH',
        `/internal/connect/v1/model-calls/${encodeURIComponent(input.recordId)}/finalize`,
        input,
      );
    },
    async listRecords(orgId, workId) {
      const qs = new URLSearchParams({ orgId, ...(workId ? { workId } : {}) });
      const data = await requestJson<{ items: ModelCallRecord[] }>(
        'GET',
        `/internal/connect/v1/model-calls?${qs.toString()}`,
      );
      return data.items;
    },
  };
}

export interface TokenHubAdapterDeps {
  readonly gatewayBaseUrl: string;
  readonly keyring: MasterKeyring;
  readonly adminTokenEnvelope: EncryptedSecretEnvelopePayload;
  readonly storeClient: ModelCallStoreClient;
  readonly audit?: AuditService;
  readonly fetchFn?: typeof fetch;
  readonly clock?: () => Date;
}

export interface TokenHubModelGatewayService extends ModelGatewayService {
  hasCredential(): boolean;
  /** Runs `fn` with a short-lived scoped key and guarantees revocation + usage writeback in `finally`. */
  withScopedKey<T>(
    input: IssueScopedModelKeyInput,
    fn: (issued: IssuedScopedModelKey) => Promise<T>,
  ): Promise<{ readonly result: T; readonly revocation: RevokedScopedModelKeyResult }>;
}

export function createTokenHubAdapter(deps: TokenHubAdapterDeps): TokenHubModelGatewayService {
  const gatewayBaseUrl = deps.gatewayBaseUrl.replace(/\/+$/, '');
  const fetchImpl = deps.fetchFn ?? fetch;
  const clock = deps.clock ?? (() => new Date());

  const decryptAdminToken = (): string => decryptSecretEnvelope(deps.keyring, deps.adminTokenEnvelope);

  async function revokeAtGateway(scopedKeyId: string) {
    const adminToken = decryptAdminToken();
    const response = await fetchImpl(`${gatewayBaseUrl}/admin/v1/keys/${encodeURIComponent(scopedKeyId)}/revoke`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({}),
    });

    if (!response.ok) {
      await response.body?.cancel();
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `TokenHub failed to revoke scoped key "${scopedKeyId}" (HTTP ${String(response.status)})`,
        { problemCode: 'connect.model_gateway_revoke_failed', status: response.status },
      );
    }

    return response;
  }
  const issueScopedKey = async (input: IssueScopedModelKeyInput): Promise<IssuedScopedModelKey> => {
    const auditCtx = { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId };

    // 1. Content-excluded data guard (R-connect-005.S2, TC-CONNECT-011): NEVER send excluded data to any external model.
    const blockExcluded = input.policy.blockExcludedData !== false;
    if (blockExcluded && input.inputLabels?.some((label) => label.excluded === true)) {
      await deps.storeClient.createRecord({
        orgId: input.orgId,
        workId: input.workId,
        executionRunId: input.executionRunId,
        provider: input.provider,
        model: input.model,
        scopedKeyId: null,
        status: 'rejected',
        actorId: input.actorId,
      });
      if (deps.audit) {
        await deps.audit.record(auditCtx, 'connect.model_gateway.excluded_data_blocked', {
          workId: input.workId,
          executionRunId: input.executionRunId,
          provider: input.provider,
          model: input.model,
        });
      }
      throw new FasrunError(ErrorCodes.FORBIDDEN, 'Outbound model call blocked: input contains content-excluded data', {
        problemCode: 'connect.model_content_excluded',
        provider: input.provider,
        model: input.model,
      });
    }

    // 2. Provider compliance allowlist check (R-connect-005.S2, TC-CONNECT-011).
    if (!input.policy.allowedProviders.includes(input.provider)) {
      await deps.storeClient.createRecord({
        orgId: input.orgId,
        workId: input.workId,
        executionRunId: input.executionRunId,
        provider: input.provider,
        model: input.model,
        scopedKeyId: null,
        status: 'rejected',
        actorId: input.actorId,
      });
      if (deps.audit) {
        await deps.audit.record(auditCtx, 'connect.model_gateway.provider_rejected', {
          workId: input.workId,
          executionRunId: input.executionRunId,
          provider: input.provider,
          model: input.model,
          allowedProviders: input.policy.allowedProviders,
        });
      }
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        `Model provider "${input.provider}" is not permitted by organization security policy`,
        { problemCode: 'connect.model_provider_not_allowed', provider: input.provider },
      );
    }

    // 3. Model allowlist check (when configured).
    if (
      input.policy.allowedModels &&
      input.policy.allowedModels.length > 0 &&
      !input.policy.allowedModels.includes(input.model)
    ) {
      await deps.storeClient.createRecord({
        orgId: input.orgId,
        workId: input.workId,
        executionRunId: input.executionRunId,
        provider: input.provider,
        model: input.model,
        scopedKeyId: null,
        status: 'rejected',
        actorId: input.actorId,
      });
      if (deps.audit) {
        await deps.audit.record(auditCtx, 'connect.model_gateway.model_rejected', {
          workId: input.workId,
          executionRunId: input.executionRunId,
          provider: input.provider,
          model: input.model,
        });
      }
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        `Model "${input.model}" is not permitted by organization security policy`,
        { problemCode: 'connect.model_not_allowed', model: input.model },
      );
    }

    // 4. Issue short-lived scoped project key via TokenHub admin API (admin token decrypted locally, never leaves gateway).
    const requestedModels = input.allowedModels && input.allowedModels.length > 0 ? input.allowedModels : [input.model];
    const effectiveModels =
      input.policy.allowedModels && input.policy.allowedModels.length > 0
        ? requestedModels.filter((m) => input.policy.allowedModels!.includes(m))
        : requestedModels;

    const ttlSeconds = input.ttlSeconds ?? DEFAULT_SCOPED_KEY_TTL_SECONDS;
    const expiresAt = new Date(clock().getTime() + ttlSeconds * 1000).toISOString();
    const adminToken = decryptAdminToken();

    const response = await fetchImpl(`${gatewayBaseUrl}/admin/v1/keys`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        provider: input.provider,
        allowedModels: effectiveModels,
        workId: input.workId,
        executionRunId: input.executionRunId,
        expiresAt,
      }),
    });

    if (!response.ok) {
      await response.body?.cancel();
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `TokenHub failed to issue scoped key (HTTP ${String(response.status)})`,
        { problemCode: 'connect.model_gateway_issue_failed', status: response.status },
      );
    }

    const issuedJson = (await response.json()) as {
      keyId: string;
      apiKey: string;
      allowedModels: string[];
      expiresAt: string;
    };

    // Persist ONLY scopedKeyId (NEVER raw apiKey secret!).
    let record: ModelCallRecord;
    try {
      if (
        !issuedJson.keyId ||
        !issuedJson.apiKey ||
        issuedJson.apiKey === adminToken ||
        !issuedJson.allowedModels.includes(input.model) ||
        issuedJson.allowedModels.some((model) => !effectiveModels.includes(model))
      )
        throw new Error('Invalid TokenHub scoped key');
      record = await deps.storeClient.createRecord({
        orgId: input.orgId,
        workId: input.workId,
        executionRunId: input.executionRunId,
        provider: input.provider,
        model: input.model,
        scopedKeyId: issuedJson.keyId,
        status: 'active',
        actorId: input.actorId,
      });
    } catch (error) {
      // The run cannot look this key up if persistence failed.
      if (issuedJson.keyId) await revokeAtGateway(issuedJson.keyId);
      throw error;
    }
    if (deps.audit) {
      await deps.audit.record(auditCtx, 'connect.model_gateway.key_issued', {
        recordId: record.id,
        workId: input.workId,
        executionRunId: input.executionRunId,
        provider: input.provider,
        model: input.model,
        scopedKeyId: issuedJson.keyId,
        allowedModels: issuedJson.allowedModels,
        expiresAt: issuedJson.expiresAt,
      });
    }

    return {
      record,
      scopedKeyId: issuedJson.keyId,
      apiKey: issuedJson.apiKey,
      gatewayBaseUrl,
      allowedModels: issuedJson.allowedModels,
      expiresAt: issuedJson.expiresAt,
    };
  };

  const revokeScopedKey = async (input: RevokeScopedModelKeyInput): Promise<RevokedScopedModelKeyResult> => {
    const response = await revokeAtGateway(input.scopedKeyId);
    const revokedJson = (await response.json()) as {
      revokedAt: string;
      usage: {
        promptTokens: number;
        completionTokens: number;
        estimatedCostCents: number;
      };
    };

    const updatedRecord = await deps.storeClient.finalizeRecord({
      orgId: input.orgId,
      recordId: input.recordId,
      status: input.finalStatus ?? 'completed',
      revokedAt: revokedJson.revokedAt,
      promptTokens: revokedJson.usage.promptTokens,
      completionTokens: revokedJson.usage.completionTokens,
      estimatedCostCents: revokedJson.usage.estimatedCostCents,
    });

    if (deps.audit) {
      await deps.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'connect.model_gateway.key_revoked',
        {
          recordId: updatedRecord.id,
          scopedKeyId: input.scopedKeyId,
          status: updatedRecord.status,
          promptTokens: revokedJson.usage.promptTokens,
          completionTokens: revokedJson.usage.completionTokens,
          estimatedCostCents: revokedJson.usage.estimatedCostCents,
          revokedAt: revokedJson.revokedAt,
        },
      );
    }

    return {
      record: updatedRecord,
      revokedAt: revokedJson.revokedAt,
      promptTokens: revokedJson.usage.promptTokens,
      completionTokens: revokedJson.usage.completionTokens,
      estimatedCostCents: revokedJson.usage.estimatedCostCents,
    };
  };

  return {
    hasCredential: () => !!gatewayBaseUrl && !!decryptAdminToken().trim(),
    issueScopedKey,
    revokeScopedKey,
    listModelCallRecords(orgId, workId) {
      return deps.storeClient.listRecords(orgId, workId);
    },
    async withScopedKey(input, fn) {
      const issued = await issueScopedKey(input);
      let succeeded = false;
      try {
        const result = await fn(issued);
        succeeded = true;
        const revocation = await revokeScopedKey({
          orgId: input.orgId,
          recordId: issued.record.id,
          scopedKeyId: issued.scopedKeyId,
          finalStatus: 'completed',
          actorId: input.actorId,
          requestId: `${input.requestId}-revoke`,
        });
        return { result, revocation };
      } finally {
        if (!succeeded) {
          await revokeScopedKey({
            orgId: input.orgId,
            recordId: issued.record.id,
            scopedKeyId: issued.scopedKeyId,
            finalStatus: 'revoked',
            actorId: input.actorId,
            requestId: `${input.requestId}-revoke`,
          }).catch(() => undefined);
        }
      }
    },
  };
}
