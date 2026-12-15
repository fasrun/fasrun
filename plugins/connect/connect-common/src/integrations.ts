// External integration and encrypted secret envelope contracts (SF-5 T007, D-7, R-connect-001).

export type IntegrationProvider = 'github' | 'gitlab' | 'jira' | 'feishu';

export type IntegrationHealthStatus = 'healthy' | 'degraded' | 'disabled' | 'unknown';

export type IntegrationSecretKind =
  | 'private_key'
  | 'webhook_secret'
  | 'access_token'
  | 'test_account'
  | 'app_secret'
  | 'verification_token'
  | 'encrypt_key';

export const INTEGRATION_PROVIDERS: readonly IntegrationProvider[] = ['github', 'gitlab', 'jira', 'feishu'];
export const INTEGRATION_SECRET_KINDS: readonly IntegrationSecretKind[] = [
  'private_key',
  'webhook_secret',
  'access_token',
  'test_account',
  'app_secret',
  'verification_token',
  'encrypt_key',
];

/** Sanitized view of an external integration returned by HTTP APIs (never includes secret plaintext). */
export interface ExternalIntegration {
  readonly id: string;
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly name: string;
  readonly scope: readonly string[];
  readonly config: Readonly<Record<string, unknown>>;
  readonly healthStatus: IntegrationHealthStatus;
  readonly disabledAt: string | null;
  readonly secretConfigured: boolean;
  readonly keyFingerprint: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

/** Opaque AES-256-GCM envelope payload sent from connect gateway to core store (never carries plaintext). */
export interface EncryptedSecretEnvelopePayload {
  readonly secretKind: IntegrationSecretKind;
  readonly masterKeyId: string;
  readonly encryptedDek: string;
  readonly dekIv: string;
  readonly dekAuthTag: string;
  readonly ciphertext: string;
  readonly iv: string;
  readonly authTag: string;
  readonly keyFingerprint: string;
}

/** Persisted encrypted secret envelope record stored in connect.integration_secret. */
export interface EncryptedSecretEnvelope extends EncryptedSecretEnvelopePayload {
  readonly id: string;
  readonly orgId: string;
  readonly integrationId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

/** Input accepted by fasrun-connect-svc when registering a new external integration (platform_admin only). */
export interface RegisterExternalIntegrationInput {
  readonly provider: IntegrationProvider;
  readonly name: string;
  readonly scope: readonly string[];
  readonly config: Readonly<Record<string, unknown>>;
  readonly secrets: Partial<Readonly<Record<IntegrationSecretKind, string>>>;
}

/** Internal payload posted from fasrun-connect-svc to fasrun-core-svc (/internal/connect/v1/integrations). */
export interface InternalCreateIntegrationRequest {
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly name: string;
  readonly scope: readonly string[];
  readonly config: Readonly<Record<string, unknown>>;
  readonly healthStatus: IntegrationHealthStatus;
  readonly envelopes: readonly EncryptedSecretEnvelopePayload[];
  readonly actorId: string;
}
