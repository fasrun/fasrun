// Cross-plugin contracts and extension points exported by connect-node (SF-5 T007, D-7, R-connect-001).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  CreateMcpClientInput,
  CreateWebhookSubscriptionInput,
  DispatchWorkStatusEventInput,
  ExecuteWritebackRequest,
  ExecuteWritebackResult,
  ExternalCheckAdapterDescriptor,
  ExternalCheckEvaluationSummary,
  ExternalCheckRequest,
  ExternalCheckResult,
  ExternalIntegration,
  IntegrationHealthOverview,
  IntegrationHealthStatus,
  IntegrationProvider,
  IntegrationSecretKind,
  IssuedScopedModelKey,
  IssuedTestAccountCredential,
  IssueScopedModelKeyInput,
  IssueTestAccountCredentialInput,
  McpClientRegistration,
  ModelCallRecord,
  MultiRepoMergePlan,
  MultiRepoMergeResult,
  NormalizedWebhookMessageInput,
  NormalizedWebhookWorkItemInput,
  ReconcileRepositoryRequest,
  ReconcileRepositoryResult,
  RevokedScopedModelKeyResult,
  RevokedTestAccountCredentialResult,
  RevokeScopedModelKeyInput,
  RevokeTestAccountCredentialInput,
  UpdateMcpClientInput,
  UpdateWebhookSubscriptionInput,
  WebhookDeliveryRecord,
  WebhookSubscriptionRecord,
  WritebackActionPayload,
} from '@fasrun/plugin-connect-common';

export interface ProviderWritebackOutcome {
  readonly externalObjectId: string;
  readonly externalNumber?: number | null;
  readonly recoveredViaFallbackQuery: boolean;
  readonly responseSummary: Readonly<Record<string, unknown>>;
}

export interface ProviderReconcileItem {
  readonly deliveryId: string;
  readonly eventType: string;
  readonly action?: string;
  readonly updatedAt: string;
  readonly payloadSummary: Readonly<Record<string, unknown>>;
  readonly workItem?: NormalizedWebhookWorkItemInput;
  readonly message?: NormalizedWebhookMessageInput;
}

export interface NormalizedProviderWebhook {
  readonly eventType: string;
  readonly action?: string;
  readonly payloadSummary: Readonly<Record<string, unknown>>;
  readonly workItem?: NormalizedWebhookWorkItemInput;
  readonly message?: NormalizedWebhookMessageInput;
}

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
  /** Verifies incoming webhook signature against exact raw request bytes (constant-time). */
  verifyWebhookSignature?(
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
    webhookSecret: string,
  ): boolean;
  /** Normalizes a verified provider webhook payload into unified work-item & discussion inputs. */
  normalizeWebhook?(
    eventType: string,
    payload: Record<string, unknown>,
    config?: Readonly<Record<string, unknown>>,
  ): NormalizedProviderWebhook;
  /** Executes an idempotent outbound writeback with query-before-write fallback on external provider. */
  executeWriteback?(input: {
    readonly config: Readonly<Record<string, unknown>>;
    readonly idempotencyKey: string;
    readonly payload: WritebackActionPayload;
    readonly credential?: string;
    readonly fetchFn?: typeof fetch;
  }): Promise<ProviderWritebackOutcome>;
  /** Pulls objects updated since `sinceIso` for reconciliation and converts them into inbox-ready items. */
  fetchReconciliationItems?(input: {
    readonly config: Readonly<Record<string, unknown>>;
    readonly repo: string;
    readonly sinceIso: string;
    readonly credential?: string;
    readonly fetchFn?: typeof fetch;
  }): Promise<readonly ProviderReconcileItem[]>;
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

/** Cross-plugin service enabling orchestration & spec on fasrun-core-svc to execute idempotent writebacks and reconciliation via fasrun-connect-svc. */
export interface ConnectWritebackService {
  executeWriteback(request: ExecuteWritebackRequest): Promise<ExecuteWritebackResult>;
  reconcileRepository(request: ReconcileRepositoryRequest): Promise<ReconcileRepositoryResult>;
}

export const connectWritebackServiceRef = createServiceRef<ConnectWritebackService>({
  id: 'connect.writebackService',
  scope: 'root',
});

/** Cross-plugin model gateway service issuing and revoking short-lived scoped project keys (SF-6 T006, D-7, R-connect-005). */
export interface ModelGatewayService {
  issueScopedKey(input: IssueScopedModelKeyInput): Promise<IssuedScopedModelKey>;
  revokeScopedKey(input: RevokeScopedModelKeyInput): Promise<RevokedScopedModelKeyResult>;
  listModelCallRecords(orgId: string, workId?: string): Promise<readonly ModelCallRecord[]>;
}

export const modelGatewayServiceRef = createServiceRef<ModelGatewayService>({
  id: 'connect.modelGateway',
  scope: 'root',
});

/** Cross-plugin service issuing and revoking short-lived per-run E2E test account credentials (SF-6 T007, D-6, R-environment-006). */
export interface TestAccountCredentialService {
  issuePerRunCredential(input: IssueTestAccountCredentialInput): Promise<IssuedTestAccountCredential>;
  revokePerRunCredential(input: RevokeTestAccountCredentialInput): Promise<RevokedTestAccountCredentialResult>;
}

export const testAccountCredentialServiceRef = createServiceRef<TestAccountCredentialService>({
  id: 'connect.testAccountCredentialService',
  scope: 'root',
});

