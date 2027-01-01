import type { ConnectorDetails } from '@fasrun/plugin-connect-common';
// Shared UI view types for @fasrun/plugin-connect-web (C9 External Integrations & MCP Clients) (SF-8 T011, D-9, R-connect-008).
import type { IntegrationHealthStatus, IntegrationProvider, McpClientGroup } from '@fasrun/plugin-connect-common';

export interface ExternalIntegrationView extends Partial<ConnectorDetails> {
  readonly disabledAt?: string | null;
  readonly connectorCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly provider: IntegrationProvider;
  readonly config?: Readonly<Record<string, unknown>>;
  readonly providerLabel: string;
  readonly name: string;
  readonly scope: readonly string[];
  readonly healthStatus: IntegrationHealthStatus;
  /** Envelope-encrypted key fingerprint ONLY — plaintext secret NEVER leaves connect gateway! */
  readonly keyFingerprint: string;
  readonly envelopeMode: string;
  readonly lastSyncedAt: string;
  readonly lastSyncStatus?: 'none' | 'idle' | 'ok' | 'failed';
  readonly lastSyncSummary: string;
}

export interface McpClientView {
  readonly id: string;
  readonly orgId: string;
  readonly clientId: string;
  readonly name: string;
  readonly description: string;
  readonly allowedScopes: readonly string[];
  readonly allowedGroups: readonly McpClientGroup[];
  readonly enabled: boolean;
  readonly lastUsedAt: string | null;
}
