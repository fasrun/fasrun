// Cross-domain SearchProvider for orchestration works and executions metadata (SF-7 T005, D-5, R-entry-005).
// Strictly returns metadata only (never ticket body or source code) and propagates contentExcluded flags.
import type { SearchResultItem } from '@fasrun/plugin-entry-common';
import type { SearchProvider } from '@fasrun/plugin-entry-node';

export interface SearchableWorkMetadata {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly status: string;
  readonly teamId?: string | null;
  readonly requiredPermission?: string;
  readonly contentExcluded?: boolean;
}

export interface SearchableExecutionMetadata {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly status: string;
  readonly teamId?: string | null;
  readonly requiredPermission?: string;
  readonly contentExcluded?: boolean;
}

function matchScore(code: string, title: string, q: string): number {
  const lowerQ = q.toLowerCase();
  const lowerCode = code.toLowerCase();
  const lowerTitle = title.toLowerCase();
  if (lowerCode === lowerQ) return 1.0;
  if (lowerCode.startsWith(lowerQ)) return 0.92;
  if (lowerTitle.includes(lowerQ)) return 0.8;
  return 0;
}

export function createOrchestrationSearchProvider(deps: {
  readonly listWorks: (orgId: string) => Promise<readonly SearchableWorkMetadata[]> | readonly SearchableWorkMetadata[];
  readonly listExecutions?: (
    orgId: string,
  ) => Promise<readonly SearchableExecutionMetadata[]> | readonly SearchableExecutionMetadata[];
}): SearchProvider {
  return {
    id: 'orchestration.metadata',
    entityTypes: ['work', 'execution'],
    async search(query) {
      const q = query.query.trim();
      if (!q) return [];
      const results: SearchResultItem[] = [];
      const wantWork = !query.entityTypes || query.entityTypes.includes('work');
      const wantExec = !query.entityTypes || query.entityTypes.includes('execution');

      if (wantWork) {
        const works = await deps.listWorks(query.orgId);
        for (const work of works) {
          if (work.contentExcluded) continue;
          if (query.teamId && work.teamId !== query.teamId) continue;
          const score = matchScore(work.code, work.title, q);
          if (score <= 0) continue;
          results.push({
            entityType: 'work',
            entityId: work.id,
            code: work.code,
            title: work.title,
            status: work.status,
            teamId: work.teamId ?? null,
            requiredPermission: work.requiredPermission ?? 'work.view',
            contentExcluded: false,
            score,
            providerId: 'orchestration.metadata',
          });
        }
      }

      if (wantExec && deps.listExecutions) {
        const executions = await deps.listExecutions(query.orgId);
        for (const exec of executions) {
          if (exec.contentExcluded) continue;
          if (query.teamId && exec.teamId !== query.teamId) continue;
          const score = matchScore(exec.code, exec.title, q);
          if (score <= 0) continue;
          results.push({
            entityType: 'execution',
            entityId: exec.id,
            code: exec.code,
            title: exec.title,
            status: exec.status,
            teamId: exec.teamId ?? null,
            requiredPermission: exec.requiredPermission ?? 'work.view',
            contentExcluded: false,
            score,
            providerId: 'orchestration.metadata',
          });
        }
      }

      return results.slice(0, query.limit);
    },
  };
}