/** Cross-plugin service orchestrating topological multi-repo PR merging without rollback on partial failure (SF-6 T008, D-8, R-connect-006). */
export interface MultiRepoMergeCoordinator {
  executeMultiRepoMerge(plan: MultiRepoMergePlan): Promise<MultiRepoMergeResult>;
}

export const multiRepoMergeCoordinatorRef = createServiceRef<MultiRepoMergeCoordinator>({
  id: 'connect.multiRepoMergeCoordinator',
  scope: 'root',
});

/** Cross-plugin service managing C9 integration health summaries and MCP pre-registered OAuth clients (SF-8 T005, D-5, R-connect-008, TC-MCP-001). */
export interface McpClientRegistryService {
  getIntegrationsHealth(orgId: string): Promise<IntegrationHealthOverview>;
  registerClient(input: {
    readonly orgId: string;
    readonly payload: CreateMcpClientInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<McpClientRegistration>;
  listClients(
    orgId: string,
    options?: { readonly includeDisabled?: boolean },
  ): Promise<readonly McpClientRegistration[]>;
  getClient(orgId: string, id: string): Promise<McpClientRegistration | undefined>;
  getClientByClientId(orgId: string, clientId: string): Promise<McpClientRegistration | undefined>;
  updateClient(input: {
    readonly orgId: string;
    readonly id: string;
    readonly payload: UpdateMcpClientInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<McpClientRegistration>;
  disableClient(input: {
    readonly orgId: string;
    readonly id: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<McpClientRegistration>;
  verifyActiveClient(
    orgId: string,
    clientId: string,
  ): Promise<
    | { readonly allowed: true; readonly client: McpClientRegistration }
    | { readonly allowed: false; readonly reason: string; readonly disabled: boolean }
  >;
}

export const mcpClientRegistryServiceRef = createServiceRef<McpClientRegistryService>({
  id: 'connect.mcpClientRegistryService',
  scope: 'root',
});

/** External governance / scorecard check adapter registered via extension point (SF-9 T005, D-5, R-connect-009.S1). */
export interface ExternalCheckAdapter {
  readonly key: string;
  readonly displayName: string;
  readonly description?: string | undefined;
  evaluate(input: ExternalCheckRequest): Promise<ExternalCheckResult>;
}

/** Extension point allowing external check type modules to register into connect gateway/control plane. */
export interface ExternalCheckExtensionPoint {
  registerExternalCheck(adapter: ExternalCheckAdapter): void;
}

export const externalCheckExtensionPoint = createExtensionPoint<ExternalCheckExtensionPoint>({
  id: 'connect.externalCheck',
});

/** Service executing registered external checks during PR check phase and returning standardized pass/warn/fail results. */
export interface ExternalCheckService {
  registerAdapter(adapter: ExternalCheckAdapter): void;
  listAdapters(): readonly ExternalCheckAdapterDescriptor[];
  evaluateChecks(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly repo: string;
    readonly pullNumber?: number | undefined;
    readonly headSha?: string | undefined;
    readonly branch?: string | undefined;
    readonly changedFiles?: readonly string[] | undefined;
    readonly adapterKeys?: readonly string[] | undefined;
    readonly integrationId?: string | undefined;
    readonly checkConfig?: Readonly<Record<string, unknown>> | undefined;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExternalCheckEvaluationSummary>;
}

export const externalCheckServiceRef = createServiceRef<ExternalCheckService>({
  id: 'connect.externalCheckService',
  scope: 'root',
});

/** Service managing CloudEvents 1.0 HMAC-SHA256 external webhook subscriptions and durable exponential-backoff deliveries (SF-9 T005, D-5, R-connect-009.S2). */
export interface WebhookSubscriptionService {
  createSubscription(input: {
    readonly orgId: string;
    readonly payload: CreateWebhookSubscriptionInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<WebhookSubscriptionRecord>;
  listSubscriptions(
    orgId: string,
    options?: { readonly includeDisabled?: boolean | undefined },
  ): Promise<readonly WebhookSubscriptionRecord[]>;
  getSubscription(orgId: string, subscriptionId: string): Promise<WebhookSubscriptionRecord | undefined>;
  updateSubscription(input: {
    readonly orgId: string;
    readonly subscriptionId: string;
    readonly payload: UpdateWebhookSubscriptionInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<WebhookSubscriptionRecord>;
  deleteSubscription?(input: {
    orgId: string;
    subscriptionId: string;
    actorId: string;
    requestId: string;
  }): Promise<void>;
  retryDelivery?(input: {
    orgId: string;
    subscriptionId: string;
    deliveryId: string;
    actorId: string;
    requestId: string;
  }): Promise<boolean>;
  disableSubscription(input: {
    readonly orgId: string;
    readonly subscriptionId: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<WebhookSubscriptionRecord>;
  listDeliveries(orgId: string, subscriptionId: string): Promise<readonly WebhookDeliveryRecord[]>;
  dispatchWorkStatusChanged(input: {
    readonly orgId: string;
    readonly payload: DispatchWorkStatusEventInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<readonly WebhookDeliveryRecord[]>;
}

export const webhookSubscriptionServiceRef = createServiceRef<WebhookSubscriptionService>({
  id: 'connect.webhookSubscriptionService',
  scope: 'root',
});
