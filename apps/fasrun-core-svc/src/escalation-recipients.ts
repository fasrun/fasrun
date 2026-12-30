import type { TodoItem } from '@fasrun/plugin-entry-common';

type Gate = Pick<TodoItem, 'workId' | 'kind'>;
type Member = { id: string; deactivatedAt: string | null; suspended?: boolean };
type Assignment = { memberId: string; roleCode: string; scopeType: string; scopeRefId: string | null };

export function escalationRecipients(
  roles: readonly Assignment[],
  members: () => Promise<readonly Member[]>,
  triggerFor: (workId: string) => Promise<string | undefined>,
) {
  let activeMembers: Promise<Set<string>> | undefined;
  async function eligible(todo: Gate, teamId?: string) {
    activeMembers ??= members().then(
      (rows) => new Set(rows.filter((m) => !m.deactivatedAt && !m.suspended).map((m) => m.id)),
    );
    const active = await activeMembers;
    const independent = ['merge_approval', 'spec_review', 'release_approval'].includes(todo.kind) && active.size !== 1;
    const trigger = independent ? await triggerFor(todo.workId) : undefined;
    if (independent && !trigger) return [];
    return [
      ...new Set(
        roles
          .filter(
            (a) =>
              active.has(a.memberId) &&
              a.memberId !== trigger &&
              (teamId === undefined
                ? a.scopeType === 'organization' && a.roleCode === 'org_admin'
                : a.scopeType === 'team' && a.scopeRefId === teamId && a.roleCode === 'team_lead'),
          )
          .map((a) => a.memberId),
      ),
    ];
  }
  return {
    resolveTeamLeadIds: (teamId: string, todo: Gate) => eligible(todo, teamId),
    resolveOrgAdminIds: (todo: Gate) => eligible(todo),
  };
}
