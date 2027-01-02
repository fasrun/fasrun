// @fasrun/plugin-entry-web: B1/B2/B7/B16/B17/B18 Personal Workbench Frontend Plugin (SF-7 T008, D-8, R-entry-006).
export {
  AssistantProvider,
  useAssistant,
  type AssistantAttachment,
  type AssistantCatalog,
  type AssistantHost,
  type AssistantClient,
  type AssistantState,
} from './assistant-session.js';
export {
  AssistantCore,
  AssistantTrustBar,
  AssistantMessageStream,
  AssistantComposer,
  AssistantActionCard,
  GatewayHelp,
  AttachmentBar,
  actionPath,
} from './assistant-core.js';
export {
  AssistantPlaceholderDrawer,
  ContextAssistantDrawer,
  type AssistantDrawerMessageItem,
  type AssistantPlaceholderDrawerProps,
  type ContextAssistantDrawerProps,
} from './AssistantDrawer.js';
export {
  CommandPaletteModal,
  SEARCH_TYPE_LABELS,
  SearchResultsPage,
  type CommandPaletteModalProps,
  type SearchResultsPageProps,
} from './CommandPaletteAndSearch.js';
export { useLocalGreeting } from './useLocalGreeting.js';
export { NotificationContent, useNotificationTabs, notificationDestination } from './NotificationTabs.js';
export { NotificationsPage, type NotificationsPageProps } from './NotificationsPage.js';
export { createEntryWebPlugin, type CreateEntryWebPluginOptions } from './plugin.js';
export { TodoInboxPage, type TodoInboxPageProps } from './TodoInboxPage.js';
export type {
  WorkbenchActions,
  WorkbenchNodeSummary,
  WorkbenchRepoSummary,
  WorkbenchSearchCorpusItem,
  WorkbenchStateSnapshot,
  WorkbenchWorkSummary,
} from './types.js';
export {
  OPTIONAL_WORKBENCH_CARDS,
  WorkbenchHomePage,
  type OptionalWorkbenchCardConfig,
  type WorkbenchHomePageProps,
} from './WorkbenchHomePage.js';
export {
  XINGHE_ABOUT_DATA,
  XINGHE_INITIAL_NOTIFICATIONS,
  XINGHE_INITIAL_RECENT_SEARCH,
  XINGHE_INITIAL_TODOS,
  XINGHE_ORG_BRANCH_ID,
  XINGHE_ORG_MAIN_ID,
  XINGHE_PORTAL_NODES,
  XINGHE_PORTAL_REPOS,
  XINGHE_PORTAL_SCOPES,
  XINGHE_PORTAL_WORKS,
  XINGHE_SEARCH_CORPUS,
  XINGHE_TEAM_BRANCH_AI_ID,
  XINGHE_TEAM_INFRA_ID,
  XINGHE_TEAM_PLATFORM_ID,
  XINGHE_TEAM_PRODUCT_ID,
  XINGHE_TEAM_SECURITY_ID,
} from './xinghe-workbench-data.js';

export { ownSecurityProposal, type GovernanceProposal, type DecideGovernanceProposal } from './GovernanceInbox.js';
export { DecisionEvidence, useInboxContext } from './DecisionEvidence.js';
export { SessionGate, type DecisionInput } from './SessionGate.js';
export { AssistantMessage } from './assistant-core.js';
