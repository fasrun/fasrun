// Cross-domain unified search contracts and raw-content exclusion guards (SF-7 T005, D-5, R-entry-005).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export const SEARCH_ENTITY_TYPES = [
  'work',
  'execution',
  'spec',
  'repo',
  'member',
  'page',
  'node',
  'connector',
  'template',
  'drift',
  'todo',
  'observation',
  'proposal',
  'review',
] as const;
export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export const SEARCH_HISTORY_KINDS = ['query', 'visit'] as const;
export type SearchHistoryKind = (typeof SEARCH_HISTORY_KINDS)[number];

/** Fields strictly forbidden from ever entering the search index or responses (R-entry-005). */
export const FORBIDDEN_SEARCH_CONTENT_FIELDS: ReadonlySet<string> = new Set([
  'ticketBody',
  'rawTicketBody',
  'issueBody',
  'sourceCode',
  'rawPrompt',
  'rawCompletion',
  'diffContent',
]);

export function assertMetadataOnlySearchPayload(input: unknown): void {
  if (!input || typeof input !== 'object') return;
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_SEARCH_CONTENT_FIELDS.has(key)) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Search index forbids storing raw untrusted content field "${key}"`,
        { field: key, problemCode: 'entry.search_raw_content_forbidden' },
      );
    }
  }
}

export interface SearchDocumentInput {
  readonly orgId: string;
  readonly entityType: SearchEntityType;
  readonly entityId: string;
  readonly code: string;
  readonly title: string;
  readonly status: string;
  readonly teamId?: string | null;
  readonly requiredPermission: string;
  readonly contentExcluded?: boolean;
  readonly actorId: string;
}

export interface SearchDocumentRecord {
  readonly id: string;
  readonly orgId: string;
  readonly entityType: SearchEntityType;
  readonly entityId: string;
  readonly code: string;
  readonly title: string;
  readonly status: string;
  readonly teamId: string | null;
  readonly requiredPermission: string;
  readonly contentExcluded: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly version: number;
}

export interface SearchResultItem {
  readonly workId?: string;
  readonly repo?: string;
  readonly capability?: string;
  readonly entityType: SearchEntityType;
  readonly entityId: string;
  readonly code: string;
  readonly title: string;
  readonly status: string;
  readonly teamId: string | null;
  readonly requiredPermission: string;
  readonly contentExcluded?: boolean;
  readonly score: number;
  readonly providerId: string;
}

export interface SearchResultGroup {
  readonly entityType: SearchEntityType;
  readonly items: readonly SearchResultItem[];
  readonly count: number;
}

export interface UnifiedSearchResponse {
  readonly query: string;
  readonly totalCount: number;
  readonly groups: readonly SearchResultGroup[];
}

export interface UserSearchHistoryItem {
  readonly id: string;
  readonly orgId: string;
  readonly memberId: string;
  readonly kind: SearchHistoryKind;
  readonly queryText: string | null;
  readonly entityType: SearchEntityType | null;
  readonly entityId: string | null;
  readonly entityTitle: string | null;
  readonly createdAt: string;
}

export interface RecentSearchSummary {
  readonly recentQueries: readonly UserSearchHistoryItem[];
  readonly recentVisits: readonly UserSearchHistoryItem[];
}
