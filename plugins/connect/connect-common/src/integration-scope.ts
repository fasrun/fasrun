// Callers supply canonical repository keys (GitHub lower-case or host-qualified Git paths).
export function matchesIntegrationScope(scope: readonly string[], repo: string): boolean {
  if (!repo || repo.includes('*') || repo.split('/').some((part) => !part || part === '.' || part === '..'))
    return false;
  return scope.some((entry) => entry === repo || (entry.endsWith('/*') && repo.startsWith(entry.slice(0, -1))));
}

export function selectIntegration<
  T extends { id: string; scope: readonly string[]; disabledAt?: string | null; healthStatus?: string },
>(items: readonly T[], repo: string, integrationId?: string): T | undefined {
  let selected: T | undefined;
  let priority = -1;
  for (const item of items) {
    if (
      item.disabledAt ||
      item.healthStatus === 'disabled' ||
      (integrationId !== undefined && item.id !== integrationId) ||
      !matchesIntegrationScope(item.scope, repo)
    )
      continue;
    const rank = item.scope.includes(repo)
      ? item.scope.length === 1
        ? Number.MAX_SAFE_INTEGER
        : Number.MAX_SAFE_INTEGER - 1
      : Math.max(...item.scope.filter((entry) => matchesIntegrationScope([entry], repo)).map((entry) => entry.length));
    if (rank > priority) {
      selected = item;
      priority = rank;
    }
  }
  return selected;
}
