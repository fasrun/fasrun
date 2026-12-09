// Model gateway (TokenHub) shared contracts: scoped key lifecycle, compliance policies, and model call usage records (SF-6 T006, D-7, R-connect-005).

export interface ModelInputDataLabel {
  readonly source?: string;
  readonly trust?: string;
  readonly excluded?: boolean;
}

export const MODEL_CALL_STATUSES = ['active', 'completed', 'revoked', 'rejected'] as const;
export type ModelCallStatus = (typeof MODEL_CALL_STATUSES)[number];

export const MODEL_CALL_MODES = ['personal_subscription', 'team_api'] as const;
export type ModelCallMode = (typeof MODEL_CALL_MODES)[number];

export interface ModelGatewayCompliancePolicy {
  /** Allowed model provider identifiers (e.g. ['anthropic', 'openai', 'google']). */
  readonly allowedProviders: readonly string[];
  /** Optional explicit model whitelist. When omitted or empty, all models of allowedProviders are permitted. */
  readonly allowedModels?: readonly string[];
  /** Rejects outbound calls whose input carries content-excluded data labels (default true). */
  readonly blockExcludedData?: boolean;
}

export interface ModelCallRecord {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly executionRunId: string;
  readonly callMode: ModelCallMode;
  readonly provider: string;
  readonly model: string;
  readonly scopedKeyId: string | null;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostCents: number;
  readonly status: ModelCallStatus;
  readonly revokedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface IssueScopedModelKeyInput {
  readonly orgId: string;
  readonly workId: string;
  readonly executionRunId: string;
  readonly provider: string;
  readonly model: string;
  readonly allowedModels?: readonly string[];
  readonly ttlSeconds?: number;
  readonly inputLabels?: readonly ModelInputDataLabel[];
  readonly policy: ModelGatewayCompliancePolicy;
  readonly actorId: string;
  readonly requestId: string;
}

export interface IssuedScopedModelKey {
  readonly record: ModelCallRecord;
  readonly scopedKeyId: string;
  /** Short-lived key passed strictly in memory/env to the execution; NEVER persisted or logged. */
  readonly apiKey: string;
  readonly gatewayBaseUrl: string;
  readonly allowedModels: readonly string[];
  readonly expiresAt: string;
}

export interface RevokeScopedModelKeyInput {
  readonly orgId: string;
  readonly recordId: string;
  readonly scopedKeyId: string;
  readonly finalStatus?: 'completed' | 'revoked';
  readonly actorId: string;
  readonly requestId: string;
}

export interface RevokedScopedModelKeyResult {
  readonly record: ModelCallRecord;
  readonly revokedAt: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly estimatedCostCents: number;
}
