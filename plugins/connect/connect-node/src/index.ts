// Cross-plugin contracts and extension points exported by connect-node (SF-5 T007, D-7, R-connect-001).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  ExternalIntegration,
  IntegrationHealthStatus,
  IntegrationProvider,
  IntegrationSecretKind,
} from '@fasrun/plugin-connect-common';

/** Provider-specific validation and integration adapter implemented by connect-backend-module-* packages. */
export interface ConnectProviderAdapter {
  readonly provider: IntegrationProvider;
  /** Validates non-sensitive configuration and checks required secret kinds before envelope encryption. */
  validateConfig(input: {
    readonly scope: readonly string[];
    readonly config: Readonly<Record<string, unknown>>;
    readonly providedSecretKinds: readonly IntegrationSecretKind[];
  }): { readonly valid: true } | { readonly valid: false; readonly errors: readonly string[] };
  /** Computes initial health status from sanitized config (never logs or inspects secret plaintext). */
  initialHealthStatus?(config: Readonly<Record<string, unknown>>): IntegrationHealthStatus;
}

/** Extension point allowing provider modules (e.g. GitHub) to register into connectPlugin on fasrun-connect-svc. */
export interface ConnectProviderExtensionPoint {
  registerProvider(adapter: ConnectProviderAdapter): void;
}

export const connectProviderExtensionPoint = createExtensionPoint<ConnectProviderExtensionPoint>({
  id: 'connect.provider',
});

/** Cross-plugin service for querying external integrations from the control plane. */
export interface ConnectIntegrationService {
  getIntegration(orgId: string, integrationId: string): Promise<ExternalIntegration | undefined>;
  listIntegrations(orgId: string): Promise<readonly ExternalIntegration[]>;
  disableIntegration(input: {
    readonly orgId: string;
    readonly integrationId: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExternalIntegration>;
}

export const connectIntegrationServiceRef = createServiceRef<ConnectIntegrationService>({
  id: 'connect.integrationService',
  scope: 'root',
});
