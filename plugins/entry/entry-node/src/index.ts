import type { OutboxSummary } from '@fasrun/plugin-entry-common';
import type { NotificationCounts } from '@fasrun/plugin-entry-common';
// Cross-plugin HTTP contract & MCP tool extension points exported by entry-node (SF-5 T016, D-15, R-entry-001, R-entry-002).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  AssistantConversationRecord,
  AssistantMessageRecord,
  ConfirmAssistantActionInput,
  ConfirmAssistantActionResult,
  DocCategory,
  DocEntry,
  DocsSearchInput,
  DocsSearchResponse,
  EntrySseEvent,
  EntrySseEventType,
  FeishuQaRequestInput,
  FeishuQaResponse,
  HttpContractDefinition,
  LlmsDocArtifacts,
  McpToolDefinition,
  McpToolGroup,
  McpToolRegistration,
  NotificationItem,
  NotificationOutboxEntry,
  NotificationPreference,
  NotificationSeverity,
  OpenApi31Document,
  RecentSearchSummary,
  SearchDocumentInput,
  SearchDocumentRecord,
  SearchEntityType,
  SearchResultItem,
  SendAssistantMessageInput,
  SendAssistantMessageResult,
  TeamPendingCapacityResult,
  TeamPendingLimit,
  TodoChangeSummaryEntry,
  TodoDecisionCard,
  TodoExternalCardRef,
  TodoItem,
  TodoKind,
  TodoResolutionChannel,
  TodoStatus,
  UnifiedSearchResponse,
  UserSearchHistoryItem,
  WorkTriggerSource,
} from '@fasrun/plugin-entry-common';

export interface HttpContractExtensionPoint {
  registerHttpContract(contract: HttpContractDefinition): void;
  listHttpContracts(): readonly HttpContractDefinition[];
}

export interface McpToolExtensionPoint {
  registerMcpTool(tool: McpToolRegistration): void;
  listMcpTools(options?: {
    readonly group?: McpToolGroup;
    readonly includeAdmin?: boolean;
  }): readonly McpToolDefinition[];
}

export const httpContractExtensionPoint = createExtensionPoint<HttpContractExtensionPoint>({
  id: 'entry.httpContracts',
});

export const mcpToolExtensionPoint = createExtensionPoint<McpToolExtensionPoint>({
  id: 'entry.mcpTools',
});

export interface EntryRegistryService {
  listHttpContracts(): readonly HttpContractDefinition[];
  listMcpTools(options?: {
    readonly group?: McpToolGroup;
    readonly includeAdmin?: boolean;
  }): readonly McpToolDefinition[];
  buildOpenApiDocument(): OpenApi31Document;
}

export const entryRegistryServiceRef = createServiceRef<EntryRegistryService>({
  id: 'entry.registryService',
  scope: 'root',
});

export interface CreateTodoInput {
  readonly assigneeGroupIds?: readonly string[];
  readonly orgId: string;
  readonly workId: string;
  readonly gateId: string;
  readonly teamId: string;
  readonly kind: TodoKind;
  readonly title: string;
  readonly assigneeMemberIds: readonly string[];
  readonly decisionCard: TodoDecisionCard;
  readonly changeSummarySinceLastView?: readonly TodoChangeSummaryEntry[];
  readonly deadlineAt?: string | null;
  readonly externalCardRefs?: readonly TodoExternalCardRef[];
  readonly actorId: string;
  readonly requestId: string;
}

export interface ResolveTodoInput {
  readonly formData?: unknown;
  readonly actorKind?: 'member' | 'agent' | 'service' | 'local_admin';
  readonly interactiveMember?: boolean;
  readonly confirmedRisk?: boolean;
  readonly orgId: string;
  readonly todoId?: string;
  readonly gateId?: string;
  readonly actorId: string;
  readonly actorName: string;
  readonly channel: TodoResolutionChannel;
  readonly selectedOptionId?: string;
  readonly answerText?: string;
  readonly decision?: 'approve' | 'reject' | 'adopt_recommendation' | 'answer' | 'add_context_rerun' | 'route_back';
  readonly additionalContext?: string | undefined;
  readonly targetNodeId?: string | undefined;
  readonly requestId: string;
}

export interface NotificationScope {
  orgId: string;
  recipientMemberId: string;
  visibleTeams?: readonly string[] | undefined;
  teamId?: string | undefined;
  includeOrgWide?: boolean | undefined;
}
export interface NotificationQuery extends NotificationScope {
  unreadOnly?: boolean | undefined;
  savedOnly?: boolean | undefined;
  includeArchived?: boolean | undefined;
  archivedOnly?: boolean | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
  category?: string | undefined;
  severeOnly?: boolean | undefined;
  alertsOnly?: boolean | undefined;
}
export interface CreateNotificationInput {
  readonly actionLabel?: string;
  readonly warningKey?: string;
  readonly teamId?: string | null | undefined;
  readonly actionUrl?: string | null;

