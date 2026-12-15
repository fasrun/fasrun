// Cross-domain SearchProvider for active spec requirements and scenario metadata (SF-7 T005, D-5, R-entry-005).
import type { SearchResultItem } from '@fasrun/plugin-entry-common';
import type { SearchProvider } from '@fasrun/plugin-entry-node';

export interface SearchableSpecMetadata {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly status: string;
  readonly teamId?: string | null;
  readonly requiredPermission?: string;
  readonly contentExcluded?: boolean;
}

export function createSpecSearchProvider(deps: {
  readonly listSpecs: (orgId: string) => Promise<readonly SearchableSpecMetadata[]> | readonly SearchableSpecMetadata[];
}): SearchProvider {
  return {
    id: 'spec.metadata',
    entityTypes: ['spec'],
    async search(query) {
      const q = query.query.trim().toLowerCase();
      if (!q) return [];
      const specs = await deps.listSpecs(query.orgId);
      const results: SearchResultItem[] = [];
      for (const spec of specs) {
        if (spec.contentExcluded) continue;
        if (query.teamId && spec.teamId !== query.teamId) continue;
        const codeLower = spec.code.toLowerCase();
        const titleLower = spec.title.toLowerCase();
        const score = codeLower === q ? 1.0 : codeLower.startsWith(q) ? 0.92 : titleLower.includes(q) ? 0.8 : 0;
        if (score <= 0) continue;
        results.push({
          entityType: 'spec',
          entityId: spec.id,
          code: spec.code,
          title: spec.title,
          status: spec.status,
          teamId: spec.teamId ?? null,
          requiredPermission: spec.requiredPermission ?? 'work.view',
          contentExcluded: false,
          score,
          providerId: 'spec.metadata',
        });
      }
      return results.slice(0, query.limit);
    },
  };
}
