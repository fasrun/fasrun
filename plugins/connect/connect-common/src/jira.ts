// Jira Cloud integration configuration, team status mapping, and field mapping contracts (SF-8 T005, D-5, R-connect-008).
import type { WorkItemState } from './work-items.js';

export const JIRA_UNIFIED_STATUSES = ['todo', 'in_progress', 'in_review', 'done'] as const;
export type JiraUnifiedStatus = (typeof JIRA_UNIFIED_STATUSES)[number];

export const DEFAULT_JIRA_STATUS_MAP: Readonly<Record<string, JiraUnifiedStatus>> = {
  'to do': 'todo',
  open: 'todo',
  backlog: 'todo',
  'in progress': 'in_progress',
  doing: 'in_progress',
  'in review': 'in_review',
  review: 'in_review',
  done: 'done',
  closed: 'done',
  resolved: 'done',
};

export interface JiraFieldMapping {
  readonly issueTypeField?: string;
  readonly priorityField?: string;
  readonly labelsField?: string;
  readonly assigneeField?: string;
}

/** Per-team (or project key) Jira status name -> unified status mapping table. */
export type JiraTeamStatusMap = Readonly<Record<string, Readonly<Record<string, JiraUnifiedStatus>>>>;

export interface JiraIntegrationConfig {
  readonly siteUrl: string;
  readonly accountEmail: string;
  readonly projectKey: string;
  readonly teamId?: string;
  readonly fieldMapping?: JiraFieldMapping;
  readonly teamStatusMap?: JiraTeamStatusMap;
}

/** Resolves a Jira status string into a unified status using team-specific overrides first, then defaults. */
export function resolveJiraUnifiedStatus(
  jiraStatus: string,
  options?: {
    readonly teamId?: string;
    readonly projectKey?: string;
    readonly teamStatusMap?: JiraTeamStatusMap;
  },
): JiraUnifiedStatus {
  const normalized = jiraStatus.trim().toLowerCase();
  const teamKeys = [options?.teamId, options?.projectKey, 'default'].filter(
    (k): k is string => typeof k === 'string' && k.length > 0,
  );
  for (const key of teamKeys) {
    const table = options?.teamStatusMap?.[key];
    if (!table) continue;
    for (const [rawStatus, unified] of Object.entries(table)) {
      if (rawStatus.trim().toLowerCase() === normalized) {
        return unified;
      }
    }
  }
  return DEFAULT_JIRA_STATUS_MAP[normalized] ?? 'todo';
}

/** Maps a unified Jira workflow status into the connect unified work_item state (`open` | `closed`). */
export function mapJiraUnifiedStatusToWorkItemState(unifiedStatus: JiraUnifiedStatus): WorkItemState {
  return unifiedStatus === 'done' ? 'closed' : 'open';
}

export interface JiraCommentWritebackRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly issueKey: string;
  readonly body: string;
  readonly idempotencyKey: string;
  readonly actorId: string;
}

export interface JiraTransitionWritebackRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly issueKey: string;
  readonly targetStatus: string;
  readonly idempotencyKey: string;
  readonly actorId: string;
}

export interface JiraReconcileRequest {
  readonly orgId: string;
  readonly integrationId: string;
  readonly projectKey: string;
  readonly sinceIso?: string;
}
