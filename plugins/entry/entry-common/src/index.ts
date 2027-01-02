/** Plugin identifier of entry; also its database schema and route prefix (tech plan 2.1). */
export const ENTRY_PLUGIN_ID = 'entry';

/** Status reported by the entry plugin at /api/entry/v1/status. */
export interface EntryStatus {
  plugin: typeof ENTRY_PLUGIN_ID;
  status: 'ok';
}

export {
  ASSISTANT_ACTION_CARD_KINDS,
  ASSISTANT_ACTION_CARD_STATUSES,
  ASSISTANT_MESSAGE_ROLES,
  ASSISTANT_SURFACES,
  AssistantShortcutTaskSchema,
  AssistantSkillPolicySchema,
  CustomAssistantEmployeeSchema,
  CreateAssistantEmployeeSchema,
  UpdateAssistantEmployeeSchema,
  type CustomAssistantEmployee,
  type AssistantShortcutTask,
  type AssistantSkillPolicy,
  ASSISTANT_PERSONA_IDS,
  ASSISTANT_PERSONAS,
  recommendAssistantPersona,
  AssistantPersonaDefinitionSchema,
  OrganizationPersonasSchema,
  TeamPersonasSchema,
  type OrganizationPersonas,
  type TeamPersonas,
  type AssistantPersonaId,
  type AssistantPersonaDefinition,
  AssistantContextRefSchema,
  AssistantOverridesSchema,
  type AssistantOverrides,
  type AssistantTodoTarget,
  AssistantPendingActionCardSchema,
  AssistantSourceLinkSchema,
  AssistantUntrustedContextSchema,
  ConfirmAssistantActionInputSchema,
  DEFAULT_ASSISTANT_RETENTION_DAYS,
  detectUntrustedInjectionAttempt,
  FEISHU_CHAT_TYPES,
  FeishuQaRequestInputSchema,
  formatAssistantActorDisplay,
  MIN_ASSISTANT_RETENTION_DAYS,
  SendAssistantMessageInputSchema,
  SessionMessageSchema,
  wrapUntrustedAssistantContext,
  type AssistantActionCardKind,
  type AssistantActionCardStatus,
  type AssistantBillingSummary,
  type AssistantContextRef,
  type AssistantConversationRecord,
  type AssistantMessageRecord,
  type AssistantMessageRole,
  type AssistantPendingActionCard,
  type AssistantSourceLink,
  type AssistantSurface,
  type AssistantUntrustedContext,
  type ConfirmAssistantActionInput,
  type ConfirmAssistantActionResult,
  type FeishuAssistantChatType,
  type FeishuQaRequestInput,
  type FeishuQaResponse,
  type SendAssistantMessageInput,
  type SendAssistantMessageResult,
} from './assistant.js';
export {
  createCursorPageSchema,
  CursorPaginationQuerySchema,
  DEFAULT_RISK_ATTRIBUTES,
  normalizeRiskAttributes,
  PartialRiskAttributesSchema,
  RiskAttributesSchema,
  type HttpContractDefinition,
  type HttpMethod,
  type McpToolDefinition,
  type McpToolExecutionContext,
  type McpToolGroup,
  type McpToolRegistration,
  type OpenApi31Document,
  type RiskAttributes,
} from './contracts.js';
export {
  DOC_CATEGORIES,
  DocEntrySchema,
  DocsSearchHitSchema,
  DocsSearchInputSchema,
  DocsSearchResponseSchema,
  formatDelegatedActorDisplay,
  HumanConfirmationRequiredSchema,
  mapWorkStatusToMcpTaskStatus,
  MCP_DEFAULT_EXPOSED_GROUPS,
  MCP_PROTOCOL_VERSION_TARGET,
  MCP_TOOL_GROUPS,
  McpTaskHandleSchema,
  McpTaskStatusSchema,
  McpTodoAnswerResultSchema,
  McpWorkStartResultSchema,
  McpWorkStatusResultSchema,
  tagUntrustedField,
  UntrustedTaggedValueSchema,
  type DocCategory,
  type DocEntry,
  type DocsSearchHit,
  type DocsSearchInput,
  type DocsSearchResponse,
  type HumanConfirmationRequired,
  type LlmsDocArtifacts,
  type McpTaskHandle,
  type McpTaskStatus,
  type McpTodoAnswerResult,
  type McpWorkStartResult,
  type McpWorkStatusResult,
  type UntrustedTaggedValue,
} from './mcp.js';
export {
  assertMetadataOnlySearchPayload,
  FORBIDDEN_SEARCH_CONTENT_FIELDS,
  SEARCH_ENTITY_TYPES,
  SEARCH_HISTORY_KINDS,
  type RecentSearchSummary,
  type SearchDocumentInput,
  type SearchDocumentRecord,
  type SearchEntityType,
  type SearchHistoryKind,
  type SearchResultGroup,
  type SearchResultItem,
  type UnifiedSearchResponse,
  type UserSearchHistoryItem,
} from './search.js';
export {
  DEFAULT_NOTIFICATION_COALESCE_WINDOW_MS,
  DEFAULT_PENDING_DECISIONS_PER_MEMBER,
  entryTitle,
  NOTIFICATION_SEVERITIES,
  TODO_CHANNEL_LABELS,
  TODO_CHANNELS,
  TODO_KINDS,
  TODO_STATUSES,
  type EntrySseEvent,
  type EntrySseEventType,
  type NotificationChannelDeliveryStatus,
  type NotificationDeliveryState,
  NotificationItemSchema,
  NotificationActionUrlSchema,
  type NotificationItem,
  type OutboxSummary,
  type NotificationOutboxEntry,
  type NotificationPreference,
  type NotificationSeverity,
  type OutboxDeliveryStatus,
  type TeamPendingCapacityResult,
  type TeamPendingLimit,
  type TodoChangeSummaryEntry,
  type TodoDecisionCard,
  type TodoDecisionOption,
  type TodoExternalCardRef,
  type TodoItem,
  type TodoKind,
  type TodoResolutionChannel,
  type TodoStatus,
  type WorkTriggerSource,
} from './todos-notifications.js';