  readonly orgId: string;
  readonly recipientMemberId: string;
  readonly topic: string;
  readonly severity: NotificationSeverity;
  readonly title: string;
  readonly summary: string;
  readonly workId?: string | null;
  readonly urgent?: boolean;
  readonly nodeCode?: string;
  readonly certExpiresAt?: string;
  readonly externalChannels?: readonly string[];
  readonly defaultFeishu?: boolean;
  readonly actorId: string;
}

export interface EscalationScanResult {
  readonly remindedTodoIds: readonly string[];
  readonly l1EscalatedTodoIds: readonly string[];
  readonly l2EscalatedTodoIds: readonly string[];
}

export interface OutboxDispatchResult {
  readonly dispatchedCount: number;
  readonly sentIds: readonly string[];
  readonly failedIds: readonly string[];
}

/** Cross-plugin service managing separated todos, notifications, 3-way sync, L1/L2 escalation, and team pending limits (SF-7 T004, D-4, R-entry-004). */
export interface TodoNotificationService {
  createTodo(input: CreateTodoInput): Promise<TodoItem>;
  listTodos(input: {
    readonly orgId: string;
    readonly memberId?: string;
    readonly teamId?: string;
    readonly status?: TodoStatus;
    readonly workId?: string;
  }): Promise<readonly TodoItem[]>;
  getTodo(orgId: string, todoId: string): Promise<TodoItem | undefined>;
  resolveTodo(input: ResolveTodoInput): Promise<{
    readonly resolvedTodos: readonly TodoItem[];
    readonly syncResults: ReadonlyArray<{
      readonly channel: 'feishu' | 'github';
      readonly synced: boolean;
      readonly error?: string;
    }>;
  }>;
  invalidateGateTodos(input: {
    readonly orgId: string;
    readonly gateId: string;
    readonly reason: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<number>;
  reassignTodo(input: {
    readonly orgId: string;
    readonly todoId: string;
    readonly assigneeMemberIds: readonly string[];
    readonly escalatedToMemberIds?: readonly string[];
    readonly escalationLevel?: 0 | 1 | 2;
    readonly reason: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TodoItem | undefined>;
  runReminderAndEscalationScan(input: {
    readonly orgId: string;
    readonly reminderLeadMs?: number;
    readonly l2GraceMs?: number;
    readonly resolveTeamLeadIds: (teamId: string, todo: TodoItem) => Promise<readonly string[]> | readonly string[];
    readonly resolveOrgAdminIds: (todo: TodoItem) => Promise<readonly string[]> | readonly string[];
    readonly requestId: string;
  }): Promise<EscalationScanResult>;

  createNotification(input: CreateNotificationInput): Promise<NotificationItem>;
  listNotifications(input: NotificationQuery): Promise<readonly NotificationItem[]>;
  notificationCounts(input: NotificationScope): Promise<NotificationCounts>;
  readAll(
    input: NotificationScope & { undo?: boolean; ids?: string[] | undefined; category?: string | undefined },
  ): Promise<{ updatedCount: number; unreadCount: number; updatedIds: string[] }>;
  updateNotification(
    scope: NotificationScope,
    id: string,
    change: { read?: boolean; saved?: boolean; archived?: boolean },
  ): Promise<NotificationItem>;
  markNotificationRead(orgId: string, recipientMemberId: string, notificationId: string): Promise<NotificationItem>;
  toggleNotificationSaved(
    orgId: string,
    recipientMemberId: string,
    notificationId: string,
    saved: boolean,
  ): Promise<NotificationItem>;

  listPreferences(orgId: string, memberId: string): Promise<readonly NotificationPreference[]>;
  upsertPreference(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly eventType: string;
    readonly channels: readonly string[];
    readonly mandatory?: boolean;
    readonly actorId: string;
  }): Promise<NotificationPreference>;

  summarizeOutbox(orgId: string, channel?: 'email' | 'feishu'): Promise<OutboxSummary>;
  retryFailedBatch(
    orgId: string,
    channel: 'email' | 'feishu' | undefined,
    limit: number,
    actorId: string,
    requestId: string,
  ): Promise<number>;
  listOutboxEntries(
    orgId: string,
    status?: string,
    limit?: number,
    channel?: 'feishu' | 'email',
  ): Promise<readonly NotificationOutboxEntry[]>;
  retryOutbox(orgId: string, id: string, actorId: string, requestId: string): Promise<boolean>;
  dispatchPendingOutbox(orgId: string): Promise<OutboxDispatchResult>;

  configureTeamPendingLimit(input: {
    readonly orgId: string;
    readonly teamId: string;
    readonly memberCount: number;
    readonly maxPendingDecisions?: number;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<TeamPendingLimit>;
  listTeamPendingLimits(orgId: string): Promise<readonly TeamPendingLimit[]>;
  checkTeamPendingDecisionCapacity(
    orgId: string,
    teamId: string,
    triggerSource: WorkTriggerSource,
  ): Promise<TeamPendingCapacityResult>;
}

export const todoNotificationServiceRef = createServiceRef<TodoNotificationService>({
  id: 'entry.todoNotificationService',
  scope: 'root',
});

/** Org-scoped real-time SSE event stream hub (SF-7 T004, D-4). */
export interface EntryEventStreamHub {
  publish(orgId: string, type: EntrySseEventType, payload: Readonly<Record<string, unknown>>): EntrySseEvent;
  subscribe(orgId: string, listener: (event: EntrySseEvent) => void, afterSeq?: number): () => void;
  lastSeq?(org: string): number;
  getSubscriberCount(orgId?: string): number;
}

export const entryEventStreamHubRef = createServiceRef<EntryEventStreamHub>({
  id: 'entry.eventStreamHub',
  scope: 'root',
});

export interface SearchProviderQuery {
  readonly orgId: string;
  readonly principalId: string;
  readonly query: string;
  readonly limit: number;
  readonly entityTypes?: readonly SearchEntityType[];
  readonly teamId?: string;
}

/** Cross-domain search provider contract registered via `searchProviderExtensionPoint` (SF-7 T005, D-5, R-entry-005). */
export interface SearchProvider {
  readonly id: string;
  readonly entityTypes: readonly SearchEntityType[];
  search(query: SearchProviderQuery): Promise<readonly SearchResultItem[]>;
}

export interface SearchProviderExtensionPoint {
  registerSearchProvider(provider: SearchProvider): void;
  listSearchProviders(): readonly SearchProvider[];
}

export const searchProviderExtensionPoint = createExtensionPoint<SearchProviderExtensionPoint>({
  id: 'entry.searchProviders',
});

/** Unified metadata search service with parallel providers, permission checks, content exclusion, and personal history (SF-7 T005, D-5). */
export interface UnifiedSearchService {
  registerProvider(provider: SearchProvider): void;
  indexDocument(input: SearchDocumentInput): Promise<SearchDocumentRecord>;
  removeDocument(orgId: string, entityType: SearchEntityType, entityId: string): Promise<void>;
  search(input: {
    readonly orgId: string;
    readonly principalId: string;
    readonly query: string;
    readonly entityTypes?: readonly SearchEntityType[];
    readonly teamId?: string;
    readonly limit?: number;
    readonly recordHistory?: boolean;
  }): Promise<UnifiedSearchResponse>;
  recordVisit(input: {
    readonly teamId?: string | null | undefined;
    readonly orgId: string;
    readonly memberId: string;
    readonly entityType: SearchEntityType;
    readonly entityId: string;
    readonly entityTitle: string;
  }): Promise<UserSearchHistoryItem>;
  getRecent(orgId: string, memberId: string, limit?: number, teamId?: string | null): Promise<RecentSearchSummary>;
}

export const unifiedSearchServiceRef = createServiceRef<UnifiedSearchService>({
  id: 'entry.unifiedSearchService',
  scope: 'root',
});

/** Versioned documentation and llms.txt/llms-full.txt retrieval service backing `entry.search_docs` (SF-8 T008, D-8, R-entry-007.S2). */
export interface DocsService {
  readonly version: string;
  listEntries(filter?: { readonly category?: DocCategory; readonly version?: string }): readonly DocEntry[];
  searchDocs(input: DocsSearchInput): DocsSearchResponse;
  generateLlmsArtifacts(): LlmsDocArtifacts;
}

export const docsServiceRef = createServiceRef<DocsService>({
  id: 'entry.docsService',
  scope: 'root',
});

/** Context-aware assistant (B7) and Feishu read-only Q&A service (SF-8 T009, D-9, R-entry-008). */
export interface ContextAssistantService {
  listConversations(input: {
    readonly orgId: string;
    readonly ownerMemberId: string;
  }): Promise<readonly AssistantConversationRecord[]>;
  getConversation(input: {
    readonly orgId: string;
    readonly ownerMemberId: string;
    readonly conversationId: string;
  }): Promise<{
    readonly conversation: AssistantConversationRecord;
    readonly messages: readonly AssistantMessageRecord[];
  }>;
  sendMessage(input: {
    readonly session?: { workId: string; mentions: string[]; replyToMessageId?: string; sharedTurnId?: string };
    readonly orgId: string;
    readonly actorId: string;
    readonly actorDisplay: string;
    readonly payload: SendAssistantMessageInput;
    readonly requestId: string;
  }): Promise<SendAssistantMessageResult>;
  confirmAction(input: {
    readonly interactiveMember?: boolean;
    readonly orgId: string;
    readonly actorId: string;
    readonly actorDisplay: string;
    readonly actionId: string;
    readonly payload: ConfirmAssistantActionInput;
    readonly requestId: string;
  }): Promise<ConfirmAssistantActionResult>;
  answerFeishuQuestion(input: {
    readonly orgId: string;
    readonly payload: FeishuQaRequestInput;
    readonly requestId: string;
  }): Promise<FeishuQaResponse>;
  purgeExpiredConversations(orgId: string, now?: Date): Promise<number>;
}

export const contextAssistantServiceRef = createServiceRef<ContextAssistantService>({
  id: 'entry.contextAssistantService',
  scope: 'root',
});
