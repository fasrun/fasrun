import { currentUserName } from './member-display.js';
import { BUILT_IN_PERMISSION_MATRIX, type BuiltInRoleCode } from '@fasrun/plugin-identity-common';
import { XINGHE_PORTAL_SCOPES } from '@fasrun/plugin-entry-web';
import type { PortalAuthSession } from '../auth.js';
import {
  leadTeams,
  managedTeams,
  managesOrg,
  managesPlatform,
  organizationManagers,
  surfaceFor,
} from '../config-scope.js';

// Retain a loaded configuration page across metadata updates, never across changes in access.
export function sameAdminAccess(previous: PortalAuthSession, current: PortalAuthSession) {
  if (previous === current) return true;
  if (
    previous.provider !== current.provider ||
    previous.user.sub !== current.user.sub ||
    previous.user.memberId !== current.user.memberId ||
    previous.orgId !== current.orgId ||
    previous.teamId !== current.teamId ||
    previous.apiBacked !== current.apiBacked ||
    previous.controlPlane !== current.controlPlane
  )
    return false;
  const grants = (session: PortalAuthSession) => {
    const org = session.scopes.adminScopes.find((o) => o.orgId === session.orgId);
    return JSON.stringify([
      session.roles,
      session.permissions,
      org?.memberId,
      org?.orgRoles,
      org?.allTeamsOption,
      org?.teams.filter((t) => !session.teamId || t.teamId === session.teamId).map((t) => [t.teamId, t.roles]),
    ]);
  };
  return grants(previous) === grants(current);
}

