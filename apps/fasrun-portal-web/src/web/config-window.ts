import { BUILT_IN_PERMISSION_MATRIX, type BuiltInRoleCode } from '@fasrun/plugin-identity-common';
import { XINGHE_PORTAL_SCOPES } from '@fasrun/plugin-entry-web';
import type { PortalAuthSession } from '../auth.js';
import { leadTeams, managesOrg, managesPlatform, organizationManagers, surfaceFor } from '../config-scope.js';
export const teamPages = [
  'members',
  'dispatch',
  'traces',
  'nodes',
  'proactive',
  'merge-rules',
  'budgets',
  'usage-insights',
];
export function orgStart(roles: readonly BuiltInRoleCode[]) {
  if (roles.includes('org_admin')) return '/admin/members';
  if (roles.includes('operator')) return '/admin/dispatch';
  if (roles.includes('security_admin')) return '/admin/security-policies';
  if (roles.includes('env_template_admin')) return '/admin/env-templates';
  return '/admin/budgets';
}
export function configWindow(
  session: PortalAuthSession | undefined,
  path: string,
  orgId?: string,
  teamId?: string | null,
  demo: BuiltInRoleCode = 'team_lead',
) {
  const scopes = session?.scopes ?? XINGHE_PORTAL_SCOPES;
  const orgs = session
    ? scopes.adminScopes.filter(managesOrg)
    : organizationManagers.includes(demo)
      ? scopes.workbenchScopes
      : [];
  const id = orgId ?? session?.orgId ?? scopes.currentOrgId;
  const org = scopes.adminScopes.find((o) => o.orgId === id);
  const platform = session ? scopes.adminScopes.find(managesPlatform) : undefined;
  const hasPlatform = session ? !!platform : ['platform_admin', 'platform_auditor', 'operator'].includes(demo);
  const teams = session ? leadTeams(org) : demo === 'team_lead' ? leadTeams(org) : [];
  const currentOrg = orgs.find((o) => o.orgId === id);
  const orgAllowed = !!currentOrg;
  const purePlatform = !!platform && !scopes.workbenchScopes.some((o) => o.orgId !== platform.orgId);
  let route = path;
  if (path === '/' && purePlatform) route = '/admin/platform/orgs';
  if (surfaceFor(route) === 'org-admin' && !orgAllowed && teams.length) {
    const page = route.slice(7);
    route = '/admin/team/' + (teamPages.includes(page) ? page : 'members');
  }
  const surface: ReturnType<typeof surfaceFor> = surfaceFor(route);
  const team =
    surface === 'team-admin'
      ? teamId && path.startsWith('/admin/team/')
        ? teams.find((t) => t.teamId === teamId)
        : teams[0]
      : undefined;
  const valid =
    surface === 'workbench' ||
    (surface === 'platform-admin' ? hasPlatform : surface === 'team-admin' ? !!team : orgAllowed);
  const selected = surface === 'platform-admin' ? platform : org;
  let view = session;
  if (session && selected && valid && surface !== 'workbench') {
    const roles = team?.roles ?? selected.orgRoles;
    const same = session.orgId === selected.orgId && session.teamId === (team?.teamId ?? null);
    view = {
      ...session,
      orgId: selected.orgId,
      orgName: selected.name,
      user: { ...session.user, memberId: selected.memberId },
      teamId: team?.teamId ?? null,
      teamName: team?.name ?? null,
      roles,
      permissions: same
        ? session.permissions
        : BUILT_IN_PERMISSION_MATRIX.filter(
            (r) => r.grantedRoles.some((role) => roles.includes(role)) && !r.additionalCheck,
          ).map((r) => r.permission),
      scopes: { ...scopes, currentTeamId: team?.teamId ?? null, currentOrgId: selected.orgId },
    };
  }
  const managed = currentOrg ?? orgs[0];
  const leadOrg = teams.length ? org : session ? scopes.adminScopes.find((o) => leadTeams(o).length) : undefined;
  const target = teams.find((t) => t.teamId === (session?.teamId ?? teamId)) ?? leadTeams(leadOrg)[0];
  const entries = [
    ...(hasPlatform
      ? [{ kind: 'platform' as const, group: '平台管理员', title: '平台管理配置', href: '/admin/platform/orgs' }]
      : []),
    ...(managed
      ? [
          {
            kind: 'organization' as const,
            group: '组织管理员',
            title: '组织管理配置',
            href:
              orgStart(session ? managed.orgRoles : [demo]) +
              (managed.orgId === id ? '' : '?org=' + encodeURIComponent(managed.orgId)),
          },
        ]
      : []),
    ...(target
      ? [
          {
            kind: 'team' as const,
            group: '团队管理员',
            title: '团队配置',
            href:
              '/admin/team/members?team=' +
              encodeURIComponent(target.teamId) +
              (leadOrg && leadOrg.orgId !== id ? '&org=' + encodeURIComponent(leadOrg.orgId) : ''),
          },
        ]
      : []),
  ];
  return { surface, valid, session: view, route, orgs, teams, team, entries, orgId: selected?.orgId ?? id } as const;
}
export type ConfigWindow = ReturnType<typeof configWindow>;
