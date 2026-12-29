// Cross-domain SearchProvider for active organization members metadata (SF-7 T005, D-5, R-entry-005).
import type { SearchResultItem } from '@fasrun/plugin-entry-common';
import type { SearchProvider } from '@fasrun/plugin-entry-node';
import type { Member } from '@fasrun/plugin-identity-common';

export function visibleMemberEmail(member: Pick<Member, 'id' | 'email'>, actor: string, mask: boolean) {
  return mask && member.id !== actor ? member.email.replace(/^[^@]+/, '***') : member.email;
}
export function createIdentityMemberSearchProvider(deps: {
  readonly maskEmails?: (orgId: string, actor: string) => Promise<boolean>;
  readonly listMembers: (orgId: string) => Promise<readonly Member[]> | readonly Member[];
}): SearchProvider {
  return {
    id: 'identity.members',
    entityTypes: ['member'],
    async search(query) {
      const q = query.query.trim().toLowerCase();
      if (!q) return [];
      const [members, mask] = await Promise.all([
        deps.listMembers(query.orgId),
        deps.maskEmails?.(query.orgId, query.principalId) ?? false,
      ]);
      const results: SearchResultItem[] = [];
      for (const member of members) {
        if (member.deactivatedAt !== null) continue;
        const lowerName = member.name.toLowerCase();
        const email = visibleMemberEmail(member, query.principalId, mask);
        const lowerEmail = email.toLowerCase();
        const score =
          lowerName === q || lowerEmail === q
            ? 1.0
            : lowerName.startsWith(q) || lowerEmail.startsWith(q)
              ? 0.9
              : lowerName.includes(q) || lowerEmail.includes(q)
                ? 0.8
                : 0;
        if (score <= 0) continue;
        results.push({
          entityType: 'member',
          entityId: member.id,
          code: email,
          title: member.name,
          status: 'active',
          teamId: null,
          requiredPermission: 'work.view',
          contentExcluded: false,
          score,
          providerId: 'identity.members',
        });
      }
      return results.slice(0, query.limit);
    },
  };
}
