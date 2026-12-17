// B1 Portal Application Chrome assembling all 9 built-in frontend plugins (entry, identity, orchestration, insight, environment, spec, knowledge, governance, connect) (SF-8 T011, D-9, TC-UI-006).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createFrontendAppRegistry } from '@fasrun/frontend-app';
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendRuntimeContext,
  type FrontendSurface,
} from '@fasrun/frontend-plugin-api';
import { createConnectWebPlugin } from '@fasrun/plugin-connect-web';
import type { NotificationItem, RecentSearchSummary, SearchEntityType, TodoItem } from '@fasrun/plugin-entry-common';
import {
  CommandPaletteModal,
  ContextAssistantDrawer,
  createEntryWebPlugin,
  WorkbenchHomePage,
  XINGHE_ABOUT_DATA,
  XINGHE_INITIAL_NOTIFICATIONS,
  XINGHE_INITIAL_RECENT_SEARCH,
  XINGHE_INITIAL_TODOS,
  XINGHE_ORG_MAIN_ID,
  XINGHE_PORTAL_NODES,
  XINGHE_PORTAL_REPOS,
  XINGHE_PORTAL_SCOPES,
  XINGHE_PORTAL_WORKS,
  XINGHE_SEARCH_CORPUS,
  type WorkbenchActions,
  type WorkbenchStateSnapshot,
  type WorkbenchWorkSummary,
} from '@fasrun/plugin-entry-web';
import {
  createEnvironmentWebPlugin,
  XINGHE_ENV_TEMPLATES,
  XINGHE_MANAGED_NODES,
  XINGHE_MEMBER_OWNED_MACHINES,
  XINGHE_NODE_VERSION_POLICY,
  type EnvironmentNodesStateSnapshot,
  type EnvTemplateAdminItem,
  type MemberMachineItem,
} from '@fasrun/plugin-environment-web';
import { createGovernanceWebPlugin } from '@fasrun/plugin-governance-web';
import type { PlatformBackupHealthReport } from '@fasrun/plugin-identity-common';
import {
  createIdentityWebPlugin,
  formatRoleListZh,
  ScopeSwitcher,
  UserMenu,
  XINGHE_PLATFORM_BACKUP_REPORT,
} from '@fasrun/plugin-identity-web';
import {
  createInsightWebPlugin,
  XINGHE_INITIAL_WORK_FEEDBACKS,
  XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
  XINGHE_OBSERVABLE_TRACES,
  XINGHE_USAGE_TEAM_IDS,
  type InsightTracesStateSnapshot,
  type WorkFeedbackRecord,
} from '@fasrun/plugin-insight-web';
import {
  createKnowledgeWebPlugin,
  XINGHE_FASFILE_CACHES,
  XINGHE_ORG_GUIDELINES,
  XINGHE_PROCESS_TEMPLATES,
  XINGHE_REPO_SETTINGS,
  XINGHE_SPEC_TEMPLATES,
  type KnowledgeWebStateSnapshot,
  type OrgGuidelineView,
  type RepoSettingView,
} from '@fasrun/plugin-knowledge-web';
import {
  createOrchestrationWebPlugin,
  XINGHE_BUDGET_RELEASES,
  XINGHE_DETAILED_WORKS,
  XINGHE_DISPATCH_QUEUE,
  XINGHE_ESCALATIONS,
  XINGHE_EXECUTIONS,
  XINGHE_TEAM_BACKLOGS,
  type BudgetReleaseRequestItem,
  type CreateWorkFormValues,
  type DetailedWorkModel,
  type DispatchQueueItem,
  type ExecutionDetailModel,
  type ExecutionEventSubscriber,
  type OrchestrationActions,
  type OrchestrationStateSnapshot,
  type WorkDetailTabKey,
} from '@fasrun/plugin-orchestration-web';
import {
  createSpecWebPlugin,
  XINGHE_CURRENT_REQUIREMENTS,
  XINGHE_SPEC_DRIFT_FINDINGS,
  type SpecDriftFindingView,
  type SpecWebStateSnapshot,
} from '@fasrun/plugin-spec-web';
import {
  AlertTriangle,
  Bell,
  Button,
  FasrunThemeProvider,
  Menu,
  Moon,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Sun,
  TabularNumber,
  UiSpecimenPage,
  X,
  type ResolvedTheme,
} from '@fasrun/ui';

export type PortalRolePreset =
  | 'team_lead'
  | 'org_admin'
  | 'operator'
  | 'security_admin'
  | 'budget_admin'
  | 'platform_auditor'
  | 'env_template_admin'
  | 'platform_admin'
  | 'member'
  | 'viewer';

interface RolePersonaConfig {
  readonly memberId: string;
  readonly displayName: string;
  readonly email: string;
  readonly roleSummary: string;
  readonly permissions: ReadonlySet<string>;
  readonly hasTeamRole: boolean;
}

const ROLE_PERSONAS: Readonly<Record<PortalRolePreset, RolePersonaConfig>> = {
  team_lead: {
    memberId: 'mem_01J0XINGHE0000000000000003',
    displayName: '周景行',
    email: 'zhou.jingxing@xinghe.tech',
    roleSummary: '团队负责人 / 设计评审人',
    permissions: new Set([
      'work.view',
      'work.create',
      'observe.view',
      'node.view',
      'dispatch.view',
      'cost.view',
      'budget.release',
      'insight.usage_view',
      'plugin.view',
      'automation.manage',
      'merge.auto_rule',
      'team.manage',
    ]),
    hasTeamRole: true,
  },
  org_admin: {
    memberId: 'mem_01J0XINGHE0000000000000001',
    displayName: '陈明远',
    email: 'chen.mingyuan@xinghe.tech',
    roleSummary: '组织管理员',
    permissions: new Set([
      'work.view',
      'work.create',
      'observe.view',
      'node.view',
      'dispatch.view',
      'member.manage',
      'service_account.manage',
      'cost.view',
      'audit.view',
      'policy.propose',
      'integration.manage',
      'env_template.manage',
      'insight.usage_view',
      'plugin.view',
      'plugin.approve',
      'automation.manage',
      'merge.auto_rule',
      'org.manage',
      'team.manage',
    ]),
    hasTeamRole: true,
  },
  operator: {
    memberId: 'mem_01J0XINGHE0000000000000005',
    displayName: '沈清河',
    email: 'shen.qinghe@xinghe.tech',
    roleSummary: '运维',
    permissions: new Set(['work.view', 'observe.view', 'node.view', 'dispatch.view', 'platform.backup_view']),
    hasTeamRole: true,
  },
  security_admin: {
    memberId: 'mem_01J0XINGHE0000000000000006',
    displayName: '许知微',
    email: 'xu.zhiwei@xinghe.tech',
    roleSummary: '安全管理员',
    permissions: new Set([
      'work.view',
      'audit.view',
      'policy.propose',
      'policy.confirm',
      'plugin.view',
      'plugin.security_review',
      'security.manage',
    ]),
    hasTeamRole: true,
  },
  budget_admin: {
    memberId: 'mem_01J0XINGHE0000000000000007',
    displayName: '林嘉言',
    email: 'lin.jiayan@xinghe.tech',
    roleSummary: '预算管理员',
    permissions: new Set(['work.view', 'cost.view', 'budget.manage', 'budget.release']),
    hasTeamRole: true,
  },
  platform_auditor: {
    memberId: 'mem_01J0XINGHE0000000000000010',
    displayName: '赵明轩',
    email: 'zhao.mingxuan@xinghe.tech',
    roleSummary: '平台审计员',
    permissions: new Set(['work.view', 'observe.view', 'audit.view']),
    hasTeamRole: true,
  },
  env_template_admin: {
    memberId: 'mem_01J0XINGHE0000000000000011',
    displayName: '吴思远',
    email: 'wu.siyuan@xinghe.tech',
    roleSummary: '环境模板管理员',
    permissions: new Set(['work.view', 'env_template.manage']),
    hasTeamRole: true,
  },
  platform_admin: {
    memberId: 'mem_01J0PLATFORM00000000000001',
    displayName: '陆沉舟',
    email: 'lu.chenzhou@xinghe.tech',
    roleSummary: '平台管理员',
    // Strictly isolated: NO work.view, NO work.create, NO insight.usage_view!
    permissions: new Set([
      'org.provision',
      'telemetry.manage',
      'platform.upgrade',
      'platform.backup_view',
      'member.manage',
      'integration.manage',
      'platform.manage',
    ]),
    hasTeamRole: false,
  },
  member: {
    memberId: 'mem_01J0XINGHE0000000000000008',
    displayName: '顾星辰',
    email: 'gu.xingchen@xinghe.tech',
    roleSummary: '团队成员',
    permissions: new Set(['work.view', 'work.create']),
    hasTeamRole: false,
  },
  viewer: {
    memberId: 'mem_01J0XINGHE0000000000000009',
    displayName: '韩雨桐',
    email: 'han.yutong@xinghe.tech',
    roleSummary: '只读观察者',
    permissions: new Set(['work.view']),
    hasTeamRole: false,
  },
};

