import type { Member } from '@fasrun/plugin-identity-common';
import type { OrgMemberView } from '@fasrun/plugin-identity-web';
import type { PortalAuthSession } from '../../auth.js';
import type { EnvironmentNodesStateSnapshot, EnvTemplateAdminItem } from '@fasrun/plugin-environment-web';
import type {
  OrchestrationStateSnapshot,
  AdminProactiveWorkPageProps,
  AdminMergeRulesPageProps,
} from '@fasrun/plugin-orchestration-web';
import type {
  BudgetPolicyView,
  GovernanceAuditEventView,
  InstalledPluginView,
  PluginReviewRequestView,
} from '@fasrun/plugin-governance-web';
import type { AdminUsageInsightsPageProps, InsightTracesStateSnapshot } from '@fasrun/plugin-insight-web';

export interface Runtime extends Pick<OrchestrationStateSnapshot, 'dispatchQueue' | 'escalations' | 'teamBacklogs'> {
  orgId: string;
  memberId: string;
  teamId: string | null;
  running: number;
  failed: number;
  waiting: number;
  versionPolicy?: EnvironmentNodesStateSnapshot['versionPolicy'];
  nodes: EnvironmentNodesStateSnapshot['nodes'];
}
type Get = <T>(url: string) => Promise<T>;
type Row<T> = NonNullable<T> extends readonly (infer U)[] ? U : never;
interface Trace {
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
type Rule = Row<AdminProactiveWorkPageProps['initialRules']>;
type Observation = Row<AdminProactiveWorkPageProps['initialObservations']>;
type Merge = Row<AdminMergeRulesPageProps['initialRules']>;
type Assessment = Row<AdminMergeRulesPageProps['initialAssessments']>;
type Mode = NonNullable<AdminProactiveWorkPageProps['initialOrgMode']>;
export interface AdminData {
  members?: OrgMemberView[];
  budgets?: BudgetPolicyView[];
  events?: GovernanceAuditEventView[];
  report?: AdminUsageInsightsPageProps['report'];
  proactive?: AdminProactiveWorkPageProps;
  merge?: AdminMergeRulesPageProps;
  plugins?: InstalledPluginView[];
}

function adminScope(session: PortalAuthSession, get: Get) {
  const { orgId, teamId, orgName } = session;
  const teams = session.scopes.workbenchScopes.find((o) => o.orgId === orgId)?.teams ?? [];
  const label = (id: string) => (id === orgId ? orgName : (teams.find((t) => t.teamId === id)?.name ?? id));
  const team = teamId ? '?teamId=' + encodeURIComponent(teamId) : '';
  const governance = '/api/governance/v1/',
    orch = '/api/orchestration/v1/';
  async function list<T extends { orgId: string; teamId?: string | null }>(url: string) {
    return (await get<{ items: T[] }>(url)).items.filter(
      (r) => r.orgId === orgId && (!teamId || !r.teamId || r.teamId === teamId),
    );
  }

  return { orgId, teamId, label, team, governance, orch, list };
}

export async function searchTraces(
  session: PortalAuthSession,
  get: Get,
  filter?: { key: 'workId' | 'executionId' | 'traceId' | 'q'; value: string },
): Promise<InsightTracesStateSnapshot['traces']> {
  if (!session.permissions.includes('observe.view')) return [];
  const { orgId, label, team, list } = adminScope(session, get);
  const suffix = filter ? (team ? '&' : '?') + filter.key + '=' + encodeURIComponent(filter.value) : '';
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
  const { governance, list } = adminScope(session, get);
  const permissions = new Set(session.permissions);
  async function loadReviews(): Promise<PluginReviewRequestView[]> {
    const requests = await list<
      PluginReviewRequestView & {
        orgId: string;
        pluginName: string;
        createdAt: string;
        artifactRef: string;
        kind: PluginReviewRequestView['action'];
        source: PluginReviewRequestView['sourceKind'];
      }
    >(governance + 'plugins/requests');
    return requests.map((r) => ({
      ...r,
      pluginId: r.pluginName,
      displayName: r.pluginName,
      requestedAt: r.createdAt,
      sourceRef: r.artifactRef,
      sourceKind: r.source,
      action: r.kind,
      existingPermissions: [],
      addedPermissions: [],
      contractTestReport: r.contractTestReport ?? { passed: false, passedCount: 0, totalCount: 0 },
    }));
  }
  const [traces, templates, requests] = await Promise.all([
    permissions.has('observe.view') ? searchTraces(session, get).catch(() => undefined) : undefined,
    permissions.has('env_template.manage') || permissions.has('member.manage')
      ? list<EnvTemplateAdminItem & { orgId: string }>('/api/entry/v1/admin-templates').catch(() => undefined)
      : undefined,
    permissions.has('plugin.request') &&
    (permissions.has('plugin.approve') || permissions.has('plugin.security_review') || permissions.has('plugin.view'))
      ? loadReviews().catch(() => undefined)
      : undefined,
  ]);
  return { traces, templates, requests };
}

// Adapt API records to the existing plugin contracts. Never use sample records to fill missing fields.
export async function adminData(
  session: PortalAuthSession,
  path: string,
  permissions: ReadonlySet<string>,
  get: Get,
): Promise<AdminData> {
  const { orgId, teamId, label, team, governance, orch, list } = adminScope(session, get);
  switch (path) {
    case '/admin/members': {
      if (!permissions.has('member.manage')) break;
      const members = await list<Member>('/api/identity/v1/members');
      return {
        members: members.map((m) => ({
          orgId,
          id: m.id,
          name: m.name,
          email: m.email,
          source: m.source,
          active: !m.deactivatedAt,
          deactivatedAt: m.deactivatedAt,
          teamName: m.id === session.user.memberId ? (session.teamName ?? '—') : '—',
          roles: m.id === session.user.memberId ? session.roles : [],
          ownedNodesCount: null,
          pendingTodosCount: null,
          activeWorksCount: null,
        })),
      };
    }
    case '/admin/budgets': {
      if (!permissions.has('cost.view')) break;
      const { items } = await get<{
        items: (Pick<
          BudgetPolicyView,
          'teamApiSpendUsd' | 'teamApiCallCount' | 'personalSubscriptionCallCount' | 'personalSubscriptionTokens'
        > & { policy: BudgetPolicyView & { monthlyLimit: number; scopeRefId: string } })[];
      }>(governance + 'budgets');
      return {
        budgets: items
          .filter(
            ({ policy: p }) =>
              p.orgId === orgId && (!teamId || p.scopeType === 'organization' || p.scopeRefId === teamId),
          )
          .map(({ policy: p, ...usage }) => ({
            ...p,
            ...usage,
            scopeLabel: label(p.scopeRefId),
            monthlyLimitUsd: p.monthlyLimit,
          })),
      };
    }
    case '/admin/audit': {
      if (!permissions.has('audit.view')) break;
      const res = await get<{ chainOrgId: string; items: GovernanceAuditEventView[] }>(governance + 'audit');
      return {
        events:
          res.chainOrgId === orgId
            ? res.items
                .filter((row) => row.orgId === orgId)
                .map((row) => ({ ...row, chain: 'organization', summaryText: row.action }))
            : [],
      };
    }
    case '/admin/usage-insights': {
      if (!permissions.has('insight.usage_view')) break;
      const report = await get<NonNullable<AdminUsageInsightsPageProps['report']>>('/api/insight/v1/usage' + team);
      if (report.orgId !== orgId) throw Error('组织范围已更改，请刷新页面。');
      return { report };
    }
    case '/admin/proactive': {
      if (!permissions.has('automation.manage')) break;
      const [policies, rules, observations] = await Promise.all([
        list<{ orgId: string; scopeType: string; scopeRefId: string; mode: Mode }>(orch + 'proactive/policy'),
        list<
          Rule & {
            orgId: string;
            sourceSystem: string;
            repoPattern: string;
            matchLabels: string[];
            processTemplateId: string;
          }
        >(orch + 'proactive/rules' + team),
        list<
          Observation & {
            orgId: string;
            externalEventId: string;
            repo: string;
            ruleName: string;
            predictedProcessTemplateId: string;
            createdAt: string;
          }
        >(orch + 'proactive/observations' + team),
      ]);
      const mode = policies.find((p) => p.scopeType === 'organization' && p.scopeRefId === orgId)?.mode ?? 'off';
      return {
        proactive: {
          initialOrgMode: mode,
          initialTeamMode: policies.find((p) => p.scopeType === 'team' && p.scopeRefId === teamId)?.mode ?? mode,
          initialRules: rules.map((r) => ({
            ...r,
            sourcePattern: r.sourceSystem + ' · ' + r.repoPattern,
            conditionExpr: r.matchLabels.join(', '),
            targetProcessTemplate: r.processTemplateId,
          })),
          initialObservations: observations.map((r) => ({
            ...r,
            sourceEventRef: r.externalEventId,
            repository: r.repo,
            matchedRuleName: r.ruleName,
            estimatedProcess: r.predictedProcessTemplateId,
            observedAt: r.createdAt,
          })),
        },
      };
    }
    case '/admin/merge-rules': {
      if (!permissions.has('merge.auto_rule')) break;
      const [rules, assessments] = await Promise.all([
        list<Merge & { orgId: string; scopeRefId: string; name: string; ruleVersion: string }>(orch + 'merge-rules'),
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
      return {
        merge: {
          initialRules: rules.map((r) => ({
            ...r,
            scopeLabel: r.name,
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
        !permissions.has('work.view') ||
        (!permissions.has('plugin.approve') &&
          !permissions.has('plugin.security_review') &&
          !permissions.has('plugin.view'))
      )
        break;
      const rows = await list<
        InstalledPluginView & {
          orgId: string;
          pluginName: string;
          status: InstalledPluginView['lifecycleState'];
          grantedPermissions: InstalledPluginView['permissionGrants'];
        }
      >(governance + 'plugins');
      return {
        plugins: rows.map((r) => ({
          ...r,
          pluginId: r.pluginName,
          displayName: r.pluginName,
          lifecycleState: r.status,
          permissionGrants: r.grantedPermissions,
          capabilities: [],
          outboundDomains: [],
          customPermissions: [],
          configSchema: [],
          configValuesByScope: { organization: {}, team: {}, project: {} },
        })),
      };
    }
  }
  return {};
}
