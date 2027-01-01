import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type { BuiltInRoleCode, ScopeOrganizationEntry } from '@fasrun/plugin-identity-common';
import type { PortalAuthSession } from './auth.js';

export const organizationManagers: readonly BuiltInRoleCode[] = [
  'org_admin',
  'budget_admin',
  'security_admin',
  'org_auditor',
  'env_template_admin',
  'operator',
];
export const managesOrg = (o: ScopeOrganizationEntry) =>
  o.orgId !== PLATFORM_ORG_ID && o.orgRoles.some((r) => organizationManagers.includes(r));
export const leadTeams = (o?: ScopeOrganizationEntry) => o?.teams.filter((t) => t.roles.includes('team_lead')) ?? [];
export const managedTeams = (org?: ScopeOrganizationEntry) =>
  org?.orgRoles.some((role) =>
    ['org_admin', 'operator', 'budget_admin', 'org_auditor', 'security_admin'].includes(role),
  )
    ? org.teams
    : leadTeams(org);
export const managesPlatform = (o: ScopeOrganizationEntry) =>
  o.orgId === PLATFORM_ORG_ID &&
  o.orgRoles.some((r) => r === 'platform_admin' || r === 'platform_auditor' || r === 'operator');
export function surfaceFor(path: string) {
  if (path.startsWith('/admin/platform/')) return 'platform-admin';
  if (path.startsWith('/admin/team/')) return 'team-admin';
  return path.startsWith('/admin/') ? 'org-admin' : 'workbench';
}
export type Surface = ReturnType<typeof surfaceFor>;

// Only use the authenticated session's management grants. An expected scope is a
// selector and stale-window guard, never an authority to impersonate another tenant.
export function proxyScope(view: PortalAuthSession, headers: Record<string, string | string[] | undefined>) {
  const surface = headers['x-fasrun-surface'] ?? 'workbench';
  if (surface === 'workbench') {
    const selector = headers['x-fasrun-workbench-team'];
    if (selector === undefined) return { orgId: view.orgId, teamId: view.teamId };
    const org = view.scopes.workbenchScopes.find((o) => o.orgId === view.orgId && o.memberId === view.user.memberId);
    if (!org || typeof selector !== 'string') return null;
    const wide = org.orgRoles.some((role) => ['org_admin', 'operator', 'budget_admin'].includes(role));
    if (selector === 'all')
      return view.teamId === null || org.allTeamsOption || wide ? { orgId: view.orgId, teamId: null } : null;
    const allowed =
      org.teams.some((t) => t.teamId === selector) ||
      (wide &&
        view.scopes.adminScopes.some((o) => o.orgId === view.orgId && o.teams.some((t) => t.teamId === selector)));
    return allowed ? { orgId: view.orgId, teamId: selector } : null;
  }
  const scopes = view.scopes.adminScopes;
  if (surface === 'platform-admin')
    return scopes.some(managesPlatform) ? { orgId: PLATFORM_ORG_ID, teamId: null } : null;
  const orgId = headers['x-fasrun-expected-org-id'] ?? view.orgId;
  const org = scopes.find((o) => o.orgId === orgId);
  if (!org || org.orgId === PLATFORM_ORG_ID) return null;
  if (surface === 'org-admin' && managesOrg(org)) return { orgId: org.orgId, teamId: null };
  const teamId = headers['x-fasrun-admin-team-id'];
  if (surface === 'team-admin' && typeof teamId === 'string' && managedTeams(org).some((t) => t.teamId === teamId))
    return { orgId: org.orgId, teamId };
  return null;
}

/** One representative per role set for navigation only. Writes are always scoped to the actual team. */
export function permissionTeams(org?: ScopeOrganizationEntry) {
  if (
    !org ||
    !(org.allTeamsOption || org.orgRoles.some((role) => ['org_admin', 'operator', 'budget_admin'].includes(role)))
  )
    return [];
  const seen = new Set<string>();
  return org.teams.filter((team) => {
    const key = JSON.stringify([...new Set(team.roles ?? [])].sort());
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// EventSource cannot send custom headers. Treat URL values as selectors only,
// subject to the same management grant checks as ordinary configuration requests.
export function workflowStreamHeaders(url: URL) {
  if (!/^\/api\/workflow\/v1\/runs\/wfr_[0-9A-HJKMNP-TV-Z]{26}\/events$/.test(url.pathname)) return;
  const org = url.searchParams.get('_expectedOrg'),
    team = url.searchParams.get('_expectedTeam');
  if (!org || team === null) return;
  return {
    'x-fasrun-surface': team ? 'team-admin' : 'org-admin',
    'x-fasrun-expected-org-id': org,
    'x-fasrun-admin-team-id': team,
  };
}