export function normalizeNotificationEventType(topic: string): string {
  const category = topic.split('.').slice(0, 2).join('.');
  if (category === 'identity.role_assigned' || category === 'identity.role_revoked') return 'identity.role';
  if (category === 'todo.release_approval') return 'governance.budget';
  if (category.includes('ci_repair')) return 'todo.needs_human';
  if (category.startsWith('intake.')) return 'todo.waiting_input';
  if (
    [
      'todo.ci_release',
      'todo.work_transfer',
      'todo.spec_review',
      'todo.code_review',
      'todo.acceptance',
      'todo.plugin_review',
      'spec.pr_opened',
      'todo.merge_approval',
      'todo.policy_confirm',
    ].includes(category)
  )
    return 'todo.review';
  if (['todo.escalated', 'todo.overdue', 'todo.reminder'].includes(category)) return 'todo.due';
  return category;
}

/** Default delivery channels when a member has not chosen an override. */
export function defaultNotificationChannels(eventType: string, feishu = false): string[] {
  const channels = ['workbench'];
  if (
    feishu &&
    [
      'todo.review',
      'todo.waiting_input',
      'todo.needs_human',
      'todo.due',
      'governance.budget',
      'environment.node',
      'identity.role',
    ].includes(normalizeNotificationEventType(eventType))
  )
    channels.push('feishu');
  if (
    mandatoryDelivery(eventType) ||
    ['todo.needs_human', 'todo.due', 'environment.node', 'work.digest'].includes(eventType)
  )
    channels.push('email');
  return channels;
}
// Account notices require workbench and email, but Feishu is opt-in.
export function optionalFeishuDelivery(topic: string) {
  return topic === 'security.account' || topic === 'member.welcome';
}
export function mandatoryNotification(topic: string) {
  return (
    topic === 'security.alert' ||
    optionalFeishuDelivery(topic) ||
    /^(?:todo[.](?:escalated|policy_confirm)|(?:governance[.])?security_policy[.](?:proposed|approval|confirm)|(?:orchestration[.])?human_gate[._]escalated|budget[.]hard)(?:[._]|$)/.test(
      topic,
    ) ||
    normalizeNotificationEventType(topic) === 'governance.budget'
  );
}
export function mandatoryDelivery(topic: unknown) {
  return typeof topic === 'string' && mandatoryNotification(topic);
}
export const notificationCategories = ['all', 'work', 'todo', 'resource', 'account'] as const;
export type NotificationCategory = (typeof notificationCategories)[number];
export type NotificationCounts = Record<NotificationCategory, number>;
export const notificationPatterns = [
  ['resource', '^(todo[.]release_approval|environment|node|budget|governance[.]budget|quota)([.]|$)'],
  ['todo', '^(todo|ci_repair|intake|spec[.]pr_opened)([.]|$)'],
  ['account', '^(security|member|account|identity|system|platform)([.]|$)'],
  ['work', '^(work|spec|execution|repo|orchestration)([.]|$)'],
] as const;
const matchers = notificationPatterns.map(([key, pattern]) => ({ key, re: new RegExp(pattern) }));
export function notificationCategory(item: { topic: string; workId?: string | null }) {
  return matchers.find((m) => m.re.test(item.topic))?.key ?? (item.workId ? 'work' : 'account');
}

export function canUnsubscribe(member: { deactivatedAt: unknown } | undefined | null, topic: string) {
  return !!member && !member.deactivatedAt && !mandatoryNotification(topic);
}
export * from './routing.js';
