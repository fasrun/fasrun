// Shared UI view models for @fasrun/plugin-entry-web (SF-7 T008, D-8, R-entry-006).
import type {
  NotificationItem,
  RecentSearchSummary,
  SearchEntityType,
  SearchResultItem,
  TodoItem,
} from '@fasrun/plugin-entry-common';
import type { WorkStatusCode } from '@fasrun/ui';

export interface WorkbenchWorkSummary {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly key: string;
  readonly title: string;
  readonly repository: string;
  readonly triggerMemberName: string;
  readonly status: WorkStatusCode;
  readonly autonomyLevel: 'L1' | 'L2' | 'L3';
  readonly lastExecutionFailed?: boolean;
  readonly activeDurationMs?: number;
}

export interface WorkbenchNodeSummary {
  readonly id: string;
  readonly orgId: string;
  readonly teamIds: readonly string[];
  readonly hostname: string;
  readonly ownerName: string;
  readonly status: 'online' | 'busy' | 'offline';
  readonly callMode: 'personal_subscription' | 'team_api';
  readonly version: string;
}

export interface WorkbenchRepoSummary {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly integrationName: string;
  readonly healthStatus: 'healthy' | 'degraded';
  readonly activeWorksCount: number;
}

export interface WorkbenchSearchCorpusItem extends SearchResultItem {
  readonly orgId: string;
  readonly path?: string;
}

export interface WorkbenchStateSnapshot {
  readonly orgId: string;
  readonly orgName: string;
  readonly teamId: string | null;
  readonly teamName: string;
  readonly works: readonly WorkbenchWorkSummary[];
  readonly todos: readonly TodoItem[];
  readonly notifications: readonly NotificationItem[];
  readonly navigateOnNotificationClick?: boolean;
  readonly nodes: readonly WorkbenchNodeSummary[];
  readonly repos: readonly WorkbenchRepoSummary[];
  readonly searchRemote?: (q: string, signal: AbortSignal) => Promise<readonly WorkbenchSearchCorpusItem[]>;
  readonly loadRecent?: (
    signal: AbortSignal,
  ) => Promise<RecentSearchSummary & { targets?: readonly WorkbenchSearchCorpusItem[] }>;
  readonly searchCorpus: readonly WorkbenchSearchCorpusItem[];
  readonly recentSearch: RecentSearchSummary;
}

export interface WorkbenchActions {
  readonly resolveTodo: (input: {
    readonly todoId: string;
    readonly selectedOptionId?: string;
    readonly formData?: Record<string, string | number | boolean>;
    readonly freeTextAnswer?: string;
    readonly adoptedRecommendation: boolean;
    readonly decision?: 'route_back' | 'add_context_rerun' | 'adopt_recommendation';
    readonly additionalContext?: string;
    readonly targetNodeId?: string;
    readonly confirmedRisk?: boolean;
  }) => void;
  readonly markNotificationRead: (notificationId: string) => void;
  readonly markAllNotificationsRead: () => void;
  readonly toggleNotificationSaved: (notificationId: string) => void;
  readonly recordSearchQuery: (queryText: string) => void;
  readonly recordEntityVisit: (entityType: SearchEntityType, entityId: string, title: string) => void;
}
