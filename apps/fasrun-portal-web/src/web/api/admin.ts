import type { ProactiveRuleRun } from '@fasrun/plugin-orchestration-web';
import { LoginRedirect, ScopeChanged } from './login.js';
import type { DirectoryData } from '@fasrun/plugin-identity-web';
import type { PortalAuthSession } from '../../auth.js';
import type { EnvironmentNodesStateSnapshot, EnvTemplateAdminItem } from '@fasrun/plugin-environment-web';
import type {
  OrchestrationStateSnapshot,
  AdminProactiveWorkPageProps,
  AdminMergeRulesPageProps,
} from '@fasrun/plugin-orchestration-web';
import type {
  BudgetPolicyView,
  AdminBudgetsPageProps,
  AdminPluginsPageProps,
  PluginInstallationRecord,
  PluginReviewRequestRecord,
} from '@fasrun/plugin-governance-web';
import type { InsightTracesStateSnapshot } from '@fasrun/plugin-insight-web';

export interface Runtime extends Pick<
  OrchestrationStateSnapshot,
  'dispatchQueue' | 'escalations' | 'teamBacklogs' | 'budgetReleases'
> {
  orgId: string;
  memberId: string;
  teamId: string | null;
  operational?: boolean;
  completedToday?: number;
  capacities?: readonly {
    teamId: string;
    teamName: string;
    pendingCount: number;
    pendingLimit: number;
    proactivePaused: boolean;
  }[];
  budgetDowngradeThresholdPct?: number;
  budgets?: readonly { teamId: string; spent: number; limit: number }[];
  running: number;
  failed: number;
  waiting: number;
  versionPolicy?: EnvironmentNodesStateSnapshot['versionPolicy'];
  nodes: EnvironmentNodesStateSnapshot['nodes'];
}
type Get = <T>(url: string) => Promise<T>;
type Row<T> = NonNullable<T> extends readonly (infer U)[] ? U : never;
interface Trace {
  triggerMemberId?: string;
  timedOut?: boolean;
  spanCount: number;
  orgId: string;
  teamId: string | null;
  traceId: string;
  nodeCode?: string | null;
  externalTicketKey?: string | null;
  externalTicketLabel?: string | null;
  externalTicketProvider?: string | null;
  externalUrl?: string | null;
  workKey?: string;
  workTitle?: string;
  executionCode?: string;
  workId: string | null;
  executionId: string | null;
  rootSpanName: string;
  status: string;
  durationMs: number;
  startTimeMs: number;
}
type Merge = Row<AdminMergeRulesPageProps['initialRules']>;
type Assessment = Row<AdminMergeRulesPageProps['initialAssessments']>;
type Automation = NonNullable<AdminProactiveWorkPageProps['automation']>;
type Write = <T>(url: string, body: object, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE') => Promise<T>;

export interface AdminData {
  directory?: DirectoryData;
  budgetContext?: Pick<AdminBudgetsPageProps, 'orgId' | 'orgName' | 'teamId' | 'teamName' | 'teams' | 'orgBudget'>;
  budgets?: (BudgetPolicyView & { scopeRefId: string; currency?: string })[];
  proactive?: AdminProactiveWorkPageProps;
  merge?: AdminMergeRulesPageProps;
  plugins?: AdminPluginsPageProps;
}

function adminScope(session: PortalAuthSession, get: Get) {
  const { orgId, teamId, orgName } = session;
  const teams = [
    ...new Map(
      [
        ...(session.scopes.adminScopes.find((o) => o.orgId === orgId)?.teams ?? []),
        ...(session.scopes.workbenchScopes.find((o) => o.orgId === orgId)?.teams ?? []),
      ].map((team) => [team.teamId, team]),
    ).values(),
  ];
  const label = (id: string) => (id === orgId ? orgName : (teams.find((t) => t.teamId === id)?.name ?? id));
  const team = teamId ? '?teamId=' + encodeURIComponent(teamId) : '';
  const governance = '/api/governance/v1/',
    orch = '/api/orchestration/v1/';
  async function list<T extends { orgId: string; teamId?: string | null }>(url: string) {
    return (await get<{ items: T[] }>(url)).items.filter(
      (r) => r.orgId === orgId && (!teamId || !r.teamId || r.teamId === teamId),
    );
  }

  return { orgId, teamId, label, team, teams, governance, orch, list };
}

export async function searchTraces(
  session: PortalAuthSession,
  get: Get,
  filter?: { key: 'workId' | 'executionId' | 'traceId' | 'q'; value: string },
  fromMs?: number,
): Promise<InsightTracesStateSnapshot['traces']> {
  const { orgId, label, team, list } = adminScope(session, get);
  const suffix = filter
    ? (team ? '&' : '?') + filter.key + '=' + encodeURIComponent(filter.value)
    : fromMs
      ? (team ? '&' : '?') + 'fromMs=' + fromMs
      : '';
  const traces = await list<Trace>('/api/insight/v1/traces' + team + suffix);
  return traces.map((t) => ({
    orgId,
    teamId: t.teamId ?? '',
    teamName: label(t.teamId ?? '—'),
    traceId: t.traceId,
    workId: t.workId ?? '',
    nodeCode: t.nodeCode ?? null,
    externalTicketKey: t.externalTicketKey,
    externalTicketLabel: t.externalTicketLabel,
    externalTicketProvider: t.externalTicketProvider,
    externalUrl: t.externalUrl,
    workKey: t.workKey ?? '—',
    workTitle: t.workTitle ?? t.rootSpanName,
    executionId: t.executionId ?? '',
    executionCode: t.executionCode ?? '—',
    triggerMemberId: t.triggerMemberId,
    timedOut: t.timedOut,
    rootOperation: t.rootSpanName,
    spanCount: t.spanCount,
    status: t.status === 'unset' ? 'running' : t.status === 'error' ? 'error' : 'ok',
    totalDurationMs: t.durationMs,
    startedAt: new Date(t.startTimeMs).toISOString(),
    spans: [],
    logs: [],
    usageReconciliation: null,
  }));
}
// Fetch once per scope refresh. Navigation and the corresponding pages use the same records.
export async function adminLists(session: PortalAuthSession, get: Get) {
  const { list } = adminScope(session, get);
  const permissions = new Set(session.permissions);
  const [traces, templates] = await Promise.all([
    permissions.has('observe.view') ? searchTraces(session, get).catch(() => undefined) : undefined,
    permissions.has('env_template.manage') || permissions.has('member.manage')
      ? list<EnvTemplateAdminItem & { orgId: string }>('/api/entry/v1/admin-templates').catch(() => undefined)
      : undefined,
  ]);
  return { traces, templates };
}

const baseDirectory = '/api/identity/v1/';
export async function loadOrganizationDirectory(get: Get): Promise<DirectoryData> {
  const base = baseDirectory;
  const rows = async <K extends keyof Omit<DirectoryData, 'canAdmin'>>(path: string) =>
    (await get<{ items: DirectoryData[K] }>(base + path)).items;
  // The member tree must remain usable when an auxiliary tab is unavailable.
  const unavailable = new Set<'sync'>();
  async function auxiliary<K extends 'runs' | 'links'>(path: string) {
    try {
      const data = await rows<K>(path);
      if (!Array.isArray(data)) throw Error('列表数据无效');
      return data;
    } catch (error) {
      if (
        error instanceof LoginRedirect ||
        error instanceof ScopeChanged ||
        (error instanceof Error && error.name === 'AbortError')
      )
        throw error;
      unavailable.add('sync');
      return [];
    }
  }
  const roster = get<{
    items: DirectoryData['members'];
    departments?: DirectoryData['departments'];
    canAdmin?: boolean;
  }>(base + 'members');
  const [members, teams, invitations, runs, links] = await Promise.all([
    roster,
    rows<'teams'>('teams'),
    get<{ items: DirectoryData['invitations']; mailReady?: boolean }>(base + 'invitations'),
    roster.then((r) => (r.canAdmin ? auxiliary<'runs'>('directory-sync/runs') : [])),
    roster.then((r) => (r.canAdmin ? auxiliary<'links'>('external-links/pending') : [])),
  ]);
  if (!Array.isArray(members.items) || ![teams, invitations.items, runs, links].every(Array.isArray))
    throw Error('成员与团队数据未加载，请重试');
  return {
    ...(unavailable.size ? { unavailable: [...unavailable] } : {}),
    canAdmin: members.canAdmin ?? false,
    members: members.items,
    departments: members.departments ?? [],
    teams,
    invitations: invitations.items,
    ...(typeof invitations.mailReady === 'boolean' ? { mailReady: invitations.mailReady } : {}),
    runs,
    links,
    accounts: [],
  };
}

// Adapt API records to the existing plugin contracts. Never use sample records to fill missing fields.
export async function adminData(
  session: PortalAuthSession,
  path: string,
  permissions: ReadonlySet<string>,
  get: Get,
  write: Write,
): Promise<AdminData> {
  const { orgId, teamId, label, team, teams, governance, orch, list } = adminScope(session, get);
  switch (path) {
    case '/admin/accounts':
      // Account settings are independent of the directory, invitations and service accounts.
      return {};
    case '/admin/permissions':
    case '/admin/teams':
    case '/admin/members': {
      if (path === '/admin/permissions' && !teamId) break;
      const admin = permissions.has('member.manage');
      if (!admin && !session.roles.includes('team_lead')) break;
      if (!teamId)
        return {
          directory: {
            ...(await loadOrganizationDirectory(get)),
            orgId,
            teamId: null,
          },
        };
      const data = await get<DirectoryData>(baseDirectory + 'teams/' + encodeURIComponent(teamId) + '/directory');
      if (
        data.orgId !== orgId ||
        data.teamId !== teamId ||
        data.teams.length !== 1 ||
        data.teams[0]?.id !== teamId ||
        !Array.isArray(data.departments) ||
        !Array.isArray(data.invitations) ||
        !Array.isArray(data.members) ||
        data.members.some(
          (m) =>
            m.teams.length !== 1 ||
            m.teams[0]?.id !== teamId ||
            m.roles.some(
              (r) =>
                !(r.scopeType === 'team' && r.scopeRefId === teamId) &&
                !(data.canAdmin && r.scopeType === 'organization' && r.scopeRefId === orgId),
            ),
        ) ||
        data.invitations.some((inv) => inv.teamIds.length !== 1 || inv.teamIds[0] !== teamId)
      )
        throw Error('成员目录与当前团队不一致，请刷新');
      const members = [...new Map(data.members.map((member) => [member.id, member])).values()];
      return {
        directory: {
          ...data,
          members:
            data.canAdmin === false
              ? members.map((m) => ({
                  ...m,
                  protectedMember:
                    m.protectedMember || m.roles.some((r) => r.roleCode === 'org_admin' || r.roleCode === 'team_lead'),
                  roles: m.roles.filter((r) => r.scopeType === 'team'),
                }))
              : members,
          runs: [],
          links: [],
          accounts: [],
        },
      };
    }
    case '/admin/budgets': {
      if (!permissions.has('cost.view')) break;
      const { items, organizationCap } = await get<{
        organizationCap?: { id: string; monthlyLimit: number; currency: string };
        items: (Pick<
          BudgetPolicyView,
          'teamApiSpendUsd' | 'teamApiCallCount' | 'personalSubscriptionCallCount' | 'personalSubscriptionTokens'
        > & { policy: BudgetPolicyView & { monthlyLimit: number; scopeRefId: string }; scopeLabel?: string })[];
      }>(governance + 'budgets');
      const rows = items.filter(({ policy }) => policy.orgId === orgId);
      const org =
        organizationCap ??
        rows.find(({ policy }) => policy.scopeType === 'organization' && policy.scopeRefId === orgId)?.policy;
      const currentTeam = rows.find(
        ({ policy }) => policy.scopeType === 'team' && policy.scopeRefId === teamId,
      )?.policy;
      const rank = { organization: 0, team: 1, project: 2, member: 3 };
      return {
        budgetContext: {
          orgId,
          orgName: session.orgName,
          teamId,
          teamName: session.teamName,
          teams: teams.map(({ teamId, name }) => ({ teamId, name })),
          ...(org ? { orgBudget: { id: org.id, scopeLabel: session.orgName, monthlyLimitUsd: org.monthlyLimit } } : {}),
        },
        budgets: rows
          .filter(
            ({ policy: p }) =>
              !teamId ||
              p === currentTeam ||
              (p.scopeType === 'project' && !!currentTeam?.id && p.parentPolicyId === currentTeam.id),
          )
          .map(({ policy: p, scopeLabel, ...usage }) => ({
            ...p,
            ...usage,
            scopeLabel: scopeLabel ?? label(p.scopeRefId),
            monthlyLimitUsd: p.monthlyLimit,
          }))
          .sort((a, b) => rank[a.scopeType] - rank[b.scopeType] || a.scopeLabel.localeCompare(b.scopeLabel, 'zh-CN')),
      };
    }
    case '/admin/proactive-governance': {
      if (teamId || !session.roles.includes('org_admin') || !permissions.has('automation.manage')) break;
      return {
        proactive: {
          governance: true,
          organization: {
            orgId,
            summary: () => get(orch + 'proactive/organization-summary'),
            stop: () => write(orch + 'proactive/organization-emergency-stop', {}, 'POST'),
            policy: (body) => write(orch + 'proactive/policy', body, 'PUT'),
          },
        },
      };
    }
    case '/admin/proactive': {
      if (!teamId || !permissions.has('automation.manage')) break;
      const canCreate = permissions.has('service_account.manage') || (!!teamId && session.roles.includes('team_lead'));
      const identity = '/api/identity/v1/service-accounts';
      const canManageIntegrations = permissions.has('integration.manage');
      const automation: Automation = {
        updateFeishuGroup: (change) => write(orch + 'proactive/feishu-groups', { ...change, teamId }, 'PUT'),
        canManageIntegrations,
        setLimit: (maxPendingDecisions) =>
          write('/api/entry/v1/team-pending-limits/' + encodeURIComponent(teamId), { maxPendingDecisions }, 'PUT'),
        update: (kind, id, body) =>
          write(orch + kind + '/' + encodeURIComponent(id), body, kind === 'schedules' ? 'PUT' : 'PATCH'),
        remove: (kind, id) => write(orch + kind + '/' + encodeURIComponent(id), {}, 'DELETE'),
        scope: JSON.stringify([orgId, session.user.memberId, teamId]),
        orgId,
        teamId,
        label,
        canCreate,
        admin: session.roles.includes('org_admin'),
        async load(signal) {
          type Data = Awaited<ReturnType<Automation['load']>>;
          const [schedules, rules, policy, accounts, settings, flows, limits, sources] = await Promise.all([
            list<Data['schedules'][number]>(orch + 'schedules' + team),
            list<Data['rules'][number]>(orch + 'proactive/rules' + team),
            get<{ items: Data['policies']; calibration?: Data['calibration'] }>(orch + 'proactive/policy' + team),
            canCreate
              ? list<Data['accounts'][number]>(
                  identity + (teamId ? '?scopeType=team&scopeRefId=' + encodeURIComponent(teamId) : ''),
                )
              : [],
            get<{ items: Data['repos'] }>('/api/knowledge/v1/repo-settings'),
            get<{ items: Data['flows'] }>('/api/knowledge/v1/processes'),
            get<{ capacity: Data['capacity'] }>('/api/entry/v1/team-pending-limits' + team),
            get<Data['sources']>(orch + 'proactive/sources' + team),
          ]);
          signal.throwIfAborted();
          return {
            capacity: limits.capacity,
            sources,
            schedules,
            rules,
            policies: policy.items,
            calibration: policy.calibration,
            accounts: accounts.filter((a) => a.scopeType === 'team' && a.scopeRefId === teamId),
            repos: settings.items.filter((r) => !teamId || r.teamId === teamId),
            flows: flows.items,
          };
        },
        async createAccount(id) {
          const { serviceAccount } = await write<{ serviceAccount: { id: string } }>(
            identity,
            {
              scopeType: 'team',
              scopeRefId: id,
              name: '定时执行 · ' + label(id),
              description: '仅用于定时工作预授权（work.create、work.view）',
            },
            'POST',
          );
          return serviceAccount.id;
        },
        createSchedule: (body) => write(orch + 'schedules', body, 'POST'),
        replay: (id) => write(orch + 'proactive/rule-runs/' + encodeURIComponent(id) + '/replay', {}, 'POST'),
        runs: (ruleId, decision) =>
          list<ProactiveRuleRun>(
            orch +
              'proactive/runs?' +
              new URLSearchParams({ teamId, ruleId, limit: '50', ...(decision ? { decision } : {}) }).toString(),
          ),
        dryRun: (body) => write(orch + 'proactive/rules/dry-run', body, 'POST'),
        importPresets: () =>
          write<{ created: number; skipped: number }>(orch + 'proactive/rules/presets', { teamId }, 'POST'),
        createRule: (body) => write(orch + 'proactive/rules', body, 'POST'),
        toggle: (kind, id, enabled) =>
          write(orch + kind + '/' + encodeURIComponent(id), { enabled }, kind === 'schedules' ? 'PUT' : 'PATCH'),
        trigger: (id) => write(orch + 'schedules/' + encodeURIComponent(id) + '/trigger', {}, 'POST'),
        evaluate: (body) => write(orch + 'proactive/evaluate', { ...body, simulate: true }, 'POST'),
        policy: (body) => write(orch + 'proactive/policy', body, 'PUT'),
      };
      return { proactive: { automation } };
    }
    case '/admin/merge-rules': {
      if (!permissions.has('merge.auto_rule')) break;
      const [rules, assessments] = await Promise.all([
        list<Merge & { scopeType: string; orgId: string; scopeRefId: string; name: string; ruleVersion: string }>(
          orch + 'merge-rules',
        ),
        list<
          Assessment & {
            orgId: string;
            repo: string;
            pullNumber: number;
            ruleId: string;
            ruleName: string;
            linkedDefectId: string | null;
            createdAt: string;
          }
        >(orch + 'merge-assessments'),
      ]);
      const orgRule = rules.find((r) => r.scopeType === 'organization');
      const current = rules.find((r) => r.scopeType === 'team' && r.scopeRefId === teamId);
      const visible = teamId ? (current ? [current] : []) : rules;
      return {
        merge: {
          ...(teamId
            ? {
                saveRule: async ({ mode, maxRiskScore, extraHighRiskPaths }) => {
                  await write(
                    orch + 'merge-rules',
                    {
                      scopeType: 'team',
                      scopeRefId: teamId,
                      name: current?.name ?? label(teamId) + '合并规则',
                      ruleVersion: current?.ruleVersion ?? '1.0.0',
                      mode,
                      maxRiskScore,
                      extraHighRiskPaths,
                    },
                    'PUT',
                  );
                },
              }
            : {}),
          initialRules: visible.map((r) => ({
            ...r,
            scopeLabel: r.name,
            orgMaxThreshold: orgRule?.orgMaxThreshold ?? orgRule?.maxRiskScore ?? 100,
            repositoryPattern: label(r.scopeRefId),
            observationCount: assessments.filter((a) => a.ruleId === r.id && a.decision === 'observed_candidate')
              .length,
            version: r.ruleVersion,
          })),
          initialAssessments: assessments.map((a) => ({
            ...a,
            prNumber: a.pullNumber,
            repository: a.repo,
            title: a.repo,
            ruleLabel: a.ruleName,
            defectCount: a.linkedDefectId ? 1 : 0,
            assessedAt: a.createdAt,
          })),
        },
      };
    }
    case '/admin/plugins': {
      if (
        !(teamId && permissions.has('automation.manage')) &&
        !['plugin.approve', 'plugin.request', 'plugin.security_review'].some((k) => permissions.has(k))
      )
        break;
      const root = governance + 'plugins';
      const vault = '/api/connect/v1/plugin-secrets';
      const [items, initialRequests] = await Promise.all([
        list<PluginInstallationRecord>(root),
        teamId ? [] : list<PluginReviewRequestRecord>(root + '/requests'),
      ]);
      return {
        plugins: {
          orgId,
          permissions,
          ...(teamId ? { teamScope: teamId, canEditTeam: permissions.has('automation.manage') } : {}),
          teams: teamId ? teams.filter((t) => t.teamId === teamId) : teams,
          syncTeams: teams.filter((t) => (!teamId || t.teamId === teamId) && t.roles?.includes('team_lead')),
          items,
          initialRequests,
          api: {
            ...(permissions.has('plugin.approve') || permissions.has('integration.manage')
              ? {
                  listSecrets: async () =>
                    (await get<{ items: { secretRef: string; label: string; allowedDomains: string[] }[] }>(vault))
                      .items,
                  registerSecret: (body) => write(vault, body, 'POST'),
                }
              : {}),
            sync: (id, body) => write(root + '/' + encodeURIComponent(id) + '/sync', body, 'POST'),
            test: (id, body) => write(root + '/' + encodeURIComponent(id) + '/test', body, 'POST'),
            catalog: async () =>
              (
                await get<{ items: Awaited<ReturnType<NonNullable<AdminPluginsPageProps['api']>['catalog']>> }>(
                  root + '/catalog',
                )
              ).items,
            submit: async (body) =>
              (await write<{ request: PluginReviewRequestRecord }>(root + '/requests', body, 'POST')).request,
            transition: async (id, action) =>
              (
                await write<{ installation: PluginInstallationRecord }>(
                  root + '/' + encodeURIComponent(id) + '/lifecycle',
                  { action },
                  'POST',
                )
              ).installation,
            config: (id, params) =>
              get(root + '/' + encodeURIComponent(id) + '/config' + (params.size ? '?' + params.toString() : '')),
            save: (id, body) => write(root + '/' + encodeURIComponent(id) + '/config', body, 'PUT'),
          },
        },
      };
    }
  }
  return {};
}
