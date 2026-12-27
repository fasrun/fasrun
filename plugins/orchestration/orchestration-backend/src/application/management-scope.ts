import type { FastifyRequest } from 'fastify';

export interface ManagementScope {
  teamScope?: (request: FastifyRequest) => string | null | undefined;
  visibleTeams?: (request: FastifyRequest) => Promise<readonly string[] | undefined>;
  canManage?: (
    request: FastifyRequest,
    permission: 'automation.manage' | 'merge.auto_rule',
    teamId: string | null,
  ) => Promise<boolean>;
  matchesWorkTeam?: (orgId: string, workId: string, teamId: string) => Promise<boolean>;
}

export async function managementScope(request: FastifyRequest, options: ManagementScope) {
  const selected = options.teamScope?.(request);
  const teams = await options.visibleTeams?.(request);
  const requested = (request.query as { teamId?: string }).teamId;
  const visible = (id: string) => (!selected || selected === id) && (!teams || teams.includes(id));
  const target = selected || requested;
  return {
    forbidden: !!requested && !visible(requested),
    teamId: target,
    includes: (row: { teamId: string }) => visible(row.teamId) && (!target || target === row.teamId),
    policy: (row: { scopeType: string; scopeRefId: string }) =>
      row.scopeType === 'organization'
        ? row.scopeRefId === request.fasrunPrincipal!.orgId
        : visible(row.scopeRefId) && (!target || target === row.scopeRefId),
    async write(permission: 'automation.manage' | 'merge.auto_rule', teamId: string | null) {
      if (teamId !== null && !visible(teamId)) return false;
      return options.canManage ? options.canManage(request, permission, teamId) : teamId !== null || !selected;
    },
  };
}