export interface PortalWorkbenchAppProps {
  readonly initialPath?: string;
  readonly initialTheme?: ResolvedTheme;
  readonly initialOrgId?: string;
  readonly initialTeamId?: string | null;
  readonly rolePreset?: PortalRolePreset;
  readonly mobileViewport?: boolean;
  readonly initialCommandPaletteOpen?: boolean;
  readonly initialAssistantOpen?: boolean;
  readonly initialSearchQuery?: string;
  readonly initialWorkId?: string | null;
  readonly initialWorkTab?: WorkDetailTabKey;
  readonly initialExecutionId?: string | null;
  readonly initialTraceFilter?: string;
  readonly initialTraceId?: string | null;
  readonly subscribeExecutionEvents?: ExecutionEventSubscriber;
  readonly sseStreamUrl?: string;
  readonly syncBrowserUrl?: boolean;
}

export function PortalWorkbenchApp({
  initialPath = '/',
  initialTheme = 'light',
  initialOrgId = XINGHE_ORG_MAIN_ID,
  initialTeamId = null,
  rolePreset = 'team_lead',
  mobileViewport,
  initialCommandPaletteOpen = false,
  initialAssistantOpen = false,
  initialSearchQuery = '',
  initialWorkId = null,
  initialWorkTab = 'spec',
  initialExecutionId = null,
  initialTraceFilter = '',
  initialTraceId = null,
  subscribeExecutionEvents,
  sseStreamUrl,
  syncBrowserUrl = false,
}: PortalWorkbenchAppProps) {
  const persona = ROLE_PERSONAS[rolePreset];

  const [currentPath, setCurrentPath] = useState(initialPath || '/');
  const [activeSurface, setActiveSurface] = useState<FrontendSurface>(
    initialPath.startsWith('/admin') ? 'admin' : 'workbench',
  );
  const [theme, setTheme] = useState<ResolvedTheme>(initialTheme);
  const [orgId, setOrgId] = useState(initialOrgId);
  const [teamId, setTeamId] = useState<string | null>(initialTeamId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(initialCommandPaletteOpen);
  const [assistantOpen, setAssistantOpen] = useState(initialAssistantOpen);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(initialWorkId);
  const [selectedWorkTab, setSelectedWorkTab] = useState<WorkDetailTabKey>(initialWorkTab);
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(initialExecutionId);
  const [traceWorkFilter, setTraceWorkFilter] = useState(initialTraceFilter);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(initialTraceId);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [windowMobile, setWindowMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  // Live stateful Xinghe Tech dataset across all 7 plugins
  const [allPortalWorks, setAllPortalWorks] = useState<readonly WorkbenchWorkSummary[]>(() => [...XINGHE_PORTAL_WORKS]);
  const [allDetailedWorks, setAllDetailedWorks] = useState<readonly DetailedWorkModel[]>(() => [
    ...XINGHE_DETAILED_WORKS,
  ]);
  const [allTodos, setAllTodos] = useState<readonly TodoItem[]>(() => [...XINGHE_INITIAL_TODOS]);
  const [allNotifications, setAllNotifications] = useState<readonly NotificationItem[]>(() => [
    ...XINGHE_INITIAL_NOTIFICATIONS,
  ]);
  const [allExecutions, setAllExecutions] = useState<readonly ExecutionDetailModel[]>(() => [...XINGHE_EXECUTIONS]);
  const [allDispatchQueue, setAllDispatchQueue] = useState<readonly DispatchQueueItem[]>(() => [
    ...XINGHE_DISPATCH_QUEUE,
  ]);
  const [allBudgetReleases, setAllBudgetReleases] = useState<readonly BudgetReleaseRequestItem[]>(() => [
    ...XINGHE_BUDGET_RELEASES,
  ]);
  const [allDrifts, setAllDrifts] = useState<readonly SpecDriftFindingView[]>(() => [...XINGHE_SPEC_DRIFT_FINDINGS]);
  const [allGuidelines, setAllGuidelines] = useState<readonly OrgGuidelineView[]>(() => [...XINGHE_ORG_GUIDELINES]);
  const [allRepoSettings, setAllRepoSettings] = useState<readonly RepoSettingView[]>(() => [...XINGHE_REPO_SETTINGS]);
  const [allMemberMachines, setAllMemberMachines] = useState<readonly MemberMachineItem[]>(() => [
    ...XINGHE_MEMBER_OWNED_MACHINES,
  ]);
  const [allEnvTemplates, setAllEnvTemplates] = useState<readonly EnvTemplateAdminItem[]>(() => [
    ...XINGHE_ENV_TEMPLATES,
  ]);
  const [allWorkFeedbacks, setAllWorkFeedbacks] = useState<readonly WorkFeedbackRecord[]>(() => [
    ...XINGHE_INITIAL_WORK_FEEDBACKS,
  ]);
  const [backupReport, setBackupReport] = useState<PlatformBackupHealthReport>(() => XINGHE_PLATFORM_BACKUP_REPORT);
  const [recentSearch, setRecentSearch] = useState<RecentSearchSummary>(() => ({
    recentQueries: [...XINGHE_INITIAL_RECENT_SEARCH.recentQueries],
    recentVisits: [...XINGHE_INITIAL_RECENT_SEARCH.recentVisits],
  }));

  const isMobile = mobileViewport ?? windowMobile;

  useEffect(() => {
    if (mobileViewport !== undefined || typeof window === 'undefined') return;
    const onResize = () => setWindowMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileViewport]);

  // Global ⌘K / Ctrl+K shortcut opens B18 Command Palette
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setCommandPaletteOpen(false);
        setAssistantOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeOrgScope = useMemo(
    () =>
      XINGHE_PORTAL_SCOPES.workbenchScopes.find((o) => o.orgId === orgId) ?? XINGHE_PORTAL_SCOPES.workbenchScopes[0],
    [orgId],
  );
  const activeTeamScope = useMemo(
    () => activeOrgScope?.teams.find((t) => t.teamId === teamId) ?? null,
    [activeOrgScope, teamId],
  );

  const activeScopeRoleSummary = useMemo(() => {
    if (rolePreset !== 'team_lead') return persona.roleSummary;
    if (activeTeamScope) return formatRoleListZh(activeTeamScope.roles);
    if (activeOrgScope && activeOrgScope.orgRoles.length > 0) return formatRoleListZh(activeOrgScope.orgRoles);
    return persona.roleSummary;
  }, [rolePreset, persona.roleSummary, activeOrgScope, activeTeamScope]);

  const orgName = activeOrgScope?.name ?? '星河科技';
  const teamName = activeTeamScope?.name ?? '全部团队';

  // Scoped Entry Workbench snapshot
  const scopedState = useMemo<WorkbenchStateSnapshot>(() => {
    const works = allPortalWorks.filter((w) => w.orgId === orgId && (teamId === null || w.teamId === teamId));
    const scopedWorkIds = new Set(works.map((w) => w.id));
    const allWorkIdsByOrg = new Set(allPortalWorks.filter((w) => w.orgId === orgId).map((w) => w.id));

    const todos = allTodos.filter((t) => t.orgId === orgId && (teamId === null || t.teamId === teamId));
    const notifications = allNotifications.filter((n) => {
      if (n.orgId !== orgId) return false;
      if (teamId === null) return true;
      if (!n.workId || !allWorkIdsByOrg.has(n.workId)) return true;
      return scopedWorkIds.has(n.workId);
    });
    const nodes = XINGHE_PORTAL_NODES.filter(
      (node) => node.orgId === orgId && (teamId === null || node.teamIds.includes(teamId)),
    );
    const repos = XINGHE_PORTAL_REPOS.filter((repo) => repo.orgId === orgId);
    const searchCorpus = XINGHE_SEARCH_CORPUS.filter((item) => item.orgId === orgId);

    return {
      orgId,
      orgName,
      teamId,
      teamName,
      works,
      todos,
      notifications,
      nodes,
      repos,
      searchCorpus,
      recentSearch,
    };
  }, [orgId, teamId, orgName, teamName, allPortalWorks, allTodos, allNotifications, recentSearch]);

  // Scoped Orchestration snapshot (B3/B4/B5/B6/C1)
  const scopedOrchestration = useMemo<OrchestrationStateSnapshot>(
    () => ({
      orgId,
      orgName,
      teamId,
      teamName,
      works: allDetailedWorks.filter((w) => w.orgId === orgId && (teamId === null || w.teamId === teamId)),
      executions: allExecutions.filter((e) => e.orgId === orgId && (teamId === null || e.teamId === teamId)),
      dispatchQueue: allDispatchQueue.filter((q) => q.orgId === orgId && (teamId === null || q.teamId === teamId)),
      budgetReleases: allBudgetReleases.filter((b) => b.orgId === orgId && (teamId === null || b.teamId === teamId)),
      escalations: XINGHE_ESCALATIONS.filter((e) => e.orgId === orgId && (teamId === null || e.teamId === teamId)),
      teamBacklogs: XINGHE_TEAM_BACKLOGS.filter((b) => b.orgId === orgId && (teamId === null || b.teamId === teamId)),
    }),
    [orgId, orgName, teamId, teamName, allDetailedWorks, allExecutions, allDispatchQueue, allBudgetReleases],
  );

  // Scoped Spec snapshot (B8)
  const scopedSpec = useMemo<SpecWebStateSnapshot>(
    () => ({
      orgId,
      orgName,
      requirements: XINGHE_CURRENT_REQUIREMENTS,
      drifts: allDrifts,
    }),
    [orgId, orgName, allDrifts],
  );

  // Scoped Knowledge snapshot (B9/B10)
  const scopedKnowledge = useMemo<KnowledgeWebStateSnapshot>(
    () => ({
      orgId,
      orgName,
      orgMaxAutonomyLevel: 'L2',
      guidelines: allGuidelines,
      processTemplates: XINGHE_PROCESS_TEMPLATES,
      specTemplates: XINGHE_SPEC_TEMPLATES,
      fasfiles: XINGHE_FASFILE_CACHES,
      repoSettings: allRepoSettings,
    }),
    [orgId, orgName, allGuidelines, allRepoSettings],
  );

  // Scoped Insight Traces snapshot (C2)
  const scopedInsight = useMemo<InsightTracesStateSnapshot>(
    () => ({
      orgId,
      orgName,
      teamId,
      teamName,
      traces: XINGHE_OBSERVABLE_TRACES.filter((t) => t.orgId === orgId && (teamId === null || t.teamId === teamId)),
    }),
    [orgId, orgName, teamId, teamName],
  );

  // Scoped Environment Nodes snapshot (C3)
  const scopedEnvironment = useMemo<EnvironmentNodesStateSnapshot>(
    () => ({
      orgId,
      orgName,
      teamId,
      teamName,
      versionPolicy: XINGHE_NODE_VERSION_POLICY,
      nodes: XINGHE_MANAGED_NODES.filter((n) => n.orgId === orgId && (teamId === null || n.teamIds.includes(teamId))),
    }),
    [orgId, orgName, teamId, teamName],
  );

  const navigate = useCallback(
    (nextPath: string) => {
      const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
      setCurrentPath(normalized);
      setActiveSurface(normalized.startsWith('/admin') ? 'admin' : 'workbench');
      setDrawerOpen(false);
      if (syncBrowserUrl && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const querySuffix = params.toString() ? `?${params.toString()}` : '';
        window.history.replaceState(null, '', `${normalized}${querySuffix}`);
      }
    },
    [syncBrowserUrl],
  );

  const handleSelectScope = useCallback(
    (nextOrgId: string, nextTeamId: string | null) => {
      setOrgId(nextOrgId);
      setTeamId(nextTeamId);
      if (syncBrowserUrl && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        params.set('org', nextOrgId);
        if (nextTeamId) {
          params.set('team', nextTeamId);
        } else {
          params.delete('team');
        }
        window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
      }
    },
    [syncBrowserUrl],
  );

  const actions = useMemo<WorkbenchActions>(
    () => ({
      resolveTodo: ({ todoId, selectedOptionId, freeTextAnswer, adoptedRecommendation }) => {
        const now = new Date().toISOString();
        setAllTodos((prev) =>
          prev.map((todo) => {
            if (todo.id !== todoId || todo.status !== 'pending') return todo;
            const chosenOption = todo.decisionCard.options.find((opt) => opt.id === selectedOptionId);
            return {
              ...todo,
              status: 'completed',
              resolvedBy: persona.memberId,
              resolvedByName: persona.displayName,
              resolvedChannel: 'workbench',
              resolvedAt: now,
              resolutionPayload: {
                ...(selectedOptionId ? { selectedOptionId } : {}),
                ...(chosenOption ? { selectedLabel: chosenOption.label } : {}),
                ...(freeTextAnswer ? { freeTextAnswer } : {}),
                adoptedRecommendation,
              },
              updatedAt: now,
              version: todo.version + 1,
            };
          }),
        );
        setNoticeBanner(
          adoptedRecommendation
            ? `已采纳推荐项并同步回写飞书卡片与外部工单（处理人：${persona.displayName}）`
            : `已提交待办决策并同步回写飞书卡片与外部工单（处理人：${persona.displayName}）`,
        );
      },
      markNotificationRead: (notificationId) => {
        const now = new Date().toISOString();
        setAllNotifications((prev) =>
          prev.map((n) => (n.id === notificationId && n.readAt === null ? { ...n, readAt: now } : n)),
        );
      },
      markAllNotificationsRead: () => {
        const now = new Date().toISOString();
        setAllNotifications((prev) =>
          prev.map((n) => (n.orgId === orgId && n.readAt === null ? { ...n, readAt: now } : n)),
        );
      },
      toggleNotificationSaved: (notificationId) => {
        const now = new Date().toISOString();
        setAllNotifications((prev) =>
          prev.map((n) => (n.id === notificationId ? { ...n, savedAt: n.savedAt ? null : now } : n)),
        );
      },
      recordSearchQuery: (queryText) => {
        const trimmed = queryText.trim();
        if (!trimmed) return;
        const now = new Date().toISOString();
        setRecentSearch((prev) => ({
          ...prev,
          recentQueries: [
            {
              id: `ush_q_${Date.now()}`,
              orgId,
              memberId: persona.memberId,
              kind: 'query' as const,
              queryText: trimmed,
              entityType: null,
              entityId: null,
              entityTitle: null,
              createdAt: now,
            },
            ...prev.recentQueries.filter((q) => q.queryText !== trimmed),
          ].slice(0, 8),
        }));
      },
      recordEntityVisit: (entityType: SearchEntityType, entityId: string, title: string) => {
        const now = new Date().toISOString();
        setRecentSearch((prev) => ({
          ...prev,
          recentVisits: [
            {
              id: `ush_v_${Date.now()}`,
              orgId,
              memberId: persona.memberId,
              kind: 'visit' as const,
              queryText: null,
              entityType,
              entityId,
              entityTitle: title,
              createdAt: now,
            },
            ...prev.recentVisits.filter((v) => v.entityId !== entityId),
          ].slice(0, 8),
        }));
      },
    }),
    [orgId, persona.displayName, persona.memberId],
  );

  const orchestrationActions = useMemo<OrchestrationActions>(
    () => ({
      onOpenWorkDetail: (workId, tab = 'spec') => {
        setSelectedWorkId(workId);
        setSelectedWorkTab(tab);
        navigate('/works/detail');
      },
      onOpenExecutionDetail: (executionId) => {
        setSelectedExecutionId(executionId);
        navigate('/executions/detail');
      },
      onOpenTraceForWork: (workKey, traceId) => {
        setTraceWorkFilter(workKey);
        setSelectedTraceId(traceId ?? null);
        navigate('/admin/traces');
      },
      onAnswerWaitingInput: (executionId, answerText) => {
        setAllExecutions((prev) =>
          prev.map((exec) => {
            if (exec.id !== executionId) return exec;
            return {
              ...exec,
              status: 'running',
              steps: exec.steps.map((s) => (s.status === 'waiting_input' ? { ...s, status: 'completed' } : s)),
              logs: [
                ...exec.logs,
                {
                  id: `log_ans_${Date.now()}`,
                  timestamp: '10:35:00',
                  level: 'info',
                  stepName: '等待业务边界澄清回答',
                  message: `已收到 ${persona.displayName} 的回答：「${answerText}」，恢复执行并同步回写飞书与工单`,
                },
              ],
            };
          }),
        );
        setNoticeBanner(`已提交澄清回答并恢复执行，结论同步回写飞书卡片与工单。`);
      },
      onInterveneExecution: (executionId, action, note) => {
        const labels = {
          pause: '已暂停执行',
          resume: '已恢复执行',
          takeover: '已转入人工接管模式',
          cancel: '已取消执行（不提供重试）',
          add_instruction: `已注入补充指示：${note ?? ''}`,
        } as const;
        setAllExecutions((prev) =>
          prev.map((exec) => {
            if (exec.id !== executionId) return exec;
            const nextStatus = action === 'cancel' ? 'cancelled' : exec.status;
            return {
              ...exec,
              status: nextStatus,
              ...(action === 'cancel' ? { cancelReason: `${persona.displayName} 在工作台手动取消了该执行。` } : {}),
              logs: [
                ...exec.logs,
                {
                  id: `log_int_${Date.now()}`,
                  timestamp: '10:36:12',
                  level: action === 'cancel' ? 'warn' : 'info',
                  stepName: '人工介入',
                  message: `${persona.displayName} 触发「${labels[action]}」（已写入治理审计）`,
                },
              ],
            };
          }),
        );
        setNoticeBanner(`${labels[action]}（操作人：${persona.displayName}，已写入审计）`);
      },
      onReleaseQueueItem: (queueItemId) => {
        setAllDispatchQueue((prev) =>
          prev.map((item) => (item.id === queueItemId ? { ...item, released: true } : item)),
        );
        setNoticeBanner(`已由 ${persona.displayName} 放行优先调度（已写入治理审计）。`);
      },
      onReorderQueueItem: (queueItemId, direction) => {
        setAllDispatchQueue((prev) => {
          const idx = prev.findIndex((item) => item.id === queueItemId);
          if (idx === -1) return prev;
          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= prev.length) return prev;
          const copy = [...prev];
          const [moved] = copy.splice(idx, 1);
          copy.splice(targetIdx, 0, moved!);
          return copy;
        });
        setNoticeBanner(`已调整待调度队列顺序（操作人：${persona.displayName}，已写入治理审计）。`);
      },
      onDecideBudgetRelease: (releaseId, decision) => {
        setAllBudgetReleases((prev) =>
          prev.map((item) => (item.id === releaseId ? { ...item, status: decision } : item)),
        );
        setNoticeBanner(
          decision === 'approved'
            ? `已由 ${persona.displayName} 批准超预算强制上限放行（已写入治理审计）。`
            : `已由 ${persona.displayName} 拒绝超预算放行，任务将自动降级或保持挂起。`,
        );
      },
      onAuditDataRefRead: (workId, refId) => {
        setNoticeBanner(`已校验权限并记录数据引用 ${refId}（工作 ${workId}）的访问审计。`);
      },
      onSubmitWorkFeedback: (workId, rating, comment) => {
        const now = new Date().toISOString();
        const targetWork = allDetailedWorks.find((w) => w.id === workId);
        const targetTeamId = targetWork?.teamId ?? XINGHE_USAGE_TEAM_IDS.product;
        setAllDetailedWorks((prev) =>
          prev.map((w) =>
            w.id === workId
              ? {
                  ...w,
                  feedback: {
                    rating,
                    comment: comment || null,
                    submittedBy: persona.displayName,
                    submittedAt: now,
                  },
                }
              : w,
          ),
        );
        setAllWorkFeedbacks((prev) => {
          const rest = prev.filter((f) => !(f.workId === workId && f.memberId === persona.memberId));
          return [
            {
              id: `wfb_${Date.now()}`,
              orgId,
              teamId: targetTeamId,
              workId,
              memberId: persona.memberId,
              rating,
              comment: comment || null,
              createdAt: now,
              updatedAt: now,
              createdBy: persona.memberId,
              version: 1,
            },
            ...rest,
          ];
        });
        setNoticeBanner(
          `已提交工作反馈（${rating === 'satisfied' ? '满意' : '不满意'}）：仅枚举评分已写入 product_event，备注仅用于洞察汇总与复盘。`,
        );
      },
    }),
    [allDetailedWorks, navigate, orgId, persona.displayName, persona.memberId],
  );

  const handleCreateWorkSubmit = useCallback(
    (values: CreateWorkFormValues) => {
      const seq = allDetailedWorks.length + 1055;
      const key = `SF-${String(seq)}`;
      const workId = `wrk_01J0XINGHE${String(Date.now()).slice(-14)}`;
      const newSummary: WorkbenchWorkSummary = {
        id: workId,
        key,
        orgId,
        teamId: values.teamId,
        teamName: values.teamName,
        title: values.title,
        repository: values.repo,
        triggerMemberName: persona.displayName,
        status: 'specifying',
        autonomyLevel: values.autonomyLevel,
        lastExecutionFailed: false,
        activeDurationMs: 0,
      };
      const newDetailed: DetailedWorkModel = {
        id: workId,
        key,
        orgId,
        teamId: values.teamId,
        teamName: values.teamName,
        repository: values.repo,
        sourceChannel: '工作台发起',
        title: values.title,
        summary: values.goal,
        status: 'specifying',
        autonomyLevel: values.autonomyLevel,
        triggerMemberName: persona.displayName,
        lastExecutionFailed: false,
        activeDurationMs: 0,
        latestExecutionId: '',
        latestTraceId: '',
        specPrs: [],
        planSteps: [],
        reviewPrs: [],
      };
      setAllPortalWorks((prev) => [newSummary, ...prev]);
      setAllDetailedWorks((prev) => [newDetailed, ...prev]);
      setNoticeBanner(`已发起工作 ${key}「${values.title}」（触发人：${persona.displayName}，已签发不可变授权记录）。`);
    },
    [allDetailedWorks.length, orgId, persona.displayName],
  );

  const handleCreateDriftFixWork = useCallback(
    (drift: SpecDriftFindingView) => {
      const fixKey = `SF-FIX-${drift.id.slice(-4)}`;
      setAllDrifts((prev) =>
        prev.map((d) => (d.id === drift.id ? { ...d, status: 'work_created', fixWorkId: fixKey } : d)),
      );
      setNoticeBanner(`已确认发起漂移修正工作 ${fixKey}（仓库：${drift.repo}，操作人：${persona.displayName}）。`);
    },
    [persona.displayName],
  );

  // Refs allow the plugin registry to stay stable while reading up-to-date React state
  const stateRef = useRef(scopedState);
  stateRef.current = scopedState;
  const orchStateRef = useRef(scopedOrchestration);
  orchStateRef.current = scopedOrchestration;
  const insightStateRef = useRef(scopedInsight);
  insightStateRef.current = scopedInsight;
  const envStateRef = useRef(scopedEnvironment);
  envStateRef.current = scopedEnvironment;
  const specStateRef = useRef(scopedSpec);
  specStateRef.current = scopedSpec;
  const knowledgeStateRef = useRef(scopedKnowledge);
  knowledgeStateRef.current = scopedKnowledge;
  const memberMachinesRef = useRef(allMemberMachines);
  memberMachinesRef.current = allMemberMachines;
  const envTemplatesRef = useRef(allEnvTemplates);
  envTemplatesRef.current = allEnvTemplates;
  const backupReportRef = useRef(backupReport);
  backupReportRef.current = backupReport;
  const settingsMetaRef = useRef({ orgName, memberEmail: persona.email, roleSummary: activeScopeRoleSummary });
  settingsMetaRef.current = { orgName, memberEmail: persona.email, roleSummary: activeScopeRoleSummary };
  const createWorkSubmitRef = useRef(handleCreateWorkSubmit);
  createWorkSubmitRef.current = handleCreateWorkSubmit;
  const createDriftFixRef = useRef(handleCreateDriftFixWork);
  createDriftFixRef.current = handleCreateDriftFixWork;
  const searchQueryRef = useRef(searchQuery);
  searchQueryRef.current = searchQuery;
  const selectedWorkIdRef = useRef(selectedWorkId);
  selectedWorkIdRef.current = selectedWorkId;
  const selectedWorkTabRef = useRef(selectedWorkTab);
  selectedWorkTabRef.current = selectedWorkTab;
  const selectedExecutionIdRef = useRef(selectedExecutionId);
  selectedExecutionIdRef.current = selectedExecutionId;
  const traceWorkFilterRef = useRef(traceWorkFilter);
  traceWorkFilterRef.current = traceWorkFilter;
  const selectedTraceIdRef = useRef(selectedTraceId);
  selectedTraceIdRef.current = selectedTraceId;
  const personalInsightScope = useMemo<{
    readonly scopeMode: 'member' | 'team' | 'organization';
    readonly allowedTeamIds: readonly string[] | null;
    readonly scopeLabel: string;
  }>(() => {
    if (rolePreset === 'org_admin') {
      return {
        scopeMode: 'organization',
        allowedTeamIds: teamId ? [teamId] : null,
        scopeLabel: teamName,
      };
    }
    if (rolePreset === 'team_lead') {
      return {
        scopeMode: 'team',
        allowedTeamIds: [XINGHE_USAGE_TEAM_IDS.product],
        scopeLabel: '业务研发组',
      };
    }
    if (rolePreset === 'security_admin') {
      return {
        scopeMode: 'member',
        allowedTeamIds: [XINGHE_USAGE_TEAM_IDS.security],
        scopeLabel: '质量与安全组',
      };
    }
    if (rolePreset === 'viewer') {
      return {
        scopeMode: 'member',
        allowedTeamIds: [XINGHE_USAGE_TEAM_IDS.infra],
        scopeLabel: '基础设施与运维组',
      };
    }
    return {
      scopeMode: 'member',
      allowedTeamIds: [XINGHE_USAGE_TEAM_IDS.product],
      scopeLabel: '业务研发组',
    };
  }, [rolePreset, teamId, teamName]);

  const personalInsightScopeRef = useRef(personalInsightScope);
  personalInsightScopeRef.current = personalInsightScope;
  const workFeedbacksRef = useRef(allWorkFeedbacks);
  workFeedbacksRef.current = allWorkFeedbacks;
  const orgNameRef = useRef(orgName);
  orgNameRef.current = orgName;

  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const orchActionsRef = useRef(orchestrationActions);
  orchActionsRef.current = orchestrationActions;

  const registry = useMemo(() => {
    const stableActions: WorkbenchActions = {
      resolveTodo: (input) => actionsRef.current.resolveTodo(input),
      markNotificationRead: (id) => actionsRef.current.markNotificationRead(id),
      markAllNotificationsRead: () => actionsRef.current.markAllNotificationsRead(),
      toggleNotificationSaved: (id) => actionsRef.current.toggleNotificationSaved(id),
      recordSearchQuery: (q) => actionsRef.current.recordSearchQuery(q),
      recordEntityVisit: (t, id, title) => actionsRef.current.recordEntityVisit(t, id, title),
    };

    const stableOrchActions: OrchestrationActions = {
      onOpenWorkDetail: (id, tab) => orchActionsRef.current.onOpenWorkDetail(id, tab),
      onOpenExecutionDetail: (id) => orchActionsRef.current.onOpenExecutionDetail(id),
      onOpenTraceForWork: (workKey, traceId) => orchActionsRef.current.onOpenTraceForWork(workKey, traceId),
      onAnswerWaitingInput: (id, ans) => orchActionsRef.current.onAnswerWaitingInput(id, ans),
      onInterveneExecution: (id, act, note) => orchActionsRef.current.onInterveneExecution(id, act, note),
      onReleaseQueueItem: (id) => orchActionsRef.current.onReleaseQueueItem(id),
      onReorderQueueItem: (id, dir) => orchActionsRef.current.onReorderQueueItem?.(id, dir),
      onDecideBudgetRelease: (id, dec) => orchActionsRef.current.onDecideBudgetRelease?.(id, dec),
      onAuditDataRefRead: (wId, rId) => orchActionsRef.current.onAuditDataRefRead(wId, rId),
      onSubmitWorkFeedback: (wId, rating, comment) =>
        orchActionsRef.current.onSubmitWorkFeedback?.(wId, rating, comment),
    };

    const entryPlugin = createEntryWebPlugin({
      getState: () => stateRef.current,
      actions: stableActions,
      getInitialSearchQuery: () => searchQueryRef.current,
    });

    const identityPlugin = createIdentityWebPlugin({
      getAboutData: () => XINGHE_ABOUT_DATA,
      getSettingsMeta: () => settingsMetaRef.current,
      getPlatformBackupsProps: () => ({
        report: backupReportRef.current,
        onUpdateWalHealth: (healthy) => {
          setBackupReport((prev) => ({
            ...prev,
            alertLevel: healthy ? 'ok' : 'critical',
            alerts: healthy
              ? []
              : [
                  'WAL 连续归档失败（已失败 3 次），存在 RPO 漂移风险，请立即核查 Barman Cloud 与 SeaweedFS SSE-S3 连通性',
                ],
            status: {
              ...prev.status,
              walArchiveHealthy: healthy,
              walArchiveFailedCount: healthy ? 0 : 3,
              updatedAt: new Date().toISOString(),
            },
          }));
        },
      }),
      onToggleTheme: () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light')),
      onLogout: () => setNoticeBanner('已触发退出登录流程（仅撤销当前 OIDC 浏览器会话，不影响已签发 PAT 与客户端）。'),
    });

    const orchestrationPlugin = createOrchestrationWebPlugin({
      getState: () => orchStateRef.current,
      actions: stableOrchActions,
      getSelectedWorkId: () => selectedWorkIdRef.current,
      getSelectedWorkTab: () => selectedWorkTabRef.current,
      getSelectedExecutionId: () => selectedExecutionIdRef.current,
      ...(subscribeExecutionEvents ? { subscribeExecutionEvents } : {}),
      ...(sseStreamUrl ? { sseStreamUrl } : {}),
      getCreateWorkRepos: () =>
        knowledgeStateRef.current.repoSettings.map((r) => ({
          repo: r.repo,
          defaultProcessKey: r.defaultProcessTemplateKey,
          defaultAutonomyLevel: r.autonomyLevel,
        })),
      onCreateWorkSubmit: (values) => createWorkSubmitRef.current(values),
      getProactiveProps: () => ({
        onAuditNotice: (msg) => setNoticeBanner(msg),
        onConvertObservationToWork: (obs, createdKey) => {
          const workId = `wrk_pro_${Date.now()}`;
          setAllPortalWorks((prev) => [
            {
              id: workId,
              key: createdKey,
              orgId,
              teamId: 'tem_01J0XINGHE0000000000000002',
              teamName: '业务研发组',
              title: obs.title,
              repository: obs.repository,
              triggerMemberName: persona.displayName,
              status: 'specifying',
              autonomyLevel: 'L2',
              lastExecutionFailed: false,
              activeDurationMs: 0,
            },
            ...prev,
          ]);
        },
      }),
      getMergeRulesProps: () => ({
        onAuditNotice: (msg) => setNoticeBanner(msg),
      }),
    });

    const insightPlugin = createInsightWebPlugin({
      getState: () => insightStateRef.current,
      actions: {
        onOpenWorkDetail: (workId) => orchActionsRef.current.onOpenWorkDetail(workId, 'review'),
        onOpenExecutionDetail: (executionId) => orchActionsRef.current.onOpenExecutionDetail(executionId),
      },
      getInitialWorkFilter: () => traceWorkFilterRef.current,
      getInitialTraceId: () => selectedTraceIdRef.current,
      getUsageInsightsProps: () => ({
        feedbacks: workFeedbacksRef.current,
      }),
      getPersonalAnalyticsProps: () => ({
        orgName: orgNameRef.current,
        scopeMode: personalInsightScopeRef.current.scopeMode,
        allowedTeamIds: personalInsightScopeRef.current.allowedTeamIds,
        scopeLabel: personalInsightScopeRef.current.scopeLabel,
        attributionRows: XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
        feedbacks: workFeedbacksRef.current,
      }),
      getPersonalCostsProps: () => ({
        orgName: orgNameRef.current,
        scopeMode: personalInsightScopeRef.current.scopeMode,
        allowedTeamIds: personalInsightScopeRef.current.allowedTeamIds,
        scopeLabel: personalInsightScopeRef.current.scopeLabel,
        attributionRows: XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
      }),
      getPersonalActivityProps: () => ({
        orgName: orgNameRef.current,
        scopeMode: personalInsightScopeRef.current.scopeMode,
        allowedTeamIds: personalInsightScopeRef.current.allowedTeamIds,
        scopeLabel: personalInsightScopeRef.current.scopeLabel,
        attributionRows: XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
        feedbacks: workFeedbacksRef.current,
      }),
    });

    const environmentPlugin = createEnvironmentWebPlugin({
      getState: () => envStateRef.current,
      getMemberMachines: () => memberMachinesRef.current,
      getEnvTemplates: () => envTemplatesRef.current,
      onBumpEnvTemplateVersion: (templateId) => {
        setAllEnvTemplates((prev) =>
          prev.map((t) =>
            t.id === templateId ? { ...t, version: t.version + 1, updatedAt: new Date().toISOString() } : t,
          ),
        );
      },
      onUpdateMemberMachine: (nodeId, patch) => {
        setAllMemberMachines((prev) =>
          prev.map((m) =>
            m.nodeId === nodeId
              ? { ...m, servedTeams: patch.servedTeams, enabledCallModes: patch.enabledCallModes }
              : m,
          ),
        );
      },
    });

    const specPlugin = createSpecWebPlugin({
      getState: () => specStateRef.current,
      actions: {
        createDriftFixWork: (drift) => createDriftFixRef.current(drift),
      },
    });

    const knowledgePlugin = createKnowledgeWebPlugin({
      getState: () => knowledgeStateRef.current,
      actions: {
        saveGuideline: (g) => {
          setAllGuidelines((prev) => [
            {
              id: `ogl_${Date.now()}`,
              slug: `custom-${Date.now()}`,
              title: g.title,
              category: g.category,
              contentMarkdown: g.contentMarkdown,
              updatedAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        },
        updateRepoSetting: (next) => {
          setAllRepoSettings((prev) =>
            prev.map((r) =>
              r.repo === next.repo
                ? {
                    ...r,
                    defaultProcessTemplateKey: next.defaultProcessTemplateKey,
                    defaultEnvTemplateName: next.defaultEnvTemplateName,
                    autonomyLevel: next.autonomyLevel,
                    updatedAt: new Date().toISOString(),
                  }
                : r,
            ),
          );
        },
      },
    });

    const portalCorePlugin = createFrontendPlugin({
      id: 'fasrun.portal.core',
      displayName: 'Fasrun 帆驭门户内置扩展',
      version: '0.1.0',
      isBuiltIn: true,
      extensions: [
        createNavItemExtension({
          id: 'portal.nav.specimen',
          surface: 'workbench',
          group: 'footer',
          label: '组件样张',
          path: '/specimen',
          order: 95,
          requiredPermissions: [],
        }),
        createPageExtension({
          id: 'portal.page.specimen',
          surface: 'workbench',
          path: '/specimen',
          title: '组件样张',
          requiredPermissions: [],
          render: (ctx) => <UiSpecimenPage initialTheme={ctx.theme} />,
        }),
      ],
    });

    const governancePlugin = createGovernanceWebPlugin({
      getPluginsProps: () => ({
        onAuditNotice: (msg) => setNoticeBanner(msg),
      }),
    });
    const connectPlugin = createConnectWebPlugin();

    return createFrontendAppRegistry([
      entryPlugin,
      identityPlugin,
      orchestrationPlugin,
      insightPlugin,
      environmentPlugin,
      specPlugin,
      knowledgePlugin,
      governancePlugin,
      connectPlugin,
      portalCorePlugin,
    ]);
  }, [subscribeExecutionEvents, sseStreamUrl]);

  const ctx: FrontendRuntimeContext = {
    orgId,
    teamId,
    memberId: persona.memberId,
    memberDisplayName: persona.displayName,
    effectivePermissions: persona.permissions,
    hasTeamRole: persona.hasTeamRole,
    theme,
    currentPath,
    hasPermission: (permission) => persona.permissions.has(permission),
    navigate,
  };

  const visibleNavItems = registry.getVisibleNavItems(activeSurface, persona.permissions);
  const adminNavItems = registry.getVisibleNavItems('admin', persona.permissions);
  const platformNavItems = activeSurface === 'admin' ? registry.getVisiblePlatformNavItems(persona.permissions) : [];
  const mainNavItems = visibleNavItems.filter((item) => item.group === 'main');
  const insightsNavItems = visibleNavItems.filter((item) => item.group === 'insights');
  const libraryNavItems = visibleNavItems.filter((item) => item.group === 'library');
  const footerNavItems = visibleNavItems.filter((item) => item.group === 'footer');

  const showAdminEntry = registry.canAccessAdminConsole(persona.permissions) && adminNavItems.length > 0;
  const showBackupAlertStrip =
    activeSurface === 'admin' &&
    persona.permissions.has('platform.backup_view') &&
    (backupReport.alertLevel === 'critical' || !backupReport.status.walArchiveHealthy);
  const showCreateWork = registry.canShowCreateWorkAction(persona.permissions);
  const showStatusBar = registry.canShowGlobalStatusBar(persona.permissions, persona.hasTeamRole);
  const resolution = registry.resolvePage(currentPath, persona.permissions);

  const pendingTodoCount = scopedState.todos.filter((t) => t.status === 'pending').length;
  const unreadNotificationCount = scopedState.notifications.filter((n) => n.readAt === null).length;
  const activeWorkCount = scopedState.works.filter((w) => w.status !== 'completed' && w.status !== 'cancelled').length;
  const onlineNodeCount = scopedState.nodes.filter((n) => n.status === 'online' || n.status === 'busy').length;

  const currentPageTitle = resolution.status === 'ok' ? resolution.page.title : '个人工作台';

  const handleCreateWork = () => {
    navigate('/works/new');
  };

  const renderNavButton = (item: (typeof visibleNavItems)[number]) => {
    const badge = item.badgeCount?.(ctx);
    const active =
      currentPath === item.path ||
      (item.path === '/works' && (currentPath === '/works/detail' || currentPath === '/executions/detail'));
    return (
      <li key={item.id}>
        <button
          type="button"
          data-nav-item-id={item.id}
          data-testid={`nav-item-${item.id}`}
          aria-current={active ? 'page' : undefined}
          onClick={() => navigate(item.path)}
          style={{
            width: '100%',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '8px 12px',
            border: 'none',
            borderLeft: active ? '3px solid var(--fasrun-color-accent)' : '3px solid transparent',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: active ? 'var(--fasrun-color-surface-elevated)' : 'transparent',
            color: active ? 'var(--fasrun-color-text-primary)' : 'var(--fasrun-color-text-secondary)',
            fontWeight: active ? 600 : 500,
            fontSize: '13px',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span>{item.label}</span>
          {badge !== undefined && badge > 0 ? (
            <span
              data-testid={`nav-badge-${item.id}`}
              style={{
                padding: '1px 7px',
                borderRadius: 'var(--fasrun-radius-full)',
                backgroundColor:
                  item.id === 'entry.nav.todos' ? 'var(--fasrun-color-warning-bg)' : 'var(--fasrun-color-info-bg)',
                color: item.id === 'entry.nav.todos' ? 'var(--fasrun-color-warning)' : 'var(--fasrun-color-info)',
                fontSize: '11px',
                fontWeight: 700,
              }}
            >
              <TabularNumber value={badge} />
            </span>
          ) : badge === 0 ? (
            <span
              data-testid={`nav-badge-${item.id}`}
              style={{
                padding: '1px 7px',
                borderRadius: 'var(--fasrun-radius-full)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                color: 'var(--fasrun-color-text-muted)',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              <TabularNumber value={0} />
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  const sidebarContent = (
    <div
      style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between', gap: '16px' }}
    >
      <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
        <nav aria-label={activeSurface === 'admin' ? '管理控制台导航' : '个人工作台导航'}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 600,
              color: 'var(--fasrun-color-text-muted)',
              padding: '0 12px 6px',
              letterSpacing: '0.04em',
            }}
          >
            {activeSurface === 'admin' ? '管理控制台' : '个人工作台'}
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
            {mainNavItems.map(renderNavButton)}
          </ul>
        </nav>

        {insightsNavItems.length > 0 ? (
          <nav aria-label="洞察导航" data-testid="sidebar-insights-nav">
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--fasrun-color-text-muted)',
                padding: '0 12px 6px',
                letterSpacing: '0.04em',
              }}
            >
              洞察
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
              {insightsNavItems.map(renderNavButton)}
            </ul>
          </nav>
        ) : null}

        {libraryNavItems.length > 0 ? (
          <nav aria-label="库导航" data-testid="sidebar-library-nav">
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--fasrun-color-text-muted)',
                padding: '0 12px 6px',
                letterSpacing: '0.04em',
              }}
            >
              库
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
              {libraryNavItems.map(renderNavButton)}
            </ul>
          </nav>
        ) : null}

        {platformNavItems.length > 0 ? (
          <nav
            aria-label="平台设置二级导航"
            data-testid="sidebar-platform-nav"
            style={{
              paddingTop: 'var(--fasrun-space-3)',
              borderTop: '1px solid var(--fasrun-color-border)',
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--fasrun-color-text-muted)',
                padding: '0 12px 6px',
                letterSpacing: '0.04em',
              }}
            >
              平台设置
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '4px' }}>
              {platformNavItems.map(renderNavButton)}
            </ul>
          </nav>
        ) : null}

        {showAdminEntry && (activeSurface === 'workbench' || persona.permissions.has('work.view')) ? (
          <div
            style={{
              paddingTop: 'var(--fasrun-space-3)',
              borderTop: '1px solid var(--fasrun-color-border)',
            }}
          >
            <Button
              variant="secondary"
              data-testid="toggle-surface-btn"
              onClick={() => {
                if (activeSurface === 'workbench') {
                  navigate(adminNavItems[0]?.path ?? '/admin/dispatch');
                } else {
                  navigate('/');
                }
              }}
              style={{ width: '100%', justifyContent: 'flex-start' }}
            >
              <ShieldCheck size={15} aria-hidden="true" />
              <span>{activeSurface === 'workbench' ? '进入管理控制台' : '返回个人工作台'}</span>
            </Button>
          </div>
        ) : null}
      </div>

      <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
        {footerNavItems.length > 0 ? (
          <nav aria-label="辅助导航">
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 'var(--fasrun-space-3) 0 0',
                borderTop: '1px solid var(--fasrun-color-border)',
                display: 'grid',
                gap: '4px',
              }}
            >
              {footerNavItems.map(renderNavButton)}
            </ul>
          </nav>
        ) : null}

        <UserMenu
          placement="sidebar"
          memberDisplayName={persona.displayName}
          memberEmail={persona.email}
          roleSummary={activeScopeRoleSummary}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onOpenAbout={() => navigate('/about')}
          onOpenSettings={() => navigate('/settings')}
          onLogout={() =>
            setNoticeBanner('已触发退出登录流程（仅撤销当前 OIDC 浏览器会话，不影响已签发 PAT 与客户端）。')
          }
        />
      </div>
    </div>
  );

  return (
    <FasrunThemeProvider theme={theme}>
      <div
        data-testid="fasrun-portal-shell"
        data-surface={activeSurface}
        data-theme={theme}
        data-mobile={String(isMobile)}
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          overflowX: 'clip',
          backgroundColor: 'var(--fasrun-color-bg)',
          color: 'var(--fasrun-color-text-primary)',
        }}
      >
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 'var(--fasrun-space-3)',
            padding: '10px var(--fasrun-space-4)',
            borderBottom: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--fasrun-space-2)',
              flexWrap: 'wrap',
              maxWidth: '100%',
              minWidth: 0,
            }}
          >
            {isMobile ? (
              <Button
                variant="ghost"
                data-testid="mobile-menu-toggle"
                aria-label={drawerOpen ? '关闭导航菜单' : '打开导航菜单'}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((prev) => !prev)}
              >
                {drawerOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
              </Button>
            ) : null}

            <button
              type="button"
              data-testid="brand-home-btn"
              onClick={() => navigate('/')}
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--fasrun-color-text-primary)',
                fontSize: '16px',
                fontWeight: 700,
                letterSpacing: '-0.01em',
                padding: '4px 6px',
                cursor: 'pointer',
              }}
            >
              Fasrun 帆驭
            </button>

            <ScopeSwitcher
              scopes={XINGHE_PORTAL_SCOPES}
              surface={activeSurface}
              currentOrgId={orgId}
              currentTeamId={teamId}
              onSelectScope={handleSelectScope}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--fasrun-space-2)', flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="topbar-search-trigger"
              aria-label="打开全局搜索与命令面板"
              onClick={() => setCommandPaletteOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                borderRadius: 'var(--fasrun-radius-md)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface-elevated)',
                color: 'var(--fasrun-color-text-secondary)',
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              <Search size={14} aria-hidden="true" />
              {!isMobile ? <span>搜索工作、规格、仓库…</span> : null}
              <kbd
                style={{
                  fontSize: '11px',
                  fontFamily: 'var(--fasrun-font-mono)',
                  padding: '1px 5px',
                  borderRadius: 'var(--fasrun-radius-sm)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                }}
              >
                ⌘K
              </kbd>
            </button>

            {showCreateWork ? (
              <Button variant="primary" data-testid="topbar-create-work" onClick={handleCreateWork}>
                + 发起工作
              </Button>
            ) : null}

            <Button
              variant="ghost"
              data-testid="topbar-notifications-btn"
              aria-label={`通知中心，当前 ${unreadNotificationCount} 条未读`}
              onClick={() => navigate('/notifications')}
            >
              <Bell size={16} aria-hidden="true" />
              {unreadNotificationCount > 0 ? (
                <span
                  data-testid="topbar-unread-badge"
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '1px 5px',
                    borderRadius: 'var(--fasrun-radius-full)',
                    backgroundColor: 'var(--fasrun-color-info-bg)',
                    color: 'var(--fasrun-color-info)',
                  }}
                >
                  <TabularNumber value={unreadNotificationCount} />
                </span>
              ) : null}
            </Button>

            <Button
              variant="ghost"
              data-testid="topbar-assistant-btn"
              aria-label="打开 Fasrun 助手"
              onClick={() => setAssistantOpen(true)}
            >
              <Sparkles size={16} aria-hidden="true" />
              {!isMobile ? <span>助手</span> : null}
            </Button>

            <Button
              variant="ghost"
              data-testid="topbar-theme-toggle"
              aria-label="切换浅色或深色主题"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            >
              {theme === 'light' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            </Button>

            {!isMobile ? (
              <UserMenu
                placement="topbar"
                memberDisplayName={persona.displayName}
                memberEmail={persona.email}
                roleSummary={activeScopeRoleSummary}
                theme={theme}
                onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                onOpenAbout={() => navigate('/about')}
                onOpenSettings={() => navigate('/settings')}
                onLogout={() =>
                  setNoticeBanner('已触发退出登录流程（仅撤销当前 OIDC 浏览器会话，不影响已签发 PAT 与客户端）。')
                }
              />
            ) : null}
          </div>
        </header>

        <div style={{ display: 'flex', flex: 1, position: 'relative' }}>
          {!isMobile ? (
            <aside
              data-testid="desktop-sidebar"
              style={{
                width: '248px',
                flexShrink: 0,
                padding: 'var(--fasrun-space-4) var(--fasrun-space-3)',
                borderRight: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
              }}
            >
              {sidebarContent}
            </aside>
          ) : drawerOpen ? (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 80,
                backgroundColor: 'rgba(15, 23, 42, 0.45)',
                display: 'flex',
              }}
            >
              <aside
                data-testid="mobile-nav-drawer"
                role="dialog"
                aria-label="移动端导航抽屉"
                style={{
                  width: '272px',
                  maxWidth: '85vw',
                  height: '100%',
                  padding: 'var(--fasrun-space-4) var(--fasrun-space-3)',
                  borderRight: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface)',
                  boxShadow: '8px 0 24px rgba(15, 23, 42, 0.2)',
                }}
              >
                {sidebarContent}
              </aside>
              <button
                type="button"
                aria-label="关闭导航遮罩"
                onClick={() => setDrawerOpen(false)}
                style={{ flex: 1, border: 'none', backgroundColor: 'transparent', cursor: 'pointer' }}
              />
            </div>
          ) : null}

          <main
            style={{
              flex: 1,
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              padding: isMobile ? 'var(--fasrun-space-3)' : 'var(--fasrun-space-5) var(--fasrun-space-6)',
            }}
          >
            <div
              style={{
                maxWidth: '1240px',
                width: '100%',
                minWidth: 0,
                margin: '0 auto',
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 'var(--fasrun-space-4)',
              }}
            >
              {showBackupAlertStrip ? (
                <div
                  role="alert"
                  data-testid="global-backup-alert-banner"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '10px 14px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-danger)',
                    backgroundColor: 'var(--fasrun-color-danger-bg)',
                    color: 'var(--fasrun-color-danger)',
                    fontSize: '13px',
                    fontWeight: 600,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>
                      平台备份告警：WAL 连续归档失败（累计 {backupReport.status.walArchiveFailedCount} 次），请立即排查
                      Barman Cloud / SeaweedFS SSE-S3。
                    </span>
                  </span>
                  {currentPath !== '/admin/platform/backups' ? (
                    <Button
                      variant="secondary"
                      data-testid="global-backup-alert-goto"
                      onClick={() => navigate('/admin/platform/backups')}
                    >
                      查看备份状态
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {noticeBanner ? (
                <div
                  role="status"
                  data-testid="portal-notice-banner"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 14px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-info-bg)',
                    color: 'var(--fasrun-color-info)',
                    fontSize: '13px',
                  }}
                >
                  <span>{noticeBanner}</span>
                  <Button variant="ghost" aria-label="关闭提示" onClick={() => setNoticeBanner(null)}>
                    <X size={14} aria-hidden="true" />
                  </Button>
                </div>
              ) : null}

              {resolution.status === 'ok' ? (
                resolution.page.render(ctx)
              ) : resolution.status === 'forbidden' ? (
                <section role="alert" data-testid="page-forbidden">
                  <h1>无权限访问</h1>
                  <p>当前角色缺少访问「{resolution.page.title}」所需的权限。</p>
                </section>
              ) : (
                <WorkbenchHomePage state={scopedState} actions={actions} onNavigate={navigate} />
              )}
            </div>
          </main>
        </div>

        {showStatusBar ? (
          <footer
            data-testid="global-status-bar"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 'var(--fasrun-space-3)',
              padding: '8px var(--fasrun-space-4)',
              borderTop: '1px solid var(--fasrun-color-border)',
              backgroundColor: 'var(--fasrun-color-surface)',
              fontSize: '12px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <span>
              当前范围：{scopedState.orgName} / {scopedState.teamName}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <span data-testid="status-bar-pending-count">
                待我处理：
                <TabularNumber value={pendingTodoCount} />
              </span>
              <span data-testid="status-bar-active-works">
                活跃工作：
                <TabularNumber value={activeWorkCount} />
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Server size={13} aria-hidden="true" />
                <span>
                  执行节点在线：
                  <TabularNumber value={onlineNodeCount} /> / <TabularNumber value={scopedState.nodes.length} />
                </span>
              </span>
            </div>
          </footer>
        ) : null}

        <CommandPaletteModal
          open={commandPaletteOpen}
          state={scopedState}
          actions={actions}
          canCreateWork={showCreateWork}
          onClose={() => setCommandPaletteOpen(false)}
          onNavigate={navigate}
          onSubmitFullSearch={(q) => {
            setSearchQuery(q);
            navigate('/search');
          }}
          onCreateWork={handleCreateWork}
        />

        <ContextAssistantDrawer
          open={assistantOpen}
          surface={activeSurface}
          currentPageTitle={currentPageTitle}
          currentPath={currentPath}
          orgName={scopedState.orgName}
          teamName={scopedState.teamName}
          memberDisplayName={persona.displayName}
          effectivePermissions={persona.permissions}
          onClose={() => setAssistantOpen(false)}
          onNavigate={navigate}
          onActionConfirmed={(card, actorDisplay) =>
            setNoticeBanner(
              card.kind === 'draft_proposal'
                ? `助手已草拟安全策略提议（${card.proposalId ?? 'prp'}），等待第二位安全管理员确认（审计：${actorDisplay}）。`
                : `助手操作「${card.actionLabel}」已确认执行（审计标记：${actorDisplay}）。`,
            )
          }
        />
      </div>
    </FasrunThemeProvider>
  );
}
