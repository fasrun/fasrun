export {
  E2E_TEST_ACCOUNT_ENV_KEYS,
  type IssuedTestAccountCredential,
  type IssueTestAccountCredentialInput,
  type RegisteredTestAccountSummary,
  type RegisterTestAccountInput,
  type RevokedTestAccountCredentialResult,
  type RevokeTestAccountCredentialInput,
} from './test-accounts.js';
export {
  MODEL_CALL_MODES,
  MODEL_CALL_STATUSES,
  type IssuedScopedModelKey,
  type IssueScopedModelKeyInput,
  type ModelCallMode,
  type ModelCallRecord,
  type ModelCallStatus,
  type ModelGatewayCompliancePolicy,
  type ModelInputDataLabel,
  type RevokedScopedModelKeyResult,
  type RevokeScopedModelKeyInput,
} from './model-gateway.js';
export {
  DEFAULT_JIRA_STATUS_MAP,
  JIRA_UNIFIED_STATUSES,
  mapJiraUnifiedStatusToWorkItemState,
  resolveJiraUnifiedStatus,
  type JiraCommentWritebackRequest,
  type JiraFieldMapping,
  type JiraIntegrationConfig,
  type JiraReconcileRequest,
  type JiraTeamStatusMap,
  type JiraTransitionWritebackRequest,
  type JiraUnifiedStatus,
} from './jira.js';
export {
  CreateMcpClientInputSchema,
  MCP_CLIENT_GROUPS,
  UpdateMcpClientInputSchema,
  type CreateMcpClientInput,
  type IntegrationHealthOverview,
  type IntegrationHealthSummary,
  type McpClientGroup,
  type McpClientRegistration,
  type UpdateMcpClientInput,
} from './mcp-clients.js';
export {
  FEISHU_CHANNEL_LABELS,
  formatFeishuResolvedBanner,
  type FeishuCardActionEvent,
  type FeishuCardActionOutcome,
  type FeishuCardButtonAction,
  type FeishuCardOption,
  type FeishuCardPresentation,
  type FeishuChatType,
  type FeishuDecisionCardInput,
  type FeishuInteractiveCard,
  type FeishuMentionQuestionEvent,
  type FeishuNotificationCardInput,
  type FeishuNotificationCardItem,
  type FeishuQaAnswerPayload,
  type FeishuQaHandlingResult,
  type FeishuQaSourceLink,
  type FeishuResolutionChannel,
  type FeishuSendCardRequest,
  type FeishuSendCardResult,
  type FeishuUpdateCardRequest,
  type FeishuUpdateCardResult,
} from './feishu.js';
export {
  INTEGRATION_PROVIDERS,
  INTEGRATION_SECRET_KINDS,
  type EncryptedSecretEnvelope,
  type EncryptedSecretEnvelopePayload,
  type ExternalIntegration,
  type IntegrationHealthStatus,
  type IntegrationProvider,
  type IntegrationSecretKind,
  type InternalCreateIntegrationRequest,
  type RegisterExternalIntegrationInput,
} from './integrations.js';
export {
  CONNECT_EVENT_TOPICS,
  type DiscussionMessageKind,
  type InternalInboxSubmitRequest,
  type InternalInboxSubmitResult,
  type MediaAttachmentDataRef,
  type MediaAttachmentInput,
  type NormalizedConnectDomainEvent,
  type NormalizedWebhookMessageInput,
  type NormalizedWebhookWorkItemInput,
  type PullRequestReviewState,
  type RichMediaKind,
  type UnifiedDiscussion,
  type UnifiedDiscussionMessage,
  type UnifiedWorkItem,
  type WebhookInboxEntry,
  type WebhookInboxStatus,
  type WorkItemKind,
  type WorkItemState,
} from './work-items.js';
export {
  EvaluateExternalChecksInputSchema,
  EXTERNAL_CHECK_STATUSES,
  ExternalCheckStatusSchema,
  renderExternalCheckSummaryMarkdown,
  type EvaluateExternalChecksInput,
  type ExternalCheckAdapterDescriptor,
  type ExternalCheckEvaluationSummary,
  type ExternalCheckRequest,
  type ExternalCheckResult,
  type ExternalCheckStatus,
} from './external-checks.js';
export {
  buildWorkStatusCloudEvent,
  CLOUDEVENT_WORK_STATUS_CHANGED_TYPE,
  CLOUDEVENTS_DATA_CONTENT_TYPE,
  CLOUDEVENTS_SPEC_VERSION,
  CreateWebhookSubscriptionInputSchema,
  DispatchWorkStatusEventInputSchema,
  FASRUN_WEBHOOK_DELIVERY_ID_HEADER,
  FASRUN_WEBHOOK_EVENT_ID_HEADER,
  FASRUN_WEBHOOK_SIGNATURE_HEADER,
  UpdateWebhookSubscriptionInputSchema,
  WEBHOOK_DELIVERY_STATUSES,
  type CloudEventEnvelope,
  type CreateWebhookSubscriptionInput,
  type DispatchWorkStatusEventInput,
  type UpdateWebhookSubscriptionInput,
  type WebhookDeliveryRecord,
  type WebhookDeliveryStatus,
  type WebhookSubscriptionRecord,
  type WorkStatusChangedEventData,
} from './webhooks.js';

export {
  type MultiRepoMergeFailureSummary,
  type MultiRepoMergePlan,
  type MultiRepoMergeResult,
  type MultiRepoPullRequestSpec,
  type RepoMergeMode,
  type SingleRepoMergeOutcome,
  type SingleRepoMergeStatus,
} from './merge.js';
export {
  appendIdempotencyMarker,
  buildReconcileDeliveryId,
  composeCodePullRequestBody,
  DEFAULT_RECONCILE_INTERVAL_MS,
  extractIdempotencyMarker,
  formatIdempotencyMarker,
  IDEMPOTENCY_MARKER_REGEX,
  MULTI_REPO_MERGE_SECTION_HEADER,
  renderMultiRepoDependenciesMarkdown,
  renderRiskGradedAutoApprovalComment,
  type ExecuteWritebackRequest,
  type ExecuteWritebackResult,
  type MultiRepoDependencyLink,
  type MultiRepoLinkedPrEntry,
  type ReconcileRepositoryRequest,
  type ReconcileRepositoryResult,
  type ReconciliationCursor,
  type ReconciliationRunStatus,
  type WritebackActionKind,
  type WritebackActionPayload,
  type WritebackCommentPayload,
  type WritebackCreateCodePullRequestPayload,
  type WritebackCreatePullRequestPayload,
  type WritebackEnqueueMergeQueuePayload,
  type WritebackIssueTransitionPayload,
  type WritebackReceipt,
  type WritebackRequestReviewersPayload,
  type WritebackSerialRebaseMergePayload,
} from './writeback.js';

/** Plugin identifier of connect; also its database schema and route prefix (tech plan 2.1). */
export const CONNECT_PLUGIN_ID = 'connect';

/** Status reported by the connect plugin at /api/connect/v1/status. */
export interface ConnectStatus {
  plugin: typeof CONNECT_PLUGIN_ID;
  status: 'ok';
}
export {
  collaborationRegistration,
  jiraCloudSite,
  jiraProjectKey,
  type CollaborationRegistration,
} from './collaboration.js';
export { matchesIntegrationScope, selectIntegration } from './integration-scope.js';
export * from './connector-management.js';
export { enqueuePullRequest, alreadyInMergeQueue, type GithubQueueResult } from './github-queue.js';
export * from './external-source.js';
export * from './runtime-variables.js';
