export { externalSource } from './application/external-sources.js';
export { connectorProbes } from './application/connector-probes.js';
export {
  registerConnectAdminRoutes,
  type RegisterConnectAdminRoutesOptions,
} from './application/connect-admin-routes.js';
export {
  registerConnectExtensibilityRoutes,
  type RegisterConnectExtensibilityRoutesOptions,
} from './application/connect-extensibility-routes.js';
export {
  createExternalCheckService,
  createHttpExternalCheckAdapter,
  registerExternalCheckInternalRoutes,
  type CreateExternalCheckServiceOptions,
  type CreateHttpExternalCheckAdapterOptions,
} from './application/external-check-service.js';
export type {
  ExternalCheckAdapter,
  ExternalCheckService,
  WebhookSubscriptionService,
} from '@fasrun/plugin-connect-node';
export {
  extractRichMediaFromText,
  MEDIA_ATTACHMENT_DATA_REF_KIND,
  persistRichMediaAttachments,
  type ExtractedInlineMedia,
  type RichMediaExtractionResult,
} from './application/rich-media-isolation.js';
export {
  computeExponentialBackoffMs,
  createHttpWebhookGatewayClient,
  createLocalWebhookGatewayClient,
  createWebhookSubscriptionService,
  registerWebhookGatewayInternalRoutes,
  signCloudEventPayload,
  verifyCloudEventSignature,
  type CreateWebhookSubscriptionServiceOptions,
  type DurableWebhookRetryRunner,
  type SignedWebhookDeliveryAttemptInput,
  type SignedWebhookDeliveryAttemptResult,
  type WebhookGatewayCryptoClient,
} from './application/webhook-delivery-service.js';
export {
  createWebhookSubscriptionRepository,
  type StoredWebhookSubscriptionWithEnvelope,
  type WebhookSubscriptionRepository,
} from './infrastructure/webhook-subscription-repository.js';
export {
  createConnectGatewayService,
  createHttpConnectStoreClient,
  registerConnectGatewayInternalRoutes,
  registerConnectGatewayRoutes,
  registerJiraWebhook,
  startPeriodicReconciliation,
  type ConnectGatewayService,
  type ConnectStoreClient,
} from './application/connect-gateway-service.js';
export {
  createConnectIntegrationService,
  createCoreConnectWritebackService,
  registerConnectStoreInternalRoutes,
} from './application/connect-store-service.js';
export {
  computeSecretFingerprint,
  decryptSecretEnvelope,
  encryptSecretEnvelope,
  parseMasterKeyring,
  type MasterKeyring,
} from './application/envelope-crypto.js';
export { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './application/internal-auth.js';
export {
  createMultiRepoMergeCoordinator,
  topologicalSortPullRequests,
  type MultiRepoMergeCoordinatorDeps,
} from './application/multi-repo-merge.js';
export {
  createEphemeralTestAccountService,
  createHttpTestAccountClient,
  DEFAULT_TEST_ACCOUNT_TTL_SECONDS,
  registerTestAccountInternalRoutes,
  type EphemeralTestAccountService,
  type EphemeralTestAccountServiceDeps,
  type StoredTestAccountEnvelope,
  type TestAccountSessionRecord,
} from './application/test-account-service.js';
export {
  createHttpModelCallStoreClient,
  createTokenHubAdapter,
  DEFAULT_SCOPED_KEY_TTL_SECONDS,
  type ModelCallStoreClient,
  type TokenHubAdapterDeps,
  type TokenHubModelGatewayService,
} from './application/tokenhub-adapter.js';
export {
  createMcpClientRegistryService,
  type CreateMcpClientRegistryServiceOptions,
} from './application/mcp-client-service.js';
export { createConnectRepoSearchProvider } from './application/search-provider.js';
export { createMcpClientRepository, type McpClientRepository } from './infrastructure/mcp-client-repository.js';
export {
  createConnectInboxRepository,
  type ConnectInboxRepository,
} from './infrastructure/connect-inbox-repository.js';
export {
  createConnectStoreRepository,
  type ConnectStoreRepository,
} from './infrastructure/connect-store-repository.js';
export {
  createConnectWritebackRepository,
  type ConnectWritebackRepository,
} from './infrastructure/connect-writeback-repository.js';
export {
  createModelCallRepository,
  type CreateModelCallRecordInput,
  type FinalizeModelCallRecordInput,
  type ModelCallRepository,
} from './infrastructure/model-call-repository.js';
export { connectPlugin as default, connectPlugin, connectStorePlugin } from './starter/plugin.js';
export {
  githubClient,
  githubRepo,
  registerGithubOnboarding,
  githubIssueReconciler,
  type GithubSnapshot,
} from './application/github-onboarding.js';
export { gitAdapter, gitPlatforms, gitRepo, readGitRemote, type GitReader } from './application/git-remote.js';
export {
  collaborationClient,
  registerCollaborationOnboarding,
  type CollaborationCheck,
} from './application/collaboration-onboarding.js';
export { registerRotationGateway } from './application/connector-management.js';
export {
  registerExecutionKeyRoutes,
  createExecutionKeyClient,
  type ExecutionKey,
} from './application/execution-keys.js';
export type { GithubPrSnapshot } from './application/github-pr.js';
export { memberOAuthStore, activeGithubGrants } from './infrastructure/member-oauth.js';
export { sealedGrant, githubAuthRequired, type SealedGrant } from './application/github-user.js';
export {
  startupFeishuApiBaseUrl,
  ensureStartupFeishuConnector,
  ensureStartupSlackConnector,
  createAccountIntegrations,
} from './application/account-integrations.js';
export { registerPluginSecretRoutes } from './application/plugin-secrets.js';
export { registerPluginGateway, pluginTransport } from './application/plugin-gateway.js';
export {
  registerRuntimeVariables,
  resolveVariableReferences,
  loadResolvedRuntimeVariables,
  resolveObjectReferences,
} from './application/runtime-variables.js';

export { withSyncCursor } from './application/plugin-sync.js';
export { registerGitlabWebhook } from './application/gitlab-webhook.js';
export { gitlabClient, gitlabAdapter } from './application/gitlab-client.js';