const teamOnly = ['execution-policy', 'proactive', 'merge-rules'];
export const teamPages = [
  'variables',
  'notifications',
  'ai-employees',
  'workflows',
  'audit',
  'info',
  'plugins',
  'permissions',
  'members',
  'user-groups',
  'security-policies',
  ...teamOnly,
  'budgets',
];
export const orgPages = [
  'variables',
  'notifications',
  'ai-employees',
  'workflows',
  'config-migration',
  'execution-governance',
  'organization',
  'roles',
  'timezone',
  'teams',
  'credentials',
  'members',
  'proactive-governance',
  'security-policies',
  'env-templates',
  'integrations',
  'open-access',
  'plugins',
  'accounts',
  'member-security',
  'watermark',
  'mail',
  'sms',
  'budgets',
  'audit',
];
export function orgStart(roles: readonly BuiltInRoleCode[]) {
  if (roles.includes('org_admin')) return '/admin/organization';
  if (roles.includes('security_admin')) return '/admin/security-policies';
  if (roles.includes('env_template_admin')) return '/admin/env-templates';
  if (roles.includes('budget_admin')) return '/admin/budgets';
  if (roles.includes('org_auditor') && !roles.includes('operator')) return '/admin/audit';
  if (roles.includes('operator')) return '/admin/execution-governance';
  return '/admin/members';
}
function teamStart(roles: readonly BuiltInRoleCode[]) {
  if (
    !roles.includes('org_admin') &&
    !roles.includes('team_lead') &&
    (roles.includes('org_auditor') || roles.includes('security_admin'))
  )
    return '/admin/team/audit';
  if (
    roles.includes('org_admin') ||
    roles.includes('team_lead') ||
    (!roles.includes('operator') && !roles.includes('budget_admin'))
  )
    return '/admin/team/info';
  return roles.includes('operator') ? '/admin/team/execution-policy' : '/admin/team/budgets';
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
  const platformRoles = platform?.orgRoles ?? (session ? [] : [demo]);
  const hasPlatform =
    platformRoles.includes('platform_admin') ||
    platformRoles.includes('operator') ||
    platformRoles.includes('platform_auditor');
  const platformStart = platformRoles.includes('platform_admin')
    ? '/admin/platform/orgs'
    : platformRoles.includes('platform_auditor')
      ? '/admin/platform/audit'
      : '/admin/platform/backups';
  const teams = session
    ? managedTeams(org)
    : demo === 'team_lead'
      ? leadTeams(org)
      : ['org_admin', 'budget_admin', 'operator'].includes(demo)
        ? (orgs.find((o) => o.orgId === id)?.teams ?? [])
        : [];
  const currentOrg = orgs.find((o) => o.orgId === id);
  const purePlatform = !!platform && !scopes.workbenchScopes.some((o) => o.orgId !== platform.orgId);
  let route = path;
  if (route === '/admin/organization' && currentOrg) {
    const grants = session ? currentOrg.orgRoles : [demo];
    if (!grants.includes('org_admin')) route = orgStart(grants);
  }
  if (purePlatform && path === '/') route = platformStart;
  if (surfaceFor(route) === 'org-admin') {
    const page = route.slice(7);
    if (teamOnly.includes(page) || (!currentOrg && teams.length))
      route = '/admin/team/' + (teamPages.includes(page) ? page : 'members');
  }
  const surface = surfaceFor(route);
  const desired = teamId ?? (id === session?.orgId ? session.teamId : undefined);
  const team = surface === 'team-admin' ? teams.find((t) => t.teamId === desired) : undefined;
  const chooseTeam =
    surface === 'team-admin' &&
    (!!session ||
      route === '/admin/team/permissions' ||
      route === '/admin/team/info' ||
      path === '/admin/team/members' ||
      path === '/admin/team/proactive') &&
    !team &&
    teams.length > 0;
  const valid =
    surface === 'workbench' ||
    (route === '/admin/proactive-governance'
      ? !!currentOrg && (session ? currentOrg.orgRoles.includes('org_admin') : demo === 'org_admin')
      : surface === 'platform-admin'
        ? hasPlatform
        : surface === 'team-admin'
          ? teams.length > 0
          : !!currentOrg);
  const selected = surface === 'platform-admin' ? platform : org;
  const roles = session ? [...new Set([...(selected?.orgRoles ?? []), ...(team?.roles ?? [])])] : [demo];
  if (
    surface === 'team-admin' &&
    (route === '/admin/team/info' || route === '/admin/team/permissions') &&
    team &&
    !roles.includes('team_lead') &&
    !roles.includes('org_admin')
  )
    route = teamStart(roles);
  const operatorDirectory =
    surface === 'org-admin' && route === '/admin/members' && roles.includes('operator') && !roles.includes('org_admin');
  let view = session;
  if (session && selected && valid && surface !== 'workbench') {
    view = {
      ...session,
      orgId: selected.orgId,
      orgName: selected.name,
      user: { ...session.user, memberId: selected.memberId, name: currentUserName(session.user, selected.memberName) },
      teamId: team?.teamId ?? null,
      teamName: team?.name ?? null,
      roles,
      permissions: BUILT_IN_PERMISSION_MATRIX.filter(
        (r) => r.grantedRoles.some((role) => roles.includes(role)) && !r.additionalCheck,
      ).map((r) => r.permission),
      scopes: { ...scopes, currentTeamId: team?.teamId ?? null, currentOrgId: selected.orgId },
    };
  }
  const managed = currentOrg ?? orgs[0];
  const leadOrg = teams.length ? org : session ? scopes.adminScopes.find((o) => managedTeams(o).length) : undefined;
  const target = teams.find((t) => t.teamId === desired);
  const params = new URLSearchParams();
  if (target) params.set('team', target.teamId);
  if (leadOrg && leadOrg.orgId !== id) params.set('org', leadOrg.orgId);
  const teamQuery = params.size ? '?' + params.toString() : '';
  const showTeamShortcuts = session
    ? leadOrg?.orgRoles.includes('org_admin') ||
      (target ? target.roles.includes('team_lead') : leadTeams(leadOrg).length > 0)
    : demo === 'org_admin' || demo === 'team_lead';
  const entries = [
    ...(hasPlatform
      ? [{ kind: 'platform' as const, group: '平台管理员', title: '平台配置', href: platformStart }]
      : []),
    ...(managed
      ? [
          {
            kind: 'organization' as const,
            group: '组织管理员',
            title: '组织配置',
            href:
              orgStart(session ? managed.orgRoles : [demo]) +
              (managed.orgId === id ? '' : '?org=' + encodeURIComponent(managed.orgId)),
          },
        ]
      : []),
    ...(leadOrg
      ? [
          {
            kind: 'team' as const,
            group: '团队管理员',
            title: '团队配置',
            href: teamStart(session ? [...leadOrg.orgRoles, ...(target?.roles ?? [])] : [demo]) + teamQuery,
          },
        ]
      : []),
    ...(leadOrg && showTeamShortcuts
      ? [
          {
            kind: 'team-members' as const,
            group: '团队管理员',
            title: '账号与成员',
            href: '/admin/team/members' + teamQuery,
          },
          {
            kind: 'team-governance' as const,
            group: '团队管理员',
            title: '团队治理',
            href: '/admin/team/proactive' + teamQuery,
          },
        ]
      : []),
  ];
  return {
    surface,
    valid,
    session: view,
    route,
    orgs,
    teams,
    team,
    entries,
    orgId: selected?.orgId ?? id,
    purePlatform,
    chooseTeam,
    operatorDirectory,
    roles,
  } as const;
}
export type ConfigWindow = ReturnType<typeof configWindow>;

