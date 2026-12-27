// Cross-domain parallel unified search service with permission checkpoint filtering and content exclusion (SF-7 T005, D-5, R-entry-005).
import {
  assertMetadataOnlySearchPayload,
  SEARCH_ENTITY_TYPES,
  type RecentSearchSummary,
  type SearchEntityType,
  type SearchResultGroup,
  type SearchResultItem,
  type UnifiedSearchResponse,
} from '@fasrun/plugin-entry-common';
import type { SearchProvider, SearchProviderExtensionPoint, UnifiedSearchService } from '@fasrun/plugin-entry-node';
import type { EntrySearchRepository } from '../infrastructure/search-repository.js';

export type SearchAuthzCheckFn = (input: {
  readonly orgId: string;
  readonly principalId: string;
  readonly permission: string;
  readonly scopeTeam?: string;
  readonly repo?: string;
  readonly teamId?: string | null;
  readonly entityType: SearchEntityType;
  readonly entityId: string;
}) => Promise<boolean> | boolean;

export function createSearchProviderRegistry(): SearchProviderExtensionPoint {
  const providers = new Map<string, SearchProvider>();
  return {
    registerSearchProvider(provider: SearchProvider) {
      providers.set(provider.id, provider);
    },
    listSearchProviders() {
      return [...providers.values()];
    },
  };
}

export interface CreateUnifiedSearchServiceOptions {
  readonly repository: EntrySearchRepository;
  readonly visibleTeams?: (orgId: string, principalId: string) => Promise<readonly string[] | undefined>;
  readonly authzCheck: SearchAuthzCheckFn;
  readonly providers?: readonly SearchProvider[];
}

export function createUnifiedSearchService(options: CreateUnifiedSearchServiceOptions): UnifiedSearchService {
  const providers = new Map<string, SearchProvider>();

  // Built-in PostgreSQL pg_trgm metadata index provider covering all persisted entity metadata.
  const pgTrgmProvider: SearchProvider = {
    id: 'entry.pg_trgm',
    entityTypes: SEARCH_ENTITY_TYPES,
    search(query) {
      return options.repository.searchDocuments({
        orgId: query.orgId,
        query: query.query,
        ...(query.entityTypes ? { entityTypes: query.entityTypes } : {}),
        ...(query.teamId ? { teamId: query.teamId } : {}),
        limit: query.limit,
      });
    },
  };
  providers.set(pgTrgmProvider.id, pgTrgmProvider);

  for (const provider of options.providers ?? []) {
    providers.set(provider.id, provider);
  }

  return {
    registerProvider(provider: SearchProvider) {
      providers.set(provider.id, provider);
    },

    indexDocument(input) {
      assertMetadataOnlySearchPayload(input);
      return options.repository.upsertDocument(input);
    },

    removeDocument(orgId, entityType, entityId) {
      return options.repository.deleteDocument(orgId, entityType, entityId);
    },

    async search(input): Promise<UnifiedSearchResponse> {
      const q = input.query.trim();
      const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
      if (!q) {
        return { query: '', totalCount: 0, groups: [] };
      }

      const teams = await options.visibleTeams?.(input.orgId, input.principalId);
      const requestedTypeSet = input.entityTypes && input.entityTypes.length > 0 ? new Set(input.entityTypes) : null;
      const activeProviders = [...providers.values()].filter((p) => {
        if (!requestedTypeSet) return true;
        return p.entityTypes.some((t) => requestedTypeSet.has(t));
      });

      // Execute all matching domain providers in parallel (R-entry-005.S1).
      const providerResults = await Promise.all(
        activeProviders.map((provider) =>
          provider.search({
            orgId: input.orgId,
            principalId: input.principalId,
            query: q,
            limit,
            ...(input.entityTypes ? { entityTypes: input.entityTypes } : {}),
            ...(input.teamId ? { teamId: input.teamId } : {}),
          }),
        ),
      );

      // Deduplicate by (entityType, entityId), keeping highest relevance score.
      const deduped = new Map<string, SearchResultItem>();
      for (const batch of providerResults) {
        for (const item of batch) {
          assertMetadataOnlySearchPayload(item);
          // Strict content-exclusion gate before authz check (R-entry-005.S2).
          if (
            item.teamId &&
            ((input.teamId && input.teamId !== item.teamId) || (teams && !teams.includes(item.teamId)))
          )
            continue;
          if (item.contentExcluded === true) continue;
          if (requestedTypeSet && !requestedTypeSet.has(item.entityType)) continue;
          const key = `${item.entityType}:${item.entityId}`;
          const prev = deduped.get(key);
          if (!prev || item.score > prev.score) {
            deduped.set(key, item);
          }
        }
      }

      // Enforce per-item permission checkpoint for every candidate result (R-entry-005.S2).
      const authorizedItems: SearchResultItem[] = [];
      await Promise.all(
        [...deduped.values()].map(async (item) => {
          const allowed = await options.authzCheck({
            orgId: input.orgId,
            principalId: input.principalId,
            permission: item.requiredPermission,
            ...(item.repo ? { repo: item.repo } : {}),
            ...(input.teamId ? { scopeTeam: input.teamId } : {}),
            teamId: item.teamId,
            entityType: item.entityType,
            entityId: item.entityId,
          });
          if (allowed) {
            authorizedItems.push({
              ...(item.workId ? { workId: item.workId } : {}),
              ...(item.repo ? { repo: item.repo } : {}),
              ...(item.capability ? { capability: item.capability } : {}),
              entityType: item.entityType,
              entityId: item.entityId,
              code: item.code,
              title: item.title,
              status: item.status,
              teamId: item.teamId,
              requiredPermission: item.requiredPermission,
              score: item.score,
              providerId: item.providerId,
            });
          }
        }),
      );

      // Group deterministically by entityType.
      const byType = new Map<SearchEntityType, SearchResultItem[]>();
      for (const item of authorizedItems) {
        const list = byType.get(item.entityType) ?? [];
        list.push(item);
        byType.set(item.entityType, list);
      }

      const groups: SearchResultGroup[] = [];
      let totalCount = 0;
      for (const entityType of SEARCH_ENTITY_TYPES) {
        const items = byType.get(entityType);
        if (!items || items.length === 0) continue;
        items.sort((a, b) => (b.score === a.score ? a.code.localeCompare(b.code) : b.score - a.score));
        const sliced = items.slice(0, limit);
        totalCount += sliced.length;
        groups.push({ entityType, items: sliced, count: sliced.length });
      }

      if (input.recordHistory !== false) {
        await options.repository.recordHistory({
          orgId: input.orgId,
          memberId: input.principalId,
          kind: 'query',
          teamId: input.teamId,
          queryText: q,
        });
      }

      return { query: q, totalCount, groups };
    },

    recordVisit(input) {
      return options.repository.recordHistory({
        orgId: input.orgId,
        memberId: input.memberId,
        kind: 'visit',
        teamId: input.teamId,
        entityType: input.entityType,
        entityId: input.entityId,
        entityTitle: input.entityTitle,
      });
    },

    async getRecent(orgId, memberId, limit = 20, teamId): Promise<RecentSearchSummary> {
      const history = await options.repository.listHistory(orgId, memberId, limit * 2, teamId);
      const recentQueries = history.filter((item) => item.kind === 'query').slice(0, limit);
      const recentVisits = history.filter((item) => item.kind === 'visit').slice(0, limit);
      return { recentQueries, recentVisits };
    },
  };
}
