// Cross-domain SearchProvider for connected repositories metadata (SF-7 T005, D-5, R-entry-005).
import type { ExternalIntegration } from '@fasrun/plugin-connect-common';
import type { SearchResultItem } from '@fasrun/plugin-entry-common';
import type { SearchProvider } from '@fasrun/plugin-entry-node';

export function createConnectRepoSearchProvider(deps: {
  readonly visibleRepos?: (
    query: Parameters<SearchProvider['search']>[0],
  ) => Promise<ReadonlyMap<string, string | null> | undefined>;
  readonly listIntegrations: (
    orgId: string,
  ) => Promise<readonly ExternalIntegration[]> | readonly ExternalIntegration[];
}): SearchProvider {
  return {
    id: 'connect.repositories',
    entityTypes: ['repo'],
    async search(query) {
      const q = query.query.trim().toLowerCase();
      if (!q) return [];
      const visible = await deps.visibleRepos?.(query);
      const integrations = await deps.listIntegrations(query.orgId);
      const results: SearchResultItem[] = [];
      for (const integration of integrations) {
        if (integration.disabledAt !== null) continue;
        for (const repoName of integration.scope) {
          if (visible && !visible.has(repoName)) continue;
          const lowerRepo = repoName.toLowerCase();
          const lowerName = integration.name.toLowerCase();
          const score =
            lowerRepo === q
              ? 1.0
              : lowerRepo.startsWith(q)
                ? 0.92
                : lowerRepo.includes(q) || lowerName.includes(q)
                  ? 0.8
                  : 0;
          if (score <= 0) continue;
          results.push({
            entityType: 'repo',
            entityId: `${integration.id}:${repoName}`,
            code: repoName,
            title: `${repoName} (${integration.name})`,
            status: integration.healthStatus,
            teamId: visible?.get(repoName) ?? null,
            requiredPermission: 'work.view',
            contentExcluded: false,
            score,
            providerId: 'connect.repositories',
          });
        }
      }
      return results.slice(0, query.limit);
    },
  };
}