// Translate effective API capabilities into navigation keys only. Writes still require the original grants.
export function navigationPermissions(grants: Iterable<string>, roles: readonly BuiltInRoleCode[] = [], team = false) {
  const keys = new Set(grants);
  if (
    keys.has('policy.propose') ||
    keys.has('policy.confirm') ||
    (team && (keys.has('automation.manage') || keys.has('merge.auto_rule')))
  )
    keys.add('security-policies.view');
  if (
    roles.some((role) => ['org_admin', 'operator', 'org_auditor', 'budget_admin'].includes(role)) &&
    ['schedule.dispatch', 'observe.view', 'member.manage', 'audit.view', 'cost.view'].some((k) => keys.has(k))
  )
    keys.add('execution-governance.view');
  if (['schedule.dispatch', 'observe.view', 'automation.manage'].some((key) => keys.has(key)))
    keys.add('execution-policy.view');
  if (keys.has('schedule.dispatch') && keys.has('observe.view')) {
    keys.add('dispatch.view');
    keys.add('node.view');
  }
  if (
    (team && keys.has('automation.manage')) ||
    keys.has('plugin.approve') ||
    keys.has('plugin.security_review') ||
    keys.has('plugin.request')
  )
    keys.add('plugin.view');
  const orgAdmin = roles.includes('org_admin');
  const teamAdmin = team && (orgAdmin || roles.includes('team_lead'));
  if (teamAdmin || (!team && keys.has('integration.manage'))) keys.add('variables.view');
  if (teamAdmin || (!team && orgAdmin)) keys.add('personas.view');
  if (keys.has('personas.view') || (!team && keys.has('organization.manage'))) keys.add('routing.view');
  if (!team && roles.some((r) => ['org_admin', 'security_admin', 'org_auditor'].includes(r))) keys.add('roles.view');
  if (!team && orgAdmin) keys.add('migration.view');
  if (team && (teamAdmin || keys.has('team.manage') || roles.includes('org_auditor'))) keys.add('audit.view');
  if (keys.has('env_template.manage') || keys.has('member.manage')) keys.add('env_template.view');
  return keys;
}

// A workbench permission alone does not grant access to a team's configuration surface.
export function governanceShortcuts(
  session: PortalAuthSession,
  permissions: ReadonlySet<string>,
  navigate: (path: string) => void,
  teamId = session.teamId,
) {
  const { orgId } = session;
  const org = session.scopes.adminScopes.find((o) => o.orgId === orgId);
  const teams = managedTeams(org);
  const available = teamId ? teams.filter((t) => t.teamId === teamId) : teams;
  const canManageTeam = available.length > 0;
  const usage =
    canManageTeam && (org?.orgRoles.includes('org_admin') || available.some((t) => t.roles.includes('team_lead')));
  const nav = navigationPermissions(permissions);
  function open(page: string) {
    const params = new URLSearchParams();
    if (teamId) params.set('team', teamId);
    if (orgId) params.set('org', orgId);
    navigate(
      (teamId || page !== 'budgets' ? '/admin/team/' : '/admin/') + page + (params.size ? '?' + params.toString() : ''),
    );
  }
  return {
    ...(canManageTeam && nav.has('node.view')
      ? {
          onOpenNodeGovernance: () =>
            navigate(
              org?.orgRoles.includes('org_admin')
                ? '/admin/execution-governance'
                : '/admin/team/execution-policy' + (teamId ? '?team=' + encodeURIComponent(teamId) : ''),
            ),
        }
      : {}),
    ...(permissions.has('budget.manage') &&
    permissions.has('cost.view') &&
    (teamId ? canManageTeam : org && managesOrg(org))
      ? { onOpenBudgetConfig: () => open('budgets') }
      : {}),
    ...(canManageTeam && permissions.has('merge.auto_rule') ? { onOpenMergeRules: () => open('merge-rules') } : {}),
    ...(canManageTeam && permissions.has('automation.manage') ? { onOpenProactiveRules: () => open('proactive') } : {}),
    ...(usage && permissions.has('insight.usage_view')
      ? {
          onOpenUsageInsights: () =>
            navigate('/insights/analytics?tab=attribution' + (teamId ? '&team=' + encodeURIComponent(teamId) : '')),
        }
      : {}),
  };
}
